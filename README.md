# GOMOK Karaoke

A standalone, local-first karaoke management system: customers request songs
from their phone, an operator runs the night from a control dashboard, and
the queue plays out on a TV or projector — all staying in sync in realtime,
and all still working if the venue's internet goes down.

Built by **GOMOK Multimedia Ventures**. First deployment: **Shaunz Karaoke
Bar** (Lagos).

> **Status: rebuilt from recovery (December 2026).** The backend covers every
> phase: core queue, Phase 2A customer ecosystem (accounts, loyalty,
> memberships, referrals, CRM, request stations), AI vocal separation, YouTube
> discovery, display pairing and Battle of Eras live voting. The later-phase
> web screens are being rebuilt. Runs on a venue PC or online, see
> [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Recovery provenance:
> [recovery/README.md](recovery/README.md).

## What Phase 1 does

- **Customer Request** (`/request?table=<code>`) — mobile-first song search
  against the local library, singer name, automatic table detection from a
  QR code, duplicate-request prevention, live queue position/wait estimate.
- **Operator Station** (`/operator`) — dark, high-contrast control dashboard:
  now-playing panel with progress/remaining time, drag-or-button queue
  reordering, start/skip/complete/no-show/remove/replay, playback transport
  (play/pause/seek/volume/mute), manual song add.
- **TV / Second Screen** (`/display`) — fullscreen output for an HDMI
  TV/projector: karaoke video, singer/song overlay, "up next" teaser, a
  branded idle screen when nothing's playing. No admin controls, ever.
- **Admin Panel** (`/admin`) — song library (add/upload/archive/delete),
  tables & printable QR codes, venue branding, request/play history.
- **Realtime sync** across all of the above via Socket.IO, with a
  privacy boundary: a customer's phone never receives other singers' names
  or tables.
- **Local-first**: the database and API run on the venue PC itself. No
  internet connection is required for requesting, queuing, or playing songs.

## Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind CSS |
| Backend | Node.js, Express, Socket.IO |
| Database | PostgreSQL, plain SQL migrations (no ORM binary dependency — see [ARCHITECTURE.md](docs/ARCHITECTURE.md#why-plain-sql-over-an-orm)) |
| Auth | JWT in an httpOnly cookie, bcrypt password hashing |
| Media | Local filesystem + `ffmpeg`-generated demo library |

## Repository layout

```
apps/
  server/   Express + Socket.IO API, SQL migrations, seed script
  web/      Next.js app (customer, operator, display, admin routes)
packages/
  shared/   TypeScript types + the realtime event contract, shared by both apps
docs/       Architecture, database, setup, deployment, roadmap
```

## Quick start

Requires Node.js 20+, PostgreSQL 14+, and `ffmpeg` (only needed if you want
to regenerate the placeholder demo videos).

```bash
npm install

# 1. Point apps/server/.env at your Postgres (copy from .env.example)
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local   # usually no edits needed

# 2. Create the schema and load demo data (Shaunz Karaoke Bar + 6 demo songs)
npm run db:migrate --workspace=apps/server
npm run db:seed --workspace=apps/server

# 3. Run both apps
npm run dev:server   # http://localhost:4000
npm run dev:web      # http://localhost:3000
```

Then open:
- `http://localhost:3000/request?table=1` — customer view
- `http://localhost:3000/operator` — operator login
- `http://localhost:3000/display` — TV output
- `http://localhost:3000/admin` — admin panel

**Starter logins** (from the seed script — change before going live):

| Role | Email | Password |
|---|---|---|
| Super Admin | `superadmin@gomokkaraoke.local` | `ChangeMe123!` |
| Venue Admin | `admin@shaunzbar.local` | `ChangeMe123!` |
| Operator | `operator@shaunzbar.local` | `ChangeMe123!` |

Full setup instructions (including for the actual venue PC on the night):
[docs/SETUP.md](docs/SETUP.md) and [docs/LOCAL_PC_SETUP.md](docs/LOCAL_PC_SETUP.md).

## A note on the demo song library

The seeded songs (Sunset Groove, Lagos Nights, Golden Hour, Ocean Drive,
Midnight Fuji, Neon Skyline) are **synthetic placeholder videos** generated
by `apps/server/scripts/generate-demo-media.sh` — a test pattern with the
title on screen, not licensed karaoke content. They exist purely so the
full request → queue → playback → TV pipeline has something real to play on
day one. Replace them with your own licensed karaoke library via the Admin
Panel's song upload before a real event — see
[docs/SETUP.md](docs/SETUP.md#loading-your-real-karaoke-library).

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how it's built and why
- [docs/DATABASE.md](docs/DATABASE.md) — schema reference
- [docs/SETUP.md](docs/SETUP.md) — installing and running it
- [docs/LOCAL_PC_SETUP.md](docs/LOCAL_PC_SETUP.md) — running it on the actual venue PC on the night
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — production hardening and process management
- [docs/ROADMAP.md](docs/ROADMAP.md) — Phase 2/3/4 plan and current status
