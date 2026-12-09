/**
 * Phase 2A customer ecosystem + Request Station DTOs (wire format - dates
 * are ISO strings over the network). Re-exported from ../index.ts.
 *
 * Covers: customer identity/onboarding (2A.1), performance history (2A.3),
 * notifications (2A.4), events (2A.5), song suggestions (2A.6), referrals
 * (2A.7), CRM (2A.8), menu (2A.9), memberships (2A.10), member queue
 * privileges (2A.11), request acceptance (2A.12), loyalty (2A.13),
 * feedback (2A.14), analytics (2A.18), audit log (2A.19) and the Request
 * Station kiosk identities.
 */

// ---------------------------------------------------------------------------
// Customer identity (2A.1)
// ---------------------------------------------------------------------------

export type CustomerStatus = "ACTIVE" | "INACTIVE" | "BLOCKED";

export type VerificationChannel = "PHONE" | "EMAIL";

export interface CustomerNotificationPrefs {
  inApp: boolean;
  email: boolean;
  whatsapp: boolean;
  push: boolean;
}

export interface CustomerDTO {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null; // YYYY-MM-DD
  profilePhotoUrl: string | null;
  preferredVenueId: string | null;
  marketingConsent: boolean;
  notificationPrefs: CustomerNotificationPrefs;
  status: CustomerStatus;
  phoneVerified: boolean;
  emailVerified: boolean;
  createdAt: string;
  lastActiveAt: string;
}

export interface StartVerificationPayload {
  channel: VerificationChannel;
  destination: string;
}

export interface StartVerificationResponse {
  verificationId: string;
  expiresAt: string;
  /** Only ever populated outside production (no real SMS/email gateway yet). */
  debugCode?: string;
}

export interface ConfirmVerificationPayload {
  verificationId: string;
  code: string;
  referralCode?: string;
  linkRequestId?: string;
}

export interface ConfirmVerificationResponse {
  customer: CustomerDTO;
}

export interface UpdateCustomerProfilePayload {
  name?: string;
  dateOfBirth?: string | null;
  preferredVenueId?: string | null;
  marketingConsent?: boolean;
  notificationPrefs?: Partial<CustomerNotificationPrefs>;
}

// ---------------------------------------------------------------------------
// Performance history + stats (2A.3)
// ---------------------------------------------------------------------------

export type PerformanceMilestone = "FIRST_PERFORMANCE" | "TEN_SONGS" | "FIFTY_SONGS" | "REGULAR_SINGER";

export interface PerformanceHistoryItemDTO {
  id: string;
  songTitle: string;
  artist: string;
  venueName: string;
  status: string;
  requestedAt: string;
  completedAt: string | null;
}

export interface CustomerPerformanceStatsDTO {
  totalPerformances: number;
  mostPerformedSong: { title: string; artist: string; count: number } | null;
  favoriteArtists: { artist: string; count: number }[];
  favoriteGenres: { genre: string; count: number }[];
  milestones: PerformanceMilestone[];
  recent: PerformanceHistoryItemDTO[];
}

// ---------------------------------------------------------------------------
// Memberships (2A.10)
// ---------------------------------------------------------------------------

export type BillingPeriod = "NONE" | "MONTHLY" | "YEARLY";

export type MembershipStatus = "ACTIVE" | "EXPIRED" | "CANCELED";

export interface MembershipTierDTO {
  id: string;
  venueId: string;
  key: string;
  name: string;
  priceAmount: number;
  currency: string;
  billingPeriod: BillingPeriod;
  benefits: Record<string, unknown>;
  sortOrder: number;
  isActive: boolean;
}

export interface CustomerMembershipDTO {
  id: string;
  tier: MembershipTierDTO;
  status: MembershipStatus;
  startedAt: string;
  currentPeriodEnd: string | null;
  autoRenew: boolean;
}

// ---------------------------------------------------------------------------
// Member queue privileges (2A.11)
// ---------------------------------------------------------------------------

export interface MemberQueueRulesDTO {
  preserveRotationPosition: boolean;
  maxPriorityUsesPerNight: number | null;
  maxPriorityUsesPerMonth: number | null;
  cooldownMinutes: number | null;
  disabledDuringPeak: boolean;
  peakStartTime: string | null; // "HH:MM"
  peakEndTime: string | null; // "HH:MM"
  tierStrength: Record<string, number>; // { "<tierKey>": <integer strength> }
  onePriorityUsePerCycle: boolean;
  noBackToBack: boolean;
}

