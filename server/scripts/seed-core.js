/* Seed the Rapido-lite database: 1 admin, 5 riders, 25 captains (20 approved), 30 completed rides + ledger. */
import mongoose from 'mongoose';
import { User } from '../src/models/User.js';
import { Captain } from '../src/models/Captain.js';
import { Ride } from '../src/models/Ride.js';
import { Offer } from '../src/models/Offer.js';
import { Estimate } from '../src/models/Estimate.js';
import { Transaction } from '../src/models/Transaction.js';
import { Settings, DEFAULT_SETTINGS } from '../src/models/Settings.js';
import { Rating } from '../src/models/Rating.js';
import { splitFare, roundToRupee } from '../src/utils/money.js';
import config from '../src/config/env.js';

const { lat: S_LAT, lng: S_LNG } = config.serviceCenter;
const rand = (min, max) => Math.random() * (max - min) + min;
const randInt = (min, max) => Math.round(rand(min, max));
const jitter = (spreadKm = 4) => ({
  lat: S_LAT + rand(-spreadKm, spreadKm) / 111,
  lng: S_LNG + rand(-spreadKm, spreadKm) / (111 * Math.cos((S_LAT * Math.PI) / 180)),
});
const point = (p) => ({ type: 'Point', coordinates: [Number(p.lng), Number(p.lat)] });
const PLACES = [
  'GLA University Gate',
  'Mathura Junction',
  'Krishna Janmabhoomi',
  'Vrindavan Bus Stand',
  'Chatikara Crossing',
  'Prem Mandir',
  'Mathura Cantt',
  'Raya Mode',
  'Farah Chowk',
  'Govardhan Road',
];

function fareFor(km, min, surge = 1) {
  const s = { ...DEFAULT_SETTINGS };
  const base = s.baseFare;
  const distance = Math.round(s.perKm * km);
  const time = Math.round(s.perMin * min);
  const total = roundToRupee(Math.max(s.minFare, (base + distance + time) * surge));
  return { base, distance, time, surge, total };
}

