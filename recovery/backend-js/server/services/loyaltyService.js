var require_loyaltyService = __commonJS({
  "../server/dist/services/loyaltyService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.loyaltyService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var RECENT_TRANSACTIONS_LIMIT = 20;
    var DEFAULT_RULES = {
      earnRules: { VISIT: 5, PERFORMANCE: 10, REFERRAL: 50, MEMBERSHIP: 100 },
      redemptionCatalog: []
    };
    function rulesToDTO(row) {
      return { earnRules: row.earn_rules ?? {}, redemptionCatalog: row.redemption_catalog ?? [] };
    }
    exports2.loyaltyService = {
      async getRules(venueId) {
        const { rows } = await pool_12.pool.query("select * from loyalty_rules where venue_id = $1", [venueId]);
        return rows[0] ? rulesToDTO(rows[0]) : DEFAULT_RULES;
      },
      async upsertRules(venueId, patch) {
        const current = await this.getRules(venueId);
        const merged = { ...current, ...patch };
        const { rows } = await pool_12.pool.query(`insert into loyalty_rules (venue_id, earn_rules, redemption_catalog, updated_at)
       values ($1, $2, $3, now())
       on conflict (venue_id) do update set earn_rules = excluded.earn_rules, redemption_catalog = excluded.redemption_catalog, updated_at = now()
       returning *`, [venueId, JSON.stringify(merged.earnRules), JSON.stringify(merged.redemptionCatalog)]);
        return rulesToDTO(rows[0]);
      },
      /** Balance is ALWAYS computed from the ledger - never stored, never trusted from a client. */
      async getBalance(customerId, venueId) {
        const { rows } = await pool_12.pool.query("select coalesce(sum(amount), 0)::int as balance from loyalty_transactions where customer_id = $1 and venue_id = $2", [
          customerId,
          venueId
        ]);
        return rows[0].balance;
      },
      /**
       * Earns points for a configured activity key (VISIT/PERFORMANCE/REFERRAL/
       * MEMBERSHIP/or any custom key a venue adds to its earn_rules). Silently
       * no-ops (earns 0) for an activity the venue hasn't configured - this
       * keeps every call site safe to invoke unconditionally on the relevant
       * event without needing to check first whether loyalty is "turned on."
       */
      async earn(customerId, venueId, activityKey, opts = {}) {
        const rules = await this.getRules(venueId);
        const amount = rules.earnRules[activityKey] ?? 0;
        if (amount <= 0)
          return 0;
        await pool_12.pool.query(`insert into loyalty_transactions (customer_id, venue_id, type, amount, reason, related_type, related_id, created_by_user_id)
       values ($1, $2, 'EARN', $3, $4, $5, $6, $7)`, [customerId, venueId, amount, `Earned for ${activityKey.toLowerCase()}`, opts.relatedType ?? null, opts.relatedId ?? null, opts.createdByUserId ?? null]);
        return amount;
      },
      /**
       * Product-acceptance security fix: this used to read the balance, compare
       * to cost, and insert the REDEEM row as three separate, unguarded
       * statements - two concurrent redeem calls (a double-tap, a duplicate
       * request, two devices) could both read the same pre-redemption balance,
       * both pass the check, and both insert a negative transaction, driving
       * the ledger negative (a real double-spend). Now the whole check-and-log
       * runs inside one transaction under a per-customer advisory lock, so a
       * second concurrent call blocks until the first commits and then re-reads
       * the now-updated balance.
       */
      async redeem(customerId, venueId, rewardKey, decidedByUserId) {
        const rules = await this.getRules(venueId);
        const reward = rules.redemptionCatalog.find((r) => r.key === rewardKey);
        if (!reward)
          throw new errors_1.ValidationError("That reward isn't available at this venue");
        return (0, pool_12.withTransaction)(async (client) => {
          await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [customerId]);
          const { rows } = await client.query("select coalesce(sum(amount), 0)::int as balance from loyalty_transactions where customer_id = $1 and venue_id = $2", [customerId, venueId]);
          const balance = rows[0].balance;
          if (balance < reward.cost)
            throw new errors_1.ValidationError(`Not enough points - need ${reward.cost}, have ${balance}`);
          await client.query(`insert into loyalty_transactions (customer_id, venue_id, type, amount, reason, related_type, created_by_user_id)
         values ($1, $2, 'REDEEM', $3, $4, 'REWARD', $5)`, [customerId, venueId, -reward.cost, `Redeemed: ${reward.label} (${rewardKey})`, decidedByUserId ?? null]);
          return reward.cost;
        });
      },
      async adjust(customerId, venueId, amount, reason, adminUserId) {
        await pool_12.pool.query(`insert into loyalty_transactions (customer_id, venue_id, type, amount, reason, created_by_user_id) values ($1, $2, 'ADJUST', $3, $4, $5)`, [customerId, venueId, amount, reason, adminUserId]);
      },
      async getSummary(customerId, venueId) {
        const [balance, rules, txns] = await Promise.all([
          this.getBalance(customerId, venueId),
          this.getRules(venueId),
          pool_12.pool.query("select id, type, amount, reason, created_at from loyalty_transactions where customer_id = $1 and venue_id = $2 order by created_at desc limit $3", [customerId, venueId, RECENT_TRANSACTIONS_LIMIT])
        ]);
        const recentTransactions = txns.rows.map((r) => ({
          id: r.id,
          type: r.type,
          amount: r.amount,
          reason: r.reason,
          createdAt: r.created_at.toISOString()
        }));
        return { balance, recentTransactions, redemptionCatalog: rules.redemptionCatalog };
      }
    };
  }
});

