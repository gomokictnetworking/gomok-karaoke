var require_referralService = __commonJS({
  "../server/dist/services/referralService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.referralService = void 0;
    var node_crypto_12 = __importDefault2(require("node:crypto"));
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var loyaltyService_1 = require_loyaltyService();
    function generateCode() {
      return node_crypto_12.default.randomBytes(5).toString("base64url").replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toUpperCase();
    }
    function toDTO(row, webOrigin) {
      return {
        id: row.id,
        code: row.code,
        kind: row.kind,
        url: `${webOrigin}/r/${row.code}`,
        usesCount: row.uses_count,
        maxUses: row.max_uses,
        expiresAt: row.expires_at ? row.expires_at.toISOString() : null,
        createdAt: row.created_at.toISOString()
      };
    }
    exports2.referralService = {
      async createLink(customerId, venueId, webOrigin, opts = {}) {
        let code = generateCode();
        for (let attempt = 0; attempt < 3; attempt++) {
          const existing = await pool_12.pool.query("select 1 from referral_links where code = $1", [code]);
          if (!existing.rows[0])
            break;
          code = generateCode();
        }
        const { rows } = await pool_12.pool.query(`insert into referral_links (customer_id, venue_id, code, kind, target_event_id, max_uses, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`, [customerId, venueId, code, opts.kind ?? "GENERAL", opts.targetEventId ?? null, opts.maxUses ?? null, opts.expiresAt ?? null]);
        return toDTO(rows[0], webOrigin);
      },
      async listMyLinks(customerId, venueId, webOrigin) {
        const { rows } = await pool_12.pool.query("select * from referral_links where customer_id = $1 and venue_id = $2 order by created_at desc", [
          customerId,
          venueId
        ]);
        return rows.map((r) => toDTO(r, webOrigin));
      },
      /**
       * Resolves a share code to who referred whom, without redeeming it -
       * used to show "you were invited by X" before the referred person has
       * even created an account.
       */
      async resolveCode(code) {
        const { rows } = await pool_12.pool.query(`select rl.*, c.name as referrer_name from referral_links rl join customers c on c.id = rl.customer_id where rl.code = $1`, [code.toUpperCase()]);
        if (!rows[0])
          throw new errors_1.NotFoundError("Referral link");
        return rows[0];
      },
      /**
       * Redeems a code for a newly (or already) verified customer. First-
       * attribution-wins is enforced by the unique constraint on
       * referral_redemptions.referred_customer_id - a customer can only ever
       * be the *referred* party once, ever, across every link they might click.
       */
      async redeem(code, referredCustomerId) {
        const link = await this.resolveCode(code);
        if (link.customer_id === referredCustomerId)
          throw new errors_1.ValidationError("You can't redeem your own referral link");
        if (link.expires_at && new Date(link.expires_at).getTime() < Date.now())
          throw new errors_1.ConflictError("This invite link has expired");
        if (link.max_uses !== null && link.uses_count >= link.max_uses)
          throw new errors_1.ConflictError("This invite link has already reached its limit");
        const already = await pool_12.pool.query("select 1 from referral_redemptions where referred_customer_id = $1", [referredCustomerId]);
        if (already.rows[0])
          return;
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("insert into referral_redemptions (referral_link_id, referred_customer_id, venue_id) values ($1, $2, $3)", [
            link.id,
            referredCustomerId,
            link.venue_id
          ]);
          await client.query("update referral_links set uses_count = uses_count + 1 where id = $1", [link.id]);
        });
        await loyaltyService_1.loyaltyService.earn(link.customer_id, link.venue_id, "REFERRAL", { relatedType: "REFERRAL_REDEMPTION", relatedId: referredCustomerId });
      },
      async getActivity(customerId, venueId, webOrigin) {
        const [links, redemptions] = await Promise.all([
          this.listMyLinks(customerId, venueId, webOrigin),
          pool_12.pool.query(`select c.name, rr.redeemed_at from referral_redemptions rr
         join referral_links rl on rl.id = rr.referral_link_id
         join customers c on c.id = rr.referred_customer_id
         where rl.customer_id = $1 and rr.venue_id = $2
         order by rr.redeemed_at desc limit 20`, [customerId, venueId])
        ]);
        const totalAccepted = links.reduce((sum, l) => sum + l.usesCount, 0);
        return {
          links,
          totalAccepted,
          recentAccepted: redemptions.rows.map((r) => ({ referredName: r.name, redeemedAt: r.redeemed_at.toISOString() }))
        };
      }
    };
  }
});

