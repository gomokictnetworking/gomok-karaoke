var require_suggestionService = __commonJS({
  "../server/dist/services/suggestionService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.suggestionService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var notificationService_1 = require_notificationService();
    function normalize(title, artist) {
      return `${title.trim().toLowerCase()}|${artist.trim().toLowerCase()}`;
    }
    function toDTO(row, requestedByMe) {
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
        ...requestedByMe !== void 0 ? { requestedByMe } : {}
      };
    }
    exports2.suggestionService = {
      /**
       * Aggregates duplicate suggestions instead of creating meaningless
       * duplicate rows (2A.6's explicit requirement): the same (title, artist)
       * pair for a venue is one row, with total_suggestion_count and
       * unique_customer_count incrementing on every new submission -
       * unique_customer_count only increments the first time a given customer
       * (or anonymous singer name, as a fallback) suggests it.
       */
      async suggest(venueId, title, artist, customerId, singerNameFallback) {
        if (!title.trim() || !artist.trim())
          throw new errors_1.ValidationError("Both a song title and artist are required");
        const key = normalize(title, artist);
        const suggestionId = await (0, pool_12.withTransaction)(async (client) => {
          const existing = await client.query("select id from song_suggestions where venue_id = $1 and normalized_key = $2", [venueId, key]);
          let id;
          if (existing.rows[0]) {
            id = existing.rows[0].id;
            await client.query("update song_suggestions set total_suggestion_count = total_suggestion_count + 1, latest_suggestion_at = now() where id = $1", [id]);
          } else {
            const inserted = await client.query("insert into song_suggestions (venue_id, title, artist) values ($1, $2, $3) returning id", [venueId, title.trim(), artist.trim()]);
            id = inserted.rows[0].id;
          }
          const requesterCheck = customerId ? await client.query("select 1 from song_suggestion_requesters where suggestion_id = $1 and customer_id = $2", [id, customerId]) : { rows: [] };
          if (!requesterCheck.rows[0]) {
            await client.query("insert into song_suggestion_requesters (suggestion_id, customer_id, singer_name_fallback) values ($1, $2, $3)", [
              id,
              customerId,
              customerId ? null : singerNameFallback ?? null
            ]);
            if (existing.rows[0]) {
              await client.query("update song_suggestions set unique_customer_count = unique_customer_count + 1 where id = $1", [id]);
            }
          }
          return id;
        });
        const { rows } = await pool_12.pool.query("select * from song_suggestions where id = $1", [suggestionId]);
        return toDTO(rows[0]);
      },
      async listForVenue(venueId, status) {
        const { rows } = await pool_12.pool.query(`select * from song_suggestions where venue_id = $1 ${status ? "and status = $2" : ""} order by total_suggestion_count desc, latest_suggestion_at desc`, status ? [venueId, status] : [venueId]);
        return rows.map((r) => toDTO(r));
      },
      async listForCustomer(venueId, customerId) {
        const { rows } = await pool_12.pool.query(`select ss.* from song_suggestions ss
       join song_suggestion_requesters ssr on ssr.suggestion_id = ss.id
       where ss.venue_id = $1 and ssr.customer_id = $2
       order by ss.latest_suggestion_at desc`, [venueId, customerId]);
        return rows.map((r) => toDTO(r, true));
      },
      async updateStatus(venueId, suggestionId, status, notes, createdSongId) {
        const existing = await pool_12.pool.query("select * from song_suggestions where id = $1 and venue_id = $2", [suggestionId, venueId]);
        if (!existing.rows[0])
          throw new errors_1.NotFoundError("Song suggestion");
        const { rows } = await pool_12.pool.query("update song_suggestions set status = $1, notes = coalesce($2, notes), created_song_id = coalesce($3, created_song_id) where id = $4 returning *", [status, notes ?? null, createdSongId ?? null, suggestionId]);
        if (status === "ADDED") {
          const requesters = await pool_12.pool.query("select distinct customer_id from song_suggestion_requesters where suggestion_id = $1 and customer_id is not null", [
            suggestionId
          ]);
          await Promise.all(requesters.rows.map((r) => notificationService_1.notificationService.notifyCustomer(venueId, r.customer_id, {
            type: "SUGGESTION_AVAILABLE",
            title: "A song you suggested is now available!",
            body: `"${rows[0].title}" by ${rows[0].artist} has been added to the library - go ahead and request it.`
          })));
        }
        return toDTO(rows[0]);
      }
    };
  }
});

