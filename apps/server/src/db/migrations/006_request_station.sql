-- GOMOK Karaoke - Request Station (premium venue kiosk experience).
--
-- Adds what a dedicated, shared, walk-up "Request Station" needs on top of
-- the mobile/web customer request flow: a customer-chosen performance
-- version + key/tempo *preference* captured at request time (distinct from
-- the operator's own live key_shift_semitones/tempo_percent on `queue`,
-- which remains the operator's final override - see queueService.createRequest),
-- solo/duet/group with optional participant names, a short private note to
-- the operator, and which physical station (if any) a request came from.
--
-- Design notes:
-- * These columns live on song_requests, not queue - song_requests is the
--   immutable request log written unconditionally (even for a request that
--   ends up in pending_approvals, never a queue row), so a customer's
--   stated preferences are never lost regardless of the venue's acceptance
--   mode. `queue`/`pending_approvals` rows are joined back to
--   song_requests for display (see queueService's QUEUE_JOIN_SELECT and
--   acceptanceService) rather than duplicating these columns onto them.
-- * key_offset_semitones/tempo_percent here are what the CUSTOMER asked
--   for, not what will actually play - queueService seeds queue's own
--   key_shift_semitones/tempo_percent from these as a convenience default
--   only when the resolved version is key_shift_capable, and the operator
--   can always change them afterwards ("operator must retain final
--   override" - see REQUEST_STATION requirements).
-- * request_type/participant_names/private_note are populated by the
--   Request Station (and, harmlessly, usable by the mobile flow too) - a
--   guest who never sets them keeps today's exact behavior (SOLO, empty
--   participants, no note).

create type request_type as enum ('SOLO', 'DUET', 'GROUP');

alter table song_requests add column if not exists version_id uuid references song_versions(id) on delete set null;
alter table song_requests add column if not exists request_type request_type not null default 'SOLO';
alter table song_requests add column if not exists participant_names text[] not null default '{}';
-- Private operational note to the operator (e.g. "Duet with Mercy", "Lower
-- key if possible") - never shown on the public TV/display unless an
-- operator explicitly copies part of it into a dedication message. Length
-- capped at the database level too, not just in the API validator.
alter table song_requests add column if not exists private_note text check (private_note is null or char_length(private_note) <= 300);
alter table song_requests add column if not exists key_offset_semitones integer not null default 0;
alter table song_requests add column if not exists tempo_percent integer not null default 100;
-- Which Request Station this came from, if any (free text, not a foreign
-- key to request_stations below - a station can be renamed/removed later
-- without rewriting historical requests, same rationale as
-- play_history.venue_name_snapshot in 003_phase_1_3.sql).
alter table song_requests add column if not exists station_name text;

-- ---------------------------------------------------------------------------
-- Station identity (general venue / table-bound / zone-bound, optionally named)
-- ---------------------------------------------------------------------------
create table if not exists request_stations (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  -- Optional: this station always represents one physical table/zone
  -- (e.g. "Table 7"'s own tablet) rather than the general walk-up bar
  -- station - purely descriptive, never required for a request to submit.
  table_id uuid references tables(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (venue_id, name)
);
create index if not exists idx_request_stations_venue on request_stations(venue_id);

-- ---------------------------------------------------------------------------
-- Discovery: "Venue Picks" curation (Recently Added/Popular Tonight/Most
-- Requested are all derivable from existing columns - only "Venue Picks"
-- needed a new one, since it's admin-curated rather than computed).
-- ---------------------------------------------------------------------------
alter table songs add column if not exists is_featured boolean not null default false;
