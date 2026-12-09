# INTEGRATION PLAN — contracts first, merge order, smoke and race scripts

Contracts first. The lead commits docs/fixtures/ with one example JSON per endpoint
and per socket event, matching SPEC.md. The frontend agents build against those
shapes, and the stub controllers return them, so nobody waits for anybody.
Merge order
1. Lead scaffold to main (min 10).
2. C then B into main as PRs (the lead reviews and merges, min 40 to 45).
3. D and E into main (min 50 to 55).
4. Lead integration fixes only, on main or fix/ branches.
Smoke test script (scripts/smoke.sh, curl)
1. Log in as admin, approve a captain.
2. Log in as a captain, go ONLINE, send a location over the socket (or let the simulator do
it).
3. Log in as a rider, POST /fares/estimate, check the fare, then POST /rides.
4. Watch the offer arrive, accept, then arrived, start with the OTP, complete.
5. Check three ledger rows and the wallet balances.
6. Rate both ways, then GET history.
Race proof script (scripts/race.js). Put only one captain ONLINE. Log in two riders. Fire
POST /rides for both in the same tick with Promise.all, wait 20 s, then print each ride status
and the captain assignment. Pass condition: exactly one ride ACCEPTED, and the other
ride never shares that captain. Record this in the video.
Common failures and fixes
Transaction error about replica sets: use Atlas, not a local standalone Mongo.
CORS or socket handshake blocked: CLIENT_URL must match the Vercel origin
exactly, with no trailing slash, and Socket.io needs the same cors config.
Markers invisible: use divIcon.
OSRM 429: confirm the 5-minute route cache is working, and rely on the haversine
fallback.
Offers never arrive: check that the captain joined user:ID and that the pending-offer
lock is cleared on decline and expiry.
Render sleeps after inactivity: hit /health a few minutes before the demo.
