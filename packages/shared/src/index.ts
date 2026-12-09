/**
 * @gomok/shared
 *
 * Types and constants shared between the local server (apps/server) and the
 * web frontend (apps/web). This is the single source of truth for the
 * realtime event contract and the core domain shapes that cross the
 * network boundary. Keeping this in one place is what keeps customer,
 * operator, and TV display in sync without drifting out of step.
 */

// ---------------------------------------------------------------------------
// Domain enums
// ---------------------------------------------------------------------------

export type UserRole = "SUPER_ADMIN" | "VENUE_ADMIN" | "OPERATOR" | "STAFF";

export type QueueStatus =
  | "PENDING" // sitting in the queue, not yet played
  | "PLAYING" // currently on the TV/output
  | "COMPLETED" // finished successfully
  | "SKIPPED" // operator skipped it without playing
  | "NO_SHOW" // singer wasn't there when called
  | "REMOVED"; // manually removed by operator

export type AiJobStatus = "QUEUED" | "PROCESSING" | "READY" | "FAILED";

export type MediaKind =
  | "VIDEO"
  | "AUDIO_INSTRUMENTAL"
  | "AUDIO_ORIGINAL"
  | "AUDIO_GUIDE_VOCAL" // Phase 1.3: real pre-separated stems a venue already owns
  | "AUDIO_LEAD_VOCAL"
  | "LYRICS_LRC"
  | "LYRICS_TXT"
  | "YOUTUBE_STREAM"; // file_path holds the YouTube videoId, nothing on disk

export type SongSource = "LOCAL_LIBRARY" | "AI_GENERATED" | "ONLINE_APPROVED";

import type {
  SongVersionDTO,
  LyricsDTO,
  RequestType,
  UpcomingSingerDTO,
  SingerAnnouncementDTO,
  LyricsPosition,
} from "./types/core";

// ---------------------------------------------------------------------------
// Core domain shapes (wire format - dates are ISO strings over the network)
// ---------------------------------------------------------------------------

export interface SongDTO {
  id: string;
  title: string;
  artist: string;
  genre: string | null;
  language: string | null;
  durationSeconds: number | null;
  hasVideo: boolean;
  hasInstrumental: boolean;
  hasLyrics: boolean;
  source: SongSource;
  requestCount: number;
  createdAt: string;
  licenseType: string | null;
  licensedFrom: string | null;
  licenseExpiresAt: string | null; // YYYY-MM-DD
  isFeatured: boolean; // "Venue Picks"
  isExplicit: boolean;
  thumbnailUrl: string | null; // only ever set for ONLINE_APPROVED (YouTube) songs
}

export interface TableDTO {
  id: string;
  label: string; // e.g. "Table 12"
  code: string; // used in QR URL, e.g. "12"
  isActive: boolean;
}

export interface QueueEntryDTO {
  id: string;
  status: QueueStatus;
  singerName: string;
  tableLabel: string | null;
  tableCode: string | null;
  song: SongDTO;
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  position: number | null; // 1-based position among PENDING entries, null if not pending
  estimatedWaitSeconds: number | null;
  addedManually: boolean;
  /** The version this entry will play: the operator-selected one, else the song's default. */
  songVersion: SongVersionDTO | null;
  keyShiftSemitones: number;
  tempoPercent: number;
  guideVocalEnabled: boolean;
  rotationHold: boolean;
  calledAt: string | null;
  isFirstTimeSinger: boolean;
  isRotationSuggested: boolean;
  requestType: RequestType;
  participantNames: string[];
  privateNote: string | null;
  stationName: string | null;
  /** What the customer asked for at request time (the live values above are operator-controlled). */
  requestedKeyOffsetSemitones: number;
  requestedTempoPercent: number;
}

export interface NowPlayingDTO {
  queueEntry: QueueEntryDTO;
  playbackState: PlaybackState;
  lyrics: LyricsDTO | null;
  playbackMode: PlaybackMode;
}

export interface PlaybackState {
  isPlaying: boolean;
  positionSeconds: number;
  durationSeconds: number | null;
  volume: number; // 0-100
  muted: boolean;
  updatedAt: string;
}

