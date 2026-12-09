import { Router } from "express";
import { z } from "zod";
import { queueService } from "../services/queueService";
import { asyncRoute } from "../middleware/errorHandler";
import { broadcastAll, broadcastRequestCreated } from "../realtime/io";
import { ValidationError } from "../errors";

export const requestsRoutes = Router();

const createRequestSchema = z.object({
  songId: z.string().uuid(),
  singerName: z.string().trim().min(1).max(60),
  tableCode: z.string().trim().max(30).optional().nullable(),
  clientRequestId: z.string().trim().min(1).max(100),
});

requestsRoutes.post(
  "/",
  asyncRoute(async (req, res) => {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");

    const result = await queueService.createRequest(req.venue!.id, parsed.data);
    broadcastRequestCreated(req.venue!.id, result.queueEntry);
    await broadcastAll(req.venue!.id);
    res.status(201).json(result);
  })
);

/** Limited, privacy-conscious view for the customer's own screen (no other singers' names). */
requestsRoutes.get(
  "/public-queue",
  asyncRoute(async (req, res) => {
    const snapshot = await queueService.getPublicQueueSnapshot(req.venue!.id);
    res.json(snapshot);
  })
);
