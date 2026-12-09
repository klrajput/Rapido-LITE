import mongoose from 'mongoose';
import config from '../config/env.js';
import { Captain } from '../models/Captain.js';
import { Offer } from '../models/Offer.js';
import { Ride } from '../models/Ride.js';
import { User } from '../models/User.js';
import { liveStore } from '../realtime/live.store.js';
import { setRideOtp } from './ride.service.js';
import { emitToRide, emitToUser } from '../realtime/index.js';
import { haversineMeters } from '../utils/geo.js';
import { generateOtp, hashOtp } from '../utils/otp.js';
import { AppError } from '../utils/errors.js';

/**
 * OWNER: slice B.
 * Dispatch: nearest-first offers inside 2/4/6 km rings, one 15 s server timer per offer,
 * atomic accept in one Mongo transaction. Live positions (live.store) are authoritative;
 * Mongo captain.location is only the fallback because it lags by one flush window.
 *
 * Signatures fixed by SPEC.md: startDispatch(rideId), acceptOffer(rideId, captainId),
 * declineOffer(rideId, captainId), plus rearmOffers() for server boot.
 */

const RADII_M = [2000, 4000, 6000];
const CAPTAIN_STALE_MS = 30000;

/** rideId -> dispatch context while a ride is being offered. */
const runs = new Map();
/** `${rideId}:${captainId}` -> { timer, resolve } for the 15 s offer timer. */
const offerTimers = new Map();

const offerKey = (rideId, captainId) => `${String(rideId)}:${String(captainId)}`;
const asId = (value) => (value ? String(value) : null);

