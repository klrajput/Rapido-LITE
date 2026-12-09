# PROMPTS.md — key prompts in build order

The 90-minute build used one orchestrator session plus four parallel slice sessions. These are the
important prompts in the order they were used (credentials and the Mongo URI are redacted).

## 1. Orchestrator kickoff (final master prompt)
> ROLE: You are the ORCHESTRATOR of a multi-agent build of Rapido-lite (W3Grads PS05)... Inputs:
> GITHUB_REPO_URL=..., MONGO_URI=..., TEAMMATE_SLICES=... Read SPEC.md and docs/ once; they are the
> contract. Phase 0 scaffold, Phase 1 parallel slice agents, Phase 2 merge + smoke + race, Phase 3
> deploy, Phase 4 README/PROMPTS/api status table. Never trust a client fare, never write every GPS
> ping to Mongo, integer paise only, no secrets in git.

## 2. Recover the contract from the planning pack
> The repo is empty except README.md: there is no SPEC.md and no docs/. The 90-minute build plan PDF is
> in the workspace. Extract SPEC.md and docs/*.md from it, keep the exact model fields, endpoints,
> service signatures, formulas, error codes and AGENTS.md file ownership, then scaffold against them.

## 3. Scaffold the monorepo (Phase 0)
> Scaffold rapido-lite/ per SPEC: client (Vite + Tailwind), server (Express + Socket.io + Mongoose),
> simulator/, eslint + prettier, .env.example with every variable. Add all Mongoose models and indexes,
> bcrypt/JWT auth, role middleware, socket auth, central error middleware, zod validators, helmet, cors,
> rate limits, settings and admin routes, seed.js, and stub services with the exact SPEC signatures.
> Never edit package.json from a slice session; the lead installs everything at scaffold time.

## 4. Database blocker
> Atlas rejects this machine: public IP 45.127.227.223 is not in the cluster's IP access list
> (ReplicaSetNoPrimary / server selection timeout). Add it to Atlas Network Access (0.0.0.0/0 for the
> exam) and I retry the seed immediately. (The laptop network also blocks outbound 27017, so local
> verification moved to a Docker replica set with the same transaction semantics.)

## 5. Slice B — dispatch and simulator
> You own only dispatch.service.js, captain.handlers.js, live.store.js, simulator/ and
> test/accept.race.test.js. Implement 2/4/6 km radii, 15 s offer timers, nearest-first, pending-offer
> lock, NO_CAPTAIN after 6 km or 3 min, atomic accept in one Mongo transaction (Offer -> ACCEPTED,
> Captain -> ON_TRIP, Ride -> ACCEPTED, else 409), OTP emitted to the rider only, re-arm timers on boot,
> and a 20-captain simulator that walks OSRM routes at 8 m/s and accepts with p=0.6 after 2-8 s.
> Add the parallel-accept test: two rides, one free captain, exactly one success and one 409.

## 6. Slice C — ride, money, surge, share
> You own the routing/fare/surge/ride/ledger services plus the fares/rides/wallet/track routes,
> controllers and validators. OSRM with a 5 minute cache and haversine x1.3 fallback; fare formula with
> integer paise such that 14.2 km and 27 min is exactly 16700 paise; one transition() helper for the
> state machine; OTP hashed with 5 attempts; cancel rules and the 20 rupee fee only >2 min after
> ACCEPTED; one ledger transaction with rider debit, captain 80% credit and platform 20% fee; surge per
> geohash6 cell capped by settings; rating one per side; share token nanoid(24) that dies with the ride.
> Never trust a client-sent fare.

## 7. Slice D — rider app
> You own client/src/apps/rider/, client/src/map/ and shared components. Build Home (map, search,
> geohash6 nearby dots, geolocate), Estimate (draggable pins, route polyline, fare breakdown, surge
> badge, approximate banner, Book), ActiveRide (status timeline, searching pulses, OTP, gliding marker,
> cancel fee warning, share, SOS, receipt + rating), History and Wallet. Loading/empty/error states at
> 360 px, footer disclaimer on every page, money always printed from integer paise.

## 8. Slice E — captain and admin
> You own client/src/apps/captain/ and client/src/apps/admin/. Build the online toggle blocked while
> unapproved, the full-screen offer card with a server-authoritative countdown ring, arrive/OTP
> start/complete flow, earnings with a Recharts bar chart, and the admin console: live map coloured by
> captain status polling every 2 s, KPI cards, pricing/surge form in paise, approvals table.
> Import shared components read-only; never edit another slice's files.

## 9. Merge in the integration order
> Merge in the order in docs/INTEGRATION_PLAN.md: scaffold (done), then C, then B, then D and E. Review
> each PR diff against docs/AGENTS.md ownership, merge to main with a conventional message, and keep
> one commit per merged slice. No force-push, no squashing another person's commits.

## 10. Integration fixes only
> Run scripts/smoke.sh and scripts/race.js against the running backend. Fix integration bugs with the
> smallest possible diff, on main. Wire dispatch into POST /rides and ride:update / ride:location
> socket emits; check CORS, the socket handshake and that money stays integer paise.

## 11. Seed verification
> Run seed.js and assert: 1 admin, 5 riders (wallets 500-2000 rupees), 25 captains (20 approved) around
> SERVICE_CENTER, settings exactly base 20 / perKm 8 / perMin 1.25 / minFare 30 / captainShare 80 /
> surgeCap 2.0 / cancelFee 20 in paise, 30 completed rides with 3 ledger rows each. Print the counts.

## 12. Race proof
> Put only one captain ONLINE. Log in two riders. Fire POST /rides for both in the same tick with
> Promise.all, wait 20 s, then print each ride status and the captain assignment. Pass condition:
> exactly one ride ACCEPTED and the other never shares that captain. Record it for the video.

## 13. Tier 2 after Tier 1 passes
> Only after the full Tier 1 lifecycle passes: RIDE-2 cancellation and fees, SURGE-1 geohash surge
> shown on the estimate, RATE-1 one rating per side with the captain average on the offer card, and
> SHARE-1 a public /track/:token page that stops when the ride ends.

## 14. Deployment
> Deploy per docs/DEPLOYMENT_PLAN.md: Atlas seed, Render web service rooted at server/ (Node 20, start
> node src/server.js, health check /health, one instance), Vercel client rooted at client/ with the
> SPA rewrite, then CLIENT_URL = exact Vercel origin, VITE_API_URL/VITE_SOCKET_URL = Render origin, and
> run the simulator against the live API. If deployment fails twice, finish the local setup README and
> report the exact error.

## 15. Documentation close-out
> Finish README with the exam template (team table, live links, stack, honest feature checklist,
> architecture paragraph, local setup, test credentials, API table, known limitations), .env.example
> with one-line comments, PROMPTS.md with the key prompts in order, docs/api.md with the REST and
> socket tables, and a final status table of every P0 item with PASS or FAIL.

## 16. Commit authorship rule
> Use the git identity already configured on this machine. Never set or change user.name or user.email,
> never author commits as anyone else, never add Co-authored-by trailers. Conventional commit messages,
> one commit per working step, push often.

## 17. Design overhaul prompt
> Redesign the whole frontend to look like a real Rapido-style ride-hailing app. Build a design system
> (Inter variable font, brand yellow #FFD400 / ink #0C0C0C tokens, rounded cards, soft shadows) with a
> shared UI kit (Button, Card, Badge, Field, Segmented, Sheet, Modal, StatCard, AvatarMenu), an app shell
> with a sticky header, account menu with Log out, desktop sidebar and mobile bottom tabs. Redesign
> login/register, rider home/estimate/active-ride/history/wallet, captain home/active-ride/onboarding/
> earnings and the admin ops console. Keep every existing behaviour and make it look great at 360 px and
> 1920 px.

## 18. Parallel page redesign prompts
> Split the redesign into three parallel slices: (a) rider Estimate/ActiveRide/History/Wallet,
> (b) captain Home/ActiveRide/Onboarding/Earnings, (c) admin Console + LiveMap/Kpis/SettingsForm/
> Approvals. Each slice may only edit its own app folder, must import the shared UI kit read-only, must
> keep all socket/API/state logic, and must verify with a production Vite build before reporting.

## 19. "Captains never show / no rider found" fix
> The demo fleet must never be empty: add a built-in `AUTO_SIMULATOR` service that keeps 18 seeded
> captains online and roaming inside the service area, accepts pending offers through the real dispatch
> transaction, drives the ride to the pickup, starts it with the cached OTP and completes it while
> emitting `ride:location` to the rider. Also make the nearby endpoint count fresh DB positions before
> the first GPS flush, bias Nominatim searches to the Mathura viewbox, allow the Photon fallback in the
> CSP, and add one-tap popular places so every demo address resolves.

## 20. Map 403 / alignment fix
> The map shows a 403 "Access blocked" tile from tile.openstreetmap.org and sits under the sheet.
> Switch the default to a clean keyless tile server (OSM Germany), keep free OSM-France fallbacks that
> rotate automatically on tile errors, show a retry notice only when every provider fails, and fix the
> layout so the map exactly fills the space between the app bar and the mobile bottom tabs with the
> attribution visible.
