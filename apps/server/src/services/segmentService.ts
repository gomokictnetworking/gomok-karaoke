import type { CustomerSegmentKey } from "@gomok/shared";
import { pool } from "../db/pool";

const SEGMENT_QUERIES: Record<CustomerSegmentKey, string> = {
  BIRTHDAYS_THIS_MONTH: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where c.date_of_birth is not null and extract(month from c.date_of_birth) = extract(month from current_date)`,
  REGULAR_SINGERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where cvs.total_performances >= 5`,
  NEW_CUSTOMERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where cvs.first_visit_at >= now() - interval '30 days'`,
  INACTIVE_CUSTOMERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where cvs.last_visit_at < now() - interval '60 days'`,
  PREMIUM_MEMBERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    join customer_memberships cm on cm.customer_id = c.id and cm.venue_id = $1 and cm.status = 'ACTIVE'
    join membership_tiers mt on mt.id = cm.tier_id and mt.key ilike 'PREMIUM'`,
  VIP_MEMBERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    join customer_memberships cm on cm.customer_id = c.id and cm.venue_id = $1 and cm.status = 'ACTIVE'
    join membership_tiers mt on mt.id = cm.tier_id and mt.key ilike 'VIP'`,
  FREQUENT_INVITERS: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    join referral_links rl on rl.customer_id = c.id and rl.venue_id = $1
    group by c.id having sum(rl.uses_count) >= 3`,
  ACTIVE_THIS_WEEK: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where cvs.last_visit_at >= now() - interval '7 days'`,
  ACTIVE_THIS_MONTH: `
    select c.id from customers c
    join customer_venue_stats cvs on cvs.customer_id = c.id and cvs.venue_id = $1
    where cvs.last_visit_at >= now() - interval '30 days'`,
};

export const segmentService = {
  async resolveCustomerIds(venueId: string, segment: CustomerSegmentKey): Promise<string[]> {
    const { rows } = await pool.query<{ id: string }>(SEGMENT_QUERIES[segment], [venueId]);
    return rows.map((r) => r.id);
  },

  /** Every venue-relationship customer, for the "no segment filter = everyone" case (used by notificationService). */
  async allCustomerIdsForVenue(venueId: string): Promise<string[]> {
    const { rows } = await pool.query<{ customer_id: string }>(
      "select customer_id from customer_venue_stats where venue_id = $1",
      [venueId]
    );
    return rows.map((r) => r.customer_id);
  },
};
