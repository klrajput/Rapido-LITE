# Rapido-lite (W3Grads PS05) 🛺

Bike-taxi booking demo with **rider, captain and admin apps**, an atomic dispatch engine, geohash6
surge, integer-paise ledger and a 20-captain simulator. One repo, one Express + Socket.io process,
MongoDB Atlas-compatible replica set, React (Vite) + Tailwind frontend.

[![CI](https://github.com/klrajput/Rapido-LITE/actions/workflows/ci.yml/badge.svg)](https://github.com/klrajput/Rapido-LITE/actions/workflows/ci.yml)

> **Academic project. No real rides, payments or drivers.**

| | |
|---|---|
| Repo | https://github.com/klrajput/Rapido-LITE |
| **Live app (rider / captain / admin)** | **https://rapido-lite.onrender.com** |
| Live health | https://rapido-lite.onrender.com/health |
| Live API | https://rapido-lite.onrender.com/api/v1 |
| Render dashboard | https://dashboard.render.com/web/srv-dccj0vvlot8c73d36ev0 |
| Local frontend | http://localhost:5173 (`npm run dev:client`) |
| Local API | http://localhost:5050/api/v1 (`npm run dev:server`) |
| Video | **Not recorded** (see [Known limitations](#known-limitations)) |

Live deployment: Render (Docker, Singapore, one instance) + MongoDB Atlas, seeded automatically on first
boot. A **built-in demo fleet** keeps 18 simulated captains online and moving and auto-accepts/completes
rides, so the map is never empty and every booking gets matched — no external simulator process needed.
Test credentials work exactly as below on the live site.

## Team

| Member | GitHub | Owns |
|---|---|---|
| Karan Lodhi (lead) | [@klrajput](https://github.com/klrajput) | scaffold, models, auth, settings/admin API, socket bootstrap, integration, seed, deploy config, README, PROMPTS.md, docs |
| Kartik M (repo owner) | [@Kartikm-hub](https://github.com/Kartikm-hub) | slice B — dispatch, offer timers, atomic accept, captain sockets, simulator |
| Harshita Bansal | [@Harshitabansal123](https://github.com/Harshitabansal123) | slice C — ride state machine, fare/surge, ledger, wallet, ratings, share/track |
| Lead build session | — | slice D rider app + slice E captain/admin app (see [docs/explain](docs/explain/) for the viva map of every file) |

Honest note: this repository's git history is authored by `@klrajput` only. Nobody was committed
as anyone else and no co-author trailers were added. Every slice is documented in `docs/explain/`
so each owner can walk through one route, one schema and one design decision in the viva.

## Stack

- **Server**: Node 20/26, Express 4, Socket.io, Mongoose 8 (MongoDB Atlas replica set), zod, bcryptjs,
  jsonwebtoken, helmet, cors, express-rate-limit, express-mongo-sanitize, ngeohash, nanoid, multer, morgan.
- **Client**: React 18 + Vite, Tailwind CSS, Zustand, **Google Maps JavaScript API (or react-leaflet/Leaflet
  + OpenStreetMap as the zero-key fallback)**, socket.io-client, axios, framer-motion, recharts,
  react-hot-toast, lucide-react, zod.
- **Simulator**: plain Node script using the public REST + socket APIs (axios, socket.io-client).
- **Tools**: ESLint 9 + Prettier, node:test, curl smoke test, Playwright-free headless Chrome checks.

## Features

Tier 1 — P0 (all built and verified locally):

- [x] **AUTH-1** register/login for rider + captain, JWT bearer, role middleware, socket handshake auth,
      seeded admin. Rider token on a captain route → 403; socket without token rejected.
- [x] **CAP-1** captain onboarding with vehicle details + dummy licence upload; unapproved captain is
      blocked from going ONLINE (403) until an admin approves.
- [x] **CAP-2** online toggle; captain emits `captain:location` every 3–5 s; positions kept in memory
      (`live.store`) and flushed to Mongo every 20 s (never one write per ping).
- [x] **MAP-1** address search (Photon, debounced/cached), draggable pins + reverse geocode, OSRM route
      polyline, distance/ETA, and a haversine × 1.3 fallback with an "approximate route" banner.
- [x] **FARE-1** `14.2 km + 27 min → 16700 paise` (unit-tested); client-sent fare is ignored; estimates
      expire in 5 min (TTL); pickups outside the service radius are rejected with `OUT_OF_SERVICE_AREA`.
- [x] **MATCH-1** offers one at a time, nearest-first, 15 s each, radii 2/4/6 km, then `NO_CAPTAIN`
      after 6 km or 3 min; pending-offer lock so a captain holds only one offer.
- [x] **MATCH-2** two rides racing for one free captain: exactly one `ACCEPTED`; the loser gets 409
      (`OFFER_EXPIRED`/`CAPTAIN_BUSY`/`RIDE_CONFLICT`). Proven by `server/test/accept.race.test.js`
      and `scripts/race.js`.
- [x] **RIDE-1** REQUESTED → ACCEPTED → ARRIVED (≤200 m) → STARTED (hashed OTP, max 5 attempts) →
      COMPLETED; every transition idempotent through one `transition()` helper; terminal states frozen.
- [x] **PAY-1** completion writes rider debit, captain 80% credit and platform 20% fee in **one Mongo
      transaction**, integer paise; short wallet becomes a `cashDuePaise` flag.
- [x] **ADM-1** admin console: live map coloured by captain status (2 s polling + `admin:live` socket),
      KPI cards, pricing/surge/cancel-fee settings, captain approve/block.
- [x] **SIM-1** `npm run simulate` spawns 20 seeded captains moving on real OSRM roads, offers accepted
      with p=0.6 after 2–8 s, full arrive/OTP/start/complete auto-pilot.
- [x] **Built-in demo fleet** (`AUTO_SIMULATOR=true`, on in production): the server itself keeps 18
      seeded captains online/roaming, accepts offers through the real dispatch path and drives rides
      ACCEPTED → ARRIVED → STARTED → COMPLETED with live `ride:location` socket updates — the deployed
      demo always has captains and matched rides, without running the simulator script.
- [x] **Rapido-style design system**: Inter variable font, brand/ink tokens, shared UI kit (buttons,
      cards, badges, sheets, modals, stat cards, segmented controls), app shell with account menu +
      **logout**, desktop sidebar and mobile bottom tabs, redesigned rider/captain/admin screens at
      360 px → 1920 px.
- [x] **HIST-1** rider + captain history with pagination, receipts, and captain earnings for today/week
      with a 7-day Recharts bar chart.

Tier 2 — built after Tier 1 passed:

- [x] **RIDE-2** rider cancellation (fee ₹20 only >2 min after ACCEPTED) and captain cancellation
      (raises `cancelRate`, frees the captain).
- [x] **SURGE-1** geohash6-cell surge from the last 5 minutes, capped by the admin setting, shown on
      the estimate (verified live: 2.0× cap reached with demand and no free captains).
- [x] **RATE-1** one rating per side per ride, rider/captain averages updated, rating shown on cards.
- [x] **SHARE-1** public read-only `/track/:token` page polls every 3 s, shows name + bike number +
      live position and returns `stopped:true` the moment the ride ends.

Tier 3 / extras:

- [x] **SOS-1** in-ride SOS button → `POST /rides/:id/sos` (records alert, notifies admin room).
- [x] Rate limiting on auth + booking, helmet, CORS allow-list, mongo-sanitize, central error envelope.
- [x] Mobile-first at 360 px with no horizontal scroll (measured headless at 360 px on every route);
      loading/empty/error states on every data screen; footer disclaimer on every page.
- [ ] **ADM-2** heatmaps / advanced analytics — out of scope for the 90 minutes.
- [ ] Automatic **re-dispatch when a captain cancels** — captain is freed and the ride ends cancelled;
      no automatic re-search.
- [ ] Video walkthrough (3–5 min) and live cloud deployment.
- Out of scope by design: Redis, PWA, real payments, native apps.

## Architecture

The browser is a single React/Vite app with three role-guarded UI trees (`/rider`, `/captain`,
`/admin`) and one public `/track/:token` page. It talks to one Express + Socket.io process over
`/api/v1` REST for commands and over a JWT-authenticated WebSocket for push: `offer:new` to the
captain's `user:<id>` room, `ride:update` to rider/captain, `ride:location` to the ride room
(throttled to one forward per 2 s) and a batched `admin:live` every 2 s.

All ride state changes go through one `transition(rideId, fromStates[], toState, patch)` helper that
does a conditional `findOneAndUpdate` and treats "already in target" as an idempotent success. The two
concurrency-critical paths are protected by Mongo transactions on the Atlas replica set: **accept**
(Offer PENDING→ACCEPTED, Captain ONLINE→ON_TRIP with `currentRideId`, Ride REQUESTED→ACCEPTED) and
**completion** (rider debit + captain credit + platform fee with `balanceAfterPaise`). GPS pings live
in an in-memory `Map` (`realtime/live.store.js`) and are flushed to Mongo every 20 s; dispatch reads
the live Map, never the DB snapshot, for distance ordering. Fares are computed only on the server from
a persisted `Estimate` record, with a 5-minute TTL and a ±20% fare-lock rule at completion. The
simulator is just another API client — it logs in as seeded captains and races real riders for real
offers, which is why the two-riders-one-captain race proof is meaningful.

```
Browser (React + Vite, 3 role UIs)            Simulator (20 captains, REST + socket)
   │ REST /api/v1  +  Socket.io (JWT)                    │
   ▼                                                     ▼
Express + Socket.io  ── services: routing, fare, surge, dispatch, ride, ledger
                     ── live.store: Map<captainId,{lat,lng,ts}> ──flush 20 s──▶ Mongo
                     ── offer timers: setTimeout Map, re-armed from DB on boot
                     ── routing: OSRM + 5 min cache + haversine fallback
   ▼
MongoDB Atlas (replica set: transactions + 2dsphere)
```

## Screenshots (current UI)

| Rider home (mobile) | Live estimate | Live active ride |
|---|---|---|
| ![Rider home mobile](docs/screenshots/ui/live-rider-home.png) | ![Estimate](docs/screenshots/ui/live-estimate.png) | ![Active ride](docs/screenshots/ui/live-active-ride.png) |

| Rider home (desktop) | Live admin console | Captain dashboard |
|---|---|---|
| ![Rider home desktop](docs/screenshots/ui/rider-home-desktop.png) | ![Admin console](docs/screenshots/ui/admin-console-desktop.png) | ![Captain home](docs/screenshots/ui/captain-home-mobile.png) |

| Login | Wallet | Captain earnings |
|---|---|---|
| ![Login](docs/screenshots/ui/login-mobile.png) | ![Wallet](docs/screenshots/ui/rider-wallet-mobile.png) | ![Captain earnings](docs/screenshots/ui/captain-earnings-mobile.png) |

The full set (every screen at 390 px and 1440 px, regenerated by a headless browser test) lives in
[docs/screenshots/ui](docs/screenshots/ui/). Re-run it any time with
`BASE=https://rapido-lite.onrender.com node scripts/ui-screenshots.mjs`.

## Local setup

Prerequisites: **Node ≥ 20**, npm, and a MongoDB **replica set** (transactions are required).
The build was verified on Node 26.11 and a local MongoDB 7.0 replica set.

```bash
git clone https://github.com/klrajput/Rapido-LITE.git
cd rapido-lite
```

**1. Database** — either use Atlas (create a free M0 cluster + user, allow `0.0.0.0/0`) or run a local
replica set with Docker:

```bash
docker run -d --name rapido-mongo -p 27017:27017 mongo:7 --replSet rs0 --bind_ip_all
docker exec rapido-mongo mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"
# MONGO_URI=mongodb://127.0.0.1:27017/rapido-lite?replicaSet=rs0
```

**2. Environment** — the server reads `.env` at the repo root or in `server/`; the client reads
`client/.env`:

```bash
cp .env.example .env                 # set MONGO_URI + JWT_SECRET (PORT defaults to 5050)
cp client/.env.example client/.env   # VITE_API_URL / VITE_SOCKET_URL
```

Local port **5050** is used because macOS AirPlay Receiver owns port 5000. On Render the platform
sets `PORT` itself.

**3. Install, seed, run** (three terminals):

```bash
npm run install:all
npm run seed          # 1 admin, 5 riders, 25 captains (20 approved), 30 completed rides + ledger
npm run dev:server    # http://localhost:5050  (health: /health)
npm run dev:client    # http://localhost:5173
npm run simulate      # optional: 20 captains on real roads (API_URL, COUNT, ACCEPT_P)
```

**4. Verify** — `npm run smoke` (full lifecycle by curl) and `npm run race` (two riders, one captain).

### Test credentials (seeded)

| Role | Email | Password | Notes |
|---|---|---|---|
| Admin | `admin@demo.com` | `Admin@123` | console, settings, approvals |
| Rider | `rider1@demo.com` … `rider5@demo.com` | `Rider@123` | wallets ₹500–₹2000 |
| Captain | `captain1@demo.com` … `captain20@demo.com` | `Captain@123` | approved, around Mathura |
| Captain | `captain21@demo.com` … `captain25@demo.com` | `Captain@123` | **not approved** (test the approval gate) |

## Proof: smoke test and race test

```text
$ API_URL=http://localhost:5050 npm run smoke
health ok · admin/captain/rider login · captain ONLINE · estimate (OSRM) · book ·
ACCEPTED · ARRIVED · STARTED (OTP from rider) · COMPLETED · 3 ledger rows · wallet · history · rating
SMOKE PASSED

$ npm run race
rides: A=6b19271b… B=6b19271b…
| 0 | '…bd1' | 'ACCEPTED'   | '…3c5' |
| 1 | '…bde' | 'NO_CAPTAIN' | null   |
accept calls fulfilled: 1 / 2, accepted rides: 1
RACE PASS: exactly one ride got the captain
```

`server/test/` (node:test) also proves the FARE-1 example, the min-fare/surge-cap rules and the
parallel-accept transaction: `cd server && npm test` → 5 passing.

Simulator-driven end-to-end (20 captains online): booking → offer → socket accept → OTP start →
complete in 72 s on a 1 km trip, ledger and earnings updated.

## API

The full REST table (method, path, auth, body, response) and the Socket.io event table with payloads
live in **[docs/api.md](docs/api.md)**. One JSON example per endpoint/event is in
[docs/fixtures/](docs/fixtures/). Errors always use
`{success:false,error:{code,message,details?}}` with the documented codes.

## Repository map

```
client/            Vite + Tailwind app (apps/rider, apps/captain, apps/admin, map, components, lib, store)
server/            Express + Socket.io API (config, models, middlewares, routes, controllers, services,
                   realtime, scripts/seed.js, test/)
simulator/         20-captain auto-pilot (captains.js)
scripts/           smoke.sh (curl lifecycle), race.js (two-riders-one-captain proof)
docs/              PROJECT, REQUIREMENTS, AGENTS, TECHNICAL_DESIGN, BACKEND_PLAN, FRONTEND_PLAN,
                   INTEGRATION_PLAN, DEPLOYMENT_PLAN, PLUGINS_AND_TOOLS, api.md, fixtures/, explain/
SPEC.md            the frozen contract (models, endpoints, formulas, service signatures, error codes)
PROMPTS.md         the key build prompts in order
Dockerfile         single-service production image (SPA + API + sockets, non-root, /health)
docker-compose.yml local/one-command production stack (MongoDB replica set + app on :8080)
render.yaml        Render blueprint (one Docker web service, health /health)
.github/workflows  ci.yml (tests + build + smoke + race) and seed-atlas.yml (seed Atlas from CI)
docs/DEPLOY.md     deployment runbook: Render+Atlas, Docker/VPS, split Vercel, troubleshooting
```

## Deployment

**Live: https://rapido-lite.onrender.com** — Render (Docker, free plan, Singapore, one instance) +
MongoDB Atlas. The app seeded Atlas itself on first boot (`SEED_ON_BOOT=true`), the CI/CD workflows are
green, and the full acceptance flow was executed against the live URL (see evidence below). Full
runbook: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

| Piece | Value |
|---|---|
| Public URL / API / health | `https://rapido-lite.onrender.com` · `/api/v1` · `/health` |
| Render service | `srv-dccmpgetlv9c73dki5d0` ([dashboard](https://dashboard.render.com/web/srv-dccmpgetlv9c73dki5d0)) |
| Runtime | Docker (`Dockerfile`) — one origin serves SPA + REST + Socket.io |
| Database | MongoDB Atlas replica set (`rapido-lite` database) |
| Map | Leaflet + OpenStreetMap tiles + Nominatim search + OSRM routes (free, no keys); runtime-configurable with `MAP_PROVIDER`, `MAP_TILES_URL`, `GEOCODER`, `OSRM_URL` |
| Secrets | Render env vars (`MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, …); GitHub secrets `RENDER_API_KEY`, `RENDER_SERVICE_ID`, `MONGO_URI` |
| Auto-deploy | `.github/workflows/deploy.yml` triggers a Render deploy on every push to `main` |
| Database reset | `.github/workflows/seed-atlas.yml` (Actions → Seed Atlas database → `seed`) |

### Verified on the live deployment

- `GET /health` → `{"success":true,"data":{"status":"ok","env":"production"}}`
- Login as the seeded admin, register a brand-new rider, load `/`, `/login`, `/admin` (screenshot above)
- `scripts/smoke.sh` against `https://rapido-lite.onrender.com` → **SMOKE PASSED** (estimate → book →
  socket offer → accept → arrived → OTP start → complete → 3 ledger rows → wallet → history → rating)
- `scripts/race.js` against the live URL → **RACE PASS** (two simultaneous rides, one free captain,
  exactly one `ACCEPTED`, the other `NO_CAPTAIN`/409)
- Live UI suite (`scripts/ui-screenshots.mjs`, headless Chrome at 390×844 and 1440×900) passes every
  screen for rider/captain/admin with zero console errors, no horizontal overflow and map tiles loading
- Booking on the live site → built-in fleet accepts, arrives, starts with the OTP and completes the ride
  in under a minute; the rider sees the captain marker move via `ride:location` socket events
- Admin live map on the live site shows the demo fleet on OpenStreetMap tiles, updating every 2 s
- Leaflet tiles + Photon address search / reverse geocoding verified unblocked in the production CSP
  (verified headless: 9/9 tiles loaded, `photon.komoot.io` 200, pickup auto-resolved to a Mathura address)

Deployment artifacts in the repo: `Dockerfile`, `docker-compose.yml`, `render.yaml`, `.dockerignore`,
`.github/workflows/{ci,deploy,seed-atlas}.yml`, `server/scripts/seed-core.js` + `SEED_ON_BOOT`.

### Mapping stack (free / open source — no API keys)

The live app runs entirely on free/open data and services:

| Layer | Service | Notes |
|---|---|---|
| Browser map | **Leaflet** (react-leaflet) | no key, works on any OSM-compatible tile server |
| Map tiles | **OpenStreetMap Germany** raster tiles | clean, keyless, no watermark; automatic fallbacks to OSM France (standard/HOT). `tile.openstreetmap.org` blocks this app with a 403 "Access blocked" tile, so it is not used |
| Address search / reverse geocode | **Nominatim** (`nominatim.openstreetmap.org`) | OSM's official geocoder |
| Routes, distance, ETA | **OSRM** (`router.project-osrm.org`) | called **server-side only**, 5-minute cache by rounded coords + haversine ×1.3 fallback |
| Live captain positions | **Socket.io** (`captain:location` → `ride:location` throttled 2 s) | GPS pings stay in memory, flushed to Mongo only every 20 s |

Everything is runtime-configurable (served by `GET /config.js`, so no client rebuild):

| Variable | Default | Purpose |
|---|---|---|
| `MAP_PROVIDER` | `osm` | `osm` (free stack) or `google` (opt-in, needs a key) |
| `MAP_TILES_URL` | `https://tile.openstreetmap.de/{z}/{x}/{y}.png` | any OSM-compatible tile server (we use OSM Germany) |
| `MAP_TILE_FALLBACKS` | OSM France + OSM France HOT | free tile servers the browser falls back to automatically when tiles are blocked |
| `GEOCODER` | `nominatim` | `nominatim` (default) or `photon` |
| `NOMINATIM_URL` | `https://nominatim.openstreetmap.org` | self-hosted Nominatim works too |
| `GEOCODER_EMAIL` | empty | optional contact email, recommended by the Nominatim policy |
| `OSRM_URL` | `https://router.project-osrm.org` | routing server |

**Usage-policy compliance (public OSM services):** search is debounced (600 ms), cached per query,
hard-limited to ≤1 request/second and reverse geocoding shares the same limiter; if a network blocks the
primary tile server the map automatically rotates to CARTO/OSM-France free tiles (and shows an actionable
notice with retry if all are blocked); routes are cached
server-side for 5 minutes and fall back to an offline haversine estimate; no bulk geocoding, no
prefetching, and Nominatim/OSM attribution is visible in the UI. There are **no paid API keys** and no
Google dependency — Google Maps remains an optional, disabled-by-default provider
(`MAP_PROVIDER=google` + `GOOGLE_MAPS_API_KEY`) with automatic OpenStreetMap fallback if the key fails.

### Redeploy / rollback

```bash
# deploy current main (also happens automatically on push via the deploy workflow)
render deploys create <service-id> --wait      # Render CLI, or click Deploy in the dashboard

# clean demo data on the live database
gh workflow run seed-atlas.yml -f confirm=seed

# rollback: Render dashboard -> Deploys -> pick a previous live deploy -> Redeploy
```

Local alternatives (unchanged): `docker compose up -d --build` for a one-command production stack, or
`npm run build && NODE_ENV=production npm start` for a local single-service demo.

## Known limitations

- The live backend runs on Render's free plan: it sleeps after ~15 minutes idle, so the first request
  after a pause can take 30–60 s (hit `/health` before the demo). Uploaded licence files are on an
  ephemeral filesystem.
- No video recording.
- Offers, timers and live positions are in memory → exactly **one** server instance (Render service is
  pinned to 1); a restart re-arms pending offers from the DB but clears the live map until captains
  ping again.
- Surge uses a 5-minute in-memory request window, so it resets on restart; free-captain counts are
  cell-level estimates, not exact positions.
- Address search and routing depend on public Photon/OSRM services; both have fallbacks (cached
  reverse geocode, haversine × 1.3 at 25 km/h) and the UI shows an "approximate" banner.
- The demo fleet cruises at ~20 m/s so demo rides finish in under a minute (a real bike is slower).
  `AUTO_SIMULATOR=false` disables it if you run the external simulator script instead.
- Cancelling a captain does not automatically re-dispatch the ride (Tier 3).
- Cash rides skip the rider debit by design; the wallet is a mock top-up, never real money.

## Acceptance status

| Item | Result | Evidence |
|---|---|---|
| AUTH-1 | PASS | role-guarded REST 403s, socket JWT handshake, seeded admin |
| CAP-1 | PASS | unapproved captain ONLINE → 403; admin approve → ONLINE works |
| CAP-2 | PASS | simulator/captain emits every 3–5 s, memory store, 20 s Mongo flush |
| MAP-1 | PASS | OSRM estimate on live server; haversine fallback + banner implemented |
| FARE-1 | PASS | unit test 16700 paise; client fare ignored; TTL 5 min; out-of-area 400 |
| MATCH-1 | PASS | radii 2/4/6 km, 15 s offers, declined/skip logic, `NO_CAPTAIN` observed |
| MATCH-2 | PASS | `npm test` parallel-accept test + `npm run race` one winner |
| RIDE-1 | PASS | full lifecycle by curl + simulator; OTP 5-attempt lock, idempotent transitions |
| PAY-1 | PASS | exactly 3 ledger rows in one transaction; wallet/cash-due verified |
| ADM-1 | PASS | live map screenshot (20 captains), KPIs, settings, approvals endpoints |
| SIM-1 | PASS | 20 captains accepted/declined offers and completed a ride end to end |
| HIST-1 | PASS | paginated history + today/week earnings with 7-day chart |
| RIDE-2 | PASS | cancel fee >2 min, captain cancel raises `cancelRate` |
| SURGE-1 | PASS | live 2.0× cap observed; formula unit test 1.5× for 9/3 |
| RATE-1 | PASS | one rating per side (409 on duplicate), averages updated |
| SHARE-1 | PASS | token → live track → `stopped:true` after cancellation |
| Non-functional | PASS | zod everywhere, central error envelope, 360 px no h-scroll, helmet/CORS/rate-limit/sanitize, integer paise, no secrets |
| Deployment | **PASS** | live on Render + Atlas: https://rapido-lite.onrender.com |
| CI/CD | **PASS** | GitHub Actions CI green; deploy workflow auto-deploys on push; seed workflow resets Atlas |
| Video | FAIL | not recorded |
