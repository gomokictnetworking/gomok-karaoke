import { PoolClient } from "pg";
import {
  QueueEntryDTO,
  QueueSnapshotDTO,
  DisplaySnapshotDTO,
  PublicQueueSnapshotDTO,
  CreateRequestPayload,
  CreateRequestResponse,
  ManualAddPayload,
  SongDTO,
  estimateWaitSeconds,
} from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { QueueRowJoined, QueueStatusValue } from "../db/rows";
import { nextAppendOrder, between } from "../utils/sortOrder";
import { NotFoundError, DuplicateRequestError, ConflictError, ValidationError } from "../errors";
import { logger } from "../utils/logger";

const DUPLICATE_WINDOW_MINUTES = 10;
const HISTORY_LIMIT = 25;
const PROGRESS_PERSIST_INTERVAL_MS = 5000;

/**
 * Shared SELECT for a queue row joined with its song (+ derived media-kind
 * flags) and table. Grouping by the three primary keys lets Postgres treat
 * every other selected column from those tables as functionally dependent,
 * so we don't have to list every column in GROUP BY.
 */
const QUEUE_JOIN_SELECT = `
  select
    q.*,
    s.title as song_title, s.artist as song_artist, s.genre as song_genre, s.language as song_language,
    s.duration_seconds as song_duration_seconds, s.source as song_source,
    s.request_count as song_request_count, s.created_at as song_created_at,
    coalesce(bool_or(mf.kind = 'VIDEO'), false) as song_has_video,
    coalesce(bool_or(mf.kind = 'AUDIO_INSTRUMENTAL'), false) as song_has_instrumental,
    coalesce(bool_or(mf.kind in ('LYRICS_LRC', 'LYRICS_TXT')), false) as song_has_lyrics,
    t.label as table_label, t.code as table_code
  from queue q
  join songs s on s.id = q.song_id
  left join media_files mf on mf.song_id = s.id
  left join tables t on t.id = q.table_id
`;
const QUEUE_JOIN_GROUP_BY = "group by q.id, s.id, t.id";

function songDtoFromJoinedRow(row: QueueRowJoined): SongDTO {
  return {
    id: row.song_id,
    title: row.song_title,
    artist: row.song_artist,
    genre: row.song_genre,
    language: row.song_language,
    durationSeconds: row.song_duration_seconds,
    hasVideo: row.song_has_video,
    hasInstrumental: row.song_has_instrumental,
    hasLyrics: row.song_has_lyrics,
    source: row.song_source,
    requestCount: row.song_request_count,
    createdAt: row.song_created_at.toISOString(),
  };
}

function toQueueEntryDTO(
  row: QueueRowJoined,
  opts: { position: number | null; estimatedWaitSeconds: number | null }
): QueueEntryDTO {
  return {
    id: row.id,
    status: row.status,
    singerName: row.singer_name,
    tableLabel: row.table_label,
    tableCode: row.table_code,
    song: songDtoFromJoinedRow(row),
    requestedAt: row.requested_at.toISOString(),
    startedAt: row.started_at?.toISOString() ?? null,
    completedAt: row.completed_at?.toISOString() ?? null,
    position: opts.position,
    estimatedWaitSeconds: opts.estimatedWaitSeconds,
    addedManually: row.added_manually,
  };
}

async function fetchPending(venueId: string, client: PoolClient | typeof pool = pool): Promise<QueueRowJoined[]> {
  const { rows } = await client.query<QueueRowJoined>(
    `${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status = 'PENDING' ${QUEUE_JOIN_GROUP_BY} order by q.sort_order asc`,
    [venueId]
  );
  return rows;
}

async function fetchNowPlaying(venueId: string, client: PoolClient | typeof pool = pool): Promise<QueueRowJoined | null> {
  const { rows } = await client.query<QueueRowJoined>(
    `${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status = 'PLAYING' ${QUEUE_JOIN_GROUP_BY} limit 1`,
    [venueId]
  );
  return rows[0] ?? null;
}

async function fetchById(venueId: string, queueEntryId: string, client: PoolClient | typeof pool = pool): Promise<QueueRowJoined | null> {
  const { rows } = await client.query<QueueRowJoined>(
    `${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.id = $2 ${QUEUE_JOIN_GROUP_BY}`,
    [venueId, queueEntryId]
  );
  return rows[0] ?? null;
}

function decoratePending(rows: QueueRowJoined[]): QueueEntryDTO[] {
  return rows.map((row, index) =>
    toQueueEntryDTO(row, { position: index + 1, estimatedWaitSeconds: estimateWaitSeconds(index) })
  );
}

function nowPlayingToDTO(row: QueueRowJoined) {
  return {
    queueEntry: toQueueEntryDTO(row, { position: null, estimatedWaitSeconds: null }),
    playbackState: {
      isPlaying: true,
      positionSeconds: row.last_position_seconds,
      durationSeconds: row.song_duration_seconds,
      volume: 80,
      muted: false,
      updatedAt: row.updated_at.toISOString(),
    },
  };
}

