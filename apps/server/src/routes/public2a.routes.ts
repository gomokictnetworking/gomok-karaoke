import { Router } from "express";
import { asyncRoute } from "../middleware/errorHandler";
import { publicVenueService } from "../services/publicVenueService";
import { searchLimiter } from "../middleware/rateLimit";

export const public2aRoutes = Router();

// Public venue page + SEO data (2A.16 / 2A.17).
public2aRoutes.get(
  "/venues/:slug",
  searchLimiter,
  asyncRoute(async (req, res) => {
    res.json(await publicVenueService.getPage(req.params.slug));
  })
);
