import { Router } from "express";
import { z } from "zod";
import type { CustomerSegmentKey, PriorityUsageDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { asyncRoute } from "../middleware/errorHandler";
import { requireAuth } from "../auth/middleware";
import { ValidationError } from "../errors";
import { requireUuidParams } from "../utils/validation";
import { acceptanceService } from "../services/acceptanceService";
import { requestStationService } from "../services/requestStationService";
import { queueService } from "../services/queueService";
import { membershipService } from "../services/membershipService";
import { queuePrivilegeService } from "../services/queuePrivilegeService";
import { loyaltyService } from "../services/loyaltyService";
import { suggestionService } from "../services/suggestionService";
import { feedbackService } from "../services/feedbackService";
import { menuService } from "../services/menuService";
import { eventService } from "../services/eventService";
import { crmService } from "../services/crmService";
import { notificationService } from "../services/notificationService";
import { newSongService } from "../services/newSongService";
import { analyticsService } from "../services/analyticsService";
import { auditLogService } from "../services/auditLogService";
import { broadcastAll } from "../realtime/io";

export const admin2aRoutes = Router();

const ADMIN_ROLES = ["VENUE_ADMIN", "SUPER_ADMIN"];
const ADMIN_OR_OPERATOR = [...ADMIN_ROLES, "OPERATOR"];

// ---------------------------------------------------------------------------
// Request acceptance modes (2A.12)
// ---------------------------------------------------------------------------

const acceptanceRulesSchema = z.object({
  mode: z.enum(["MANUAL", "AUTOMATIC", "HYBRID"]).optional(),
  memberAutoApprove: z.boolean().optional(),
  guestRequiresApproval: z.boolean().optional(),
  restrictedSongIds: z.array(z.string().uuid()).optional(),
  tablesRequiringApproval: z.array(z.string()).optional(),
  // Request Station "VERSION CHOICE": lets a venue keep version selection
  // operator-only instead of letting the customer pick at the kiosk.
  customerVersionChoiceEnabled: z.boolean().optional(),
});

admin2aRoutes.get(
  "/acceptance-rules",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json(await acceptanceService.getRules(req.venue!.id));
  })
);

admin2aRoutes.patch(
  "/acceptance-rules",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = acceptanceRulesSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid acceptance rules");
    const rules = await acceptanceService.upsertRules(req.venue!.id, parsed.data);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "ACCEPTANCE_RULES_UPDATED", undefined, parsed.data);
    res.json(rules);
  })
);

admin2aRoutes.get(
  "/pending-approvals",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json({ pending: await acceptanceService.listPending(req.venue!.id) });
  })
);

admin2aRoutes.post(
  "/pending-approvals/:id/approve",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const entry = await queueService.approveFromPending(req.venue!.id, req.params.id, req.auth!.userId);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "PENDING_APPROVAL_APPROVED", {
      type: "pending_approval",
      id: req.params.id,
    });
    await broadcastAll(req.venue!.id);
    res.status(201).json(entry);
  })
);

admin2aRoutes.post(
  "/pending-approvals/:id/reject",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.slice(0, 500) : undefined;
    await acceptanceService.reject(req.venue!.id, req.params.id, req.auth!.userId, reason);
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "PENDING_APPROVAL_REJECTED",
      { type: "pending_approval", id: req.params.id },
      { reason }
    );
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Request Stations
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/request-stations",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json({ stations: await requestStationService.list(req.venue!.id) });
  })
);

const createStationSchema = z.object({
  name: z.string().trim().min(1).max(60),
  tableId: z.string().uuid().optional().nullable(),
});

admin2aRoutes.post(
  "/request-stations",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createStationSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid station");
    res.status(201).json(await requestStationService.create(req.venue!.id, parsed.data));
  })
);

admin2aRoutes.delete(
  "/request-stations/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await requestStationService.delete(req.venue!.id, req.params.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Membership tiers + grants (2A.10)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/membership-tiers",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const includeInactive = req.query.includeInactive === "true";
    res.json({ tiers: await membershipService.listTiers(req.venue!.id, includeInactive) });
  })
);

const createTierSchema = z.object({
  key: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(120),
  priceAmount: z.number().min(0),
  currency: z.string().trim().max(10).optional(),
  billingPeriod: z.enum(["NONE", "MONTHLY", "YEARLY"]),
  benefits: z.record(z.string(), z.unknown()).optional(),
  sortOrder: z.number().int().optional(),
});

admin2aRoutes.post(
  "/membership-tiers",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createTierSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership tier");
    const tier = await membershipService.createTier(req.venue!.id, parsed.data);
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "MEMBERSHIP_TIER_CREATED",
      { type: "membership_tier", id: tier.id },
      { key: parsed.data.key, priceAmount: parsed.data.priceAmount }
    );
    res.status(201).json(tier);
  })
);