export const queueService = {
  async getQueueSnapshot(venueId: string): Promise<QueueSnapshotDTO> {
    const [pendingRows, nowPlayingRow, historyResult] = await Promise.all([
      fetchPending(venueId),
      fetchNowPlaying(venueId),
      pool.query<QueueRowJoined>(
        `${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status in ('COMPLETED','SKIPPED','NO_SHOW','REMOVED')
         ${QUEUE_JOIN_GROUP_BY} order by q.updated_at desc limit $2`,
        [venueId, HISTORY_LIMIT]
      ),
    ]);

    return {
      venueId,
      nowPlaying: nowPlayingRow ? nowPlayingToDTO(nowPlayingRow) : null,
      pending: decoratePending(pendingRows),
      history: historyResult.rows.map((r) => toQueueEntryDTO(r, { position: null, estimatedWaitSeconds: null })),
      serverTime: new Date().toISOString(),
    };
  },

  async getPublicQueueSnapshot(venueId: string): Promise<PublicQueueSnapshotDTO> {
    const [nowPlayingRow, pendingRows] = await Promise.all([fetchNowPlaying(venueId), fetchPending(venueId)]);
    return {
      venueId,
      nowPlaying: nowPlayingRow
        ? { songTitle: nowPlayingRow.song_title, artist: nowPlayingRow.song_artist, singerName: nowPlayingRow.singer_name }
        : null,
      pendingCount: pendingRows.length,
      serverTime: new Date().toISOString(),
    };
  },

  async getDisplaySnapshot(venueId: string): Promise<DisplaySnapshotDTO> {
    const [venueResult, nowPlayingRow, pendingRows, promotionsResult] = await Promise.all([
      pool.query("select * from venues where id = $1", [venueId]),
      fetchNowPlaying(venueId),
      fetchPending(venueId),
      pool.query("select * from promotions where venue_id = $1 and is_active = true order by sort_order asc", [venueId]),
    ]);
    const venue = venueResult.rows[0];
    if (!venue) throw new NotFoundError("Venue");

    return {
      venueId,
      branding: {
        venueName: venue.name,
        logoUrl: venue.logo_url,
        primaryColor: venue.primary_color,
        accentColor: venue.accent_color,
        tagline: venue.tagline,
      },
      nowPlaying: nowPlayingRow ? nowPlayingToDTO(nowPlayingRow) : null,
      onDeck: pendingRows[0] ? toQueueEntryDTO(pendingRows[0], { position: 1, estimatedWaitSeconds: 0 }) : null,
      idlePromotions: promotionsResult.rows.map((p) => ({
        id: p.id,
        title: p.title,
        mediaUrl: `/media/promotions/${p.media_path}`,
        mediaType: p.media_type,
        displaySeconds: p.display_seconds,
        sortOrder: p.sort_order,
        isActive: p.is_active,
      })),
      serverTime: new Date().toISOString(),
    };
  },

  async createRequest(venueId: string, payload: CreateRequestPayload): Promise<CreateRequestResponse> {
    if (!payload.singerName?.trim()) throw new ValidationError("Singer name is required");
    if (!payload.songId) throw new ValidationError("A song must be selected");

    const songResult = await pool.query("select * from songs where id = $1", [payload.songId]);
    const song = songResult.rows[0];
    if (!song || song.is_archived) throw new NotFoundError("Song");

    let table: { id: string } | null = null;
    if (payload.tableCode) {
      const tableResult = await pool.query("select id from tables where venue_id = $1 and code = $2 and is_active = true", [
        venueId,
        payload.tableCode,
      ]);
      table = tableResult.rows[0] ?? null;
      if (!table) throw new ValidationError("Unrecognized or inactive table");
    }

    // Idempotency comes first, before duplicate-content checking: if this
    // exact clientRequestId already produced a request (e.g. the customer's
    // phone retried a flaky network call), we must return that same queue
    // entry rather than let the duplicate-content check below reject the
    // retry as if it were a second, distinct request for the same song.
    const idempotentExisting = await pool.query(
      `select q.id from queue q join song_requests sr on sr.id = q.song_request_id
       where sr.venue_id = $1 and sr.client_request_id = $2`,
      [venueId, payload.clientRequestId]
    );

    if (!idempotentExisting.rows[0]) {
      // Duplicate prevention: same song + same singer or table, still active
      // in the queue, within the last few minutes -> almost certainly an
      // accidental double-submit (a *different* clientRequestId, e.g. the
      // customer tapped "submit" twice) rather than a genuine second request.
      const dupeResult = await pool.query(
        `select 1 from queue
         where venue_id = $1 and song_id = $2 and status in ('PENDING','PLAYING')
           and requested_at >= now() - interval '${DUPLICATE_WINDOW_MINUTES} minutes'
           and (lower(singer_name) = lower($3) ${table ? "or table_id = $4" : ""})
         limit 1`,
        table ? [venueId, payload.songId, payload.singerName.trim(), table.id] : [venueId, payload.songId, payload.singerName.trim()]
      );
      if (dupeResult.rows.length > 0) throw new DuplicateRequestError();
    }

    const entryId = await withTransaction(async (client) => {
      if (idempotentExisting.rows[0]) return idempotentExisting.rows[0].id as string;

      const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
        venueId,
      ]);
      const sortOrder = nextAppendOrder(maxOrderResult.rows[0]?.max ?? null);

      const requestResult = await client.query(
        `insert into song_requests (venue_id, table_id, song_id, singer_name, client_request_id)
         values ($1, $2, $3, $4, $5) returning id`,
        [venueId, table?.id ?? null, payload.songId, payload.singerName.trim(), payload.clientRequestId]
      );

      const queueResult = await client.query(
        `insert into queue (venue_id, song_request_id, song_id, singer_name, table_id, status, sort_order, added_manually)
         values ($1, $2, $3, $4, $5, 'PENDING', $6, false) returning id`,
        [venueId, requestResult.rows[0].id, payload.songId, payload.singerName.trim(), table?.id ?? null, sortOrder]
      );

      await client.query("update songs set request_count = request_count + 1 where id = $1", [payload.songId]);

      return queueResult.rows[0].id as string;
    });

    const pending = await fetchPending(venueId);
    const index = pending.findIndex((e) => e.id === entryId);
    const position = index === -1 ? pending.length : index + 1;
    const entryRow = index === -1 ? await fetchById(venueId, entryId) : pending[index];

    return {
      queueEntry: toQueueEntryDTO(entryRow!, { position, estimatedWaitSeconds: estimateWaitSeconds(position - 1) }),
      position,
      estimatedWaitSeconds: estimateWaitSeconds(position - 1),
    };
  },

  async manualAdd(venueId: string, payload: ManualAddPayload): Promise<QueueEntryDTO> {
    const songResult = await pool.query("select * from songs where id = $1", [payload.songId]);
    const song = songResult.rows[0];
    if (!song || song.is_archived) throw new NotFoundError("Song");

    let tableId: string | null = null;
    if (payload.tableCode) {
      const tableResult = await pool.query("select id from tables where venue_id = $1 and code = $2", [venueId, payload.tableCode]);
      tableId = tableResult.rows[0]?.id ?? null;
    }

    const entryId = await withTransaction(async (client) => {
      const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
        venueId,
      ]);
      const sortOrder = nextAppendOrder(maxOrderResult.rows[0]?.max ?? null);
      const result = await client.query(
        `insert into queue (venue_id, song_id, singer_name, table_id, status, sort_order, added_manually)
         values ($1, $2, $3, $4, 'PENDING', $5, true) returning id`,
        [venueId, payload.songId, payload.singerName.trim(), tableId, sortOrder]
      );
      await client.query("update songs set request_count = request_count + 1 where id = $1", [payload.songId]);
      return result.rows[0].id as string;
    });

    const pending = await fetchPending(venueId);
    const index = pending.findIndex((e) => e.id === entryId);
    return toQueueEntryDTO(pending[index], { position: index + 1, estimatedWaitSeconds: estimateWaitSeconds(index) });
  },

  async reorder(venueId: string, queueEntryId: string, direction: "UP" | "DOWN"): Promise<void> {
    const pending = await fetchPending(venueId);
    const index = pending.findIndex((e) => e.id === queueEntryId);
    if (index === -1) throw new NotFoundError("Queue entry");

    const swapIndex = direction === "UP" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= pending.length) return; // already at the edge, no-op

    const before = direction === "UP" ? pending[swapIndex - 1]?.sort_order ?? null : pending[swapIndex]?.sort_order ?? null;
    const after = direction === "UP" ? pending[swapIndex]?.sort_order ?? null : pending[swapIndex + 1]?.sort_order ?? null;

    const newSortOrder = between(before, after);
    await pool.query("update queue set sort_order = $1, updated_at = now() where id = $2", [newSortOrder, queueEntryId]);
  },

  /** Drag-and-drop: move an entry so it lands at `targetIndex` (0-based) among pending entries. */
  async moveToIndex(venueId: string, queueEntryId: string, targetIndex: number): Promise<void> {
    const pending = await fetchPending(venueId);
    if (!pending.some((e) => e.id === queueEntryId)) throw new NotFoundError("Queue entry");

    const withoutTarget = pending.filter((e) => e.id !== queueEntryId);
    const clampedIndex = Math.max(0, Math.min(targetIndex, withoutTarget.length));

    const before = clampedIndex > 0 ? withoutTarget[clampedIndex - 1].sort_order : null;
    const after = clampedIndex < withoutTarget.length ? withoutTarget[clampedIndex].sort_order : null;
    const newSortOrder = between(before, after);

    await pool.query("update queue set sort_order = $1, updated_at = now() where id = $2", [newSortOrder, queueEntryId]);
  },

  async startPlayback(venueId: string, queueEntryId: string): Promise<QueueEntryDTO> {
    const alreadyPlaying = await fetchNowPlaying(venueId);
    if (alreadyPlaying && alreadyPlaying.id !== queueEntryId) {
      throw new ConflictError(`"${alreadyPlaying.song_title}" is already playing. Complete or skip it before starting another song.`);
    }

    const entry = await fetchById(venueId, queueEntryId);
    if (!entry) throw new NotFoundError("Queue entry");
    if (entry.status !== "PENDING" && entry.status !== "PLAYING") {
      throw new ConflictError("Only a pending request can be started");
    }

    await pool.query(
      `update queue set status = 'PLAYING', started_at = coalesce(started_at, now()), last_position_seconds = 0, updated_at = now()
       where id = $1`,
      [queueEntryId]
    );
    const updated = await fetchById(venueId, queueEntryId);
    return toQueueEntryDTO(updated!, { position: null, estimatedWaitSeconds: null });
  },

  async completeCurrent(venueId: string, queueEntryId: string): Promise<void> {
    await transitionToTerminal(venueId, queueEntryId, "COMPLETED");
  },

  async skip(venueId: string, queueEntryId: string): Promise<void> {
    await transitionToTerminal(venueId, queueEntryId, "SKIPPED");
  },

  async markNoShow(venueId: string, queueEntryId: string): Promise<void> {
    await transitionToTerminal(venueId, queueEntryId, "NO_SHOW");
  },

  async remove(venueId: string, queueEntryId: string): Promise<void> {
    await transitionToTerminal(venueId, queueEntryId, "REMOVED");
  },

  async replay(venueId: string, queueEntryId: string): Promise<QueueEntryDTO> {
    const original = await fetchById(venueId, queueEntryId);
    if (!original) throw new NotFoundError("Queue entry");

    const entryId = await withTransaction(async (client) => {
      const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
        venueId,
      ]);
      const sortOrder = nextAppendOrder(maxOrderResult.rows[0]?.max ?? null);
      const result = await client.query(
        `insert into queue (venue_id, song_id, singer_name, table_id, status, sort_order, added_manually, replay_of_id)
         values ($1, $2, $3, $4, 'PENDING', $5, true, $6) returning id`,
        [venueId, original.song_id, original.singer_name, original.table_id, sortOrder, original.id]
      );
      return result.rows[0].id as string;
    });

    const pending = await fetchPending(venueId);
    const index = pending.findIndex((e) => e.id === entryId);
    return toQueueEntryDTO(pending[index], { position: index + 1, estimatedWaitSeconds: estimateWaitSeconds(index) });
  },

  /** Throttled so a display streaming a progress tick every second doesn't turn into a write per second. */
  async recordPlaybackProgress(queueEntryId: string, positionSeconds: number): Promise<void> {
    const last = lastPersisted.get(queueEntryId) ?? 0;
    const now = Date.now();
    if (now - last < PROGRESS_PERSIST_INTERVAL_MS) return;
    lastPersisted.set(queueEntryId, now);
    await pool
      .query("update queue set last_position_seconds = $1, updated_at = now() where id = $2", [Math.floor(positionSeconds), queueEntryId])
      .catch((err) => logger.warn("progress persist failed", { error: String(err), queueEntryId }));
  },
};

const lastPersisted = new Map<string, number>();

async function transitionToTerminal(
  venueId: string,
  queueEntryId: string,
  status: Extract<QueueStatusValue, "COMPLETED" | "SKIPPED" | "NO_SHOW" | "REMOVED">
): Promise<void> {
  const entry = await fetchById(venueId, queueEntryId);
  if (!entry) throw new NotFoundError("Queue entry");

  await withTransaction(async (client) => {
    await client.query("update queue set status = $1, completed_at = now(), updated_at = now() where id = $2", [status, queueEntryId]);

    const durationPlayed = entry.started_at
      ? Math.max(0, Math.floor((Date.now() - entry.started_at.getTime()) / 1000))
      : null;

    await client.query(
      `insert into play_history (venue_id, song_id, table_id, singer_name, status, requested_at, started_at, completed_at, duration_played_seconds)
       values ($1, $2, $3, $4, $5, $6, $7, now(), $8)`,
      [venueId, entry.song_id, entry.table_id, entry.singer_name, status, entry.requested_at, entry.started_at, durationPlayed]
    );
  });
}
