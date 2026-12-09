var require_analyticsService = __commonJS({
  "../server/dist/services/analyticsService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.analyticsService = void 0;
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var VALID_GRANULARITIES = ["second", "minute", "hour", "day", "week", "month", "year"];
    var DEFAULT_RANGE_DAYS = 30;
    exports2.analyticsService = {
      async getSummary(venueId, opts = {}) {
        const granularity = opts.granularity ?? "day";
        if (!VALID_GRANULARITIES.includes(granularity))
          throw new errors_1.ValidationError("Invalid analytics granularity");
        const to = opts.to ? new Date(opts.to) : /* @__PURE__ */ new Date();
        const from = opts.from ? new Date(opts.from) : new Date(to.getTime() - DEFAULT_RANGE_DAYS * 24 * 60 * 60 * 1e3);
        if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
          throw new errors_1.ValidationError("Invalid analytics date range");
        }
        const [requests, performances, newCustomers, loyaltyRedemptions] = await Promise.all([
          bucketedCount("select requested_at as ts from song_requests where venue_id = $1 and requested_at between $2 and $3", venueId, from, to, granularity),
          bucketedCount("select completed_at as ts from play_history where venue_id = $1 and status = 'COMPLETED' and completed_at between $2 and $3", venueId, from, to, granularity),
          bucketedCount("select first_visit_at as ts from customer_venue_stats where venue_id = $1 and first_visit_at between $2 and $3", venueId, from, to, granularity),
          bucketedCount("select created_at as ts from loyalty_transactions where venue_id = $1 and type = 'REDEEM' and created_at between $2 and $3", venueId, from, to, granularity)
        ]);
        const series = [
          { metric: "songRequests", points: requests },
          { metric: "completedPerformances", points: performances },
          { metric: "newCustomers", points: newCustomers },
          { metric: "loyaltyRedemptions", points: loyaltyRedemptions }
        ];
        const busiest = await getBusiestPeriods(venueId, from, to);
        return {
          granularity,
          from: from.toISOString(),
          to: to.toISOString(),
          series,
          busiest
        };
      }
    };
    async function bucketedCount(baseQuery, venueId, from, to, granularity) {
      const { rows } = await pool_12.pool.query(`select date_trunc($4, ts) as bucket, count(*)::int as value from (${baseQuery}) sub group by bucket order by bucket asc`, [venueId, from, to, granularity]);
      return rows.map((r) => ({ bucket: r.bucket.toISOString(), value: r.value }));
    }
    async function getBusiestPeriods(venueId, from, to) {
      const [hourRes, dayRes, weekRes, monthRes] = await Promise.all([
        pool_12.pool.query(`select to_char(requested_at, 'HH24:00') as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`, [venueId, from, to]),
        pool_12.pool.query(`select trim(to_char(requested_at, 'Day')) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`, [venueId, from, to]),
        pool_12.pool.query(`select date_trunc('week', requested_at) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`, [venueId, from, to]),
        pool_12.pool.query(`select date_trunc('month', requested_at) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`, [venueId, from, to])
      ]);
      return {
        hour: hourRes.rows[0]?.label ?? null,
        day: dayRes.rows[0]?.label ?? null,
        week: weekRes.rows[0] ? weekRes.rows[0].label.toISOString() : null,
        month: monthRes.rows[0] ? monthRes.rows[0].label.toISOString() : null
      };
    }
  }
});

