import { SongDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { logger } from "../utils/logger";

interface SongSearchRow {
  id: string;
  title: string;
  artist: string;
  genre: string | null;
  language: string | null;
  duration_seconds: number | null;
  source: SongDTO["source"];
  request_count: number;
  created_at: Date;
  is_archived: boolean;
  has_video: boolean;
  has_instrumental: boolean;
  has_lyrics: boolean;
}

function toSongDTO(row: SongSearchRow): SongDTO {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    genre: row.genre,
    language: row.language,
    durationSeconds: row.duration_seconds,
    hasVideo: row.has_video,
    hasInstrumental: row.has_instrumental,
    hasLyrics: row.has_lyrics,
    source: row.source,
    requestCount: row.request_count,
    createdAt: row.created_at.toISOString(),
  };
}

const SOURCE_RANK: Record<SongDTO["source"], number> = {
  LOCAL_LIBRARY: 0,
  AI_GENERATED: 1,
  ONLINE_APPROVED: 2,
};

const SEARCH_SELECT = `
  select
    s.id, s.title, s.artist, s.genre, s.language, s.duration_seconds,
    s.source, s.request_count, s.created_at, s.is_archived,
    coalesce(bool_or(mf.kind = 'VIDEO'), false) as has_video,
    coalesce(bool_or(mf.kind = 'AUDIO_INSTRUMENTAL'), false) as has_instrumental,
    coalesce(bool_or(mf.kind in ('LYRICS_LRC', 'LYRICS_TXT')), false) as has_lyrics
  from songs s
  left join media_files mf on mf.song_id = s.id
`;

export { toSongDTO };

export const songService = {
  /**
   * Search ranks the local library first (source = LOCAL_LIBRARY), then
   * previously AI-generated karaoke versions, then anything sourced from an
   * approved online integration - the venue's own playable catalog always
   * wins over anything that needs a network round trip. Within a tier, more-
   * requested songs surface first.
   */
  async search(tenantId: string, query: string, limit = 30): Promise<SongDTO[]> {
    const trimmed = query.trim();
    const { rows } = await pool.query<SongSearchRow>(
      `${SEARCH_SELECT}
       where s.is_archived = false
         and (s.tenant_id = $1 or s.tenant_id is null)
         and ($2 = '' or s.title ilike '%' || $2 || '%' or s.artist ilike '%' || $2 || '%')
       group by s.id
       order by s.request_count desc, s.title asc
       limit $3`,
      [tenantId, trimmed, limit]
    );

    const songs = rows.map(toSongDTO);
    songs.sort((a, b) => SOURCE_RANK[a.source] - SOURCE_RANK[b.source]);

    if (trimmed && songs.length === 0) {
      await pool
        .query(
          `insert into analytics_events (venue_id, type, payload)
           select id, 'SEARCH_NO_RESULTS', $2::jsonb from venues where tenant_id = $1 limit 1`,
          [tenantId, JSON.stringify({ query: trimmed })]
        )
        .catch((err) => logger.warn("failed to log SEARCH_NO_RESULTS", { error: String(err) }));
    }

    return songs;
  },

  async getById(songId: string) {
    const { rows } = await pool.query(`${SEARCH_SELECT} where s.id = $1 group by s.id`, [songId]);
    return rows[0] ? toSongDTO(rows[0]) : null;
  },

  toSongDTO,
  SEARCH_SELECT,
};
