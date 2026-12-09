/* CLI seed entrypoint: connects, seeds, disconnects. For boot-time seeding use seed-core.js. */
import { connectDb, disconnectDb } from '../src/config/db.js';
import { seedDatabase } from './seed-core.js';

try {
  await connectDb();
  console.log('[seed] connected');
  const counts = await seedDatabase();
  console.log('[seed] done', counts);
  console.log('[seed] admin@demo.com/Admin@123 | rider1@demo.com/Rider@123 | captain1@demo.com/Captain@123');
  await disconnectDb();
  process.exit(0);
} catch (err) {
  console.error('[seed] failed', err);
  await disconnectDb().catch(() => {});
  process.exit(1);
}
