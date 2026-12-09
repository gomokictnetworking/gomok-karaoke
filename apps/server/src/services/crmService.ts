import type {
  CrmCustomerDTO,
  CustomerSegmentKey,
  CustomerStatus,
  EngagementLevel,
  MembershipStatus,
} from "@gomok/shared";
import { pool } from "../db/pool";
import { NotFoundError } from "../errors";
import { customerService } from "./customerService";
import { segmentService } from "./segmentService";

const LIST_LIMIT = 100;

const CRM_ROW_SELECT = `
  select
    c.id, c.name, c.phone, c.email, c.date_of_birth, c.status, c.marketing_consent,
    cvs.first_visit_at, cvs.last_visit_at, cvs.visit_count, cvs.total_performances,
    mt.name as tier_name, cm.status as membership_status,
    coalesce((select sum(lt.amount) from loyalty_transactions lt where lt.customer_id = c.id and lt.venue_id = $1), 0)::int as loyalty_balance,
    coalesce((select sum(rl.uses_count) from referral_links rl where rl.customer_id = c.id and rl.venue_id = $1), 0)::int as referral_count,
    coalesce((select count(*) from customer_feedback cf where cf.customer_id = c.id and cf.venue_id = $1), 0)::int as feedback_count
  from customers c
  join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
  left join customer_memberships cm on cm.customer_id = c.id and cm.venue_id = $1 and cm.status = 'ACTIVE'
  left join membership_tiers mt on mt.id = cm.tier_id
`;

type CrmRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  date_of_birth: Date | null;
  status: CustomerStatus;
  marketing_consent: boolean;
  first_visit_at: Date;
  last_visit_at: Date;
  visit_count: number;
  total_performances: number;
  tier_name: string | null;
  membership_status: MembershipStatus | null;
  loyalty_balance: number;
  referral_count: number;
  feedback_count: number;
};

export interface CrmListOptions {
  segment?: CustomerSegmentKey;
  search?: string;
}

function engagementLevel(row: CrmRow): EngagementLevel {
  const daysSinceVisit = (Date.now() - row.last_visit_at.getTime()) / (1000 * 60 * 60 * 24);
  const daysSinceFirst = (Date.now() - row.first_visit_at.getTime()) / (1000 * 60 * 60 * 24);
  if (daysSinceVisit >= 60) return "INACTIVE";
  if (daysSinceFirst <= 30) return "NEW";
  if (row.total_performances >= 5) return "REGULAR";
  return "ACTIVE";
}

function toDTO(
  row: CrmRow,
  favoriteGenres: { genre: string; count: number }[] = [],
  favoriteArtists: { artist: string; count: number }[] = []
): CrmCustomerDTO {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    dateOfBirth: row.date_of_birth ? row.date_of_birth.toISOString().slice(0, 10) : null,
    status: row.status,
    marketingConsent: row.marketing_consent,
    firstVisitAt: row.first_visit_at.toISOString(),
    lastVisitAt: row.last_visit_at.toISOString(),
    visitCount: row.visit_count,
    totalPerformances: row.total_performances,
    favoriteGenres,
    favoriteArtists,
    // membership_status is always set when tier_name is (both come from the same ACTIVE join).
    membership: row.tier_name ? { tierName: row.tier_name, status: row.membership_status as MembershipStatus } : null,
    loyaltyBalance: row.loyalty_balance,
    referralCount: row.referral_count,
    feedbackCount: row.feedback_count,
    engagementLevel: engagementLevel(row),
  };
}

export const crmService = {
  /**
   * The venue's CRM roster - optionally narrowed to a named segment
   * (reusing the exact same segmentService queries the notification
   * targeting uses, so "who would this announcement reach" and "who shows
   * up in this CRM filter" are always the same answer) and/or a free-text
   * name/phone/email search.
   */
  async listForVenue(venueId: string, opts: CrmListOptions = {}): Promise<CrmCustomerDTO[]> {
    let allowedIds: Set<string> | null = null;
    if (opts.segment) {
      allowedIds = new Set(await segmentService.resolveCustomerIds(venueId, opts.segment));
      if (allowedIds.size === 0) return [];
    }
    const search = opts.search?.trim();
    const { rows } = await pool.query<CrmRow>(
      `${CRM_ROW_SELECT}
       where ($2 = '' or c.name ilike '%' || $2 || '%' or c.phone ilike '%' || $2 || '%' or c.email ilike '%' || $2 || '%')
       order by cvs.last_visit_at desc
       limit $3`,
      [venueId, search ?? "", LIST_LIMIT]
    );
    const filtered = allowedIds ? rows.filter((r) => allowedIds!.has(r.id)) : rows;
    return filtered.map((r) => toDTO(r));
  },

  /** Single-customer detail view, with the richer performance-history fields a list view skips for cost reasons. */
  async get(venueId: string, customerId: string): Promise<CrmCustomerDTO> {
    const { rows } = await pool.query<CrmRow>(`${CRM_ROW_SELECT} where c.id = $2`, [venueId, customerId]);
    if (!rows[0]) throw new NotFoundError("Customer");
    const stats = await customerService.getPerformanceStats(customerId, venueId);
    return toDTO(rows[0], stats.favoriteGenres, stats.favoriteArtists);
  },

  async updateMarketingConsent(venueId: string, customerId: string, consent: boolean): Promise<void> {
    const owns = await pool.query("select 1 from customer_venue_stats where customer_id = $1 and venue_id = $2", [
      customerId,
      venueId,
    ]);
    if (!owns.rows[0]) throw new NotFoundError("Customer");
    await pool.query("update customers set marketing_consent = $1 where id = $2", [consent, customerId]);
  },
};
