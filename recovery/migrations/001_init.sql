-- GOMOK Karaoke - initial schema
--
-- Design notes (full write-up in /docs/DATABASE.md):
-- * Multi-tenant from day one: every operational row hangs off a venue,
--   every venue hangs off a tenant. Phase 1 seeds exactly one tenant
--   ("Shaunz Karaoke Bar") but nothing here is hard-coded to it.
-- * song_requests is an immutable log of what a customer asked for.
--   queue is the mutable operational row an operator manipulates
--   (reorder/skip/replay). play_history is the permanent, append-only
--   record written once a queue row reaches a terminal state. Splitting
--   these keeps the live queue small and fast while giving analytics an
--   unpruned log to query.
-- * queue.sort_order is a float (fractional indexing) so moving an entry
--   up/down/anywhere is a single-row update, never a renumber of the
--   whole queue.

create extension if not exists pgcrypto; -- gives us gen_random_uuid()

create type song_source as enum ('LOCAL_LIBRARY', 'AI_GENERATED', 'ONLINE_APPROVED');
create type media_kind as enum ('VIDEO', 'AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL', 'LYRICS_LRC', 'LYRICS_TXT');
create type queue_status as enum ('PENDING', 'PLAYING', 'COMPLETED', 'SKIPPED', 'NO_SHOW', 'REMOVED');
create type ai_job_status as enum ('QUEUED', 'PROCESSING', 'READY', 'FAILED');
create type promotion_media_type as enum ('IMAGE', 'VIDEO');

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------

create table tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table venues (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  slug text not null unique,
  timezone text not null default 'Africa/Lagos',
  logo_url text,
  primary_color text not null default '#0B0B12',
  accent_color text not null default '#E6B800',
  tagline text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index idx_venues_tenant on venues(tenant_id);

-- ---------------------------------------------------------------------------
-- Users / roles
-- ---------------------------------------------------------------------------

create table roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique, -- SUPER_ADMIN | VENUE_ADMIN | OPERATOR | STAFF
  name text not null,
  permissions jsonb not null default '{}'::jsonb
);

create table users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade, -- null = platform-level super admin
  venue_id uuid references venues(id) on delete set null,
  role_id uuid not null references roles(id),
  email text not null unique,
  password_hash text not null,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);
create index idx_users_venue on users(venue_id);

-- ---------------------------------------------------------------------------
-- Tables / QR
-- ---------------------------------------------------------------------------

create table tables (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  label text not null,
  code text not null,
  qr_token uuid not null default gen_random_uuid() unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (venue_id, code)
);

-- ---------------------------------------------------------------------------
-- Song library
-- ---------------------------------------------------------------------------

create table songs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references tenants(id) on delete cascade, -- null = shared global catalog
  title text not null,
  artist text not null,
  genre text,
  language text,
  duration_seconds integer,
  source song_source not null default 'LOCAL_LIBRARY',
  is_archived boolean not null default false,
  request_count integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_songs_title on songs(lower(title));
create index idx_songs_artist on songs(lower(artist));
create index idx_songs_tenant on songs(tenant_id);

create table media_files (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references songs(id) on delete cascade,
  kind media_kind not null,
  file_path text not null,
  file_size_bytes bigint,
  mime_type text,
  created_at timestamptz not null default now()
);
create index idx_media_files_song on media_files(song_id);

-- ---------------------------------------------------------------------------
-- Requests / queue / history
-- ---------------------------------------------------------------------------

create table song_requests (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  table_id uuid references tables(id) on delete set null,
  song_id uuid not null references songs(id),
  singer_name text not null,
  client_request_id text not null,
  requested_at timestamptz not null default now(),
  unique (venue_id, client_request_id)
);
create index idx_song_requests_venue_time on song_requests(venue_id, requested_at);

create table queue (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  song_request_id uuid unique references song_requests(id) on delete set null,
  song_id uuid not null references songs(id),
  singer_name text not null,
  table_id uuid references tables(id) on delete set null,
  status queue_status not null default 'PENDING',
  sort_order double precision not null,
  added_manually boolean not null default false,
  replay_of_id uuid references queue(id) on delete set null,
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  last_position_seconds integer not null default 0,
  updated_at timestamptz not null default now()
);
create index idx_queue_venue_status_order on queue(venue_id, status, sort_order);

-- Enforce "only one PLAYING entry per venue" at the database level, not just
-- in application code - a nightlife operator mashing buttons under pressure
-- should never be able to get two songs marked as playing at once.
create unique index uniq_one_playing_per_venue on queue(venue_id) where status = 'PLAYING';

create table play_history (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  song_id uuid not null references songs(id),
  table_id uuid references tables(id) on delete set null,
  singer_name text not null,
  status queue_status not null,
  requested_at timestamptz not null,
  started_at timestamptz,
  completed_at timestamptz,
  duration_played_seconds integer
);
create index idx_play_history_venue_completed on play_history(venue_id, completed_at);
create index idx_play_history_venue_song on play_history(venue_id, song_id);

-- ---------------------------------------------------------------------------
-- Promotions / displays
-- ---------------------------------------------------------------------------

create table promotions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  title text not null,
  media_path text not null,
  media_type promotion_media_type not null,
  display_seconds integer not null default 10,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  start_at timestamptz,
  end_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_promotions_venue_active on promotions(venue_id, is_active, sort_order);

create table displays (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null default 'Main TV',
  pairing_token uuid not null default gen_random_uuid() unique,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- AI generation jobs (Phase 3 - schema present now so nothing needs a
-- breaking migration later; the worker itself is not implemented yet)
-- ---------------------------------------------------------------------------

create table ai_jobs (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  song_id uuid references songs(id) on delete set null,
  requested_by_user_id uuid references users(id) on delete set null,
  source_file_path text not null,
  status ai_job_status not null default 'QUEUED',
  progress_percent integer not null default 0,
  error_message text,
  result_media_file_id uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create index idx_ai_jobs_venue_status on ai_jobs(venue_id, status);

-- ---------------------------------------------------------------------------
-- Analytics / settings
-- ---------------------------------------------------------------------------

create table analytics_events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  type text not null, -- e.g. SEARCH_PERFORMED, SEARCH_NO_RESULTS, QR_SCANNED
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_analytics_events_venue_type_time on analytics_events(venue_id, type, created_at);

create table settings (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  unique (venue_id, key)
);
