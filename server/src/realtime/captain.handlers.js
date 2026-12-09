import mongoose from 'mongoose';
import { Captain } from '../models/Captain.js';
import { Ride } from '../models/Ride.js';
import { liveStore } from './live.store.js';
import { AppError } from '../utils/errors.js';
import { emitToRide, emitToUser } from './index.js';

/**
 * OWNER: slice B. Captain socket surface:
 *  - captain:location  validated, max 1/s, written to live.store; while ON_TRIP forwarded as
 *    ride:location to the ride room at most once per 2 s.
 *  - offer:accept / offer:decline -> dispatch.service; ack via offer:result.
 *  - captain:status (OFFLINE) -> expire the pending offer so dispatch moves to the next captain.
 *  - disconnect keeps the last position (admin map decides staleness); it does not free the ride.
 */

const loadDispatch = () => import('../services/dispatch.service.js');

const isValidId = (value) => typeof value === 'string' && mongoose.isValidObjectId(value);

export function registerCaptainHandlers(_io, socket) {
  if (socket.user.role !== 'CAPTAIN' || !socket.captainId) return;
  const captainId = socket.captainId;

  const ack = (event, payload) => {
    if (socket.connected) socket.emit(event, payload);
  };
  const ackError = (err) => {
    ack('offer:result', {
      ok: false,
      error: { code: err?.code || 'RIDE_CONFLICT', message: err?.message || 'Could not process the offer' },
    });
  };

  socket.on('captain:location', async (payload = {}) => {
    const lat = Number(payload.lat);
    const lng = Number(payload.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return;

    const now = Date.now();
    if (now - (socket.lastLocationAt || 0) < 1000) return; // throttle: max 1 ping/s
    socket.lastLocationAt = now;

    const stored = liveStore.set(captainId, { lat, lng, heading: payload.heading, ts: now });
    if (!stored) return;

    // Rider-facing ride:location is throttled separately (max once per 2 s) and only while ON_TRIP.
    if (now - (socket.lastForwardAt || 0) < 2000) return;
    socket.lastForwardAt = now;
    try {
      const captain = await Captain.findById(captainId).select('currentRideId').lean();
      if (!captain?.currentRideId) return;
      const ride = await Ride.findById(captain.currentRideId).select('riderId').lean();
      const locationPayload = {
        rideId: String(captain.currentRideId),
        lat,
        lng,
        heading: Number(payload.heading) || 0,
        ts: now,
      };
      emitToRide(captain.currentRideId, 'ride:location', locationPayload);
      if (ride?.riderId) emitToUser(ride.riderId, 'ride:location', locationPayload);
    } catch {
      /* location forwarding is best effort; the ride must not fail on it */
    }
  });

  socket.on('offer:accept', async (payload = {}) => {
    const rideId = payload?.rideId;
    try {
      if (!isValidId(rideId)) throw new AppError('VALIDATION_ERROR', 'rideId is required');
      const { acceptOffer } = await loadDispatch();
      const result = await acceptOffer(rideId, captainId);
      ack('offer:result', { ok: true, data: result });
    } catch (err) {
      ackError(err);
    }
  });

  socket.on('offer:decline', async (payload = {}) => {
    const rideId = payload?.rideId;
    try {
      if (!isValidId(rideId)) throw new AppError('VALIDATION_ERROR', 'rideId is required');
      const { declineOffer } = await loadDispatch();
      await declineOffer(rideId, captainId);
      ack('offer:result', { ok: true, data: { rideId, declined: true } });
    } catch (err) {
      ackError(err);
    }
  });

  // Socket-side status switch (REST PATCH /captains/me/status clears the lock; the 15 s timer
  // is the backstop there). Going offline must expire the offer immediately.
  socket.on('captain:status', async (payload = {}) => {
    const status = String(payload?.status || '').toUpperCase();
    if (!['ONLINE', 'OFFLINE'].includes(status)) return;
    try {
      if (status === 'OFFLINE') {
        const { expirePendingOfferForCaptain } = await loadDispatch();
        await expirePendingOfferForCaptain(captainId);
        await Captain.updateOne(
          { _id: captainId },
          { $set: { status: 'OFFLINE', lastSeenAt: new Date(), pendingOfferRideId: null } }
        );
        ack('captain:status', { ok: true, data: { status } });
        return;
      }
      await Captain.updateOne({ _id: captainId }, { $set: { status: 'ONLINE', lastSeenAt: new Date() } });
      ack('captain:status', { ok: true, data: { status } });
    } catch (err) {
      ack('captain:status', {
        ok: false,
        error: { code: err?.code || 'INTERNAL', message: err?.message || 'Could not update status' },
      });
    }
  });

  socket.on('captain:online', async () => {
    try {
      await Captain.updateOne({ _id: captainId }, { $set: { status: 'ONLINE', lastSeenAt: new Date() } });
      ack('captain:status', { ok: true, data: { status: 'ONLINE' } });
    } catch {
      /* ignore */
    }
  });

  socket.on('disconnect', () => {
    // Keep the last live position so the admin map can show a stale marker; offers time out
    // on their own 15 s timer and the ride is re-dispatched to the next captain.
  });
}

export default registerCaptainHandlers;
