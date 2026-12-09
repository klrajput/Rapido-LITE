/**
 * Runtime map configuration.
 *
 * Production: the API serves `GET /config.js` (env MAP_PROVIDER / GOOGLE_MAPS_API_KEY /
 * GOOGLE_MAPS_MAP_ID) before the app bundle, so switching to Google Maps needs no rebuild.
 * Local dev: `VITE_MAP_PROVIDER` / `VITE_GOOGLE_MAPS_API_KEY` in client/.env, or the defaults in
 * client/public/config.js (Leaflet + OpenStreetMap).
 */
const win = typeof window !== 'undefined' ? window.__RAPIDO_CONFIG__ || {} : {};
const env = import.meta.env || {};

const prefRaw = String(
  (win.mapProvider && win.mapProvider !== 'auto' ? win.mapProvider : null) ||
    env.VITE_MAP_PROVIDER ||
    win.mapProvider ||
    'auto'
).toLowerCase();

export const MAPS = {
  preferredProvider: prefRaw === 'google' || prefRaw === 'leaflet' ? prefRaw : 'auto',
  apiKey: String(win.googleMapsApiKey || env.VITE_GOOGLE_MAPS_API_KEY || ''),
  mapId: String(win.googleMapsMapId || env.VITE_GOOGLE_MAPS_MAP_ID || ''),
};

/** Google Maps needs a key; everything falls back to Leaflet + OSM when it is missing. */
export const GOOGLE_MAPS_ENABLED =
  !!MAPS.apiKey && MAPS.preferredProvider !== 'leaflet';

export const MAP_PROVIDER = GOOGLE_MAPS_ENABLED ? 'google' : 'leaflet';

export default { ...MAPS, GOOGLE_MAPS_ENABLED, MAP_PROVIDER };
