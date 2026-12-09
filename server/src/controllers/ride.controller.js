import { nanoid } from 'nanoid';
import config from '../config/env.js';
import { Ride } from '../models/Ride.js';
import { Estimate } from '../models/Estimate.js';
import { Captain } from '../models/Captain.js';
import { User } from '../models/User.js';
import { Rating } from '../models/Rating.js';
import { AppError, forbidden, notFound } from '../utils/errors.js';
import { created, ok } from '../utils/respond.js';
import { emitToAdmins, emitToUser } from '../realtime/index.js';
import { geohash6 } from '../utils/geo.js';
import { generateOtp, hashOtp } from '../utils/otp.js';
import { recordOpenRequest } from '../services/surge.service.js';
import {
  ACTIVE_RIDE_STATUSES,
  arrived as arrivedService,
  cancel as cancelService,
  captainDocFor,
  complete as completeService,
  notifyRide,
  resolveRideOtp,
  setRideOtp,
  start as startService,
  toRideJSON,
} from '../services/ride.service.js';

const ACTIVE = ACTIVE_RIDE_STATUSES;
const OTP_STATUSES = ['ACCEPTED', 'ARRIVED'];

function captainInfoFrom(captain) {
  if (!captain) return null;
  const user = captain.userId && typeof captain.userId === 'object' ? captain.userId : null;
  return {
    id: String(captain._id),
    name: user?.name || 'Captain',
    vehicle: captain.vehicle || {},
    rating: user?.rating || { avg: 0, count: 0 },
  };
}

async function captainInfoMap(captainIds) {
  const ids = [...new Set((captainIds || []).filter(Boolean).map(String))];
  if (!ids.length) return new Map();
  const captains = await Captain.find({ _id: { $in: ids } })
    .select('vehicle userId')
    .populate('userId', 'name rating')
    .lean();
  return new Map(captains.map((c) => [String(c._id), captainInfoFrom(c)]));
}

async function isAssignedCaptain(ride, userId) {
  if (!ride.captainId || !userId) return false;
  const captain = await Captain.findOne({ _id: ride.captainId, userId }).select('_id').lean();
  return !!captain;
}

/**
 * Ride JSON for a specific viewer. OTP is exposed only to the rider while ACCEPTED/ARRIVED, or to the
 * assigned captain when SIMULATOR_ENABLED=true (the simulator cannot read the rider screen).
 */
async function rideResponse(ride, viewer) {
  const json = toRideJSON(ride);
  const isOwner = String(ride.riderId) === String(viewer._id);
  const isAdmin = viewer.role === 'ADMIN';
  const captainAssignedToViewer = await isAssignedCaptain(ride, viewer._id);
  if (!isOwner && !isAdmin && !captainAssignedToViewer) throw forbidden('You cannot access this ride');

  if (ride.captainId) {
    const captain = await Captain.findById(ride.captainId)
      .select('vehicle userId')
      .populate('userId', 'name rating')
      .lean();
    const info = captainInfoFrom(captain);
    if (info) json.captain = info;
  }

  if (OTP_STATUSES.includes(ride.status) && (isOwner || (captainAssignedToViewer && config.simulatorEnabled))) {
    const otp = await resolveRideOtp(String(ride._id));
    if (otp) json.otp = otp;
  }
  return json;
}

async function historyItems(rides) {
  const map = await captainInfoMap(rides.map((r) => r.captainId));
  return rides.map((ride) => {
    const json = toRideJSON(ride);
    const info = ride.captainId ? map.get(String(ride.captainId)) : null;
    if (info) json.captain = info;
    return json;
  });
}

/** Fire-and-forget dispatch: an unmerged/stub dispatch service can never break booking. */
function startDispatchSafely(rideId) {
  import('../services/dispatch.service.js')
    .then((dispatch) => {
      if (typeof dispatch.startDispatch !== 'function') return null;
      return dispatch.startDispatch(rideId);
    })
    .catch((err) => {
      console.error(`[dispatch] startDispatch(${rideId}) failed:`, err?.message || err);
    });
}

/** POST /rides {estimateId,paymentMethod} - auth RIDER. Fare comes from the Estimate, never the client. */
export async function create(req, res) {
  const { estimateId, paymentMethod } = req.body;
  const estimate = await Estimate.findById(estimateId);
  if (!estimate) throw notFound('Fare estimate not found - request a fresh estimate');
  if (!estimate.expiresAt || new Date(estimate.expiresAt).getTime() < Date.now()) {
    throw new AppError('ESTIMATE_EXPIRED', 'Fare estimate has expired - request a new one');
  }
  if (estimate.riderId && String(estimate.riderId) !== String(req.user._id)) {
    throw forbidden('This estimate belongs to another rider');
  }

  const ride = await Ride.create({
    riderId: req.user._id,
    pickup: estimate.pickup,
    drop: estimate.drop,
    route: estimate.route,
    status: 'REQUESTED',
    fare: estimate.fare, // server-side snapshot of the estimate. Any client-sent fare was stripped by zod.
    estimatedKm: Number(((Number(estimate.route?.distanceM) || 0) / 1000).toFixed(2)),
    paymentMethod,
    isSimulated: !!req.user.isSimulated,
  });

  const pickupCoordinates = estimate.pickup?.point?.coordinates;
  if (Array.isArray(pickupCoordinates) && pickupCoordinates.length === 2) {
    recordOpenRequest(geohash6(pickupCoordinates[1], pickupCoordinates[0]));
  }

  await notifyRide(ride);
  startDispatchSafely(String(ride._id));
  return created(res, toRideJSON(ride));
}