export interface PromotionDTO {
  id: string;
  title: string;
  mediaUrl: string;
  mediaType: "IMAGE" | "VIDEO";
  displaySeconds: number;
  sortOrder: number;
  isActive: boolean;
}

export interface VenueBrandingDTO {
  venueName: string;
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
  tagline: string | null;
}

// ---------------------------------------------------------------------------
// Queue / display snapshot - what every client hydrates from on load and
// re-syncs from after a refresh or reconnect. This is intentionally a full
// snapshot (not a diff) so recovery-after-refresh is trivial and correct.
// ---------------------------------------------------------------------------

export interface QueueSnapshotDTO {
  venueId: string;
  nowPlaying: NowPlayingDTO | null;
  pending: QueueEntryDTO[];
  history: QueueEntryDTO[]; // most recent completed/skipped/no-show, capped
  emergencyStopActive: boolean;
  serverTime: string;
}

/**
 * What a customer's own device is allowed to see: enough to feel informed
 * (what's playing, roughly how long the wait is) without exposing every
 * other singer's name and table to a stranger's phone.
 */
export interface PublicQueueSnapshotDTO {
  venueId: string;
  nowPlaying: { songTitle: string; artist: string; singerName: string } | null;
  pendingCount: number;
  serverTime: string;
}

export interface DisplaySnapshotDTO {
  venueId: string;
  branding: VenueBrandingDTO;
  nowPlaying: NowPlayingDTO | null;
  onDeck: QueueEntryDTO | null; // next singer up, for "up next" teaser
  upNext: UpcomingSingerDTO[]; // first few pending entries (names blanked in privacy mode)
  announcement: SingerAnnouncementDTO;
  privacyMode: boolean;
  lyricsPosition: LyricsPosition;
  emergencyStopActive: boolean;
  idlePromotions: PromotionDTO[];
  serverTime: string;
}

// ---------------------------------------------------------------------------
// REST request/response payloads
// ---------------------------------------------------------------------------

export interface CreateRequestPayload {
  songId: string;
  singerName: string;
  tableCode?: string | null;
  clientRequestId: string; // idempotency key generated on the customer device
  // Request Station additions - all optional, the plain request flow never sends them.
  versionId?: string | null;
  requestType?: RequestType;
  participantNames?: string[];
  privateNote?: string | null;
  keyOffsetSemitones?: number;
  tempoPercent?: number;
  stationName?: string | null;
}

/**
 * Either the request landed in the queue (queueEntry/position/wait set), or
 * the venue's acceptance rules parked it for an operator decision
 * (awaitingApproval + pendingApprovalId, queue fields null).
 */
export interface CreateRequestResponse {
  awaitingApproval: boolean;
  pendingApprovalId: string | null;
  queueEntry: QueueEntryDTO | null;
  position: number | null;
  estimatedWaitSeconds: number | null;
}

export interface ReorderPayload {
  queueEntryId: string;
  direction: "UP" | "DOWN";
}

export interface ManualAddPayload {
  songId: string;
  singerName: string;
  tableCode?: string | null;
}

// ---------------------------------------------------------------------------
// Socket.IO event contract
//
// Design: state-changing queue operations go over REST (persisted,
// idempotent, safe to retry) and the server then broadcasts the updated
// snapshot over the "queue:snapshot" / "display:snapshot" events. Transport
// controls (play/pause/seek/volume) are latency sensitive and are relayed
// live over sockets directly from operator -> display, with the server also
// persisting periodic progress so a refreshed client can recover.
// ---------------------------------------------------------------------------

