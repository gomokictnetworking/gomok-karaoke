# Database Schema

PostgreSQL. Schema lives in `apps/server/src/db/migrations/001_init.sql` as
plain, forward-only SQL (see [ARCHITECTURE.md](ARCHITECTURE.md#why-plain-sql-over-an-orm)
for why there's no ORM). Run `npm run db:migrate --workspace=apps/server`
to apply; new migrations are just new numbered `.sql` files in that
directory — never edit an already-applied one.

## Tenancy

| Table | Purpose |
|---|---|
| `tenants` | A GOMOK customer organization (e.g. "Shaunz Karaoke Bar"). |
| `venues` | A physical location belonging to a tenant, with its own branding (colors, logo, tagline). Phase 1 has one. |

## Users & access

| Table | Purpose |
|---|---|
| `roles` | `SUPER_ADMIN`, `VENUE_ADMIN`, `OPERATOR`, `STAFF`, plus a JSON `permissions` column for future fine-graining. |
| `users` | Belongs to a role and (usually) a venue. `tenant_id`/`venue_id` are nullable so a Super Admin can span every tenant. |

## Tables & QR

| Table | Purpose |
|---|---|
| `tables` | A physical table/booth at a venue. `code` is what appears in a QR URL (`/request?table=<code>`); `qr_token` is a separate opaque UUID reserved for a future token-based QR scheme. Unique per `(venue_id, code)`. |

## Song library

| Table | Purpose |
|---|---|
| `songs` | Title/artist/genre/language/duration, `source` (`LOCAL_LIBRARY` \| `AI_GENERATED` \| `ONLINE_APPROVED`), `request_count` (used for search ranking), `is_archived`. `tenant_id` nullable = a shared catalog entry available to every tenant. |
| `media_files` | One or more files per song (`kind`: `VIDEO`, `AUDIO_INSTRUMENTAL`, `AUDIO_ORIGINAL`, `LYRICS_LRC`, `LYRICS_TXT`), each a path relative to the media root. A song can have zero, one, or several. |

## Requests, queue, and history — why three tables, not one

| Table | Purpose |
|---|---|
| `song_requests` | **Immutable log** of what a customer actually submitted: song, singer name, table, and the `client_request_id` idempotency key. Never updated after insert. Unique on `(venue_id, client_request_id)`. |
| `queue` | **Mutable operational state.** One row per thing an operator can see and act on: `status` (`PENDING` → `PLAYING` → a terminal state), `sort_order` (fractional index for reordering), `last_position_seconds` (for refresh recovery). A queue row optionally references the `song_requests` row that created it (`null` if the operator added it manually), and optionally references an earlier queue row via `replay_of_id` if it exists because someone hit "Replay". |
| `play_history` | **Permanent, append-only record.** A row is written here exactly once, when a `queue` row reaches a terminal status (`COMPLETED`/`SKIPPED`/`NO_SHOW`/`REMOVED`). This is what analytics and the admin History tab query — it's never pruned or edited, so it stays a trustworthy record even as the live `queue` table churns all night. |

Splitting these three means the live queue (what the operator dashboard
polls constantly) stays small, while nothing about "what actually happened
on Friday night" is ever lost or mutated after the fact.

A partial unique index, `uniq_one_playing_per_venue`, enforces at the
database level that a venue can never have two `queue` rows both marked
`PLAYING` — this is a real constraint, not just an application check.

## Promotions & displays (schema ready, Phase 2 feature)

| Table | Purpose |
|---|---|
| `promotions` | Idle-screen media for the TV (image or video, display duration, ordering, active window). The `/display` route already knows how to render and rotate these; there's just no admin UI to upload them yet — see [ROADMAP.md](ROADMAP.md). |
| `displays` | One row per physical screen at a venue, with a `pairing_token` reserved for a future multi-display pairing flow. |

## AI generation (schema ready, Phase 3 feature)

| Table | Purpose |
|---|---|
| `ai_jobs` | A vocal-separation job: source file, status (`QUEUED`/`PROCESSING`/`READY`/`FAILED`), progress percent, result. Exists now so Phase 3 doesn't need a breaking migration — no worker reads or writes this table yet. |

## Analytics & settings

| Table | Purpose |
|---|---|
| `analytics_events` | Generic event sink (`type` + JSON `payload`) for things that don't need their own table — today this is used for `SEARCH_NO_RESULTS`, which is exactly the "songs customers wanted but we don't have" report called out in the product spec. |
| `settings` | Venue-scoped key/value store (JSON value) for future configuration that doesn't warrant its own column. |

## Entity relationships (simplified)

```
tenants ──< venues ──< tables
                   ├──< users
                   ├──< queue >── songs ──< media_files
                   ├──< song_requests
                   ├──< play_history
                   ├──< promotions
                   ├──< displays
                   ├──< ai_jobs
                   ├──< analytics_events
                   └──< settings
roles ──< users
```
