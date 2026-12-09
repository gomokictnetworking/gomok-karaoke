var require_resolveVenue = __commonJS({
  "../server/dist/middleware/resolveVenue.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.resolveVenue = resolveVenue;
    var pool_12 = require_pool();
    async function resolveVenue(req, res, next) {
      try {
        const slug = req.header("x-venue-slug") || req.query.venue;
        const { rows } = slug ? await pool_12.pool.query("select * from venues where slug = $1 and is_active = true", [slug]) : await pool_12.pool.query("select * from venues where is_active = true order by created_at asc limit 1");
        const venue = rows[0];
        if (!venue) {
          return res.status(503).json({ error: "No active venue is configured yet. Run the database seed first." });
        }
        req.venue = {
          id: venue.id,
          tenantId: venue.tenant_id,
          slug: venue.slug,
          name: venue.name,
          // Explicit content / parental controls (Category 11c): the row is
          // already loaded above, so surfacing this here means every route that
          // calls songService.search/discoverySections gets it for free instead
          // of re-querying the venue.
          hideExplicitContent: Boolean(venue.hide_explicit_content)
        };
        next();
      } catch (err) {
        next(err);
      }
    }
  }
});

