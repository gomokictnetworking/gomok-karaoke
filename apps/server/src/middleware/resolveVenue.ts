import { Request, Response, NextFunction } from "express";
import { pool } from "../db/pool";

/**
 * Phase 1 ships one venue per install, but every table already carries a
 * venue_id so Phase 4's multi-venue SaaS mode is a routing change, not a
 * schema change. Callers can pin a venue via `x-venue-slug`; otherwise we
 * fall back to the single active venue an install is expected to have.
 */
export async function resolveVenue(req: Request, res: Response, next: NextFunction) {
  try {
    const slug = (req.header("x-venue-slug") || req.query.venue) as string | undefined;
    const { rows } = slug
      ? await pool.query("select * from venues where slug = $1 and is_active = true", [slug])
      : await pool.query("select * from venues where is_active = true order by created_at asc limit 1");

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
      hideExplicitContent: Boolean(venue.hide_explicit_content),
    };
    next();
  } catch (err) {
    next(err);
  }
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      venue?: { id: string; tenantId: string; slug: string; name: string; hideExplicitContent: boolean };
    }
  }
}
