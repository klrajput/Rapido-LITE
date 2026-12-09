# Deployment runbook

## Live deployment (current)

| | |
|---|---|
| App / API / health | https://rapido-lite.onrender.com · `/api/v1` · `/health` |
| Render service | `srv-dccmpgetlv9c73dki5d0` (Docker, free plan, Singapore, 1 instance) |
| Database | MongoDB Atlas replica set, database `rapido-lite`, seeded on first boot via `SEED_ON_BOOT=true` |
| Auto-deploy | `.github/workflows/deploy.yml` -> Render API on every push to `main` |
| Demo fleet | `AUTO_SIMULATOR=true` — the server keeps 18 seeded captains online and auto-completes matched rides, so the live map is never empty |
| DB reset | `.github/workflows/seed-atlas.yml` (needs repository secret `MONGO_URI`) |

Deployed with the Render CLI (`render services create --runtime docker --repo … --plan free`) and the
Render REST API for environment variables. Operational notes: the free instance sleeps after ~15 min
idle (warm it with `/health`), uploads are ephemeral, and the service must stay at **one** instance
because offer timers and live positions are in memory.

![Live admin console](screenshots/live-admin.png)

## Verified in this repo (production image, not just dev)

![Production single-service admin console](../docs/screenshots/production-admin.png)

The Docker image was built and run with the compose stack (`docker compose up -d --build`), then:

- `GET /health` -> `{"success":true,"data":{"status":"ok","env":"production"}}`
- `GET /` and SPA deep links (`/admin`, `/rider/history`, `/login`) -> `200` with the built React app
- `GET /api/v1/...` and Socket.io through the same origin worked in a real browser (headless Chrome screenshot above)
- `scripts/smoke.sh` -> **SMOKE PASSED** against `http://localhost:8080`
- `scripts/race.js` -> **RACE PASS** (exactly one ride accepted)
- 20-captain simulator connected over Socket.io to the container and completed a ride end to end
- `node --test server/test/` -> 5/5 (fare, surge, min-fare and the parallel-accept transaction)
- GitHub Actions `CI` runs the same sequence on every push (green badge: `README.md`)

The only thing not done *from this machine* is publishing to the public internet, because that needs an
account credential (Render) and outbound MongoDB port 27017 for Atlas seeding. Both have a one-click /
CI path below.


This document is the operational version of `docs/DEPLOYMENT_PLAN.md`. It covers three supported
deployment shapes, the environment variables, the seed step (including the network workaround), the
post-deploy checklist and troubleshooting.

## What gets deployed

One Node process serves **everything** from a single origin:

```
https://<service>/            -> built React SPA (client/dist) with SPA fallback
https://<service>/api/v1/... -> REST API
wss://<service>/socket.io    -> Socket.io (JWT in the handshake)
https://<service>/health     -> health check
https://<server>/uploads/... -> uploaded licence files (ephemeral on Render free)
```

It needs an **external MongoDB replica set** (Atlas or a MongoDB container) because the accept and
completion flows use transactions. Run exactly **one** app instance: offer timers, live captain
positions and the surge window live in memory.

```
 Browser ──HTTPS/WSS──▶ Render (Docker image: Express + Socket.io + built SPA) ──▶ MongoDB Atlas
 Simulator ──REST+socket──▶ same public URL
```

## Option A — Render + Atlas (the exam plan)

### A1. MongoDB Atlas

1. Create a free **M0** cluster (AWS/GCP, any region close to the Render region).
2. Database Access → add a user (`rapido-app`, password).
3. Network Access → add `0.0.0.0/0` (needed for Render and for CI seeding).
4. Copy the connection string and append the database name:
   `mongodb+srv://rapido-app:<pass>@<cluster>.mongodb.net/rapido-lite?retryWrites=true&w=majority`

### A2. Render web service (single instance, Docker)

Blueprint path (recommended):

