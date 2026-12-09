import { PoolClient } from "pg";
import type { MemberQueueRulesDTO } from "@gomok/shared";
import { pool } from "../db/pool";
import { logger } from "../utils/logger";

const DEFAULT_RULES: MemberQueueRulesDTO = {
  preserveRotationPosition: false,
  maxPriorityUsesPerNight: null,
  maxPriorityUsesPerMonth: null,
  cooldownMinutes: null,
  disabledDuringPeak: false,
  peakStartTime: null,
  peakEndTime: null,
  tierStrength: {},
  onePriorityUsePerCycle: true,
  noBackToBack: true,
};

type MemberQueueRulesRow = {
  venue_id: string;
  preserve_rotation_position: boolean;
  max_priority_uses_per_night: number | null;
  max_priority_uses_per_month: number | null;
  cooldown_minutes: number | null;
  disabled_during_peak: boolean;
  peak_start_time: string | null;
  peak_end_time: string | null;
  tier_strength: Record<string, number> | null;
  one_priority_use_per_cycle: boolean;
  no_back_to_back: boolean;
  updated_at: Date;
};

/** The minimal shape of a PENDING queue row computeInsertionSortOrder needs (ordered by sort_order). */
export interface PendingQueueSlot {
  requested_at: Date;
  sort_order: number;
}

/** Anything with a node-postgres `query` - here, always the caller's transaction client. */
type Queryable = Pick<PoolClient, "query">;

function toDTO(row: MemberQueueRulesRow): MemberQueueRulesDTO {
  return {
    preserveRotationPosition: row.preserve_rotation_position,
    maxPriorityUsesPerNight: row.max_priority_uses_per_night,
    maxPriorityUsesPerMonth: row.max_priority_uses_per_month,
    cooldownMinutes: row.cooldown_minutes,
    disabledDuringPeak: row.disabled_during_peak,
    peakStartTime: row.peak_start_time,
    peakEndTime: row.peak_end_time,
    tierStrength: row.tier_strength ?? {},
    onePriorityUsePerCycle: row.one_priority_use_per_cycle,
    noBackToBack: row.no_back_to_back,
  };
}

function isWithinPeak(startTime: string | null, endTime: string | null): boolean {
  if (!startTime || !endTime) return false;
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  if (startTime <= endTime) return hhmm >= startTime && hhmm <= endTime;
  return hhmm >= startTime || hhmm <= endTime;
}