export const SOCKET_EVENTS = {
  // Rooms: clients join one of these on connect
  JOIN_VENUE: "join:venue", // { venueId, role: 'customer' | 'operator' | 'display' }

  // Server -> operator/admin/staff clients only (full detail, every singer's name + table)
  QUEUE_SNAPSHOT: "queue:snapshot", // QueueSnapshotDTO

  // Server -> customer clients only (privacy-limited: no other singers' names)
  QUEUE_PUBLIC_SNAPSHOT: "queue:public-snapshot", // PublicQueueSnapshotDTO

  // Server -> display clients (what the TV should show)
  DISPLAY_SNAPSHOT: "display:snapshot", // DisplaySnapshotDTO

  // Operator -> server -> display: transport commands
  PLAYBACK_COMMAND: "playback:command", // PlaybackCommand

  // Display -> server -> operator: live progress ticks
  PLAYBACK_PROGRESS: "playback:progress", // { queueEntryId, positionSeconds, durationSeconds }

  // Server -> everyone in venue: a brand-new request just landed (for toast/sound cues)
  REQUEST_CREATED: "request:created", // QueueEntryDTO

  // Phase 2A (2A.12): server -> staff only - a request is waiting for an operator
  // decision (MANUAL/HYBRID acceptance rules)
  APPROVAL_NEEDED: "approval:needed", // PendingApprovalDTO

  // Server -> a socket whose join:venue attempt failed authentication/authorization
  // (bad or missing session cookie, venue mismatch, or an unrecognized/unpaired
  // display token). The client never joined any room - only "customer" joins are
  // unauthenticated by design.
  JOIN_DENIED: "join:denied", // { reason: string }

  // Battle of Eras live voting: staff get the full live tally, display/crowd get
  // round state with tallies withheld until the operator reveals.
  VOTING_ROUND_UPDATED: "voting:round-updated", // VotingRoundResultsDTO
  VOTING_ROUND_PUBLIC: "voting:round-public", // VotingRoundResultsDTO (tally empty until revealed)

  // Generic connection health
  PING: "ping",
  PONG: "pong",
} as const;

export type PlaybackCommandType =
  | "PLAY"
  | "PAUSE"
  | "RESUME"
  | "STOP"
  | "SEEK"
  | "VOLUME"
  | "MUTE"
  | "UNMUTE";

export interface PlaybackCommand {
  type: PlaybackCommandType;
  queueEntryId?: string;
  seekSeconds?: number;
  volume?: number;
}

export interface JoinVenuePayload {
  venueId: string;
  role: "customer" | "operator" | "display" | "admin";
  tableCode?: string | null;
  /** Required for role "display": the pairing token from the admin's pairing link. */
  displayToken?: string;
}

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------

/** Average seconds a song takes when its real duration is unknown. */
export const DEFAULT_SLOT_SECONDS = 240;

/** Changeover time between singers, added on top of every song ahead in the queue. */
export const HANDOFF_BUFFER_SECONDS = 30;

/** Phase 1 helper, kept for callers that only know a count of singers ahead. */
export function estimateWaitSeconds(positionAheadCount: number): number {
  return positionAheadCount * (DEFAULT_SLOT_SECONDS + HANDOFF_BUFFER_SECONDS);
}

/**
 * Wait estimate from the real durations of every song ahead (null = unknown,
 * falls back to DEFAULT_SLOT_SECONDS) plus whatever is left of the song
 * currently playing.
 */
export function estimateWaitSecondsForQueue(
  aheadSongDurationsSeconds: Array<number | null>,
  nowPlayingRemainingSeconds = 0
): number {
  const aheadTotal = aheadSongDurationsSeconds.reduce<number>(
    (sum, d) => sum + (d ?? DEFAULT_SLOT_SECONDS) + HANDOFF_BUFFER_SECONDS,
    0
  );
  return Math.max(0, Math.round(nowPlayingRemainingSeconds)) + aheadTotal;
}

// ---------------------------------------------------------------------------
// Key / tempo control
// ---------------------------------------------------------------------------

export const KEY_SHIFT_MIN_SEMITONES = -6;
export const KEY_SHIFT_MAX_SEMITONES = 6;
export const KEY_SHIFT_STEP_SEMITONES = 1;
export const TEMPO_MIN_PERCENT = 70;
export const TEMPO_MAX_PERCENT = 130;
export const TEMPO_STEP_PERCENT = 5;
export const TEMPO_DEFAULT_PERCENT = 100;

export function clampKeyShift(semitones: number): number {
  return Math.max(KEY_SHIFT_MIN_SEMITONES, Math.min(KEY_SHIFT_MAX_SEMITONES, Math.round(semitones)));
}

export function clampTempoPercent(percent: number): number {
  return Math.max(TEMPO_MIN_PERCENT, Math.min(TEMPO_MAX_PERCENT, Math.round(percent)));
}

