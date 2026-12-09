# GOMOK Karaoke — Recovery Manifest

This folder is everything recoverable about the original GOMOK Karaoke build,
found as leftover delivered files inside this Claude session's output
storage (not lost after all — just sitting unindexed from earlier phases of
the project, back to September 2026). Pulled together on 2026-12-09 so it
can be uploaded into a new session/environment that has GitHub push access
to `gomokictnetworking/gomok-karaoke`.

## What's in each folder

### 01-early-genuine-source-phase1/
The real, original, human-written TypeScript/TSX source code — not
reconstructed, not reverse-engineered. This is a snapshot from early in the
project (dated 2026-09-05, Phase 1 era), found as a plain zip
(`gomok-karaoke.zip`) in this session's outputs.

Contains:
- `apps/server/src/` — real .ts source (58 files): auth, routes, services
  for the core app as it existed at that point.
- `apps/web/` — real .tsx/.ts source (46 files): admin, operator, display,
  request pages + shared components.
- `packages/shared/src/index.ts` — shared DTOs/types.
- `docs/ARCHITECTURE.md`, `DATABASE.md`, `DEPLOYMENT.md`, `ROADMAP.md`,
  `SETUP.md`, `LOCAL_PC_SETUP.md` — original project documentation.
- Root `README.md`, `package.json`, `package-lock.json`.

This is the best starting skeleton for a real GitHub repo: genuine original
code and structure, with full comments and formatting intact. It predates
later features (loyalty, referrals, request-station kiosk, AI vocal
separation, fleet check-in, YouTube discovery, live voting) — those came in
later phases and are NOT in this snapshot.

### 02-recovered-backend-full-featured/
The ENTIRE backend business logic, covering every phase of the project —
recovered by reverse-splitting the final production installer's bundled
server code back into its original per-file structure.

How this was recovered: the final build's server bundle
(`server/dist/index.js`) was produced by esbuild with `--bundle` but
**without minification**, and esbuild inserts a `// <original relative
path>` comment before each module it concatenates. That means the bundle
could be split back into separate files by those path markers, recovering
full file-level structure with variable names, logic, and even JSDoc-style
comments fully intact. Only the original TypeScript type annotations are
gone (stripped at compile time) — everything else reads like normal
hand-written code.

This folder mirrors the original `apps/server/dist/...` and
`packages/shared/dist/...` paths and includes services/routes for:
songs, customers, queue, auth (+ customer auth), requests, request-station,
tables, acceptance, membership, queue-privilege, versioning, youtube
discovery, AI vocal separation, fleet check-in, lyrics, loyalty, referral,
segment, notification, event, suggestion, dashboard, feedback, menu, CRM,
analytics, audit-log, public-venue, and admin routes (both the original
admin routes and the later "admin2a" set).

**Caveat:** these are compiled `.js` files (CommonJS, post-TypeScript), not
the original `.ts` source. They are fully functional and very readable, but
if you want genuine `.ts` files for the later-phase code, they don't exist
anymore — only this compiled form survived. Treat this as the authoritative
reference for what the backend does; treat 01/ as the authoritative source
for early-phase files where both overlap.

**Not recovered the same way:** the web frontend (Next.js/React) for
anything beyond Phase 1. The final build used Next.js 16 with Turbopack,
which minifies both client and server-rendered JS in production — there are
no per-file path markers or usable source maps left in that output, so the
later-phase frontend pages (request-station kiosk, admin2a dashboard,
youtube discovery UI, etc.) could not be recovered as readable source. Only
the compiled/minified bundle exists (inside 04/, as part of the working
installer).

### 03-db-migrations-full-history/
All 11 original SQL migration files, in plain readable SQL (never compiled,
so these are exactly as originally written):

- `001_init.sql` — initial schema
- `002_phase_1_3_media_kinds.sql`
- `003_phase_1_3.sql`
- `004_final_closure.sql`
- `005_phase_2a_customer_ecosystem.sql`
- `006_request_station.sql`
- `007_request_station_settings.sql`
- `008_explicit_content_filter.sql`
- `009_ai_vocal_separation.sql`
- `010_desktop_display_self_pairing.sql`
- `011_youtube_online_songs.sql`

This is the complete, authoritative database schema history for the whole
product.

### 04-final-installer-v10/
`GOMOK-Karaoke-Setup-v10.exe` — the final, complete, working Windows
installer for the whole product (Electron desktop shell + bundled Postgres
for Windows + the compiled server + the compiled Next.js web app). This is
the most feature-complete version ever built, including YouTube online song
discovery.

**Integrity verified**: reassembled from 10 chunked parts found in this
session's outputs, and its SHA-256 hash matches exactly the hash recorded
in the original build's own `assemble-installer-v10.bat` script:

```
2f107e72e71f7f273152717bf9f706b1fc55dbf6bf2da5f8094ab467d68b8cf8
```

This file is a perfect, unmodified copy of what was originally built. It
will run as-is on a Windows PC (double-click to install) even though its
code isn't in readable source form.

### 05-this-session-new-live-voting-feature/
The live judge + crowd voting feature (for the "Battle of Eras" competition
event) built in THIS session, from scratch, against a rebuilt core backend.
This feature does **not** exist anywhere in the original recovered code
above — it's new work requested this session and needs to be grafted onto
whichever codebase (01 or 02) becomes the new canonical source.

Contains:
- `migrations/002_live_voting.sql` — competitions/contestants/judges/voting
  rounds/votes schema.
- `votingService.ts` — judge + crowd vote casting, weighted tallying,
  reveal-gating logic.
- `voting.ts` — Express routes (public vote-casting + results, staff
  competition/round management).

This was tested end-to-end against a real local Postgres instance this
session (judge scoring, crowd voting with vote-changing, hide-until-reveal
behavior) and is known-working.

## Suggested next steps for the new session

1. Use `01-early-genuine-source-phase1/` as the base repo skeleton (it's
   real, original, clean TypeScript).
2. Layer in the later-phase backend logic from
   `02-recovered-backend-full-featured/` — service by service, converting
   each compiled `.js` file back to clean `.ts` (straightforward since the
   logic/structure is already there; just needs type annotations restored
   and the CommonJS wrapper removed).
3. Apply all 11 migrations from `03-db-migrations-full-history/` in order.
4. Graft in `05-this-session-new-live-voting-feature/` for the Battle of
   Eras voting feature.
5. For the frontend, start from `01/apps/web` (genuine Phase 1 source) and
   rebuild the later-phase pages (request-station kiosk, admin2a, YouTube
   discovery UI, voting UI) fresh, since no readable source survived for
   those — the migrations and recovered backend routes above describe
   exactly what each of those features needs to do.
6. `04-final-installer-v10/` remains available as a working reference app
   — install it on a Windows machine to see exactly how every feature is
   supposed to look and behave while rebuilding the frontend.
7. Push the reconstructed repo to `gomokictnetworking/gomok-karaoke` once
   this session (or the environment it runs in) has that repo authorized.

## Provenance notes

- Original conclusion in an earlier session that "all source was lost" was
  about the live *working directory* and GitHub — it did not account for
  leftover delivered files still sitting in this session's own output
  storage. Those survived because output files persist with the session
  environment.
- Everything in 02/ and 04/ was mechanically derived from files already
  delivered to the user in good faith at the time (installer downloads from
  earlier phases); nothing here was newly generated or guessed — it is a
  faithful, verifiable recovery (hash-checked for 04/).