1. Render dashboard → **New → Blueprint** → connect `klrajput/Rapido-LITE`.
2. Render reads `render.yaml` and creates the `rapido-lite` service (runtime Docker, health `/health`,
   free plan, `autoDeploy: true`).
3. Fill the two `sync: false` variables: `MONGO_URI` (A1) and `CLIENT_URL`
   (`https://<service>.onrender.com`, no trailing slash). `JWT_SECRET` is generated automatically.
4. Deploy. Wait for `/health` to return `{"success":true,...}`.

Manual path (same result): **New → Web Service** → repo → Runtime **Docker** → Dockerfile `./Dockerfile`
→ Health Check Path `/health` → Instance count **1** → add the env vars from the table below.

### A3. Seed Atlas

**Easiest path:** the blueprint sets `SEED_ON_BOOT=true`, so the app seeds Atlas itself on its first boot
(only when the database is empty). Watch the service logs for `[seed:boot] database was empty, seeded:`.
The GitHub workflow below is the manual alternative. Any machine/CI job that can reach Atlas on port 27017 works:

```bash
MONGO_URI='mongodb+srv://…/rapido-lite?retryWrites=true&w=majority' \
JWT_SECRET='any-long-string' \
node server/scripts/seed.js
node server/scripts/verify-seed.mjs     # asserts 1 admin / 5 riders / 25 captains (20 approved) / 30 rides
```

If your network blocks outbound port 27017 (common on campus/home ISPs; it is blocked on the build
machine for this repo), use the GitHub Actions workflow:

1. Repo **Settings → Secrets and variables → Actions** → add secret `MONGO_URI` (the Atlas URI).
2. **Actions → Seed Atlas database → Run workflow**, type `seed`.
3. GitHub's runner seeds Atlas and runs `verify-seed.mjs`. Re-run any time you want a clean demo.

### A4. Post-deploy checklist (from DEPLOYMENT_PLAN.md)

- [ ] `GET https://<service>/health` → `success:true`
- [ ] Register a **new** rider on the live site and log in
- [ ] Admin console shows the live map; with the simulator running it shows 20 captains
- [ ] Full ride on a phone-width browser: estimate → book → accept → arrived → OTP → start → complete
- [ ] `curl -s https://<service>/api/v1/…` CORS/socket handshake succeed from the browser console
- [ ] Simulator against the live backend:
      `API_URL=https://<service> COUNT=20 ACCEPT_P=0.6 npm --prefix simulator start`
- [ ] Race proof against the live backend:
      `API_URL=https://<service> npm run race` → exactly one `ACCEPTED`
- [ ] README live links + test credentials are current

### A5. Keep the demo awake

Render's free tier sleeps after ~15 minutes of inactivity and cold starts in ~30–60 s. Hit
`https://<service>/health` a couple of minutes before the demo; the first request after sleep is slow,
so load the page once before presenting.

## Option B — Docker Compose on any VPS / local machine

```bash
cp .env.example .env                 # set JWT_SECRET (compose ignores MONGO_URI here)
docker compose up -d --build         # mongo:7 replica set + app image on :8080
docker compose exec api node server/scripts/seed.js
# open http://localhost:8080  (API + SPA + sockets on one origin)
```

`docker-compose.yml` starts MongoDB, initiates the `rs0` replica set, waits for a writable primary and
then starts the app container. Data persists in the `mongo-data` volume; `docker compose down -v`
wipes it. To expose it publicly, put Caddy/Nginx/Traefik in front (TLS + WebSocket upgrade) and point
your domain at port 8080.

## Option C — Local production demo (no Docker)

```bash
npm --prefix client run build
NODE_ENV=production PORT=5050 node server/src/server.js   # serves API + SPA on http://localhost:5050
npm run simulate                                          # optional
```

## Environment variables

