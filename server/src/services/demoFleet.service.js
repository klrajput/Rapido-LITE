import config from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { Offer } from '../models/Offer.js';
import { Ride } from '../models/Ride.js';
import { liveStore } from '../realtime/live.store.js';
import { acceptOffer } from './dispatch.service.js';
import { arrived, start, complete, getRideOtp } from './ride.service.js';
import { haversineMeters } from '../utils/geo.js';
import { emitToRide, emitToUser } from '../realtime/index.js';

/**
 * Built-in demo fleet.
 *
 * The public demo runs on a single Render instance with no external simulator process, so without
 * this the map would show "0 captains nearby" and every booking would end in NO_CAPTAIN. When
 * AUTO_SIMULATOR is on (default whenever SIMULATOR_ENABLED is on) the server keeps the seeded
 * simulated captains online and moving, accepts pending offers over the normal dispatch path, and
 * drives accepted rides through ARRIVED -> STARTED -> COMPLETED with real positions in the live
 * store (Mongo is still only written by the 20 s GPS flush). It uses the same services as the real
 * socket clients, so the demo exercises the production code path.
 */

const ROAM_MS = 3000;
const ACCEPT_TICK_MS = 1200;
const RIDE_TICK_MS = 1500;
const ENSURE_MS = 20000;
// Demo fleet cruises faster than a real bike so a demo ride completes in under a minute.
const SPEED_MPS = Number(process.env.AUTO_SIMULATOR_SPEED_MPS || 20);
const ROAM_RADIUS_M = 4500;
const COMPLETE_RADIUS_M = Number(process.env.AUTO_SIMULATOR_COMPLETE_M || 120);

const center = () => config.serviceCenter;
const timers = [];
const scheduledOffers = new Map();
const lastLocationEmit = new Map();
const rand = (min, max) => Math.random() * (max - min) + min;

const toLatLng = (doc) => {
  const coords = doc?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  return { lat: Number(coords[1]), lng: Number(coords[0]) };
};

const randomPointNear = ({ lat, lng }, radiusM) => {
  const distanceM = Math.sqrt(Math.random()) * radiusM;
  const bearing = Math.random() * Math.PI * 2;
  const dLat = (distanceM * Math.cos(bearing)) / 111320;
  const dLng = (distanceM * Math.sin(bearing)) / (111320 * Math.cos((lat * Math.PI) / 180) || 1);
  return { lat: lat + dLat, lng: lng + dLng };
};

/** Move `from` towards `to` by `meters`, returns { position, remainingM, arrived } */
const moveTowards = (from, to, meters) => {
  const remaining = haversineMeters(from, to);
  if (remaining <= meters) return { position: { ...to }, remainingM: 0, arrived: true };
  const t = meters / remaining;
  return {
    position: { lat: from.lat + (to.lat - from.lat) * t, lng: from.lng + (to.lng - from.lng) * t },
    remainingM: remaining - meters,
    arrived: false,
  };
};

const currentPosition = (captainId, fallback) => {
  const live = liveStore.get(captainId);
  if (live && Date.now() - live.ts < 60000) return { lat: live.lat, lng: live.lng };
  return fallback || center();
};

/** Push a simulated captain position to the rider UI (same event real captains use). */
function emitRideLocation(ride, captainId, position) {
  const last = lastLocationEmit.get(captainId) || 0;
  const now = Date.now();
  if (now - last < 2000) return;
  lastLocationEmit.set(captainId, now);
  const payload = { rideId: String(ride._id), lat: position.lat, lng: position.lng, heading: 0, ts: now };
  emitToRide(ride._id, 'ride:location', payload);
  if (ride.riderId) emitToUser(ride.riderId, 'ride:location', payload);
}

async function ensureOnline(count = 18) {
  try {
    const onlineCount = await Captain.countDocuments({
      approved: true,
      isSimulated: true,
      status: { $ne: 'OFFLINE' },
    });
    if (onlineCount >= count) return;
    const captains = await Captain.find({
      approved: true,
      isSimulated: true,
      status: 'OFFLINE',
      currentRideId: null,
    })
      .select('_id location')
      .limit(count - onlineCount)
      .lean();
    for (const captain of captains) {
      const base = toLatLng(captain) || randomPointNear(center(), 1200);
      liveStore.set(String(captain._id), { lat: base.lat, lng: base.lng, heading: rand(0, 360), ts: Date.now() });
    }
    if (captains.length) {
      await Captain.updateMany(
        { _id: { $in: captains.map((c) => c._id) } },
        { $set: { status: 'ONLINE', lastSeenAt: new Date() } }
      );
    }
  } catch (err) {
    console.error('[demo-fleet] ensureOnline:', err.message);
  }
}

async function roam() {
  try {
    const captains = await Captain.find({
      approved: true,
      isSimulated: true,
      status: 'ONLINE',
      currentRideId: null,
    })
      .select('_id location')
      .lean();
    for (const captain of captains) {
      const id = String(captain._id);
      const previous = currentPosition(id, toLatLng(captain));
      const distance = haversineMeters(previous, center());
      const next =
        distance > ROAM_RADIUS_M
          ? moveTowards(previous, center(), SPEED_MPS * (ROAM_MS / 1000)).position
          : moveTowards(previous, randomPointNear(previous, 260), SPEED_MPS * (ROAM_MS / 1000)).position;
      liveStore.set(id, { lat: next.lat, lng: next.lng, heading: rand(0, 360), ts: Date.now() });
    }
  } catch (err) {
    console.error('[demo-fleet] roam:', err.message);
  }
}

