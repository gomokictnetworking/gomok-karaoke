var require_lyricsService = __commonJS({
  "../server/dist/services/lyricsService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.lyricsService = void 0;
    var shared_1 = require_dist5();
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function toDTO(row) {
      const cueCount = row.format === "LRC" ? (0, shared_1.parseLrc)(row.content).length : 0;
      return {
        id: row.id,
        songVersionId: row.song_version_id,
        format: row.format,
        content: row.content,
        sourceFilename: row.source_filename,
        updatedAt: row.updated_at.toISOString(),
        cueCount
      };
    }
    var MAX_LYRICS_BYTES = 2e5;
    exports2.lyricsService = {
      async getForVersion(songVersionId) {
        const { rows } = await pool_12.pool.query("select * from lyrics where song_version_id = $1", [songVersionId]);
        return rows[0] ? toDTO(rows[0]) : null;
      },
      /**
       * Validates content against its declared format before ever persisting
       * it - "lyric file validation" and "lyric preview before publishing" are
       * both satisfied by the same check: if it's declared LRC but has zero
       * parseable [mm:ss.xx] cues, this is almost certainly a mistake (a plain
       * lyric sheet saved with an .lrc extension, or a corrupted export), so it
       * fails clearly here instead of silently landing as a synced-lyrics
       * version with no cues (which computePlaybackMode would then have to
       * silently downgrade to plain anyway).
       */
      async upsert(versionId, input) {
        const versionResult = await pool_12.pool.query("select id from song_versions where id = $1", [versionId]);
        if (!versionResult.rows[0])
          throw new errors_1.NotFoundError("Song version");
        const content = input.content.replace(/\r\n/g, "\n").trim();
        if (!content)
          throw new errors_1.ValidationError("Lyrics content can't be empty");
        if (Buffer.byteLength(content, "utf-8") > MAX_LYRICS_BYTES) {
          throw new errors_1.ValidationError(`Lyrics content is too large (limit ${Math.round(MAX_LYRICS_BYTES / 1e3)}KB)`);
        }
        if (input.format === "LRC") {
          const cues = (0, shared_1.parseLrc)(content);
          if (cues.length === 0) {
            throw new errors_1.ValidationError(`No valid [mm:ss.xx] timestamps found - this doesn't look like a synchronized LRC file. Save it as "Plain text" instead, or check the file for a timestamp format like [00:12.50].`);
          }
        }
        const { rows } = await pool_12.pool.query(`insert into lyrics (song_version_id, format, content, source_filename, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (song_version_id) do update set format = excluded.format, content = excluded.content,
         source_filename = excluded.source_filename, updated_at = now()
       returning *`, [versionId, input.format, content, input.sourceFilename ?? null]);
        return toDTO(rows[0]);
      },
      async delete(versionId) {
        await pool_12.pool.query("delete from lyrics where song_version_id = $1", [versionId]);
      },
      /** Preview a candidate save without persisting - the admin lyric editor calls this before "Publish". */
      preview(input) {
        const content = input.content.replace(/\r\n/g, "\n").trim();
        if (input.format === "LRC") {
          const cues = (0, shared_1.parseLrc)(content);
          return {
            cueCount: cues.length,
            sampleLines: cues.slice(0, 5).map((c) => c.text || "(instrumental)"),
            warning: cues.length === 0 ? "No valid [mm:ss.xx] timestamps found in this content." : null
          };
        }
        const lines = content.split("\n").filter((l) => l.trim().length > 0);
        return { cueCount: 0, sampleLines: lines.slice(0, 5), warning: lines.length === 0 ? "No lyric text found." : null };
      }
    };
  }
});

