# FRONTEND PLAN — app structure, design tokens, map behaviour and page checklists

Structure. One Vite React app. Routes are guarded by role: rider routes for RIDER,
/captain routes for CAPTAIN, /admin for ADMIN, /track/:token public. Zustand stores: auth,
ride, captain, map. One socket singleton in src/lib/socket.js that connects after login with
the JWT and reconnects on failure. One axios instance that attaches the Bearer token and
unwraps the success and error shapes. Store the token in localStorage so the cross-origin
deploy stays simple.
Folders
client/src/
  apps/rider/ (Home, Estimate, ActiveRide, History, Wallet)
  apps/captain/ (Home, ActiveRide, Earnings, Onboarding)
  apps/admin/ (Console: LiveMap, Kpis, Settings, Approvals)
  map/ (BaseMap, GlidingMarker, RoutePolyline, SearchBox, PinLayer)
  components/ (BottomSheet, OfferCard, StatusTimeline, FareBreakdown, 
Skeleton, EmptyState, ErrorState, Footer)
  lib/ (api.js, socket.js, money.js, geo.js)
  store/ (auth.js, ride.js, captain.js)
Design tokens. Yellow #FFD400 for primary actions and the captain marker, ink #111111 for
text, white surfaces, route blue #2563EB, success #16A34A, danger #DC2626. Big tap
targets, one-thumb layout. Every status uses text, an icon and a colour, never colour alone.
Footer on every page: Academic project. No real rides, payments or drivers.
Map behaviour
OSM tiles through react-leaflet. The map container uses 100dvh. After a bottom sheet
moves, call invalidateSize.
Use divIcon markers. Default Leaflet marker images break under Vite.
Geocoding with Photon or Nominatim, debounced about 600 ms, results cached, max
one request per second.
Pickup and drop pins are draggable. Reverse geocode when a drag ends.
GlidingMarker: when a new position arrives, animate from the previous position to the
new one over the update interval with requestAnimationFrame, so the marker glides.
Never jump.
Auto-fit bounds to pickup, drop and captain.
Route comes from POST /fares/estimate (the server calls OSRM). The client never
calls OSRM directly.
Nearby captains on Home come from GET /captains/nearby and are drawn as soft cell-
level dots, never exact points.
Pages and their checklist
Rider Home: map, Where to? search, recent places, nearby dots, geolocate button.
Estimate: route, distance, ETA, fare with surge badge, payment method (wallet or
cash), fare breakdown, Book. Show approximate banner if the server says routing fell
back.
Active ride: draggable bottom sheet, status timeline with timestamps, searching
animation with radius pulses while REQUESTED, NO_CAPTAIN screen with retry,
captain card (name, bike, rating, call mock), OTP in large digits, ETA, live marker and
route, cancel with fee warning, share button, SOS button, rating dialog on completion
with receipt.
Captain Home: online toggle (blocked with a message if not approved), today
earnings, own position, full-screen offer card with countdown ring, pickup distance,
fare, big Accept and small Decline. Compute the countdown from expiresAt minus a
server time offset taken from the offer event, and treat the server as the authority.
Captain active ride: navigate to pickup, Arrived, OTP input with attempts left, Start,
route to drop, Complete, and a fare summary.
Earnings: today and week totals, per-ride table, Recharts bar chart, rating.
History and Wallet: lists with skeletons, empty states, receipts, top-up (mock), ledger.
Admin: live map coloured by captain status with filters, KPI cards (active rides, online
captains, average match time, cancellations), pricing and surge form, captain
approvals table.
Shared trip page: polls /track/:token every 3 s and shows name, bike number, live
position and a stopped state when the ride ends.
Every data screen has a loading skeleton, an empty state, an error state with retry, and
toast feedback on actions. Forms use client-side zod validation with inline messages. Test
at 360 px.
