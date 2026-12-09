import test from 'node:test';
import assert from 'node:assert/strict';

// config/env.js validates these; the fare test must run without a .env file or a database.
process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/rapido-lite-test';
process.env.JWT_SECRET ||= 'node-test-secret-key';

const { computeFare } = await import('../src/services/fare.service.js');
const { computeSurge } = await import('../src/services/surge.service.js');

// Same numbers as Settings DEFAULT_SETTINGS / seed, kept local so the test is a pure unit test.
const DEFAULTS = {
  baseFare: 2000,
  perKm: 800,
  perMin: 125,
  minFare: 3000,
  captainSharePct: 80,
  surgeCap: 2,
  cancelFee: 2000,
};

test('FARE-1: 14.2 km / 27 min at defaults with 1x surge is 16700 paise', () => {
  const fare = computeFare(14.2, 27, 1, DEFAULTS);
  assert.equal(fare.base, 2000);
  assert.equal(fare.distance, 11360);
  assert.equal(fare.time, 3375);
  assert.equal(fare.total, 16700); // 2000 + 11360 + 3375 = 16735 -> roundToRupee -> 16700
  assert.equal(fare.total % 100, 0, 'total must be whole rupees');
});

test('minFare floor: a zero-distance ride still costs minFare in paise', () => {
  const fare = computeFare(0, 0, 1, DEFAULTS);
  assert.equal(fare.total, 3000);
  assert.equal(computeFare(0.4, 1, 1, DEFAULTS).total >= DEFAULTS.minFare, true);
});

test('surge multiplies the metered fare, then rounds to the rupee', () => {
  const fare = computeFare(14.2, 27, 1.5, DEFAULTS);
  assert.equal(fare.surge, 1.5);
  assert.equal(fare.total, 25100); // 16735 * 1.5 = 25102.5 -> 25100
});

test('SURGE-1: formula returns 1.5x for 9 requests / 3 free captains and clamps to [1, cap]', () => {
  assert.equal(computeSurge(9, 3, 2), 1.5);
  assert.equal(computeSurge(0, 5, 2), 1); // floor
  assert.equal(computeSurge(1_000_000, 0, 2), 2); // cap (freeCaptains|0 -> max(...,1))
  assert.equal(computeSurge(3, 3, 2), 1); // equilibrium
  assert.equal(computeSurge(9, 3, 1.6), 1.5, 'cap above 1.5 does not bite');
  assert.equal(computeSurge(9, 3, 1.2), 1.2, 'cap below the raw value bites');
  assert.equal(computeSurge(9, 3, 2), 1.5, 'rounded to 2 dp');
});
