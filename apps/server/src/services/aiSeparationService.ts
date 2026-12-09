import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import type { AiJobDTO, AiJobStatus } from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { env } from "../env";
import { logger } from "../utils/logger";
import { resolveWithin } from "../utils/validation";
import { ConflictError, NotFoundError, ValidationError } from "../errors";

interface AiJobRow {
  id: string;
  venue_id: string;
  song_id: string | null;
  requested_by_user_id: string | null;
  source_file_path: string;
  status: AiJobStatus;
  progress_percent: number;
  error_message: string | null;
  result_media_file_id: string | null;
  result_version_id: string | null;
  is_stub: boolean;
  created_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
}

function toDTO(row: AiJobRow): AiJobDTO {
  return {
    id: row.id,
    songId: row.song_id,
    status: row.status,
    progressPercent: row.progress_percent,
    errorMessage: row.error_message,
    resultVersionId: row.result_version_id,
    isStub: row.is_stub,
    createdAt: row.created_at.toISOString(),
    startedAt: row.started_at ? row.started_at.toISOString() : null,
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
  };
}

/**
 * Protocol spoken by scripts/separate_vocals.py: one JSON object per stdout
 * line. Any number of `progress` lines, then exactly one terminal line -
 * either a result (absolute paths of the two WAV stems it wrote inside the
 * working dir) or an error.
 */
interface WorkerProgress {
  type: "progress";
  percent: number;
}

interface WorkerResult {
  type: "result";
  vocalsPath: string;
  instrumentalPath: string;
  stub: boolean;
}

interface WorkerError {
  type: "error";
  message: string;
}

type WorkerMessage = WorkerProgress | WorkerResult | WorkerError;
type WorkerOutcome = WorkerResult | WorkerError;

type AiJobPatch = Partial<Omit<AiJobRow, "id" | "created_at">>;

// In-process FIFO: one separation at a time (Demucs is CPU/GPU-heavy, and a
// venue PC is also driving the TV).
const pendingQueue: string[] = [];
let draining = false;

async function getRow(jobId: string): Promise<AiJobRow | null> {
  const { rows } = await pool.query<AiJobRow>("select * from ai_jobs where id = $1", [jobId]);
  return rows[0] ?? null;
}

async function updateRow(jobId: string, patch: AiJobPatch): Promise<void> {
  const fields = Object.keys(patch) as (keyof AiJobPatch)[];
  if (fields.length === 0) return;
  const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(", ");
  await pool.query(`update ai_jobs set ${setClause} where id = $1`, [jobId, ...fields.map((f) => patch[f])]);
}

function workingDir(jobId: string): string {
  return resolveWithin(env.mediaRoot, "ai-jobs", jobId);
}

function songMediaDir(songId: string): string {
  return resolveWithin(env.mediaRoot, "songs", songId);
}

function parseWorkerLine(line: string): WorkerMessage | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (parsed && typeof parsed === "object" && typeof (parsed as { type?: unknown }).type === "string") {
      return parsed as WorkerMessage;
    }
  } catch {
    // Not a protocol line (stray library output) - ignore it.
  }
  return null;
}

async function runWorker(jobId: string, inputPath: string, outDir: string): Promise<WorkerOutcome> {
  const scriptPath = path.resolve(__dirname, "..", "..", "scripts", "separate_vocals.py");
  const args = [scriptPath, inputPath, outDir, ...(env.aiSeparationStub ? ["--stub"] : [])];

  return new Promise<WorkerOutcome>((resolve, reject) => {
    const child = spawn(env.pythonExecutable, args, { stdio: ["ignore", "pipe", "pipe"] });
    let settled: WorkerOutcome | null = null;
    let lastProgress = 0;

    const rl = readline.createInterface({ input: child.stdout });
    rl.on("line", (line) => {
      const parsed = parseWorkerLine(line);
      if (!parsed) return;
      if (parsed.type === "progress") {
        lastProgress = parsed.percent;
        updateRow(jobId, { progress_percent: parsed.percent }).catch((err) =>
          logger.warn("ai job progress update failed", { jobId, error: String(err) })
        );
      } else {
        settled = parsed;
      }
    });

    // Keep only the tail of stderr - enough to explain a crash without
    // holding an entire Demucs/PyTorch log in memory.
    let stderrTail = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-4000);
    });

    child.on("error", (err) => reject(err));
    child.on("close", (code) => {
      if (settled) {
        resolve(settled);
        return;
      }
      resolve({
        type: "error",
        message: `AI worker exited unexpectedly (code ${code}, last progress ${lastProgress}%). ${
          stderrTail.trim().slice(-500) || "No diagnostic output captured."
        }`,
      });
    });
  });
}