| Variable | Required | Example / default | Notes |
|---|---|---|---|
| `NODE_ENV` | prod | `production` | production enables combined access logs and hides stack traces |
| `PORT` | platform | Render sets it | server default is `5050` |
| `MONGO_URI` | yes | `mongodb+srv://…/rapido-lite?retryWrites=true&w=majority` | must be a replica set (transactions) |
| `JWT_SECRET` | yes | long random string | `render.yaml` generates one; never commit it |
| `JWT_EXPIRES_IN` | no | `7d` | |
| `CLIENT_URL` | recommended | `https://<service>.onrender.com` | exact origin(s), comma-separated, no trailing slash; only needed for a split SPA/API deploy (same-origin single service does not need CORS) |
| `SERVE_CLIENT` | no | `true` | `false` disables SPA serving (API-only deployment) |
| `AUTO_SIMULATOR` | demo | `true` on Render | built-in fleet: keeps captains online/moving and auto-completes rides (no external simulator) |
| `AUTO_SIMULATOR_COUNT` | demo | `18` | how many demo captains to keep online |
| `AUTO_SIMULATOR_SPEED_MPS` | demo | `20` | demo riding speed (demo rides finish < 1 min) |
| `SEED_ON_BOOT` | demo | `true` on Render | seeds the demo database automatically **only when it is empty** (written by the app itself, so no 27017 egress from your laptop is needed) |
| `MAP_PROVIDER` | no | `auto` | `auto` = Google Maps when a key is set, else Leaflet/OSM; `google` / `leaflet` force one |
| `GOOGLE_MAPS_API_KEY` | optional | `AIza…` | Maps JavaScript API + Geocoding API key; see “Google Maps” below |
| `GOOGLE_MAPS_MAP_ID` | optional | empty | Google mapId for vector maps |
| `OSRM_URL` | no | `https://router.project-osrm.org` | routing backend, cached 5 min |
| `OFFER_TIMEOUT_MS` | no | `15000` | per-captain offer window |
| `DISPATCH_MAX_MS` | no | `180000` | after this a REQUESTED ride becomes NO_CAPTAIN |
| `SERVICE_CENTER` | no | `27.4924,77.6737` | Mathura demo area |
| `SERVICE_RADIUS_M` | no | `25000` | pickup must be inside this radius |
| `SIMULATOR_ENABLED` | demo | `true` | lets simulated captains receive the OTP on their socket (turn off for a real deployment) |
| `GPS_FLUSH_MS` | no | `20000` | live positions → Mongo flush interval |
| `ADMIN_LIVE_MS` | no | `2000` | `admin:live` batch interval |

Client build-time variables (only for a split deployment; the single-service build needs none):

| Variable | Example | Notes |
|---|---|---|
| `VITE_API_URL` | `https://api.example.com/api/v1` | REST base |
| `VITE_SOCKET_URL` | `https://api.example.com` | Socket.io origin |

Simulator variables (run from a laptop, not inside the deploy): `API_URL`, `COUNT`, `ACCEPT_P`.

## Mapping stack (free / open source)

No paid keys are needed. The deployed app uses:

- **Leaflet** + **OpenStreetMap** raster tiles in the browser (`MAP_TILES_URL`)
- **Nominatim** for address search and reverse geocoding (`GEOCODER=nominatim`, `NOMINATIM_URL`)
- **OSRM** for routes/distance/ETA — called from the **server**, cached 5 minutes per rounded coordinate
  pair, with a haversine ×1.3 fallback when OSRM is down (`OSRM_URL`)
- **Socket.io** for live captain movement (`captain:location` → `ride:location`, throttled to 2 s)

Config is runtime (`GET /config.js`), so changing any of these needs only a restart, not a rebuild:

| Variable | Default | Purpose |
|---|---|---|
| `MAP_PROVIDER` | `osm` | `osm` or optional `google` |
| `MAP_TILES_URL` | OSM Germany tiles | clean keyless style (`https://tile.openstreetmap.de/{z}/{x}/{y}.png`); `tile.openstreetmap.org` returns 403 for this app |
| `MAP_TILE_FALLBACKS` | CARTO light + OSM France HOT | free servers tried automatically when the primary tile server is blocked (a notice + retry appears if all fail) |
| `GEOCODER` | `nominatim` | or `photon` |
| `NOMINATIM_URL` | `https://nominatim.openstreetmap.org` | self-hosted Nominatim allowed |
| `GEOCODER_EMAIL` | empty | optional contact email for the Nominatim policy |
| `OSRM_URL` | `https://router.project-osrm.org` | routing backend |

