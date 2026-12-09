-- GOMOK Karaoke - Request Station venue-level settings.
--
-- REQUEST_STATION spec ("VERSION CHOICE"): "Venue/admin can decide whether
-- customers are allowed to choose versions or whether operator selection
-- remains mandatory." request_acceptance_rules (2A.12) is already the one
-- venue-configurable settings row for request-time behavior, so this adds
-- one column there rather than a new table. Defaults true (customer choice
-- allowed) to match the feature's primary described behavior - a venue that
-- never visits the new admin toggle keeps the Station's version picker on.

alter table request_acceptance_rules add column if not exists customer_version_choice_enabled boolean not null default true;
