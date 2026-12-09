var require_eventService = __commonJS({
  "../server/dist/services/eventService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.eventService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    function toDTO(row) {
      return {
        id: row.id,
        title: row.title,
        description: row.description,
        startsAt: row.starts_at.toISOString(),
        endsAt: row.ends_at ? row.ends_at.toISOString() : null,
        imageUrl: row.image_path ? `/media/${row.image_path}` : null,
        isPublic: row.is_public
      };
    }
    exports2.eventService = {
      /** Upcoming events only (endsAt/startsAt in the future) - what both the customer dashboard and the public venue page show; `publicOnly` filters to is_public for the latter. */
      async listUpcoming(venueId, publicOnly, limit = 10) {
        const { rows } = await pool_12.pool.query(`select * from venue_events
       where venue_id = $1 and coalesce(ends_at, starts_at) >= now() ${publicOnly ? "and is_public = true" : ""}
       order by starts_at asc limit $2`, [venueId, limit]);
        return rows.map(toDTO);
      },
      async listAllForAdmin(venueId) {
        const { rows } = await pool_12.pool.query("select * from venue_events where venue_id = $1 order by starts_at desc", [venueId]);
        return rows.map(toDTO);
      },
      async create(venueId, input) {
        if (!input.title.trim())
          throw new errors_1.ValidationError("An event title is required");
        const { rows } = await pool_12.pool.query(`insert into venue_events (venue_id, title, description, starts_at, ends_at, is_public, image_path)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`, [venueId, input.title.trim(), input.description ?? null, input.startsAt, input.endsAt ?? null, input.isPublic ?? true, input.imagePath ?? null]);
        return toDTO(rows[0]);
      },
      async update(venueId, eventId, patch) {
        const existing = await pool_12.pool.query("select id from venue_events where id = $1 and venue_id = $2", [eventId, venueId]);
        if (!existing.rows[0])
          throw new errors_1.NotFoundError("Event");
        const fields = [];
        const values = [];
        let i = 1;
        const map = {
          title: patch.title?.trim(),
          description: patch.description,
          starts_at: patch.startsAt,
          ends_at: patch.endsAt,
          is_public: patch.isPublic,
          image_path: patch.imagePath
        };
        for (const [col, val] of Object.entries(map)) {
          if (val !== void 0) {
            fields.push(`${col} = $${i++}`);
            values.push(val);
          }
        }
        if (fields.length > 0) {
          values.push(eventId);
          await pool_12.pool.query(`update venue_events set ${fields.join(", ")} where id = $${i}`, values);
        }
        const { rows } = await pool_12.pool.query("select * from venue_events where id = $1", [eventId]);
        return toDTO(rows[0]);
      },
      async delete(venueId, eventId) {
        await pool_12.pool.query("delete from venue_events where id = $1 and venue_id = $2", [eventId, venueId]);
      }
    };
  }
});

