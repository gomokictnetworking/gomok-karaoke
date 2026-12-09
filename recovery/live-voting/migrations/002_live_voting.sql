-- Live judge + crowd voting (built for Battle of Eras, December 2026).
create type competition_status as enum ('DRAFT','ACTIVE','CLOSED');

create table competitions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  judge_weight numeric not null default 0.7,
  crowd_weight numeric not null default 0.3,
  status competition_status not null default 'DRAFT',
  created_at timestamptz not null default now()
);

create table contestants (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  name text not null,
  era text,
  display_order int not null default 0,
  is_eliminated boolean not null default false
);

create table judges (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  name text not null,
  access_code text not null unique
);

create type round_status as enum ('PENDING','OPEN','CLOSED','REVEALED');

create table voting_rounds (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references competitions(id) on delete cascade,
  label text not null,
  status round_status not null default 'PENDING',
  opened_at timestamptz,
  closed_at timestamptz,
  revealed_at timestamptz,
  created_at timestamptz not null default now()
);

create table round_entries (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references voting_rounds(id) on delete cascade,
  contestant_id uuid not null references contestants(id),
  unique (round_id, contestant_id)
);

create type voter_type as enum ('JUDGE','CROWD');

-- One row per (round, contestant, voter). voter_key is the judge's
-- access_code for a JUDGE vote, or an anonymous per-device id (cookie) for
-- a CROWD vote. A judge scores every contestant once each per round (one
-- row per contestant); a crowd voter picks exactly one contestant per round
-- - that "only one pick" rule is enforced in votingService, not by this
-- constraint alone, since the constraint's job is just to stop the exact
-- same (round, contestant, voter) vote being cast twice.
create table votes (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references voting_rounds(id) on delete cascade,
  contestant_id uuid not null references contestants(id),
  voter_type voter_type not null,
  voter_key text not null,
  score numeric not null default 1,
  created_at timestamptz not null default now(),
  unique (round_id, contestant_id, voter_type, voter_key)
);
create index votes_round_idx on votes (round_id, contestant_id);
