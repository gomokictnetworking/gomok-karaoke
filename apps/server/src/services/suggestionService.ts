import type { SongSuggestionDTO, SuggestionStatus } from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { NotFoundError, ValidationError } from "../errors";
import { notificationService } from "./notificationService";

type SongSuggestionRow = {
  id: string;
  venue_id: string;
  title: string;
  artist: string;
  normalized_key: string;
  status: SuggestionStatus;
  total_suggestion_count: number;
  unique_customer_count: number;
  first_suggested_at: Date;
  latest_suggestion_at: Date;
  created_song_id: string | null;
  notes: string | null;
};

function normalize(title: string, artist: string): string {
  return `${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}`;
}

function toDTO(row: SongSuggestionRow, requestedByMe?: boolean): SongSuggestionDTO {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    status: row.status,
    totalSuggestionCount: row.total_suggestion_count,
    uniqueCustomerCount: row.unique_customer_count,
    firstSuggestedAt: row.first_suggested_at.toISOString(),
    latestSuggestionAt: row.latest_suggestion_at.toISOString(),
    createdSongId: row.created_song_id,
    ...(requestedByMe !== undefined ? { requestedByMe } : {}),
  };
}

export const suggestionService = {
  /**
   * Aggregates duplicate suggestions instead of creating meaningless
   * duplicate rows (2A.6's explicit requirement): the same (title, artist)
   * pair for a venue is one row, with total_suggestion_count and
   * unique_customer_count incrementing on every new submission -
   * unique_customer_count only increments the first time a given customer
   * (or anonymous singer name, as a fallback) suggests it.
   */
  async suggest(
    venueId: string,
    title: string,
    artist: string,
    customerId: string | null,
    singerNameFallback?: string
  ): Promise<SongSuggestionDTO> {
    if (!title.trim() || !artist.trim()) throw new ValidationError("Both a song title and artist are required");
    const key = normalize(title, artist);

    const suggestionId = await withTransaction(async (client) => {
      const existing = await client.query<{ id: string }>(
        "select id from song_suggestions where venue_id = $1 and normalized_key = $2",
        [venueId, key]
      );
      let id: string;
      if (existing.rows[0]) {
        id = existing.rows[0].id;
        await client.query(
          "update song_suggestions set total_suggestion_count = total_suggestion_count + 1, latest_suggestion_at = now() where id = $1",
          [id]
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          "insert into song_suggestions (venue_id, title, artist) values ($1, $2, $3) returning id",
          [venueId, title.trim(), artist.trim()]
        );
        id = inserted.rows[0].id;
      }

      const requesterCheck = customerId
        ? await client.query(
            "select 1 from song_suggestion_requesters where suggestion_id = $1 and customer_id = $2",
            [id, customerId]
          )
        : { rows: [] };
      if (!requesterCheck.rows[0]) {
        await client.query(
          "insert into song_suggestion_requesters (suggestion_id, customer_id, singer_name_fallback) values ($1, $2, $3)",
          [id, customerId, customerId ? null : singerNameFallback ?? null]
        );
        if (existing.rows[0]) {
          await client.query(
            "update song_suggestions set unique_customer_count = unique_customer_count + 1 where id = $1",
            [id]
          );
        }
      }
      return id;
    });

    const { rows } = await pool.query<SongSuggestionRow>("select * from song_suggestions where id = $1", [suggestionId]);
    return toDTO(rows[0]);
  },

  async listForVenue(venueId: string, status?: string): Promise<SongSuggestionDTO[]> {
    const { rows } = await pool.query<SongSuggestionRow>(
      `select * from song_suggestions where venue_id = $1 ${status ? "and status = $2" : ""} order by total_suggestion_count desc, latest_suggestion_at desc`,
      status ? [venueId, status] : [venueId]
    );
    return rows.map((r) => toDTO(r));
  },

  async listForCustomer(venueId: string, customerId: string): Promise<SongSuggestionDTO[]> {
    const { rows } = await pool.query<SongSuggestionRow>(
      `select ss.* from song_suggestions ss
       join song_suggestion_requesters ssr on ssr.suggestion_id = ss.id
       where ss.venue_id = $1 and ssr.customer_id = $2
       order by ss.latest_suggestion_at desc`,
      [venueId, customerId]
    );
    return rows.map((r) => toDTO(r, true));
  },

  async updateStatus(
    venueId: string,
    suggestionId: string,
    status: SuggestionStatus,
    notes?: string,
    createdSongId?: string
  ): Promise<SongSuggestionDTO> {
    const existing = await pool.query("select * from song_suggestions where id = $1 and venue_id = $2", [
      suggestionId,
      venueId,
    ]);
    if (!existing.rows[0]) throw new NotFoundError("Song suggestion");

    const { rows } = await pool.query<SongSuggestionRow>(
      "update song_suggestions set status = $1, notes = coalesce($2, notes), created_song_id = coalesce($3, created_song_id) where id = $4 returning *",
      [status, notes ?? null, createdSongId ?? null, suggestionId]
    );

    if (status === "ADDED") {
      const requesters = await pool.query<{ customer_id: string }>(
        "select distinct customer_id from song_suggestion_requesters where suggestion_id = $1 and customer_id is not null",
        [suggestionId]
      );
      await Promise.all(
        requesters.rows.map((r) =>
          notificationService.notifyCustomer(venueId, r.customer_id, {
            type: "SUGGESTION_AVAILABLE",
            title: "A song you suggested is now available!",
            body: `"${rows[0].title}" by ${rows[0].artist} has been added to the library - go ahead and request it.`,
          })
        )
      );
    }

    return toDTO(rows[0]);
  },
};
