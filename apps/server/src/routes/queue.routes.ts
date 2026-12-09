import { Router } from "express";
import { z } from "zod";
import { queueService } from "../services/queueService";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth } from "../auth/middleware";
import { broadcastAll } from "../realtime/io";
import { ValidationError } from "../errors";

export const queueRoutes = Router();

const OPERATOR_ROLES = ["OPERATOR", "VENUE_ADMIN", "SUPER_ADMIN"];

// Any authenticated staff member can view the queue; only operators/admins can change it.
queueRoutes.get(
  "/",
  requireAuth(...OPERATOR_ROLES, "STAFF"),
  asyncRoute(async (req, res) => {
    res.json(await queueService.getQueueSnapshot(req.venue!.id));
  })
);

const manualAddSchema = z.object({
  songId: z.string().uuid(),
  singerName: z.string().trim().min(1).max(60),
  tableCode: z.string().trim().max(30).optional().nullable(),
});

queueRoutes.post(
  "/manual",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = manualAddSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
    const entry = await queueService.manualAdd(req.venue!.id, parsed.data);
    await broadcastAll(req.venue!.id);
    res.status(201).json(entry);
  })
);

queueRoutes.post(
  "/:id/reorder",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const direction = req.body?.direction;
    if (direction !== "UP" && direction !== "DOWN") throw new ValidationError("direction must be UP or DOWN");
    await queueService.reorder(req.venue!.id, req.params.id, direction);
    const snapshot = await broadcastAll(req.venue!.id).then(() => queueService.getQueueSnapshot(req.venue!.id));
    res.json(snapshot);
  })
);

queueRoutes.post(
  "/:id/move",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const targetIndex = Number(req.body?.targetIndex);
    if (!Number.isInteger(targetIndex) || targetIndex < 0) throw new ValidationError("targetIndex must be a non-negative integer");
    await queueService.moveToIndex(req.venue!.id, req.params.id, targetIndex);
    await broadcastAll(req.venue!.id);
    res.json(await queueService.getQueueSnapshot(req.venue!.id));
  })
);

queueRoutes.post(
  "/:id/start",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const entry = await queueService.startPlayback(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

queueRoutes.post(
  "/:id/complete",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.completeCurrent(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/skip",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.skip(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/no-show",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.markNoShow(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.delete(
  "/:id",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.remove(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/replay",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const entry = await queueService.replay(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(201).json(entry);
  })
);
