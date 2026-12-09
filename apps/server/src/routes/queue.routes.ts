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

/** Emergency stop: silence whatever is playing and put the display into "Please Stand By". */
queueRoutes.post(
  "/emergency-stop",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.emergencyStop(req.venue!.id, req.auth!.userId);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/resume-operation",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.resumeOperation(req.venue!.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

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
    await queueService.completeCurrent(req.venue!.id, req.params.id, req.auth!.userId);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/skip",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.skip(req.venue!.id, req.params.id, req.auth!.userId);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/no-show",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.markNoShow(req.venue!.id, req.params.id, req.auth!.userId);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.delete(
  "/:id",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.remove(req.venue!.id, req.params.id, req.auth!.userId);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

/** Operator picks which version of the song this entry will play. */
queueRoutes.post(
  "/:id/version",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const songVersionId = req.body?.songVersionId;
    if (typeof songVersionId !== "string") throw new ValidationError("songVersionId is required");
    const entry = await queueService.selectVersion(req.venue!.id, req.params.id, songVersionId);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

const directionSchema = z.enum(["UP", "DOWN", "RESET"]);

queueRoutes.post(
  "/:id/key-shift",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = directionSchema.safeParse(req.body?.direction);
    if (!parsed.success) throw new ValidationError("direction must be UP, DOWN, or RESET");
    const entry = await queueService.setKeyShift(req.venue!.id, req.params.id, parsed.data);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

queueRoutes.post(
  "/:id/tempo",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = directionSchema.safeParse(req.body?.direction);
    if (!parsed.success) throw new ValidationError("direction must be UP, DOWN, or RESET");
    const entry = await queueService.setTempo(req.venue!.id, req.params.id, parsed.data);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

queueRoutes.post(
  "/:id/guide-vocal",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    if (typeof req.body?.enabled !== "boolean") throw new ValidationError("enabled must be a boolean");
    const entry = await queueService.setGuideVocalEnabled(req.venue!.id, req.params.id, req.body.enabled);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

/** Singer announcement: shows "calling <singer>" on the display. */
queueRoutes.post(
  "/:id/call",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    const entry = await queueService.callSinger(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.json(entry);
  })
);

queueRoutes.post(
  "/:id/cancel-call",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.cancelCall(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

/** Singer rotation hold/release. */
queueRoutes.post(
  "/:id/hold",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.holdSinger(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);

queueRoutes.post(
  "/:id/release-hold",
  requireAuth(...OPERATOR_ROLES),
  asyncRoute(async (req, res) => {
    await queueService.releaseSinger(req.venue!.id, req.params.id);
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
