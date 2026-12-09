-- GOMOK Karaoke - Phase 1 Final Gap Closure.
--
-- Closes several MASTER_PRODUCT_MATRIX.md rows classified "must fix before
-- commercial venue use": fuzzy/typo-tolerant search + search indexing
-- (trigram extension/indexes), licensing metadata on songs, and a venue-wide
-- emergency-stop flag for the new one-button operator panic control.

-- Fuzzy search / search indexing (Category 1 "Fuzzy search / typo
-- tolerance", Category 6 "Search indexing"). pg_trgm gives us both a real
-- similarity() function for typo-tolerant ranking and a GIN index that
-- actually helps a leading-wildcard ILIKE, which a plain btree index
-- (idx_songs_title/idx_songs_artist, from 001_init.sql) cannot. Both indexes
-- are additive - the existing btree indexes are untouched and still used by
-- exact-prefix lookups elsewhere.
create extension if not exists pg_trgm;
create index if not exists idx_songs_title_trgm on songs using gin (lower(title) gin_trgm_ops);
create index if not exists idx_songs_artist_trgm on songs using gin (lower(artist) gin_trgm_ops);

-- Licensing / source field (Category 6). The existing `source` enum tracks
-- provenance category (local/AI/online) but nothing captured actual
-- licensing detail - a real operational/legal-risk gap for a commercial
-- venue playing licensed content. Deliberately free-text/nullable: this is
-- a record-keeping aid for the venue, not a licensing-enforcement engine.
alter table songs add column if not exists license_type text;
alter table songs add column if not exists licensed_from text;
alter table songs add column if not exists license_expires_at date;

-- Emergency stop / global panic control (Category 2). A venue-wide flag,
-- not a queue-entry field, because an emergency stop is a venue-operations
-- event ("something is wrong, silence everything"), not a property of any
-- one performance. Cleared automatically the next time playback starts
-- normally, or explicitly via "Resume Normal Operation".
alter table venues add column if not exists emergency_stop_active boolean not null default false;