async function runJob(jobId: string): Promise<void> {
  const job = await getRow(jobId);
  if (!job) return;

  await updateRow(jobId, { status: "PROCESSING", started_at: new Date() });
  const outDir = workingDir(jobId);

  try {
    fs.mkdirSync(outDir, { recursive: true });
    const inputPath = resolveWithin(env.mediaRoot, job.source_file_path);
    const result = await runWorker(jobId, inputPath, outDir);

    if (result.type === "error") {
      await updateRow(jobId, { status: "FAILED", error_message: result.message, completed_at: new Date() });
      logger.warn("ai vocal separation job failed", { jobId, songId: job.song_id, error: result.message });
      return;
    }

    // ai_jobs.song_id is "on delete set null" - the song may have been
    // deleted while the worker was running.
    if (!job.song_id) {
      await updateRow(jobId, {
        status: "FAILED",
        error_message: "The song this job was for no longer exists.",
        completed_at: new Date(),
      });
      return;
    }
    const songId = job.song_id;

    const destDir = songMediaDir(songId);
    fs.mkdirSync(destDir, { recursive: true });
    const stamp = Date.now();
    const vocalsDestRel = `songs/${songId}/${stamp}-ai-vocals.wav`;
    const instrumentalDestRel = `songs/${songId}/${stamp}-ai-instrumental.wav`;
    fs.renameSync(result.vocalsPath, resolveWithin(env.mediaRoot, vocalsDestRel));
    fs.renameSync(result.instrumentalPath, resolveWithin(env.mediaRoot, instrumentalDestRel));

    const label = result.stub ? "AI Generated (Stub - Test Only, Not Real Separation)" : "AI Generated Instrumental";

    const { versionId, instrumentalMediaId } = await withTransaction(async (client) => {
      const { rows: orderRows } = await client.query<{ next: number }>(
        "select coalesce(max(sort_order), -1) + 1 as next from song_versions where song_id = $1",
        [songId]
      );
      const { rows: versionRows } = await client.query<{ id: string }>(
        `insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
         values ($1, $2, 'AUDIO_INSTRUMENTAL', false, true, $3) returning id`,
        [songId, label, orderRows[0].next]
      );
      const newVersionId = versionRows[0].id;

      const instrumentalStat = fs.statSync(resolveWithin(env.mediaRoot, instrumentalDestRel));
      const vocalsStat = fs.statSync(resolveWithin(env.mediaRoot, vocalsDestRel));

      const { rows: instrumentalMedia } = await client.query<{ id: string }>(
        `insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, 'AUDIO_INSTRUMENTAL', $3, $4, 'audio/wav') returning id`,
        [songId, newVersionId, instrumentalDestRel, instrumentalStat.size]
      );
      await client.query(
        `insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, 'AUDIO_GUIDE_VOCAL', $3, $4, 'audio/wav')`,
        [songId, newVersionId, vocalsDestRel, vocalsStat.size]
      );
      return { versionId: newVersionId, instrumentalMediaId: instrumentalMedia[0].id };
    });

    await updateRow(jobId, {
      status: "READY",
      progress_percent: 100,
      result_media_file_id: instrumentalMediaId,
      result_version_id: versionId,
      is_stub: result.stub,
      completed_at: new Date(),
    });
    logger.info("ai vocal separation job completed", { jobId, songId, versionId, stub: result.stub });
  } catch (err) {
    logger.error("ai vocal separation job threw", { jobId, error: String(err) });
    await updateRow(jobId, {
      status: "FAILED",
      error_message: err instanceof Error ? err.message : "Unexpected error running AI separation",
      completed_at: new Date(),
    }).catch(() => undefined);
  } finally {
    fs.rm(outDir, { recursive: true, force: true }, (err) => {
      if (err) logger.warn("failed to clean up ai job working dir", { jobId, error: String(err) });
    });
  }
}

