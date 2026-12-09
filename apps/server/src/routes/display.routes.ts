import { Router } from "express";
import { queueService } from "../services/queueService";
import { asyncRoute } from "../middleware/errorHandler";

export const displayRoutes = Router();

/**
 * Public on purpose: the TV/projector route never shows admin controls and
 * never requires a login, so its data feed doesn't either. It only ever
 * exposes what's already meant to be shown on a screen in the room.
 */
displayRoutes.get(
  "/",
  asyncRoute(async (req, res) => {
    res.json(await queueService.getDisplaySnapshot(req.venue!.id));
  })
);