// ---------------------------------------------------------------------------
// Request station / free-text limits
// ---------------------------------------------------------------------------

export const PRIVATE_NOTE_MAX_LENGTH = 300;
export const STATION_NAME_MAX_LENGTH = 60;
export const PARTICIPANT_NAME_MAX_LENGTH = 60;
export const MAX_PARTICIPANT_NAMES = 8;

const UNSAFE_FREE_TEXT_PATTERNS: RegExp[] = [
  /https?:\/\//i,
  /\bwww\./i,
  /<\s*script/i,
  /\b\d{3}[\s.-]?\d{3}[\s.-]?\d{4}\b/, // phone-number-shaped digit sequences
  /\b(fuck|shit|bitch|asshole|cunt)\b/i,
];

/** Rejects links, script tags, phone numbers and obvious profanity in customer free text. */
export function isFreeTextContentSafe(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return !UNSAFE_FREE_TEXT_PATTERNS.some((pattern) => pattern.test(trimmed));
}

// ---------------------------------------------------------------------------
// Lyrics (LRC) helpers
// ---------------------------------------------------------------------------

export interface LyricCue {
  timeSeconds: number;
  text: string;
}

const LRC_TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

export function parseLrc(content: string): LyricCue[] {
  const cues: LyricCue[] = [];
  const lines = content.split(/\r\n|\r|\n/);
  for (const line of lines) {
    LRC_TIMESTAMP_RE.lastIndex = 0;
    const matches = [...line.matchAll(LRC_TIMESTAMP_RE)];
    if (matches.length === 0) continue;
    const text = line.replace(LRC_TIMESTAMP_RE, "").trim();
    for (const m of matches) {
      const minutes = Number(m[1]);
      const seconds = Number(m[2]);
      const fraction = m[3] ? Number(m[3].padEnd(3, "0")) / 1e3 : 0;
      if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) continue;
      cues.push({ timeSeconds: minutes * 60 + seconds + fraction, text });
    }
  }
  cues.sort((a, b) => a.timeSeconds - b.timeSeconds);
  return cues;
}

const LRC_METADATA_TAG_RE = /\[[a-zA-Z]+:[^\]]*\]/g;

export function lrcToPlainText(content: string): string {
  return content
    .split(/\r\n|\r|\n/)
    .map((line) => line.replace(LRC_TIMESTAMP_RE, "").replace(LRC_METADATA_TAG_RE, "").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

export interface LyricHighlightState {
  currentIndex: number;
  currentLine: string | null;
  upcomingLines: string[];
}

export function getLyricHighlightState(
  cues: LyricCue[],
  positionSeconds: number,
  upcomingCount = 2
): LyricHighlightState {
  let currentIndex = -1;
  for (let i = 0; i < cues.length; i++) {
    if (cues[i].timeSeconds <= positionSeconds) currentIndex = i;
    else break;
  }
  const currentLine = currentIndex >= 0 ? cues[currentIndex].text : null;
  const upcomingLines = cues
    .slice(currentIndex + 1, currentIndex + 1 + upcomingCount)
    .map((c) => c.text)
    .filter((t) => t.length > 0);
  return { currentIndex, currentLine, upcomingLines };
}

export type PlaybackMode = "VIDEO_ONLY" | "AUDIO_LYRICS_SYNCED" | "AUDIO_LYRICS_PLAIN";

export function computePlaybackMode(
  versionKind: string | null,
  lyrics: { format: string; cueCount: number; content: string } | null
): PlaybackMode {
  if (versionKind === "VIDEO_KARAOKE" || versionKind === "YOUTUBE_STREAM" || versionKind === null) return "VIDEO_ONLY";
  if (lyrics && lyrics.format === "LRC" && lyrics.cueCount > 0) return "AUDIO_LYRICS_SYNCED";
  if (lyrics && lyrics.content.trim().length > 0) return "AUDIO_LYRICS_PLAIN";
  return "VIDEO_ONLY";
}

// ---------------------------------------------------------------------------
// Later-phase DTOs, one file per feature area
// ---------------------------------------------------------------------------

export * from "./types/core";
export * from "./types/customer";
export * from "./types/admin";
export * from "./types/voting";
