# Rapido-lite (W3Grads PS05) 🛺

Bike-taxi booking demo with **rider, captain and admin apps**, an atomic dispatch engine, geohash6
surge, integer-paise ledger and a 20-captain simulator. One repo, one Express + Socket.io process,
MongoDB Atlas-compatible replica set, React (Vite) + Tailwind frontend.

[![CI](https://github.com/Kartikm-hub/rapido-lite/actions/workflows/ci.yml/badge.svg)](https://github.com/Kartikm-hub/rapido-lite/actions/workflows/ci.yml)

> **Academic project. No real rides, payments or drivers.**

| | |
|---|---|
| Repo | https://github.com/Kartikm-hub/rapido-lite |
| Local frontend | http://localhost:5173 (`npm run dev:client`) |
| Local API | http://localhost:5050/api/v1 (`npm run dev:server`) |
| Live links | **Not deployed** — see [Deployment status](#deployment-status). Local setup is verified end to end. |
| Video | **Not recorded** (see [Known limitations](#known-limitations)) |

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
- **Client**: React 18 + Vite, Tailwind CSS, Zustand, react-leaflet/Leaflet, socket.io-client, axios,
  framer-motion, recharts, react-hot-toast, lucide-react, zod.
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

## Screenshots

| Rider home (360–390 px) | Captain home | Admin live map |
|---|---|---|
| ![Rider home](docs/screenshots/rider-home.png) | ![Captain home](docs/screenshots/captain-home.png) | ![Admin live map](docs/screenshots/admin-live.png) |

## Local setup

Prerequisites: **Node ≥ 20**, npm, and a MongoDB **replica set** (transactions are required).
The build was verified on Node 26.11 and a local MongoDB 7.0 replica set.

```bash
git clone https://github.com/Kartikm-hub/rapido-lite.git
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

The repo is **deployment-ready**: one Docker image serves the built React SPA, `/api/v1` and Socket.io
from a single origin, with a Render blueprint, a Docker Compose stack, a CI pipeline and a seed
workflow. Full runbook: **[docs/DEPLOY.md](docs/DEPLOY.md)**.

| Artifact | What it does |
|---|---|
| `Dockerfile` | multi-stage: build Vite client -> production-only server deps -> single Node image (`/health` healthcheck, non-root) |
| `docker-compose.yml` | one command: MongoDB 7 replica set (transactions) + app on http://localhost:8080 |
| `render.yaml` | Render blueprint: one Docker web service, health `/health`, generated `JWT_SECRET`, `autoDeploy` |
| `.github/workflows/ci.yml` | installs, inits an rs0 Mongo service, runs server lint + unit/concurrency tests, builds the client, seeds, boots the production server, runs `scripts/smoke.sh` and `scripts/race.js` |
| `.github/workflows/seed-atlas.yml` | seeds Atlas from a GitHub runner (workaround for networks that block outbound MongoDB port 27017) |
| `client/vercel.json` | optional split deploy: static SPA with an `/index.html` rewrite |

### One-click cloud deploy

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Kartikm-hub/rapido-lite)

The blueprint asks for `MONGO_URI` (Atlas) and `CLIENT_URL` (the Render URL) and generates
`JWT_SECRET`. Seed Atlas once with the **Seed Atlas database** workflow, then the live URL serves the
SPA, `/api/v1`, Socket.io and `/health`. Optional auto-deploy: put a Render deploy hook in the
`RENDER_DEPLOY_HOOK_URL` repository secret and `.github/workflows/deploy.yml` triggers it on every push.

### Quick deploy

```bash
# Render + Atlas (exam plan): import render.yaml, set MONGO_URI + CLIENT_URL, then seed Atlas
# (locally or via the "Seed Atlas database" workflow). Details: docs/DEPLOY.md#option-a.

# Any VPS / local box with Docker:
cp .env.example .env            # set JWT_SECRET
docker compose up -d --build
docker compose exec api node server/scripts/seed.js
# -> http://localhost:8080  (SPA + API + sockets, one origin)

# Local production demo without Docker:
npm --prefix client run build && NODE_ENV=production npm start   # http://localhost:5050
```

### Why the public live link is not up from this build machine

Verified blockers in this environment, not code problems:

1. **Atlas egress blocked** — DNS resolves the cluster, but TCP/27017 times out from this network for
   all three replica-set nodes (`ReplicaSetNoPrimary`), even with `0.0.0.0/0` in Atlas Network Access.
   That is why seeding runs through the `seed-atlas.yml` GitHub workflow or any machine with 27017 open.
2. **No Render credentials on the machine** — `render` CLI absent and no `RENDER_API_KEY`; the service
   is created from `render.yaml` in the Render dashboard (one click + two env vars).
3. **Vercel CLI is authenticated to a third-party account** (`vercel whoami` -> `dhruvbhadhotiya`), not
   the repo owner, so the optional split frontend deploy was not pushed to that account.

Everything else was verified locally in **production mode**: the single image serves the SPA at `/`,
deep links (`/rider/history` -> 200), the JSON API, `/health`, and `scripts/smoke.sh`/`scripts/race.js`
pass against it (`docs/DEPLOY.md` has the checklist).

## Known limitations

- Not deployed (reasons above) and no video recording; the README ships a verified local setup instead.
- Offers, timers and live positions are in memory → exactly **one** server instance and a restart
  re-arms pending offers from the DB but clears the live map until captains ping again.
- Surge uses a 5-minute in-memory request window, so it resets on restart; free-captain counts are
  cell-level estimates, not exact positions.
- Address search and routing depend on public Photon/OSRM services; both have fallbacks (cached
  reverse geocode, haversine × 1.3 at 25 km/h) and the UI shows an "approximate" banner.
- The simulator walks OSRM geometry at ~8 m/s as specified, so long trips take real minutes to
  complete; the verification used a 1 km trip (72 s).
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
| Deployment | FAIL | no Render credentials; Atlas egress blocked; Vercel CLI is a third-party account |
| Video | FAIL | not recorded |
