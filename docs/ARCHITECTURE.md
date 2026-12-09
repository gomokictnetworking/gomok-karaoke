# Architecture

## Overview

```
                       ┌─────────────────────────┐
                       │   PostgreSQL (local)    │
                       └───────────▲─────────────┘
                                   │ SQL
                       ┌───────────┴─────────────┐
                       │   apps/server (Node)    │
                       │  Express REST + Socket.IO│
                       └───┬───────────┬─────────┘
                 REST+WS   │           │  REST+WS
            ┌──────────────┘           └──────────────┐
            │                                          │
   ┌────────▼────────┐                        ┌────────▼────────┐
   │   apps/web       │  same Next.js build,   │   apps/web       │
   │  /request route  │  different routes on   │  /operator route │
   │ (customer phone) │  different devices     │ (operator PC)    │
   └──────────────────┘                        └──────────────────┘
                                                          │ REST+WS
                                                 ┌────────▼────────┐
                                                 │   apps/web       │
                                                 │  /display route  │
                                                 │ (TV/projector)   │
                                                 └──────────────────┘
```

One Next.js build serves four experiences (`/request`, `/operator`,
`/display`, `/admin`) as different routes. A customer's phone, the
operator's PC, and the TV's browser are three separate devices on the venue
LAN, each opening the same web app at the venue PC's address.

## Local-first, by construction

The one hard requirement running through every decision here: **basic
karaoke operation must not depend on the internet.** Concretely:

- The database is a PostgreSQL instance running on the venue PC itself, not
  a cloud database. `apps/server`'s `DATABASE_URL` points at `localhost` by
  default.
- Realtime sync (customer → queue → operator → playback → TV) is a
  self-hosted Socket.IO server, not a third-party realtime service.
- Media files are served from local disk (`apps/server/media/`) with HTTP
  Range support, so the TV can play and seek instantly.
- Authentication is local JWT + bcrypt, not a hosted auth provider.
- The only things that would ever need the internet are explicitly
  cloud-optional and out of Phase 1's critical path: online song discovery,
  AI karaoke generation, and (later) cross-venue analytics sync. None of
  those exist yet — see [ROADMAP.md](ROADMAP.md) — and when they do land,
  a venue PC with no internet that night still requests, queues, and plays
  from its local library exactly as before.

### Why plain SQL over an ORM

The initial build used Prisma. It was dropped in favor of hand-written SQL
migrations (`apps/server/src/db/migrations/`) plus `node-postgres` (`pg`)
for one reason that follows directly from "must not depend on the
internet": Prisma's toolchain downloads a platform-specific query-engine
binary from Prisma's own CDN the first time you run `generate` or
`migrate`. That's a real dependency on a third-party service being
reachable, on a machine whose whole selling point is not needing one. Raw
SQL migrations plus `pg` (a pure JS driver, no native binary, no CDN call)
means `npm install` is the only thing that ever needs the internet, and
that only happens once, on setup.

The tradeoff: no auto-generated query client, so `apps/server/src/services/`
hand-writes parameterized SQL and maps rows to the DTOs in
`packages/shared`. `apps/server/src/db/rows.ts` documents the row shapes;
`apps/server/src/db/migrate.ts` is a ~40-line forward-only migration
runner (a `_migrations` table tracks what's applied).

## The realtime contract

`packages/shared/src/index.ts` is the single source of truth for every
shape that crosses the network — both apps import it, so the server and the
browser can never silently drift apart on what a `QueueEntryDTO` looks like.

The queue itself is split across three tables on purpose
(full reasoning in [DATABASE.md](DATABASE.md)): `song_requests` is an
immutable log of what was asked for, `queue` is the mutable row an operator
manipulates, `play_history` is the permanent record written once a queue
row reaches a terminal state. This keeps the live queue small and fast
while analytics gets an unpruned log.

State-changing queue actions (start, skip, complete, reorder, remove,
replay) go over REST, get persisted, and the server then rebroadcasts a
fresh snapshot over Socket.IO. This is deliberate: a REST call is easy to
retry safely and a fresh browser tab can always `GET /api/queue` and get
the true current state — nothing lives only in a socket's memory. Transport
controls that need to feel instant (pause/resume/seek/volume/mute) skip the
database round-trip and relay live, operator → server → display, over
sockets alone.

### The privacy boundary

There are **two** realtime rooms per venue, not one:

- `venue:<id>:staff` — operator, admin, staff, and the TV display join
  this. They receive the full `QueueSnapshotDTO`: every singer's name,
  every table.
- `venue:<id>:public` — a customer's own phone joins this instead, and
  only ever receives `PublicQueueSnapshotDTO`: what's currently playing and
  how many people are ahead, nothing about who else is in line or where
  they're sitting.

A customer socket is never added to the staff room. This was caught and
fixed during development specifically because it's easy to get wrong (see
the commit history) — a single shared "venue room" would have leaked every
other table's singer name to any stranger who scanned a QR code.

## Duplicate-request prevention (two layers)

1. **Idempotency**: the customer app generates a `clientRequestId`
   (`crypto.randomUUID()`) once per submit attempt. If the same ID reaches
   the server twice (a flaky network retry), the server returns the
   *original* queue entry rather than creating a second one, and rejects
   nothing.
2. **Duplicate content**: independent of idempotency, if the same song is
   requested for the same singer name or table within a 10-minute window
   (and it isn't an idempotent retry), the server returns `409
   DUPLICATE_REQUEST`. The client also keeps a short-lived local memory of
   "songs I just requested" to give instant feedback before a round trip.

Order matters here — idempotency is checked *before* duplicate-content, so
a legitimate retry of your own request is never mistaken for a second
person double-tapping the same song (this was a real bug caught during
testing; see git history).

## Concurrency safety in the queue

- Reordering uses fractional-index `sort_order` (a float), so moving an
  entry is a single-row update, never a renumber of the whole queue
  (`apps/server/src/utils/sortOrder.ts`).
- The database itself enforces "only one song PLAYING per venue" with a
  partial unique index (`uniq_one_playing_per_venue`), not just an
  application-level check — so even a double-tapped Play button under
  pressure at 1am can't get two songs marked playing at once.

## Roles & permissions

Four roles (`SUPER_ADMIN`, `VENUE_ADMIN`, `OPERATOR`, `STAFF`) are rows in
the `roles` table (with a `permissions` JSON column for future
fine-graining), referenced by `users.role_id`. Every mutating API route is
gated server-side with `requireAuth(...roles)`
(`apps/server/src/auth/middleware.ts`) — the web app also hides
controls a role can't use, but the enforcement that actually matters lives
on the server.

## Multi-tenant readiness

Every operational table carries a `venue_id`, and every venue carries a
`tenant_id`. Phase 1 seeds exactly one tenant (Shaunz) and one venue, and
`resolveVenue` middleware defaults to "the one active venue" when no
`x-venue-slug` is given — but nothing is hard-coded to Shaunz. Turning this
into the multi-venue GOMOK SaaS product in Phase 4 is a routing/auth change
(which venue does this request belong to), not a schema migration.
