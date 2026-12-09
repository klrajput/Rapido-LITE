import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env') });
dotenv.config({ path: path.resolve(here, '../../../.env') });

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5050),
  MONGO_URI: z.string().min(1, 'MONGO_URI is required'),
  JWT_SECRET: z.string().min(8, 'JWT_SECRET must be at least 8 chars'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  OSRM_URL: z.string().default('https://router.project-osrm.org'),
  OFFER_TIMEOUT_MS: z.coerce.number().default(15000),
  DISPATCH_MAX_MS: z.coerce.number().default(180000),
  SERVICE_CENTER: z.string().default('27.4924,77.6737'),
  SERVICE_RADIUS_M: z.coerce.number().default(25000),
  SIMULATOR_ENABLED: z.string().default('false'),
  AUTO_SIMULATOR: z.string().optional(),
  GPS_FLUSH_MS: z.coerce.number().default(20000),
  ADMIN_LIVE_MS: z.coerce.number().default(2000),
  SERVE_CLIENT: z.string().default('true'),
  SEED_ON_BOOT: z.string().default('false'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}
const e = parsed.data;
const [lat, lng] = e.SERVICE_CENTER.split(',').map((n) => Number(n.trim()));

export const config = {
  ...e,
  isProd: e.NODE_ENV === 'production',
  simulatorEnabled: String(e.SIMULATOR_ENABLED).toLowerCase() === 'true',
  autoSimulator:
    (e.AUTO_SIMULATOR !== undefined
      ? String(e.AUTO_SIMULATOR).toLowerCase() === 'true'
      : String(e.SIMULATOR_ENABLED).toLowerCase() === 'true') && e.NODE_ENV !== 'test',
  serveClient: String(e.SERVE_CLIENT).toLowerCase() !== 'false',
  seedOnBoot: String(e.SEED_ON_BOOT).toLowerCase() === 'true',
  serviceCenter: { lat: Number.isFinite(lat) ? lat : 27.4924, lng: Number.isFinite(lng) ? lng : 77.6737 },
  jwt: { secret: e.JWT_SECRET, expiresIn: e.JWT_EXPIRES_IN },
  // CLIENT_URL plus the platform-provided public URL (Render sets RENDER_EXTERNAL_URL), so a
  // same-origin single-service deploy never needs CORS configuration by hand.
  clientUrls: [
    ...e.CLIENT_URL.split(',').map((u) => u.trim()).filter(Boolean),
    String(process.env.RENDER_EXTERNAL_URL || '').replace(/\/+$/, ''),
  ].filter(Boolean),
};

export default config;
