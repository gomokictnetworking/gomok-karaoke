var require_dist5 = __commonJS({
  "../../packages/shared/dist/index.js"(exports2) {
    "use strict";
    Object.defineProperty(exports2, "__esModule", { value: true });
    exports2.MAX_PARTICIPANT_NAMES = exports2.PARTICIPANT_NAME_MAX_LENGTH = exports2.STATION_NAME_MAX_LENGTH = exports2.PRIVATE_NOTE_MAX_LENGTH = exports2.TEMPO_DEFAULT_PERCENT = exports2.TEMPO_STEP_PERCENT = exports2.TEMPO_MAX_PERCENT = exports2.TEMPO_MIN_PERCENT = exports2.KEY_SHIFT_STEP_SEMITONES = exports2.KEY_SHIFT_MAX_SEMITONES = exports2.KEY_SHIFT_MIN_SEMITONES = exports2.HANDOFF_BUFFER_SECONDS = exports2.DEFAULT_SLOT_SECONDS = exports2.SOCKET_EVENTS = void 0;
    exports2.estimateWaitSecondsForQueue = estimateWaitSecondsForQueue;
    exports2.clampKeyShift = clampKeyShift;
    exports2.clampTempoPercent = clampTempoPercent;
    exports2.isFreeTextContentSafe = isFreeTextContentSafe;
    exports2.parseLrc = parseLrc;
    exports2.lrcToPlainText = lrcToPlainText;
    exports2.getLyricHighlightState = getLyricHighlightState;
    exports2.computePlaybackMode = computePlaybackMode;
    exports2.SOCKET_EVENTS = {
      // Rooms: clients join one of these on connect
      JOIN_VENUE: "join:venue",
      // { venueId, role: 'customer' | 'operator' | 'display' }
      // Server -> operator/admin/staff clients only (full detail, every singer's name + table)
      QUEUE_SNAPSHOT: "queue:snapshot",
      // QueueSnapshotDTO
      // Server -> customer clients only (privacy-limited: no other singers' names)
      QUEUE_PUBLIC_SNAPSHOT: "queue:public-snapshot",
      // PublicQueueSnapshotDTO
      // Server -> display clients (what the TV should show)
      DISPLAY_SNAPSHOT: "display:snapshot",
      // DisplaySnapshotDTO
      // Operator -> server -> display: transport commands
      PLAYBACK_COMMAND: "playback:command",
      // PlaybackCommand
      // Display -> server -> operator: live progress ticks
      PLAYBACK_PROGRESS: "playback:progress",
      // { queueEntryId, positionSeconds, durationSeconds }
      // Server -> everyone in venue: a brand-new request just landed (for toast/sound cues)
      REQUEST_CREATED: "request:created",
      // QueueEntryDTO
      // Phase 2A (2A.12): server -> staff only - a request is waiting for an operator decision (MANUAL/HYBRID acceptance rules)
      APPROVAL_NEEDED: "approval:needed",
      // PendingApprovalDTO
      // Server -> a socket whose join:venue attempt failed authentication/authorization
      // (bad or missing session cookie, venue mismatch, or an unrecognized/unpaired
      // display token). The client never joined any room - only "customer" joins are
      // unauthenticated by design.
      JOIN_DENIED: "join:denied",
      // { reason: string }
      // Generic connection health
      PING: "ping",
      PONG: "pong"
    };
    exports2.DEFAULT_SLOT_SECONDS = 240;
    exports2.HANDOFF_BUFFER_SECONDS = 30;
    function estimateWaitSecondsForQueue(aheadSongDurationsSeconds, nowPlayingRemainingSeconds = 0) {
      const aheadTotal = aheadSongDurationsSeconds.reduce((sum, d) => sum + (d ?? exports2.DEFAULT_SLOT_SECONDS) + exports2.HANDOFF_BUFFER_SECONDS, 0);
      return Math.max(0, Math.round(nowPlayingRemainingSeconds)) + aheadTotal;
    }
    exports2.KEY_SHIFT_MIN_SEMITONES = -6;
    exports2.KEY_SHIFT_MAX_SEMITONES = 6;
    exports2.KEY_SHIFT_STEP_SEMITONES = 1;
    exports2.TEMPO_MIN_PERCENT = 70;
    exports2.TEMPO_MAX_PERCENT = 130;
    exports2.TEMPO_STEP_PERCENT = 5;
    exports2.TEMPO_DEFAULT_PERCENT = 100;
    function clampKeyShift(semitones) {
      return Math.max(exports2.KEY_SHIFT_MIN_SEMITONES, Math.min(exports2.KEY_SHIFT_MAX_SEMITONES, Math.round(semitones)));
    }
    function clampTempoPercent(percent) {
      return Math.max(exports2.TEMPO_MIN_PERCENT, Math.min(exports2.TEMPO_MAX_PERCENT, Math.round(percent)));
    }
    exports2.PRIVATE_NOTE_MAX_LENGTH = 300;
    exports2.STATION_NAME_MAX_LENGTH = 60;
    exports2.PARTICIPANT_NAME_MAX_LENGTH = 60;
    exports2.MAX_PARTICIPANT_NAMES = 8;
    var UNSAFE_FREE_TEXT_PATTERNS = [
      /https?:\/\//i,
      /\bwww\./i,
      /<\s*script/i,
      /\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/,
      // phone-number-shaped digit sequences
      /\b(fuck|shit|bitch|asshole|cunt)\b/i
    ];
    function isFreeTextContentSafe(text) {
      const trimmed = text.trim();
      if (!trimmed)
        return true;
      return !UNSAFE_FREE_TEXT_PATTERNS.some((pattern) => pattern.test(trimmed));
    }
    var LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
    function parseLrc(content) {
      const cues = [];
      const lines = content.split(/\r\n|\r|\n/);
      for (const line of lines) {
        LRC_TIMESTAMP_RE.lastIndex = 0;
        const matches = [...line.matchAll(LRC_TIMESTAMP_RE)];
        if (matches.length === 0)
          continue;
        const text = line.replace(LRC_TIMESTAMP_RE, "").trim();
        for (const m of matches) {
          const minutes = Number(m[1]);
          const seconds = Number(m[2]);
          const fraction = m[3] ? Number(m[3].padEnd(3, "0")) / 1e3 : 0;
          if (!Number.isFinite(minutes) || !Number.isFinite(seconds))
            continue;
          cues.push({ timeSeconds: minutes * 60 + seconds + fraction, text });
        }
      }
      cues.sort((a, b) => a.timeSeconds - b.timeSeconds);
      return cues;
    }
    var LRC_METADATA_TAG_RE = /\[[a-zA-Z]+:[^\]]*\]/g;
    function lrcToPlainText(content) {
      return content.split(/\r\n|\r|\n/).map((line) => line.replace(LRC_TIMESTAMP_RE, "").replace(LRC_METADATA_TAG_RE, "").trim()).filter((line) => line.length > 0).join("\n");
    }
    function getLyricHighlightState(cues, positionSeconds, upcomingCount = 2) {
      let currentIndex = -1;
      for (let i = 0; i < cues.length; i++) {
        if (cues[i].timeSeconds <= positionSeconds)
          currentIndex = i;
        else
          break;
      }
      const currentLine = currentIndex >= 0 ? cues[currentIndex].text : null;
      const upcomingLines = cues.slice(currentIndex + 1, currentIndex + 1 + upcomingCount).map((c) => c.text).filter((t) => t.length > 0);
      return { currentIndex, currentLine, upcomingLines };
    }
    function computePlaybackMode(versionKind, lyrics) {
      if (versionKind === "VIDEO_KARAOKE" || versionKind === "YOUTUBE_STREAM" || versionKind === null)
        return "VIDEO_ONLY";
      if (lyrics && lyrics.format === "LRC" && lyrics.cueCount > 0)
        return "AUDIO_LYRICS_SYNCED";
      if (lyrics && lyrics.content.trim().length > 0)
        return "AUDIO_LYRICS_PLAIN";
      return "VIDEO_ONLY";
    }
  }
});

