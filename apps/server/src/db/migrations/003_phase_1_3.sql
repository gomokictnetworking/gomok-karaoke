-- GOMOK Karaoke - Phase 1.3: Premium Performance Experience
--
-- Adds everything the "complete professional karaoke performance flow"
-- needs on top of Phase 1.2's benchmarked core: song versions (so one song
-- can have multiple playable performance versions without duplicating the
-- song record), lyrics (LRC/plain, attached to a version, edited in place -
-- not just an uploaded file), key/tempo performance state on the live queue
-- row, singer rotation bookkeeping, and richer performance history.
--
-- Design notes (kept here rather than only in docs/PHASE_1_3_PREMIUM_PERFORMANCE.md
-- so the "why" travels with the schema):
--
-- * song_versions is a new table, not a new column on songs - a song stays
--   one row no matter how many playable versions it has (official karaoke
--   video, instrumental + LRC, male/female key, later an AI-generated
--   instrumental). media_files gains an optional version_id; every existing
--   song's existing media is backfilled into one auto-created default
--   version below, so nothing already in a venue's library breaks or needs
--   admin action after this migration runs.
-- * lyrics is its own table keyed to a *version* (not the bare song), storing
--   raw text content (not just a file path) so an admin can type/edit/preview
--   lyrics in place. Keying to the version - not the song - is what lets a
--   karaoke-video version that already has lyrics burned in and a separate
--   instrumental version that needs rendered lyrics coexist without either
--   fighting over one lyrics row.
-- * queue/play_history gain the operator-chosen version and the key/tempo
--   the performance actually used, so history captures what really happened,
--   not just what was requested.
-- * singer_rotation_state is intentionally separate from queue - it's
--   per-*singer* fairness bookkeeping (last played, first-time flag) that
--   outlives any single queue entry, not per-request state.
-- * playback_interruptions is a small append-only log so
--   "playback interruption/recovery events" (Phase 1.3 item 8) has
--   somewhere real to land instead of being a claim with no evidence.

-- New media kinds (AUDIO_GUIDE_VOCAL, AUDIO_LEAD_VOCAL) were added in
-- 002_phase_1_3_media_kinds.sql, applied and committed just before this file
-- - see that file's header for why it had to be split out.

create type version_kind as enum ('VIDEO_KARAOKE', 'AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL');
create type lyrics_format as enum ('LRC', 'PLAIN');
create type rotation_mode as enum ('MANUAL', 'FAIR_ROTATION');
create type lyrics_position as enum ('BOTTOM', 'CENTER', 'TOP');

-- ---------------------------------------------------------------------------
-- Song versions
-- ---------------------------------------------------------------------------
create table song_versions (
  id uuid primary key default gen_random_uuid(),
  song_id uuid not null references songs(id) on delete cascade,
  label text not null,
  kind version_kind not null,
  is_default boolean not null default false,
  -- Only an AUDIO_* version can offer real independent pitch/key shifting
  -- (see docs/PHASE_1_3_PREMIUM_PERFORMANCE.md for why VIDEO_KARAOKE can't
  -- safely offer the same control) - stored per-version, not inferred at
  -- read time, so an admin can also explicitly disable it for a specific
  -- low-quality source file if needed.
  key_shift_capable boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_song_versions_song on song_versions(song_id);
-- At most one default version per song - "default" is what a request/manual-add
-- resolves to when the operator hasn't picked a specific version yet.
create unique index uniq_one_default_version_per_song on song_versions(song_id) where is_default;

alter table media_files add column version_id uuid references song_versions(id) on delete cascade;
create index idx_media_files_version on media_files(version_id);

-- Backfill: every song that already has media gets exactly one auto-created
-- default version, named/typed from what it already has, and every one of
-- its existing media_files rows is attached to that version. A song with
-- both a VIDEO and separate AUDIO_INSTRUMENTAL today becomes two versions
-- (one karaoke-video, one instrumental) rather than one version with mixed
-- media, since a version is meant to be one coherent, independently
-- selectable way to perform the song.
insert into song_versions (song_id, label, kind, is_default, key_shift_capable, sort_order)
select song_id, label, kind, is_default, key_shift_capable, sort_order
from (
  select
    s.id as song_id,
    'Karaoke Video' as label,
    'VIDEO_KARAOKE'::version_kind as kind,
    true as is_default,
    false as key_shift_capable,
    0 as sort_order
  from songs s
  where exists (select 1 from media_files mf where mf.song_id = s.id and mf.kind = 'VIDEO')
  union all
  select
    s.id as song_id,
    'Instrumental' as label,
    'AUDIO_INSTRUMENTAL'::version_kind as kind,
    not exists (select 1 from media_files mf2 where mf2.song_id = s.id and mf2.kind = 'VIDEO') as is_default,
    true as key_shift_capable,
    1 as sort_order
  from songs s
  where exists (select 1 from media_files mf where mf.song_id = s.id and mf.kind = 'AUDIO_INSTRUMENTAL')
) backfill;

update media_files mf
set version_id = sv.id
from song_versions sv
where sv.song_id = mf.song_id
  and mf.version_id is null
  and (
    (mf.kind = 'VIDEO' and sv.kind = 'VIDEO_KARAOKE')
    or (mf.kind in ('AUDIO_INSTRUMENTAL', 'AUDIO_ORIGINAL', 'AUDIO_GUIDE_VOCAL', 'AUDIO_LEAD_VOCAL') and sv.kind = 'AUDIO_INSTRUMENTAL')
  );

-- Lyrics/plain-text media rows attach to whichever version exists for the
-- song (preferring the default) - they're song-wide metadata today (no
-- per-version lyrics existed before this migration), so this just carries
-- them forward without losing them; new lyrics going forward are written to
-- the `lyrics` table below, attached to a specific version at save time.
update media_files mf
set version_id = sv.id
from (
  select distinct on (song_id) song_id, id
  from song_versions
  order by song_id, is_default desc, sort_order asc
) sv
where sv.song_id = mf.song_id
  and mf.version_id is null
  and mf.kind in ('LYRICS_LRC', 'LYRICS_TXT');

