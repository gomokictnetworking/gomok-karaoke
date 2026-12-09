import { Router } from "express";
import { pool } from "../db/pool";
import { asyncRoute } from "../middleware/errorHandler";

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

/** Resolves a QR code's ?table= code to a friendly label, so the customer page can show "Table 12" instead of a raw code. */
publicRoutes.get(
  "/table",
  asyncRoute(async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    if (!code) return res.json({ table: null });
    const { rows } = await pool.query("select label, code from tables where venue_id = $1 and code = $2 and is_active = true", [
      req.venue!.id,
      code,
    ]);
    res.json({ table: rows[0] ? { label: rows[0].label, code: rows[0].code } : null });
  })
);