export async function seedDatabase() {
  console.log('[seed] connected');
  await Promise.all([
    User.deleteMany({}),
    Captain.deleteMany({}),
    Ride.deleteMany({}),
    Offer.deleteMany({}),
    Estimate.deleteMany({}),
    Transaction.deleteMany({}),
    Settings.deleteMany({}),
    Rating.deleteMany({}),
  ]);

  const settings = await Settings.create({ key: 'global', ...DEFAULT_SETTINGS });
  console.log('[seed] settings', settingsToSummary(settings));

  const admin = await User.create({
    name: 'Admin',
    email: 'admin@demo.com',
    phone: '9000000000',
    role: 'ADMIN',
    isActive: true,
    isSimulated: true,
    passwordHash: User.hashPassword('Admin@123'),
  });

  const riders = [];
  for (let i = 1; i <= 5; i += 1) {
    riders.push(
      await User.create({
        name: ['Sana', 'Aarav', 'Priya', 'Rohan', 'Neha'][i - 1],
        email: `rider${i}@demo.com`,
        phone: `900000000${i}`,
        role: 'RIDER',
        walletPaise: randInt(500, 2000) * 100,
        isSimulated: true,
        rating: { avg: 4.5, count: randInt(5, 40) },
        passwordHash: User.hashPassword('Rider@123'),
      })
    );
  }

  const captains = [];
  for (let i = 1; i <= 25; i += 1) {
    const approved = i <= 20;
    const pos = jitter(2.2); // keep every captain inside the 2/4/6 km dispatch rings
    const user = await User.create({
      name: ['Ravi', 'Imran', 'Kiran', 'Deepak', 'Sunil', 'Manoj', 'Vikas', 'Arjun', 'Suresh', 'Rahul'][
        (i - 1) % 10
      ] + (i > 10 ? ` ${i}` : ''),
      email: `captain${i}@demo.com`,
      phone: `80000000${String(i).padStart(2, '0')}`,
      role: 'CAPTAIN',
      isSimulated: true,
      rating: { avg: Math.round(rand(4, 5) * 10) / 10, count: randInt(10, 200) },
      passwordHash: User.hashPassword('Captain@123'),
    });
    const captain = await Captain.create({
      userId: user._id,
      vehicle: {
        number: `UP85AB${String(1000 + i)}`,
        model: ['Honda Activa 6G', 'TVS Jupiter', 'Bajaj Pulsar', 'Hero Splendor'][i % 4],
        colour: ['Yellow', 'Black', 'Grey', 'Blue'][i % 4],
      },
      docs: [`/uploads/demo-licence-${i}.pdf`],
      approved,
      status: approved && i <= 6 ? 'ONLINE' : 'OFFLINE',
      location: point(pos),
      lastSeenAt: new Date(),
      isSimulated: true,
      stats: { cancelRate: Math.round(rand(0, 8)) / 100, totalRides: randInt(0, 120) },
    });
    captains.push({ user, captain });
  }

  // 30 completed rides with ledger rows, spread over the last 6 days.
  const approvedCaptains = captains.filter((c) => c.captain.approved);
  let rides = 0;
  const txs = [];
  for (let i = 0; i < 30; i += 1) {
    const rider = riders[i % riders.length];
    const entry = approvedCaptains[i % approvedCaptains.length];
    const km = Math.round(rand(2, 15) * 10) / 10;
    const min = Math.round(rand(6, 35));
    const fare = fareFor(km, min);
    const createdAt = new Date(Date.now() - randInt(1, 6) * 86400000 - randInt(0, 20) * 60000);
    const completedAt = new Date(createdAt.getTime() + min * 60000);
    const pickup = jitter(6);
    const drop = jitter(6);
    const { captainPaise, platformPaise } = splitFare(fare.total, DEFAULT_SETTINGS.captainSharePct);

    const ride = await Ride.create({
      riderId: rider._id,
      captainId: entry.captain._id,
      pickup: { address: PLACES[i % PLACES.length], point: point(pickup) },
      drop: { address: PLACES[(i + 3) % PLACES.length], point: point(drop) },
      route: { geometry: null, distanceM: Math.round(km * 1000), durationS: min * 60 },
      status: 'COMPLETED',
      fare,
      estimatedKm: km,
      actualDistanceM: Math.round(km * 1000),
      actualDurationS: min * 60,
      paymentMethod: i % 5 === 0 ? 'CASH' : 'WALLET',
      acceptedAt: new Date(createdAt.getTime() + 15000),
      arrivedAt: new Date(createdAt.getTime() + 240000),
      startedAt: new Date(createdAt.getTime() + 300000),
      completedAt,
      createdAt,
      updatedAt: completedAt,
    });
    rides += 1;

    const riderFresh = await User.findById(rider._id);
    if (ride.paymentMethod === 'WALLET' && riderFresh.walletPaise >= fare.total) {
      riderFresh.walletPaise -= fare.total;
      txs.push({
        userId: rider._id,
        type: 'RIDE_PAYMENT',
        direction: 'DEBIT',
        amountPaise: fare.total,
        balanceAfterPaise: riderFresh.walletPaise,
        rideId: ride._id,
        createdAt: completedAt,
        updatedAt: completedAt,
      });
    } else if (ride.paymentMethod === 'WALLET') {
      riderFresh.cashDuePaise += fare.total;
    }
    await riderFresh.save();

    const capUser = await User.findById(entry.user._id);
    capUser.walletPaise += captainPaise;
    capUser.rating = capUser.rating;
    await capUser.save();
    txs.push({
      userId: capUser._id,
      type: 'CAPTAIN_EARNING',
      direction: 'CREDIT',
      amountPaise: captainPaise,
      balanceAfterPaise: capUser.walletPaise,
      rideId: ride._id,
      createdAt: completedAt,
      updatedAt: completedAt,
    });

    const adminFresh = await User.findById(admin._id);
    adminFresh.walletPaise += platformPaise;
    await adminFresh.save();
    txs.push({
      userId: admin._id,
      type: 'PLATFORM_FEE',
      direction: 'CREDIT',
      amountPaise: platformPaise,
      balanceAfterPaise: adminFresh.walletPaise,
      rideId: ride._id,
      createdAt: completedAt,
      updatedAt: completedAt,
    });
  }
  if (txs.length) await Transaction.insertMany(txs);

  // A few ratings so captain averages have evidence.
  const ratingDocs = [];
  for (const entry of approvedCaptains.slice(0, 10)) {
    const rider = riders[ratingDocs.length % riders.length];
    ratingDocs.push({
      rideId: new mongoose.Types.ObjectId(),
      from: rider._id,
      to: entry.user._id,
      stars: randInt(4, 5),
      comment: 'Smooth ride',
    });
  }
  await Rating.insertMany(ratingDocs);

  const counts = {
    users: await User.countDocuments(),
    admins: await User.countDocuments({ role: 'ADMIN' }),
    riders: await User.countDocuments({ role: 'RIDER' }),
    captains: await Captain.countDocuments(),
    approvedCaptains: await Captain.countDocuments({ approved: true }),
    onlineCaptains: await Captain.countDocuments({ status: 'ONLINE' }),
    rides,
    transactions: await Transaction.countDocuments(),
    ratings: await Rating.countDocuments(),
  };
  console.log('[seed] done', counts);
  console.log('[seed] admin@demo.com/Admin@123 | rider1@demo.com/Rider@123 | captain1@demo.com/Captain@123');

  return counts;
}


function settingsToSummary(s) {
  return {
    baseFare: s.baseFare,
    perKm: s.perKm,
    perMin: s.perMin,
    minFare: s.minFare,
    captainSharePct: s.captainSharePct,
    surgeCap: s.surgeCap,
    cancelFee: s.cancelFee,
  };
}
