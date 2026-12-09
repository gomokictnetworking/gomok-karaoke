import type { BillingPeriod, CustomerMembershipDTO, MembershipStatus, MembershipTierDTO } from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { ConflictError, NotFoundError, ValidationError } from "../errors";

type MembershipTierRow = {
  id: string;
  venue_id: string;
  key: string;
  name: string;
  price_amount: string | number; // numeric(10, 2) comes back from pg as a string
  currency: string;
  billing_period: BillingPeriod;
  benefits: Record<string, unknown> | null;
  sort_order: number;
  is_active: boolean;
};

type ActiveMembershipRow = {
  membership_id: string;
  membership_status: MembershipStatus;
  started_at: Date;
  current_period_end: Date | null;
  auto_renew: boolean;
  tier_id: string;
  tier_venue_id: string;
  tier_key: string;
  tier_name: string;
  tier_price_amount: string | number;
  tier_currency: string;
  tier_billing_period: BillingPeriod;
  tier_benefits: Record<string, unknown> | null;
  tier_sort_order: number;
  tier_is_active: boolean;
};

export interface CreateMembershipTierInput {
  key: string;
  name: string;
  priceAmount: number;
  currency?: string;
  billingPeriod: BillingPeriod;
  benefits?: Record<string, unknown>;
  sortOrder?: number;
}

export interface UpdateMembershipTierInput {
  name?: string;
  priceAmount?: number;
  currency?: string;
  billingPeriod?: BillingPeriod;
  benefits?: Record<string, unknown>;
  sortOrder?: number;
  isActive?: boolean;
}

export interface GrantMembershipOptions {
  periodEnd?: string | null;
  paymentProvider?: string;
  paymentReference?: string | null;
}

function tierToDTO(row: MembershipTierRow): MembershipTierDTO {
  return {
    id: row.id,
    venueId: row.venue_id,
    key: row.key,
    name: row.name,
    priceAmount: Number(row.price_amount),
    currency: row.currency,
    billingPeriod: row.billing_period,
    benefits: row.benefits ?? {},
    sortOrder: row.sort_order,
    isActive: row.is_active,
  };
}