const updateTierSchema = createTierSchema.partial().extend({ isActive: z.boolean().optional() });

admin2aRoutes.patch(
  "/membership-tiers/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateTierSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership tier update");
    const tier = await membershipService.updateTier(req.venue!.id, req.params.id, parsed.data);
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "MEMBERSHIP_TIER_UPDATED",
      { type: "membership_tier", id: req.params.id },
      parsed.data
    );
    res.json(tier);
  })
);

admin2aRoutes.delete(
  "/membership-tiers/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await membershipService.deleteTier(req.venue!.id, req.params.id);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "MEMBERSHIP_TIER_DELETED", {
      type: "membership_tier",
      id: req.params.id,
    });
    res.status(204).end();
  })
);

const grantMembershipSchema = z.object({
  customerId: z.string().uuid(),
  tierId: z.string().uuid(),
  periodEnd: z.string().optional().nullable(),
  paymentProvider: z.string().trim().max(40).optional(),
  paymentReference: z.string().trim().max(200).optional().nullable(),
});

admin2aRoutes.post(
  "/memberships/grant",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = grantMembershipSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid membership grant");
    const { customerId, tierId, ...opts } = parsed.data;
    const membership = await membershipService.grantMembership(customerId, req.venue!.id, tierId, opts);
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "MEMBERSHIP_GRANTED",
      { type: "customer", id: customerId },
      { tierId }
    );
    res.status(201).json(membership);
  })
);

admin2aRoutes.post(
  "/memberships/:customerId/cancel",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("customerId"),
  asyncRoute(async (req, res) => {
    await membershipService.cancelMembership(req.params.customerId, req.venue!.id);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "MEMBERSHIP_CANCELED", {
      type: "customer",
      id: req.params.customerId,
    });
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Member queue privileges (2A.11)
// ---------------------------------------------------------------------------

const queueRulesSchema = z.object({
  preserveRotationPosition: z.boolean().optional(),
  maxPriorityUsesPerNight: z.number().int().min(0).optional().nullable(),
  maxPriorityUsesPerMonth: z.number().int().min(0).optional().nullable(),
  cooldownMinutes: z.number().int().min(0).optional().nullable(),
  disabledDuringPeak: z.boolean().optional(),
  peakStartTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  peakEndTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(),
  tierStrength: z.record(z.string(), z.number()).optional(),
  onePriorityUsePerCycle: z.boolean().optional(),
  noBackToBack: z.boolean().optional(),
});

admin2aRoutes.get(
  "/queue-privilege-rules",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json(await queuePrivilegeService.getRules(req.venue!.id));
  })
);

admin2aRoutes.patch(
  "/queue-privilege-rules",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = queueRulesSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid queue privilege rules");
    const rules = await queuePrivilegeService.upsertRules(req.venue!.id, parsed.data);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "QUEUE_PRIVILEGE_RULES_UPDATED", undefined, parsed.data);
    res.json(rules);
  })
);

admin2aRoutes.get(
  "/queue-privilege-usage",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const { rows } = await pool.query<{
      id: string;
      customer_id: string;
      customer_name: string | null;
      tier_key: string;
      used_at: Date;
      singer_name: string;
      song_title: string;
    }>(
      `select pul.id, pul.customer_id, c.name as customer_name, pul.tier_key, pul.used_at, q.singer_name, s.title as song_title
       from priority_usage_log pul
       join queue q on q.id = pul.queue_id
       join songs s on s.id = q.song_id
       left join customers c on c.id = pul.customer_id
       where pul.venue_id = $1
       order by pul.used_at desc limit 200`,
      [req.venue!.id]
    );
    const usage: PriorityUsageDTO[] = rows.map((r) => ({
      id: r.id,
      customerId: r.customer_id,
      customerName: r.customer_name,
      tierKey: r.tier_key,
      usedAt: r.used_at.toISOString(),
      singerName: r.singer_name,
      songTitle: r.song_title,
    }));
    res.json({ usage });
  })
);

// ---------------------------------------------------------------------------
// Loyalty + rewards (2A.13)
// ---------------------------------------------------------------------------

const loyaltyRulesSchema = z.object({
  earnRules: z.record(z.string(), z.number()).optional(),
  redemptionCatalog: z
    .array(z.object({ key: z.string(), label: z.string(), cost: z.number(), description: z.string().optional() }))
    .optional(),
});

admin2aRoutes.get(
  "/loyalty-rules",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json(await loyaltyService.getRules(req.venue!.id));
  })
);

