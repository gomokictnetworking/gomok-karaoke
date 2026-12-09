var require_customerService = __commonJS({
  "../server/dist/services/customerService.js"(exports2) {
    "use strict";
    var __importDefault2 = exports2 && exports2.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.customerService = void 0;
    var node_crypto_12 = __importDefault2(require("node:crypto"));
    var bcryptjs_1 = __importDefault2(require_bcryptjs());
    var pool_12 = require_pool();
    var errors_1 = require_errors();
    var env_12 = require_env();
    var logger_12 = require_logger();
    var songService_1 = require_songService();
    var VERIFICATION_CODE_TTL_MINUTES = 10;
    var VERIFICATION_MAX_ATTEMPTS = 5;
    var PERFORMANCE_HISTORY_LIMIT = 30;
    function toCustomerDTO(row) {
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
        lastActiveAt: row.last_active_at.toISOString()
      };
    }
    function generateCode() {
      return String(node_crypto_12.default.randomInt(0, 1e6)).padStart(6, "0");
    }
    exports2.customerService = {
      toDTO: toCustomerDTO,
      async findById(customerId) {
        const { rows } = await pool_12.pool.query("select * from customers where id = $1", [customerId]);
        return rows[0] ?? null;
      },
      async getDTO(customerId) {
        const row = await this.findById(customerId);
        if (!row)
          throw new errors_1.NotFoundError("Customer");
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
      async startVerification(tenantId, channel, destination) {
        const cleaned = destination.trim();
        if (!cleaned)
          throw new errors_1.ValidationError(`A ${channel === "PHONE" ? "phone number" : "email address"} is required`);
        if (channel === "EMAIL" && !cleaned.includes("@"))
          throw new errors_1.ValidationError("Enter a valid email address");
        const existing = await pool_12.pool.query(channel === "PHONE" ? "select id from customers where tenant_id = $1 and phone = $2" : "select id from customers where tenant_id = $1 and lower(email) = lower($2)", [tenantId, cleaned]);
        const customerId = existing.rows[0]?.id ?? (await pool_12.pool.query(channel === "PHONE" ? "insert into customers (tenant_id, phone) values ($1, $2) returning id" : "insert into customers (tenant_id, email) values ($1, $2) returning id", [tenantId, cleaned])).rows[0].id;
        const code = generateCode();
        const codeHash = await bcryptjs_1.default.hash(code, 8);
        const expiresAt = new Date(Date.now() + VERIFICATION_CODE_TTL_MINUTES * 60 * 1e3);
        const { rows } = await pool_12.pool.query(`insert into customer_verifications (customer_id, channel, destination, code_hash, purpose, expires_at)
       values ($1, $2, $3, $4, 'SIGNUP', $5) returning id`, [customerId, channel, cleaned, codeHash, expiresAt]);
        logger_12.logger.info("customer verification code generated", { channel, destination: cleaned, devOnlyCode: env_12.isProduction ? void 0 : code });
        return {
          verificationId: rows[0].id,
          expiresAt: expiresAt.toISOString(),
          ...env_12.isProduction ? {} : { debugCode: code }
        };
      },
      /** Progressive onboarding step 2: the code the customer typed in either creates or signs into their account. */
      async confirmVerification(verificationId, code) {
        const { rows } = await pool_12.pool.query(`select v.*, c.tenant_id from customer_verifications v join customers c on c.id = v.customer_id where v.id = $1`, [verificationId]);
        const verification = rows[0];
        if (!verification)
          throw new errors_1.NotFoundError("Verification");
        if (verification.consumed_at)
          throw new errors_1.ValidationError("This code has already been used - request a new one.");
        if (new Date(verification.expires_at).getTime() < Date.now())
          throw new errors_1.ValidationError("This code has expired - request a new one.");
        if (verification.attempts >= VERIFICATION_MAX_ATTEMPTS)
          throw new errors_1.ValidationError("Too many incorrect attempts - request a new code.");
        const valid = await bcryptjs_1.default.compare(code.trim(), verification.code_hash);
        if (!valid) {
          await pool_12.pool.query("update customer_verifications set attempts = attempts + 1 where id = $1", [verificationId]);
          throw new errors_1.AuthError("Incorrect code");
        }
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("update customer_verifications set consumed_at = now() where id = $1", [verificationId]);
          const column = verification.channel === "PHONE" ? "phone_verified_at" : "email_verified_at";
          await client.query(`update customers set ${column} = now(), last_active_at = now() where id = $1`, [verification.customer_id]);
        });
        return { customerId: verification.customer_id, tenantId: verification.tenant_id };
      },
      async updateProfile(customerId, patch) {
        const existing = await this.findById(customerId);
        if (!existing)
          throw new errors_1.NotFoundError("Customer");
        const mergedPrefs = { ...existing.notification_prefs, ...patch.notificationPrefs ?? {} };
        const fields = [];
        const values = [];
        let i = 1;
        if (patch.name !== void 0) {
          fields.push(`name = $${i++}`);
          values.push(patch.name.trim() || null);
        }
        if (patch.dateOfBirth !== void 0) {
          fields.push(`date_of_birth = $${i++}`);
          values.push(patch.dateOfBirth);
        }
        if (patch.preferredVenueId !== void 0) {
          fields.push(`preferred_venue_id = $${i++}`);
          values.push(patch.preferredVenueId);
        }
        if (patch.marketingConsent !== void 0) {
          fields.push(`marketing_consent = $${i++}`);
          values.push(patch.marketingConsent);
        }
        if (patch.notificationPrefs !== void 0) {
          fields.push(`notification_prefs = $${i++}`);
          values.push(JSON.stringify(mergedPrefs));
        }
        fields.push(`last_active_at = now()`);
        values.push(customerId);
        await pool_12.pool.query(`update customers set ${fields.join(", ")} where id = $${i}`, values);
        return this.getDTO(customerId);
      },
      /**
       * Links an already-submitted (possibly still-anonymous) song request to a
       * customer once they verify - the "existing request linked to customer"
       * step of the progressive onboarding flow. Also opportunistically bumps
       * this venue's customer_venue_stats visit counter, since submitting a
       * request is a real visit signal.
       */
      async linkRequestToCustomer(venueId, songRequestId, customerId) {
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("update song_requests set customer_id = $1 where id = $2 and venue_id = $3 and customer_id is null", [
            customerId,
            songRequestId,
            venueId
          ]);
          await recordVisit(client, customerId, venueId);
        });
      },
      async recordVisit(venueId, customerId) {
        await recordVisit(pool_12.pool, customerId, venueId);
      },
      async addFavorite(customerId, songId) {
        const song = await pool_12.pool.query("select id from songs where id = $1", [songId]);
        if (!song.rows[0])
          throw new errors_1.NotFoundError("Song");
        await pool_12.pool.query("insert into customer_favorites (customer_id, song_id) values ($1, $2) on conflict do nothing", [customerId, songId]);
      },
      async removeFavorite(customerId, songId) {
        await pool_12.pool.query("delete from customer_favorites where customer_id = $1 and song_id = $2", [customerId, songId]);
      },
      async listFavoriteSongIds(customerId) {
        const { rows } = await pool_12.pool.query("select song_id from customer_favorites where customer_id = $1", [customerId]);
        return new Set(rows.map((r) => r.song_id));
      },
      /** Full SongDTO shape (media flags included) for the customer's saved favorites, not a bare row - so the dashboard's "Favorites" list can show the same video/instrumental/lyrics badges as everywhere else a song is listed. */
      async listFavoriteSongs(customerId) {
        const { rows } = await pool_12.pool.query(`${songService_1.songService.SEARCH_SELECT}
       join customer_favorites f on f.song_id = s.id
       where f.customer_id = $1
       group by s.id, f.created_at
       order by f.created_at desc`, [customerId]);
        return rows.map(songService_1.songService.toSongDTO);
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
      async getPerformanceStats(customerId, venueId) {
        const { rows: source } = await pool_12.pool.query(`select ph.status, ph.completed_at, ph.requested_at, s.title, s.artist, s.genre, v.name as venue_name
       from song_requests sr
       join queue q on q.song_request_id = sr.id
       join play_history ph on ph.venue_id = sr.venue_id and ph.song_id = sr.song_id and ph.requested_at = q.requested_at
       join songs s on s.id = sr.song_id
       join venues v on v.id = sr.venue_id
       where sr.customer_id = $1 and ph.status = 'COMPLETED' ${venueId ? "and sr.venue_id = $2" : ""}
       order by ph.completed_at desc nulls last
       limit 500`, venueId ? [customerId, venueId] : [customerId]);
        const totalPerformances = source.length;
        const songCounts = /* @__PURE__ */ new Map();
        const artistCounts = /* @__PURE__ */ new Map();
        const genreCounts = /* @__PURE__ */ new Map();
        for (const r of source) {
          const key = `${r.title}::${r.artist}`;
          const existing = songCounts.get(key);
          songCounts.set(key, { title: r.title, artist: r.artist, count: (existing?.count ?? 0) + 1 });
          artistCounts.set(r.artist, (artistCounts.get(r.artist) ?? 0) + 1);
          if (r.genre)
            genreCounts.set(r.genre, (genreCounts.get(r.genre) ?? 0) + 1);
        }
        const mostPerformedSong = [...songCounts.values()].sort((a, b) => b.count - a.count)[0] ?? null;
        const favoriteArtists = [...artistCounts.entries()].map(([artist, count]) => ({ artist, count })).sort((a, b) => b.count - a.count).slice(0, 5);
        const favoriteGenres = [...genreCounts.entries()].map(([genre, count]) => ({ genre, count })).sort((a, b) => b.count - a.count).slice(0, 5);
        const milestones = [];
        if (totalPerformances >= 1)
          milestones.push("FIRST_PERFORMANCE");
        if (totalPerformances >= 10)
          milestones.push("TEN_SONGS");
        if (totalPerformances >= 50)
          milestones.push("FIFTY_SONGS");
        if (totalPerformances >= 5)
          milestones.push("REGULAR_SINGER");
        const recent = source.slice(0, PERFORMANCE_HISTORY_LIMIT).map((r, idx) => ({
          id: `${customerId}-${idx}`,
          songTitle: r.title,
          artist: r.artist,
          venueName: r.venue_name,
          status: r.status,
          requestedAt: r.requested_at.toISOString(),
          completedAt: r.completed_at ? r.completed_at.toISOString() : null
        }));
        return { totalPerformances, mostPerformedSong, favoriteArtists, favoriteGenres, milestones, recent };
      }
    };
    async function recordVisit(client, customerId, venueId) {
      await client.query(`insert into customer_venue_stats (customer_id, venue_id, first_visit_at, last_visit_at, visit_count, updated_at)
     values ($1, $2, now(), now(), 1, now())
     on conflict (customer_id, venue_id) do update set last_visit_at = now(), visit_count = customer_venue_stats.visit_count + 1, updated_at = now()`, [customerId, venueId]);
      await client.query("update customers set last_active_at = now() where id = $1", [customerId]);
    }
  }
});

