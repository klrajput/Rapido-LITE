# BACKEND PLAN — folder layout, build order, seed and simulator specs

Folder layout
server/
  scripts/seed.js
  src/
    app.js server.js config/env.js
    models/ routes/ controllers/ validators/ middlewares/ (auth, role, error, 
rateLimit)
    services/ routing fare surge dispatch ride ledger
    realtime/ index.js (auth, rooms) captain.handlers.js rider.handlers.js 
admin.handlers.js live.store.js
    utils/ (geo.js haversine and geohash, money.js, asyncHandler.js)
  test/ accept.race.test.js (node:test)
simulator/captains.js
Build order with time boxes (lead, min 0 to 10, then each owner)
1. Lead, min 0 to 10: scaffold, env config, models, auth, middlewares, error shape, socket
auth, settings, seed, stub services that return fixed shapes. Push to main.
2. C, min 10 to 35: routing.service (OSRM with 5-minute cache by rounded coordinates,
geometries=geojson, haversine fallback), fare.service, surge.service, ride.service with
transition(), OTP, cancel, ledger.service, wallet routes, history, earnings, ratings, share
and track.
3. B, min 10 to 40: live.store, captain location handler, startDispatch, acceptOffer, timers,
decline and offline handling, simulator with auto-pilot, parallel-accept test.
4. Lead, min 40 to 55: merge B and C, wire dispatch into POST /rides, wire ride:update
and ride:location emits, admin live and stats, smoke test by curl.
Seed spec. 1 admin (admin@demo.com / Admin@123). 5 riders (rider1 to rider5 at
demo.com, Rider@123, wallets 500 to 2000 rupees). 25 captains (captain1 to captain25 at
demo.com, Captain@123), 20 approved, around SERVICE_CENTER, isSimulated true. 30
completed rides with ledger rows. Settings: base 20, perKm 8, perMin 1.25, minFare 30,
captainSharePct 80, surgeCap 2.0, cancelFee 20, all stored as paise.
Simulator spec. Logs in as the approved seeded captains, PATCH status ONLINE,
connects the socket, picks random start and end points around SERVICE_CENTER,
fetches an OSRM route and walks the polyline at about 8 m/s, emitting captain:location
every 3 s. On offer:new, accept with probability 0.6 after 2 to 8 s, else decline. After
accepting, drive to the pickup, call arrived when within 200 m, wait about 3 s, start with
the OTP received on ride:update (simulated captains only), drive to the drop, complete,
then roam again. Config by env: API_URL, COUNT=20, ACCEPT_P=0.6.
Tests. One test only: fire acceptOffer for two different rides at the same captain in
parallel and assert exactly one resolves and the other throws a 409. Plus a fare unit check:
14.2 km and 27 min returns 16700 paise.
