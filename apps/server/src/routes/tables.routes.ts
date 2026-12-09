import { Router } from "express";
import { z } from "zod";
import { tableService } from "../services/tableService";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth } from "../auth/middleware";
import { ValidationError } from "../errors";

export const tablesRoutes = Router();

const ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];

tablesRoutes.get(
  "/",
  requireAuth(...ADMIN_ROLES, "OPERATOR", "STAFF"),
  asyncRoute(async (req, res) => {
    res.json({ tables: await tableService.list(req.venue!.id) });
  })
);

const createTableSchema = z.object({ label: z.string().min(1).max(60), code: z.string().min(1).max(30) });

tablesRoutes.post(
  "/",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createTableSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid table");
    res.status(201).json(await tableService.create(req.venue!.id, parsed.data.label, parsed.data.code));
  })
);

tablesRoutes.patch(
  "/:id/active",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const isActive = Boolean(req.body?.isActive);
    res.json(await tableService.setActive(req.venue!.id, req.params.id, isActive));
  })
);

tablesRoutes.get(
  "/:id/qr",
  requireAuth(...ADMIN_ROLES, "OPERATOR"),
  asyncRoute(async (req, res) => {
    const baseUrl = (req.query.baseUrl as string) || `${req.protocol}://${req.get("host")}`.replace(/:\d+$/, ":3000");
    const dataUrl = await tableService.qrCodeDataUrl(req.venue!.id, req.params.id, baseUrl);
    res.json({ dataUrl });
  })
);
