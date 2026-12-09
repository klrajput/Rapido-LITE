# REQUIREMENTS — acceptance tests and non-functional bar

ID Acceptance test
AUTH-1 Rider and captain can register and log in. A rider
token on a captain route returns 403. A socket
without a valid token is rejected. Admin is seeded.
CAP-1 Captain submits vehicle details and a dummy
licence file. An unapproved captain cannot go
ONLINE (403). Admin approval enables it.
CAP-2 Online toggle starts location emits every 3 to 5 s.
Server keeps positions in memory and writes
Mongo at most every 15 to 30 s or on status
change.
MAP-1 Address search, draggable pins, route polyline,
distance and ETA. If OSRM is down, fall back to
haversine x 1.3 at 25 km/h with an approximate
banner.
FARE-1 14.2 km and 27 min with default settings gives 167
rupees (16700 paise). Client-sent fare is ignored.
Estimate expires in 5 min. Pickup outside the
service area is blocked.
MATCH-1 Offers go one at a time, nearest first, 15 s each.
Radius goes 2, 4, 6 km. After all radii or 3 min the
ride becomes NO_CAPTAIN.
MATCH-2 Two rides and one free captain at the same instant:
exactly one ride ACCEPTED. Accept after expiry
returns 409 OFFER_EXPIRED.
Non-functional (production-grade list from the PDF)
zod validation on every API body, and client-side validation on every form.
One central error middleware, consistent JSON error shape, no stack traces in
responses.
Loading, empty, error and success states on every data screen.
Works at 360 px width with no horizontal scroll.
helmet, CORS, rate limit on auth and booking, mongo-sanitize, authorisation checked
on the server for every protected endpoint.
bcrypt passwords, JWT, no secrets in git, complete .env.example.
ESLint and Prettier configured.
ID Acceptance test
RIDE-1 REQUESTED, ACCEPTED, ARRIVED (within 200 m),
STARTED (correct OTP, max 5 tries), COMPLETED.
Repeating a call is idempotent. Terminal states
never change.
PAY-1 Completion writes rider debit, captain credit (80
percent) and platform fee (20 percent) in one
transaction, in paise. Wallet too low means cash-
due flag on the rider.
ADM-1 Live map with captains by status and active rides
every 2 s, KPI cards, pricing/surge/share settings,
captain approve and block.
SIM-1 One command spawns 20 captains moving on real
roads, accepting with probability 0.6 after 2 to 8 s.
HIST-1 Rider and captain ride history. Captain earnings for
today and this week with a chart.
RIDE-2 Rider cancel fee of 20 rupees only if more than 2
min after ACCEPTED. Captain cancel raises
cancelRate.
SURGE-1 Surge per geohash6 cell from the last 5 min,
capped by admin setting, shown on the estimate.
RATE-1 Each side rates once per ride. Captain average
shows on the offer card.
SHARE-1 Public link shows name, bike number and live
position, and stops working when the ride ends.
Spec points to settle now (they will come up in the viva)
The PDF example says 9 requests and 3 free captains gives 1.6x. The PDF formula
gives 1 + 0.25 x (9/3 - 1) = 1.5x. Implement the formula, and say so in the README.
The PDF lets the rider cancel only in REQUESTED or ACCEPTED, and the captain only
in ACCEPTED or ARRIVED. Nobody can cancel once STARTED. Keep that.
Money is integer paise everywhere. Convert to rupees only for display.
