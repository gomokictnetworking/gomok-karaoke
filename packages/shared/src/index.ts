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

export type MediaKind = "VIDEO" | "AUDIO_INSTRUMENTAL" | "LYRICS_LRC" | "LYRICS_TXT";

export type SongSource = "LOCAL_LIBRARY" | "AI_GENERATED" | "ONLINE_APPROVED";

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
}

export interface NowPlayingDTO {
  queueEntry: QueueEntryDTO;
  playbackState: PlaybackState;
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
}

export interface CreateRequestResponse {
  queueEntry: QueueEntryDTO;
  position: number;
  estimatedWaitSeconds: number;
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
}

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------

/** Average seconds a singer + song takes end-to-end (song + handoff buffer). */
export const DEFAULT_SLOT_SECONDS = 240;

export function estimateWaitSeconds(positionAheadCount: number): number {
  return positionAheadCount * DEFAULT_SLOT_SECONDS;
}
