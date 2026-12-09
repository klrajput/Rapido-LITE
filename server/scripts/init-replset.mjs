/**
 * CI / first-boot helper: turn a plain MongoDB into a single-node replica set (rs0) so
 * transactions work. Used by .github/workflows/ci.yml; the docker-compose stack has its own
 * mongo-init service. Safe to run repeatedly.
 */
import mongoose from 'mongoose';

const directUri =
  process.env.MONGO_URI_DIRECT ||
  (process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/?directConnection=true').replace(
    /^([^?]+).*/,
    '$1?directConnection=true'
  );

const conn = await mongoose.createConnection(directUri, { serverSelectionTimeoutMS: 20000 }).asPromise();
const admin = conn.db.admin();

try {
  const status = await admin.command({ replSetGetStatus: 1 });
  console.log(`[replset] already configured: ${status.set}`);
} catch {
  const res = await admin.command({
    replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] },
  });
  console.log('[replset] initiated', res.ok === 1 ? 'ok' : res);
}

let ready = false;
for (let i = 0; i < 40; i += 1) {
  try {
    const hello = await admin.command({ hello: 1 });
    if (hello.isWritablePrimary) {
      ready = true;
      break;
    }
  } catch {
    /* primary not elected yet */
  }
  await new Promise((r) => setTimeout(r, 1000));
}
await conn.close();
if (!ready) {
  console.error('[replset] no primary elected');
  process.exit(1);
}
console.log('[replset] primary ready');
process.exit(0);
