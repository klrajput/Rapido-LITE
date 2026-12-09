#!/usr/bin/env bash
# End-to-end smoke test: admin approve -> captain online -> rider estimate/book -> accept ->
# arrived -> start (OTP) -> complete -> ledger rows -> rating -> history. Plain curl + jq.
set -euo pipefail
API="${API_URL:-http://localhost:5050}/api/v1"
J() { jq -r "$1"; }
say() { printf '\n\033[1;33m== %s ==\033[0m\n' "$1"; }
fail() { printf '\033[1;31mFAIL: %s\033[0m\n' "$1"; exit 1; }

say "health"
curl -fsS "${API%/api/v1}/health" | J '.data.status' | grep -q ok || fail "health endpoint"
echo "ok"

say "login admin / captain / rider"
ADMIN=$(curl -fsS -X POST "$API/auth/login" -H 'content-type: application/json' -d '{"email":"admin@demo.com","password":"Admin@123"}')
CAP=$(curl -fsS -X POST "$API/auth/login" -H 'content-type: application/json' -d '{"email":"captain1@demo.com","password":"Captain@123"}')
RID=$(curl -fsS -X POST "$API/auth/login" -H 'content-type: application/json' -d '{"email":"rider1@demo.com","password":"Rider@123"}')
AT=$(echo "$ADMIN" | J '.data.token'); CT=$(echo "$CAP" | J '.data.token'); RT=$(echo "$RID" | J '.data.token')
CAP_ID=$(echo "$CAP" | J '.data.captain.id')
[ "$AT" != "null" ] && [ "$CT" != "null" ] && [ "$RT" != "null" ] || fail "login tokens"
echo "captainId=$CAP_ID"

say "leave exactly one free captain (the smoke captain)"
LIVE=$(curl -fsS "$API/admin/live" -H "authorization: Bearer $AT")
for OTHER in $(echo "$LIVE" | jq -r --arg cap "$CAP_ID" '.data.captains[] | select(.status=="ONLINE" and .id!=$cap) | .id'); do
  curl -sS -X PATCH "$API/admin/captains/$OTHER" -H "authorization: Bearer $AT" -H 'content-type: application/json' -d '{"status":"OFFLINE"}' >/dev/null || true
done

say "captain goes ONLINE"
curl -fsS -X PATCH "$API/captains/me/status" -H "authorization: Bearer $CT" -H 'content-type: application/json' -d '{"status":"ONLINE"}' | J '.data.status' | grep -q ONLINE || fail "captain online"

say "rider estimate (paise; the 16700-paise FARE-1 example is unit-tested)"
EST=$(curl -fsS -X POST "$API/fares/estimate" -H "authorization: Bearer $RT" -H 'content-type: application/json' \
  -d '{"pickup":{"address":"GLA University Gate","lat":27.4924,"lng":77.6737},"drop":{"address":"Mathura Junction","lat":27.5030,"lng":77.6810},"paymentMethod":"WALLET"}')
echo "$EST" | jq -c '.data.fare'
EST_ID=$(echo "$EST" | J '.data.estimateId')

say "book ride (client-sent fare is ignored server-side)"
RIDE=$(curl -fsS -X POST "$API/rides" -H "authorization: Bearer $RT" -H 'content-type: application/json' -d "{\"estimateId\":\"$EST_ID\",\"paymentMethod\":\"WALLET\",\"fare\":{\"total\":1}}")
RIDE_ID=$(echo "$RIDE" | J '.data.id'); echo "rideId=$RIDE_ID"
[ "$RIDE_ID" != "null" ] || fail "ride create"

say "wait for offer/accept"
ACCEPTED=0
for _ in $(seq 1 60); do
  ST=$(curl -fsS "$API/rides/$RIDE_ID" -H "authorization: Bearer $RT" | J '.data.status')
  if [ "$ST" = "ACCEPTED" ] || [ "$ST" = "ARRIVED" ] || [ "$ST" = "STARTED" ]; then ACCEPTED=1; break; fi
  if [ "$ST" = "NO_CAPTAIN" ] || [ "$ST" = "CANCELLED" ]; then fail "ride became $ST before a captain accepted (dispatch found no candidate)"; fi
  curl -sS -X POST "$API/rides/$RIDE_ID/accept" -H "authorization: Bearer $CT" -H 'content-type: application/json' -d '{}' >/dev/null 2>&1 || true
  sleep 0.5
done
[ "$ACCEPTED" = "1" ] || fail "ride was not accepted within 30s (status=$(curl -fsS "$API/rides/$RIDE_ID" -H "authorization: Bearer $RT" | J '.data.status'))"
echo "ACCEPTED"

say "arrived"
curl -fsS -X POST "$API/rides/$RIDE_ID/arrived" -H "authorization: Bearer $CT" | J '.data.status' | grep -q ARRIVED || fail "arrived"

say "start with OTP (rider sees OTP; client-sent fare ignored)"
OTP=$(curl -fsS "$API/rides/$RIDE_ID" -H "authorization: Bearer $RT" | J '.data.otp')
[ "$OTP" != "null" ] && [ -n "$OTP" ] || fail "rider OTP missing"
curl -fsS -X POST "$API/rides/$RIDE_ID/start" -H "authorization: Bearer $CT" -H 'content-type: application/json' -d "{\"otp\":\"$OTP\"}" | J '.data.status' | grep -q STARTED || fail "start"

say "complete -> ledger"
curl -fsS -X POST "$API/rides/$RIDE_ID/complete" -H "authorization: Bearer $CT" | J '.data.status' | grep -q COMPLETED || fail "complete"
TXS=$(curl -fsS "$API/transactions?rideId=$RIDE_ID" -H "authorization: Bearer $AT")
COUNT=$(echo "$TXS" | jq '[.data.items[] | select(.rideId=="'"$RIDE_ID"'")] | length')
[ "$COUNT" -ge 3 ] || fail "expected 3 ledger rows for ride, got $COUNT"

say "wallet + history + ratings"
curl -fsS "$API/wallet" -H "authorization: Bearer $RT" | jq -c '.data.walletPaise'
curl -fsS "$API/rides" -H "authorization: Bearer $RT" | J '.data.items[0].status'
curl -fsS -X POST "$API/rides/$RIDE_ID/rating" -H "authorization: Bearer $RT" -H 'content-type: application/json' -d '{"stars":5,"comment":"smoke"}' | jq -c '.data.rating.stars'

say "race: two riders, one free captain"
node scripts/race.js || fail "race script"
say "SMOKE PASSED"