export interface PriorityUsageDTO {
  id: string;
  customerId: string;
  customerName: string | null;
  tierKey: string;
  usedAt: string;
  singerName: string;
  songTitle: string;
}

// ---------------------------------------------------------------------------
// Request acceptance modes (2A.12)
// ---------------------------------------------------------------------------

export type AcceptanceMode = "MANUAL" | "AUTOMATIC" | "HYBRID";

export type ApprovalStatus = "AWAITING_APPROVAL" | "APPROVED" | "REJECTED" | "AUTO_APPROVED";

export interface RequestAcceptanceRulesDTO {
  mode: AcceptanceMode;
  memberAutoApprove: boolean;
  guestRequiresApproval: boolean;
  restrictedSongIds: string[];
  tablesRequiringApproval: string[];
  /** Request Station "VERSION CHOICE": false keeps version selection operator-only. */
  customerVersionChoiceEnabled: boolean;
}

export interface PendingApprovalDTO {
  id: string;
  songId: string;
  songTitle: string;
  songArtist: string;
  singerName: string;
  tableLabel: string | null;
  customerId: string | null;
  status: ApprovalStatus;
  createdAt: string;
  requestType: "SOLO" | "DUET" | "GROUP";
  participantNames: string[];
  privateNote: string | null;
  stationName: string | null;
}

// ---------------------------------------------------------------------------
// Loyalty + rewards (2A.13)
// ---------------------------------------------------------------------------

export type LoyaltyTxnType = "EARN" | "REDEEM" | "ADJUST";

export interface LoyaltyRewardDTO {
  key: string;
  label: string;
  cost: number;
  description?: string;
}

export interface LoyaltyRulesDTO {
  /** Points earned per activity key (VISIT/PERFORMANCE/REFERRAL/MEMBERSHIP/custom). */
  earnRules: Record<string, number>;
  redemptionCatalog: LoyaltyRewardDTO[];
}

export interface LoyaltyTransactionDTO {
  id: string;
  type: LoyaltyTxnType;
  amount: number;
  reason: string;
  createdAt: string;
}

export interface LoyaltySummaryDTO {
  balance: number;
  recentTransactions: LoyaltyTransactionDTO[];
  redemptionCatalog: LoyaltyRewardDTO[];
}

// ---------------------------------------------------------------------------
// Friends / invites / referrals (2A.7)
// ---------------------------------------------------------------------------

