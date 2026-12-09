/**
 * Minimal structured logger. Nightlife operations mean this server may run
 * unattended for hours on a venue PC - every request, queue mutation, and
 * error should leave a trace that can be grepped after the fact without
 * needing a log aggregation stack.
 *
 * Phase 1 final closure (Category 10 "Logs"): every line is also appended to
 * a daily rotating file under env.logsRoot (rolled over at 10 MB, pruned
 * after 14 days) so the admin "Logs" tab can show recent activity.
 */
import fs from "node:fs";
import path from "node:path";
import { env } from "../env";

type Level = "info" | "warn" | "error";

const MAX_BYTES_PER_FILE = 10 * 1024 * 1024;
const RETENTION_DAYS = 14;
const PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000;

try {
  fs.mkdirSync(env.logsRoot, { recursive: true });
} catch {
  // logging to console still works if the folder can't be created
}

let cachedDate = "";
let cachedPath: string | null = null;

function currentLogPath(): string {
  const dateStr = new Date().toISOString().slice(0, 10);
  if (cachedDate !== dateStr) {
    cachedDate = dateStr;
    cachedPath = null;
  }
  if (cachedPath) {
    try {
      if (fs.statSync(cachedPath).size < MAX_BYTES_PER_FILE) return cachedPath;
    } catch {
      // file vanished - fall through and pick a fresh one
    }
  }
  let index = 0;
  let candidate = path.join(env.logsRoot, `server-${dateStr}.log`);
  for (;;) {
    try {
      if (fs.statSync(candidate).size < MAX_BYTES_PER_FILE) break;
    } catch {
      break; // doesn't exist yet
    }
    index += 1;
    candidate = path.join(env.logsRoot, `server-${dateStr}.${index}.log`);
  }
  cachedPath = candidate;
  return candidate;
}

function pruneOldLogs() {
  try {
    const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(env.logsRoot)) {
      const full = path.join(env.logsRoot, name);
      try {
        if (fs.statSync(full).mtimeMs < cutoff) fs.unlinkSync(full);
      } catch {
        // ignore files we can't stat/remove
      }
    }
  } catch {
    // logs folder unreadable - nothing to prune
  }
}

pruneOldLogs();
setInterval(pruneOldLogs, PRUNE_INTERVAL_MS).unref();

function write(level: Level, message: string, meta?: Record<string, unknown>) {
  const line = {
    time: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  };
  const json = JSON.stringify(line);
  const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  out(json);
  try {
    fs.appendFileSync(currentLogPath(), json + "\n");
  } catch (err) {
    console.error(
      JSON.stringify({
        time: new Date().toISOString(),
        level: "error",
        message: "log file write failed",
        meta: { error: err instanceof Error ? err.message : String(err) },
      })
    );
  }
}

/** Last `maxLines` lines of the most recently written log file, for the admin Logs tab. */
export function tailLogs(maxLines = 200): { file: string; lines: string[] } | null {
  try {
    const files = fs
      .readdirSync(env.logsRoot)
      .filter((f) => f.endsWith(".log"))
      .map((f) => ({ f, mtime: fs.statSync(path.join(env.logsRoot, f)).mtimeMs }))
      .sort((a, b) => b.mtime - a.mtime);
    if (files.length === 0) return null;
    const content = fs.readFileSync(path.join(env.logsRoot, files[0].f), "utf8");
    const lines = content.split("\n").filter(Boolean);
    return { file: files[0].f, lines: lines.slice(-maxLines) };
  } catch {
    return null;
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => write("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => write("error", message, meta),
};
