# LEAD / orchestrator — file ownership explainer

- `SPEC.md` + `docs/` — the contract extracted from the planning pack: models, endpoints, socket events,
  exact service signatures, formulas, error codes and per-slice file ownership.
- `server/src/config/*`, `server/src/models/*` — env validation + Atlas connection; all 8 Mongoose models,
  indexes (2dsphere, unique offer, TTL estimate, ledger) and money stored as integer paise.
- `server/src/middlewares/*`, `server/src/controllers/{auth,captain,admin}*`, `server/src/routes/{auth,captains,admin}*`
  — JWT auth, role guards, zod validation, central error envelope, helmet/cors/rate-limit, admin settings/live/stats/approvals.
- `server/src/app.js`, `server/src/server.js`, `server/src/realtime/index.js` — Express + Socket.io in one
  process, socket JWT handshake, rooms (user/ride/admin), 20 s GPS flush and 2 s admin:live jobs.
- `server/scripts/seed.js`, `scripts/smoke.sh`, `scripts/race.js`, `docs/fixtures/`, README/PROMPTS/api docs
  — reproducible demo data, end-to-end curl smoke test, concurrency proof, and the shapes every teammate built against.