async function acceptPendingOffers() {
  try {
    const now = Date.now();
    for (const [offerId, entry] of scheduledOffers) {
      if (entry.at < now - 60000) scheduledOffers.delete(offerId);
    }
    const offers = await Offer.find({ status: 'PENDING', expiresAt: { $gt: new Date() } })
      .select('_id rideId captainId expiresAt')
      .lean();
    if (!offers.length) return;
    const captains = await Captain.find({
      _id: { $in: offers.map((o) => o.captainId) },
      isSimulated: true,
      approved: true,
    })
      .select('_id')
      .lean();
    const simulated = new Set(captains.map((c) => String(c._id)));
    for (const offer of offers) {
      const id = String(offer._id);
      if (!simulated.has(String(offer.captainId)) || scheduledOffers.has(id)) continue;
      // 85% of offers are accepted after a human-like 1.5-6 s delay; the rest expire for dispatch.
      if (Math.random() > 0.85) continue;
      const at = Date.now() + rand(1500, 6000);
      const timer = setTimeout(async () => {
        scheduledOffers.delete(id);
        try {
          await acceptOffer(String(offer.rideId), String(offer.captainId));
          console.log(`[demo-fleet] accepted ride ${String(offer.rideId).slice(-6)}`);
        } catch {
          /* offer expired or another captain won */
        }
      }, at - Date.now());
      timer.unref?.();
      scheduledOffers.set(id, { at, timer });
    }
  } catch (err) {
    console.error('[demo-fleet] acceptPendingOffers:', err.message);
  }
}

async function advanceRides() {
  try {
    const rides = await Ride.find({ status: { $in: ['ACCEPTED', 'ARRIVED', 'STARTED'] }, captainId: { $ne: null } })
      .select('_id riderId captainId status acceptedAt arrivedAt pickup drop')
      .lean();
    if (!rides.length) return;
    const captains = await Captain.find({ _id: { $in: rides.map((r) => r.captainId) } })
      .select('_id isSimulated')
      .lean();
    const simulated = new Set(captains.filter((c) => c.isSimulated).map((c) => String(c._id)));
    const pickupOf = (ride) => {
      const coords = ride.pickup?.point?.coordinates;
      return Array.isArray(coords) ? { lat: Number(coords[1]), lng: Number(coords[0]) } : center();
    };
    const dropOf = (ride) => {
      const coords = ride.drop?.point?.coordinates;
      return Array.isArray(coords) ? { lat: Number(coords[1]), lng: Number(coords[0]) } : center();
    };

    for (const ride of rides) {
      const captainId = String(ride.captainId);
      if (!simulated.has(captainId)) continue;
      const rideId = String(ride._id);
      try {
        if (ride.status === 'ACCEPTED') {
          const acceptedAt = ride.acceptedAt ? new Date(ride.acceptedAt).getTime() : Date.now();
          if (Date.now() - acceptedAt < 5000) continue;
          // snap to the pickup so the 200 m arrival guard passes, then arrive
          const pickup = pickupOf(ride);
          liveStore.set(captainId, { lat: pickup.lat, lng: pickup.lng, heading: 0, ts: Date.now() });
          emitRideLocation(ride, captainId, pickup);
          await arrived(rideId, captainId);
          console.log(`[demo-fleet] arrived ${rideId.slice(-6)}`);
        } else if (ride.status === 'ARRIVED') {
          const arrivedAt = ride.arrivedAt ? new Date(ride.arrivedAt).getTime() : Date.now();
          if (Date.now() - arrivedAt < 4000) continue;
          const otp = getRideOtp(rideId);
          if (!otp) continue;
          await start(rideId, captainId, otp);
          console.log(`[demo-fleet] started ${rideId.slice(-6)}`);
        } else if (ride.status === 'STARTED') {
          const from = currentPosition(captainId, pickupOf(ride));
          const drop = dropOf(ride);
          const remainingM = haversineMeters(from, drop);
          // Demo-friendly: reach the drop within ~10 ticks regardless of distance, so a demo ride
          // finishes in under ~20 s while the rider still sees the marker moving.
          const stepM = Math.max(SPEED_MPS * (RIDE_TICK_MS / 1000), remainingM / 10);
          const step = moveTowards(from, drop, stepM);
          liveStore.set(captainId, { lat: step.position.lat, lng: step.position.lng, heading: rand(0, 360), ts: Date.now() });
          emitRideLocation(ride, captainId, step.position);
          if (step.arrived || step.remainingM <= COMPLETE_RADIUS_M) {
            await complete(rideId, captainId);
            console.log(`[demo-fleet] completed ${rideId.slice(-6)}`);
          }
        }
      } catch (err) {
        // transitions race with rider actions (cancel etc.) - log once in a while and retry
        console.warn('[demo-fleet] ride step failed', rideId.slice(-6), ride.status, err.code || err.message);
      }
    }
  } catch (err) {
    console.error('[demo-fleet] advanceRides:', err.message);
  }
}

/** Start the built-in fleet. Returns a stop function. */
export function startDemoFleet({ count = 18 } = {}) {
  if (!config.autoSimulator) return () => {};
  console.log(`[demo-fleet] starting in-server demo fleet (up to ${count} captains)`);
  ensureOnline(count);
  const roamTimer = setInterval(roam, ROAM_MS);
  const acceptTimer = setInterval(acceptPendingOffers, ACCEPT_TICK_MS);
  const rideTimer = setInterval(advanceRides, RIDE_TICK_MS);
  const ensureTimer = setInterval(() => ensureOnline(count), ENSURE_MS);
  [roamTimer, acceptTimer, rideTimer, ensureTimer].forEach((t) => t.unref?.());
  timers.push(roamTimer, acceptTimer, rideTimer, ensureTimer);
  return () => timers.forEach((t) => clearInterval(t));
}

export default startDemoFleet;
