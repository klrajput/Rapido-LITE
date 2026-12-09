import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * OWNER: slice B. Race proof for the atomic accept.
 *
 * Two REQUESTED rides are offered to the SAME free ONLINE captain, then
 * acceptOffer() is fired for both rides in parallel. Mongo's transaction
 * (with the ONLINE/currentRideId:null captain filter) must let exactly one
 * win; the loser must reject with a 409 conflict.
 *
 * Run: MONGO_URI='mongodb://127.0.0.1:27017/rapido-lite?replicaSet=rs0' node --test server/test/accept.race.test.js
 * Skips cleanly when Mongo is unreachable or is a standalone (no transactions).
 */
const MONGO_URI =
  process.env.MONGO_URI || process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017/rapido-lite?replicaSet=rs0';
process.env.MONGO_URI = MONGO_URI;
process.env.JWT_SECRET ||= 'test-secret-dispatch-race-1234';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

const CONFLICT_CODES = ['OFFER_EXPIRED', 'CAPTAIN_BUSY', 'RIDE_CONFLICT'];

async function connectMongo() {
  const { default: mongoose } = await import('mongoose');
  try {
    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 3000, connectTimeoutMS: 3000 });
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    if (!hello.setName) {
      await mongoose.disconnect().catch(() => {});
      return { ok: false, reason: 'standalone mongod (transactions need a replica set)' };
    }
    return { ok: true, mongoose };
  } catch (err) {
    await mongoose.disconnect().catch(() => {});
    return { ok: false, reason: err.message };
  }
}

const geoPoint = (lat, lng) => ({ type: 'Point', coordinates: [lng, lat] });

test('parallel acceptOffer for two rides on one captain: exactly one wins with a 409 loser', async (t) => {
  const conn = await connectMongo();
  if (!conn.ok) {
    t.skip(`MongoDB unavailable (${conn.reason})`);
    return;
  }
  const { mongoose } = conn;

  const { User } = await import('../src/models/User.js');
  const { Captain } = await import('../src/models/Captain.js');
  const { Ride } = await import('../src/models/Ride.js');
  const { Offer } = await import('../src/models/Offer.js');
  const { acceptOffer } = await import('../src/services/dispatch.service.js');

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const created = { user: null, captainUser: null, captain: null, rides: [], offers: [] };

  try {
    created.user = await User.create({
      name: 'Race Rider',
      email: `race-rider-${suffix}@test.local`,
      phone: '9000000001',
      role: 'RIDER',
      passwordHash: User.hashPassword('Test@1234'),
      isSimulated: true,
    });
    created.captainUser = await User.create({
      name: 'Race Captain',
      email: `race-captain-${suffix}@test.local`,
      phone: '9000000002',
      role: 'CAPTAIN',
      passwordHash: User.hashPassword('Test@1234'),
      isSimulated: true,
      rating: { avg: 4.8, count: 3 },
    });
    created.captain = await Captain.create({
      userId: created.captainUser._id,
      vehicle: { number: 'UP85RACE01', model: 'Test Scooter', colour: 'Yellow' },
      approved: true,
      status: 'ONLINE',
      currentRideId: null,
      pendingOfferRideId: null,
      location: geoPoint(27.4924, 77.6737),
      lastSeenAt: new Date(),
      isSimulated: true,
      stats: { cancelRate: 0, totalRides: 0 },
    });

    const rideBase = (n) => ({
      riderId: created.user._id,
      pickup: { address: `Race pickup ${n}`, point: geoPoint(27.4924 + n * 0.001, 77.6737) },
      drop: { address: 'Race drop', point: geoPoint(27.503, 77.681) },
      route: { geometry: null, distanceM: 1200, durationS: 300 },
      status: 'REQUESTED',
      fare: { base: 2000, distance: 800, time: 125, surge: 1, total: 2925 },
      estimatedKm: 1.2,
      paymentMethod: 'CASH',
    });
    created.rides = await Ride.create([rideBase(1), rideBase(2)]);
    const [rideA, rideB] = created.rides;

    const expiresAt = new Date(Date.now() + 60_000);
    created.offers = await Offer.create([
      { rideId: rideA._id, captainId: created.captain._id, status: 'PENDING', sentAt: new Date(), expiresAt },
      { rideId: rideB._id, captainId: created.captain._id, status: 'PENDING', sentAt: new Date(), expiresAt },
    ]);

    const results = await Promise.allSettled([
      acceptOffer(String(rideA._id), String(created.captain._id)),
      acceptOffer(String(rideB._id), String(created.captain._id)),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    assert.equal(fulfilled.length, 1, `expected exactly 1 accepted offer, got ${fulfilled.length}`);
    assert.equal(rejected.length, 1, 'the other accept must reject');
    const loserErr = rejected[0].reason;
    assert.equal(loserErr.status, 409, `loser must be a 409, got ${loserErr.code}: ${loserErr.message}`);
    assert.ok(
      CONFLICT_CODES.includes(loserErr.code),
      `loser code must be one of ${CONFLICT_CODES.join('/')}, got ${loserErr.code}`
    );

    // DB truth: one ACCEPTED ride owned by the captain, the other untouched; captain ON_TRIP.
    const freshRides = await Ride.find({ _id: { $in: [rideA._id, rideB._id] } }).lean();
    const acceptedRides = freshRides.filter((r) => r.status === 'ACCEPTED');
    const untouchedRides = freshRides.filter((r) => r.status === 'REQUESTED');
    assert.equal(acceptedRides.length, 1, 'exactly one ride must be ACCEPTED');
    assert.equal(untouchedRides.length, 1, 'the losing ride must still be REQUESTED');
    assert.equal(String(acceptedRides[0].captainId), String(created.captain._id));
    assert.equal(untouchedRides[0].captainId, null);

    const acceptedOffer = await Offer.findOne({ rideId: acceptedRides[0]._id }).lean();
    assert.equal(acceptedOffer.status, 'ACCEPTED');
    const winner = fulfilled[0].value;
    assert.equal(winner.status, 'ACCEPTED');
    assert.equal(winner.rideId, String(acceptedRides[0]._id));

    const freshCaptain = await Captain.findById(created.captain._id).lean();
    assert.equal(freshCaptain.status, 'ON_TRIP');
    assert.equal(String(freshCaptain.currentRideId), String(acceptedRides[0]._id));
    assert.equal(freshCaptain.pendingOfferRideId, null);
  } finally {
    try {
      if (created.offers.length) await Offer.deleteMany({ _id: { $in: created.offers.map((o) => o._id) } });
      if (created.rides.length) await Ride.deleteMany({ _id: { $in: created.rides.map((r) => r._id) } });
      if (created.captain) await Captain.deleteOne({ _id: created.captain._id });
      if (created.captainUser) await User.deleteOne({ _id: created.captainUser._id });
      if (created.user) await User.deleteOne({ _id: created.user._id });
    } finally {
      await mongoose.disconnect().catch(() => {});
    }
  }
});
