import { LyricsDTO, LyricsUpsertInput, LyricsPreviewDTO, parseLrc } from "@gomok/shared";
import { pool } from "../db/pool";
import { LyricsRow } from "../db/rows";
import { NotFoundError, ValidationError } from "../errors";

function toDTO(row: LyricsRow): LyricsDTO {
  const cueCount = row.format === "LRC" ? parseLrc(row.content).length : 0;
  return {
    id: row.id,
    songVersionId: row.song_version_id,
    format: row.format,
    content: row.content,
    sourceFilename: row.source_filename,
    updatedAt: row.updated_at.toISOString(),
    cueCount,
  };
}

const MAX_LYRICS_BYTES = 200_000;

export const lyricsService = {
  async getForVersion(songVersionId: string): Promise<LyricsDTO | null> {
    const { rows } = await pool.query<LyricsRow>("select * from lyrics where song_version_id = $1", [songVersionId]);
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
  async upsert(versionId: string, input: LyricsUpsertInput): Promise<LyricsDTO> {
    const versionResult = await pool.query("select id from song_versions where id = $1", [versionId]);
    if (!versionResult.rows[0]) throw new NotFoundError("Song version");

    const content = input.content.replace(/\r\n/g, "\n").trim();
    if (!content) throw new ValidationError("Lyrics content can't be empty");
    if (Buffer.byteLength(content, "utf-8") > MAX_LYRICS_BYTES) {
      throw new ValidationError(`Lyrics content is too large (limit ${Math.round(MAX_LYRICS_BYTES / 1000)}KB)`);
    }
    if (input.format === "LRC") {
      const cues = parseLrc(content);
      if (cues.length === 0) {
        throw new ValidationError(
          `No valid [mm:ss.xx] timestamps found - this doesn't look like a synchronized LRC file. Save it as "Plain text" instead, or check the file for a timestamp format like [00:12.50].`
        );
      }
    }

    const { rows } = await pool.query<LyricsRow>(
      `insert into lyrics (song_version_id, format, content, source_filename, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (song_version_id) do update set format = excluded.format, content = excluded.content,
         source_filename = excluded.source_filename, updated_at = now()
       returning *`,
      [versionId, input.format, content, input.sourceFilename ?? null]
    );
    return toDTO(rows[0]);
  },

  async delete(versionId: string): Promise<void> {
    await pool.query("delete from lyrics where song_version_id = $1", [versionId]);
  },

  /** Preview a candidate save without persisting - the admin lyric editor calls this before "Publish". */
  preview(input: LyricsUpsertInput): LyricsPreviewDTO {
    const content = input.content.replace(/\r\n/g, "\n").trim();
    if (input.format === "LRC") {
      const cues = parseLrc(content);
      return {
        cueCount: cues.length,
        sampleLines: cues.slice(0, 5).map((c) => c.text || "(instrumental)"),
        warning: cues.length === 0 ? "No valid [mm:ss.xx] timestamps found in this content." : null,
      };
    }
    const lines = content.split("\n").filter((l) => l.trim().length > 0);
    return { cueCount: 0, sampleLines: lines.slice(0, 5), warning: lines.length === 0 ? "No lyric text found." : null };
  },
};
