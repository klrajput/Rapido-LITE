# API reference — `rapido-lite` v1

Base URL: `/api/v1` (local `http://localhost:5000/api/v1`). Auth: `Authorization: Bearer <JWT>`.
Every response uses the envelope `{success:true,data}` or `{success:false,error:{code,message,details?}}`.
All money fields are **integer paise** (`16700` = ₹167). A JSON example for every row lives in
`docs/fixtures/`.

## REST

| Method | Path | Auth | Body / query | Returns |
|---|---|---|---|---|
| POST | `/auth/register` | – | `{name,email,password,phone?,role?}` | `{token,user}` |
| POST | `/auth/login` | – | `{email,password}` | `{token,user,captain?}` |
| GET | `/auth/me` | any | – | `{user,captain?}` |
| POST | `/captains/onboard` | CAPTAIN | multipart: `vehicle` JSON + `docs[]` licence file | `{captain,message}` |
| GET | `/captains/me` | CAPTAIN | – | `{captain,user}` |
| PATCH | `/captains/me/status` | CAPTAIN | `{status:'ONLINE'\|'OFFLINE'}` | `{status,approved}` (403 if unapproved) |
| GET | `/captains/me/earnings` | CAPTAIN | – | `{todayPaise,weekPaise,perRide[],days[],rating}` |
| GET | `/captains/nearby` | – | `?lat&lng&radiusM` | `{cells[],freeCount}` geohash6 cell counts only |
| POST | `/fares/estimate` | RIDER | `{pickup:{address,lat,lng},drop:{...},paymentMethod?}` | `{route,distanceM,durationS,fare,surge,estimateId,routingSource}` |
| POST | `/rides` | RIDER | `{estimateId,paymentMethod}` (client fare always ignored) | ride |
| GET | `/rides/active` | RIDER/CAPTAIN | – | active ride or `null` |
| GET | `/rides` | RIDER/CAPTAIN | `?page&limit` | `{items[],page,limit,total,hasMore}` |
| GET | `/rides/:id` | rider/captain/admin | – | ride (+`otp` only to the rider, and to simulated captains) |
| POST | `/rides/:id/cancel` | rider/captain | `{reason?}` | ride (rider fee only >2 min after ACCEPTED) |
| POST | `/rides/:id/accept` | CAPTAIN | – | `{rideId,status:'ACCEPTED'}` (409 `OFFER_EXPIRED`/`CAPTAIN_BUSY`/`RIDE_CONFLICT`) |
| POST | `/rides/:id/arrived` | CAPTAIN | – | ride (`ACCEPTED→ARRIVED`, within 200 m) |
| POST | `/rides/:id/start` | CAPTAIN | `{otp}` | ride (`ARRIVED→STARTED`, max 5 attempts) |
| POST | `/rides/:id/complete` | CAPTAIN | – | ride (`STARTED→COMPLETED` + ledger) |
| POST | `/rides/:id/rating` | rider/captain | `{stars:1..5,comment?}` | `{rating,targetRating}` (one per side per ride) |
| POST | `/rides/:id/share` | RIDER | – | `{token,url,expiresAt}` |
| POST | `/rides/:id/sos` | RIDER | `{lat?,lng?}` | `{received:true}` (P2) |
| GET | `/track/:token` | public | – | `{captainName,vehicleNumber,status,position,stopped}` |
| GET | `/wallet` | any | – | `{walletPaise,cashDuePaise,user}` |
| POST | `/wallet/topup` | any | `{amountPaise}` | `{walletPaise,transaction}` (mock) |
| GET | `/transactions` | any | `?page&limit&rideId` | `{items[],page,limit,total}` |
| GET | `/admin/settings` | ADMIN | – | settings (all paise integers) |
| PATCH | `/admin/settings` | ADMIN | partial settings | settings |
| GET | `/admin/live` | ADMIN | – | `{ts,captains[],activeRides[]}` |
| GET | `/admin/stats` | ADMIN | – | KPI object |
| PATCH | `/admin/captains/:id` | ADMIN | `{approved?,isActive?,block?,status?}` | `{id,approved,status,isActive}` |
| GET | `/health` | – | – | `{status:'ok',uptimeS,env}` |

Error codes: `VALIDATION_ERROR` 400, `INVALID_OTP` 400, `OUT_OF_SERVICE_AREA` 400, `UNAUTHENTICATED` 401,
`FORBIDDEN` 403, `NOT_FOUND` 404, `OFFER_EXPIRED` / `CAPTAIN_BUSY` / `RIDE_CONFLICT` / `ESTIMATE_EXPIRED` / `OTP_LOCKED` 409,
`RATE_LIMITED` 429, `INTERNAL` 500.

## Socket.io

Handshake: `io(SOCKET_URL, {auth:{token:JWT}})`. A bad token is rejected during the handshake.
Each socket joins `user:<userId>`; admins also join `admin`, captains join `captains`; a rider with an
active ride joins `ride:<rideId>` (or via `ride:subscribe`).

| Direction | Event | Payload |
|---|---|---|
| client → server | `captain:location` | `{lat,lng,heading?}` (own location only, ≤1/s) |
| client → server | `offer:accept` | `{rideId}` → ack `offer:result` |
| client → server | `offer:decline` | `{rideId}` |
| client → server | `ride:subscribe` / `ride:unsubscribe` | `{rideId}` |
| server → captain | `offer:new` | `{offerId,rideId,expiresAt,serverTime,ride:{pickup,drop,distanceToPickupM,farePaise,surge,riderName}}` |
| server → captain | `offer:result` | `{ok:true,data}` or `{ok:false,error}` |
| server → user | `ride:update` | `{rideId,status,ride,otp?(rider only),captain?}` |
| server → rider | `ride:location` | `{rideId,lat,lng,heading,ts}` (throttled 2 s) |
| server → admin | `admin:live` | batched live map payload every 2 s |
| server → socket | `socket:ready` | `{user,captainId}` after auth |
