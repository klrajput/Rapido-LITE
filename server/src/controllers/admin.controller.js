import { User } from '../models/User.js';
import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { Transaction } from '../models/Transaction.js';
import { AppError } from '../utils/errors.js';
import { ok } from '../utils/respond.js';
import { getSettings, invalidateSettings, settingsToJSON } from '../services/settings.service.js';
import { liveStore } from '../realtime/live.store.js';

const ACTIVE = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

export async function getSettingsCtrl(_req, res) {
  const s = await getSettings({ fresh: true });
  return ok(res, settingsToJSON(s));
}

export async function patchSettings(req, res) {
  const s = await getSettings({ fresh: true });
  Object.assign(s, req.body);
  await s.save();
  invalidateSettings();
  return ok(res, settingsToJSON(s));
}

export async function live(_req, res) {
  const [captains, rides] = await Promise.all([
    Captain.find({})
      .select('status approved location lastSeenAt vehicle stats userId')
      .populate('userId', 'name email')
      .lean(),
    Ride.find({ status: { $in: ACTIVE } })
      .select('status pickup drop fare createdAt riderId captainId')
      .populate('riderId', 'name')
      .lean(),
  ]);
  const positions = new Map(liveStore.getAll().map((p) => [p.captainId, p]));
  return ok(res, {
    ts: Date.now(),
    captains: captains.map((c) => {
      const livep = positions.get(String(c._id));
      return {
        id: String(c._id),
        name: c.userId?.name || 'Captain',
        status: c.status,
        approved: c.approved,
        vehicle: c.vehicle,
        lastSeenAt: c.lastSeenAt,
        stats: c.stats,
        lat: livep?.lat ?? c.location?.coordinates?.[1] ?? null,
        lng: livep?.lng ?? c.location?.coordinates?.[0] ?? null,
        stale: livep ? Date.now() - livep.ts > 30000 : true,
      };
    }),
    activeRides: rides.map((r) => ({
      id: String(r._id),
      status: r.status,
      riderName: r.riderId?.name || 'Rider',
      captainId: r.captainId ? String(r.captainId) : null,
      farePaise: r.fare?.total || 0,
      pickup: r.pickup?.point?.coordinates,
      drop: r.drop?.point?.coordinates,
      createdAt: r.createdAt,
    })),
  });
}

export async function stats(_req, res) {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [captains, users, activeRides, ridesToday, completedToday, cancelledToday, platformFees] =
    await Promise.all([
      Captain.find({}).select('status approved').lean(),
      User.countDocuments({ role: 'CAPTAIN', isActive: true }),
      Ride.countDocuments({ status: { $in: ACTIVE } }),
      Ride.countDocuments({ createdAt: { $gte: startOfDay } }),
      Ride.countDocuments({ status: 'COMPLETED', createdAt: { $gte: startOfDay } }),
      Ride.countDocuments({ status: 'CANCELLED', createdAt: { $gte: startOfDay } }),
      Transaction.aggregate([
        { $match: { type: 'PLATFORM_FEE', createdAt: { $gte: startOfDay } } },
        { $group: { _id: null, total: { $sum: '$amountPaise' } } },
      ]),
    ]);

  const matchAgg = await Ride.aggregate([
    { $match: { status: { $in: ['ACCEPTED', 'ARRIVED', 'STARTED', 'COMPLETED'] }, acceptedAt: { $ne: null } } },
    { $project: { ms: { $subtract: ['$acceptedAt', '$createdAt'] } } },
    { $group: { _id: null, avgMs: { $avg: '$ms' } } },
  ]);

  const fareAgg = await Ride.aggregate([
    { $match: { status: 'COMPLETED' } },
    { $group: { _id: null, avgFare: { $avg: '$fare.total' }, count: { $sum: 1 }, revenue: { $sum: '$fare.total' } } },
  ]);

  return ok(res, {
    date: startOfDay.toLocaleDateString("en-CA"),
    onlineCaptains: captains.filter((c) => c.status === 'ONLINE').length,
    onTripCaptains: captains.filter((c) => c.status === 'ON_TRIP').length,
    totalCaptains: captains.length,
    approvedCaptains: captains.filter((c) => c.approved).length,
    captainUsers: users,
    activeRides,
    ridesToday,
    completedToday,
    cancelledToday,
    cancellationRatePct: ridesToday ? Math.round((cancelledToday / ridesToday) * 1000) / 10 : 0,
    avgMatchTimeS: Math.round((matchAgg?.[0]?.avgMs || 0) / 1000),
    avgFarePaise: Math.round(fareAgg?.[0]?.avgFare || 0),
    completedRidesTotal: fareAgg?.[0]?.count || 0,
    grossFarePaise: fareAgg?.[0]?.revenue || 0,
    platformFeeTodayPaise: platformFees?.[0]?.total || 0,
  });
}

export async function patchCaptain(req, res) {
  const { id } = req.params;
  const { approved, isActive, block, status } = req.body;
  const captain = await Captain.findById(id);
  if (!captain) throw new AppError('NOT_FOUND', 'Captain not found');
  if (typeof approved === 'boolean') captain.approved = approved;
  if (typeof isActive === 'boolean') {
    await User.updateOne({ _id: captain.userId }, { $set: { isActive } });
    if (!isActive) {
      captain.status = 'OFFLINE';
      captain.pendingOfferRideId = null;
    }
  }
  if (block === true) {
    await User.updateOne({ _id: captain.userId }, { $set: { isActive: false } });
    captain.status = 'OFFLINE';
    captain.pendingOfferRideId = null;
  }
  if (block === false) await User.updateOne({ _id: captain.userId }, { $set: { isActive: true } });
  if (status) {
    if (captain.currentRideId && status !== captain.status) {
      throw new AppError('RIDE_CONFLICT', 'Captain is on an active ride');
    }
    if (status === 'ONLINE' && !captain.approved) {
      throw new AppError('FORBIDDEN', 'Approve the captain before setting ONLINE');
    }
    if (status === 'OFFLINE') {
      captain.pendingOfferRideId = null;
      try {
        const { expirePendingOfferForCaptain } = await import('../services/dispatch.service.js');
        await expirePendingOfferForCaptain(String(captain._id));
      } catch {
        /* non fatal */
      }
    }
    captain.status = status;
  }
  await captain.save();
  return ok(res, {
    id: String(captain._id),
    approved: captain.approved,
    status: captain.status,
    isActive: (await User.findById(captain.userId).select('isActive').lean())?.isActive ?? true,
  });
}

export default { getSettingsCtrl, patchSettings, live, stats, patchCaptain };
