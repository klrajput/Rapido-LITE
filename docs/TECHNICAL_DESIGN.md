# TECHNICAL DESIGN — architecture, dispatch, pricing, ledger, security

Architecture
Browser (React + Vite, three role UIs)
  |-- REST /api/v1 ---------------+
  |-- Socket.io (JWT in handshake)+
                                  v
Express + Socket.io (ONE process)
  services: fare, surge, dispatch, ride, ledger, routing
  live.store: in-memory Map of captain positions --flush every 20 s--> Mongo 
captains.location
  offer timers: setTimeout Map, rebuilt from DB on boot
  routing: OSRM public server + cache + haversine fallback
MongoDB Atlas (replica set: transactions + 2dsphere)
Simulator (separate Node script): logs in as seeded captains, uses the same 
REST + socket API
Socket rooms. Every socket joins user:ID after auth. A rider also joins ride:ID for their
active ride. Admin sockets join admin. The shared trip page does not use sockets: GET
/api/v1/track/:token is polled every 3 s, which is simpler and safe for a public page.
Extra endpoints beyond the PDF table (needed by the screens)
GET /auth/me, GET /rides (history, paginated), GET /rides/active
GET /captains/nearby?lat&lng returns captain counts per geohash6 cell, snapped to
cell centres, never exact positions
GET /captains/me/earnings returns today, week, per-ride rows
GET /track/:token (public, read-only), POST /rides/:id/sos (P2)
Collections and indexes
users: name, phone, email (unique), passwordHash, role, rating {avg, count}, isActive,
walletPaise, cashDuePaise, isSimulated.
captains: userId, vehicle {number, model, colour}, docs[], approved, status, location
(2dsphere Point), lastSeenAt, currentRideId, pendingOfferRideId, stats {cancelRate,
totalRides}. Index on {status, approved}.
rides: riderId, captainId, pickup and drop {address, point}, route {geometry,
distanceM, durationS}, status, otpHash, otpAttempts, fare {base, distance, time,
surge, total} in paise, estimatedKm, actualDistanceM, paymentMethod, cancelledBy,
cancelReason, share {token, expiresAt}, timestamps per status. Indexes on {riderId,
createdAt}, {captainId, createdAt}, {status}.
offers: rideId, captainId, status, sentAt, expiresAt. Unique index on {rideId, captainId}.
estimates: riderId, pickup, drop, route, fare, surge, expiresAt with a TTL index.
transactions: userId, type, direction, amountPaise, balanceAfterPaise, rideId. Index on
{userId, createdAt}.
settings (single document): baseFare, perKm, perMin, minFare, captainSharePct,
surgeCap, cancelFee, service polygon or radius.
ratings: rideId, from, to, stars, comment. Unique index on {rideId, from}.
Ride state machine. All changes go through one helper: transition(rideId, fromStates[],
toState, patch) using findOneAndUpdate with a status filter. If it returns null, read the
ride: if it is already in toState, return it (idempotent success), otherwise throw 409
RIDE_CONFLICT.
From To Who Guard
REQUESTED ACCEPTED Captain Pending offer for this captain not
expired, captain free, one transaction
REQUESTED NO_CAPTAIN System All radii used or 3 min passed
REQUESTED,
ACCEPTED
CANCELLED Rider Fee only if more than 2 min after
ACCEPTED
ACCEPTED,
ARRIVED
CANCELLED Captain Raises cancelRate, frees captain
Dispatch algorithm (startDispatch)
1. For radius in 2000, 4000, 6000 metres: get candidates with $geoNear on captains
(approved, ONLINE, currentRideId null, pendingOfferRideId null, lastSeenAt within 30
s), then replace each position with the live.store position and sort by distance.
2. Drop captains who already declined this ride.
3. For the nearest candidate, lock them: Captain.findOneAndUpdate({_id, status
ONLINE, currentRideId null, pendingOfferRideId null}, {pendingOfferRideId: rideId}).
If it returns null, try the next candidate. This lock is what keeps a captain to one offer
at a time.
4. Create the Offer (PENDING, expiresAt now + 15 s), emit offer:new, and start a server
timer for 15 s.
5. On timer, decline, or captain going offline: mark the Offer EXPIRED or DECLINED,
clear pendingOfferRideId, continue with the next candidate.
6. When a radius has no candidates left, widen. After 6 km or 3 min since booking, move
the ride to NO_CAPTAIN and emit ride:update.
7. On server boot, re-arm timers for PENDING offers from the database.
Atomic accept (acceptOffer)
Inside session.withTransaction: (a) Offer.findOneAndUpdate({rideId, captainId, status
PENDING, expiresAt greater than now}, {status ACCEPTED}); null means 409
OFFER_EXPIRED. (b) Captain.findOneAndUpdate({_id, status ONLINE, currentRideId
null}, {status ON_TRIP, currentRideId, pendingOfferRideId null}); null means 409
CAPTAIN_BUSY. (c) Ride.findOneAndUpdate({_id, status REQUESTED, captainId null},
{status ACCEPTED, captainId, acceptedAt}); null means 409 RIDE_CONFLICT. Any failure
aborts all three. After commit, clear the timer, generate the OTP, store only its hash, and
emit ride:update with the OTP to the rider only.
Location pipeline. captain:location goes into live.store with a timestamp. Only a captain
can emit their own location, and events are rate-limited. If the captain has an active ride,
forward ride:location to the rider at most once per 2 s. A job every 20 s writes the stored
From To Who Guard
ACCEPTED ARRIVED Captain Within 200 m of pickup
ARRIVED STARTED Captain Correct OTP, max 5 attempts, then
OTP_LOCKED
STARTED COMPLETED Captain Fare finalised and charged in one
transaction
positions to Mongo. A job every 2 s emits admin:live. If a captain has been silent for 30 s on
an active ride, the rider UI shows signal lost with the last position.
Pricing
fare = max(minFare, round((base + perKm x km + perMin x min) x surge)) in paise.
surge = clamp(1 + 0.25 x (openRequests / max(freeCaptains, 1) - 1), 1.0, surgeCap) per
geohash6 cell. Open requests come from an in-memory list of {cell, timestamp} for the
last 5 min. Free captains come from live.store.
fare lock: if |actualKm - estKm| / estKm is at most 0.20 keep the estimated fare,
otherwise recompute with actual km and minutes.
Split: captain = fare x captainSharePct / 100, platform = fare - captain.
Ledger. At completion, in one transaction: rider debit (RIDE_PAYMENT), captain credit
(CAPTAIN_EARNING), platform fee row (PLATFORM_FEE), each with balanceAfter. Use
$inc on walletPaise and read the new value. If the rider wallet is too low, skip the debit, set
cashDuePaise and flag the account. Cash rides skip the rider debit and only record the
captain earning and platform fee. Cancel fee rows use CANCEL_FEE.
Error codes. VALIDATION_ERROR (400), UNAUTHENTICATED (401), FORBIDDEN (403),
NOT_FOUND (404), OFFER_EXPIRED, CAPTAIN_BUSY, RIDE_CONFLICT,
ESTIMATE_EXPIRED (409), INVALID_OTP (400), OTP_LOCKED (409),
OUT_OF_SERVICE_AREA (400), RATE_LIMITED (429), INTERNAL (500).
Security. Server recomputes fares from the estimate record, never from client input.
Validate lat and lng ranges and the service area. Share tokens are random (nanoid 24),
expire when the ride ends, and expose only name, bike number and position. OTP is
hashed, sent only to the rider socket, and for simulated captains only when
SIMULATOR_ENABLED is true (the simulator cannot read the rider screen).
