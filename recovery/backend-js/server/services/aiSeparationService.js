var require_aiSeparationService = __commonJS({
  "../server/dist/services/aiSeparationService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.aiSeparationService = void 0;
    var node_fs_12 = __importDefault2(require("node:fs"));
    var node_path_12 = __importDefault2(require("node:path"));
    var node_readline_1 = __importDefault2(require("node:readline"));
    var node_child_process_1 = require("node:child_process");
    var pool_12 = require_pool();
    var env_12 = require_env();
    var logger_12 = require_logger();
    var validation_1 = require_validation2();
    var errors_1 = require_errors();
    function toDTO(row) {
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
        completedAt: row.completed_at ? row.completed_at.toISOString() : null
      };
    }
    var pendingQueue = [];
    var draining = false;
    async function getRow(jobId) {
      const { rows } = await pool_12.pool.query("select * from ai_jobs where id = $1", [jobId]);
      return rows[0] ?? null;
    }
    async function updateRow(jobId, patch) {
      const fields = Object.keys(patch);
      if (fields.length === 0)
        return;
      const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(", ");
      await pool_12.pool.query(`update ai_jobs set ${setClause} where id = $1`, [jobId, ...fields.map((f) => patch[f])]);
    }
    function workingDir(jobId) {
      return (0, validation_1.resolveWithin)(env_12.env.mediaRoot, "ai-jobs", jobId);
    }
    function songMediaDir(songId) {
      return (0, validation_1.resolveWithin)(env_12.env.mediaRoot, "songs", songId);
    }
    function parseWorkerLine(line) {
      const trimmed = line.trim();
      if (!trimmed)
        return null;
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object" && typeof parsed.type === "string")
          return parsed;
      } catch {
      }
      return null;
    }
    async function runWorker(jobId, inputPath, outDir) {
      const scriptPath = node_path_12.default.resolve(__dirname, "..", "..", "scripts", "separate_vocals.py");
      const args = [scriptPath, inputPath, outDir, ...env_12.env.aiSeparationStub ? ["--stub"] : []];
      return new Promise((resolve, reject) => {
        const child = (0, node_child_process_1.spawn)(env_12.env.pythonExecutable, args, { stdio: ["ignore", "pipe", "pipe"] });
        let settled = null;
        let lastProgress = 0;
        const rl = node_readline_1.default.createInterface({ input: child.stdout });
        rl.on("line", (line) => {
          const parsed = parseWorkerLine(line);
          if (!parsed)
            return;
          if (parsed.type === "progress") {
            lastProgress = parsed.percent;
            updateRow(jobId, { progress_percent: parsed.percent }).catch((err) => logger_12.logger.warn("ai job progress update failed", { jobId, error: String(err) }));
          } else {
            settled = parsed;
          }
        });
        let stderrTail = "";
        child.stderr.on("data", (chunk) => {
          stderrTail = (stderrTail + chunk.toString()).slice(-4e3);
        });
        child.on("error", (err) => reject(err));
        child.on("close", (code) => {
          if (settled) {
            resolve(settled);
            return;
          }
          resolve({
            type: "error",
            message: `AI worker exited unexpectedly (code ${code}, last progress ${lastProgress}%). ${stderrTail.trim().slice(-500) || "No diagnostic output captured."}`
          });
        });
      });
    }
    async function runJob(jobId) {
      const job = await getRow(jobId);
      if (!job)
        return;
      await updateRow(jobId, { status: "PROCESSING", started_at: /* @__PURE__ */ new Date() });
      const outDir = workingDir(jobId);
      try {
        node_fs_12.default.mkdirSync(outDir, { recursive: true });
        const inputPath = (0, validation_1.resolveWithin)(env_12.env.mediaRoot, job.source_file_path);
        const result = await runWorker(jobId, inputPath, outDir);
        if (result.type === "error") {
          await updateRow(jobId, { status: "FAILED", error_message: result.message, completed_at: /* @__PURE__ */ new Date() });
          logger_12.logger.warn("ai vocal separation job failed", { jobId, songId: job.song_id, error: result.message });
          return;
        }
        if (!job.song_id) {
          await updateRow(jobId, {
            status: "FAILED",
            error_message: "The song this job was for no longer exists.",
            completed_at: /* @__PURE__ */ new Date()
          });
          return;
        }
        const destDir = songMediaDir(job.song_id);
        node_fs_12.default.mkdirSync(destDir, { recursive: true });
        const stamp = Date.now();
        const vocalsDestRel = `songs/${job.song_id}/${stamp}-ai-vocals.wav`;
        const instrumentalDestRel = `songs/${job.song_id}/${stamp}-ai-instrumental.wav`;
        node_fs_12.default.renameSync(result.vocalsPath, (0, validation_1.resolveWithin)(env_12.env.mediaRoot, vocalsDestRel));
        node_fs_12.default.renameSync(result.instrumentalPath, (0, validation_1.resolveWithin)(env_12.env.mediaRoot, instrumentalDestRel));
        const label = result.stub ? "AI Generated (Stub - Test Only, Not Real Separation)" : "AI Generated Instrumental";
        const { versionId, instrumentalMediaId } = await (0, pool_12.withTransaction)(async (client) => {
          const { rows: orderRows } = await client.query("select coalesce(max(sort_order), -1) + 1 as next from song_versions where song_id = $1", [job.song_id]);
          const { rows: versionRows } = await client.query(`insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
         values ($1, $2, 'AUDIO_INSTRUMENTAL', false, true, $3) returning id`, [job.song_id, label, orderRows[0].next]);
          const versionId2 = versionRows[0].id;
          const instrumentalStat = node_fs_12.default.statSync((0, validation_1.resolveWithin)(env_12.env.mediaRoot, instrumentalDestRel));
          const vocalsStat = node_fs_12.default.statSync((0, validation_1.resolveWithin)(env_12.env.mediaRoot, vocalsDestRel));
          const { rows: instrumentalMedia } = await client.query(`insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, 'AUDIO_INSTRUMENTAL', $3, $4, 'audio/wav') returning id`, [job.song_id, versionId2, instrumentalDestRel, instrumentalStat.size]);
          await client.query(`insert into media_files (song_id, version_id, kind, file_path, file_size_bytes, mime_type)
         values ($1, $2, 'AUDIO_GUIDE_VOCAL', $3, $4, 'audio/wav')`, [job.song_id, versionId2, vocalsDestRel, vocalsStat.size]);
          return { versionId: versionId2, instrumentalMediaId: instrumentalMedia[0].id };
        });
        await updateRow(jobId, {
          status: "READY",
          progress_percent: 100,
          result_media_file_id: instrumentalMediaId,
          result_version_id: versionId,
          is_stub: result.stub,
          completed_at: /* @__PURE__ */ new Date()
        });
        logger_12.logger.info("ai vocal separation job completed", { jobId, songId: job.song_id, versionId, stub: result.stub });
      } catch (err) {
        logger_12.logger.error("ai vocal separation job threw", { jobId, error: String(err) });
        await updateRow(jobId, {
          status: "FAILED",
          error_message: err instanceof Error ? err.message : "Unexpected error running AI separation",
          completed_at: /* @__PURE__ */ new Date()
        }).catch(() => void 0);
      } finally {
        node_fs_12.default.rm(outDir, { recursive: true, force: true }, (err) => {
          if (err)
            logger_12.logger.warn("failed to clean up ai job working dir", { jobId, error: String(err) });
        });
      }
    }
    async function drain() {
      if (draining)
        return;
      draining = true;
      try {
        while (pendingQueue.length > 0) {
          const jobId = pendingQueue.shift();
          await runJob(jobId);
        }
      } finally {
        draining = false;
      }
    }
    exports2.aiSeparationService = {
      /** Starts a new job for a song's most recent AUDIO_ORIGINAL upload. Refuses if one is already in flight for this song, or if there's no AUDIO_ORIGINAL to work from. */
      async enqueue(venueId, tenantId, songId, requestedByUserId) {
        const songResult = await pool_12.pool.query("select id from songs where id = $1 and (tenant_id = $2 or tenant_id is null)", [songId, tenantId]);
        if (!songResult.rows[0])
          throw new errors_1.NotFoundError("Song");
        const { rows: sourceRows } = await pool_12.pool.query("select file_path from media_files where song_id = $1 and kind = 'AUDIO_ORIGINAL' order by created_at desc limit 1", [songId]);
        if (!sourceRows[0]) {
          throw new errors_1.ValidationError("This song has no original-vocal audio uploaded yet - upload one as an AUDIO_ORIGINAL version first (Versions & Lyrics > Add Version).");
        }
        const { rows: inFlight } = await pool_12.pool.query("select id from ai_jobs where song_id = $1 and status in ('QUEUED','PROCESSING') limit 1", [songId]);
        if (inFlight[0]) {
          throw new errors_1.ConflictError("An AI generation job is already running for this song.");
        }
        const { rows } = await pool_12.pool.query(`insert into ai_jobs (venue_id, song_id, requested_by_user_id, source_file_path, status)
       values ($1, $2, $3, $4, 'QUEUED') returning *`, [venueId, songId, requestedByUserId, sourceRows[0].file_path]);
        const job = rows[0];
        pendingQueue.push(job.id);
        void drain();
        return toDTO(job);
      },
      async getById(jobId) {
        const row = await getRow(jobId);
        return row ? toDTO(row) : null;
      },
      async listForSong(songId) {
        const { rows } = await pool_12.pool.query("select * from ai_jobs where song_id = $1 order by created_at desc limit 10", [songId]);
        return rows.map(toDTO);
      },
      /**
       * Called once at server startup. Any job still QUEUED/PROCESSING is
       * necessarily orphaned - no in-process queue or subprocess survives a
       * restart - so mark it FAILED with a clear, honest reason instead of
       * leaving it stuck forever looking "in progress" to an admin.
       */
      async recoverOrphanedJobs() {
        const { rows } = await pool_12.pool.query("select id from ai_jobs where status in ('QUEUED','PROCESSING')");
        if (rows.length === 0)
          return;
        await pool_12.pool.query(`update ai_jobs set status = 'FAILED', error_message = 'Interrupted by a server restart - start the job again.', completed_at = now()
       where status in ('QUEUED','PROCESSING')`);
        logger_12.logger.warn("recovered orphaned ai_jobs from a previous run", { count: rows.length });
      }
    };
  }
});

