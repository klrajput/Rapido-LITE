import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import morgan from 'morgan';
import mongoSanitize from 'express-mongo-sanitize';
import config from './config/env.js';
import routes from './routes/index.js';
import { errorHandler, notFoundHandler } from './middlewares/error.js';
import { generalLimiter } from './middlewares/rateLimit.js';
import { uploadsDir } from './middlewares/upload.js';

const here = path.dirname(fileURLToPath(import.meta.url));
/** Built SPA (client/dist). Present in Docker/Render builds, absent in plain `npm run dev:server`. */
export const clientDist = path.resolve(here, '../../client/dist');
const spaIndex = path.join(clientDist, 'index.html');
const hasClientBuild = config.serveClient && fs.existsSync(spaIndex);

const app = express();

app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------------------------------------------------------------------------------------------
// Mapping stack (free / open source, no paid keys):
//   Leaflet + OpenStreetMap tiles in the browser, Nominatim for address search + reverse geocoding,
//   OSRM (server-side, cached) for routes / distance / ETA, Socket.io for live captain positions.
// Everything here is runtime configuration served by GET /config.js, so nothing needs a rebuild.
// Optional: Google Maps can be enabled with GOOGLE_MAPS_API_KEY (MAP_PROVIDER=auto|google).
// ---------------------------------------------------------------------------------------------
const MAP_PROVIDER_PREF = String(process.env.MAP_PROVIDER || 'osm').toLowerCase(); // osm | google | auto
// CARTO Voyager is the default: clean, Rapido-like basemap served by a CDN that does not block
// application referers. OSM standard + OSM France remain free fallbacks.
const MAP_TILES_URL = String(
  process.env.MAP_TILES_URL || 'https://tile.openstreetmap.de/{z}/{x}/{y}.png'
);
// Free fallbacks used automatically by the client when a tile server is blocked/unreachable.
// NOTE: tile.openstreetmap.org blocks this app ("403 access blocked"), so it is intentionally
// not in the chain. These are all free, keyless providers that allow moderate app usage.
const DEFAULT_TILE_FALLBACKS = [
  'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  'https://tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',
];
const MAP_TILE_FALLBACKS = String(process.env.MAP_TILE_FALLBACKS || '')
  .split(',')
  .map((u) => u.trim())
  .filter(Boolean);
const tileFallbackUrls = MAP_TILE_FALLBACKS.length ? MAP_TILE_FALLBACKS : DEFAULT_TILE_FALLBACKS;
const TILE_ATTRIBUTION = {
  'tile.openstreetmap.org': '\u00a9 OpenStreetMap contributors',
  'tile.openstreetmap.de': '\u00a9 OpenStreetMap contributors \u00b7 OpenStreetMap Germany',
  'basemaps.cartocdn.com': '\u00a9 OpenStreetMap contributors \u00a9 CARTO',
  'tile.openstreetmap.fr': '\u00a9 OpenStreetMap contributors \u00a9 OSM France',
};
function attributionFor(template) {
  const host = hostFromUrl(template) || '';
  const key = Object.keys(TILE_ATTRIBUTION).find((domain) => host.endsWith(domain));
  return key ? TILE_ATTRIBUTION[key] : TILE_ATTRIBUTION['tile.openstreetmap.org'];
}
const GEOCODER = String(process.env.GEOCODER || 'nominatim').toLowerCase(); // nominatim | photon
const GEOCODER_URL = String(process.env.NOMINATIM_URL || 'https://nominatim.openstreetmap.org').replace(/\/+$/, '');
const GEOCODER_EMAIL = String(process.env.GEOCODER_EMAIL || '');
const GOOGLE_MAPS_API_KEY = String(process.env.GOOGLE_MAPS_API_KEY || '');
const GOOGLE_MAPS_MAP_ID = String(process.env.GOOGLE_MAPS_MAP_ID || '');

const googlePreferred = MAP_PROVIDER_PREF === 'google' || (MAP_PROVIDER_PREF === 'auto' && !!GOOGLE_MAPS_API_KEY);
const googleMapsEnabled = googlePreferred && !!GOOGLE_MAPS_API_KEY;
const effectiveProvider = googleMapsEnabled ? 'google' : 'osm';
const effectiveGeocoder = effectiveProvider === 'google' ? 'google' : GEOCODER === 'photon' ? 'photon' : 'nominatim';

