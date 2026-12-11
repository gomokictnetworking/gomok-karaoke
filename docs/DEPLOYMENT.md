# Deployment & Production Hardening

This covers running GOMOK Karaoke as a persistent service rather than two
terminal windows, plus the security steps to take before a real event.

## Building for production

```bash
npm run build   # builds packages/shared, apps/server, apps/web in order
```

Then run the built output instead of the dev servers:

```bash
npm run start --workspace=apps/server   # node dist/index.js
npm run start --workspace=apps/web      # next start -p 3000
```

## Running as a background service

The simplest cross-platform option is [PM2](https://pm2.keymetrics.io/):

```bash
npm install -g pm2

pm2 start apps/server/dist/index.js --name gomok-server --cwd apps/server
pm2 start npm --name gomok-web -- run start --workspace=apps/web

pm2 save
pm2 startup   # prints an OS-specific command to auto-start PM2 on boot
```

`pm2 restart gomok-server` / `pm2 logs gomok-server` cover the day-to-day.
On Windows, `pm2-installer` or a scheduled task launching `pm2 resurrect`
at login are common alternatives to `pm2 startup`.

## Two ways to run it

GOMOK Karaoke runs from one codebase in two places:

| | Venue PC | Online |
|---|---|---|
| Database | PostgreSQL on the venue PC | Hosted PostgreSQL (e.g. Supabase) |
| API + realtime server | `apps/server` on the venue PC | `Dockerfile.server` on an always-on host (Render, Railway, Fly.io, a VPS) |
| Web app | `apps/web` on the venue PC | Vercel (or any Next.js host) |
| Works without internet | Yes | No |
| Install | Windows installer, or [LOCAL_PC_SETUP.md](LOCAL_PC_SETUP.md) | Steps below |

The two installs keep separate data. (Optional GOMOK Fleet check-in lets a
venue PC report its health to a central console; it doesn't sync queues or
customers.)

## Online deployment

The server needs a long-running process: Socket.IO keeps a live connection
open to every phone, operator screen and TV. That's why it can't run on
Vercel's serverless functions and needs an always-on host.

1. **Database.** Create a hosted Postgres database and copy its connection
   string. For Supabase use the *session pooler* string (port 5432), not the
   transaction pooler, because migrations run in transactions and the app
   holds a long-lived pool.
2. **Server.** Deploy `Dockerfile.server` (repo root as build context). Set:
   - `DATABASE_URL`: the connection string from step 1
   - `JWT_SECRET`: `openssl rand -hex 32`
   - `WEB_ORIGINS`: the web app's URL, e.g. `https://karaoke.example.com`
   - optional: `YOUTUBE_API_KEY`
   - Attach a persistent disk at `/data` for uploaded media and logs.
     Without one, uploads disappear on every redeploy.
   On start the container applies any new migrations, then serves on `$PORT`.
   Seed the first venue and accounts once, from the host's shell:
   `node dist/db/seed.js`, then change the starter passwords right away.
3. **Web app.** Deploy `apps/web` to Vercel (root directory `apps/web`) with
   `NEXT_PUBLIC_API_URL` set to the server's public URL.
4. **Domains: required for logins to work.** Sign-in uses `SameSite=Lax`
   cookies, so the web app and the API must be on the **same site** (the same
   registered domain), e.g. `karaoke.example.com` and
   `api.karaoke.example.com`. Two unrelated domains (for example the default
   `*.vercel.app` and `*.onrender.com` names) won't keep anyone signed in.

## Security checklist before a real event

- [ ] Change every seeded password (`superadmin@…`, `admin@…`,
      `operator@…`) via the Admin Panel's Users section, or by creating
      new accounts and deactivating the seeded ones.
- [ ] Set a real `JWT_SECRET` in `apps/server/.env`
      (`openssl rand -hex 32`) — never ship the placeholder value.
- [ ] Make sure PostgreSQL is bound to `localhost` only (the default) and
      not exposed on the LAN or internet.
- [ ] Set `NODE_ENV=production` for the server process — this also makes
      the session cookie `Secure` and disables the destructive
      `db:reset` script.
- [ ] Keep `WEB_ORIGINS` in `apps/server/.env` limited to the actual
      URL(s) staff/customers use — don't wildcard it.
- [ ] Online installs: HTTPS only, `TRUST_PROXY=1` (the Docker image sets
      it), and a real SMS/email provider before customers sign up. Without
      one, customer verification codes can't be delivered in production.

## Database backups

Even fully local, the request/queue/play-history data is worth protecting.
A simple nightly cron job:

```bash
pg_dump gomok_karaoke | gzip > /backups/gomok_karaoke_$(date +%F).sql.gz
```

Restoring: `gunzip -c backup.sql.gz | psql gomok_karaoke`.

## Known dependency advisory

`npm audit` currently flags a moderate-severity advisory in `qs` (pulled in
transitively via Express's `body-parser`) with no fixed version published
upstream as of this writing. It's a query-string parsing DoS/edge-case
issue, not a data-exposure vulnerability, and this app doesn't parse
attacker-controlled deeply-nested query strings anywhere exploitable in its
own routes. Re-run `npm audit` periodically and upgrade Express once a
fixed `qs` is available upstream.

## Moving toward Phase 4 (multi-venue SaaS)

Nothing here needs to change for a second venue to exist — see
[ARCHITECTURE.md](ARCHITECTURE.md#multi-tenant-readiness). When that phase
starts, the deployment shape changes (one shared Postgres + one server
serving many venues, rather than one PC per venue), but Phase 1's
single-venue, local-first deployment described above keeps working
unmodified for venues that want to stay local-only.
