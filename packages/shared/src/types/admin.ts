// Shared DTOs for the admin/back-office feature area (routes/admin.routes.ts
// and the services behind it: AI vocal separation, YouTube discovery, fleet
// check-in). See ../index.ts for the core domain shapes these build on.

import type { AiJobStatus, SongDTO, UserRole } from "../index";

// ---------------------------------------------------------------------------
// Song library (admin view)
// ---------------------------------------------------------------------------

/** GET /api/admin/songs - the library listing also shows archived songs. */
export interface AdminSongDTO extends SongDTO {
  isArchived: boolean;
}

export interface SongImportSkippedRow {
  /** 1-based row number in the uploaded CSV (the header is row 1). */
  row: number;
  reason: string;
}

/** POST /api/admin/songs/import */
export interface SongImportResultDTO {
  imported: number;
  skippedCount: number;
  /** At most the first 50 skipped rows. */
  skipped: SongImportSkippedRow[];
}

// ---------------------------------------------------------------------------
// AI vocal separation (Phase 2B)
// ---------------------------------------------------------------------------

export interface AiJobDTO {
  id: string;
  songId: string | null;
  status: AiJobStatus;
  progressPercent: number;
  errorMessage: string | null;
  /** The song_versions row the generated stems landed on (instrumental + guide vocal). */
  resultVersionId: string | null;
  /** True when produced by the test-only stub pipeline - never a real separation. */
  isStub: boolean;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

// ---------------------------------------------------------------------------
// YouTube online discovery (Phase 4.5)
// ---------------------------------------------------------------------------

export interface YouTubeVideoResultDTO {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnailUrl: string;
  durationSeconds: number | null;
}

// ---------------------------------------------------------------------------
// Fleet check-in (Phase 4) - surfaced read-only on the diagnostics page
// ---------------------------------------------------------------------------

export interface FleetCheckinStatusDTO {
  enabled: boolean;
  fleetApiUrl: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  subscriptionTier: string | null;
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
}

// ---------------------------------------------------------------------------
// Singer rotation, play history
// ---------------------------------------------------------------------------

export interface RotationSingerDTO {
  singerName: string;
  lastPlayedAt: string | null;
  isFirstTime: boolean;
  updatedAt: string;
}

export interface PlayHistoryItemDTO {
  id: string;
  songTitle: string;
  artist: string;
  singerName: string;
  tableLabel: string | null;
  status: string;
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  durationPlayedSeconds: number | null;
  // Phase 1.3 item 8 - what actually happened, not just what was requested.
  versionLabel: string | null;
  keyShiftSemitones: number | null;
  tempoPercent: number | null;
  operatorDisplayName: string | null;
  venueNameSnapshot: string | null;
  interruptionCount: number | null;
}

/** GET /api/admin/history - `nextCursor` is passed back as `?before=`. */
export interface PlayHistoryPageDTO {
  items: PlayHistoryItemDTO[];
  nextCursor: string | null;
}

// ---------------------------------------------------------------------------
// Paired TV displays
// ---------------------------------------------------------------------------

export interface AdminDisplayDTO {
  id: string;
  name: string;
  pairingToken: string;
  lastSeenAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Staff users
// ---------------------------------------------------------------------------

export interface AdminUserDTO {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

export interface DiagnosticsCheckDTO {
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface DiagnosticsDTO {
  time: string;
  uptimeSeconds: number;
  nodeVersion: string;
  memory: { rssBytes: number };
  checks: { database: DiagnosticsCheckDTO; mediaRoot: DiagnosticsCheckDTO };
  pairedDisplays: number | null;
  mediaRoot: string;
  logsRoot: string;
  fleet: FleetCheckinStatusDTO;
}

export interface DiagnosticsLogsDTO {
  file: string | null;
  lines: string[];
}
