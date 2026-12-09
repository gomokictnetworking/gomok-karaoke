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
- [ ] If you ever expose this beyond the venue LAN (not the intended
      Phase 1 use, but possible later), put it behind HTTPS via a reverse
      proxy (nginx/Caddy) — cookies and Socket.IO both work fine behind a
      standard reverse proxy, but plan the TLS termination there rather
      than in the Node process.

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
