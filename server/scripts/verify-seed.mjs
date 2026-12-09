/** Print the seeded counts and fail if the database does not match the seed spec. */
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Captain } from '../src/models/Captain.js';
import { Ride } from '../src/models/Ride.js';
import { Transaction } from '../src/models/Transaction.js';
import { Settings } from '../src/models/Settings.js';

await connectDb();
const counts = {
  admins: await User.countDocuments({ role: 'ADMIN' }),
  riders: await User.countDocuments({ role: 'RIDER' }),
  captains: await Captain.countDocuments(),
  approvedCaptains: await Captain.countDocuments({ approved: true }),
  completedRides: await Ride.countDocuments({ status: 'COMPLETED' }),
  transactions: await Transaction.countDocuments(),
  settings: await Settings.countDocuments(),
};
const settings = await Settings.findOne({ key: 'global' }).lean();
console.log('[verify]', counts, settings ? { baseFare: settings.baseFare, perKm: settings.perKm, perMin: settings.perMin, minFare: settings.minFare, captainSharePct: settings.captainSharePct, surgeCap: settings.surgeCap, cancelFee: settings.cancelFee } : null);
await disconnectDb();
const ok =
  counts.admins === 1 &&
  counts.riders === 5 &&
  counts.captains === 25 &&
  counts.approvedCaptains === 20 &&
  counts.completedRides === 30 &&
  counts.transactions >= 60 &&
  counts.settings === 1;
if (!ok) {
  console.error('[verify] database does not match the seed spec');
  process.exit(1);
}
console.log('[verify] OK');