-- ---------------------------------------------------------------------------
-- Lyrics (LRC or plain text), attached to a version, editable in place
-- ---------------------------------------------------------------------------
create table lyrics (
  id uuid primary key default gen_random_uuid(),
  song_version_id uuid not null references song_versions(id) on delete cascade,
  format lyrics_format not null,
  content text not null,
  source_filename text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (song_version_id)
);

-- ---------------------------------------------------------------------------
-- Queue: operator-selected version, live key/tempo, call/rotation state
-- ---------------------------------------------------------------------------
alter table queue add column song_version_id uuid references song_versions(id) on delete set null;
alter table queue add column key_shift_semitones integer not null default 0;
alter table queue add column tempo_percent integer not null default 100;
alter table queue add column rotation_hold boolean not null default false;
alter table queue add column called_at timestamptz;
alter table queue add column guide_vocal_enabled boolean not null default false;

-- Backfill every existing pending/playing/history-adjacent queue row to its
-- song's default version, so nothing already queued becomes "versionless".
update queue q
set song_version_id = sv.id
from song_versions sv
where sv.song_id = q.song_id and sv.is_default = true and q.song_version_id is null;

-- ---------------------------------------------------------------------------
-- Performance history: what actually happened, not just what was requested
-- ---------------------------------------------------------------------------
alter table play_history add column song_version_id uuid references song_versions(id) on delete set null;
alter table play_history add column key_shift_semitones integer not null default 0;
alter table play_history add column tempo_percent integer not null default 100;
alter table play_history add column operator_user_id uuid references users(id) on delete set null;
alter table play_history add column venue_name_snapshot text;
alter table play_history add column interruption_count integer not null default 0;

-- ---------------------------------------------------------------------------
-- Singer rotation
-- ---------------------------------------------------------------------------
alter table venues add column rotation_mode rotation_mode not null default 'MANUAL';
alter table venues add column privacy_mode boolean not null default false;
alter table venues add column announcement_countdown_seconds integer not null default 8;
alter table venues add column lyrics_position lyrics_position not null default 'BOTTOM';

-- Per-singer fairness bookkeeping, independent of any single queue entry -
-- a singer's rotation history persists across the whole night (and beyond),
-- not just for as long as their current request sits in the queue.
create table singer_rotation_state (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  singer_name text not null,
  last_played_at timestamptz,
  is_first_time boolean not null default true,
  updated_at timestamptz not null default now(),
  -- Matched case-insensitively at the application layer (lower(singer_name))
  -- so "Mercy" and "mercy" are treated as the same rotation identity; stored
  -- as-typed here for a readable admin view.
  unique (venue_id, singer_name)
);
create index idx_singer_rotation_venue on singer_rotation_state(venue_id);

-- ---------------------------------------------------------------------------
-- Playback interruption/recovery log (Phase 1.3 item 8)
-- ---------------------------------------------------------------------------
create table playback_interruptions (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid not null references queue(id) on delete cascade,
  kind text not null, -- DISPLAY_DISCONNECTED | DISPLAY_RECONNECTED
  occurred_at timestamptz not null default now()
);
create index idx_playback_interruptions_queue on playback_interruptions(queue_id);
