-- GOMOK Karaoke - Phase 2A: Customer Ecosystem
--
-- Design notes (full write-up in docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md):
-- * Every new behavior defaults to byte-for-byte Phase 1 behavior when
--   unconfigured: request_acceptance_rules defaults to AUTOMATIC (today's
--   only behavior), member_queue_rules defaults to fully inert (no
--   membership exists until a venue creates a tier), and customer_id
--   columns are nullable everywhere - a guest who never creates an
--   account behaves exactly as every Phase 1 customer already does.
-- * Customers are scoped to a TENANT, not a single venue (preparing for
--   the multi-venue SaaS future named in the project brief), but every
--   CRM-facing read is scoped through customer_venue_stats, which only
--   has a row once a customer has actually interacted with that venue -
--   this is what keeps one venue from seeing another venue's private CRM
--   data even when they share a tenant.
-- * Loyalty balances are NEVER a stored, mutable column - they are always
--   SUM()'d from the append-only loyalty_transactions ledger at read
--   time, so there is no server-side "balance" value a bug (or a client)
--   could ever desync from the transaction history.
-- * pending_approvals is a NEW table rather than a new queue_status enum
--   value, specifically so the existing `queue` table and every piece of
--   code that reads it (realtime broadcasts, the operator dashboard, the
--   TV display, every Phase 1 test) is completely untouched when a venue
--   is in AUTOMATIC mode - a request only ever becomes a `queue` row the
--   same way it always has. MANUAL/HYBRID mode is what's new: some
--   requests wait in pending_approvals *before* a queue row is created.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type customer_status as enum ('ACTIVE', 'INACTIVE', 'BLOCKED');
create type verification_channel as enum ('PHONE', 'EMAIL');
create type notification_channel as enum ('IN_APP', 'EMAIL', 'WHATSAPP', 'PUSH');
create type notification_status as enum ('PENDING', 'SENT', 'FAILED', 'READ');
create type announcement_type as enum ('NEW_SONG', 'EVENT', 'PROMOTION', 'MEMBERSHIP', 'BIRTHDAY', 'GENERAL', 'SUGGESTION_AVAILABLE');
create type suggestion_status as enum ('SUGGESTED', 'UNDER_REVIEW', 'APPROVED', 'ADDED', 'UNAVAILABLE', 'REJECTED');
create type feedback_category as enum ('OVERALL', 'KARAOKE', 'SONG_QUALITY', 'OPERATOR_SERVICE', 'MENU');
create type feedback_status as enum ('NEW', 'REVIEWED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED');
create type billing_period as enum ('NONE', 'MONTHLY', 'YEARLY');
create type membership_status as enum ('ACTIVE', 'EXPIRED', 'CANCELED');
create type acceptance_mode as enum ('MANUAL', 'AUTOMATIC', 'HYBRID');
create type approval_status as enum ('AWAITING_APPROVAL', 'APPROVED', 'REJECTED', 'AUTO_APPROVED');
create type loyalty_txn_type as enum ('EARN', 'REDEEM', 'ADJUST');

-- ---------------------------------------------------------------------------
-- Public venue page + SEO fields (2A.16 / 2A.17)
-- ---------------------------------------------------------------------------

alter table venues
  add column contact_phone text,
  add column contact_email text,
  add column address text,
  add column seo_description text,
  add column seo_keywords text;

-- ---------------------------------------------------------------------------
-- Customer identity (2A.1)
-- ---------------------------------------------------------------------------

create table customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  preferred_venue_id uuid references venues(id) on delete set null,
  name text,
  phone text,
  email text,
  date_of_birth date,
  profile_photo_path text,
  marketing_consent boolean not null default false,
  notification_prefs jsonb not null default '{"inApp":true,"email":false,"whatsapp":false,"push":false}'::jsonb,
  status customer_status not null default 'ACTIVE',
  phone_verified_at timestamptz,
  email_verified_at timestamptz,
  password_hash text, -- reserved for future mobile-app password/passkey auth; unused by the progressive web onboarding flow
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);
create unique index uniq_customers_tenant_phone on customers(tenant_id, phone) where phone is not null;
create unique index uniq_customers_tenant_email on customers(tenant_id, lower(email)) where email is not null;
create index idx_customers_tenant on customers(tenant_id);

-- Phone/email verification codes (OTP-style). No SMS/email gateway is wired
-- up yet (see docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md "known limitations") - in
-- non-production environments the generated code is also returned directly
-- in the API response and logged, purely so this flow is end-to-end
-- testable without a real provider; production requires wiring a real
-- provider before this becomes usable for real customers.
create table customer_verifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  channel verification_channel not null,
  destination text not null,
  code_hash text not null,
  purpose text not null default 'SIGNUP',
  expires_at timestamptz not null,
  consumed_at timestamptz,
  attempts integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_customer_verifications_customer on customer_verifications(customer_id, created_at desc);

