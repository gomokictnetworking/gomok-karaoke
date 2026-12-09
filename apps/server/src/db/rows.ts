/**
 * Raw row shapes as they come back from `pg` (snake_case columns, Date
 * objects for timestamptz). Services map these into the camelCase DTOs
 * defined in @gomok/shared before they ever reach an HTTP response.
 */

export interface TenantRow {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  created_at: Date;
}

export interface VenueRow {
  id: string;
  tenant_id: string;
  name: string;
  slug: string;
  timezone: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  tagline: string | null;
  is_active: boolean;
  created_at: Date;
  // Phase 1.3
  rotation_mode: "MANUAL" | "FAIR_ROTATION";
  privacy_mode: boolean;
  announcement_countdown_seconds: number;
  lyrics_position: "BOTTOM" | "CENTER" | "TOP";
  // Final closure
  emergency_stop_active: boolean;
  // Phase 2A
  contact_phone: string | null;
  contact_email: string | null;
  address: string | null;
  seo_description: string | null;
  seo_keywords: string | null;
  hide_explicit_content: boolean;
}

export interface RoleRow {
  id: string;
  key: string;
  name: string;
  permissions: Record<string, unknown>;
}

export interface UserRow {
  id: string;
  tenant_id: string | null;
  venue_id: string | null;
  role_id: string;
  email: string;
  password_hash: string;
  display_name: string;
  is_active: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

export interface TableRow {
  id: string;
  venue_id: string;
  label: string;
  code: string;
  qr_token: string;
  is_active: boolean;
  created_at: Date;
}

export type SongSourceValue = "LOCAL_LIBRARY" | "AI_GENERATED" | "ONLINE_APPROVED";

export interface SongRow {
  id: string;
  tenant_id: string | null;
  title: string;
  artist: string;
  genre: string | null;
  language: string | null;
  duration_seconds: number | null;
  source: SongSourceValue;
  is_archived: boolean;
  request_count: number;
  created_at: Date;
  license_type: string | null;
  licensed_from: string | null;
  license_expires_at: Date | null;
  is_featured: boolean;
  is_explicit: boolean;
  thumbnail_url: string | null;
}

export type MediaKindValue =
  | "VIDEO"
  | "AUDIO_INSTRUMENTAL"
  | "AUDIO_ORIGINAL"
  | "AUDIO_GUIDE_VOCAL"
  | "AUDIO_LEAD_VOCAL"
  | "LYRICS_LRC"
  | "LYRICS_TXT"
  | "YOUTUBE_STREAM";

export interface MediaFileRow {
  id: string;
  song_id: string;
  version_id: string | null;
  kind: MediaKindValue;
  file_path: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  created_at: Date;
}

export type QueueStatusValue = "PENDING" | "PLAYING" | "COMPLETED" | "SKIPPED" | "NO_SHOW" | "REMOVED";

export interface QueueRow {
  id: string;
  venue_id: string;
  song_request_id: string | null;
  song_id: string;
  singer_name: string;
  table_id: string | null;
  status: QueueStatusValue;
  sort_order: number;
  added_manually: boolean;
  replay_of_id: string | null;
  requested_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
  last_position_seconds: number;
  updated_at: Date;
  // Phase 1.3
  song_version_id: string | null;
  key_shift_semitones: number;
  tempo_percent: number;
  rotation_hold: boolean;
  called_at: Date | null;
  guide_vocal_enabled: boolean;
}

/**
 * A queue row joined with the song, table, resolved version (+ its lyrics),
 * singer rotation state and originating song request - everything
 * QueueEntryDTO needs. Aliased with `song_` / `table_` / `version_` / etc.
 * prefixes; see QUEUE_JOIN_SELECT in services/queueService.ts.
 */
export interface QueueRowJoined extends QueueRow {
  song_title: string;
  song_artist: string;
  song_genre: string | null;
  song_language: string | null;
  song_duration_seconds: number | null;
  song_source: SongSourceValue;
  song_request_count: number;
  song_created_at: Date;
  song_is_featured: boolean;
  song_is_explicit: boolean;
  song_license_type: string | null;
  song_licensed_from: string | null;
  song_license_expires_at: Date | null;
  song_thumbnail_url: string | null;
  song_has_video: boolean;
  song_has_instrumental: boolean;
  song_has_lyrics: boolean;
  table_label: string | null;
  table_code: string | null;
  resolved_version_id: string | null;
  version_label: string | null;
  version_kind: SongVersionKindValue | null;
  version_is_default: boolean | null;
  version_key_shift_capable: boolean | null;
  version_has_video: boolean;
  version_has_instrumental: boolean;
  version_has_guide_vocal: boolean;
  version_has_lead_vocal: boolean;
  version_youtube_video_id: string | null;
  lyrics_format: LyricsFormatValue | null;
  lyrics_content: string | null;
  is_first_time_singer: boolean;
  singer_last_played_at: Date | null;
  request_type: RequestTypeValue | null;
  participant_names: string[] | null;
  private_note: string | null;
  station_name: string | null;
  requested_key_offset_semitones: number | null;
  requested_tempo_percent: number | null;
}

export type SongVersionKindValue = "VIDEO_KARAOKE" | "AUDIO_INSTRUMENTAL" | "AUDIO_ORIGINAL" | "YOUTUBE_STREAM";
export type LyricsFormatValue = "LRC" | "PLAIN";
export type RequestTypeValue = "SOLO" | "DUET" | "GROUP";

export interface SongVersionRow {
  id: string;
  song_id: string;
  label: string;
  kind: SongVersionKindValue;
  is_default: boolean;
  key_shift_capable: boolean;
  sort_order: number;
  created_at: Date;
}

export interface LyricsRow {
  id: string;
  song_version_id: string;
  format: LyricsFormatValue;
  content: string;
  source_filename: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface PromotionRow {
  id: string;
  venue_id: string;
  title: string;
  media_path: string;
  media_type: "IMAGE" | "VIDEO";
  display_seconds: number;
  sort_order: number;
  is_active: boolean;
  start_at: Date | null;
  end_at: Date | null;
  created_at: Date;
}

export interface PlayHistoryRow {
  id: string;
  venue_id: string;
  song_id: string;
  table_id: string | null;
  singer_name: string;
  status: QueueStatusValue;
  requested_at: Date;
  started_at: Date | null;
  completed_at: Date | null;
  duration_played_seconds: number | null;
}
