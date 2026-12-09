import { Estimate } from '../models/Estimate.js';
import { DEFAULT_SETTINGS } from '../models/Settings.js';
import { AppError, badRequest } from '../utils/errors.js';
import { roundToRupee } from '../utils/money.js';
import { geohash6, isInsideServiceArea, isValidLatLng, toPoint } from '../utils/geo.js';
import { getSettings } from './settings.service.js';
import { getRoute } from './routing.service.js';
import { getSurge, recordOpenRequest, round2 } from './surge.service.js';

/**
 * OWNER: slice C. Signatures are fixed by SPEC.md.
 * estimate({pickup,drop,riderId,paymentMethod}) -> {route,distanceM,durationS,fare,surge,estimateId,routingSource}
 * finalize(ride, actualM, actualS) -> fare
 */
const ESTIMATE_TTL_MS = 5 * 60 * 1000;
const FARE_LOCK_TOLERANCE = 0.2;

/**
 * Pure pricing formula (paise): max(minFare, roundToRupee((base + perKm*km + perMin*min) * surge)).
 * computeFare(14.2, 27, 1, DEFAULT_SETTINGS).total === 16700.
 */
export function computeFare(km, minutes, surge = 1, settings = DEFAULT_SETTINGS) {
  const s = settings || DEFAULT_SETTINGS;
  const safeKm = Math.max(0, Number(km) || 0);
  const safeMin = Math.max(0, Number(minutes) || 0);
  const base = Math.round(Number(s.baseFare) || 0);
  const distance = Math.round((Number(s.perKm) || 0) * safeKm);
  const time = Math.round((Number(s.perMin) || 0) * safeMin);
  const safeSurge = round2(Math.max(1, Number(surge) || 1));
  const raw = Math.max(Number(s.minFare) || 0, (base + distance + time) * safeSurge);
  return { base, distance, time, surge: safeSurge, total: roundToRupee(raw) };
}

const plainFare = (fare = {}) => ({
  base: Math.round(Number(fare.base) || 0),
  distance: Math.round(Number(fare.distance) || 0),
  time: Math.round(Number(fare.time) || 0),
  surge: round2(Number(fare.surge) || 1),
  total: Math.round(Number(fare.total) || 0),
});

/** Accepts {lat,lng}, {point:{coordinates:[lng,lat]}} or {coordinates:[lng,lat]}. */
export function normalizePlace(input, label = 'location') {
  if (!input || typeof input !== 'object') throw badRequest(`${label} is required`);
  let lat;
  let lng;
  if (input.lat !== undefined && input.lng !== undefined) {
    lat = Number(input.lat);
    lng = Number(input.lng);
  } else if (Array.isArray(input.point?.coordinates)) {
    lng = Number(input.point.coordinates[0]);
    lat = Number(input.point.coordinates[1]);
  } else if (Array.isArray(input.coordinates)) {
    lng = Number(input.coordinates[0]);
    lat = Number(input.coordinates[1]);
  }
  if (!isValidLatLng({ lat, lng })) throw badRequest(`${label} has invalid coordinates`);
  return { address: String(input.address || input.point?.address || ''), lat, lng };
}

async function assertInsideServiceArea(place, label) {
  const settings = await getSettings();
  if (!isInsideServiceArea(place, settings.serviceCenter, settings.serviceRadiusM)) {
    const km = Math.round(Number(settings.serviceRadiusM) / 1000);
    throw new AppError('OUT_OF_SERVICE_AREA', `${label} is outside the ${km} km service area`);
  }
  return settings;
}

export async function estimate({ pickup, drop, riderId = null, paymentMethod = 'WALLET' } = {}) {
  const p = normalizePlace(pickup, 'Pickup');
  const d = normalizePlace(drop, 'Drop');
  const settings = await assertInsideServiceArea(p, 'Pickup');
  await assertInsideServiceArea(d, 'Drop');

  const route = await getRoute(p, d);
  // Demand is recorded AFTER reading surge so this estimate is priced on previous demand only.
  const surge = await getSurge(p.lat, p.lng);
  const fare = computeFare(route.distanceM / 1000, route.durationS / 60, surge, settings);

  const expiresAt = new Date(Date.now() + ESTIMATE_TTL_MS);
  const doc = await Estimate.create({
    riderId: riderId || null,
    pickup: { address: p.address, point: toPoint(p) },
    drop: { address: d.address, point: toPoint(d) },
    route: { geometry: route.geometry || null, distanceM: route.distanceM, durationS: route.durationS },
    fare,
    surge,
    routingSource: route.source,
    expiresAt,
  });

  recordOpenRequest(geohash6(p.lat, p.lng));

  return {
    route: { geometry: route.geometry || null, distanceM: route.distanceM, durationS: route.durationS },
    distanceM: route.distanceM,
    durationS: route.durationS,
    fare,
    surge,
    estimateId: String(doc._id),
    routingSource: route.source,
    paymentMethod,
    expiresAt,
  };
}

/**
 * Fare lock: keep the booked fare when |actualKm-estKm|/estKm <= 0.20, else recompute with the
 * actual distance/minutes using the current settings document.
 */
export async function finalize(ride, actualM, actualS) {
  const settings = await getSettings({ fresh: true });
  const estKm = Number(ride?.estimatedKm) || Number(ride?.route?.distanceM || 0) / 1000;
  const actKm = Number(actualM) > 0 ? Number(actualM) / 1000 : 0;
  const booked = plainFare(ride?.fare);
  const surge = booked.surge || 1;

  const canLock = estKm > 0 && actKm > 0 && booked.total > 0;
  if (canLock && Math.abs(actKm - estKm) / estKm <= FARE_LOCK_TOLERANCE) return booked;

  const km = actKm > 0 ? actKm : estKm;
  const durationS =
    Number(actualS) > 0 ? Number(actualS) : Number(ride?.actualDurationS) || Number(ride?.route?.durationS) || 0;
  return computeFare(km, durationS / 60, surge, settings);
}

export const _internals = { ESTIMATE_TTL_MS, FARE_LOCK_TOLERANCE };

export default { estimate, finalize, computeFare, normalizePlace };
