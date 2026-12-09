# AGENTS — file ownership and rules for every slice

If the team has six people, the sixth owns the Postman collection, README tables,
PROMPTS.md, QA and the video.
Rules for every agent
Work only in your own files. If you need a change elsewhere, write it in
docs/REQUESTS.md and the lead applies it.
Never edit package.json. The lead installs every dependency during scaffold.
Agent Files it may touch (only these) Done when
LEAD /
Orchestrator
repo root, SPEC.md, docs/, server app
and server files, config, middlewares,
models, auth, settings and admin
routes, seed, stub services, deploy,
README, PROMPTS.md
Scaffold pushed by min 10.
Everything merged, deployed
and smoke-tested by min 90.
B Dispatch services/dispatch.service.js,
realtime/captain.handlers.js,
realtime/live.store.js, simulator/
Parallel-accept test passes. 20
simulated captains receive
offers, accept or time out, and
complete rides.
C Ride and
money
services/ride, fare, surge, ledger and
routing services, plus routes,
controllers and validators for fares,
rides, wallet, transactions, ratings,
share, track
Fare example equals 16700
paise. Full lifecycle works by
curl. Completion writes 3
ledger rows in one
transaction.
D Rider app client/src/apps/rider/, client/src/map/,
shared components
Book, track with smooth
marker, OTP, pay, rate, history,
wallet at 360 px.
E Captain and
admin
client/src/apps/captain/,
client/src/apps/admin/
Offer card with countdown,
ride screens, earnings chart,
admin live map, KPIs, settings,
approvals.
Use the git identity already configured on the machine you run on. Never set another
user.name or user.email, and never add co-author trailers.
Work on branch feature/NAME, commit after each working step with a conventional
message such as feat(dispatch): add atomic accept, push often, open a PR when
done.
Be terse. No summaries, no extra docs, no re-reading files you wrote, batch file writes.
On finishing, write docs/explain/NAME.md: five lines on what each file does, so you
can answer in the viva.
Dependencies the lead installs at scaffold
Server: express@4 (not 5, express-mongo-sanitize breaks on 5), socket.io, mongoose,
zod, bcryptjs, jsonwebtoken, helmet, cors, express-rate-limit, express-mongo-
sanitize, ngeohash, dotenv, morgan, multer, nanoid. Dev: nodemon, eslint, prettier.
Client: react, react-router-dom, zustand, leaflet, react-leaflet, socket.io-client, axios,
tailwindcss, framer-motion, recharts, react-hot-toast, zod, lucide-react.
Simulator: socket.io-client, axios.
