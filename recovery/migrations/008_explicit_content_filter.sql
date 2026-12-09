-- GOMOK Karaoke - Explicit content / parental controls.
--
-- Closes MASTER_PRODUCT_MATRIX.md Category 11c "Explicit-song controls /
-- content filtering" - flagged MUST MATCH in the expanded competitor
-- benchmark audit (docs/EXPANDED_COMPETITOR_BENCHMARK.md, item A2). Family
-- venues and daytime/private-event bookings need a way to keep flagged
-- songs out of customer search and the Request Station "Discover" panel
-- without deleting or archiving them from the catalog.
--
-- Two additive, independently-defaulted columns:
--   songs.is_explicit          - per-song flag, admin-set, defaults to false
--                                 (never retroactively flags existing songs).
--   venues.hide_explicit_content - per-venue toggle, defaults to false so a
--                                 venue that never opts in sees no behavior
--                                 change at all.
alter table songs add column if not exists is_explicit boolean not null default false;
alter table venues add column if not exists hide_explicit_content boolean not null default false;
