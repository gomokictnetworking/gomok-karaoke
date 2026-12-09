// Shared DTOs for this feature area. See ../index.ts.
//
// Core karaoke flow: song versions, lyrics, the display's singer
// announcement, customer request status, song discovery, and staff auth.
import type { SongDTO, QueueStatus, UserRole } from "../index";

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export type SongVersionKind = "VIDEO_KARAOKE" | "AUDIO_INSTRUMENTAL" | "AUDIO_ORIGINAL" | "YOUTUBE_STREAM";

export type LyricsFormat = "LRC" | "PLAIN";

export type LyricsPosition = "BOTTOM" | "CENTER" | "TOP";

export type RotationMode = "MANUAL" | "FAIR_ROTATION";

export type RequestType = "SOLO" | "DUET" | "GROUP";

/** Key-shift / tempo controls are +/-/reset, like the buttons on real karaoke hardware. */
export type AdjustDirection = "UP" | "DOWN" | "RESET";

export type PlaybackInterruptionKind = "DISPLAY_DISCONNECTED" | "DISPLAY_RECONNECTED";

// ---------------------------------------------------------------------------
// Song versions + lyrics
// ---------------------------------------------------------------------------

export interface SongVersionDTO {
  id: string;
  songId: string;
  label: string;
  kind: SongVersionKind;
  isDefault: boolean;
  keyShiftCapable: boolean;
  sortOrder: number;
  hasVideo: boolean;
  hasInstrumental: boolean;
  hasGuideVocal: boolean;
  hasLeadVocal: boolean;
  hasLyrics: boolean;
  lyricsFormat: LyricsFormat | null;
  cueCount: number;
  youtubeVideoId: string | null;
}

export interface CreateSongVersionInput {
  label: string;
  kind: SongVersionKind;
  isDefault?: boolean;
  keyShiftCapable?: boolean;
}

export interface UpdateSongVersionInput {
  label?: string;
  isDefault?: boolean;
  keyShiftCapable?: boolean;
  sortOrder?: number;
}

export interface LyricsDTO {
  id: string;
  songVersionId: string;
  format: LyricsFormat;
  content: string;
  sourceFilename: string | null;
  updatedAt: string;
  cueCount: number;
}

export interface LyricsUpsertInput {
  format: LyricsFormat;
  content: string;
  sourceFilename?: string | null;
}

export interface LyricsPreviewDTO {
  cueCount: number;
  sampleLines: string[];
  warning: string | null;
}

// ---------------------------------------------------------------------------
// Display: up-next teaser + singer announcement
// ---------------------------------------------------------------------------

export interface UpcomingSingerDTO {
  queueEntryId: string;
  singerName: string; // "" when the venue has privacy mode on
  tableLabel: string | null;
  songTitle: string;
  artist: string;
  isFirstTimeSinger: boolean;
}

export type AnnouncementCallState = "IDLE" | "CALLING";

export interface SingerAnnouncementDTO {
  callState: AnnouncementCallState;
  calling: UpcomingSingerDTO | null;
  calledAt: string | null;
  countdownSeconds: number;
}

// ---------------------------------------------------------------------------
// Realtime payloads
// ---------------------------------------------------------------------------

export interface PlaybackProgressPayload {
  queueEntryId: string;
  positionSeconds: number;
  durationSeconds: number | null;
}

// ---------------------------------------------------------------------------
// Customer request status (their own request only)
// ---------------------------------------------------------------------------

export interface PublicRequestStatusDTO {
  id: string;
  songTitle: string;
  artist: string;
  singerName: string;
  status: QueueStatus;
  position: number | null;
  estimatedWaitSeconds: number | null;
  canCancel: boolean;
}

// ---------------------------------------------------------------------------
// Song discovery
// ---------------------------------------------------------------------------

export interface SongSearchResponse {
  songs: SongDTO[];
}

export interface SongFilterOptionsDTO {
  genres: string[];
  languages: string[];
}

export interface DiscoverySectionsDTO {
  recentlyAdded: SongDTO[];
  popularTonight: SongDTO[];
  mostRequested: SongDTO[];
  venuePicks: SongDTO[];
}

export interface NewSongDTO extends SongDTO {
  isNew: true;
}

export interface PublicTableDTO {
  label: string;
  code: string;
}

export interface PublicVenueInfoDTO {
  id: string;
  slug: string;
  name: string;
}

// ---------------------------------------------------------------------------
// Staff auth
// ---------------------------------------------------------------------------

export interface AuthUserDTO {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  venueId: string | null;
  venueName: string | null;
}

export interface LoginResponseDTO {
  token: string;
  user: AuthUserDTO;
}
