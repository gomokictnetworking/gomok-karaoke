import { pool } from "../db/pool";
import { VenueRow } from "../db/rows";
import { NotFoundError } from "../errors";
import { menuService } from "./menuService";
import { membershipService } from "./membershipService";
import { eventService } from "./eventService";
import { newSongService } from "./newSongService";

type PublicVenueRow = Pick<
  VenueRow,
  | "id"
  | "tenant_id"
  | "slug"
  | "name"
  | "tagline"
  | "logo_url"
  | "primary_color"
  | "accent_color"
  | "contact_phone"
  | "contact_email"
  | "address"
  | "seo_description"
>;

export const publicVenueService = {
  /**
   * The venue's public landing page (by slug): branding, contact details,
   * upcoming public events, the available menu, active membership tiers and
   * a taste of the newest songs. Inactive venues are a 404.
   */
  async getPage(slug: string) {
    const { rows } = await pool.query<PublicVenueRow>(
      `select id, tenant_id, slug, name, tagline, logo_url, primary_color, accent_color, contact_phone, contact_email, address, seo_description
       from venues where slug = $1 and is_active = true`,
      [slug]
    );
    const venue = rows[0];
    if (!venue) throw new NotFoundError("Venue");

    const [menu, membershipTiers, upcomingEvents, newSongs] = await Promise.all([
      menuService.getMenu(venue.id, false),
      membershipService.listTiers(venue.id, false),
      eventService.listUpcoming(venue.id, true),
      newSongService.listNew(venue.tenant_id),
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
      newSongs: newSongs.slice(0, 12),
    };
  },
};