async function drain(): Promise<void> {
  if (draining) return;
  draining = true;
  try {
    while (pendingQueue.length > 0) {
      const jobId = pendingQueue.shift()!;
      await runJob(jobId);
    }
  } finally {
    draining = false;
  }
}

export const aiSeparationService = {
  /** Starts a new job for a song's most recent AUDIO_ORIGINAL upload. Refuses if one is already in flight for this song, or if there's no AUDIO_ORIGINAL to work from. */
  async enqueue(venueId: string, tenantId: string, songId: string, requestedByUserId: string): Promise<AiJobDTO> {
    const songResult = await pool.query("select id from songs where id = $1 and (tenant_id = $2 or tenant_id is null)", [
      songId,
      tenantId,
    ]);
    if (!songResult.rows[0]) throw new NotFoundError("Song");

    const { rows: sourceRows } = await pool.query<{ file_path: string }>(
      "select file_path from media_files where song_id = $1 and kind = 'AUDIO_ORIGINAL' order by created_at desc limit 1",
      [songId]
    );
    if (!sourceRows[0]) {
      throw new ValidationError(
        "This song has no original-vocal audio uploaded yet - upload one as an AUDIO_ORIGINAL version first (Versions & Lyrics > Add Version)."
      );
    }

    const { rows: inFlight } = await pool.query(
      "select id from ai_jobs where song_id = $1 and status in ('QUEUED','PROCESSING') limit 1",
      [songId]
    );
    if (inFlight[0]) {
      throw new ConflictError("An AI generation job is already running for this song.");
    }

    const { rows } = await pool.query<AiJobRow>(
      `insert into ai_jobs (venue_id, song_id, requested_by_user_id, source_file_path, status)
       values ($1, $2, $3, $4, 'QUEUED') returning *`,
      [venueId, songId, requestedByUserId, sourceRows[0].file_path]
    );
    const job = rows[0];
    pendingQueue.push(job.id);
    void drain();
    return toDTO(job);
  },

  async getById(jobId: string): Promise<AiJobDTO | null> {
    const row = await getRow(jobId);
    return row ? toDTO(row) : null;
  },

  async listForSong(songId: string): Promise<AiJobDTO[]> {
    const { rows } = await pool.query<AiJobRow>(
      "select * from ai_jobs where song_id = $1 order by created_at desc limit 10",
      [songId]
    );
    return rows.map(toDTO);
  },

  /**
   * Called once at server startup. Any job still QUEUED/PROCESSING is
   * necessarily orphaned - no in-process queue or subprocess survives a
   * restart - so mark it FAILED with a clear, honest reason instead of
   * leaving it stuck forever looking "in progress" to an admin.
   */
  async recoverOrphanedJobs(): Promise<void> {
    const { rows } = await pool.query("select id from ai_jobs where status in ('QUEUED','PROCESSING')");
    if (rows.length === 0) return;
    await pool.query(
      `update ai_jobs set status = 'FAILED', error_message = 'Interrupted by a server restart - start the job again.', completed_at = now()
       where status in ('QUEUED','PROCESSING')`
    );
    logger.warn("recovered orphaned ai_jobs from a previous run", { count: rows.length });
  },
};
