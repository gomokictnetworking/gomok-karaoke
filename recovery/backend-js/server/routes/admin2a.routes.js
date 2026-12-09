var require_admin2a_routes = __commonJS({
  "../server/dist/routes/admin2a.routes.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.admin2aRoutes = void 0;
    var express_12 = require_express2();
    var zod_1 = require_zod();
    var pool_12 = require_pool();
    var errorHandler_12 = require_errorHandler();
    var middleware_1 = require_middleware();
    var errors_1 = require_errors();
    var validation_1 = require_validation2();
    var acceptanceService_1 = require_acceptanceService();
    var requestStationService_1 = require_requestStationService();
    var queueService_1 = require_queueService();
    var membershipService_1 = require_membershipService();
    var queuePrivilegeService_1 = require_queuePrivilegeService();
    var loyaltyService_1 = require_loyaltyService();
    var suggestionService_1 = require_suggestionService();
    var feedbackService_1 = require_feedbackService();
    var menuService_1 = require_menuService();
    var eventService_1 = require_eventService();
    var crmService_1 = require_crmService();
    var notificationService_1 = require_notificationService();
    var newSongService_1 = require_newSongService();
    var analyticsService_1 = require_analyticsService();
    var auditLogService_1 = require_auditLogService();
    var io_12 = require_io();
    exports2.admin2aRoutes = (0, express_12.Router)();
    var ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
    var ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"];
    var acceptanceRulesSchema = zod_1.z.object({
      mode: zod_1.z.enum(["MANUAL", "AUTOMATIC", "HYBRID"]).optional(),
      memberAutoApprove: zod_1.z.boolean().optional(),
      guestRequiresApproval: zod_1.z.boolean().optional(),
      restrictedSongIds: zod_1.z.array(zod_1.z.string().uuid()).optional(),
      tablesRequiringApproval: zod_1.z.array(zod_1.z.string()).optional(),
      // Request Station "VERSION CHOICE": lets a venue keep version selection
      // operator-only instead of letting the customer pick at the kiosk.
      customerVersionChoiceEnabled: zod_1.z.boolean().optional()
    });
    exports2.admin2aRoutes.get("/acceptance-rules", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await acceptanceService_1.acceptanceService.getRules(req.venue.id));
    }));
    exports2.admin2aRoutes.patch("/acceptance-rules", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = acceptanceRulesSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid acceptance rules");
      const rules = await acceptanceService_1.acceptanceService.upsertRules(req.venue.id, parsed.data);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "ACCEPTANCE_RULES_UPDATED", void 0, parsed.data);
      res.json(rules);
    }));
    exports2.admin2aRoutes.get("/pending-approvals", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ pending: await acceptanceService_1.acceptanceService.listPending(req.venue.id) });
    }));
    exports2.admin2aRoutes.post("/pending-approvals/:id/approve", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const entry = await queueService_1.queueService.approveFromPending(req.venue.id, req.params.id, req.auth.userId);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "PENDING_APPROVAL_APPROVED", { type: "pending_approval", id: req.params.id });
      await (0, io_12.broadcastAll)(req.venue.id);
      res.status(201).json(entry);
    }));
    exports2.admin2aRoutes.post("/pending-approvals/:id/reject", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const reason = typeof req.body?.reason === "string" ? req.body.reason.slice(0, 500) : void 0;
      await acceptanceService_1.acceptanceService.reject(req.venue.id, req.params.id, req.auth.userId, reason);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "PENDING_APPROVAL_REJECTED", { type: "pending_approval", id: req.params.id }, { reason });
      res.status(204).end();
    }));
    exports2.admin2aRoutes.get("/request-stations", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ stations: await requestStationService_1.requestStationService.list(req.venue.id) });
    }));
    var createStationSchema = zod_1.z.object({
      name: zod_1.z.string().trim().min(1).max(60),
      tableId: zod_1.z.string().uuid().optional().nullable()
    });
    exports2.admin2aRoutes.post("/request-stations", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createStationSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid station");
      res.status(201).json(await requestStationService_1.requestStationService.create(req.venue.id, parsed.data));
    }));
    exports2.admin2aRoutes.delete("/request-stations/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await requestStationService_1.requestStationService.delete(req.venue.id, req.params.id);
      res.status(204).end();
    }));
    exports2.admin2aRoutes.get("/membership-tiers", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const includeInactive = req.query.includeInactive === "true";
      res.json({ tiers: await membershipService_1.membershipService.listTiers(req.venue.id, includeInactive) });
    }));
    var createTierSchema = zod_1.z.object({
      key: zod_1.z.string().trim().min(1).max(40),
      name: zod_1.z.string().trim().min(1).max(120),
      priceAmount: zod_1.z.number().min(0),
      currency: zod_1.z.string().trim().max(10).optional(),
      billingPeriod: zod_1.z.enum(["NONE", "MONTHLY", "YEARLY"]),
      benefits: zod_1.z.record(zod_1.z.string(), zod_1.z.unknown()).optional(),
      sortOrder: zod_1.z.number().int().optional()
    });
    exports2.admin2aRoutes.post("/membership-tiers", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createTierSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership tier");
      const tier = await membershipService_1.membershipService.createTier(req.venue.id, parsed.data);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MEMBERSHIP_TIER_CREATED", { type: "membership_tier", id: tier.id }, { key: parsed.data.key, priceAmount: parsed.data.priceAmount });
      res.status(201).json(tier);
    }));
    var updateTierSchema = createTierSchema.partial().extend({ isActive: zod_1.z.boolean().optional() });
    exports2.admin2aRoutes.patch("/membership-tiers/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateTierSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership tier update");
      const tier = await membershipService_1.membershipService.updateTier(req.venue.id, req.params.id, parsed.data);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MEMBERSHIP_TIER_UPDATED", { type: "membership_tier", id: req.params.id }, parsed.data);
      res.json(tier);
    }));
    exports2.admin2aRoutes.delete("/membership-tiers/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await membershipService_1.membershipService.deleteTier(req.venue.id, req.params.id);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MEMBERSHIP_TIER_DELETED", { type: "membership_tier", id: req.params.id });
      res.status(204).end();
    }));
    var grantMembershipSchema = zod_1.z.object({
      customerId: zod_1.z.string().uuid(),
      tierId: zod_1.z.string().uuid(),
      periodEnd: zod_1.z.string().optional().nullable(),
      paymentProvider: zod_1.z.string().trim().max(40).optional(),
      paymentReference: zod_1.z.string().trim().max(200).optional().nullable()
    });
    exports2.admin2aRoutes.post("/memberships/grant", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = grantMembershipSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership grant");
      const { customerId, tierId, ...opts } = parsed.data;
      const membership = await membershipService_1.membershipService.grantMembership(customerId, req.venue.id, tierId, opts);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MEMBERSHIP_GRANTED", { type: "customer", id: customerId }, { tierId });
      res.status(201).json(membership);
    }));
    exports2.admin2aRoutes.post("/memberships/:customerId/cancel", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("customerId"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await membershipService_1.membershipService.cancelMembership(req.params.customerId, req.venue.id);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MEMBERSHIP_CANCELED", { type: "customer", id: req.params.customerId });
      res.status(204).end();
    }));
    var queueRulesSchema = zod_1.z.object({
      preserveRotationPosition: zod_1.z.boolean().optional(),
      maxPriorityUsesPerNight: zod_1.z.number().int().min(0).optional().nullable(),
      maxPriorityUsesPerMonth: zod_1.z.number().int().min(0).optional().nullable(),
      cooldownMinutes: zod_1.z.number().int().min(0).optional().nullable(),
      disabledDuringPeak: zod_1.z.boolean().optional(),
      peakStartTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      peakEndTime: zod_1.z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
      tierStrength: zod_1.z.record(zod_1.z.string(), zod_1.z.number()).optional(),
      onePriorityUsePerCycle: zod_1.z.boolean().optional(),
      noBackToBack: zod_1.z.boolean().optional()
    });
    exports2.admin2aRoutes.get("/queue-privilege-rules", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await queuePrivilegeService_1.queuePrivilegeService.getRules(req.venue.id));
    }));
    exports2.admin2aRoutes.patch("/queue-privilege-rules", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = queueRulesSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid queue privilege rules");
      const rules = await queuePrivilegeService_1.queuePrivilegeService.upsertRules(req.venue.id, parsed.data);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "QUEUE_PRIVILEGE_RULES_UPDATED", void 0, parsed.data);
      res.json(rules);
    }));
    exports2.admin2aRoutes.get("/queue-privilege-usage", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const { rows } = await pool_12.pool.query(`select pul.id, pul.customer_id, c.name as customer_name, pul.tier_key, pul.used_at, q.singer_name, s.title as song_title
       from priority_usage_log pul
       join queue q on q.id = pul.queue_id
       join songs s on s.id = q.song_id
       left join customers c on c.id = pul.customer_id
       where pul.venue_id = $1
       order by pul.used_at desc limit 200`, [req.venue.id]);
      res.json({
        usage: rows.map((r) => ({
          id: r.id,
          customerId: r.customer_id,
          customerName: r.customer_name,
          tierKey: r.tier_key,
          usedAt: r.used_at.toISOString(),
          singerName: r.singer_name,
          songTitle: r.song_title
        }))
      });
    }));
    var loyaltyRulesSchema = zod_1.z.object({
      earnRules: zod_1.z.record(zod_1.z.string(), zod_1.z.number()).optional(),
      redemptionCatalog: zod_1.z.array(zod_1.z.object({ key: zod_1.z.string(), label: zod_1.z.string(), cost: zod_1.z.number(), description: zod_1.z.string().optional() })).optional()
    });
    exports2.admin2aRoutes.get("/loyalty-rules", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await loyaltyService_1.loyaltyService.getRules(req.venue.id));
    }));
    exports2.admin2aRoutes.patch("/loyalty-rules", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = loyaltyRulesSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid loyalty rules");
      const rules = await loyaltyService_1.loyaltyService.upsertRules(req.venue.id, parsed.data);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "LOYALTY_RULES_UPDATED", void 0, parsed.data);
      res.json(rules);
    }));
    var adjustLoyaltySchema = zod_1.z.object({ customerId: zod_1.z.string().uuid(), amount: zod_1.z.number().int(), reason: zod_1.z.string().trim().min(1).max(300) });
    exports2.admin2aRoutes.post("/loyalty/adjust", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = adjustLoyaltySchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid loyalty adjustment");
      await loyaltyService_1.loyaltyService.adjust(parsed.data.customerId, req.venue.id, parsed.data.amount, parsed.data.reason, req.auth.userId);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "LOYALTY_MANUAL_ADJUSTMENT", { type: "customer", id: parsed.data.customerId }, {
        amount: parsed.data.amount,
        reason: parsed.data.reason
      });
      res.status(201).json(await loyaltyService_1.loyaltyService.getSummary(parsed.data.customerId, req.venue.id));
    }));
    exports2.admin2aRoutes.get("/suggestions", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const status = typeof req.query.status === "string" ? req.query.status : void 0;
      res.json({ suggestions: await suggestionService_1.suggestionService.listForVenue(req.venue.id, status) });
    }));
    var updateSuggestionSchema = zod_1.z.object({
      status: zod_1.z.enum(["SUGGESTED", "UNDER_REVIEW", "APPROVED", "ADDED", "UNAVAILABLE", "REJECTED"]),
      notes: zod_1.z.string().trim().max(500).optional(),
      createdSongId: zod_1.z.string().uuid().optional()
    });
    exports2.admin2aRoutes.patch("/suggestions/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateSuggestionSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid suggestion update");
      res.json(await suggestionService_1.suggestionService.updateStatus(req.venue.id, req.params.id, parsed.data.status, parsed.data.notes, parsed.data.createdSongId));
    }));
    exports2.admin2aRoutes.get("/feedback", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const status = typeof req.query.status === "string" ? req.query.status : void 0;
      const category = typeof req.query.category === "string" ? req.query.category : void 0;
      res.json({ feedback: await feedbackService_1.feedbackService.listForVenue(req.venue.id, { status, category }) });
    }));
    exports2.admin2aRoutes.get("/feedback/summary", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await feedbackService_1.feedbackService.summary(req.venue.id));
    }));
    var updateFeedbackSchema = zod_1.z.object({
      status: zod_1.z.enum(["NEW", "REVIEWED", "IN_PROGRESS", "RESOLVED", "DISMISSED"]).optional(),
      category: zod_1.z.enum(["OVERALL", "KARAOKE", "SONG_QUALITY", "OPERATOR_SERVICE", "MENU"]).optional(),
      adminNotes: zod_1.z.string().trim().max(2e3).optional()
    });
    exports2.admin2aRoutes.patch("/feedback/:id", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateFeedbackSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid feedback update");
      res.json(await feedbackService_1.feedbackService.update(req.venue.id, req.params.id, req.auth.userId, parsed.data));
    }));
    exports2.admin2aRoutes.get("/menu", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ categories: await menuService_1.menuService.getMenu(req.venue.id, true) });
    }));
    var createCategorySchema = zod_1.z.object({ name: zod_1.z.string().trim().min(1).max(120), sortOrder: zod_1.z.number().int().optional() });
    exports2.admin2aRoutes.post("/menu/categories", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createCategorySchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid category");
      res.status(201).json(await menuService_1.menuService.createCategory(req.venue.id, parsed.data.name, parsed.data.sortOrder));
    }));
    var updateCategorySchema = zod_1.z.object({ name: zod_1.z.string().trim().min(1).max(120).optional(), sortOrder: zod_1.z.number().int().optional(), isActive: zod_1.z.boolean().optional() });
    exports2.admin2aRoutes.patch("/menu/categories/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateCategorySchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid category update");
      await menuService_1.menuService.updateCategory(req.venue.id, req.params.id, parsed.data);
      res.status(200).json({ updated: true });
    }));
    exports2.admin2aRoutes.delete("/menu/categories/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await menuService_1.menuService.deleteCategory(req.venue.id, req.params.id);
      res.status(204).end();
    }));
    var createItemSchema = zod_1.z.object({
      categoryId: zod_1.z.string().uuid(),
      name: zod_1.z.string().trim().min(1).max(160),
      description: zod_1.z.string().trim().max(1e3).optional(),
      priceAmount: zod_1.z.number().min(0).optional(),
      currency: zod_1.z.string().trim().max(10).optional(),
      isFeatured: zod_1.z.boolean().optional(),
      sortOrder: zod_1.z.number().int().optional()
    });
    exports2.admin2aRoutes.post("/menu/items", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createItemSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid menu item");
      const { categoryId, ...input } = parsed.data;
      res.status(201).json(await menuService_1.menuService.createItem(req.venue.id, categoryId, input));
    }));
    var updateItemSchema = zod_1.z.object({
      name: zod_1.z.string().trim().min(1).max(160).optional(),
      description: zod_1.z.string().trim().max(1e3).optional(),
      priceAmount: zod_1.z.number().min(0).optional(),
      isAvailable: zod_1.z.boolean().optional(),
      isFeatured: zod_1.z.boolean().optional(),
      sortOrder: zod_1.z.number().int().optional()
    });
    exports2.admin2aRoutes.patch("/menu/items/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateItemSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid menu item update");
      res.json(await menuService_1.menuService.updateItem(req.venue.id, req.params.id, parsed.data));
    }));
    exports2.admin2aRoutes.delete("/menu/items/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await menuService_1.menuService.deleteItem(req.venue.id, req.params.id);
      res.status(204).end();
    }));
    exports2.admin2aRoutes.get("/events", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ events: await eventService_1.eventService.listAllForAdmin(req.venue.id) });
    }));
    var createEventSchema = zod_1.z.object({
      title: zod_1.z.string().trim().min(1).max(160),
      description: zod_1.z.string().trim().max(2e3).optional(),
      startsAt: zod_1.z.string(),
      endsAt: zod_1.z.string().optional(),
      isPublic: zod_1.z.boolean().optional()
    });
    exports2.admin2aRoutes.post("/events", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = createEventSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid event");
      res.status(201).json(await eventService_1.eventService.create(req.venue.id, parsed.data));
    }));
    var updateEventSchema = createEventSchema.partial();
    exports2.admin2aRoutes.patch("/events/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = updateEventSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid event update");
      res.json(await eventService_1.eventService.update(req.venue.id, req.params.id, parsed.data));
    }));
    exports2.admin2aRoutes.delete("/events/:id", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      await eventService_1.eventService.delete(req.venue.id, req.params.id);
      res.status(204).end();
    }));
    var CRM_SEGMENT_KEYS = [
      "BIRTHDAYS_THIS_MONTH",
      "REGULAR_SINGERS",
      "NEW_CUSTOMERS",
      "INACTIVE_CUSTOMERS",
      "PREMIUM_MEMBERS",
      "VIP_MEMBERS",
      "FREQUENT_INVITERS",
      "ACTIVE_THIS_WEEK",
      "ACTIVE_THIS_MONTH"
    ];
    var crmSegmentQuerySchema = zod_1.z.enum(CRM_SEGMENT_KEYS).optional();
    exports2.admin2aRoutes.get("/crm/customers", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = crmSegmentQuerySchema.safeParse(req.query.segment);
      if (!parsed.success)
        throw new errors_1.ValidationError("Unrecognized customer segment");
      const search = typeof req.query.q === "string" ? req.query.q : void 0;
      res.json({ customers: await crmService_1.crmService.listForVenue(req.venue.id, { segment: parsed.data, search }) });
    }));
    exports2.admin2aRoutes.get("/crm/customers/:id", (0, middleware_1.requireAuth)(...ADMIN_OR_OPERATOR), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json(await crmService_1.crmService.get(req.venue.id, req.params.id));
    }));
    exports2.admin2aRoutes.patch("/crm/customers/:id/marketing-consent", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("id"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const consent = req.body?.consent;
      if (typeof consent !== "boolean")
        throw new errors_1.ValidationError("consent must be a boolean");
      await crmService_1.crmService.updateMarketingConsent(req.venue.id, req.params.id, consent);
      await auditLogService_1.auditLogService.record(req.venue.id, req.auth.userId, "MARKETING_CONSENT_CHANGED", { type: "customer", id: req.params.id }, { consent });
      res.status(204).end();
    }));
    var announcementSchema = zod_1.z.object({
      type: zod_1.z.enum(["NEW_SONG", "EVENT", "PROMOTION", "MEMBERSHIP", "BIRTHDAY", "GENERAL", "SUGGESTION_AVAILABLE"]),
      title: zod_1.z.string().trim().min(1).max(160),
      body: zod_1.z.string().trim().min(1).max(2e3),
      // Omitted/null = every customer with a relationship to this venue (see
      // notificationService.broadcastAnnouncement) - the same 9 named segments
      // as crmSegmentQuerySchema above, kept in sync via CRM_SEGMENT_KEYS.
      segment: zod_1.z.enum(CRM_SEGMENT_KEYS).optional().nullable()
    });
    exports2.admin2aRoutes.post("/announcements", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const parsed = announcementSchema.safeParse(req.body);
      if (!parsed.success)
        throw new errors_1.ValidationError(parsed.error.issues[0]?.message ?? "Invalid announcement");
      res.status(201).json(await notificationService_1.notificationService.broadcastAnnouncement(req.venue.id, { ...parsed.data, createdByUserId: req.auth.userId }));
    }));
    exports2.admin2aRoutes.post("/new-songs/:songId/announce", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, validation_1.requireUuidParams)("songId"), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const segment = typeof req.body?.segment === "string" ? req.body.segment : void 0;
      res.status(201).json(await newSongService_1.newSongService.announce(req.venue.id, req.params.songId, req.auth.userId, segment));
    }));
    exports2.admin2aRoutes.get("/analytics", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      const granularity = typeof req.query.granularity === "string" ? req.query.granularity : void 0;
      const from = typeof req.query.from === "string" ? req.query.from : void 0;
      const to = typeof req.query.to === "string" ? req.query.to : void 0;
      res.json(await analyticsService_1.analyticsService.getSummary(req.venue.id, { granularity, from, to }));
    }));
    exports2.admin2aRoutes.get("/audit-log", (0, middleware_1.requireAuth)(...ADMIN_ROLES), (0, errorHandler_12.asyncRoute)(async (req, res) => {
      res.json({ entries: await auditLogService_1.auditLogService.listForVenue(req.venue.id) });
    }));
  }
});

