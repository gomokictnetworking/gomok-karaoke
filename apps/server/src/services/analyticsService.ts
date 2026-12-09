import type {
  AnalyticsBusiestPeriodsDTO,
  AnalyticsGranularity,
  AnalyticsPointDTO,
  AnalyticsSeriesDTO,
  AnalyticsSummaryDTO,
} from "@gomok/shared";
import { pool } from "../db/pool";
import { ValidationError } from "../errors";

const VALID_GRANULARITIES: readonly string[] = ["second", "minute", "hour", "day", "week", "month", "year"];
const DEFAULT_RANGE_DAYS = 30;

export interface AnalyticsSummaryOptions {
  granularity?: string;
  from?: string;
  to?: string;
}

export const analyticsService = {
  async getSummary(venueId: string, opts: AnalyticsSummaryOptions = {}): Promise<AnalyticsSummaryDTO> {
    const granularity = opts.granularity ?? "day";
    if (!VALID_GRANULARITIES.includes(granularity)) throw new ValidationError("Invalid analytics granularity");

    const to = opts.to ? new Date(opts.to) : new Date();
    const from = opts.from ? new Date(opts.from) : new Date(to.getTime() - DEFAULT_RANGE_DAYS * 24 * 60 * 60 * 1000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from >= to) {
      throw new ValidationError("Invalid analytics date range");
    }

    const [requests, performances, newCustomers, loyaltyRedemptions] = await Promise.all([
      bucketedCount(
        "select requested_at as ts from song_requests where venue_id = $1 and requested_at between $2 and $3",
        venueId,
        from,
        to,
        granularity
      ),
      bucketedCount(
        "select completed_at as ts from play_history where venue_id = $1 and status = 'COMPLETED' and completed_at between $2 and $3",
        venueId,
        from,
        to,
        granularity
      ),
      bucketedCount(
        "select first_visit_at as ts from customer_venue_stats where venue_id = $1 and first_visit_at between $2 and $3",
        venueId,
        from,
        to,
        granularity
      ),
      bucketedCount(
        "select created_at as ts from loyalty_transactions where venue_id = $1 and type = 'REDEEM' and created_at between $2 and $3",
        venueId,
        from,
        to,
        granularity
      ),
    ]);

    const series: AnalyticsSeriesDTO[] = [
      { metric: "songRequests", points: requests },
      { metric: "completedPerformances", points: performances },
      { metric: "newCustomers", points: newCustomers },
      { metric: "loyaltyRedemptions", points: loyaltyRedemptions },
    ];

    const busiest = await getBusiestPeriods(venueId, from, to);

    return {
      granularity: granularity as AnalyticsGranularity,
      from: from.toISOString(),
      to: to.toISOString(),
      series,
      busiest,
    };
  },
};

async function bucketedCount(
  baseQuery: string,
  venueId: string,
  from: Date,
  to: Date,
  granularity: string
): Promise<AnalyticsPointDTO[]> {
  const { rows } = await pool.query<{ bucket: Date; value: number }>(
    `select date_trunc($4, ts) as bucket, count(*)::int as value from (${baseQuery}) sub group by bucket order by bucket asc`,
    [venueId, from, to, granularity]
  );
  return rows.map((r) => ({ bucket: r.bucket.toISOString(), value: r.value }));
}

async function getBusiestPeriods(venueId: string, from: Date, to: Date): Promise<AnalyticsBusiestPeriodsDTO> {
  const [hourRes, dayRes, weekRes, monthRes] = await Promise.all([
    pool.query<{ label: string; n: number }>(
      `select to_char(requested_at, 'HH24:00') as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`,
      [venueId, from, to]
    ),
    pool.query<{ label: string; n: number }>(
      `select trim(to_char(requested_at, 'Day')) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`,
      [venueId, from, to]
    ),
    pool.query<{ label: Date; n: number }>(
      `select date_trunc('week', requested_at) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`,
      [venueId, from, to]
    ),
    pool.query<{ label: Date; n: number }>(
      `select date_trunc('month', requested_at) as label, count(*)::int as n
       from song_requests where venue_id = $1 and requested_at between $2 and $3
       group by 1 order by n desc limit 1`,
      [venueId, from, to]
    ),
  ]);
  return {
    hour: hourRes.rows[0]?.label ?? null,
    day: dayRes.rows[0]?.label ?? null,
    week: weekRes.rows[0] ? weekRes.rows[0].label.toISOString() : null,
    month: monthRes.rows[0] ? monthRes.rows[0].label.toISOString() : null,
  };
}
