# Roadmap

This tracks what's actually built vs. planned, so nothing here is
mistaken for finished work it isn't. Phase 1 is complete and verified
end-to-end (customer request → realtime queue → operator control →
playback → TV display, plus the admin panel and history). Everything below
Phase 1 is designed for — the database schema already has the tables it
will need — but **not implemented**.

## Phase 1 — Core MVP ✅ Done

- Project architecture, database schema, migrations
- Local JWT authentication, role-based permissions (Super Admin / Venue
  Admin / Operator / Staff)
- Tenant/venue structure (single venue seeded, multi-venue-ready schema)
- Customer request page with QR-based table detection, search, duplicate
  prevention, live queue position
- Song library with search ranking (local library first) and media upload
- Realtime queue sync (Socket.IO), with a privacy boundary between the
  staff view and the customer view
- Operator dashboard: now playing, drag/button queue reordering, full
  playback transport, manual add, replay
- Local media playback with second-screen TV/projector output
- Request/play history
- Admin panel: songs, tables & QR generation, venue branding
- Local-first architecture verified (no cloud dependency in the critical
  path)

## Phase 2 — Not started

- Promotions/idle-screen admin UI (the `promotions` table and the
  `/display` route's rotation logic already exist and are exercised in
  code — there's just no admin screen yet to upload promotional
  images/video, so this ships empty)
- A dedicated analytics dashboard (most-requested songs/artists, requests
  per night/table, peak hours, unavailable-search report). Note: the
  underlying data is already being collected correctly today —
  `play_history` and `analytics_events` (including `SEARCH_NO_RESULTS`)
  are populated live — this phase is "build the dashboard on top of data
  that already exists," not "start collecting the data."
- Bulk/CSV song library import
- Lyrics support: plain lyrics, LRC sync, timed highlighting, fullscreen
  lyric mode (schema fields exist on `media_files`; no parser/renderer yet)
- PWA support for the customer page (installable, offline-tolerant)
- Further offline/local resilience hardening

## Phase 3 — Not started

- AI vocal separation background worker (FFmpeg + Demucs/MDX-Net)
- Song-generation job queue with progress ("Preparing karaoke version…")
  and permanent caching of generated tracks (`ai_jobs` table exists;
  nothing reads or writes it yet)
- Lyrics synchronization assistance

## Phase 4 — Not started

- Multi-tenant SaaS expansion (see
  [ARCHITECTURE.md](ARCHITECTURE.md#multi-tenant-readiness) for why this
  is a routing/auth change, not a schema migration)
- Subscription/billing-ready architecture
- Remote venue management, central GOMOK super-admin console

## Explicitly out of scope, always

- Downloading or scraping copyrighted video (e.g. YouTube) without an
  authorized/compliant API — the online-search layer, whenever it's built,
  will be an abstraction over approved integrations only.
