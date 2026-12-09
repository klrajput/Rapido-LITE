# PLUGINS AND TOOLS — what the harness already has, what to install

Use only what your harness already has, and install nothing extra. Needed: git, Node 20,
the GitHub CLI (gh) for repo, PRs and pushes, and the Vercel CLI for deploys. Skill:
frontend-design, only for the shared layout and theme in the lead scaffold and the rider
and captain pages. A docs lookup tool such as Context7 helps for react-leaflet and
Socket.io syntax if available. Skip any plugin that wants to read the whole repo each turn.
Server variable Value
CLIENT_URL Vercel URL, no trailing slash
OSRM_URL https://router.project-osrm.org
ORS_API_KEY optional
OFFER_TIMEOUT_MS 15000
SERVICE_CENTER 27.4924,77.6737
SIMULATOR_ENABLED true (demo only)
Client variable Value
VITE_API_URL https://RENDER-URL/api/v1
VITE_SOCKET_URL https://RENDER-URL
