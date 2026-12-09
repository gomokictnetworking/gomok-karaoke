import { Router, Request, Response } from "express";
import { z } from "zod";
import { asyncRoute } from "../middleware/errorHandler";
import { requireCustomerAuth, optionalCustomerAuth, CUSTOMER_AUTH_COOKIE_NAME } from "../auth/customerMiddleware";
import { signCustomerAuthToken } from "../auth/customerJwt";
import { env } from "../env";
import { ValidationError } from "../errors";
import { customerService } from "../services/customerService";
import { dashboardService } from "../services/dashboardService";
import { membershipService } from "../services/membershipService";
import { loyaltyService } from "../services/loyaltyService";
import { referralService } from "../services/referralService";
import { suggestionService } from "../services/suggestionService";
import { feedbackService } from "../services/feedbackService";
import { notificationService } from "../services/notificationService";
import { newSongService } from "../services/newSongService";
import { menuService } from "../services/menuService";
import { loginLimiter, searchLimiter } from "../middleware/rateLimit";

export const customerRoutes = Router();

const webOriginFor = () => env.webOrigins[0] ?? "http://localhost:3000";

function setCustomerCookie(req: Request, res: Response, token: string) {
  res.cookie(CUSTOMER_AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: req.secure,
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

// ---------------------------------------------------------------------------
// Progressive onboarding (2A.1)
// ---------------------------------------------------------------------------

const startVerificationSchema = z.object({
  channel: z.enum(["PHONE", "EMAIL"]),
  destination: z.string().trim().min(3).max(200),
});

customerRoutes.post(
  "/auth/start-verification",
  loginLimiter,
  asyncRoute(async (req, res) => {
    const parsed = startVerificationSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
    const result = await customerService.startVerification(
      req.venue!.tenantId,
      parsed.data.channel,
      parsed.data.destination
    );
    res.status(201).json(result);
  })
);

const confirmVerificationSchema = z.object({
  verificationId: z.string().uuid(),
  code: z.string().trim().min(4).max(10),
  referralCode: z.string().trim().max(20).optional(),
  linkRequestId: z.string().uuid().optional(),
});

customerRoutes.post(
  "/auth/confirm-verification",
  loginLimiter,
  asyncRoute(async (req, res) => {
    const parsed = confirmVerificationSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
    const { customerId, tenantId } = await customerService.confirmVerification(
      parsed.data.verificationId,
      parsed.data.code
    );
    await customerService.recordVisit(req.venue!.id, customerId);
    if (parsed.data.linkRequestId) {
      await customerService
        .linkRequestToCustomer(req.venue!.id, parsed.data.linkRequestId, customerId)
        .catch(() => undefined);
    }
    if (parsed.data.referralCode) {
      await referralService.redeem(parsed.data.referralCode, customerId).catch(() => undefined);
    }
    const token = signCustomerAuthToken({ customerId, tenantId });
    setCustomerCookie(req, res, token);
    res.json({ customer: await customerService.getDTO(customerId) });
  })
);

customerRoutes.post("/auth/logout", (_req, res) => {
  res.clearCookie(CUSTOMER_AUTH_COOKIE_NAME);
  res.status(204).end();
});

// ---------------------------------------------------------------------------
// Profile + dashboard (2A.2 / 2A.3)
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/me",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json(await customerService.getDTO(req.customerAuth!.customerId));
  })
);

const updateProfileSchema = z.object({
  name: z.string().trim().max(120).optional(),
  dateOfBirth: z.string().date().optional().nullable(),
  preferredVenueId: z.string().uuid().optional().nullable(),
  marketingConsent: z.boolean().optional(),
  notificationPrefs: z
    .object({
      inApp: z.boolean().optional(),
      email: z.boolean().optional(),
      whatsapp: z.boolean().optional(),
      push: z.boolean().optional(),
    })
    .partial()
    .optional(),
});

customerRoutes.patch(
  "/me",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid profile update");
    res.json(await customerService.updateProfile(req.customerAuth!.customerId, parsed.data));
  })
);

customerRoutes.get(
  "/dashboard",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const dashboard = await dashboardService.getDashboard(
      req.customerAuth!.customerId,
      req.venue!.id,
      req.venue!.tenantId,
      webOriginFor()
    );
    res.json(dashboard);
  })
);

customerRoutes.get(
  "/performance-stats",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const crossVenue = req.query.allVenues === "true";
    res.json(
      await customerService.getPerformanceStats(req.customerAuth!.customerId, crossVenue ? undefined : req.venue!.id)
    );
  })
);

// ---------------------------------------------------------------------------
// Favorites
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/favorites",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json({ songs: await customerService.listFavoriteSongs(req.customerAuth!.customerId) });
  })
);

customerRoutes.post(
  "/favorites",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const songId = typeof req.body?.songId === "string" ? req.body.songId : "";
    if (!songId) throw new ValidationError("songId is required");
    await customerService.addFavorite(req.customerAuth!.customerId, songId);
    res.status(201).json({ favorited: true });
  })
);