Public-service etiquette implemented in the client/server: 600 ms search debounce, per-query cache,
≤1 geocoder request/second shared by search + reverse geocoding, 5-minute OSRM route cache, no bulk
geocoding, visible OpenStreetMap/Nominatim attribution, and GPS pings never written per-event (the live
map sits in an in-memory Map flushed to MongoDB every 20 s).

Verify: `curl -s https://rapido-lite.onrender.com/config.js` shows the effective provider, tile URL and
geocoder. Optional Google Maps: set `MAP_PROVIDER=google` + `GOOGLE_MAPS_API_KEY` (Maps JavaScript API +
Geocoding API, HTTP-referrer restricted); if the key is rejected the UI automatically falls back to the
free OSM stack.

## Optional split deployment (Vercel frontend + API elsewhere)

The frontend is a static Vite build, so it can live on Vercel while the API runs elsewhere:

1. Deploy the API with `SERVE_CLIENT=false` (Docker/Render) and note its URL.
2. Vercel → New Project → repo → root directory `client`, framework Vite, build `npm run build`,
   output `dist` (`client/vercel.json` rewrites all paths to `/index.html`).
3. Add Vercel env vars `VITE_API_URL=https://<api>/api/v1` and `VITE_SOCKET_URL=https://<api>`.
4. Set `CLIENT_URL=https://<vercel-app>.vercel.app` on the API (comma-separated list is supported) and
   redeploy the API so CORS and the Socket.io handshake accept the Vercel origin.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `MongooseServerSelectionError … ReplicaSetNoPrimary` | Atlas Network Access must include `0.0.0.0/0`; if the *deploy machine* cannot reach 27017 at all, seed from GitHub Actions (A3) or Render shell. |
| `Transaction numbers are only allowed on a replica set` | Point `MONGO_URI` at Atlas or the compose stack, not a standalone `mongod`. |
| Browser console: CORS / socket handshake error | `CLIENT_URL` must match the browser origin **exactly** (scheme + host, no trailing slash). Same-origin single-service deploys need no `CLIENT_URL`. |
| Socket connects then nothing happens | Check the captain socket joined `user:<id>` and the `pendingOfferRideId` lock was cleared on decline/expiry (`GET /admin/live` shows statuses). |
| Offers never arrive in production | `SIMULATOR_ENABLED=true` for demo; make sure the captain is `ONLINE` and approved and last pinged <30 s ago. |
| Render free instance sleeps | Hit `/health` before the demo; one instance only. |
| OSRM returns 429 | The 5-minute route cache handles it; the haversine fallback keeps estimates working (UI shows the approximate banner). |
| Markers invisible | All markers use `divIcon` (default Leaflet marker images break under Vite). |
| `docker build` fails with `~/.docker/buildx … Operation not permitted` | Run with a writable config: `DOCKER_CONFIG=$(pwd)/.docker-config docker build …` (plus `DOCKER_HOST=unix://…` if needed). |
| Local port 5000 already in use | macOS AirPlay Receiver owns 5000; the project uses 5050. |
| Uploads disappear after redeploy | Render's filesystem is ephemeral; licence files are demo-only (stored in `server/uploads`). |
| Host tools (tests/seed) cannot resolve the compose Mongo member host `mongo` | The compose replica set advertises `mongo:27017`, which only resolves inside the Docker network. From the host append `&directConnection=true` to `MONGO_URI` (or run `docker compose exec api …`). CI and Render are unaffected. |

## Rollback

Render keeps previous deploys: Dashboard → service → **Deploys** → pick the last healthy deploy →
**Redeploy**. The database is independent of deploys; re-run the seed workflow for a clean demo state.