/** Accept {lat,lng}, a nested GeoJSON point, or a bare GeoJSON Point. */
function latLngOf(value) {
  if (!value) return null;
  const coords = value.point?.coordinates || (value.type === 'Point' ? value.coordinates : null);
  if (Array.isArray(coords) && coords.length === 2) {
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
    return null;
  }
  const lat = Number(value.lat);
  const lng = Number(value.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return null;
}

function serializeRide(ride, extra = {}) {
  if (!ride) return null;
  return {
    id: asId(ride._id ?? ride.id),
    status: ride.status,
    riderId: asId(ride.riderId),
    captainId: asId(ride.captainId),
    pickup: ride.pickup,
    drop: ride.drop,
    route: ride.route,
    fare: ride.fare,
    estimatedKm: ride.estimatedKm,
    actualDistanceM: ride.actualDistanceM,
    paymentMethod: ride.paymentMethod,
    createdAt: ride.createdAt,
    acceptedAt: ride.acceptedAt,
    ...extra,
  };
}

function captainJson(captain, user) {
  return {
    id: asId(captain?._id ?? captain?.id),
    name: user?.name || 'Captain',
    vehicle: captain?.vehicle || {},
    rating: user?.rating || { avg: 0, count: 0 },
  };
}

/** `offer:new` payload, shape pinned by docs/fixtures/socket.offer.new.json. */
function buildOfferPayload(ctx, offer, captain, pos) {
  const pickup = ctx.pickup || latLngOf(ctx.ride.pickup) || { lat: 0, lng: 0 };
  const drop = latLngOf(ctx.ride.drop) || { lat: 0, lng: 0 };
  const from = pos || latLngOf(captain);
  return {
    offerId: asId(offer._id),
    rideId: ctx.rideId,
    expiresAt: new Date(offer.expiresAt).toISOString(),
    serverTime: new Date().toISOString(),
    ride: {
      pickup: { address: ctx.ride.pickup?.address || '', lat: pickup.lat, lng: pickup.lng },
      drop: { address: ctx.ride.drop?.address || '', lat: drop.lat, lng: drop.lng },
      distanceToPickupM: from ? Math.round(haversineMeters(from, pickup)) : 0,
      farePaise: ctx.ride.fare?.total || 0,
      surge: ctx.ride.fare?.surge ?? 1,
      riderName: ctx.riderName || 'Rider',
    },
  };
}

async function findCandidates(center, radiusM, exclude) {
  const since = new Date(Date.now() - CAPTAIN_STALE_MS);
  const captains = await Captain.find({
    approved: true,
    status: 'ONLINE',
    currentRideId: null,
    pendingOfferRideId: null,
    lastSeenAt: { $gte: since },
  })
    .select('_id userId vehicle location lastSeenAt')
    .lean();

  const candidates = [];
  for (const captain of captains) {
    const id = String(captain._id);
    if (exclude.has(id)) continue;
    const live = liveStore.get(id);
    const pos = live && Date.now() - live.ts <= CAPTAIN_STALE_MS ? { lat: live.lat, lng: live.lng } : latLngOf(captain.location);
    if (!pos) continue;
    const distanceM = haversineMeters(center, pos);
    if (distanceM > radiusM) continue;
    candidates.push({ ...captain, id, lat: pos.lat, lng: pos.lng, distanceM });
  }
  return candidates.sort((a, b) => a.distanceM - b.distanceM);
}

async function lockCaptain(captainId, rideId) {
  return Captain.findOneAndUpdate(
    { _id: captainId, status: 'ONLINE', currentRideId: null, pendingOfferRideId: null },
    { $set: { pendingOfferRideId: rideId } },
    { new: true }
  ).lean();
}

async function unlockCaptain(captainId, rideId) {
  await Captain.updateOne({ _id: captainId, pendingOfferRideId: rideId }, { $set: { pendingOfferRideId: null } });
}

async function sendOffer(ctx, candidate) {
  const sentAt = new Date();
  const expiresAt = new Date(sentAt.getTime() + config.OFFER_TIMEOUT_MS);
  let offer;
  try {
    offer = await Offer.findOneAndUpdate(
      { rideId: ctx.rideId, captainId: candidate.id },
      { $set: { status: 'PENDING', sentAt, expiresAt } },
      { new: true, upsert: true }
    ).lean();
  } catch (err) {
    // A unique {rideId, captainId} race means somebody else already offered this pair.
    if (err?.code === 11000) return null;
    throw err;
  }
  emitToUser(candidate.userId, 'offer:new', buildOfferPayload(ctx, offer, candidate, { lat: candidate.lat, lng: candidate.lng }));
  return offer;
}

// ---------------------------------------------------------------------------
// Offer timer registry
// ---------------------------------------------------------------------------

/**
 * Arm the 15 s server timer for an offer and return a promise resolving to
 * 'EXPIRED' | 'DECLINED' | 'ACCEPTED' | 'ABORTED'.
 */
function waitForOffer(rideId, captainId, expiresAt) {
  const key = offerKey(rideId, captainId);
  const existing = offerTimers.get(key);
  if (existing) {
    clearTimeout(existing.timer);
    offerTimers.delete(key);
    existing.resolve('ABORTED');
  }
  return new Promise((resolve) => {
    const remaining = Math.max(0, new Date(expiresAt).getTime() - Date.now());
    const entry = { resolve, rideId: String(rideId), captainId: String(captainId) };
    entry.timer = setTimeout(() => {
      expireOffer(rideId, captainId).catch((err) => {
        console.error('[dispatch] offer timer', key, err.message);
      });
    }, remaining);
    entry.timer.unref?.();
    offerTimers.set(key, entry);
  });
}

/** Resolve an armed offer waiter (accept/decline/offline paths). Emits no DB writes. */
function resolveOffer(rideId, captainId, outcome) {
  const key = offerKey(rideId, captainId);
  const entry = offerTimers.get(key);
  if (!entry) return false;
  clearTimeout(entry.timer);
  offerTimers.delete(key);
  entry.resolve(outcome);
  return true;
}

/** Timer fired: mark EXPIRED (only if still PENDING), release the captain lock, continue. */
async function expireOffer(rideId, captainId) {
  const hadWaiter = offerTimers.has(offerKey(rideId, captainId));
  try {
    const expired = await Offer.findOneAndUpdate(
      { rideId, captainId, status: 'PENDING' },
      { $set: { status: 'EXPIRED' } },
      { new: true }
    ).lean();
    if (expired) await unlockCaptain(captainId, rideId);
  } finally {
    resolveOffer(rideId, captainId, 'EXPIRED');
    if (!hadWaiter) await maybeResumeDispatch(rideId);
  }
}

async function maybeResumeDispatch(rideId) {
  const id = String(rideId);
  if (runs.has(id)) return;
  try {
    const ride = await Ride.findById(id).select('status').lean();
    if (ride?.status === 'REQUESTED') await startDispatch(id);
  } catch {
    /* a resume is best effort; the 3 min deadline still bounds dispatch */
  }
}

// ---------------------------------------------------------------------------
// Dispatch loop
// ---------------------------------------------------------------------------

async function createRunContext(ride, options = {}) {
  const id = String(ride._id);
  const pickup = latLngOf(ride.pickup);
  if (!pickup) throw new AppError('VALIDATION_ERROR', 'Ride has no pickup location');
  const [rider, declined] = await Promise.all([
    User.findById(ride.riderId).select('name').lean(),
    Offer.find({ rideId: id, status: 'DECLINED' }).select('captainId').lean(),
  ]);
  return {
    rideId: id,
    ride,
    pickup,
    riderName: rider?.name || 'Rider',
    tried: new Set((options.tried || []).map(String)),
    declined: new Set(declined.map((o) => String(o.captainId))),
    done: false,
  };
}

async function stillRequested(rideId) {
  const ride = await Ride.findById(rideId).select('status').lean();
  return ride?.status === 'REQUESTED';
}

function pastDeadline(ctx) {
  const created = ctx.ride?.createdAt ? new Date(ctx.ride.createdAt).getTime() : Date.now();
  return Date.now() - created >= config.DISPATCH_MAX_MS;
}

async function markNoCaptain(ctx) {
  if (ctx.done) return;
  ctx.done = true;
  const updated = await Ride.findOneAndUpdate(
    { _id: ctx.rideId, status: 'REQUESTED' },
    { $set: { status: 'NO_CAPTAIN' } },
    { new: true }
  ).lean();
  if (!updated) return;
  const payload = { rideId: ctx.rideId, status: 'NO_CAPTAIN', ride: serializeRide(updated) };
  emitToUser(updated.riderId, 'ride:update', payload);
  emitToRide(ctx.rideId, 'ride:update', payload);
}

async function dispatchLoop(ctx) {
  try {
    for (const radiusM of RADII_M) {
      while (!ctx.done) {
        if (!(await stillRequested(ctx.rideId))) {
          ctx.done = true;
          return;
        }
        if (pastDeadline(ctx)) {
          await markNoCaptain(ctx);
          return;
        }
        const exclude = new Set([...ctx.tried, ...ctx.declined]);
        const [candidate] = await findCandidates(ctx.pickup, radiusM, exclude);
        if (!candidate) break; // widen the ring
        ctx.tried.add(candidate.id);
        if (pastDeadline(ctx)) {
          await markNoCaptain(ctx);
          return;
        }
        const locked = await lockCaptain(candidate.id, ctx.rideId);
        if (!locked) continue; // captain got taken / went offline: next candidate
        const offer = await sendOffer(ctx, candidate);
        if (!offer) {
          await unlockCaptain(candidate.id, ctx.rideId);
          continue;
        }
        const outcome = await waitForOffer(ctx.rideId, candidate.id, offer.expiresAt);
        if (ctx.done) return;
        if (outcome === 'ACCEPTED' || outcome === 'ABORTED') {
          ctx.done = true;
          return;
        }
        if (outcome === 'DECLINED') ctx.declined.add(candidate.id);
        // EXPIRED / DECLINED: try the next nearest candidate in this ring.
      }
    }
    if (!ctx.done) await markNoCaptain(ctx);
  } finally {
    if (runs.get(ctx.rideId) === ctx) runs.delete(ctx.rideId);
  }
}

/**
 * Start (or resume) dispatch for a REQUESTED ride. Returns immediately: offers, timers and
 * the widen/NO_CAPTAIN progression run in the background.
 */
export async function startDispatch(rideId) {
  if (!mongoose.isValidObjectId(rideId)) throw new AppError('VALIDATION_ERROR', 'Invalid ride id');
  const id = String(rideId);
  if (runs.has(id)) return { rideId: id, status: 'DISPATCHING' };

  const ride = await Ride.findById(id).lean();
  if (!ride) throw new AppError('NOT_FOUND', 'Ride not found');
  if (ride.status !== 'REQUESTED') return { rideId: id, status: ride.status };

  // Reserve the slot synchronously so two concurrent startDispatch calls cannot double-dispatch.
  const ctx = { rideId: id, ride, pickup: null, riderName: 'Rider', tried: new Set(), declined: new Set(), done: false };
  runs.set(id, ctx);
  try {
    Object.assign(ctx, await createRunContext(ride));
  } catch (err) {
    runs.delete(id);
    throw err;
  }
  if (ctx.done) return { rideId: id, status: 'STOPPED' }; // cancelled while loading context
  dispatchLoop(ctx).catch((err) => {
    console.error('[dispatch]', id, err.message);
  });
  return { rideId: id, status: 'DISPATCHING' };
}

// ---------------------------------------------------------------------------
// Atomic accept
// ---------------------------------------------------------------------------

/**
 * Accept an offer. One transaction: Offer PENDING & unexpired -> ACCEPTED,
 * Captain ONLINE & free -> ON_TRIP, Ride REQUESTED & captainId null -> ACCEPTED.
 * Any failure rolls back all three and rethrows a 409.
 */
export async function acceptOffer(rideId, captainId) {
  if (!mongoose.isValidObjectId(rideId) || !mongoose.isValidObjectId(captainId)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid ride or captain id');
  }
  const rideObjectId = new mongoose.Types.ObjectId(String(rideId));
  const captainObjectId = new mongoose.Types.ObjectId(String(captainId));

  let accepted = null;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const offer = await Offer.findOneAndUpdate(
        { rideId: rideObjectId, captainId: captainObjectId, status: 'PENDING', expiresAt: { $gt: now } },
        { $set: { status: 'ACCEPTED' } },
        { new: true, session }
      ).lean();
      if (!offer) throw new AppError('OFFER_EXPIRED', 'This offer has expired');

      const captain = await Captain.findOneAndUpdate(
        { _id: captainObjectId, status: 'ONLINE', currentRideId: null },
        { $set: { status: 'ON_TRIP', currentRideId: rideObjectId, pendingOfferRideId: null } },
        { new: true, session }
      ).lean();
      if (!captain) throw new AppError('CAPTAIN_BUSY', 'Captain is no longer available');

      const ride = await Ride.findOneAndUpdate(
        { _id: rideObjectId, status: 'REQUESTED', captainId: null },
        { $set: { status: 'ACCEPTED', captainId: captainObjectId, acceptedAt: now } },
        { new: true, session }
      ).lean();
      if (!ride) throw new AppError('RIDE_CONFLICT', 'Ride is no longer available');

      accepted = { offer, captain, ride };
    });
  } finally {
    await session.endSession();
  }

  // Post-commit side effects: stop the timer / dispatch loop, mint the OTP, notify both sides.
  const run = runs.get(String(rideId));
  if (run) run.done = true;
  resolveOffer(rideId, captainId, 'ACCEPTED');

  const otp = generateOtp();
  await Ride.updateOne({ _id: rideObjectId }, { $set: { otpHash: hashOtp(otp) } });
  setRideOtp(String(rideObjectId), otp);

  const captainUser = await User.findById(accepted.captain.userId).select('name rating').lean();
  const captainPayload = captainJson(accepted.captain, captainUser);
  const captainView = serializeRide(accepted.ride, { captain: captainPayload });

  // Rider (and the ride room) get the OTP; captain sockets get it only in simulator demo mode.
  const riderPayload = { rideId: String(rideObjectId), status: 'ACCEPTED', ride: { ...captainView, otp }, otp, captain: captainPayload };
  emitToUser(accepted.ride.riderId, 'ride:update', riderPayload);
  emitToRide(rideObjectId, 'ride:update', riderPayload);

  const captainPayloadUpdate = { rideId: String(rideObjectId), status: 'ACCEPTED', ride: captainView, captain: captainPayload };
  const result = { rideId: String(rideObjectId), status: 'ACCEPTED' };
  if (config.simulatorEnabled) {
    captainPayloadUpdate.otp = otp;
    result.otp = otp;
  }
  emitToUser(accepted.captain.userId, 'ride:update', captainPayloadUpdate);

  return result;
}

