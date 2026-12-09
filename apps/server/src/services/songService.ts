import { SongDTO, SongSource, DiscoverySectionsDTO, SongFilterOptionsDTO } from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { logger } from "../utils/logger";

/** A song row plus the media-kind flags SEARCH_SELECT derives from media_files. */
export interface SongSearchRow {
  id: string;
  title: string;
  artist: string;
  genre: string | null;
  language: string | null;
  duration_seconds: number | null;
  source: SongSource;
  request_count: number;
  created_at: Date;
  is_archived: boolean;
  is_featured: boolean;
  is_explicit: boolean;
  license_type: string | null;
  licensed_from: string | null;
  license_expires_at: Date | null;
  thumbnail_url: string | null;
  has_video: boolean;
  has_instrumental: boolean;
  has_lyrics: boolean;
}

export function toSongDTO(row: SongSearchRow): SongDTO {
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
    licenseType: row.license_type,
    licensedFrom: row.licensed_from,
    licenseExpiresAt: row.license_expires_at ? row.license_expires_at.toISOString().slice(0, 10) : null,
    isFeatured: row.is_featured,
    isExplicit: row.is_explicit,
    thumbnailUrl: row.thumbnail_url,
  };
}

const SOURCE_RANK: Record<SongSource, number> = {
  LOCAL_LIBRARY: 0,
  AI_GENERATED: 1,
  ONLINE_APPROVED: 2,
};

const SEARCH_SELECT = `
  select
    s.id, s.title, s.artist, s.genre, s.language, s.duration_seconds,
    s.source, s.request_count, s.created_at, s.is_archived, s.is_featured, s.is_explicit,
    s.license_type, s.licensed_from, s.license_expires_at, s.thumbnail_url,
    coalesce(bool_or(mf.kind = 'VIDEO'), false) as has_video,
    coalesce(bool_or(mf.kind = 'AUDIO_INSTRUMENTAL'), false) as has_instrumental,
    coalesce(bool_or(mf.kind in ('LYRICS_LRC', 'LYRICS_TXT')), false) as has_lyrics
  from songs s
  left join media_files mf on mf.song_id = s.id
`;

const FUZZY_SIMILARITY_THRESHOLD = 0.25;

export interface SongSearchOptions {
  limit?: number;
  genre?: string;
  language?: string;
  hideExplicit?: boolean;
}

/**
 * An already-verified YouTube result (youtubeService.getVerifiedVideo) -
 * never raw client input.
 */
export interface VerifiedYoutubeVideoInput {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number | null;
}

