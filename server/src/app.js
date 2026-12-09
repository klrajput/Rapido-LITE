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

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    // The SPA needs OSM raster tiles (map) and Photon geocoding (address search / reverse geocode).
    // Leaflet also injects inline styles, which style-src already allows.
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'img-src': ["'self'", 'data:', 'https://*.tile.openstreetmap.org', 'https://tile.openstreetmap.org'],
        'connect-src': ["'self'", 'ws:', 'wss:', 'https://photon.komoot.io', 'https://*.tile.openstreetmap.org'],
        'script-src': ["'self'"],
        // Keep plain-HTTP local Docker previews usable; HTTPS deployments ignore it anyway.
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
  })
);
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