/** GET /rides/active - the rider's active ride, or the captain's current ride. */
export async function active(req, res) {
  const user = req.user;
  let ride = null;
  if (user.role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId: user._id }).select('_id currentRideId').lean();
    if (captain?.currentRideId) ride = await Ride.findById(captain.currentRideId);
    if (!ride && captain?._id) {
      ride = await Ride.findOne({ captainId: captain._id, status: { $in: ACTIVE } }).sort({ createdAt: -1 });
    }
  } else {
    ride = await Ride.findOne({ riderId: user._id, status: { $in: ACTIVE } }).sort({ createdAt: -1 });
  }
  if (!ride) return ok(res, null);
  return ok(res, await rideResponse(ride, user));
}

/** GET /rides/:id - owner rider, assigned captain or admin only. */
export async function getById(req, res) {
  const ride = await Ride.findById(req.params.id);
  if (!ride) throw notFound('Ride not found');
  return ok(res, await rideResponse(ride, req.user));
}

/** GET /rides?page&limit - paginated history for the rider or captain. */
export async function history(req, res) {
  const { page, limit } = req.query;
  const filter = {};
  if (req.user.role === 'RIDER') {
    filter.riderId = req.user._id;
  } else if (req.user.role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId: req.user._id }).select('_id').lean();
    if (!captain) return ok(res, { items: [], page, limit, total: 0, hasMore: false });
    filter.captainId = captain._id;
  }
  const [rides, total] = await Promise.all([
    Ride.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Ride.countDocuments(filter),
  ]);
  return ok(res, {
    items: await historyItems(rides),
    page,
    limit,
    total,
    hasMore: page * limit < total,
  });
}

/**
 * The DB stores only otpHash, so the plain OTP must come from dispatch.acceptOffer (slice B) - either on
 * the result or through an exported accessor. If neither is available we re-issue one and emit it to the
 * rider, so REST-accept + GET /rides/:id + POST /rides/:id/start always agree on the same code.
 */
async function syncAcceptedOtp(rideId) {
  let otp = await resolveRideOtp(rideId);
  if (otp) return otp;
  const ride = await Ride.findById(rideId).select('+otpHash status riderId');
  if (!ride || !OTP_STATUSES.includes(ride.status) || !ride.otpHash) return null;
  otp = generateOtp();
  await Ride.updateOne({ _id: rideId }, { $set: { otpHash: hashOtp(otp), otpAttempts: 0 } });
  setRideOtp(rideId, otp);
  emitToUser(ride.riderId, 'ride:update', { rideId: String(rideId), status: ride.status, otp });
  return otp;
}

/** POST /rides/:id/accept - CAPTAIN. The one Mongo transaction lives in dispatch.acceptOffer (slice B). */
export async function accept(req, res) {
  const captain = await captainDocFor(req.user._id);
  const rideId = req.params.id;
  try {
    const dispatch = await import('../services/dispatch.service.js');
    const result = await dispatch.acceptOffer(rideId, captain._id);
    const maybeOtp = result?.otp ?? result?.plainOtp ?? result?.ride?.otp ?? result?.data?.otp;
    if (maybeOtp) setRideOtp(rideId, maybeOtp);
  } catch (err) {
    if (err?.code) throw err;
    throw new AppError('RIDE_CONFLICT', `Could not accept ride: ${err.message}`);
  }
  await syncAcceptedOtp(rideId);
  const ride = await Ride.findById(rideId);
  if (!ride) throw notFound('Ride not found');
  return ok(res, await rideResponse(ride, req.user));
}

/** POST /rides/:id/arrived - CAPTAIN, within 200 m of the pickup. */
export async function arrived(req, res) {
  const captain = await captainDocFor(req.user._id);
  const ride = await arrivedService(req.params.id, captain._id);
  return ok(res, await rideResponse(ride, req.user));
}

/** POST /rides/:id/start {otp} - CAPTAIN, max 5 attempts then OTP_LOCKED. */
export async function start(req, res) {
  const captain = await captainDocFor(req.user._id);
  const ride = await startService(req.params.id, captain._id, req.body.otp);
  return ok(res, await rideResponse(ride, req.user));
}

/** POST /rides/:id/complete - CAPTAIN. Finalises the fare and writes the ledger in one transaction. */
export async function complete(req, res) {
  const captain = await captainDocFor(req.user._id);
  const { ride, receipt } = await completeService(req.params.id, captain._id);
  const json = await rideResponse(ride, req.user);
  json.receipt = receipt;
  return ok(res, json);
}