admin2aRoutes.patch(
  "/loyalty-rules",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = loyaltyRulesSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid loyalty rules");
    const rules = await loyaltyService.upsertRules(req.venue!.id, parsed.data);
    await auditLogService.record(req.venue!.id, req.auth!.userId, "LOYALTY_RULES_UPDATED", undefined, parsed.data);
    res.json(rules);
  })
);

const adjustLoyaltySchema = z.object({
  customerId: z.string().uuid(),
  amount: z.number().int(),
  reason: z.string().trim().min(1).max(300),
});

admin2aRoutes.post(
  "/loyalty/adjust",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = adjustLoyaltySchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid loyalty adjustment");
    await loyaltyService.adjust(
      parsed.data.customerId,
      req.venue!.id,
      parsed.data.amount,
      parsed.data.reason,
      req.auth!.userId
    );
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "LOYALTY_MANUAL_ADJUSTMENT",
      { type: "customer", id: parsed.data.customerId },
      { amount: parsed.data.amount, reason: parsed.data.reason }
    );
    res.status(201).json(await loyaltyService.getSummary(parsed.data.customerId, req.venue!.id));
  })
);

// ---------------------------------------------------------------------------
// Song suggestions (2A.6)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/suggestions",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    res.json({ suggestions: await suggestionService.listForVenue(req.venue!.id, status) });
  })
);

const updateSuggestionSchema = z.object({
  status: z.enum(["SUGGESTED", "UNDER_REVIEW", "APPROVED", "ADDED", "UNAVAILABLE", "REJECTED"]),
  notes: z.string().trim().max(500).optional(),
  createdSongId: z.string().uuid().optional(),
});

admin2aRoutes.patch(
  "/suggestions/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateSuggestionSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid suggestion update");
    res.json(
      await suggestionService.updateStatus(
        req.venue!.id,
        req.params.id,
        parsed.data.status,
        parsed.data.notes,
        parsed.data.createdSongId
      )
    );
  })
);

// ---------------------------------------------------------------------------
// Customer feedback (2A.14)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/feedback",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    res.json({ feedback: await feedbackService.listForVenue(req.venue!.id, { status, category }) });
  })
);

admin2aRoutes.get(
  "/feedback/summary",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json(await feedbackService.summary(req.venue!.id));
  })
);

const updateFeedbackSchema = z.object({
  status: z.enum(["NEW", "REVIEWED", "IN_PROGRESS", "RESOLVED", "DISMISSED"]).optional(),
  category: z.enum(["OVERALL", "KARAOKE", "SONG_QUALITY", "OPERATOR_SERVICE", "MENU"]).optional(),
  adminNotes: z.string().trim().max(2000).optional(),
});

admin2aRoutes.patch(
  "/feedback/:id",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateFeedbackSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid feedback update");
    res.json(await feedbackService.update(req.venue!.id, req.params.id, req.auth!.userId, parsed.data));
  })
);

// ---------------------------------------------------------------------------
// Venue menu (2A.9)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/menu",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json({ categories: await menuService.getMenu(req.venue!.id, true) });
  })
);

const createCategorySchema = z.object({ name: z.string().trim().min(1).max(120), sortOrder: z.number().int().optional() });

admin2aRoutes.post(
  "/menu/categories",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid category");
    res.status(201).json(await menuService.createCategory(req.venue!.id, parsed.data.name, parsed.data.sortOrder));
  })
);

const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

admin2aRoutes.patch(
  "/menu/categories/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateCategorySchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid category update");
    await menuService.updateCategory(req.venue!.id, req.params.id, parsed.data);
    res.status(200).json({ updated: true });
  })
);

admin2aRoutes.delete(
  "/menu/categories/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await menuService.deleteCategory(req.venue!.id, req.params.id);
    res.status(204).end();
  })
);

const createItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().max(1000).optional(),
  priceAmount: z.number().min(0).optional(),
  currency: z.string().trim().max(10).optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

admin2aRoutes.post(
  "/menu/items",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createItemSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid menu item");
    const { categoryId, ...input } = parsed.data;
    res.status(201).json(await menuService.createItem(req.venue!.id, categoryId, input));
  })
);

const updateItemSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(1000).optional(),
  priceAmount: z.number().min(0).optional(),
  isAvailable: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

admin2aRoutes.patch(
  "/menu/items/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateItemSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid menu item update");
    res.json(await menuService.updateItem(req.venue!.id, req.params.id, parsed.data));
  })
);

admin2aRoutes.delete(
  "/menu/items/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await menuService.deleteItem(req.venue!.id, req.params.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Venue events (2A.5 / 2A.16)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/events",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    res.json({ events: await eventService.listAllForAdmin(req.venue!.id) });
  })
);

