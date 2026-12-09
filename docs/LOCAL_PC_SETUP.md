# Running GOMOK Karaoke on the Venue PC

This is the guide for the actual computer that runs the karaoke night — not
a developer's laptop. Read [SETUP.md](SETUP.md) first to get the software
installed and the database seeded; this document covers the parts specific
to a real venue: the second screen, tablets/QR codes on the LAN, and what
happens if the internet drops.

## The physical setup

You need one PC with:

- **A second video output** (HDMI/DisplayPort) to a TV or projector. This
  is standard on almost any desktop or laptop from the last decade.
- **Wi-Fi or Ethernet on the venue's LAN** — the same network your table
  tablets and customers' phones will be on. This does *not* need to be the
  internet; a plain unmanaged router with no WAN connection works fine for
  this purpose, though most venues will still want internet for card
  payments, etc. elsewhere.

Windows, macOS, and Linux all work identically for running the app itself
(Node.js and PostgreSQL are cross-platform); the only OS-specific step is
extending the desktop to the second screen, which every OS supports as a
standard display setting.

## Step by step, on the night

1. **Extend, don't mirror, your displays.** Set the TV/projector as an
   extended second monitor (not a mirror of the main screen) in your OS's
   display settings.
2. **Start the app** (see [DEPLOYMENT.md](DEPLOYMENT.md) if you've set it
   up to run as a background service; otherwise open two terminals and run
   `npm run dev:server` and `npm run dev:web` as in [SETUP.md](SETUP.md)).
3. **Open the operator dashboard** (`http://localhost:3000/operator`) on
   your main screen and sign in.
4. **Open the TV display** (`http://localhost:3000/display`) and drag that
   browser window onto the second screen, then click it once (or press F11)
   to go fullscreen. It will show your venue's idle branding screen until
   the first song starts.
5. **Print your table QR codes** once, ahead of time, from `/admin` →
   **Tables & QR** → **View QR** on each table (see below for the address
   they need to point at).

## Table tablets and QR codes: finding the right address

A customer's phone (or a table's tablet) needs to reach the web app over
the LAN — `localhost` only means something on the venue PC itself. Find
the venue PC's LAN IP address:

- **Windows**: `ipconfig` in Command Prompt, look for "IPv4 Address"
- **macOS**: System Settings → Wi-Fi/Network → the connected network's details
- **Linux**: `ip addr` or `hostname -I`

It will look like `192.168.1.50` or `10.0.0.23`. Table QR codes and any
table tablets should point at `http://<that-ip>:3000/request?table=<code>`
— which is exactly what **View QR** in the admin panel generates
automatically once it can see what address your browser used to reach it.

### The web app finds the API on its own

You do **not** need to configure a different API URL for tablets vs. the
operator PC vs. the TV. The web app detects the API server at "whatever
hostname you're currently browsing from, port 4000" (see
`apps/web/lib/apiBase.ts`) — so the exact same build works whether it's
opened as `localhost:3000`, `192.168.1.50:3000`, or a LAN hostname, with no
rebuild or per-device configuration. Only set `NEXT_PUBLIC_API_URL` in
`apps/web/.env.local` if you've put the API behind a reverse proxy or a
non-default port.

## What still works if the internet goes down

Everything in Phase 1: customer requests, the live queue, the operator
dashboard, and TV playback are all served entirely by the venue PC over the
LAN — none of it touches the public internet. If the building's internet
connection drops mid-event, karaoke keeps running exactly as before.

The only things that will ever need real internet access are explicitly
optional, cloud-adjacent features from later phases (online song discovery,
AI karaoke generation, remote multi-venue management) — none of which
exist yet, and none of which Phase 1's core loop depends on. See
[ROADMAP.md](ROADMAP.md).

## Keeping it running reliably

For a one-off test, two terminal windows are fine. For an actual recurring
event, see [DEPLOYMENT.md](DEPLOYMENT.md) for running both processes as a
proper background service that survives a crash or an accidental terminal
close, plus a database backup routine.
