/**
 * Runtime map configuration (free/open-source stack by default).
 *
 * Production: the API serves `GET /config.js` from env vars (MAP_PROVIDER, MAP_TILES_URL, GEOCODER,
 * NOMINATIM_URL, GOOGLE_MAPS_API_KEY…) before the app bundle, so changing the tile server, geocoder
 * or switching to Google Maps needs **no client rebuild**.
 * Local dev: VITE_* variables in client/.env or the defaults in client/public/config.js
 * (Leaflet + OpenStreetMap tiles + Nominatim geocoding + OSRM routing).
 */
const win = typeof window !== 'undefined' ? window.__RAPIDO_CONFIG__ || {} : {};
const env = import.meta.env || {};

const rawProvider = String(
  win.mapProvider || env.VITE_MAP_PROVIDER || 'osm'
).toLowerCase();
const pref = rawProvider === 'google' ? 'google' : rawProvider === 'auto' ? 'auto' : 'osm';

export const MAPS = {
  preferredProvider: pref,
  tileUrl: String(
    win.tileUrl || env.VITE_MAP_TILES_URL || 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
  ),
  tileAttribution: String(
    win.tileAttribution ||
      env.VITE_MAP_TILE_ATTRIBUTION ||
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  ).replace(/&copy;/g, '\u00a9'),
  tileFallbacks: Array.isArray(win.tileFallbacks) && win.tileFallbacks.length
    ? win.tileFallbacks.filter((f) => f && f.url)
    : [],
  geocoder: String(win.geocoder || env.VITE_GEOCODER || 'nominatim').toLowerCase(),
  geocoderUrl: String(win.geocoderUrl || env.VITE_NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(
    /\/+$/,
    ''
  ),
  geocoderEmail: String(win.geocoderEmail || env.VITE_GEOCODER_EMAIL || ''),
  apiKey: String(win.googleMapsApiKey || env.VITE_GOOGLE_MAPS_API_KEY || ''),
  mapId: String(win.googleMapsMapId || env.VITE_GOOGLE_MAPS_MAP_ID || ''),
};

/** Google Maps is strictly opt-in and needs a key; the default stack is free OSM + Nominatim. */
export const GOOGLE_MAPS_ENABLED =
  MAPS.preferredProvider === 'google' && !!MAPS.apiKey;

export const MAP_PROVIDER = GOOGLE_MAPS_ENABLED ? 'google' : 'leaflet';

export default { ...MAPS, GOOGLE_MAPS_ENABLED, MAP_PROVIDER };
