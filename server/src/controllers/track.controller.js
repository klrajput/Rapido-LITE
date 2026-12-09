import { Ride } from '../models/Ride.js';
import { liveStore } from '../realtime/live.store.js';
import { notFound } from '../utils/errors.js';
import { ok } from '../utils/respond.js';

const ACTIVE = ['REQUESTED', 'ACCEPTED', 'ARRIVED', 'STARTED'];

/**
 * GET /track/:token - public, read-only. Exposes only captain name, bike number and position.
 * A finished/expired ride returns stopped:true so the shared page can show "trip ended".
 */
export async function track(req, res) {
  const { token } = req.params;
  const ride = await Ride.findOne({ 'share.token': token }).populate({
    path: 'captainId',
    select: 'vehicle location lastSeenAt userId',
    populate: { path: 'userId', select: 'name' },
  });
  if (!ride) throw notFound('Tracking link not found or has expired');
  if (ride.share?.expiresAt && new Date(ride.share.expiresAt).getTime() < Date.now()) {
    throw notFound('Tracking link not found or has expired');
  }

  const captain = ride.captainId;
  const live = captain?._id ? liveStore.get(captain._id) : null;
  const dbPosition =
    captain?.location?.coordinates?.length === 2
      ? { lat: captain.location.coordinates[1], lng: captain.location.coordinates[0] }
      : null;
  const position = live ? { lat: live.lat, lng: live.lng } : dbPosition;
  const updatedAt = live?.ts ? new Date(live.ts).toISOString() : captain?.lastSeenAt || ride.updatedAt;
  const stopped = !ACTIVE.includes(ride.status);

  return ok(res, {
    captainName: captain?.userId?.name || 'Captain',
    vehicleNumber: captain?.vehicle?.number || '',
    status: ride.status,
    position: position || null,
    updatedAt,
    stopped,
  });
}

export default { track };
