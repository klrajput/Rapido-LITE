import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { User } from '../models/User.js';
import { Transaction } from '../models/Transaction.js';
import { Ride } from '../models/Ride.js';
import { AppError } from '../utils/errors.js';
import { ok } from '../utils/respond.js';
import { liveStore } from '../realtime/live.store.js';
import { geohash6, geohashCenter } from '../utils/geo.js';

async function myCaptain(userId) {
  const captain = await Captain.findOne({ userId });
  if (!captain) throw new AppError('NOT_FOUND', 'Captain profile not found - onboard first');
  return captain;
}

export async function onboard(req, res) {
  const captain = (await Captain.findOne({ userId: req.user._id })) || new Captain({ userId: req.user._id });
  const body = req.body || {};
  const vehicle = typeof body.vehicle === 'string' ? JSON.parse(body.vehicle) : body.vehicle;
  if (!vehicle?.number || !vehicle?.model) throw new AppError('VALIDATION_ERROR', 'vehicle.number and vehicle.model are required');
  captain.vehicle = { number: vehicle.number, model: vehicle.model, colour: vehicle.colour || 'Yellow' };
  const fileDocs = (req.files || []).map((f) => `/uploads/${f.filename}`);
  const bodyDocs = typeof body.docs === 'string' ? JSON.parse(body.docs) : body.docs || [];
  captain.docs = [...new Set([...(captain.docs || []), ...bodyDocs, ...fileDocs])];
  await captain.save();
  return ok(res, {
    captain: {
      id: String(captain._id),
      vehicle: captain.vehicle,
      docs: captain.docs,
      approved: captain.approved,
      status: captain.status,
    },
    message: 'Submitted for admin approval',
  });
}

export async function me(req, res) {
  const captain = await myCaptain(req.user._id);
  return ok(res, {
    captain: {
      id: String(captain._id),
      vehicle: captain.vehicle,
      docs: captain.docs,
      approved: captain.approved,
      status: captain.status,
      stats: captain.stats,
      currentRideId: captain.currentRideId,
      pendingOfferRideId: captain.pendingOfferRideId,
    },
    user: req.user.toSafeJSON(),
  });
}

export async function setStatus(req, res) {
  const captain = await myCaptain(req.user._id);
  const { status } = req.body;
  if (!captain.approved) throw new AppError('FORBIDDEN', 'Captain not approved by admin yet');
  if (captain.currentRideId && status !== captain.status) {
    throw new AppError('RIDE_CONFLICT', 'Finish the active ride before changing status');
  }
  captain.status = status;
  captain.lastSeenAt = new Date();
  if (status === 'OFFLINE') captain.pendingOfferRideId = null;
  await captain.save();
  if (status === 'OFFLINE') {
    // Expire any live offer immediately; the 15 s offer timer is only the backstop.
    try {
      const { expirePendingOfferForCaptain } = await import('../services/dispatch.service.js');
      await expirePendingOfferForCaptain(String(captain._id));
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[captain:offline] could not expire pending offer:', err.message);
    }
  }
  return ok(res, { status: captain.status, approved: captain.approved });
}

export async function earnings(req, res) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startOfWeek = new Date(startOfDay);
  startOfWeek.setDate(startOfWeek.getDate() - 6);
  const uid = new mongoose.Types.ObjectId(String(req.user._id));

  const rows = await Transaction.find({
    userId: uid,
    type: 'CAPTAIN_EARNING',
    createdAt: { $gte: startOfWeek },
  })
    .sort({ createdAt: -1 })
    .lean();

  const today = rows.filter((r) => r.createdAt >= startOfDay).reduce((s, r) => s + r.amountPaise, 0);
  const week = rows.reduce((s, r) => s + r.amountPaise, 0);

  const perRide = await Promise.all(
    rows.slice(0, 50).map(async (r) => {
      const ride = r.rideId ? await Ride.findById(r.rideId).select('pickup drop fare status createdAt').lean() : null;
      return {
        transactionId: String(r._id),
        rideId: r.rideId ? String(r.rideId) : null,
        amountPaise: r.amountPaise,
        at: r.createdAt,
        pickup: ride?.pickup?.address || '',
        drop: ride?.drop?.address || '',
        farePaise: ride?.fare?.total || r.amountPaise,
      };
    })
  );

  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(startOfDay);
    d.setDate(d.getDate() - i);
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    days.push({
      date: d.toISOString().slice(0, 10),
      paise: rows.filter((r) => r.createdAt >= d && r.createdAt < next).reduce((s, r) => s + r.amountPaise, 0),
    });
  }

  return ok(res, { todayPaise: today, weekPaise: week, perRide, days, rating: req.user.rating });
}

export async function nearby(req, res) {
  const { lat, lng, radiusM } = req.query;
  const center = { lat: Number(lat), lng: Number(lng) };
  const live = liveStore.getNear(center.lat, center.lng, Number(radiusM) || 6000);
  const online = await Captain.find({
    approved: true,
    status: { $in: ['ONLINE', 'ON_TRIP'] },
  })
    .select('location status lastSeenAt')
    .lean();

  const cells = new Map();
  const add = (latv, lngv, kind) => {
    const cell = geohash6(latv, lngv);
    const entry = cells.get(cell) || { cell, ...geohashCenter(cell), free: 0, busy: 0 };
    entry[kind] += 1;
    cells.set(cell, entry);
  };
  const liveIds = new Set(live.map((p) => String(p.captainId)));
  live.forEach((p) => add(p.lat, p.lng, 'free'));
  // Recently active ONLINE captains that have not pinged the live store yet (e.g. right after a boot)
  // still count, so the map never says "no captains" while dispatch can actually reach them.
  const freshCutoff = Date.now() - 5 * 60 * 1000;
  online.forEach((c) => {
    if (c.location?.coordinates?.length !== 2) return;
    const [lngv, latv] = c.location.coordinates;
    const seen = c.lastSeenAt ? new Date(c.lastSeenAt).getTime() : 0;
    if (c.status === 'ON_TRIP') return add(latv, lngv, 'busy');
    if (!liveIds.has(String(c._id)) && seen >= freshCutoff) add(latv, lngv, 'free');
  });

  return ok(res, {
    source: 'geohash6-cells',
    note: 'Cell-level counts only, never exact captain positions',
    cells: Array.from(cells.values()),
    freeCount: live.length,
  });
}

export default { onboard, me, setStatus, earnings, nearby };
