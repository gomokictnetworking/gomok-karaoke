import crypto from "node:crypto";
import type { ReferralActivityDTO, ReferralLinkDTO } from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { ConflictError, NotFoundError, ValidationError } from "../errors";
import { loyaltyService } from "./loyaltyService";

type ReferralLinkRow = {
  id: string;
  customer_id: string;
  venue_id: string;
  code: string;
  kind: string;
  target_event_id: string | null;
  max_uses: number | null;
  uses_count: number;
  expires_at: Date | null;
  created_at: Date;
};

export type ResolvedReferralLinkRow = ReferralLinkRow & { referrer_name: string | null };

export interface CreateReferralLinkOptions {
  kind?: string;
  targetEventId?: string;
  maxUses?: number;
  expiresAt?: string;
}

function generateCode(): string {
  return crypto
    .randomBytes(5)
    .toString("base64url")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 8)
    .toUpperCase();
}

function toDTO(row: ReferralLinkRow, webOrigin: string): ReferralLinkDTO {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    url: `${webOrigin}/r/${row.code}`,
    usesCount: row.uses_count,
    maxUses: row.max_uses,
    expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
  };
}

export const referralService = {
  async createLink(
    customerId: string,
    venueId: string,
    webOrigin: string,
    opts: CreateReferralLinkOptions = {}
  ): Promise<ReferralLinkDTO> {
    let code = generateCode();
    for (let attempt = 0; attempt < 3; attempt++) {
      const existing = await pool.query("select 1 from referral_links where code = $1", [code]);
      if (!existing.rows[0]) break;
      code = generateCode();
    }
    const { rows } = await pool.query<ReferralLinkRow>(
      `insert into referral_links (customer_id, venue_id, code, kind, target_event_id, max_uses, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [customerId, venueId, code, opts.kind ?? "GENERAL", opts.targetEventId ?? null, opts.maxUses ?? null, opts.expiresAt ?? null]
    );
    return toDTO(rows[0], webOrigin);
  },

  async listMyLinks(customerId: string, venueId: string, webOrigin: string): Promise<ReferralLinkDTO[]> {
    const { rows } = await pool.query<ReferralLinkRow>(
      "select * from referral_links where customer_id = $1 and venue_id = $2 order by created_at desc",
      [customerId, venueId]
    );
    return rows.map((r) => toDTO(r, webOrigin));
  },

  /**
   * Resolves a share code to who referred whom, without redeeming it -
   * used to show "you were invited by X" before the referred person has
   * even created an account.
   */
  async resolveCode(code: string): Promise<ResolvedReferralLinkRow> {
    const { rows } = await pool.query<ResolvedReferralLinkRow>(
      `select rl.*, c.name as referrer_name from referral_links rl join customers c on c.id = rl.customer_id where rl.code = $1`,
      [code.toUpperCase()]
    );
    if (!rows[0]) throw new NotFoundError("Referral link");
    return rows[0];
  },

  /**
   * Redeems a code for a newly (or already) verified customer. First-
   * attribution-wins is enforced by the unique constraint on
   * referral_redemptions.referred_customer_id - a customer can only ever
   * be the *referred* party once, ever, across every link they might click.
   */
  async redeem(code: string, referredCustomerId: string): Promise<void> {
    const link = await this.resolveCode(code);
    if (link.customer_id === referredCustomerId) throw new ValidationError("You can't redeem your own referral link");
    if (link.expires_at && new Date(link.expires_at).getTime() < Date.now())
      throw new ConflictError("This invite link has expired");
    if (link.max_uses !== null && link.uses_count >= link.max_uses)
      throw new ConflictError("This invite link has already reached its limit");

    const already = await pool.query("select 1 from referral_redemptions where referred_customer_id = $1", [
      referredCustomerId,
    ]);
    if (already.rows[0]) return;

    await withTransaction(async (client) => {
      await client.query(
        "insert into referral_redemptions (referral_link_id, referred_customer_id, venue_id) values ($1, $2, $3)",
        [link.id, referredCustomerId, link.venue_id]
      );
      await client.query("update referral_links set uses_count = uses_count + 1 where id = $1", [link.id]);
    });

    await loyaltyService.earn(link.customer_id, link.venue_id, "REFERRAL", {
      relatedType: "REFERRAL_REDEMPTION",
      relatedId: referredCustomerId,
    });
  },

  async getActivity(customerId: string, venueId: string, webOrigin: string): Promise<ReferralActivityDTO> {
    const [links, redemptions] = await Promise.all([
      this.listMyLinks(customerId, venueId, webOrigin),
      pool.query<{ name: string | null; redeemed_at: Date }>(
        `select c.name, rr.redeemed_at from referral_redemptions rr
         join referral_links rl on rl.id = rr.referral_link_id
         join customers c on c.id = rr.referred_customer_id
         where rl.customer_id = $1 and rr.venue_id = $2
         order by rr.redeemed_at desc limit 20`,
        [customerId, venueId]
      ),
    ]);
    const totalAccepted = links.reduce((sum, l) => sum + l.usesCount, 0);
    return {
      links,
      totalAccepted,
      recentAccepted: redemptions.rows.map((r) => ({ referredName: r.name, redeemedAt: r.redeemed_at.toISOString() })),
    };
  },
};