/** Captain declined an offer: mark DECLINED, release the lock, continue with the next candidate. */
export async function declineOffer(rideId, captainId) {
  if (!mongoose.isValidObjectId(rideId) || !mongoose.isValidObjectId(captainId)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid ride or captain id');
  }
  const offer = await Offer.findOneAndUpdate(
    { rideId, captainId, status: 'PENDING' },
    { $set: { status: 'DECLINED' } },
    { new: true }
  ).lean();
  if (offer) await unlockCaptain(captainId, rideId);
  resolveOffer(rideId, captainId, 'DECLINED');
  if (!runs.has(String(rideId))) await maybeResumeDispatch(rideId);
  return { rideId: String(rideId), status: offer ? 'DECLINED' : 'ALREADY_RESOLVED' };
}

/**
 * Captain went OFFLINE: expire the pending offer and free the ride for the next candidate.
 * Called from the socket status handler; the REST status path is bounded by the 15 s timer.
 */
export async function expirePendingOfferForCaptain(captainId) {
  if (!mongoose.isValidObjectId(captainId)) return null;
  const captain = await Captain.findById(captainId).select('pendingOfferRideId').lean();
  if (!captain?.pendingOfferRideId) return null;
  const rideId = String(captain.pendingOfferRideId);
  await unlockCaptain(captainId, captain.pendingOfferRideId);
  const offer = await Offer.findOneAndUpdate(
    { rideId: captain.pendingOfferRideId, captainId, status: 'PENDING' },
    { $set: { status: 'EXPIRED' } },
    { new: true }
  ).lean();
  resolveOffer(rideId, captainId, 'EXPIRED');
  if (!runs.has(rideId)) await maybeResumeDispatch(rideId);
  return { rideId, expired: Boolean(offer) };
}

