import { Router } from "express";
import { z } from "zod";
import {
  PARTICIPANT_NAME_MAX_LENGTH,
  MAX_PARTICIPANT_NAMES,
  PRIVATE_NOTE_MAX_LENGTH,
  KEY_SHIFT_MIN_SEMITONES,
  KEY_SHIFT_MAX_SEMITONES,
  TEMPO_MIN_PERCENT,
  TEMPO_MAX_PERCENT,
  STATION_NAME_MAX_LENGTH,
} from "@gomok/shared";
import { queueService } from "../services/queueService";
import { acceptanceService } from "../services/acceptanceService";
import { asyncRoute } from "../middleware/errorHandler";
import { broadcastAll, broadcastRequestCreated, broadcastApprovalNeeded } from "../realtime/io";
import { NotFoundError, ValidationError } from "../errors";
import { createRequestLimiter, searchLimiter } from "../middleware/rateLimit";
import { requireUuidParams } from "../utils/validation";
import { optionalCustomerAuth } from "../auth/customerMiddleware";

export const requestsRoutes = Router();

const createRequestSchema = z.object({
  songId: z.string().uuid(),
  singerName: z.string().trim().min(1).max(60),
  tableCode: z.string().trim().max(30).optional().nullable(),
  clientRequestId: z.string().trim().min(1).max(100),
  // Request Station additions - all optional so the plain mobile/web request
  // flow (which never sends these) is byte-for-byte unaffected. Real
  // enforcement (version-choice-disabled fallback, key/tempo clamping to the
  // shared safe range, content-safety check on free text) happens
  // server-side in queueService.createRequest - this schema only rejects
  // obviously-malformed input before it gets that far.
  versionId: z.string().uuid().optional().nullable(),
  requestType: z.enum(["SOLO", "DUET", "GROUP"]).optional(),
  participantNames: z.array(z.string().trim().max(PARTICIPANT_NAME_MAX_LENGTH)).max(MAX_PARTICIPANT_NAMES).optional(),
  privateNote: z.string().trim().max(PRIVATE_NOTE_MAX_LENGTH).optional().nullable(),
  keyOffsetSemitones: z.number().int().min(KEY_SHIFT_MIN_SEMITONES).max(KEY_SHIFT_MAX_SEMITONES).optional(),
  tempoPercent: z.number().int().min(TEMPO_MIN_PERCENT).max(TEMPO_MAX_PERCENT).optional(),
  stationName: z.string().trim().max(STATION_NAME_MAX_LENGTH).optional().nullable(),
});

/**
 * Customer song request. Anonymous by default; a signed-in customer's
 * request is linked to their account (optionalCustomerAuth never rejects).
 * Depending on the venue's acceptance rules it either lands in the queue
 * (broadcast to everyone) or waits for an operator (staff are pinged).
 */
requestsRoutes.post(
  "/",
  createRequestLimiter,
  optionalCustomerAuth(),
  asyncRoute(async (req, res) => {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");

    const customerId = req.customerAuth?.customerId ?? null;
    const result = await queueService.createRequest(req.venue!.id, parsed.data, customerId);

    if (result.awaitingApproval) {
      if (result.pendingApprovalId) {
        const pending = await acceptanceService.listPending(req.venue!.id);
        const justCreated = pending.find((p) => p.id === result.pendingApprovalId);
        if (justCreated) broadcastApprovalNeeded(req.venue!.id, justCreated);
      }
    } else if (result.queueEntry) {
      broadcastRequestCreated(req.venue!.id, result.queueEntry);
      await broadcastAll(req.venue!.id);
    }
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

/** A customer's device checking on its own request (by the id createRequest returned). */
requestsRoutes.get(
  "/:id/status",
  searchLimiter,
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const status = await queueService.getPublicStatus(req.venue!.id, req.params.id);
    if (!status) throw new NotFoundError("Request");
    res.json(status);
  })
);

/** Customer cancels their own still-pending request. */
requestsRoutes.delete(
  "/:id",
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await queueService.cancelOwnRequest(req.venue!.id, req.params.id);
    await broadcastAll(req.venue!.id);
    res.status(204).end();
  })
);
