# PROJECT — goal, rubric, tiers, demo story and definition of done

Goal. Ship a deployed, working Rapido-lite (Rider, Captain and Admin apps in one repo)
with every P0 feature, a 20-captain simulator, and proof that two riders racing for one free
captain produce exactly one match.
Rubric weights (use them to prioritise). Dispatch 18, Concurrency and state machine 15,
Viva and PROMPTS.md 15, Fare/surge/ledger 14, Maps and live tracking 13, Captain/admin
10, UI 8, Code/deploy/docs 7, Bonus up to +10.
Scope tiers
Tier 1, done by minute 55: AUTH-1, CAP-1, CAP-2, MAP-1, FARE-1, MATCH-1, MATCH-2,
RIDE-1, PAY-1, ADM-1, SIM-1, HIST-1.
Tier 2, done by minute 75: RIDE-2 cancellation and fees, SURGE-1, RATE-1, SHARE-1.
Tier 3, only if time is left: SOS-1, ADM-2, re-dispatch when a captain cancels.
Out of scope: Redis, PWA, real payments, native apps.
Demo story (video, follows PDF section 6). Admin approves Ravi. Simulator puts 20
captains online. Sana books GLA University gate to Mathura Junction, estimate about 167
rupees. Ravi times out, Imran accepts, Sana sees live position and ETA. Imran arrives, Sana
reads the OTP, Imran starts, completes, wallet debits, Imran earns 80 percent. Sana rates.
Then show surge, then the two-riders-one-captain race.
Definition of done
Public repo with every member in the commit history, README, .env.example,
PROMPTS.md.
Frontend and backend deployed, seed data loaded, test credentials in the README.
Simulator runs against the deployed backend.
Race test shows exactly one ACCEPTED ride.
Footer on every page: Academic project. No real rides, payments or drivers.