// ---------------------------------------------------------------------------
// Boot: re-arm pending offers and clean up locks left by the previous process
// ---------------------------------------------------------------------------

export async function rearmOffers() {
  const now = new Date();
  let expired = 0;

  // 1. Offers whose 15 s window passed while the process was down are dead.
  const stale = await Offer.find({ status: 'PENDING', expiresAt: { $lte: now } })
    .select('_id rideId captainId')
    .lean();
  for (const offer of stale) {
    await Offer.updateOne({ _id: offer._id, status: 'PENDING' }, { $set: { status: 'EXPIRED' } });
    await unlockCaptain(offer.captainId, offer.rideId);
    expired += 1;
  }

  // 2. Release locks that no longer point at a live PENDING offer.
  const locked = await Captain.find({ pendingOfferRideId: { $ne: null } })
    .select('_id pendingOfferRideId')
    .lean();
  for (const captain of locked) {
    const live = await Offer.exists({
      rideId: captain.pendingOfferRideId,
      captainId: captain._id,
      status: 'PENDING',
      expiresAt: { $gt: now },
    });
    if (!live) await unlockCaptain(captain._id, captain.pendingOfferRideId);
  }

  // 3. Re-arm dispatch for every ride still waiting; for an unexpired pending offer keep it
  //    (fresh timer, re-emitted so a reconnecting captain sees it) instead of offering again.
  const rides = await Ride.find({ status: 'REQUESTED' }).select('_id riderId pickup drop fare route createdAt').lean();
  let resumed = 0;
  for (const ride of rides) {
    const id = String(ride._id);
    if (runs.has(id)) continue;
    const offers = await Offer.find({ rideId: ride._id }).select('captainId status expiresAt').lean();
    let ctx;
    try {
      ctx = await createRunContext(ride, { tried: offers.map((o) => o.captainId) });
    } catch {
      continue; // malformed ride: leave it for the deadline/ops
    }
    runs.set(id, ctx);
    resumed += 1;

    const pending = offers.find((o) => o.status === 'PENDING' && new Date(o.expiresAt) > now);
    if (!pending) {
      dispatchLoop(ctx).catch((err) => {
        console.error('[dispatch:rearm]', id, err.message);
      });
      continue;
    }

    // Re-arm the timer of the offer that was in flight when the process stopped.
    const pendingCaptainId = String(pending.captainId);
    const pendingOffer = await Offer.findById(pending._id).lean();
    const captain = await Captain.findById(pendingCaptainId).select('_id userId vehicle location').lean();
    if (pendingOffer && captain) {
      emitToUser(captain.userId, 'offer:new', buildOfferPayload(ctx, pendingOffer, captain));
    }
    waitForOffer(id, pendingCaptainId, pending.expiresAt)
      .then((outcome) => {
        if (outcome === 'ACCEPTED' || outcome === 'ABORTED' || ctx.done) return;
        if (outcome === 'DECLINED') ctx.declined.add(pendingCaptainId);
        return dispatchLoop(ctx);
      })
      .catch((err) => {
        console.error('[dispatch:rearm]', id, err.message);
      });
  }

  return { expired, resumed };
}

export default { startDispatch, acceptOffer, declineOffer, rearmOffers, expirePendingOfferForCaptain };