export const songService = {
  /**
   * Search ranks the local library first (source = LOCAL_LIBRARY), then
   * previously AI-generated karaoke versions, then anything sourced from an
   * approved online integration - the venue's own playable catalog always
   * wins over anything that needs a network round trip. Within a tier, more-
   * requested songs surface first.
   *
   * Phase 1 final closure (Category 1 "Fuzzy search / typo tolerance"):
   * an exact substring (ILIKE) match is always tried first and always wins
   * when it finds anything - typo tolerance never demotes a correct exact
   * match. Only when the exact pass returns nothing does a second pass use
   * pg_trgm's similarity() to rank close-but-not-exact title/artist matches,
   * so a customer who fat-fingers "Boehmian Rhapsody" still finds "Bohemian
   * Rhapsody" instead of a dead-end "no results" screen.
   */
  async search(tenantId: string, query: string, opts: SongSearchOptions = {}): Promise<SongDTO[]> {
    const { limit = 30, genre, language, hideExplicit = false } = opts;
    const trimmed = query.trim();

    const filterClauses: string[] = [];
    const filterParams: unknown[] = [tenantId, trimmed];
    if (genre) {
      filterParams.push(genre);
      filterClauses.push(`and s.genre = $${filterParams.length}`);
    }
    if (language) {
      filterParams.push(language);
      filterClauses.push(`and s.language = $${filterParams.length}`);
    }
    if (hideExplicit) {
      filterClauses.push(`and s.is_explicit = false`);
    }
    filterParams.push(limit);
    const limitParamIndex = filterParams.length;

    const { rows } = await pool.query<SongSearchRow>(
      `${SEARCH_SELECT}
       where s.is_archived = false
         and (s.tenant_id = $1 or s.tenant_id is null)
         and ($2 = '' or s.title ilike '%' || $2 || '%' or s.artist ilike '%' || $2 || '%')
         ${filterClauses.join("\n         ")}
       group by s.id
       order by s.request_count desc, s.title asc
       limit $${limitParamIndex}`,
      filterParams
    );
    let songs = rows.map(toSongDTO);

    if (trimmed && songs.length === 0) {
      const fuzzyParams: unknown[] = [tenantId, trimmed, FUZZY_SIMILARITY_THRESHOLD];
      const fuzzyFilterClauses: string[] = [];
      if (genre) {
        fuzzyParams.push(genre);
        fuzzyFilterClauses.push(`and s.genre = $${fuzzyParams.length}`);
      }
      if (language) {
        fuzzyParams.push(language);
        fuzzyFilterClauses.push(`and s.language = $${fuzzyParams.length}`);
      }
      if (hideExplicit) {
        fuzzyFilterClauses.push(`and s.is_explicit = false`);
      }
      fuzzyParams.push(limit);
      const fuzzyLimitIndex = fuzzyParams.length;

      const { rows: fuzzyRows } = await pool.query<SongSearchRow>(
        `${SEARCH_SELECT}
         where s.is_archived = false
           and (s.tenant_id = $1 or s.tenant_id is null)
           and greatest(similarity(lower(s.title), lower($2)), similarity(lower(s.artist), lower($2))) >= $3
           ${fuzzyFilterClauses.join("\n           ")}
         group by s.id
         order by greatest(similarity(lower(s.title), lower($2)), similarity(lower(s.artist), lower($2))) desc, s.request_count desc
         limit $${fuzzyLimitIndex}`,
        fuzzyParams
      );
      songs = fuzzyRows.map(toSongDTO);
    }

    // Stable sort keeps the within-tier ordering from SQL.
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

  /** Distinct, non-null genre/language values in this tenant's catalog, for filter dropdowns. Small catalogs (hundreds of songs) make a plain DISTINCT scan perfectly fine - not worth a materialized view at this scale. */
  async listFilterOptions(tenantId: string): Promise<SongFilterOptionsDTO> {
    const [genreResult, languageResult] = await Promise.all([
      pool.query<{ genre: string }>(
        "select distinct genre from songs where (tenant_id = $1 or tenant_id is null) and genre is not null and is_archived = false order by genre",
        [tenantId]
      ),
      pool.query<{ language: string }>(
        "select distinct language from songs where (tenant_id = $1 or tenant_id is null) and language is not null and is_archived = false order by language",
        [tenantId]
      ),
    ]);
    return { genres: genreResult.rows.map((r) => r.genre), languages: languageResult.rows.map((r) => r.language) };
  },

  async getById(songId: string): Promise<SongDTO | null> {
    const { rows } = await pool.query<SongSearchRow>(`${SEARCH_SELECT} where s.id = $1 group by s.id`, [songId]);
    return rows[0] ? toSongDTO(rows[0]) : null;
  },

  /**
   * Request Station "Discover" panel (left column): Recently Added, Popular
   * Tonight, Most Requested, Venue Picks - all derivable from the existing
   * catalog with no new admin data entry required except curating Venue
   * Picks (songs.is_featured). "Tonight" is computed from the venue's own
   * timezone's local midnight, not a flat rolling window - so a venue that
   * opens at 8pm and closes at 2am sees the whole night's requests, not just
   * the last N hours.
   */
  async discoverySections(tenantId: string, venueId: string, limit = 12, hideExplicit = false): Promise<DiscoverySectionsDTO> {
    const venueResult = await pool.query<{ timezone: string }>("select timezone from venues where id = $1", [venueId]);
    const timezone = venueResult.rows[0]?.timezone ?? "UTC";
    const explicitClause = hideExplicit ? "and s.is_explicit = false" : "";

    const [recentRows, popularTonightRows, mostRequestedRows, venuePicksRows] = await Promise.all([
      pool.query<SongSearchRow>(
        `${SEARCH_SELECT}
         where s.is_archived = false and (s.tenant_id = $1 or s.tenant_id is null) ${explicitClause}
         group by s.id
         order by s.created_at desc
         limit $2`,
        [tenantId, limit]
      ),
      pool.query<SongSearchRow>(
        `${SEARCH_SELECT}
         join song_requests sr on sr.song_id = s.id
         where s.is_archived = false and (s.tenant_id = $1 or s.tenant_id is null) ${explicitClause}
           and sr.venue_id = $2
           and sr.requested_at >= date_trunc('day', now() at time zone $3) at time zone $3
         group by s.id
         order by count(sr.id) desc, s.title asc
         limit $4`,
        [tenantId, venueId, timezone, limit]
      ),
      pool.query<SongSearchRow>(
        `${SEARCH_SELECT}
         where s.is_archived = false and (s.tenant_id = $1 or s.tenant_id is null) ${explicitClause}
         group by s.id
         order by s.request_count desc, s.title asc
         limit $2`,
        [tenantId, limit]
      ),
      pool.query<SongSearchRow>(
        `${SEARCH_SELECT}
         where s.is_archived = false and (s.tenant_id = $1 or s.tenant_id is null) and s.is_featured = true ${explicitClause}
         group by s.id
         order by s.title asc
         limit $2`,
        [tenantId, limit]
      ),
    ]);

    return {
      recentlyAdded: recentRows.rows.map(toSongDTO),
      popularTonight: popularTonightRows.rows.map(toSongDTO),
      mostRequested: mostRequestedRows.rows.map(toSongDTO),
      venuePicks: venuePicksRows.rows.map(toSongDTO),
    };
  },

  /**
   * Online discovery (YouTube search-and-queue): turns an already-verified
   * YouTube result (see youtubeService.getVerifiedVideo - never a raw
   * client-supplied videoId/title) into a normal, requestable song. Reuses
   * the existing songs/song_versions/media_files pipeline rather than a
   * parallel one - source = 'ONLINE_APPROVED' is scaffolding that's existed
   * since Phase 1 (see SOURCE_RANK above) specifically for this.
   *
   * Idempotent by videoId: a second customer (or the same one again)
   * picking the same video reuses the song already created for it instead
   * of inserting a duplicate every time - which also means every song
   * picked once becomes normally searchable/re-requestable from the local
   * catalog from then on, with zero extra work.
   */
  async createFromVerifiedYoutube(tenantId: string, video: VerifiedYoutubeVideoInput): Promise<SongDTO | null> {
    const existing = await pool.query<{ song_id: string }>(
      `select mf.song_id from media_files mf
       join songs s on s.id = mf.song_id
       where mf.kind = 'YOUTUBE_STREAM' and mf.file_path = $1 and (s.tenant_id = $2 or s.tenant_id is null)
       limit 1`,
      [video.videoId, tenantId]
    );
    if (existing.rows[0]) return await this.getById(existing.rows[0].song_id);

    const songId = await withTransaction(async (client) => {
      const { rows: songRows } = await client.query<{ id: string }>(
        `insert into songs (tenant_id, title, artist, duration_seconds, source, thumbnail_url, license_type, licensed_from, is_explicit)
         values ($1, $2, $3, $4, 'ONLINE_APPROVED', $5, $6, $7, false)
         returning id`,
        [
          tenantId,
          video.title.slice(0, 200),
          video.channelTitle.slice(0, 200),
          video.durationSeconds,
          video.thumbnailUrl || null,
          "Streamed embed (not downloaded)",
          "YouTube",
        ]
      );
      const newSongId = songRows[0].id;
      const { rows: versionRows } = await client.query<{ id: string }>(
        `insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
         values ($1, 'YouTube', 'YOUTUBE_STREAM', true, false, 0)
         returning id`,
        [newSongId]
      );
      await client.query(
        `insert into media_files (song_id, version_id, kind, file_path, mime_type)
         values ($1, $2, 'YOUTUBE_STREAM', $3, 'video/youtube')`,
        [newSongId, versionRows[0].id, video.videoId]
      );
      return newSongId;
    });
    return await this.getById(songId);
  },

  toSongDTO,
  SEARCH_SELECT,
};