function hostFromUrl(template) {
  try {
    const url = new URL(
      String(template).replace('{s}', 'a').replace('{z}', '0').replace('{x}', '0').replace('{y}', '0')
    );
    return url.hostname;
  } catch {
    return null;
  }
}
function hostAllowlist(hostname) {
  if (!hostname) return [];
  const allow = [`https://${hostname}`];
  const parts = hostname.split('.');
  if (parts.length > 2) allow.push(`https://*.${parts.slice(1).join('.')}`);
  return allow;
}
const tileHosts = [MAP_TILES_URL, ...tileFallbackUrls].flatMap((url) => hostAllowlist(hostFromUrl(url)));
const geocoderHosts = hostAllowlist(hostFromUrl(GEOCODER_URL));

const cspDirectives = {
  'img-src': [
    "'self'",
    'data:',
    'blob:',
    ...tileHosts,
    ...(googleMapsEnabled
      ? ['https://*.googleapis.com', 'https://*.gstatic.com', 'https://*.google.com', 'https://*.ggpht.com']
      : []),
  ],
  'connect-src': [
    "'self'",
    'ws:',
    'wss:',
    ...geocoderHosts,
    // Photon is the secondary geocoder whenever Nominatim has no match, so always allow it.
    'https://photon.komoot.io',
    ...(googleMapsEnabled ? ['https://*.googleapis.com', 'https://*.google.com', 'blob:'] : []),
  ],
  'script-src': [
    "'self'",
    ...(googleMapsEnabled ? ['https://maps.googleapis.com', 'https://maps.gstatic.com', "'unsafe-eval'"] : []),
  ],
  'worker-src': ["'self'", 'blob:'],
  'style-src': ["'self'", 'https:', "'unsafe-inline'"],
  // Keep plain-HTTP local Docker previews usable; HTTPS deployments ignore it anyway.
  'upgrade-insecure-requests': config.isProd ? [] : null,
};

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: { useDefaults: true, directives: cspDirectives },
  })
);

/** Runtime map configuration for the SPA (no rebuild needed to change provider / tile server). */
app.get('/config.js', (_req, res) => {
  res.type('application/javascript');
  res.set('Cache-Control', 'no-store');
  res.send(
    `window.__RAPIDO_CONFIG__ = ${JSON.stringify({
      mapProvider: effectiveProvider,
      tileUrl: MAP_TILES_URL,
      tileAttribution: attributionFor(MAP_TILES_URL),
      tileFallbacks: tileFallbackUrls.map((url) => ({ url, attribution: attributionFor(url) })),
      geocoder: effectiveGeocoder,
      geocoderUrl: GEOCODER_URL,
      geocoderEmail: GEOCODER_EMAIL,
      googleMapsApiKey: googleMapsEnabled ? GOOGLE_MAPS_API_KEY : '',
      googleMapsMapId: GOOGLE_MAPS_MAP_ID,
    })};`
  );
});

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true); // curl / simulator / native
      if (config.clientUrls.includes(origin)) return cb(null, true);
      if (!config.isProd && /^http:\/\/localhost:\d+$/.test(origin)) return cb(null, true);
      return cb(new Error(`CORS blocked for origin ${origin}`));
    },
    credentials: true,
  })
);
if (config.NODE_ENV !== 'test') app.use(morgan(config.isProd ? 'combined' : 'dev'));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(mongoSanitize());
app.use(generalLimiter);
app.use('/uploads', express.static(uploadsDir, { maxAge: '1d' }));

app.get('/health', (_req, res) =>
  res.json({ success: true, data: { status: 'ok', uptimeS: Math.round(process.uptime()), env: config.NODE_ENV } })
);

app.use('/api/v1', routes);

// --- Production single-service mode: Express also serves the built React SPA ---
if (hasClientBuild) {
  app.use(
    express.static(clientDist, {
      index: false,
      maxAge: '1y',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
      },
    })
  );
  // SPA fallback for client-side routes; unknown /api paths still get the JSON error envelope.
  app.get(/^\/(?!api\/|uploads\/|socket\.io\/|health$).*/, (_req, res) => res.sendFile(spaIndex));
} else if (config.serveClient) {
  // eslint-disable-next-line no-console
  console.warn('[api] client/dist not found - run "npm --prefix client run build" for single-service mode');
}

app.use(notFoundHandler);
app.use(errorHandler);

export const serverInfo = { hasClientBuild, clientDist };

export default app;