export interface ReferralLinkDTO {
  id: string;
  code: string;
  kind: string; // GENERAL | EVENT | SESSION
  url: string;
  usesCount: number;
  maxUses: number | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface ReferralActivityDTO {
  links: ReferralLinkDTO[];
  totalAccepted: number;
  recentAccepted: { referredName: string | null; redeemedAt: string }[];
}

export interface ResolvedReferralDTO {
  referrerName: string | null;
  kind: string;
}

// ---------------------------------------------------------------------------
// Song suggestions (2A.6)
// ---------------------------------------------------------------------------

export type SuggestionStatus = "SUGGESTED" | "UNDER_REVIEW" | "APPROVED" | "ADDED" | "UNAVAILABLE" | "REJECTED";

export interface SongSuggestionDTO {
  id: string;
  title: string;
  artist: string;
  status: SuggestionStatus;
  totalSuggestionCount: number;
  uniqueCustomerCount: number;
  firstSuggestedAt: string;
  latestSuggestionAt: string;
  createdSongId: string | null;
  /** Only present on the customer's own "my suggestions" list. */
  requestedByMe?: boolean;
}

// ---------------------------------------------------------------------------
// Customer feedback (2A.14)
// ---------------------------------------------------------------------------

export type FeedbackCategory = "OVERALL" | "KARAOKE" | "SONG_QUALITY" | "OPERATOR_SERVICE" | "MENU";

export type FeedbackStatus = "NEW" | "REVIEWED" | "IN_PROGRESS" | "RESOLVED" | "DISMISSED";

export interface SubmitFeedbackPayload {
  category?: FeedbackCategory;
  rating?: number | null;
  comment?: string | null;
  isPrivateComplaint?: boolean;
  wantsFollowup?: boolean;
  contactPhone?: string | null;
  contactEmail?: string | null;
}

export interface CustomerFeedbackDTO {
  id: string;
  category: FeedbackCategory;
  rating: number | null;
  comment: string | null;
  isPrivateComplaint: boolean;
  wantsFollowup: boolean;
  status: FeedbackStatus;
  createdAt: string;
}

export interface AdminFeedbackDTO extends CustomerFeedbackDTO {
  customerId: string | null;
  customerName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  adminNotes: string | null;
  resolvedAt: string | null;
}

export interface FeedbackSummaryDTO {
  newCount: number;
  privateComplaintOpenCount: number;
  averageRating: number | null;
}

// ---------------------------------------------------------------------------
// Notifications / announcements (2A.4)
// ---------------------------------------------------------------------------

export type AnnouncementType =
  | "NEW_SONG"
  | "EVENT"
  | "PROMOTION"
  | "MEMBERSHIP"
  | "BIRTHDAY"
  | "GENERAL"
  | "SUGGESTION_AVAILABLE";

export interface CustomerNotificationDTO {
  id: string;
  type: AnnouncementType;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface CustomerNotificationListDTO {
  items: CustomerNotificationDTO[];
  unreadCount: number;
}

export interface BroadcastAnnouncementResultDTO {
  announcementId: string;
  recipientCount: number;
}

// ---------------------------------------------------------------------------
// Customer segments + CRM (2A.8)
// ---------------------------------------------------------------------------

export type CustomerSegmentKey =
  | "BIRTHDAYS_THIS_MONTH"
  | "REGULAR_SINGERS"
  | "NEW_CUSTOMERS"
  | "INACTIVE_CUSTOMERS"
  | "PREMIUM_MEMBERS"
  | "VIP_MEMBERS"
  | "FREQUENT_INVITERS"
  | "ACTIVE_THIS_WEEK"
  | "ACTIVE_THIS_MONTH";

export type EngagementLevel = "NEW" | "ACTIVE" | "REGULAR" | "INACTIVE";

export interface CrmCustomerDTO {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  dateOfBirth: string | null;
  status: CustomerStatus;
  marketingConsent: boolean;
  firstVisitAt: string;
  lastVisitAt: string;
  visitCount: number;
  totalPerformances: number;
  favoriteGenres: { genre: string; count: number }[];
  favoriteArtists: { artist: string; count: number }[];
  membership: { tierName: string; status: MembershipStatus } | null;
  loyaltyBalance: number;
  referralCount: number;
  feedbackCount: number;
  engagementLevel: EngagementLevel;
}

// ---------------------------------------------------------------------------
// Venue events (2A.5 / 2A.16)
// ---------------------------------------------------------------------------

export interface VenueEventDTO {
  id: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  imageUrl: string | null;
  isPublic: boolean;
}

// ---------------------------------------------------------------------------
// Venue menu (2A.9)
// ---------------------------------------------------------------------------

export interface MenuItemDTO {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceAmount: number | null;
  currency: string;
  imageUrl: string | null;
  isAvailable: boolean;
  isFeatured: boolean;
  sortOrder: number;
}

export interface MenuCategoryDTO {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  items: MenuItemDTO[];
}

// ---------------------------------------------------------------------------
// Analytics (2A.18)
// ---------------------------------------------------------------------------

export type AnalyticsGranularity = "second" | "minute" | "hour" | "day" | "week" | "month" | "year";

export type AnalyticsMetric = "songRequests" | "completedPerformances" | "newCustomers" | "loyaltyRedemptions";

export interface AnalyticsPointDTO {
  bucket: string;
  value: number;
}

export interface AnalyticsSeriesDTO {
  metric: AnalyticsMetric;
  points: AnalyticsPointDTO[];
}

export interface AnalyticsBusiestPeriodsDTO {
  hour: string | null; // e.g. "21:00"
  day: string | null; // e.g. "Friday"
  week: string | null; // ISO start of week
  month: string | null; // ISO start of month
}

export interface AnalyticsSummaryDTO {
  granularity: AnalyticsGranularity;
  from: string;
  to: string;
  series: AnalyticsSeriesDTO[];
  busiest: AnalyticsBusiestPeriodsDTO;
}

// ---------------------------------------------------------------------------
// Admin audit log (2A.19)
// ---------------------------------------------------------------------------

export interface AuditLogEntryDTO {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
  userDisplayName: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Request Station identities
// ---------------------------------------------------------------------------

export interface RequestStationDTO {
  id: string;
  name: string;
  tableId: string | null;
  tableLabel: string | null;
  tableCode: string | null;
}