-- Per-venue relationship stats - the join that makes CRM venue isolation
-- real: a venue admin's CRM query is always scoped through this table, so a
-- customer with zero rows for venue B simply never appears in venue B's CRM,
-- even though the same customer row is shared (by tenant) with venue A.
create table customer_venue_stats (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  first_visit_at timestamptz not null default now(),
  last_visit_at timestamptz not null default now(),
  visit_count integer not null default 0,
  total_performances integer not null default 0,
  updated_at timestamptz not null default now(),
  unique (customer_id, venue_id)
);
create index idx_customer_venue_stats_venue on customer_venue_stats(venue_id);

create table customer_favorites (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  song_id uuid not null references songs(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (customer_id, song_id)
);

-- Link an (optionally still-anonymous) request back to a customer once one
-- exists - nullable, so a guest who never signs up is unaffected.
alter table song_requests add column customer_id uuid references customers(id) on delete set null;
create index idx_song_requests_customer on song_requests(customer_id);

-- ---------------------------------------------------------------------------
-- Request acceptance modes (2A.12)
-- ---------------------------------------------------------------------------

create table request_acceptance_rules (
  venue_id uuid primary key references venues(id) on delete cascade,
  mode acceptance_mode not null default 'AUTOMATIC',
  member_auto_approve boolean not null default true,
  guest_requires_approval boolean not null default false,
  restricted_song_ids uuid[] not null default '{}',
  tables_requiring_approval text[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- A request awaiting a human decision before it becomes a real `queue` row.
-- song_request_id is always created (the immutable request log is written
-- unconditionally, exactly as before); only whether a `queue` row follows
-- immediately depends on the venue's acceptance rules.
create table pending_approvals (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  song_request_id uuid not null unique references song_requests(id) on delete cascade,
  song_id uuid not null references songs(id),
  singer_name text not null,
  table_id uuid references tables(id) on delete set null,
  customer_id uuid references customers(id) on delete set null,
  status approval_status not null default 'AWAITING_APPROVAL',
  decided_by_user_id uuid references users(id) on delete set null,
  decided_at timestamptz,
  reason text,
  created_at timestamptz not null default now()
);
create index idx_pending_approvals_venue_status on pending_approvals(venue_id, status, created_at);

-- ---------------------------------------------------------------------------
-- Membership tiers + entitlements (2A.10)
-- ---------------------------------------------------------------------------

create table membership_tiers (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  key text not null,
  name text not null,
  price_amount numeric(10, 2) not null default 0,
  currency text not null default 'NGN',
  billing_period billing_period not null default 'MONTHLY',
  benefits jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (venue_id, key)
);

create table customer_memberships (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  tier_id uuid not null references membership_tiers(id),
  status membership_status not null default 'ACTIVE',
  started_at timestamptz not null default now(),
  current_period_end timestamptz,
  auto_renew boolean not null default true,
  -- Provider-independent payment abstraction: `payment_provider` is a free
  -- text field (not an enum) precisely so a real gateway can be wired in
  -- later without a schema migration; 'MANUAL' (an admin granting/comping a
  -- membership) is the only provider implemented today.
  payment_provider text not null default 'MANUAL',
  payment_reference text,
  created_at timestamptz not null default now()
);
create unique index uniq_customer_memberships_active on customer_memberships(customer_id, venue_id) where status = 'ACTIVE';
create index idx_customer_memberships_venue on customer_memberships(venue_id, status);

-- ---------------------------------------------------------------------------
-- Member queue privileges (2A.11)
-- ---------------------------------------------------------------------------

create table member_queue_rules (
  venue_id uuid primary key references venues(id) on delete cascade,
  preserve_rotation_position boolean not null default false,
  max_priority_uses_per_night integer,
  max_priority_uses_per_month integer,
  cooldown_minutes integer,
  disabled_during_peak boolean not null default false,
  peak_start_time time,
  peak_end_time time,
  tier_strength jsonb not null default '{}'::jsonb, -- { "<tierKey>": <integer strength> }
  one_priority_use_per_cycle boolean not null default true,
  no_back_to_back boolean not null default true,
  updated_at timestamptz not null default now()
);

create table priority_usage_log (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  queue_id uuid references queue(id) on delete set null,
  tier_key text not null,
  used_at timestamptz not null default now(),
  night_key date not null default current_date
);
create index idx_priority_usage_customer on priority_usage_log(venue_id, customer_id, used_at desc);

-- ---------------------------------------------------------------------------
-- Loyalty + rewards (2A.13)
-- ---------------------------------------------------------------------------

create table loyalty_rules (
  venue_id uuid primary key references venues(id) on delete cascade,
  earn_rules jsonb not null default '{"VISIT":5,"PERFORMANCE":10,"REFERRAL":50,"MEMBERSHIP":100}'::jsonb,
  redemption_catalog jsonb not null default '[]'::jsonb, -- [{ key, label, cost, description }]
  updated_at timestamptz not null default now()
);

-- Append-only ledger. A customer's balance is ALWAYS sum(amount) over this
-- table, computed at read time - there is deliberately no stored "balance"
-- column anywhere that a bug or a malicious client could desync.
create table loyalty_transactions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  type loyalty_txn_type not null,
  amount integer not null, -- positive for EARN, negative for REDEEM; ADJUST can be either
  reason text not null,
  related_type text,
  related_id uuid,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index idx_loyalty_transactions_customer on loyalty_transactions(customer_id, venue_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Friends / invites / referrals (2A.7)
-- ---------------------------------------------------------------------------

create table referral_links (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  code text not null unique,
  kind text not null default 'GENERAL', -- GENERAL | EVENT | SESSION ("I'm singing tonight")
  target_event_id uuid,
  max_uses integer,
  uses_count integer not null default 0,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index idx_referral_links_customer on referral_links(customer_id);

-- First-attribution-wins: a customer can be the *referred* party at most
-- once, enforced here rather than in application code alone.
create table referral_redemptions (
  id uuid primary key default gen_random_uuid(),
  referral_link_id uuid not null references referral_links(id) on delete cascade,
  referred_customer_id uuid not null unique references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  redeemed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Song suggestions (2A.6)
-- ---------------------------------------------------------------------------

create table song_suggestions (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  title text not null,
  artist text not null,
  normalized_key text not null generated always as (lower(trim(title)) || '|' || lower(trim(artist))) stored,
  status suggestion_status not null default 'SUGGESTED',
  total_suggestion_count integer not null default 1,
  unique_customer_count integer not null default 1,
  first_suggested_at timestamptz not null default now(),
  latest_suggestion_at timestamptz not null default now(),
  created_song_id uuid references songs(id) on delete set null,
  notes text,
  unique (venue_id, normalized_key)
);
create index idx_song_suggestions_venue_status on song_suggestions(venue_id, status, total_suggestion_count desc);

create table song_suggestion_requesters (
  id uuid primary key default gen_random_uuid(),
  suggestion_id uuid not null references song_suggestions(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  singer_name_fallback text,
  created_at timestamptz not null default now()
);
create unique index uniq_suggestion_requester_customer on song_suggestion_requesters(suggestion_id, customer_id) where customer_id is not null;

-- ---------------------------------------------------------------------------
-- Customer feedback (2A.14)
-- ---------------------------------------------------------------------------

create table customer_feedback (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  category feedback_category not null default 'OVERALL',
  rating smallint check (rating between 1 and 5),
  comment text,
  is_private_complaint boolean not null default false,
  wants_followup boolean not null default false,
  contact_phone text,
  contact_email text,
  status feedback_status not null default 'NEW',
  admin_notes text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by_user_id uuid references users(id) on delete set null
);
create index idx_customer_feedback_venue_status on customer_feedback(venue_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Venue menu (2A.9)
-- ---------------------------------------------------------------------------

create table menu_categories (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table menu_items (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  category_id uuid not null references menu_categories(id) on delete cascade,
  name text not null,
  description text,
  price_amount numeric(10, 2),
  currency text not null default 'NGN',
  image_path text,
  is_available boolean not null default true,
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index idx_menu_items_venue on menu_items(venue_id, category_id, sort_order);

-- ---------------------------------------------------------------------------
-- Venue events/activities (2A.5 / 2A.16)
-- ---------------------------------------------------------------------------

create table venue_events (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  title text not null,
  description text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  image_path text,
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);
create index idx_venue_events_venue_start on venue_events(venue_id, starts_at);

alter table referral_links
  add constraint fk_referral_links_event foreign key (target_event_id) references venue_events(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Notifications / updates (2A.4)
-- ---------------------------------------------------------------------------

create table venue_announcements (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references venues(id) on delete cascade,
  type announcement_type not null default 'GENERAL',
  title text not null,
  body text not null,
  segment jsonb, -- segment filter spec (see customerSegmentService) - null = every customer with a relationship to this venue
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  created_by_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Fan-out row per (customer, announcement) - this is the customer's actual
-- "Updates" inbox. Only IN_APP is ever actually delivered today; EMAIL /
-- WHATSAPP / PUSH rows can be created with status PENDING and are left
-- there undelivered until a real provider is wired in (see
-- docs/PHASE_2A_CUSTOMER_ECOSYSTEM.md).
create table customer_notifications (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references customers(id) on delete cascade,
  venue_id uuid not null references venues(id) on delete cascade,
  announcement_id uuid references venue_announcements(id) on delete set null,
  type announcement_type not null default 'GENERAL',
  title text not null,
  body text not null,
  channel notification_channel not null default 'IN_APP',
  status notification_status not null default 'SENT',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index idx_customer_notifications_customer on customer_notifications(customer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Audit log (2A.19)
-- ---------------------------------------------------------------------------

create table admin_audit_log (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid references venues(id) on delete set null,
  user_id uuid references users(id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index idx_admin_audit_log_venue_time on admin_audit_log(venue_id, created_at desc);
