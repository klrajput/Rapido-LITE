# syntax=docker/dockerfile:1
# Single-service production image: Express + Socket.io API *and* the built React SPA.
# Build:  docker build -t rapido-lite .
# Run:    docker run --rm -p 8080:5050 -e MONGO_URI=... -e JWT_SECRET=... rapido-lite

# ---------- 1. build the React client ----------
FROM node:20-alpine AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

# ---------- 2. production server dependencies ----------
FROM node:20-alpine AS server-deps
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- 3. runtime ----------
FROM node:20-alpine
ENV NODE_ENV=production \
    PORT=5050 \
    SERVE_CLIENT=true
WORKDIR /app
COPY server ./server
COPY --from=server-deps /app/server/node_modules ./server/node_modules
COPY --from=client-builder /app/client/dist ./client/dist
COPY simulator ./simulator
RUN mkdir -p server/uploads && chown -R node:node /app
USER node
EXPOSE 5050
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT:-5050}/health" >/dev/null 2>&1 || exit 1
CMD ["node", "server/src/server.js"]