/** POST /rides/:id/cancel {reason} - rider (REQUESTED/ACCEPTED) or captain (ACCEPTED/ARRIVED). */
export async function cancel(req, res) {
  const ride = await cancelService(req.params.id, req.user._id, req.body.reason || '');
  return ok(res, await rideResponse(ride, req.user));
}

/** POST /rides/:id/rating {stars,comment} - each side once per ride. */
export async function rate(req, res) {
  const { stars, comment } = req.body;
  const ride = await Ride.findById(req.params.id);
  if (!ride) throw notFound('Ride not found');
  if (ride.status !== 'COMPLETED') throw new AppError('RIDE_CONFLICT', 'Only completed rides can be rated');

  const isRider = String(ride.riderId) === String(req.user._id);
  let targetUserId = null;
  if (isRider) {
    if (!ride.captainId) throw new AppError('RIDE_CONFLICT', 'This ride has no captain to rate');
    const captain = await Captain.findById(ride.captainId).select('userId').lean();
    targetUserId = captain?.userId || null;
  } else if (req.user.role === 'CAPTAIN') {
    const captain = await Captain.findOne({ userId: req.user._id }).select('_id').lean();
    if (!captain || !ride.captainId || String(ride.captainId) !== String(captain._id)) {
      throw forbidden('You cannot rate this ride');
    }
    targetUserId = ride.riderId;
  } else {
    throw forbidden('Only the rider or captain can rate a ride');
  }
  if (!targetUserId) throw new AppError('VALIDATION_ERROR', 'Rating target not found');

  const existing = await Rating.findOne({ rideId: ride._id, from: req.user._id }).lean();
  if (existing) throw new AppError('RIDE_CONFLICT', 'You already rated this ride');

  let rating;
  try {
    rating = await Rating.create({
      rideId: ride._id,
      from: req.user._id,
      to: targetUserId,
      stars,
      comment,
    });
  } catch (err) {
    if (err?.code === 11000) throw new AppError('RIDE_CONFLICT', 'You already rated this ride');
    throw err;
  }

  // Running average on the rated user.
  const target = await User.findById(targetUserId);
  if (target) {
    const count = Number(target.rating?.count || 0);
    const avg = Number(target.rating?.avg || 0);
    const nextCount = count + 1;
    target.rating = {
      avg: Math.round(((avg * count + stars) / nextCount) * 100) / 100,
      count: nextCount,
    };
    await target.save();
  }

  return ok(res, {
    rating: {
      id: String(rating._id),
      rideId: String(rating.rideId),
      stars: rating.stars,
      comment: rating.comment,
      from: String(rating.from),
      to: String(rating.to),
      createdAt: rating.createdAt,
    },
    targetRating: target ? target.rating : null,
  });
}

/** POST /rides/:id/share - public nanoid(24) tracking token; stops working when the ride ends. */
export async function share(req, res) {
  const ride = await Ride.findById(req.params.id);
  if (!ride) throw notFound('Ride not found');
  const isOwner = String(ride.riderId) === String(req.user._id);
  const captainAssigned = await isAssignedCaptain(ride, req.user._id);
  if (!isOwner && !captainAssigned && req.user.role !== 'ADMIN') throw forbidden('You cannot share this ride');
  if (!ACTIVE.includes(ride.status)) throw new AppError('RIDE_CONFLICT', 'This ride has already ended');

  const token = ride.share?.token || nanoid(24);
  const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000);
  ride.share = { token, expiresAt };
  await ride.save();

  const base = (config.clientUrls?.[0] || 'http://localhost:5173').replace(/\/+$/, '');
  return ok(res, { token, url: `${base}/track/${token}`, expiresAt });
}

/** POST /rides/:id/sos - P2: record the alert and notify admins (no external emergency service). */
export async function sos(req, res) {
  const ride = await Ride.findById(req.params.id).select('riderId captainId status').lean();
  if (!ride) throw notFound('Ride not found');
  const isOwner = String(ride.riderId) === String(req.user._id);
  const captainAssigned = ride.captainId
    ? !!(
        await Captain.findOne({ _id: ride.captainId, userId: req.user._id })
          .select('_id')
          .lean()
      )
    : false;
  if (!isOwner && !captainAssigned && req.user.role !== 'ADMIN') throw forbidden('You cannot raise SOS for this ride');

  const payload = {
    rideId: String(ride._id),
    status: ride.status,
    by: { id: String(req.user._id), name: req.user.name, role: req.user.role },
    reason: req.body?.reason || '',
    ts: new Date().toISOString(),
  };
  console.warn('[sos]', JSON.stringify(payload));
  emitToAdmins('ride:sos', payload);
  return ok(res, {
    rideId: payload.rideId,
    sos: true,
    recordedAt: payload.ts,
    message: 'SOS recorded and admins alerted. Academic demo - no real emergency service contacted.',
  });
}

export default {
  create,
  active,
  getById,
  history,
  accept,
  arrived,
  start,
  complete,
  cancel,
  rate,
  share,
  sos,
};
