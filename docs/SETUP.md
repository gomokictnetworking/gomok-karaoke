# Setup

## Prerequisites

- Node.js 20 or newer
- PostgreSQL 14 or newer, running and reachable (locally is the point — see
  [LOCAL_PC_SETUP.md](LOCAL_PC_SETUP.md))
- `ffmpeg` — only needed if you want to regenerate the synthetic demo videos;
  not required to run the app against your own uploaded songs

## 1. Install dependencies

From the repository root (this is an npm workspaces monorepo — one install
covers `apps/server`, `apps/web`, and `packages/shared`):

```bash
npm install
```

## 2. Create a database

```bash
# as the postgres superuser, once:
createuser gomok --pwprompt      # set a password when prompted
createdb gomok_karaoke -O gomok
```

Adjust names/passwords to your environment as needed — just make sure they
match `DATABASE_URL` in the next step.

## 3. Configure environment variables

```bash
cp apps/server/.env.example apps/server/.env
cp apps/web/.env.example apps/web/.env.local
```

Edit `apps/server/.env`:

- `DATABASE_URL` — must match the database you created above.
- `JWT_SECRET` — generate a real random value for anything beyond local
  testing: `openssl rand -hex 32`.
- `MEDIA_ROOT` — where uploaded/generated karaoke media lives on disk.
  Defaults to `apps/server/media`.
- `WEB_ORIGINS` — comma-separated list of URLs the API will accept
  requests from. Defaults to `http://localhost:3000`.

`apps/web/.env.local` usually needs **no changes** — see
[LOCAL_PC_SETUP.md](LOCAL_PC_SETUP.md#the-web-app-finds-the-api-on-its-own)
for why.

## 4. Run migrations and seed data

```bash
npm run db:migrate --workspace=apps/server
npm run db:seed --workspace=apps/server
```

The seed creates one tenant/venue ("Shaunz Karaoke Bar"), 8 tables, 3
starter accounts (printed to the console — also listed in the root
[README](../README.md)), and the 6-song synthetic demo library.

Re-running `db:migrate` and `db:seed` is always safe — both are
idempotent (migrations track what's applied; the seed upserts by natural
key).

To wipe everything and start over in development:

```bash
npm run db:reset --workspace=apps/server   # refuses to run if NODE_ENV=production
npm run db:migrate --workspace=apps/server
npm run db:seed --workspace=apps/server
```

## 5. Run it

Two processes, in separate terminals:

```bash
npm run dev:server   # API + realtime, http://localhost:4000
npm run dev:web      # Next.js app, http://localhost:3000
```

Open `http://localhost:3000` for a small internal launcher page linking to
all four routes, or jump straight to `/request?table=1`, `/operator`,
`/display`, `/admin`.

For running this on the actual venue PC for a real night, with a second
screen and tablets on the LAN, see
[LOCAL_PC_SETUP.md](LOCAL_PC_SETUP.md). For running it as a persistent
service instead of two terminal windows, see [DEPLOYMENT.md](DEPLOYMENT.md).

## Loading your real karaoke library

The seeded songs are synthetic placeholders (see the root README). To load
real, licensed karaoke content:

1. Sign in to `/admin` as a Venue Admin.
2. Go to the **Songs** tab → **+ Add Song**, fill in title/artist/genre.
3. Click **Upload video** on that song's row and pick the karaoke video
   file (any browser-playable format; MP4/H.264+AAC is the safest choice
   for compatibility with the TV display).

There is currently no bulk-import tool — each song is added and uploaded
individually through the admin panel. A CSV/bulk importer is a reasonable
Phase 2 addition if your library is large; it isn't built yet (see
[ROADMAP.md](ROADMAP.md)).

## Regenerating the synthetic demo library

Only needed if you deleted `apps/server/media/demo/` and want it back:

```bash
cd apps/server
./scripts/generate-demo-media.sh
```

Requires `ffmpeg` with `libx264`/`aac` and a system font (the script uses
DejaVu Sans if present, falling back to whatever fontconfig resolves).
