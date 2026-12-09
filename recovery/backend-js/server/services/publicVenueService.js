var require_publicVenueService = __commonJS({
  "../server/dist/services/publicVenueService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.publicVenueService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var menuService_1 = require_menuService();
    var membershipService_1 = require_membershipService();
    var eventService_1 = require_eventService();
    var newSongService_1 = require_newSongService();
    exports2.publicVenueService = {
      async getPage(slug) {
        const { rows } = await pool_12.pool.query(`select id, tenant_id, slug, name, tagline, logo_url, primary_color, accent_color, contact_phone, contact_email, address, seo_description
       from venues where slug = $1 and is_active = true`, [slug]);
        const venue = rows[0];
        if (!venue)
          throw new errors_1.NotFoundError("Venue");
        const [menu, membershipTiers, upcomingEvents, newSongs] = await Promise.all([
          menuService_1.menuService.getMenu(venue.id, false),
          membershipService_1.membershipService.listTiers(venue.id, false),
          eventService_1.eventService.listUpcoming(venue.id, true),
          newSongService_1.newSongService.listNew(venue.tenant_id)
        ]);
        return {
          slug: venue.slug,
          name: venue.name,
          tagline: venue.tagline,
          logoUrl: venue.logo_url,
          primaryColor: venue.primary_color,
          accentColor: venue.accent_color,
          contactPhone: venue.contact_phone,
          contactEmail: venue.contact_email,
          address: venue.address,
          seoDescription: venue.seo_description,
          upcomingEvents,
          menu,
          membershipTiers,
          newSongs: newSongs.slice(0, 12)
        };
      }
    };
  }
});

