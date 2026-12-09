var require_queueService = __commonJS({
  "../server/dist/services/queueService.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.queueService = void 0;
    exports2.recordInterruptionForNowPlaying = recordInterruptionForNowPlaying;
    var shared_1 = require_dist5();
    var pool_12 = require_pool();
    var sortOrder_1 = require_sortOrder();
    var errors_1 = require_errors();
    var logger_12 = require_logger();
    var versionService_1 = require_versionService();
    var acceptanceService_1 = require_acceptanceService();
    var membershipService_1 = require_membershipService();
    var queuePrivilegeService_1 = require_queuePrivilegeService();
    var customerService_1 = require_customerService();
    var DUPLICATE_WINDOW_MINUTES = 10;
    var HISTORY_LIMIT = 25;
    var PROGRESS_PERSIST_INTERVAL_MS = 5e3;
    async function lockVenueQueueOrder(client, venueId) {
      await client.query("select pg_advisory_xact_lock(hashtext($1)::bigint)", [venueId]);
    }
    var QUEUE_JOIN_SELECT = `
  select
    q.*,
    s.title as song_title, s.artist as song_artist, s.genre as song_genre, s.language as song_language,
    s.duration_seconds as song_duration_seconds, s.source as song_source,
    s.request_count as song_request_count, s.created_at as song_created_at, s.is_featured as song_is_featured, s.is_explicit as song_is_explicit,
    s.license_type as song_license_type, s.licensed_from as song_licensed_from, s.license_expires_at as song_license_expires_at,
    s.thumbnail_url as song_thumbnail_url,
    coalesce(bool_or(mf.kind = 'VIDEO'), false) as song_has_video,
    coalesce(bool_or(mf.kind = 'AUDIO_INSTRUMENTAL'), false) as song_has_instrumental,
    coalesce(bool_or(mf.kind in ('LYRICS_LRC', 'LYRICS_TXT')), false) as song_has_lyrics,
    t.label as table_label, t.code as table_code,
    rv.id as resolved_version_id, rv.label as version_label, rv.kind as version_kind,
    rv.is_default as version_is_default, rv.key_shift_capable as version_key_shift_capable,
    coalesce(bool_or(vmf.kind = 'VIDEO'), false) as version_has_video,
    coalesce(bool_or(vmf.kind in ('AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL')), false) as version_has_instrumental,
    coalesce(bool_or(vmf.kind = 'AUDIO_GUIDE_VOCAL'), false) as version_has_guide_vocal,
    coalesce(bool_or(vmf.kind = 'AUDIO_LEAD_VOCAL'), false) as version_has_lead_vocal,
    max(vmf.file_path) filter (where vmf.kind = 'YOUTUBE_STREAM') as version_youtube_video_id,
    ly.format as lyrics_format, ly.content as lyrics_content,
    coalesce(srs.is_first_time, true) as is_first_time_singer,
    srs.last_played_at as singer_last_played_at,
    sr.request_type as request_type, sr.participant_names as participant_names,
    sr.private_note as private_note, sr.station_name as station_name,
    sr.key_offset_semitones as requested_key_offset_semitones, sr.tempo_percent as requested_tempo_percent
  from queue q
  join songs s on s.id = q.song_id
  left join media_files mf on mf.song_id = s.id
  left join tables t on t.id = q.table_id
  left join song_versions rv
    on rv.id = coalesce(q.song_version_id, (select id from song_versions where song_id = s.id and is_default = true limit 1))
  left join media_files vmf on vmf.version_id = rv.id
  left join lyrics ly on ly.song_version_id = rv.id
  left join singer_rotation_state srs on srs.venue_id = q.venue_id and lower(srs.singer_name) = lower(q.singer_name)
  left join song_requests sr on sr.id = q.song_request_id
`;
    var QUEUE_JOIN_GROUP_BY = "group by q.id, s.id, t.id, rv.id, ly.id, srs.id, sr.id";
    function songDtoFromJoinedRow(row) {
      return {
        id: row.song_id,
        title: row.song_title,
        artist: row.song_artist,
        genre: row.song_genre,
        language: row.song_language,
        durationSeconds: row.song_duration_seconds,
        hasVideo: row.song_has_video,
        hasInstrumental: row.song_has_instrumental,
        hasLyrics: row.song_has_lyrics,
        source: row.song_source,
        requestCount: row.song_request_count,
        createdAt: row.song_created_at.toISOString(),
        licenseType: row.song_license_type,
        licensedFrom: row.song_licensed_from,
        licenseExpiresAt: row.song_license_expires_at ? row.song_license_expires_at.toISOString().slice(0, 10) : null,
        isFeatured: row.song_is_featured,
        isExplicit: row.song_is_explicit,
        thumbnailUrl: row.song_thumbnail_url
      };
    }
    function versionDtoFromJoinedRow(row) {
      if (!row.resolved_version_id)
        return null;
      const cueCount = row.lyrics_format === "LRC" ? (0, shared_1.parseLrc)(row.lyrics_content ?? "").length : 0;
      return {
        id: row.resolved_version_id,
        songId: row.song_id,
        label: row.version_label ?? "",
        kind: row.version_kind ?? "VIDEO_KARAOKE",
        isDefault: row.version_is_default ?? false,
        keyShiftCapable: row.version_key_shift_capable ?? false,
        sortOrder: 0,
        hasVideo: row.version_has_video,
        hasInstrumental: row.version_has_instrumental,
        hasGuideVocal: row.version_has_guide_vocal,
        hasLeadVocal: row.version_has_lead_vocal,
        hasLyrics: !!row.lyrics_format,
        lyricsFormat: row.lyrics_format,
        cueCount,
        youtubeVideoId: row.version_youtube_video_id
      };
    }
    function lyricsDtoFromJoinedRow(row) {
      if (!row.lyrics_format || row.lyrics_content === null)
        return null;
      const cueCount = row.lyrics_format === "LRC" ? (0, shared_1.parseLrc)(row.lyrics_content).length : 0;
      return {
        id: row.resolved_version_id ?? "",
        songVersionId: row.resolved_version_id ?? "",
        format: row.lyrics_format,
        content: row.lyrics_content,
        sourceFilename: null,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
        cueCount
      };
    }
    function toQueueEntryDTO(row, opts) {
      return {
        id: row.id,
        status: row.status,
        singerName: row.singer_name,
        tableLabel: row.table_label,
        tableCode: row.table_code,
        song: songDtoFromJoinedRow(row),
        requestedAt: row.requested_at.toISOString(),
        startedAt: row.started_at?.toISOString() ?? null,
        completedAt: row.completed_at?.toISOString() ?? null,
        position: opts.position,
        estimatedWaitSeconds: opts.estimatedWaitSeconds,
        addedManually: row.added_manually,
        songVersion: versionDtoFromJoinedRow(row),
        keyShiftSemitones: row.key_shift_semitones,
        tempoPercent: row.tempo_percent,
        guideVocalEnabled: row.guide_vocal_enabled,
        rotationHold: row.rotation_hold,
        calledAt: row.called_at?.toISOString() ?? null,
        isFirstTimeSinger: row.is_first_time_singer,
        isRotationSuggested: opts.isRotationSuggested ?? false,
        requestType: row.request_type ?? "SOLO",
        participantNames: row.participant_names ?? [],
        privateNote: row.private_note,
        stationName: row.station_name,
        requestedKeyOffsetSemitones: row.requested_key_offset_semitones ?? 0,
        requestedTempoPercent: row.requested_tempo_percent ?? shared_1.TEMPO_DEFAULT_PERCENT
      };
    }
    async function fetchPending(venueId, client = pool_12.pool) {
      const { rows } = await client.query(`${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status = 'PENDING' ${QUEUE_JOIN_GROUP_BY} order by q.sort_order asc`, [venueId]);
      return rows;
    }
    async function fetchNowPlaying(venueId, client = pool_12.pool) {
      const { rows } = await client.query(`${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status = 'PLAYING' ${QUEUE_JOIN_GROUP_BY} limit 1`, [venueId]);
      return rows[0] ?? null;
    }
    async function fetchById(venueId, queueEntryId, client = pool_12.pool) {
      const { rows } = await client.query(`${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.id = $2 ${QUEUE_JOIN_GROUP_BY}`, [venueId, queueEntryId]);
      return rows[0] ?? null;
    }
    function remainingSecondsOf(nowPlayingRow) {
      if (!nowPlayingRow)
        return 0;
      const duration = nowPlayingRow.song_duration_seconds ?? shared_1.DEFAULT_SLOT_SECONDS;
      return Math.max(0, duration - nowPlayingRow.last_position_seconds);
    }
    function pickRotationSuggestionId(rows) {
      const eligible = rows.filter((r) => !r.rotation_hold);
      if (eligible.length === 0)
        return null;
      const firstBySinger = /* @__PURE__ */ new Map();
      for (const row of eligible) {
        const key = row.singer_name.trim().toLowerCase();
        if (!firstBySinger.has(key))
          firstBySinger.set(key, row);
      }
      const candidates = [...firstBySinger.values()];
      candidates.sort((a, b) => {
        if (a.is_first_time_singer !== b.is_first_time_singer)
          return a.is_first_time_singer ? -1 : 1;
        const aLast = a.singer_last_played_at?.getTime() ?? 0;
        const bLast = b.singer_last_played_at?.getTime() ?? 0;
        if (aLast !== bLast)
          return aLast - bLast;
        return a.sort_order - b.sort_order;
      });
      return candidates[0]?.id ?? null;
    }
    function decoratePending(rows, rotationModeIsFair, nowPlayingRemainingSeconds = 0) {
      const suggestedId = rotationModeIsFair ? pickRotationSuggestionId(rows) : null;
      return rows.map((row, index) => toQueueEntryDTO(row, {
        position: index + 1,
        estimatedWaitSeconds: (0, shared_1.estimateWaitSecondsForQueue)(rows.slice(0, index).map((r) => r.song_duration_seconds), nowPlayingRemainingSeconds),
        isRotationSuggested: row.id === suggestedId
      }));
    }
    function nowPlayingToDTO(row) {
      const lyrics = lyricsDtoFromJoinedRow(row);
      return {
        queueEntry: toQueueEntryDTO(row, { position: null, estimatedWaitSeconds: null }),
        playbackState: {
          isPlaying: true,
          positionSeconds: row.last_position_seconds,
          durationSeconds: row.song_duration_seconds,
          volume: 80,
          muted: false,
          updatedAt: row.updated_at.toISOString()
        },
        lyrics,
        playbackMode: (0, shared_1.computePlaybackMode)(row.version_kind, lyrics)
      };
    }
    exports2.queueService = {
      /**
       * A customer's own currently-active (PENDING/PLAYING) requests at this
       * venue, for their dashboard (2A.2). Joined through song_requests.customer_id
       * the same way customerService.getPerformanceStats reaches history - a
       * request submitted anonymously (customer_id null) never shows up here,
       * which is correct: it was never linked to an account.
       */
      async getCurrentRequestsForCustomer(venueId, customerId) {
        const { rows } = await pool_12.pool.query(`${QUEUE_JOIN_SELECT}
       join song_requests sr on sr.id = q.song_request_id
       where q.venue_id = $1 and sr.customer_id = $2 and q.status in ('PENDING', 'PLAYING')
       ${QUEUE_JOIN_GROUP_BY}
       order by q.sort_order asc`, [venueId, customerId]);
        return rows.map((r) => toQueueEntryDTO(r, { position: null, estimatedWaitSeconds: null }));
      },
      async getQueueSnapshot(venueId) {
        const [venueResult, pendingRows, nowPlayingRow, historyResult] = await Promise.all([
          pool_12.pool.query("select rotation_mode, emergency_stop_active from venues where id = $1", [venueId]),
          fetchPending(venueId),
          fetchNowPlaying(venueId),
          pool_12.pool.query(`${QUEUE_JOIN_SELECT} where q.venue_id = $1 and q.status in ('COMPLETED','SKIPPED','NO_SHOW','REMOVED')
         ${QUEUE_JOIN_GROUP_BY} order by q.updated_at desc limit $2`, [venueId, HISTORY_LIMIT])
        ]);
        const rotationModeIsFair = venueResult.rows[0]?.rotation_mode === "FAIR_ROTATION";
        return {
          venueId,
          nowPlaying: nowPlayingRow ? nowPlayingToDTO(nowPlayingRow) : null,
          pending: decoratePending(pendingRows, rotationModeIsFair, remainingSecondsOf(nowPlayingRow)),
          history: historyResult.rows.map((r) => toQueueEntryDTO(r, { position: null, estimatedWaitSeconds: null })),
          emergencyStopActive: venueResult.rows[0]?.emergency_stop_active ?? false,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
      },
      async getPublicQueueSnapshot(venueId) {
        const [nowPlayingRow, pendingRows] = await Promise.all([fetchNowPlaying(venueId), fetchPending(venueId)]);
        return {
          venueId,
          nowPlaying: nowPlayingRow ? { songTitle: nowPlayingRow.song_title, artist: nowPlayingRow.song_artist, singerName: nowPlayingRow.singer_name } : null,
          pendingCount: pendingRows.length,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
      },
      async getDisplaySnapshot(venueId) {
        const [venueResult, nowPlayingRow, pendingRows, promotionsResult] = await Promise.all([
          pool_12.pool.query("select * from venues where id = $1", [venueId]),
          fetchNowPlaying(venueId),
          fetchPending(venueId),
          pool_12.pool.query("select * from promotions where venue_id = $1 and is_active = true order by sort_order asc", [venueId])
        ]);
        const venue = venueResult.rows[0];
        if (!venue)
          throw new errors_1.NotFoundError("Venue");
        const upNextRows = pendingRows.slice(0, 3);
        const toUpcoming = (row) => ({
          queueEntryId: row.id,
          singerName: venue.privacy_mode ? "" : row.singer_name,
          tableLabel: row.table_label,
          songTitle: row.song_title,
          artist: row.song_artist,
          isFirstTimeSinger: row.is_first_time_singer
        });
        const calledRow = pendingRows.find((r) => r.called_at !== null) ?? null;
        const announcement = {
          callState: calledRow ? "CALLING" : "IDLE",
          calling: calledRow ? toUpcoming(calledRow) : null,
          calledAt: calledRow?.called_at?.toISOString() ?? null,
          countdownSeconds: venue.announcement_countdown_seconds
        };
        return {
          venueId,
          branding: {
            venueName: venue.name,
            logoUrl: venue.logo_url,
            primaryColor: venue.primary_color,
            accentColor: venue.accent_color,
            tagline: venue.tagline
          },
          nowPlaying: nowPlayingRow ? nowPlayingToDTO(nowPlayingRow) : null,
          onDeck: pendingRows[0] ? toQueueEntryDTO(pendingRows[0], { position: 1, estimatedWaitSeconds: 0 }) : null,
          upNext: upNextRows.map(toUpcoming),
          announcement,
          privacyMode: venue.privacy_mode,
          lyricsPosition: venue.lyrics_position,
          emergencyStopActive: venue.emergency_stop_active,
          idlePromotions: promotionsResult.rows.map((p) => ({
            id: p.id,
            title: p.title,
            mediaUrl: `/media/promotions/${p.media_path}`,
            mediaType: p.media_type,
            displaySeconds: p.display_seconds,
            sortOrder: p.sort_order,
            isActive: p.is_active
          })),
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
      },
      /**
       * `customerId` is optional and additive (Phase 2A, 2A.1 progressive
       * onboarding + 2A.12 request acceptance modes): a request from an
       * anonymous phone (customerId undefined) behaves byte-for-byte as it
       * always has. Passing a customerId only ever adds behavior on top -
       * linking the request to an account and, if the venue has HYBRID/MANUAL
       * acceptance rules or member queue privileges configured, feeding those
       * decisions - it never changes what happens for a guest.
       */
      async createRequest(venueId, payload, customerId = null) {
        if (!payload.singerName?.trim())
          throw new errors_1.ValidationError("Singer name is required");
        if (!payload.songId)
          throw new errors_1.ValidationError("A song must be selected");
        const songResult = await pool_12.pool.query("select * from songs where id = $1", [payload.songId]);
        const song = songResult.rows[0];
        if (!song || song.is_archived)
          throw new errors_1.NotFoundError("Song");
        let table = null;
        if (payload.tableCode) {
          const tableResult = await pool_12.pool.query("select id from tables where venue_id = $1 and code = $2 and is_active = true", [
            venueId,
            payload.tableCode
          ]);
          table = tableResult.rows[0] ?? null;
          if (!table)
            throw new errors_1.ValidationError("Unrecognized or inactive table");
        }
        const acceptanceRules = await acceptanceService_1.acceptanceService.getRules(venueId);
        const requestedVersionId = acceptanceRules.customerVersionChoiceEnabled ? payload.versionId : null;
        let versionId = null;
        let versionKeyShiftCapable = false;
        if (requestedVersionId) {
          const versionResult = await pool_12.pool.query("select id, song_id, key_shift_capable from song_versions where id = $1", [requestedVersionId]);
          const version = versionResult.rows[0];
          if (!version || version.song_id !== payload.songId)
            throw new errors_1.ValidationError("Unrecognized version for this song");
          versionId = version.id;
          versionKeyShiftCapable = version.key_shift_capable;
        } else {
          const defaultVersionResult = await pool_12.pool.query("select id, key_shift_capable from song_versions where song_id = $1 and is_default = true limit 1", [
            payload.songId
          ]);
          const defaultVersion = defaultVersionResult.rows[0];
          versionId = defaultVersion?.id ?? null;
          versionKeyShiftCapable = defaultVersion?.key_shift_capable ?? false;
        }
        const keyOffsetSemitones = versionKeyShiftCapable ? (0, shared_1.clampKeyShift)(payload.keyOffsetSemitones ?? 0) : 0;
        const tempoPercent = versionKeyShiftCapable ? (0, shared_1.clampTempoPercent)(payload.tempoPercent ?? shared_1.TEMPO_DEFAULT_PERCENT) : shared_1.TEMPO_DEFAULT_PERCENT;
        const requestType = payload.requestType ?? "SOLO";
        const participantNames = (payload.participantNames ?? []).map((n) => n.trim()).filter(Boolean).slice(0, shared_1.MAX_PARTICIPANT_NAMES).map((n) => n.slice(0, shared_1.PARTICIPANT_NAME_MAX_LENGTH));
        if (participantNames.some((n) => !(0, shared_1.isFreeTextContentSafe)(n))) {
          throw new errors_1.ValidationError("A participant name contains content that isn't allowed - please rephrase it");
        }
        const privateNote = payload.privateNote?.trim() ? payload.privateNote.trim().slice(0, shared_1.PRIVATE_NOTE_MAX_LENGTH) : null;
        if (privateNote && !(0, shared_1.isFreeTextContentSafe)(privateNote)) {
          throw new errors_1.ValidationError("That note contains content that isn't allowed (links, phone numbers, and profanity aren't permitted) - please rephrase it");
        }
        const stationName = payload.stationName?.trim() ? payload.stationName.trim().slice(0, shared_1.STATION_NAME_MAX_LENGTH) : null;
        const idempotentQueue = await pool_12.pool.query(`select q.id from queue q join song_requests sr on sr.id = q.song_request_id
       where sr.venue_id = $1 and sr.client_request_id = $2`, [venueId, payload.clientRequestId]);
        const idempotentApproval = idempotentQueue.rows[0] ? null : await pool_12.pool.query(`select pa.id, pa.status from pending_approvals pa join song_requests sr on sr.id = pa.song_request_id
           where sr.venue_id = $1 and sr.client_request_id = $2`, [venueId, payload.clientRequestId]);
        if (!idempotentQueue.rows[0] && !idempotentApproval?.rows[0]) {
          const dupeResult = await pool_12.pool.query(`select 1 from queue
         where venue_id = $1 and song_id = $2 and status in ('PENDING','PLAYING')
           and requested_at >= now() - interval '${DUPLICATE_WINDOW_MINUTES} minutes'
           and (lower(singer_name) = lower($3) ${table ? "or table_id = $4" : ""})
         union all
         select 1 from pending_approvals pa join song_requests sr on sr.id = pa.song_request_id
         where pa.venue_id = $1 and pa.song_id = $2 and pa.status = 'AWAITING_APPROVAL'
           and sr.requested_at >= now() - interval '${DUPLICATE_WINDOW_MINUTES} minutes'
           and (lower(pa.singer_name) = lower($3) ${table ? "or pa.table_id = $4" : ""})
         limit 1`, table ? [venueId, payload.songId, payload.singerName.trim(), table.id] : [venueId, payload.songId, payload.singerName.trim()]);
          if (dupeResult.rows.length > 0)
            throw new errors_1.DuplicateRequestError();
        }
        if (idempotentApproval?.rows[0]) {
          return {
            awaitingApproval: idempotentApproval.rows[0].status === "AWAITING_APPROVAL",
            pendingApprovalId: idempotentApproval.rows[0].id,
            queueEntry: null,
            position: null,
            estimatedWaitSeconds: null
          };
        }
        const hasActiveMembership = customerId ? await membershipService_1.membershipService.hasActiveMembership(customerId, venueId) : false;
        const autoApprove = idempotentQueue.rows[0] != null || await acceptanceService_1.acceptanceService.shouldAutoApprove(venueId, {
          songId: payload.songId,
          tableCode: payload.tableCode ?? null,
          hasActiveMembership
        });
        if (!autoApprove) {
          const approvalId = await (0, pool_12.withTransaction)(async (client) => {
            const requestResult = await client.query(`insert into song_requests
             (venue_id, table_id, song_id, singer_name, client_request_id, customer_id,
              version_id, request_type, participant_names, private_note, key_offset_semitones, tempo_percent, station_name)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`, [
              venueId,
              table?.id ?? null,
              payload.songId,
              payload.singerName.trim(),
              payload.clientRequestId,
              customerId,
              versionId,
              requestType,
              participantNames,
              privateNote,
              keyOffsetSemitones,
              tempoPercent,
              stationName
            ]);
            const approvalResult = await client.query(`insert into pending_approvals (venue_id, song_request_id, song_id, singer_name, table_id, customer_id)
           values ($1, $2, $3, $4, $5, $6) returning id`, [venueId, requestResult.rows[0].id, payload.songId, payload.singerName.trim(), table?.id ?? null, customerId]);
            return approvalResult.rows[0].id;
          });
          if (customerId)
            await customerService_1.customerService.recordVisit(venueId, customerId);
          return { awaitingApproval: true, pendingApprovalId: approvalId, queueEntry: null, position: null, estimatedWaitSeconds: null };
        }
        const membership = customerId && hasActiveMembership ? await membershipService_1.membershipService.getActiveMembership(customerId, venueId) : null;
        const entryId = await (0, pool_12.withTransaction)(async (client) => {
          if (idempotentQueue.rows[0])
            return idempotentQueue.rows[0].id;
          await lockVenueQueueOrder(client, venueId);
          let priorityTierKey = null;
          if (customerId && membership) {
            const eligible = await queuePrivilegeService_1.queuePrivilegeService.checkAndReserveEligibility(client, venueId, customerId, membership.tier.key);
            if (eligible)
              priorityTierKey = membership.tier.key;
          }
          let sortOrder = null;
          if (priorityTierKey) {
            const pendingRows = await fetchPending(venueId, client);
            const rotationRow = await client.query("select last_played_at from singer_rotation_state where venue_id = $1 and lower(singer_name) = lower($2)", [
              venueId,
              payload.singerName.trim()
            ]);
            const rulesRow = await client.query("select no_back_to_back from member_queue_rules where venue_id = $1", [venueId]);
            const lastPlayedAt = rotationRow.rows[0]?.last_played_at ?? null;
            const noBackToBack = rulesRow.rows[0]?.no_back_to_back ?? true;
            sortOrder = queuePrivilegeService_1.queuePrivilegeService.computeInsertionSortOrder(pendingRows, lastPlayedAt, noBackToBack, sortOrder_1.between);
            if (sortOrder === null)
              priorityTierKey = null;
          }
          if (sortOrder === null) {
            const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
              venueId
            ]);
            sortOrder = (0, sortOrder_1.nextAppendOrder)(maxOrderResult.rows[0]?.max ?? null);
          }
          const requestResult = await client.query(`insert into song_requests
           (venue_id, table_id, song_id, singer_name, client_request_id, customer_id,
            version_id, request_type, participant_names, private_note, key_offset_semitones, tempo_percent, station_name)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) returning id`, [
            venueId,
            table?.id ?? null,
            payload.songId,
            payload.singerName.trim(),
            payload.clientRequestId,
            customerId,
            versionId,
            requestType,
            participantNames,
            privateNote,
            keyOffsetSemitones,
            tempoPercent,
            stationName
          ]);
          const queueResult = await client.query(`insert into queue
           (venue_id, song_request_id, song_id, singer_name, table_id, status, sort_order, added_manually,
            song_version_id, key_shift_semitones, tempo_percent)
         values ($1, $2, $3, $4, $5, 'PENDING', $6, false, $7, $8, $9) returning id`, [
            venueId,
            requestResult.rows[0].id,
            payload.songId,
            payload.singerName.trim(),
            table?.id ?? null,
            sortOrder,
            versionId,
            keyOffsetSemitones,
            tempoPercent
          ]);
          await client.query("update songs set request_count = request_count + 1 where id = $1", [payload.songId]);
          if (priorityTierKey && customerId) {
            await client.query("insert into priority_usage_log (venue_id, customer_id, queue_id, tier_key) values ($1, $2, $3, $4)", [
              venueId,
              customerId,
              queueResult.rows[0].id,
              priorityTierKey
            ]);
          }
          return queueResult.rows[0].id;
        });
        if (customerId)
          await customerService_1.customerService.recordVisit(venueId, customerId);
        const [pending, nowPlayingRow] = await Promise.all([fetchPending(venueId), fetchNowPlaying(venueId)]);
        const index = pending.findIndex((e) => e.id === entryId);
        const position = index === -1 ? pending.length : index + 1;
        const entryRow = index === -1 ? await fetchById(venueId, entryId) : pending[index];
        const aheadDurations = (index === -1 ? pending : pending.slice(0, index)).map((r) => r.song_duration_seconds);
        const estimatedWaitSeconds = (0, shared_1.estimateWaitSecondsForQueue)(aheadDurations, remainingSecondsOf(nowPlayingRow));
        return {
          awaitingApproval: false,
          pendingApprovalId: null,
          queueEntry: toQueueEntryDTO(entryRow, { position, estimatedWaitSeconds }),
          position,
          estimatedWaitSeconds
        };
      },
      /** Operator (or auto-approve rule) accepts a pending approval into the real queue - the only place a pending_approvals row ever turns into a queue row. */
      async approveFromPending(venueId, approvalId, decidedByUserId) {
        const approval = await acceptanceService_1.acceptanceService.getById(venueId, approvalId);
        const entryId = await (0, pool_12.withTransaction)(async (client) => {
          await lockVenueQueueOrder(client, venueId);
          const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [venueId]);
          const sortOrder = (0, sortOrder_1.nextAppendOrder)(maxOrderResult.rows[0]?.max ?? null);
          const queueResult = await client.query(`insert into queue
           (venue_id, song_request_id, song_id, singer_name, table_id, status, sort_order, added_manually,
            song_version_id, key_shift_semitones, tempo_percent)
         values ($1, $2, $3, $4, $5, 'PENDING', $6, false, $7, $8, $9) returning id`, [
            venueId,
            approval.song_request_id,
            approval.song_id,
            approval.singer_name,
            approval.table_id,
            sortOrder,
            approval.sr_version_id ?? null,
            approval.sr_key_offset_semitones ?? 0,
            approval.sr_tempo_percent ?? 100
          ]);
          await client.query("update songs set request_count = request_count + 1 where id = $1", [approval.song_id]);
          await client.query("update pending_approvals set status = 'APPROVED', decided_by_user_id = $1, decided_at = now() where id = $2", [decidedByUserId, approvalId]);
          return queueResult.rows[0].id;
        });
        const [pending, nowPlayingRow] = await Promise.all([fetchPending(venueId), fetchNowPlaying(venueId)]);
        const index = pending.findIndex((e) => e.id === entryId);
        return toQueueEntryDTO(pending[index], {
          position: index + 1,
          estimatedWaitSeconds: (0, shared_1.estimateWaitSecondsForQueue)(pending.slice(0, index).map((r) => r.song_duration_seconds), remainingSecondsOf(nowPlayingRow))
        });
      },
      /**
       * A customer's own device checking back on the one request it holds the
       * id for (returned from createRequest above, kept client-side). Scoped to
       * this venue and this exact id - never enumerable into anyone else's
       * request - and deliberately returns only what a customer should ever see
       * about their own request, not the full staff-facing QueueEntryDTO.
       */
      async getPublicStatus(venueId, queueEntryId) {
        const row = await fetchById(venueId, queueEntryId);
        if (!row)
          return null;
        let position = null;
        let estimatedWaitSeconds = null;
        if (row.status === "PENDING") {
          const [pending, nowPlayingRow] = await Promise.all([fetchPending(venueId), fetchNowPlaying(venueId)]);
          const index = pending.findIndex((e) => e.id === queueEntryId);
          if (index !== -1) {
            position = index + 1;
            estimatedWaitSeconds = (0, shared_1.estimateWaitSecondsForQueue)(pending.slice(0, index).map((r) => r.song_duration_seconds), remainingSecondsOf(nowPlayingRow));
          }
        }
        return {
          id: row.id,
          songTitle: row.song_title,
          artist: row.song_artist,
          singerName: row.singer_name,
          status: row.status,
          position,
          estimatedWaitSeconds,
          canCancel: row.status === "PENDING"
        };
      },
      /**
       * Customer-initiated cancellation of their own still-pending request.
       * Reuses the existing REMOVED terminal status rather than adding a new
       * CANCELLED enum value - both mean "left the queue without playing," and
       * this avoids a schema migration for what is, to every other part of the
       * system (history, analytics, the operator's queue view), an identical
       * outcome to an operator removing it. Only PENDING requests are
       * cancellable - once a song has started playing, or already finished,
       * cancellation no longer makes sense.
       */
      async cancelOwnRequest(venueId, queueEntryId) {
        const row = await fetchById(venueId, queueEntryId);
        if (!row)
          throw new errors_1.NotFoundError("Request");
        if (row.status !== "PENDING") {
          throw new errors_1.ConflictError("This request can no longer be canceled - it's already playing or finished.");
        }
        await transitionToTerminal(venueId, queueEntryId, "REMOVED");
      },
      async manualAdd(venueId, payload) {
        const songResult = await pool_12.pool.query("select * from songs where id = $1", [payload.songId]);
        const song = songResult.rows[0];
        if (!song || song.is_archived)
          throw new errors_1.NotFoundError("Song");
        let tableId = null;
        if (payload.tableCode) {
          const tableResult = await pool_12.pool.query("select id from tables where venue_id = $1 and code = $2", [venueId, payload.tableCode]);
          tableId = tableResult.rows[0]?.id ?? null;
        }
        const entryId = await (0, pool_12.withTransaction)(async (client) => {
          await lockVenueQueueOrder(client, venueId);
          const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
            venueId
          ]);
          const sortOrder = (0, sortOrder_1.nextAppendOrder)(maxOrderResult.rows[0]?.max ?? null);
          const result = await client.query(`insert into queue (venue_id, song_id, singer_name, table_id, status, sort_order, added_manually)
         values ($1, $2, $3, $4, 'PENDING', $5, true) returning id`, [venueId, payload.songId, payload.singerName.trim(), tableId, sortOrder]);
          await client.query("update songs set request_count = request_count + 1 where id = $1", [payload.songId]);
          return result.rows[0].id;
        });
        const [pending, nowPlayingRow] = await Promise.all([fetchPending(venueId), fetchNowPlaying(venueId)]);
        const index = pending.findIndex((e) => e.id === entryId);
        return toQueueEntryDTO(pending[index], {
          position: index + 1,
          estimatedWaitSeconds: (0, shared_1.estimateWaitSecondsForQueue)(pending.slice(0, index).map((r) => r.song_duration_seconds), remainingSecondsOf(nowPlayingRow))
        });
      },
      async reorder(venueId, queueEntryId, direction) {
        const pending = await fetchPending(venueId);
        const index = pending.findIndex((e) => e.id === queueEntryId);
        if (index === -1)
          throw new errors_1.NotFoundError("Queue entry");
        const swapIndex = direction === "UP" ? index - 1 : index + 1;
        if (swapIndex < 0 || swapIndex >= pending.length)
          return;
        const before = direction === "UP" ? pending[swapIndex - 1]?.sort_order ?? null : pending[swapIndex]?.sort_order ?? null;
        const after = direction === "UP" ? pending[swapIndex]?.sort_order ?? null : pending[swapIndex + 1]?.sort_order ?? null;
        const newSortOrder = (0, sortOrder_1.between)(before, after);
        await pool_12.pool.query("update queue set sort_order = $1, updated_at = now() where id = $2", [newSortOrder, queueEntryId]);
      },
      /** Drag-and-drop: move an entry so it lands at `targetIndex` (0-based) among pending entries. */
      async moveToIndex(venueId, queueEntryId, targetIndex) {
        const pending = await fetchPending(venueId);
        if (!pending.some((e) => e.id === queueEntryId))
          throw new errors_1.NotFoundError("Queue entry");
        const withoutTarget = pending.filter((e) => e.id !== queueEntryId);
        const clampedIndex = Math.max(0, Math.min(targetIndex, withoutTarget.length));
        const before = clampedIndex > 0 ? withoutTarget[clampedIndex - 1].sort_order : null;
        const after = clampedIndex < withoutTarget.length ? withoutTarget[clampedIndex].sort_order : null;
        const newSortOrder = (0, sortOrder_1.between)(before, after);
        await pool_12.pool.query("update queue set sort_order = $1, updated_at = now() where id = $2", [newSortOrder, queueEntryId]);
      },
      async startPlayback(venueId, queueEntryId) {
        const alreadyPlaying = await fetchNowPlaying(venueId);
        if (alreadyPlaying && alreadyPlaying.id !== queueEntryId) {
          throw new errors_1.ConflictError(`"${alreadyPlaying.song_title}" is already playing. Complete or skip it before starting another song.`);
        }
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        if (entry.status !== "PENDING" && entry.status !== "PLAYING") {
          throw new errors_1.ConflictError("Only a pending request can be started");
        }
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("update queue set called_at = null where venue_id = $1 and called_at is not null", [venueId]);
          await client.query("update venues set emergency_stop_active = false where id = $1 and emergency_stop_active = true", [venueId]);
          await client.query(`update queue set status = 'PLAYING', started_at = coalesce(started_at, now()), last_position_seconds = 0, updated_at = now()
         where id = $1`, [queueEntryId]);
          await client.query(`insert into singer_rotation_state (venue_id, singer_name, last_played_at, is_first_time, updated_at)
         values ($1, $2, now(), false, now())
         on conflict (venue_id, singer_name) do update set last_played_at = now(), is_first_time = false, updated_at = now()`, [venueId, entry.singer_name]);
        });
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      /**
       * Emergency stop / global panic control (Phase 1 final closure, Category
       * 2). One button, no target entry to pick: silences whatever is currently
       * PLAYING (transitioned to SKIPPED, same as the operator's own Skip
       * button, so it leaves a normal, honest history row rather than a special
       * "emergency" status the rest of the system would need to know about),
       * clears any in-flight singer-announcement call, and raises a venue-wide
       * flag the display renders as a full-screen "Please Stand By" overlay
       * above everything else - a deliberately reassuring state for the room
       * rather than an abrupt cut to black or, worse, the normal idle/promo
       * screen (which might show a promotional video mid-emergency). This is
       * also the "force-recovery" override this venue previously lacked: unlike
       * Complete/Skip, it needs no known-good target queue-entry id, so it
       * works even if the operator isn't sure what's actually playing.
       */
      async emergencyStop(venueId, operatorUserId) {
        const nowPlaying = await fetchNowPlaying(venueId);
        await (0, pool_12.withTransaction)(async (client) => {
          if (nowPlaying) {
            await client.query("update queue set status = 'SKIPPED', completed_at = now(), called_at = null, updated_at = now() where id = $1", [
              nowPlaying.id
            ]);
            const durationPlayed = nowPlaying.started_at ? Math.max(0, Math.floor((Date.now() - nowPlaying.started_at.getTime()) / 1e3)) : null;
            const venueResult = await client.query("select name from venues where id = $1", [venueId]);
            const interruptionResult = await client.query("select count(*)::int as n from playback_interruptions where queue_id = $1", [nowPlaying.id]);
            await client.query(`insert into play_history (
             venue_id, song_id, table_id, singer_name, status, requested_at, started_at, completed_at, duration_played_seconds,
             song_version_id, key_shift_semitones, tempo_percent, operator_user_id, venue_name_snapshot, interruption_count
           ) values ($1, $2, $3, $4, 'SKIPPED', $5, $6, now(), $7, $8, $9, $10, $11, $12, $13)`, [
              venueId,
              nowPlaying.song_id,
              nowPlaying.table_id,
              nowPlaying.singer_name,
              nowPlaying.requested_at,
              nowPlaying.started_at,
              durationPlayed,
              nowPlaying.resolved_version_id,
              nowPlaying.key_shift_semitones,
              nowPlaying.tempo_percent,
              operatorUserId ?? null,
              venueResult.rows[0]?.name ?? null,
              interruptionResult.rows[0]?.n ?? 0
            ]);
          }
          await client.query("update queue set called_at = null where venue_id = $1 and called_at is not null", [venueId]);
          await client.query("update venues set emergency_stop_active = true where id = $1", [venueId]);
        });
        logger_12.logger.warn("emergency stop triggered", { venueId, operatorUserId, hadNowPlaying: !!nowPlaying });
      },
      /** Clears the emergency-stop flag - the display returns to its normal idle/promo state and playback can resume as usual. */
      async resumeOperation(venueId) {
        await pool_12.pool.query("update venues set emergency_stop_active = false where id = $1", [venueId]);
      },
      /** Operator picks a specific playable version for a still-pending (or currently-playing) entry before/during playback. */
      async selectVersion(venueId, queueEntryId, songVersionId) {
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        const version = await versionService_1.versionService.getRawById(songVersionId);
        if (!version || version.song_id !== entry.song_id) {
          throw new errors_1.ValidationError("That version doesn't belong to this entry's song");
        }
        const keyShiftSemitones = version.key_shift_capable ? entry.key_shift_semitones : 0;
        await pool_12.pool.query("update queue set song_version_id = $1, key_shift_semitones = $2, updated_at = now() where id = $3", [
          songVersionId,
          keyShiftSemitones,
          queueEntryId
        ]);
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      /**
       * Key/pitch control (item 3): direction-based (not "set to absolute value")
       * so the operator UI is always just +/-/reset, matching the physical
       * "key up/key down" buttons on real karaoke hardware. Clamped server-side
       * (the authoritative source, even though the client also disables the
       * button at the edge) and rejected outright for a version that isn't
       * key_shift_capable - never a UI-only control that silently does nothing.
       */
      async setKeyShift(venueId, queueEntryId, direction) {
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        if (!entry.version_key_shift_capable) {
          throw new errors_1.ValidationError("This version doesn't support key shifting - switch to an audio-based version first.");
        }
        const next = direction === "RESET" ? 0 : (0, shared_1.clampKeyShift)(entry.key_shift_semitones + (direction === "UP" ? shared_1.KEY_SHIFT_STEP_SEMITONES : -shared_1.KEY_SHIFT_STEP_SEMITONES));
        await pool_12.pool.query("update queue set key_shift_semitones = $1, updated_at = now() where id = $2", [next, queueEntryId]);
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      /**
       * Tempo control (item 4): supported for every version kind (unlike key
       * shift) since native playbackRate + preservesPitch works on both
       * <video> and <audio> elements - see docs/PHASE_1_3_PREMIUM_PERFORMANCE.md
       * for why key shift is more restricted than tempo.
       */
      async setTempo(venueId, queueEntryId, direction) {
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        const next = direction === "RESET" ? shared_1.TEMPO_DEFAULT_PERCENT : (0, shared_1.clampTempoPercent)(entry.tempo_percent + (direction === "UP" ? shared_1.TEMPO_STEP_PERCENT : -shared_1.TEMPO_STEP_PERCENT));
        await pool_12.pool.query("update queue set tempo_percent = $1, updated_at = now() where id = $2", [next, queueEntryId]);
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      /**
       * Guide vocal toggle (item 5): only ever turned on when the resolved
       * version actually has a real uploaded guide-vocal stem - never a
       * UI-only switch that does nothing. Persisted on the queue row (not just
       * a transient socket command) so it survives a display refresh mid-song,
       * same as key/tempo.
       */
      async setGuideVocalEnabled(venueId, queueEntryId, enabled) {
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        if (enabled && !entry.version_has_guide_vocal) {
          throw new errors_1.ValidationError("This version has no guide vocal track uploaded");
        }
        await pool_12.pool.query("update queue set guide_vocal_enabled = $1, updated_at = now() where id = $2", [enabled, queueEntryId]);
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      /**
       * Singer announcement / stage flow (item 6). Only ever one entry
       * "calling" at a time - calling a different one implicitly cancels the
       * previous call, rather than requiring the operator to explicitly cancel
       * first.
       */
      async callSinger(venueId, queueEntryId) {
        const entry = await fetchById(venueId, queueEntryId);
        if (!entry)
          throw new errors_1.NotFoundError("Queue entry");
        if (entry.status !== "PENDING")
          throw new errors_1.ConflictError("Only a pending entry can be called");
        await (0, pool_12.withTransaction)(async (client) => {
          await client.query("update queue set called_at = null where venue_id = $1 and called_at is not null", [venueId]);
          await client.query("update queue set called_at = now(), updated_at = now() where id = $1", [queueEntryId]);
        });
        const updated = await fetchById(venueId, queueEntryId);
        return toQueueEntryDTO(updated, { position: null, estimatedWaitSeconds: null });
      },
      async cancelCall(venueId, queueEntryId) {
        await pool_12.pool.query("update queue set called_at = null, updated_at = now() where id = $1 and venue_id = $2", [queueEntryId, venueId]);
      },
      /** Singer rotation (item 7): temporarily hold - excluded from the rotation suggestion, but still visible and manually playable. */
      async holdSinger(venueId, queueEntryId) {
        const result = await pool_12.pool.query("update queue set rotation_hold = true, updated_at = now() where id = $1 and venue_id = $2 and status = 'PENDING' returning id", [
          queueEntryId,
          venueId
        ]);
        if (!result.rows[0])
          throw new errors_1.NotFoundError("Pending queue entry");
      },
      /** Return a held singer's entry to the rotation. */
      async releaseSinger(venueId, queueEntryId) {
        const result = await pool_12.pool.query("update queue set rotation_hold = false, updated_at = now() where id = $1 and venue_id = $2 returning id", [
          queueEntryId,
          venueId
        ]);
        if (!result.rows[0])
          throw new errors_1.NotFoundError("Queue entry");
      },
      async completeCurrent(venueId, queueEntryId, operatorUserId) {
        await transitionToTerminal(venueId, queueEntryId, "COMPLETED", operatorUserId ?? null);
      },
      async skip(venueId, queueEntryId, operatorUserId) {
        await transitionToTerminal(venueId, queueEntryId, "SKIPPED", operatorUserId ?? null);
      },
      async markNoShow(venueId, queueEntryId, operatorUserId) {
        await transitionToTerminal(venueId, queueEntryId, "NO_SHOW", operatorUserId ?? null);
      },
      async remove(venueId, queueEntryId, operatorUserId) {
        await transitionToTerminal(venueId, queueEntryId, "REMOVED", operatorUserId ?? null);
      },
      async replay(venueId, queueEntryId) {
        const original = await fetchById(venueId, queueEntryId);
        if (!original)
          throw new errors_1.NotFoundError("Queue entry");
        const entryId = await (0, pool_12.withTransaction)(async (client) => {
          const maxOrderResult = await client.query("select max(sort_order) as max from queue where venue_id = $1 and status = 'PENDING'", [
            venueId
          ]);
          const sortOrder = (0, sortOrder_1.nextAppendOrder)(maxOrderResult.rows[0]?.max ?? null);
          const result = await client.query(`insert into queue (venue_id, song_id, singer_name, table_id, status, sort_order, added_manually, replay_of_id, song_version_id)
         values ($1, $2, $3, $4, 'PENDING', $5, true, $6, $7) returning id`, [venueId, original.song_id, original.singer_name, original.table_id, sortOrder, original.id, original.song_version_id]);
          return result.rows[0].id;
        });
        const [pending, nowPlayingRow] = await Promise.all([fetchPending(venueId), fetchNowPlaying(venueId)]);
        const index = pending.findIndex((e) => e.id === entryId);
        return toQueueEntryDTO(pending[index], {
          position: index + 1,
          estimatedWaitSeconds: (0, shared_1.estimateWaitSecondsForQueue)(pending.slice(0, index).map((r) => r.song_duration_seconds), remainingSecondsOf(nowPlayingRow))
        });
      },
      /** Throttled so a display streaming a progress tick every second doesn't turn into a write per second. */
      async recordPlaybackProgress(queueEntryId, positionSeconds) {
        const last = lastPersisted.get(queueEntryId) ?? 0;
        const now = Date.now();
        if (now - last < PROGRESS_PERSIST_INTERVAL_MS)
          return;
        lastPersisted.set(queueEntryId, now);
        await pool_12.pool.query("update queue set last_position_seconds = $1, updated_at = now() where id = $2", [Math.floor(positionSeconds), queueEntryId]).catch((err) => logger_12.logger.warn("progress persist failed", { error: String(err), queueEntryId }));
      }
    };
    var lastPersisted = /* @__PURE__ */ new Map();
    async function transitionToTerminal(venueId, queueEntryId, status, operatorUserId = null) {
      const entry = await fetchById(venueId, queueEntryId);
      if (!entry)
        throw new errors_1.NotFoundError("Queue entry");
      await (0, pool_12.withTransaction)(async (client) => {
        await client.query("update queue set status = $1, completed_at = now(), called_at = null, updated_at = now() where id = $2", [
          status,
          queueEntryId
        ]);
        const durationPlayed = entry.started_at ? Math.max(0, Math.floor((Date.now() - entry.started_at.getTime()) / 1e3)) : null;
        const venueResult = await client.query("select name from venues where id = $1", [venueId]);
        const interruptionResult = await client.query("select count(*)::int as n from playback_interruptions where queue_id = $1", [queueEntryId]);
        await client.query(`insert into play_history (
         venue_id, song_id, table_id, singer_name, status, requested_at, started_at, completed_at, duration_played_seconds,
         song_version_id, key_shift_semitones, tempo_percent, operator_user_id, venue_name_snapshot, interruption_count
       ) values ($1, $2, $3, $4, $5, $6, $7, now(), $8, $9, $10, $11, $12, $13, $14)`, [
          venueId,
          entry.song_id,
          entry.table_id,
          entry.singer_name,
          status,
          entry.requested_at,
          entry.started_at,
          durationPlayed,
          entry.resolved_version_id,
          entry.key_shift_semitones,
          entry.tempo_percent,
          operatorUserId,
          venueResult.rows[0]?.name ?? null,
          interruptionResult.rows[0]?.n ?? 0
        ]);
      });
    }
    async function recordInterruptionForNowPlaying(venueId, kind) {
      const nowPlaying = await fetchNowPlaying(venueId);
      if (!nowPlaying)
        return;
      await pool_12.pool.query("insert into playback_interruptions (queue_id, kind) values ($1, $2)", [nowPlaying.id, kind]).catch((err) => logger_12.logger.warn("failed to record playback interruption", { error: String(err), venueId, kind }));
    }
  }
});

