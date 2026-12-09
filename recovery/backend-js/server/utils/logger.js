var require_logger = __commonJS({
  "../server/dist/utils/logger.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.logger = void 0;
    exports2.tailLogs = tailLogs;
    var node_fs_12 = __importDefault2(require("node:fs"));
    var node_path_12 = __importDefault2(require("node:path"));
    var env_12 = require_env();
    var MAX_BYTES_PER_FILE = 10 * 1024 * 1024;
    var RETENTION_DAYS = 14;
    var PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1e3;
    try {
      node_fs_12.default.mkdirSync(env_12.env.logsRoot, { recursive: true });
    } catch {
    }
    var cachedDate = "";
    var cachedPath = null;
    function currentLogPath() {
      const dateStr = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      if (cachedDate !== dateStr) {
        cachedDate = dateStr;
        cachedPath = null;
      }
      if (cachedPath) {
        try {
          if (node_fs_12.default.statSync(cachedPath).size < MAX_BYTES_PER_FILE)
            return cachedPath;
        } catch {
        }
      }
      let index = 0;
      let candidate = node_path_12.default.join(env_12.env.logsRoot, `server-${dateStr}.log`);
      for (; ; ) {
        try {
          if (node_fs_12.default.statSync(candidate).size < MAX_BYTES_PER_FILE)
            break;
        } catch {
          break;
        }
        index += 1;
        candidate = node_path_12.default.join(env_12.env.logsRoot, `server-${dateStr}.${index}.log`);
      }
      cachedPath = candidate;
      return candidate;
    }
    function pruneOldLogs() {
      try {
        const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1e3;
        for (const name of node_fs_12.default.readdirSync(env_12.env.logsRoot)) {
          const full = node_path_12.default.join(env_12.env.logsRoot, name);
          try {
            if (node_fs_12.default.statSync(full).mtimeMs < cutoff)
              node_fs_12.default.unlinkSync(full);
          } catch {
          }
        }
      } catch {
      }
    }
    pruneOldLogs();
    setInterval(pruneOldLogs, PRUNE_INTERVAL_MS).unref();
    function write(level, message, meta) {
      const line = {
        time: (/* @__PURE__ */ new Date()).toISOString(),
        level,
        message,
        ...meta ? { meta } : {}
      };
      const json = JSON.stringify(line);
      const out = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
      out(json);
      try {
        node_fs_12.default.appendFileSync(currentLogPath(), json + "\n");
      } catch (err) {
        console.error(JSON.stringify({
          time: (/* @__PURE__ */ new Date()).toISOString(),
          level: "error",
          message: "log file write failed",
          meta: { error: err instanceof Error ? err.message : String(err) }
        }));
      }
    }
    function tailLogs(maxLines = 200) {
      try {
        const files = node_fs_12.default.readdirSync(env_12.env.logsRoot).filter((f) => f.endsWith(".log")).map((f) => ({ f, mtime: node_fs_12.default.statSync(node_path_12.default.join(env_12.env.logsRoot, f)).mtimeMs })).sort((a, b) => b.mtime - a.mtime);
        if (files.length === 0)
          return null;
        const full = node_path_12.default.join(env_12.env.logsRoot, files[0].f);
        const content = node_fs_12.default.readFileSync(full, "utf8");
        const lines = content.split("\n").filter(Boolean);
        return { file: files[0].f, lines: lines.slice(-maxLines) };
      } catch {
        return null;
      }
    }
    exports2.logger = {
      info: (message, meta) => write("info", message, meta),
      warn: (message, meta) => write("warn", message, meta),
      error: (message, meta) => write("error", message, meta)
    };
  }
});