export const queuePrivilegeService = {
  async getRules(venueId: string): Promise<MemberQueueRulesDTO> {
    const { rows } = await pool.query<MemberQueueRulesRow>("select * from member_queue_rules where venue_id = $1", [
      venueId,
    ]);
    return rows[0] ? toDTO(rows[0]) : DEFAULT_RULES;
  },

  async upsertRules(venueId: string, patch: Partial<MemberQueueRulesDTO>): Promise<MemberQueueRulesDTO> {
    const current = await this.getRules(venueId);
    const merged = { ...current, ...patch };
    const { rows } = await pool.query<MemberQueueRulesRow>(
      `insert into member_queue_rules (
         venue_id, preserve_rotation_position, max_priority_uses_per_night, max_priority_uses_per_month, cooldown_minutes,
         disabled_during_peak, peak_start_time, peak_end_time, tier_strength, one_priority_use_per_cycle, no_back_to_back, updated_at
       ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())
       on conflict (venue_id) do update set
         preserve_rotation_position = excluded.preserve_rotation_position,
         max_priority_uses_per_night = excluded.max_priority_uses_per_night,
         max_priority_uses_per_month = excluded.max_priority_uses_per_month,
         cooldown_minutes = excluded.cooldown_minutes,
         disabled_during_peak = excluded.disabled_during_peak,
         peak_start_time = excluded.peak_start_time,
         peak_end_time = excluded.peak_end_time,
         tier_strength = excluded.tier_strength,
         one_priority_use_per_cycle = excluded.one_priority_use_per_cycle,
         no_back_to_back = excluded.no_back_to_back,
         updated_at = now()
       returning *`,
      [
        venueId,
        merged.preserveRotationPosition,
        merged.maxPriorityUsesPerNight,
        merged.maxPriorityUsesPerMonth,
        merged.cooldownMinutes,
        merged.disabledDuringPeak,
        merged.peakStartTime,
        merged.peakEndTime,
        JSON.stringify(merged.tierStrength),
        merged.onePriorityUsePerCycle,
        merged.noBackToBack,
      ]
    );
    return toDTO(rows[0]);
  },

  /**
   * Decides whether `customerId` (holding tier `tierKey`) is eligible to
   * have their new request preserve a rotation-based position right now.
   * Returns false for every reason a real venue would want to see
   * distinguished in a future audit view; the caller only needs the
   * boolean today, but the reason is logged either way.
   *
   * Product-acceptance security fix: this used to always read
   * priority_usage_log via the shared pool, before queueService opened its
   * transaction - two concurrent requests from the same customer could both
   * read "not yet used this cooldown/cap" before either had logged usage,
   * both get marked eligible, and both get the priority jump, bypassing the
   * cooldown/nightly/monthly caps and onePriorityUsePerCycle in one shot.
   * Callers now MUST pass the transaction client from inside
   * queueService.createRequest's withTransaction block, taken AFTER
   * lockVenueQueueOrder - so this read and the later priority_usage_log
   * insert both happen strictly serialized per venue, and a second
   * concurrent request only proceeds once the first has committed its
   * usage row (visible to this SELECT).
   */
  async checkAndReserveEligibility(db: Queryable, venueId: string, customerId: string, tierKey: string): Promise<boolean> {
    const rules = await this.getRules(venueId);
    const strength = rules.tierStrength[tierKey] ?? 0;
    if (!rules.preserveRotationPosition || strength <= 0) return false;

    if (rules.disabledDuringPeak && isWithinPeak(rules.peakStartTime, rules.peakEndTime)) {
      logger.info("priority privilege denied: peak blackout", { venueId, customerId });
      return false;
    }

    const effectiveCooldown =
      rules.cooldownMinutes != null ? Math.max(1, Math.round(rules.cooldownMinutes / strength)) : null;
    const effectiveMaxPerNight = rules.maxPriorityUsesPerNight != null ? rules.maxPriorityUsesPerNight * strength : null;
    const effectiveMaxPerMonth = rules.maxPriorityUsesPerMonth != null ? rules.maxPriorityUsesPerMonth * strength : null;

    if (effectiveCooldown != null) {
      const { rows } = await db.query<{ used_at: Date }>(
        "select used_at from priority_usage_log where venue_id = $1 and customer_id = $2 order by used_at desc limit 1",
        [venueId, customerId]
      );
      if (rows[0] && Date.now() - new Date(rows[0].used_at).getTime() < effectiveCooldown * 60 * 1000) {
        logger.info("priority privilege denied: cooldown active", { venueId, customerId });
        return false;
      }
    }

    if (effectiveMaxPerNight != null) {
      const { rows } = await db.query<{ n: number }>(
        "select count(*)::int as n from priority_usage_log where venue_id = $1 and customer_id = $2 and night_key = current_date",
        [venueId, customerId]
      );
      if (rows[0].n >= effectiveMaxPerNight) {
        logger.info("priority privilege denied: nightly cap reached", { venueId, customerId });
        return false;
      }
    }

    if (effectiveMaxPerMonth != null) {
      const { rows } = await db.query<{ n: number }>(
        "select count(*)::int as n from priority_usage_log where venue_id = $1 and customer_id = $2 and date_trunc('month', used_at) = date_trunc('month', now())",
        [venueId, customerId]
      );
      if (rows[0].n >= effectiveMaxPerMonth) {
        logger.info("priority privilege denied: monthly cap reached", { venueId, customerId });
        return false;
      }
    }

    if (rules.onePriorityUsePerCycle) {
      const { rows } = await db.query(
        `select 1 from priority_usage_log pul
         join queue q on q.id = pul.queue_id
         where pul.venue_id = $1 and pul.customer_id = $2 and q.status = 'PENDING'
         order by pul.used_at desc limit 1`,
        [venueId, customerId]
      );
      if (rows[0]) {
        logger.info("priority privilege denied: prior priority entry still pending", { venueId, customerId });
        return false;
      }
    }

    return true;
  },

  /** Records that the privilege was actually used for this new queue entry - called only once the entry has been inserted. */
  async recordUsage(venueId: string, customerId: string, queueId: string, tierKey: string): Promise<void> {
    await pool.query(
      "insert into priority_usage_log (venue_id, customer_id, queue_id, tier_key) values ($1, $2, $3, $4)",
      [venueId, customerId, queueId, tierKey]
    );
  },

  /**
   * The actual insertion-point algorithm (2A.11's "Oracle" example): finds
   * the earliest still-PENDING entry that was requested *after* this
   * singer's last completed performance (`lastPlayedAt`), and returns the
   * sort_order to insert immediately before it - i.e. ahead of everyone who
   * joined the queue after this member last sang, but behind everyone who
   * was already waiting before/around that time. Returns null when there's
   * nothing to jump ahead of (nobody newer has joined), in which case the
   * caller should fall back to a normal end-of-queue append - there is no
   * privilege to apply if it wouldn't change anything.
   *
   * Anti-starvation (`noBackToBack`): if honoring the privilege literally
   * would land the member as the very next song with zero other singers in
   * between (a real "played twice in a row" complaint waiting to happen),
   * this shifts the insertion one slot later so at least one other pending
   * singer always goes first - unless there genuinely is no one else
   * waiting, in which case there's nothing to protect against.
   */
  computeInsertionSortOrder(
    pending: PendingQueueSlot[],
    lastPlayedAt: Date | null,
    noBackToBack: boolean,
    between: (before: number | null, after: number | null) => number
  ): number | null {
    if (!lastPlayedAt) return null;
    const newerIndex = pending.findIndex((r) => r.requested_at.getTime() > lastPlayedAt.getTime());
    if (newerIndex === -1) return null;

    let insertAt = newerIndex;
    if (noBackToBack && insertAt === 0 && pending.length > 0) {
      insertAt = Math.min(1, pending.length);
    }

    const before = insertAt > 0 ? pending[insertAt - 1].sort_order : null;
    const after = insertAt < pending.length ? pending[insertAt].sort_order : null;
    return between(before, after);
  },
};
