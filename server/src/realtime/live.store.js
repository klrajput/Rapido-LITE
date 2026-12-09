import { haversineMeters } from '../utils/geo.js';

/**
 * In-memory live captain positions. This is the ONLY place GPS pings are written on every
 * event; Mongo is flushed by the GPS flush job (every GPS_FLUSH_MS), never per ping.
 * OWNER: slice B.
 */
const positions = new Map();

export const liveStore = {
  /** Store a GPS ping. Invalid / out-of-range coordinates are ignored (returns null). */
  set(captainId, { lat, lng, heading = 0, ts = Date.now() } = {}) {
    const key = String(captainId);
    const nLat = Number(lat);
    const nLng = Number(lng);
    if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return null;
    if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return null;
    const prev = positions.get(key);
    const position = {
      lat: nLat,
      lng: nLng,
      heading: Number(heading) || 0,
      ts: Number(ts) || Date.now(),
      prevLat: prev?.lat ?? nLat,
      prevLng: prev?.lng ?? nLng,
    };
    positions.set(key, position);
    return position;
  },
  get(captainId) {
    return positions.get(String(captainId)) || null;
  },
  has(captainId) {
    return positions.has(String(captainId));
  },
  remove(captainId) {
    positions.delete(String(captainId));
  },
  getAll() {
    return Array.from(positions.entries()).map(([captainId, p]) => ({ captainId, ...p }));
  },
  size() {
    return positions.size;
  },
  getNear(lat, lng, radiusM, { maxAgeMs = 0 } = {}) {
    const center = { lat: Number(lat), lng: Number(lng) };
    const now = Date.now();
    return this.getAll()
      .map((p) => ({ ...p, distanceM: haversineMeters(center, { lat: p.lat, lng: p.lng }) }))
      .filter((p) => p.distanceM <= radiusM && (!maxAgeMs || now - p.ts <= maxAgeMs))
      .sort((a, b) => a.distanceM - b.distanceM);
  },
  stale(cutoffMs = 30000) {
    return this.getAll().filter((p) => Date.now() - p.ts > cutoffMs);
  },
  /** Drop positions not refreshed for cutoffMs; returns how many were removed. */
  prune(cutoffMs = 30000) {
    const removed = this.stale(cutoffMs);
    for (const p of removed) positions.delete(String(p.captainId));
    return removed.length;
  },
  clear() {
    positions.clear();
  },
};

export default liveStore;
