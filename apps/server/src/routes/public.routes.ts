import { Router } from "express";
import { pool } from "../db/pool";
import { asyncRoute } from "../middleware/errorHandler";
import { songService } from "../services/songService";
import { versionService } from "../services/versionService";
import { acceptanceService } from "../services/acceptanceService";
import { requestStationService } from "../services/requestStationService";
import { requireUuidParams } from "../utils/validation";
import { searchLimiter } from "../middleware/rateLimit";

export const publicRoutes = Router();

/** What the customer request page needs on load: which venue it is + branding for theming. */
publicRoutes.get(
  "/venue",
  asyncRoute(async (req, res) => {
    const v = req.venue!;
    res.json({
      id: v.id,
      slug: v.slug,
      name: v.name,
      // primaryColor/accentColor/logoUrl are fetched via /display too; kept
      // minimal here since the customer page doesn't need full branding.
    });
  })
);

/** Request Station "Discover" panel: Recently Added / Popular Tonight / Most Requested / Venue Picks. */
publicRoutes.get(
  "/discovery",
  searchLimiter,
  asyncRoute(async (req, res) => {
    res.json(await songService.discoverySections(req.venue!.tenantId, req.venue!.id, 12, req.venue!.hideExplicitContent));
  })
);

/** A song's playable versions, for the customer-side version picker. */
publicRoutes.get(
  "/songs/:id/versions",
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    res.json({ versions: await versionService.listForSong(req.params.id) });
  })
);

/** Only the request-acceptance setting a customer UI needs (whether to show the version picker). */
publicRoutes.get(
  "/request-settings",
  asyncRoute(async (req, res) => {
    const rules = await acceptanceService.getRules(req.venue!.id);
    res.json({ customerVersionChoiceEnabled: rules.customerVersionChoiceEnabled });
  })
);

publicRoutes.get(
  "/request-stations",
  asyncRoute(async (req, res) => {
    res.json({ stations: await requestStationService.list(req.venue!.id) });
  })
);

/** Active tables (label + code only), for a table picker when there's no QR code. */
publicRoutes.get(
  "/tables",
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query<{ label: string; code: string }>(
      "select label, code from tables where venue_id = $1 and is_active = true order by label asc",
      [req.venue!.id]
    );
    res.json({ tables: rows });
  })
);

/** Resolves a QR code's ?table= code to a friendly label, so the customer page can show "Table 12" instead of a raw code. */
publicRoutes.get(
  "/table",
  asyncRoute(async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!code) return res.json({ table: null });
    const { rows } = await pool.query<{ label: string; code: string }>(
      "select label, code from tables where venue_id = $1 and code = $2 and is_active = true",
      [req.venue!.id, code]
    );
    res.json({ table: rows[0] ? { label: rows[0].label, code: rows[0].code } : null });
  })
);
