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
}

export type MediaKindValue = "VIDEO" | "AUDIO_INSTRUMENTAL" | "AUDIO_ORIGINAL" | "LYRICS_LRC" | "LYRICS_TXT";

export interface MediaFileRow {
  id: string;
  song_id: string;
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
}

/** A queue row joined with the song + table info the DTO needs, aliased with a `song_` / `table_` prefix. */
export interface QueueRowJoined extends QueueRow {
  song_title: string;
  song_artist: string;
  song_genre: string | null;
  song_language: string | null;
  song_duration_seconds: number | null;
  song_source: SongSourceValue;
  song_request_count: number;
  song_created_at: Date;
  song_has_video: boolean;
  song_has_instrumental: boolean;
  song_has_lyrics: boolean;
  table_label: string | null;
  table_code: string | null;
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
