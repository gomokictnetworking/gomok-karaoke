var require_customer_routes = __commonJS({
  "../server/dist/routes/customer.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.customerRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var errorHandler_12 = require_errorHandler();
    var customerMiddleware_1 = require_customerMiddleware();
    var customerJwt_1 = require_customerJwt();
    var env_12 = require_env();
    var errors_1 = require_errors();
    var customerService_1 = require_customerService();
    var dashboardService_1 = require_dashboardService();
    var membershipService_1 = require_membershipService();
    var loyaltyService_1 = require_loyaltyService();
    var referralService_1 = require_referralService();
    var suggestionService_1 = require_suggestionService();
    var feedbackService_1 = require_feedbackService();
    var notificationService_1 = require_notificationService();
    var newSongService_1 = require_newSongService();
    var menuService_1 = require_menuService();
    var rateLimit_12 = require_rateLimit();
    exports2.customerRoutes = (0, express_12.Router)();
    var webOriginFor = () => env_12.env.webOrigins[0] ?? "http://localhost:3000";
    function setCustomerCookie(req, res, token) {
      res.cookie(customerMiddleware_1.CUSTOMER_AUTH_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.secure,
        maxAge: 30 * 24 * 60 * 60 * 1e3
      });
    }
    var startVerificationSchema = zod_1.z.object({
      channel: zod_1.z.enum(["PHONE", "EMAIL"]),
      destination: zod_1.z.string().trim().min(3).max(200)
    });
    exports2.customerRoutes.post("/auth/start-verification", rateLimit_12.loginLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = startVerificationSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
      const result = await customerService_1.customerService.startVerification(req.venue.tenantId, parsed.data.channel, parsed.data.destination);
      res.status(201).json(result);
    }));
    var confirmVerificationSchema = zod_1.z.object({
      verificationId: zod_1.z.string().uuid(),
      code: zod_1.z.string().trim().min(4).max(10),
      referralCode: zod_1.z.string().trim().max(20).optional(),
      linkRequestId: zod_1.z.string().uuid().optional()
    });
    exports2.customerRoutes.post("/auth/confirm-verification", rateLimit_12.loginLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = confirmVerificationSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid request");
      const { customerId, tenantId } = await customerService_1.customerService.confirmVerification(parsed.data.verificationId, parsed.data.code);
      await customerService_1.customerService.recordVisit(req.venue.id, customerId);
      if (parsed.data.linkRequestId) {
        await customerService_1.customerService.linkRequestToCustomer(req.venue.id, parsed.data.linkRequestId, customerId).catch(() => void 0);
      }
      if (parsed.data.referralCode) {
        await referralService_1.referralService.redeem(parsed.data.referralCode, customerId).catch(() => void 0);
      }
      const token = (0, customerJwt_1.signCustomerAuthToken)({ customerId, tenantId });
      setCustomerCookie(req, res, token);
      res.json({ customer: await customerService_1.customerService.getDTO(customerId) });
    }));
    exports2.customerRoutes.post("/auth/logout", (_req, res) => {
      res.clearCookie(customerMiddleware_1.CUSTOMER_AUTH_COOKIE_NAME);
      res.status(204).end();
    });
    exports2.customerRoutes.get("/me", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await customerService_1.customerService.getDTO(req.customerAuth.customerId));
    }));
    var updateProfileSchema = zod_1.z.object({
      name: zod_1.z.string().trim().max(120).optional(),
      dateOfBirth: zod_1.z.string().date().optional().nullable(),
      preferredVenueId: zod_1.z.string().uuid().optional().nullable(),
      marketingConsent: zod_1.z.boolean().optional(),
      notificationPrefs: zod_1.z.object({ inApp: zod_1.z.boolean().optional(), email: zod_1.z.boolean().optional(), whatsapp: zod_1.z.boolean().optional(), push: zod_1.z.boolean().optional() }).partial().optional()
    });
    exports2.customerRoutes.patch("/me", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateProfileSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid profile update");
      res.json(await customerService_1.customerService.updateProfile(req.customerAuth.customerId, parsed.data));
    }));
    exports2.customerRoutes.get("/dashboard", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const dashboard = await dashboardService_1.dashboardService.getDashboard(req.customerAuth.customerId, req.venue.id, req.venue.tenantId, webOriginFor());
      res.json(dashboard);
    }));
    exports2.customerRoutes.get("/performance-stats", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const crossVenue = req.query.allVenues === "true";
      res.json(await customerService_1.customerService.getPerformanceStats(req.customerAuth.customerId, crossVenue ? void 0 : req.venue.id));
    }));
    exports2.customerRoutes.get("/favorites", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ songs: await customerService_1.customerService.listFavoriteSongs(req.customerAuth.customerId) });
    }));
    exports2.customerRoutes.post("/favorites", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const songId = typeof req.body?.songId === "string" ? req.body.songId : "";
      if (!songId)
        throw new errors_1.ValidationError("songId is required");
      await customerService_1.customerService.addFavorite(req.customerAuth.customerId, songId);
      res.status(201).json({ favorited: true });
    }));
    exports2.customerRoutes.delete("/favorites/:songId", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await customerService_1.customerService.removeFavorite(req.customerAuth.customerId, req.params.songId);
      res.status(204).end();
    }));
    exports2.customerRoutes.get("/membership/tiers", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ tiers: await membershipService_1.membershipService.listTiers(req.venue.id) });
    }));
    exports2.customerRoutes.get("/membership", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await membershipService_1.membershipService.getActiveMembership(req.customerAuth.customerId, req.venue.id));
    }));
    exports2.customerRoutes.get("/loyalty", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await loyaltyService_1.loyaltyService.getSummary(req.customerAuth.customerId, req.venue.id));
    }));
    exports2.customerRoutes.post("/loyalty/redeem", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const rewardKey = typeof req.body?.rewardKey === "string" ? req.body.rewardKey : "";
      if (!rewardKey)
        throw new errors_1.ValidationError("rewardKey is required");
      const cost = await loyaltyService_1.loyaltyService.redeem(req.customerAuth.customerId, req.venue.id, rewardKey);
      res.json({ redeemed: true, cost });
    }));
    exports2.customerRoutes.get("/referrals", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await referralService_1.referralService.getActivity(req.customerAuth.customerId, req.venue.id, webOriginFor()));
    }));
    exports2.customerRoutes.post("/referrals/links", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const kind = typeof req.body?.kind === "string" ? req.body.kind : void 0;
      res.status(201).json(await referralService_1.referralService.createLink(req.customerAuth.customerId, req.venue.id, webOriginFor(), { kind }));
    }));
    exports2.customerRoutes.get("/referrals/resolve/:code", rateLimit_12.searchLimiter, (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const link = await referralService_1.referralService.resolveCode(req.params.code);
      res.json({ referrerName: link.referrer_name, kind: link.kind });
    }));
    var suggestSchema = zod_1.z.object({
      title: zod_1.z.string().trim().min(1).max(200),
      artist: zod_1.z.string().trim().min(1).max(200),
      singerName: zod_1.z.string().trim().max(60).optional()
    });
    exports2.customerRoutes.post("/suggestions", (0, customerMiddleware_1.optionalCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = suggestSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid suggestion");
      const customerId = req.customerAuth?.customerId ?? null;
      res.status(201).json(await suggestionService_1.suggestionService.suggest(req.venue.id, parsed.data.title, parsed.data.artist, customerId, parsed.data.singerName));
    }));
    exports2.customerRoutes.get("/suggestions/mine", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ suggestions: await suggestionService_1.suggestionService.listForCustomer(req.venue.id, req.customerAuth.customerId) });
    }));
    var feedbackSchema = zod_1.z.object({
      category: zod_1.z.enum(["OVERALL", "KARAOKE", "SONG_QUALITY", "OPERATOR_SERVICE", "MENU"]).optional(),
      rating: zod_1.z.number().int().min(1).max(5).optional().nullable(),
      comment: zod_1.z.string().trim().max(2e3).optional().nullable(),
      isPrivateComplaint: zod_1.z.boolean().optional(),
      wantsFollowup: zod_1.z.boolean().optional(),
      contactPhone: zod_1.z.string().trim().max(40).optional().nullable(),
      contactEmail: zod_1.z.string().trim().max(200).optional().nullable()
    });
    exports2.customerRoutes.post("/feedback", (0, customerMiddleware_1.optionalCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = feedbackSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid feedback");
      const customerId = req.customerAuth?.customerId ?? null;
      res.status(201).json(await feedbackService_1.feedbackService.submit(req.venue.id, customerId, parsed.data));
    }));
    exports2.customerRoutes.get("/feedback/mine", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ feedback: await feedbackService_1.feedbackService.listMine(req.customerAuth.customerId, req.venue.id) });
    }));
    exports2.customerRoutes.get("/notifications", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const [items, unreadCount] = await Promise.all([
        notificationService_1.notificationService.listForCustomer(req.customerAuth.customerId, req.venue.id),
        notificationService_1.notificationService.unreadCount(req.customerAuth.customerId, req.venue.id)
      ]);
      res.json({ items, unreadCount });
    }));
    exports2.customerRoutes.post("/notifications/:id/read", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await notificationService_1.notificationService.markRead(req.customerAuth.customerId, req.params.id);
      res.status(204).end();
    }));
    exports2.customerRoutes.post("/notifications/read-all", (0, customerMiddleware_1.requireCustomerAuth)(), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await notificationService_1.notificationService.markAllRead(req.customerAuth.customerId, req.venue.id);
      res.status(204).end();
    }));
    exports2.customerRoutes.get("/new-songs", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ songs: await newSongService_1.newSongService.listNew(req.venue.tenantId) });
    }));
    exports2.customerRoutes.get("/menu", (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ categories: await menuService_1.menuService.getMenu(req.venue.id) });
    }));
  }
});