customerRoutes.delete(
  "/favorites/:songId",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    await customerService.removeFavorite(req.customerAuth!.customerId, req.params.songId);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Membership (2A.10) + loyalty (2A.13)
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/membership/tiers",
  asyncRoute(async (req, res) => {
    res.json({ tiers: await membershipService.listTiers(req.venue!.id) });
  })
);

customerRoutes.get(
  "/membership",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json(await membershipService.getActiveMembership(req.customerAuth!.customerId, req.venue!.id));
  })
);

customerRoutes.get(
  "/loyalty",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json(await loyaltyService.getSummary(req.customerAuth!.customerId, req.venue!.id));
  })
);

customerRoutes.post(
  "/loyalty/redeem",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const rewardKey = typeof req.body?.rewardKey === "string" ? req.body.rewardKey : "";
    if (!rewardKey) throw new ValidationError("rewardKey is required");
    const cost = await loyaltyService.redeem(req.customerAuth!.customerId, req.venue!.id, rewardKey);
    res.json({ redeemed: true, cost });
  })
);

// ---------------------------------------------------------------------------
// Referrals (2A.7)
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/referrals",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json(await referralService.getActivity(req.customerAuth!.customerId, req.venue!.id, webOriginFor()));
  })
);

customerRoutes.post(
  "/referrals/links",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const kind = typeof req.body?.kind === "string" ? req.body.kind : undefined;
    res
      .status(201)
      .json(await referralService.createLink(req.customerAuth!.customerId, req.venue!.id, webOriginFor(), { kind }));
  })
);

customerRoutes.get(
  "/referrals/resolve/:code",
  searchLimiter,
  asyncRoute(async (req, res) => {
    const link = await referralService.resolveCode(req.params.code);
    res.json({ referrerName: link.referrer_name, kind: link.kind });
  })
);

// ---------------------------------------------------------------------------
// Song suggestions (2A.6)
// ---------------------------------------------------------------------------

const suggestSchema = z.object({
  title: z.string().trim().min(1).max(200),
  artist: z.string().trim().min(1).max(200),
  singerName: z.string().trim().max(60).optional(),
});

customerRoutes.post(
  "/suggestions",
  optionalCustomerAuth(),
  asyncRoute(async (req, res) => {
    const parsed = suggestSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid suggestion");
    const customerId = req.customerAuth?.customerId ?? null;
    res
      .status(201)
      .json(
        await suggestionService.suggest(
          req.venue!.id,
          parsed.data.title,
          parsed.data.artist,
          customerId,
          parsed.data.singerName
        )
      );
  })
);

customerRoutes.get(
  "/suggestions/mine",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json({ suggestions: await suggestionService.listForCustomer(req.venue!.id, req.customerAuth!.customerId) });
  })
);

// ---------------------------------------------------------------------------
// Feedback (2A.14)
// ---------------------------------------------------------------------------

const feedbackSchema = z.object({
  category: z.enum(["OVERALL", "KARAOKE", "SONG_QUALITY", "OPERATOR_SERVICE", "MENU"]).optional(),
  rating: z.number().int().min(1).max(5).optional().nullable(),
  comment: z.string().trim().max(2000).optional().nullable(),
  isPrivateComplaint: z.boolean().optional(),
  wantsFollowup: z.boolean().optional(),
  contactPhone: z.string().trim().max(40).optional().nullable(),
  contactEmail: z.string().trim().max(200).optional().nullable(),
});

customerRoutes.post(
  "/feedback",
  optionalCustomerAuth(),
  asyncRoute(async (req, res) => {
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid feedback");
    const customerId = req.customerAuth?.customerId ?? null;
    res.status(201).json(await feedbackService.submit(req.venue!.id, customerId, parsed.data));
  })
);

customerRoutes.get(
  "/feedback/mine",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    res.json({ feedback: await feedbackService.listMine(req.customerAuth!.customerId, req.venue!.id) });
  })
);

// ---------------------------------------------------------------------------
// Notifications / updates (2A.4)
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/notifications",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    const [items, unreadCount] = await Promise.all([
      notificationService.listForCustomer(req.customerAuth!.customerId, req.venue!.id),
      notificationService.unreadCount(req.customerAuth!.customerId, req.venue!.id),
    ]);
    res.json({ items, unreadCount });
  })
);

customerRoutes.post(
  "/notifications/:id/read",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    await notificationService.markRead(req.customerAuth!.customerId, req.params.id);
    res.status(204).end();
  })
);

customerRoutes.post(
  "/notifications/read-all",
  requireCustomerAuth(),
  asyncRoute(async (req, res) => {
    await notificationService.markAllRead(req.customerAuth!.customerId, req.venue!.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// New songs (2A.5) + menu (2A.9)
// ---------------------------------------------------------------------------

customerRoutes.get(
  "/new-songs",
  asyncRoute(async (req, res) => {
    res.json({ songs: await newSongService.listNew(req.venue!.tenantId) });
  })
);

customerRoutes.get(
  "/menu",
  asyncRoute(async (req, res) => {
    res.json({ categories: await menuService.getMenu(req.venue!.id) });
  })
);