const createEventSchema = z.object({
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(2000).optional(),
  startsAt: z.string(),
  endsAt: z.string().optional(),
  isPublic: z.boolean().optional(),
});

admin2aRoutes.post(
  "/events",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid event");
    res.status(201).json(await eventService.create(req.venue!.id, parsed.data));
  })
);

const updateEventSchema = createEventSchema.partial();

admin2aRoutes.patch(
  "/events/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const parsed = updateEventSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid event update");
    res.json(await eventService.update(req.venue!.id, req.params.id, parsed.data));
  })
);

admin2aRoutes.delete(
  "/events/:id",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    await eventService.delete(req.venue!.id, req.params.id);
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// CRM (2A.8)
// ---------------------------------------------------------------------------

const CRM_SEGMENT_KEYS = [
  "BIRTHDAYS_THIS_MONTH",
  "REGULAR_SINGERS",
  "NEW_CUSTOMERS",
  "INACTIVE_CUSTOMERS",
  "PREMIUM_MEMBERS",
  "VIP_MEMBERS",
  "FREQUENT_INVITERS",
  "ACTIVE_THIS_WEEK",
  "ACTIVE_THIS_MONTH",
] as const satisfies readonly CustomerSegmentKey[];

const crmSegmentQuerySchema = z.enum(CRM_SEGMENT_KEYS).optional();

admin2aRoutes.get(
  "/crm/customers",
  requireAuth(...ADMIN_OR_OPERATOR),
  asyncRoute(async (req, res) => {
    const parsed = crmSegmentQuerySchema.safeParse(req.query.segment);
    if (!parsed.success) throw new ValidationError("Unrecognized customer segment");
    const search = typeof req.query.q === "string" ? req.query.q : undefined;
    res.json({ customers: await crmService.listForVenue(req.venue!.id, { segment: parsed.data, search }) });
  })
);

admin2aRoutes.get(
  "/crm/customers/:id",
  requireAuth(...ADMIN_OR_OPERATOR),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    res.json(await crmService.get(req.venue!.id, req.params.id));
  })
);

admin2aRoutes.patch(
  "/crm/customers/:id/marketing-consent",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("id"),
  asyncRoute(async (req, res) => {
    const consent = req.body?.consent;
    if (typeof consent !== "boolean") throw new ValidationError("consent must be a boolean");
    await crmService.updateMarketingConsent(req.venue!.id, req.params.id, consent);
    await auditLogService.record(
      req.venue!.id,
      req.auth!.userId,
      "MARKETING_CONSENT_CHANGED",
      { type: "customer", id: req.params.id },
      { consent }
    );
    res.status(204).end();
  })
);

// ---------------------------------------------------------------------------
// Announcements / notifications (2A.4 / 2A.5)
// ---------------------------------------------------------------------------

const announcementSchema = z.object({
  type: z.enum(["NEW_SONG", "EVENT", "PROMOTION", "MEMBERSHIP", "BIRTHDAY", "GENERAL", "SUGGESTION_AVAILABLE"]),
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(2000),
  // Omitted/null = every customer with a relationship to this venue (see
  // notificationService.broadcastAnnouncement) - the same 9 named segments
  // as crmSegmentQuerySchema above, kept in sync via CRM_SEGMENT_KEYS.
  segment: z.enum(CRM_SEGMENT_KEYS).optional().nullable(),
});

admin2aRoutes.post(
  "/announcements",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid announcement");
    res
      .status(201)
      .json(
        await notificationService.broadcastAnnouncement(req.venue!.id, { ...parsed.data, createdByUserId: req.auth!.userId })
      );
  })
);

admin2aRoutes.post(
  "/new-songs/:songId/announce",
  requireAuth(...ADMIN_ROLES),
  requireUuidParams("songId"),
  asyncRoute(async (req, res) => {
    const segment = typeof req.body?.segment === "string" ? req.body.segment : undefined;
    res.status(201).json(await newSongService.announce(req.venue!.id, req.params.songId, req.auth!.userId, segment));
  })
);

// ---------------------------------------------------------------------------
// Analytics (2A.18) + audit log (2A.19)
// ---------------------------------------------------------------------------

admin2aRoutes.get(
  "/analytics",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    const granularity = typeof req.query.granularity === "string" ? req.query.granularity : undefined;
    const from = typeof req.query.from === "string" ? req.query.from : undefined;
    const to = typeof req.query.to === "string" ? req.query.to : undefined;
    res.json(await analyticsService.getSummary(req.venue!.id, { granularity, from, to }));
  })
);

admin2aRoutes.get(
  "/audit-log",
  requireAuth(...ADMIN_ROLES),
  asyncRoute(async (req, res) => {
    res.json({ entries: await auditLogService.listForVenue(req.venue!.id) });
  })
);