export const membershipService = {
  tierToDTO,

  async listTiers(venueId: string, includeInactive = false): Promise<MembershipTierDTO[]> {
    const { rows } = await pool.query<MembershipTierRow>(
      `select * from membership_tiers where venue_id = $1 ${includeInactive ? "" : "and is_active = true"} order by sort_order asc, created_at asc`,
      [venueId]
    );
    return rows.map(tierToDTO);
  },

  /**
   * Every venue can define its own tiers with its own key/name/price/
   * benefits - there is deliberately no global FREE/PREMIUM/VIP hard-coded
   * anywhere in this system; those are just the example names in the
   * product brief, not a fixed schema.
   */
  async createTier(venueId: string, input: CreateMembershipTierInput): Promise<MembershipTierDTO> {
    if (!input.key.trim() || !input.name.trim()) throw new ValidationError("A tier needs both a key and a display name");
    const { rows } = await pool.query<MembershipTierRow>(
      `insert into membership_tiers (venue_id, key, name, price_amount, currency, billing_period, benefits, sort_order)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
      [
        venueId,
        input.key.trim().toUpperCase(),
        input.name.trim(),
        input.priceAmount,
        input.currency ?? "NGN",
        input.billingPeriod,
        JSON.stringify(input.benefits ?? {}),
        input.sortOrder ?? 0,
      ]
    );
    return tierToDTO(rows[0]);
  },

  async updateTier(venueId: string, tierId: string, patch: UpdateMembershipTierInput): Promise<MembershipTierDTO> {
    const existing = await pool.query<MembershipTierRow>(
      "select * from membership_tiers where id = $1 and venue_id = $2",
      [tierId, venueId]
    );
    if (!existing.rows[0]) throw new NotFoundError("Membership tier");

    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    const map: Record<string, unknown> = {
      name: patch.name?.trim(),
      price_amount: patch.priceAmount,
      currency: patch.currency,
      billing_period: patch.billingPeriod,
      benefits: patch.benefits !== undefined ? JSON.stringify(patch.benefits) : undefined,
      sort_order: patch.sortOrder,
      is_active: patch.isActive,
    };
    for (const [col, val] of Object.entries(map)) {
      if (val !== undefined) {
        fields.push(`${col} = $${i++}`);
        values.push(val);
      }
    }
    if (fields.length === 0) return tierToDTO(existing.rows[0]);
    values.push(tierId);
    const { rows } = await pool.query<MembershipTierRow>(
      `update membership_tiers set ${fields.join(", ")} where id = $${i} returning *`,
      values
    );
    return tierToDTO(rows[0]);
  },

  async deleteTier(venueId: string, tierId: string): Promise<void> {
    const inUse = await pool.query(
      "select 1 from customer_memberships where tier_id = $1 and status = 'ACTIVE' limit 1",
      [tierId]
    );
    if (inUse.rows.length > 0)
      throw new ConflictError("Members currently hold this tier - deactivate it instead of deleting it.");
    await pool.query("delete from membership_tiers where id = $1 and venue_id = $2", [tierId, venueId]);
  },

  /**
   * Grants (or upgrades to) a membership. `paymentProvider`/`paymentReference`
   * are free-text (see the migration's comment on customer_memberships) -
   * 'MANUAL' (an admin comping/granting it) is the only path implemented
   * today; a real payment gateway integration slots in here later without
   * touching this table's shape.
   */
  async grantMembership(
    customerId: string,
    venueId: string,
    tierId: string,
    opts: GrantMembershipOptions = {}
  ): Promise<CustomerMembershipDTO | null> {
    const tier = await pool.query("select * from membership_tiers where id = $1 and venue_id = $2", [tierId, venueId]);
    if (!tier.rows[0]) throw new NotFoundError("Membership tier");

    await withTransaction(async (client) => {
      await client.query(
        "update customer_memberships set status = 'EXPIRED' where customer_id = $1 and venue_id = $2 and status = 'ACTIVE'",
        [customerId, venueId]
      );
      const { rows } = await client.query<{ id: string }>(
        `insert into customer_memberships (customer_id, venue_id, tier_id, current_period_end, payment_provider, payment_reference)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [customerId, venueId, tierId, opts.periodEnd ?? null, opts.paymentProvider ?? "MANUAL", opts.paymentReference ?? null]
      );
      return rows[0].id;
    });

    return await this.getActiveMembership(customerId, venueId);
  },

  async cancelMembership(customerId: string, venueId: string): Promise<void> {
    await pool.query(
      "update customer_memberships set status = 'CANCELED', auto_renew = false where customer_id = $1 and venue_id = $2 and status = 'ACTIVE'",
      [customerId, venueId]
    );
  },

  async getActiveMembership(customerId: string, venueId: string): Promise<CustomerMembershipDTO | null> {
    const { rows } = await pool.query<ActiveMembershipRow>(
      `select
         cm.id as membership_id, cm.status as membership_status, cm.started_at, cm.current_period_end, cm.auto_renew,
         mt.id as tier_id, mt.venue_id as tier_venue_id, mt.key as tier_key, mt.name as tier_name,
         mt.price_amount as tier_price_amount, mt.currency as tier_currency, mt.billing_period as tier_billing_period,
         mt.benefits as tier_benefits, mt.sort_order as tier_sort_order, mt.is_active as tier_is_active
       from customer_memberships cm join membership_tiers mt on mt.id = cm.tier_id
       where cm.customer_id = $1 and cm.venue_id = $2 and cm.status = 'ACTIVE'
       order by cm.started_at desc limit 1`,
      [customerId, venueId]
    );
    const row = rows[0];
    if (!row) return null;

    if (row.current_period_end && new Date(row.current_period_end).getTime() < Date.now()) {
      await pool.query("update customer_memberships set status = 'EXPIRED' where id = $1", [row.membership_id]);
      return null;
    }

    return {
      id: row.membership_id,
      tier: tierToDTO({
        id: row.tier_id,
        venue_id: row.tier_venue_id,
        key: row.tier_key,
        name: row.tier_name,
        price_amount: row.tier_price_amount,
        currency: row.tier_currency,
        billing_period: row.tier_billing_period,
        benefits: row.tier_benefits,
        sort_order: row.tier_sort_order,
        is_active: row.tier_is_active,
      }),
      status: row.membership_status,
      startedAt: row.started_at.toISOString(),
      currentPeriodEnd: row.current_period_end ? row.current_period_end.toISOString() : null,
      autoRenew: row.auto_renew,
    };
  },

  async hasActiveMembership(customerId: string, venueId: string): Promise<boolean> {
    return (await this.getActiveMembership(customerId, venueId)) !== null;
  },
};
