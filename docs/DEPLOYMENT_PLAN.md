# DEPLOYMENT PLAN — Atlas, Render, Vercel and the post-deploy checklist

Services. MongoDB Atlas (free cluster), Render (server), Vercel (client).
Atlas. Create a database user and allow network access from 0.0.0.0/0 for the exam. Copy
the connection string into MONGO_URI. Run the seed once against it.
Render web service. Root directory server, Node 20, build npm install, start node
src/server.js, health check path /health. WebSockets work on the free tier. Keep one
instance only, because offer timers and live positions are in memory.
Server variable Value
PORT set by Render, read from process.env.PORT
MONGO_URI Atlas connection string
JWT_SECRET long random string, never committed
Vercel. Root directory client, framework Vite, build npm run build, output dist. Add
vercel.json with a rewrite of every path to /index.html so deep links work.
Order. Deploy the backend, check /health, seed the Atlas database, deploy the frontend,
put the Vercel URL into CLIENT_URL on Render, redeploy, then run the simulator locally
with API_URL set to the Render URL.
Post-deploy checklist
Register a new rider on the live site and log in.
Admin console loads the live map and shows 20 simulated captains.
Full ride works on a phone-width browser.
Race script passes against the live backend.
README has live links, test credentials, setup steps and known limitations.
Fallback: a flawless local setup (the README setup steps) if the live site misbehaves.
