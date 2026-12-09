import config from '../config/env.js';
import { approxRoute } from '../utils/geo.js';

/**
 * OWNER: slice C.
 * OSRM route with a 5 minute cache keyed by rounded coordinates, haversine fallback.
 * getRoute({lat,lng}, {lat,lng}) -> { geometry, distanceM, durationS, source: 'OSRM'|'HAVERSINE' }
 */
const CACHE_TTL_MS = 5 * 60 * 1000;
const OSRM_TIMEOUT_MS = 4000;
const MAX_CACHE_ENTRIES = 500;

/** key -> { value, at } - in memory only, never persisted. */
const cache = new Map();

const round4 = (n) => Math.round(Number(n) * 10000) / 10000;
const cacheKey = (a, b) => `${round4(a.lat)},${round4(a.lng)};${round4(b.lat)},${round4(b.lng)}`;

function normalizePoint(p, label) {
  const lat = Number(p?.lat);
  const lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new Error(`getRoute requires a valid ${label} {lat,lng}`);
  }
  return { lat, lng };
}

const straightLine = (a, b) => ({ type: 'LineString', coordinates: [[a.lng, a.lat], [b.lng, b.lat]] });

/** Drop the oldest entries so a busy process cannot grow this map forever. */
function prune() {
  if (cache.size <= MAX_CACHE_ENTRIES) return;
  for (const key of cache.keys()) {
    if (cache.size <= MAX_CACHE_ENTRIES) break;
    cache.delete(key);
  }
}

function haversineRoute(pickup, drop) {
  const { distanceM, durationS } = approxRoute(pickup, drop);
  return { geometry: straightLine(pickup, drop), distanceM, durationS, source: 'HAVERSINE' };
}

async function fetchOsrm(pickup, drop) {
  const base = String(config.OSRM_URL || '').replace(/\/+$/, '');
  if (!base) throw new Error('OSRM_URL is not configured');
  const url =
    `${base}/route/v1/driving/${pickup.lng},${pickup.lat};${drop.lng},${drop.lat}` +
    '?overview=full&geometries=geojson&steps=false';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
    const body = await res.json();
    const route = body?.routes?.[0];
    if (!route || !Number.isFinite(Number(route.distance)) || !Number.isFinite(Number(route.duration))) {
      throw new Error(`OSRM returned no usable route (${body?.code || 'unknown'})`);
    }
    return {
      geometry: route.geometry || straightLine(pickup, drop),
      distanceM: Math.round(Number(route.distance)),
      durationS: Math.round(Number(route.duration)),
      source: 'OSRM',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getRoute(pickup, drop) {
  const p = normalizePoint(pickup, 'pickup');
  const d = normalizePoint(drop, 'drop');
  const key = cacheKey(p, d);

  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.value;

  try {
    const value = await fetchOsrm(p, d);
    cache.set(key, { value, at: Date.now() });
    prune();
    return value;
  } catch (err) {
    console.warn(`[routing] OSRM failed (${err.message}) - haversine fallback`);
    // Do not cache fallbacks: OSRM may recover on the next estimate.
    return haversineRoute(p, d);
  }
}

/** Forward geocoding for the address search box (optional P2). Returns [] when unavailable. */
export async function geocode(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(q)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json', 'user-agent': 'rapido-lite-academic-project' },
    });
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .map((r) => ({ label: r.display_name || q, lat: Number(r.lat), lng: Number(r.lon) }))
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Test/maintenance helper: forget every cached route. */
export function clearRouteCache() {
  cache.clear();
}

export default { getRoute, geocode, clearRouteCache };
