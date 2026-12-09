import { Captain } from '../models/Captain.js';
import { getSettings } from './settings.service.js';
import { liveStore } from '../realtime/live.store.js';
import { geohash6 } from '../utils/geo.js';

/**
 * OWNER: slice C. getSurge(lat,lng) -> number, per geohash6 cell over last 5 min.
 *
 * openRequests is an IN-MEMORY rolling list of {cell,ts} (never written to Mongo). Free captains come
 * from live.store positions fresher than 30 s; the DB is only asked for their status/currentRideId and
 * that answer is cached for 5 s per cell, so a surge read costs at most one cheap count.
 */
const WINDOW_MS = 5 * 60 * 1000;
const LIVE_FRESH_MS = 30 * 1000;
const FREE_CACHE_MS = 5 * 1000;
const MAX_OPEN_ENTRIES = 5000;

const openRequests = [];
const freeCaptainsCache = new Map(); // cell -> { count, at }

export const round2 = (n) => Math.round(Number(n) * 100) / 100;

function pruneOpenRequests(now = Date.now()) {
  const cutoff = now - WINDOW_MS;
  while (openRequests.length && openRequests[0].ts < cutoff) openRequests.shift();
}

/**
 * Record one fare request for a geohash6 cell. Accepts a cell hash (preferred) or (lat,lng).
 * Called from fare.estimate and from ride creation.
 */
export function recordOpenRequest(cellOrLat, lng) {
  const cell =
    typeof cellOrLat === 'string'
      ? cellOrLat
      : geohash6(Number(cellOrLat), Number(lng));
  if (!cell) return;
  openRequests.push({ cell, ts: Date.now() });
  pruneOpenRequests();
  if (openRequests.length > MAX_OPEN_ENTRIES) openRequests.splice(0, openRequests.length - MAX_OPEN_ENTRIES);
}

export function openRequestCount(cell) {
  pruneOpenRequests();
  let count = 0;
  for (const entry of openRequests) if (entry.cell === cell) count += 1;
  return count;
}

/**
 * Pure surge formula: clamp(1 + 0.25 * (open/max(free,1) - 1), 1, cap) rounded to 2 dp.
 * Exported so the fare unit test can assert the cap/floor without a DB.
 */
export function computeSurge(open, free, cap = 2) {
  const openCount = Math.max(0, Number(open) || 0);
  const freeCount = Math.max(0, Number(free) || 0);
  const capValue = Math.max(1, Number(cap) || 1);
  const raw = 1 + 0.25 * (openCount / Math.max(freeCount, 1) - 1);
  return round2(Math.min(capValue, Math.max(1, raw)));
}

async function freeCaptainsInCell(cell) {
  const cached = freeCaptainsCache.get(cell);
  if (cached && Date.now() - cached.at < FREE_CACHE_MS) return cached.count;

  const now = Date.now();
  const captainIds = liveStore
    .getAll()
    .filter((p) => p.ts && now - p.ts < LIVE_FRESH_MS && p.captainId && geohash6(p.lat, p.lng) === cell)
    .map((p) => p.captainId);

  let count = 0;
  if (captainIds.length) {
    count = await Captain.countDocuments({
      _id: { $in: captainIds },
      approved: true,
      status: 'ONLINE',
      currentRideId: null,
    });
  }
  freeCaptainsCache.set(cell, { count, at: now });
  return count;
}

export async function getSurge(lat, lng) {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return 1;
  const cell = geohash6(latitude, longitude);
  const [settings, freeCaptains] = await Promise.all([getSettings(), freeCaptainsInCell(cell)]);
  const open = openRequestCount(cell);
  return computeSurge(open, freeCaptains, settings.surgeCap);
}

/** Test helper: forget all in-memory surge state. */
export function resetSurgeState() {
  openRequests.length = 0;
  freeCaptainsCache.clear();
}

export const _internals = { openRequests, freeCaptainsCache };

export default { getSurge, recordOpenRequest, computeSurge, openRequestCount, resetSurgeState };
