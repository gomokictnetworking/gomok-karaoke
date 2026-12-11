import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { PoolClient } from "pg";
import type {
  CustomerDTO,
  CustomerNotificationPrefs,
  CustomerPerformanceStatsDTO,
  CustomerStatus,
  PerformanceMilestone,
  SongDTO,
  StartVerificationResponse,
  UpdateCustomerProfilePayload,
  VerificationChannel,
} from "@gomok/shared";
import { pool, withTransaction } from "../db/pool";
import { AuthError, NotFoundError, ValidationError } from "../errors";
import { isProduction } from "../env";
import { logger } from "../utils/logger";
import { songService } from "./songService";
import { loyaltyService } from "./loyaltyService";

const VERIFICATION_CODE_TTL_MINUTES = 10;
const VERIFICATION_MAX_ATTEMPTS = 5;
const PERFORMANCE_HISTORY_LIMIT = 30;

export type CustomerRow = {
  id: string;
  tenant_id: string;
  preferred_venue_id: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  date_of_birth: Date | null;
  profile_photo_path: string | null;
  marketing_consent: boolean;
  notification_prefs: CustomerNotificationPrefs;
  status: CustomerStatus;
  phone_verified_at: Date | null;
  email_verified_at: Date | null;
  password_hash: string | null;
  created_at: Date;
  last_active_at: Date;
};

type VerificationRow = {
  id: string;
  customer_id: string;
  channel: VerificationChannel;
  destination: string;
  code_hash: string;
  purpose: string;
  expires_at: Date;
  consumed_at: Date | null;
  attempts: number;
  created_at: Date;
  tenant_id: string;
};

type PerformanceSourceRow = {
  status: string;
  completed_at: Date | null;
  requested_at: Date;
  title: string;
  artist: string;
  genre: string | null;
  venue_name: string;
};

/** Anything with a node-postgres `query` - the shared pool or a transaction client. */
type Queryable = Pick<PoolClient, "query">;

function toCustomerDTO(row: CustomerRow): CustomerDTO {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    email: row.email,
    dateOfBirth: row.date_of_birth ? row.date_of_birth.toISOString().slice(0, 10) : null,
    profilePhotoUrl: row.profile_photo_path ? `/media/${row.profile_photo_path}` : null,
    preferredVenueId: row.preferred_venue_id,
    marketingConsent: row.marketing_consent,
    notificationPrefs: row.notification_prefs,
    status: row.status,
    phoneVerified: !!row.phone_verified_at,
    emailVerified: !!row.email_verified_at,
    createdAt: row.created_at.toISOString(),
    lastActiveAt: row.last_active_at.toISOString(),
  };
}

function generateCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export const customerService = {
  toDTO: toCustomerDTO,

  async findById(customerId: string): Promise<CustomerRow | null> {
    const { rows } = await pool.query<CustomerRow>("select * from customers where id = $1", [customerId]);
    return rows[0] ?? null;
  },

  async getDTO(customerId: string): Promise<CustomerDTO> {
    const row = await this.findById(customerId);
    if (!row) throw new NotFoundError("Customer");
    return toCustomerDTO(row);
  },

  /**
   * Progressive onboarding step 1 (2A.1): a customer types a phone or email
   * and gets a one-time code. No account is created yet if one doesn't
   * exist for this destination - it's created lazily on successful verify,
   * so someone who abandons the flow before entering the code never leaves
   * a half-created account behind.
   *
   * IMPORTANT / known limitation: no real SMS or email gateway is wired up
   * yet (see docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md). Outside production, the
   * generated code is logged and also returned in the response
   * (`debugCode`) purely so this flow is end-to-end testable without a real
   * provider account; in production `debugCode` is never populated and the
   * code goes nowhere until a real provider is configured - this is
   * explicitly flagged as a pre-go-live requirement, not silently assumed
   * to work.
   */
  async startVerification(
    tenantId: string,
    channel: VerificationChannel,
    destination: string
  ): Promise<StartVerificationResponse> {
    const cleaned = destination.trim();
    if (!cleaned) throw new ValidationError(`A ${channel === "PHONE" ? "phone number" : "email address"} is required`);
    if (channel === "EMAIL" && !cleaned.includes("@")) throw new ValidationError("Enter a valid email address");

    const existing = await pool.query<{ id: string }>(
      channel === "PHONE"
        ? "select id from customers where tenant_id = $1 and phone = $2"
        : "select id from customers where tenant_id = $1 and lower(email) = lower($2)",
      [tenantId, cleaned]
    );
    const customerId =
      existing.rows[0]?.id ??
      (
        await pool.query<{ id: string }>(
          channel === "PHONE"
            ? "insert into customers (tenant_id, phone) values ($1, $2) returning id"
            : "insert into customers (tenant_id, email) values ($1, $2) returning id",
          [tenantId, cleaned]
        )
      ).rows[0].id;

    const code = generateCode();
    const codeHash = await bcrypt.hash(code, 8);
    const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MINUTES * 60 * 1000);
    const { rows } = await pool.query<{ id: string }>(
      `insert into customer_verifications (customer_id, channel, destination, code_hash, purpose, expires_at)
       values ($1, $2, $3, $4, 'SIGNUP', $5) returning id`,
      [customerId, channel, cleaned, codeHash, expiresAt]
    );

    logger.info("customer verification code generated", {
      channel,
      destination: cleaned,
      devOnlyCode: isProduction ? undefined : code,
    });

    return {
      verificationId: rows[0].id,
      expiresAt: expiresAt.toISOString(),
      ...(isProduction ? {} : { debugCode: code }),
    };
  },

  /** Progressive onboarding step 2: the code the customer typed in either creates or signs into their account. */
  async confirmVerification(verificationId: string, code: string): Promise<{ customerId: string; tenantId: string }> {
    const { rows } = await pool.query<VerificationRow>(
      `select v.*, c.tenant_id from customer_verifications v join customers c on c.id = v.customer_id where v.id = $1`,
      [verificationId]
    );
    const verification = rows[0];
    if (!verification) throw new NotFoundError("Verification");
    if (verification.consumed_at) throw new ValidationError("This code has already been used - request a new one.");
    if (new Date(verification.expires_at).getTime() < Date.now())
      throw new ValidationError("This code has expired - request a new one.");
    if (verification.attempts >= VERIFICATION_MAX_ATTEMPTS)
      throw new ValidationError("Too many incorrect attempts - request a new code.");

    const valid = await bcrypt.compare(code.trim(), verification.code_hash);
    if (!valid) {
      await pool.query("update customer_verifications set attempts = attempts + 1 where id = $1", [verificationId]);
      throw new AuthError("Incorrect code");
    }

    await withTransaction(async (client) => {
      await client.query("update customer_verifications set consumed_at = now() where id = $1", [verificationId]);
      const column = verification.channel === "PHONE" ? "phone_verified_at" : "email_verified_at";
      await client.query(`update customers set ${column} = now(), last_active_at = now() where id = $1`, [
        verification.customer_id,
      ]);
    });

    return { customerId: verification.customer_id, tenantId: verification.tenant_id };
  },

  async updateProfile(customerId: string, patch: UpdateCustomerProfilePayload): Promise<CustomerDTO> {
    const existing = await this.findById(customerId);
    if (!existing) throw new NotFoundError("Customer");

    const mergedPrefs = { ...existing.notification_prefs, ...(patch.notificationPrefs ?? {}) };
    const fields: string[] = [];
    const values: unknown[] = [];
    let i = 1;
    if (patch.name !== undefined) {
      fields.push(`name = $${i++}`);
      values.push(patch.name.trim() || null);
    }
    if (patch.dateOfBirth !== undefined) {
      fields.push(`date_of_birth = $${i++}`);
      values.push(patch.dateOfBirth);
    }
    if (patch.preferredVenueId !== undefined) {
      fields.push(`preferred_venue_id = $${i++}`);
      values.push(patch.preferredVenueId);
    }
    if (patch.marketingConsent !== undefined) {
      fields.push(`marketing_consent = $${i++}`);
      values.push(patch.marketingConsent);
    }
    if (patch.notificationPrefs !== undefined) {
      fields.push(`notification_prefs = $${i++}`);
      values.push(JSON.stringify(mergedPrefs));
    }
    fields.push(`last_active_at = now()`);
    values.push(customerId);

    await pool.query(`update customers set ${fields.join(", ")} where id = $${i}`, values);
    return this.getDTO(customerId);
  },

  /**
   * Links an already-submitted (possibly still-anonymous) song request to a
   * customer once they verify - the "existing request linked to customer"
   * step of the progressive onboarding flow. Also opportunistically bumps
   * this venue's customer_venue_stats visit counter, since submitting a
   * request is a real visit signal.
   */
  async linkRequestToCustomer(venueId: string, songRequestId: string, customerId: string): Promise<void> {
    await withTransaction(async (client) => {
      await client.query(
        "update song_requests set customer_id = $1 where id = $2 and venue_id = $3 and customer_id is null",
        [customerId, songRequestId, venueId]
      );
      await recordVisit(client, customerId, venueId);
    });
  },

  async recordVisit(venueId: string, customerId: string): Promise<void> {
    await recordVisit(pool, customerId, venueId);
    // Loyalty: VISIT points at most once per venue per day, however many
    // times the customer signs in. Best effort.
    try {
      const { rows } = await pool.query(
        `select 1 from loyalty_transactions
         where customer_id = $1 and venue_id = $2 and type = 'EARN' and related_type = 'VISIT'
           and created_at >= date_trunc('day', now())`,
        [customerId, venueId]
      );
      if (!rows[0]) await loyaltyService.earn(customerId, venueId, "VISIT", { relatedType: "VISIT" });
    } catch (err) {
      logger.warn("failed to award visit points", { error: String(err), venueId, customerId });
    }
  },

  async addFavorite(customerId: string, songId: string): Promise<void> {
    const song = await pool.query("select id from songs where id = $1", [songId]);
    if (!song.rows[0]) throw new NotFoundError("Song");
    await pool.query(
      "insert into customer_favorites (customer_id, song_id) values ($1, $2) on conflict do nothing",
      [customerId, songId]
    );
  },

  async removeFavorite(customerId: string, songId: string): Promise<void> {
    await pool.query("delete from customer_favorites where customer_id = $1 and song_id = $2", [customerId, songId]);
  },

  async listFavoriteSongIds(customerId: string): Promise<Set<string>> {
    const { rows } = await pool.query<{ song_id: string }>(
      "select song_id from customer_favorites where customer_id = $1",
      [customerId]
    );
    return new Set(rows.map((r) => r.song_id));
  },

  /** Full SongDTO shape (media flags included) for the customer's saved favorites, not a bare row - so the dashboard's "Favorites" list can show the same video/instrumental/lyrics badges as everywhere else a song is listed. */
  async listFavoriteSongs(customerId: string): Promise<SongDTO[]> {
    const { rows } = await pool.query(
      `${songService.SEARCH_SELECT}
       join customer_favorites f on f.song_id = s.id
       where f.customer_id = $1
       group by s.id, f.created_at
       order by f.created_at desc`,
      [customerId]
    );
    return rows.map(songService.toSongDTO);
  },

  /**
   * Performance history + stats (2A.3). play_history (the permanent,
   * append-only record) doesn't itself carry a customer_id column - it's a
   * Phase 1 table this phase deliberately didn't invasively migrate (see
   * docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md "known limitations"). Instead this
   * joins back through song_requests.customer_id (new this phase) ->
   * queue.song_request_id -> play_history, matched on
   * (venue_id, song_id, requested_at). requested_at is safe to join on
   * because song_requests and its queue row are always written inside the
   * same database transaction in queueService.createRequest, and
   * Postgres's now() is stable for the whole transaction - so
   * song_requests.requested_at and queue.requested_at are always the exact
   * same timestamp for a given request, not just approximately close.
   * A manually-added or replayed queue entry has no song_request_id at all
   * and is correctly excluded from any customer's history either way.
   *
   * `venueId` is optional: omitted, this returns the customer's own
   * cross-venue history (what their own dashboard shows - a customer
   * seeing their own multi-venue history is not a privacy issue); passed,
   * it's scoped to just that venue - this is what the venue-facing CRM
   * (2A.8) must always use, since a venue must never see a customer's
   * activity at a *different* venue.
   */
  async getPerformanceStats(customerId: string, venueId?: string): Promise<CustomerPerformanceStatsDTO> {
    const { rows: source } = await pool.query<PerformanceSourceRow>(
      `select ph.status, ph.completed_at, ph.requested_at, s.title, s.artist, s.genre, v.name as venue_name
       from song_requests sr
       join queue q on q.song_request_id = sr.id
       join play_history ph on ph.venue_id = sr.venue_id and ph.song_id = sr.song_id and ph.requested_at = q.requested_at
       join songs s on s.id = sr.song_id
       join venues v on v.id = sr.venue_id
       where sr.customer_id = $1 and ph.status = 'COMPLETED' ${venueId ? "and sr.venue_id = $2" : ""}
       order by ph.completed_at desc nulls last
       limit 500`,
      venueId ? [customerId, venueId] : [customerId]
    );

    const totalPerformances = source.length;
    const songCounts = new Map<string, { title: string; artist: string; count: number }>();
    const artistCounts = new Map<string, number>();
    const genreCounts = new Map<string, number>();
    for (const r of source) {
      const key = `${r.title}::${r.artist}`;
      const existing = songCounts.get(key);
      songCounts.set(key, { title: r.title, artist: r.artist, count: (existing?.count ?? 0) + 1 });
      artistCounts.set(r.artist, (artistCounts.get(r.artist) ?? 0) + 1);
      if (r.genre) genreCounts.set(r.genre, (genreCounts.get(r.genre) ?? 0) + 1);
    }

    const mostPerformedSong = [...songCounts.values()].sort((a, b) => b.count - a.count)[0] ?? null;
    const favoriteArtists = [...artistCounts.entries()]
      .map(([artist, count]) => ({ artist, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const favoriteGenres = [...genreCounts.entries()]
      .map(([genre, count]) => ({ genre, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const milestones: PerformanceMilestone[] = [];
    if (totalPerformances >= 1) milestones.push("FIRST_PERFORMANCE");
    if (totalPerformances >= 10) milestones.push("TEN_SONGS");
    if (totalPerformances >= 50) milestones.push("FIFTY_SONGS");
    if (totalPerformances >= 5) milestones.push("REGULAR_SINGER");

    const recent = source.slice(0, PERFORMANCE_HISTORY_LIMIT).map((r, idx) => ({
      id: `${customerId}-${idx}`,
      songTitle: r.title,
      artist: r.artist,
      venueName: r.venue_name,
      status: r.status,
      requestedAt: r.requested_at.toISOString(),
      completedAt: r.completed_at ? r.completed_at.toISOString() : null,
    }));

    return { totalPerformances, mostPerformedSong, favoriteArtists, favoriteGenres, milestones, recent };
  },
};

async function recordVisit(client: Queryable, customerId: string, venueId: string): Promise<void> {
  await client.query(
    `insert into customer_venue_stats (customer_id, venue_id, first_visit_at, last_visit_at, visit_count, updated_at)
     values ($1, $2, now(), now(), 1, now())
     on conflict (customer_id, venue_id) do update set last_visit_at = now(), visit_count = customer_venue_stats.visit_count + 1, updated_at = now()`,
    [customerId, venueId]
  );
  await client.query("update customers set last_active_at = now() where id = $1", [customerId]);
}
