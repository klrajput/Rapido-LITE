#!/usr/bin/env node
/**
 * Rapido-lite captain simulator (slice B) - a standalone auto-pilot fleet.
 *
 * Run (server must be started with SIMULATOR_ENABLED=true so captains get the OTP):
 *   API_URL=http://localhost:5000 COUNT=20 ACCEPT_P=0.6 node simulator/captains.js
 *
 * Env: API_URL (default http://localhost:5000), COUNT (20), ACCEPT_P (0.6),
 *      SERVICE_CENTER ("27.4924,77.6737"), OSRM_URL, SPEED_MPS (8), PING_MS (3000),
 *      CAPTAIN_EMAIL ("captain{i}@demo.com"), CAPTAIN_PASSWORD ("Captain@123").
 *
 * Each captain: logs in -> PATCH status ONLINE -> connects the socket with the JWT ->
 * roams the OSRM route around the service centre at ~8 m/s pinging captain:location every 3 s.
 * On offer:new it accepts after 2-8 s with probability ACCEPT_P (else declines), then drives
 * to the pickup, POSTs arrived within 200 m, waits 3 s, starts with the OTP from ride:update,
 * drives to the drop, POSTs complete and roams again.
 */
import axios from 'axios';
import { io as connectSocket } from 'socket.io-client';

const API_URL = (process.env.API_URL || 'http://localhost:5000').replace(/\/+$/, '');
const API = `${API_URL}/api/v1`;
const COUNT = Math.max(1, Number(process.env.COUNT) || 20);
const ACCEPT_P = Number.isFinite(Number(process.env.ACCEPT_P)) ? Number(process.env.ACCEPT_P) : 0.6;
const EMAIL_PATTERN = process.env.CAPTAIN_EMAIL || 'captain{i}@demo.com';
const PASSWORD = process.env.CAPTAIN_PASSWORD || 'Captain@123';
const OSRM_URL = (process.env.OSRM_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
const SPEED_MPS = Number(process.env.SPEED_MPS) || 8;
const PING_MS = Number(process.env.PING_MS) || 3000;
const ROAM_RADIUS_M = Number(process.env.ROAM_RADIUS_M) || 3000;
const ARRIVE_RADIUS_M = 200;
const OFFER_ACCEPT_DELAY_MS = [2000, 8000];

const [SERVICE_LAT, SERVICE_LNG] = (process.env.SERVICE_CENTER || '27.4924,77.6737')
  .split(',')
  .map((n) => Number(n.trim()));
const SERVICE_CENTER = {
  lat: Number.isFinite(SERVICE_LAT) ? SERVICE_LAT : 27.4924,
  lng: Number.isFinite(SERVICE_LNG) ? SERVICE_LNG : 77.6737,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const rand = (min, max) => min + Math.random() * (max - min);
const log = (tag, ...args) => console.log(`[sim ${tag}]`, ...args);

const R = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;

function haversineMeters(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function bearing(from, to) {
  const dLng = toRad(to.lng - from.lng);
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
}

const interpolate = (a, b, t) => ({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });

/** Random point around a centre, `radiusM` metres away at most. */
function jitterPoint(center, radiusM) {
  const distance = rand(0.2, 1) * radiusM;
  const angle = rand(0, Math.PI * 2);
  const dLat = (distance * Math.cos(angle)) / 111320;
  const dLng = (distance * Math.sin(angle)) / (111320 * Math.cos(toRad(center.lat)));
  return { lat: center.lat + dLat, lng: center.lng + dLng };
}

const http = axios.create({ baseURL: API, timeout: 15000, validateStatus: () => true });

/** Call the REST API; throws {code} when the envelope says success:false. */
async function api(method, path, { token, body } = {}) {
  const res = await http.request({
    method,
    url: path,
    data: body,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  const json = res.data;
  if (!json || json.success !== true) {
    const err = new Error(json?.error?.message || `HTTP ${res.status} on ${method} ${path}`);
    err.code = json?.error?.code || `HTTP_${res.status}`;
    throw err;
  }
  return json.data;
}

/** OSRM route as [{lat,lng}]; straight line fallback when OSRM is unreachable. */
async function fetchRoute(from, to) {
  try {
    const url = `${OSRM_URL}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
    const res = await axios.get(url, { timeout: 6000 });
    const coords = res.data?.routes?.[0]?.geometry?.coordinates;
    if (Array.isArray(coords) && coords.length >= 2) {
      return coords.map(([lng, lat]) => ({ lng: Number(lng), lat: Number(lat) }));
    }
  } catch {
    /* fall through to the straight line */
  }
  return [from, to];
}

/**
 * Walk a polyline at ~speedMps, calling onPosition({lat,lng}, heading) every tickMs.
 * Stops early when shouldStop() is true, when within arriveRadiusM of target, or at the end.
 */
async function walkRoute(points, { shouldStop = () => false, onPosition, target = null, speedMps = SPEED_MPS, tickMs = PING_MS } = {}) {
  if (!points?.length) return { arrived: false, pos: null };
  let pos = { ...points[0] };
  let segment = 0;
  const stepM = speedMps * (tickMs / 1000);

  for (;;) {
    if (shouldStop()) return { arrived: false, pos };

    let remaining = stepM;
    while (remaining > 0 && segment < points.length - 1) {
      const next = points[segment + 1];
      const segLen = Math.max(haversineMeters(pos, next), 0.001);
      if (segLen <= remaining) {
        remaining -= segLen;
        pos = { ...next };
        segment += 1;
      } else {
        pos = interpolate(pos, next, remaining / segLen);
        remaining = 0;
      }
    }

    const heading = bearing(points[segment], points[Math.min(segment + 1, points.length - 1)]);
    if (onPosition) onPosition(pos, heading);
    if (target && haversineMeters(pos, target) <= ARRIVE_RADIUS_M) return { arrived: true, pos };
    if (segment >= points.length - 1) return { arrived: true, pos };
    await sleep(tickMs);
  }
}

class SimCaptain {
  constructor(index) {
    this.index = index;
    this.tag = `c${index}`;
    this.token = null;
    this.captainId = null;
    this.socket = null;
    this.pos = null;
    this.state = {
      busy: false,
      roamGen: 0,
      offer: null,
      pendingAction: null,
      otp: null,
      rideId: null,
      rideCancelled: false,
    };
  }

  async start() {
    const email = EMAIL_PATTERN.replace('{i}', String(this.index));
    const login = await api('POST', '/auth/login', { body: { email, password: PASSWORD } });
    this.token = login.token;
    this.captainId = login.captain?.id || null;
    this.name = login.user?.name || email;
    if (!login.captain) throw new Error('no captain profile');
    if (login.captain.approved === false) {
      log(this.tag, 'not approved, skipping');
      return;
    }

    await api('PATCH', '/captains/me/status', { token: this.token, body: { status: 'ONLINE' } });
    this.pos = jitterPoint(SERVICE_CENTER, 500);
    this.connectSocket();

    await Promise.race([
      this.ready,
      sleep(15000).then(() => {
        throw new Error('socket:ready timeout');
      }),
    ]);
    log(this.tag, 'online', this.captainId);
    this.roam().catch((err) => log(this.tag, 'roam error', err.message));
  }

  connectSocket() {
    this.ready = new Promise((resolve) => {
      this.resolveReady = resolve;
    });
    this.socket = connectSocket(API_URL, {
      auth: { token: this.token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
    });

    this.socket.on('socket:ready', (payload = {}) => {
      if (payload.captainId) this.captainId = payload.captainId;
      this.resolveReady?.();
    });
    this.socket.on('connect_error', (err) => log(this.tag, 'socket error', err.message));
    this.socket.on('disconnect', (reason) => log(this.tag, 'socket disconnected', reason));
    this.socket.on('offer:new', (offer) => {
      this.handleOffer(offer).catch((err) => log(this.tag, 'offer error', err.message));
    });
    this.socket.on('offer:result', (ack) => this.handleOfferResult(ack));
    this.socket.on('ride:update', (update) => this.handleRideUpdate(update));
  }

  emitLocation(pos, heading) {
    this.pos = pos;
    if (!this.socket?.connected) return;
    this.socket.emit('captain:location', {
      lat: Number(pos.lat.toFixed(6)),
      lng: Number(pos.lng.toFixed(6)),
      heading: Math.round(heading) % 360,
      ts: Date.now(),
    });
  }

  /** Roam random OSRM legs around the service centre until an offer is accepted. */
  async roam() {
    if (this.state.busy) return;
    const gen = ++this.state.roamGen;
    while (!this.state.busy && this.state.roamGen === gen && this.socket?.connected) {
      const from = this.pos || jitterPoint(SERVICE_CENTER, 500);
      const to = jitterPoint(SERVICE_CENTER, ROAM_RADIUS_M);
      const route = await fetchRoute(from, to);
      await walkRoute(route, {
        shouldStop: () => this.state.busy || this.state.roamGen !== gen || !this.socket?.connected,
        onPosition: (pos, heading) => this.emitLocation(pos, heading),
      });
      if (this.state.busy || this.state.roamGen !== gen) return;
      await sleep(rand(1500, 4000));
    }
  }

  async handleOffer(offer) {
    if (!offer?.rideId) return;
    if (this.state.busy || this.state.offer) {
      // Should not happen (the dispatch lock keeps one offer per captain); politely decline.
      this.socket?.emit('offer:decline', { rideId: offer.rideId });
      return;
    }
    const accept = Math.random() < ACCEPT_P;
    const delay = rand(OFFER_ACCEPT_DELAY_MS[0], OFFER_ACCEPT_DELAY_MS[1]);
    this.state.offer = offer;
    log(
      this.tag,
      `offer ${offer.rideId} fare=${offer.ride?.farePaise} pickup ${Math.round(offer.ride?.distanceToPickupM || 0)}m -> ${accept ? 'accept' : 'decline'} in ${Math.round(delay)}ms`
    );
    await sleep(delay);
    if (this.state.offer?.rideId !== offer.rideId || this.state.busy) return; // resolved elsewhere
    this.state.pendingAction = accept ? 'accept' : 'decline';
    this.socket.emit(accept ? 'offer:accept' : 'offer:decline', { rideId: offer.rideId });
  }

  handleOfferResult(ack = {}) {
    const action = this.state.pendingAction;
    this.state.pendingAction = null;
    if (action === 'decline') {
      log(this.tag, ack?.ok ? 'declined offer' : `decline failed ${ack?.error?.code || ''}`);
      this.state.offer = null;
      return;
    }
    if (action !== 'accept') return;

    if (!ack.ok) {
      log(this.tag, 'accept rejected', ack?.error?.code || 'unknown');
      this.state.offer = null;
      return;
    }
    const offer = this.state.offer;
    if (!offer) return;
    if (ack.data?.otp) this.state.otp = ack.data.otp; // demo-only OTP for simulated captains
    this.state.busy = true;
    this.state.roamGen += 1;
    this.state.rideCancelled = false;
    this.runRide(offer)
      .catch((err) => log(this.tag, 'ride flow error', err.code || err.message))
      .finally(() => {
        this.state.busy = false;
        this.state.offer = null;
        this.state.otp = null;
        this.state.rideId = null;
        this.state.rideCancelled = false;
        this.roam().catch((err) => log(this.tag, 'roam error', err.message));
      });
  }

  handleRideUpdate(update = {}) {
    const rideId = update.rideId || update.ride?.id;
    if (rideId && this.state.rideId && String(rideId) !== String(this.state.rideId) && this.state.busy) return;
    if (update.otp) this.state.otp = update.otp;
    if (update.ride?.otp) this.state.otp = update.ride.otp;
    if (['CANCELLED', 'NO_CAPTAIN'].includes(update.status) && this.state.busy) {
      const mine = !this.state.rideId || String(rideId) === String(this.state.rideId);
      if (mine) {
        log(this.tag, `ride ${rideId} ${update.status}`);
        this.state.rideCancelled = true;
      }
    }
  }

  async waitForOtp(timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (this.state.otp) return this.state.otp;
      await sleep(300);
    }
    return null;
  }

  async driveTo(target) {
    const from = this.pos || jitterPoint(SERVICE_CENTER, 500);
    const route = await fetchRoute(from, target);
    return walkRoute(route, {
      shouldStop: () => this.state.rideCancelled || !this.state.busy,
      onPosition: (pos, heading) => this.emitLocation(pos, heading),
      target,
    });
  }

  async runRide(offer) {
    const rideId = offer.rideId;
    this.state.rideId = rideId;
    const pickup = { lat: Number(offer.ride?.pickup?.lat), lng: Number(offer.ride?.pickup?.lng) };
    const drop = { lat: Number(offer.ride?.drop?.lat), lng: Number(offer.ride?.drop?.lng) };
    if (![pickup.lat, pickup.lng, drop.lat, drop.lng].every(Number.isFinite)) {
      throw new Error('offer payload has no pickup/drop coordinates');
    }
    log(this.tag, `ride ${rideId}: driving to pickup (${Math.round(haversineMeters(this.pos, pickup))}m)`);

    await this.driveTo(pickup);
    if (this.state.rideCancelled) return;
    await api('POST', `/rides/${rideId}/arrived`, { token: this.token });
    log(this.tag, `ride ${rideId}: arrived`);

    await sleep(3000);
    if (this.state.rideCancelled) return;
    const otp = await this.waitForOtp();
    if (!otp) throw new Error('OTP not received (is SIMULATOR_ENABLED=true on the server?)');
    await api('POST', `/rides/${rideId}/start`, { token: this.token, body: { otp } });
    log(this.tag, `ride ${rideId}: started with OTP`);

    await this.driveTo(drop);
    if (this.state.rideCancelled) return;
    await api('POST', `/rides/${rideId}/complete`, { token: this.token });
    log(this.tag, `ride ${rideId}: completed`);
  }

  stop() {
    this.socket?.disconnect();
  }
}

async function main() {
  log('boot', `API=${API_URL} COUNT=${COUNT} ACCEPT_P=${ACCEPT_P} OSRM=${OSRM_URL}`);
  const fleet = [];
  for (let i = 1; i <= COUNT; i += 1) {
    const captain = new SimCaptain(i);
    fleet.push(captain);
    captain.start().catch((err) => log(captain.tag, 'start failed', err.code || err.message));
    await sleep(rand(150, 400)); // stagger logins under the auth rate limit
  }

  const shutdown = () => {
    log('shutdown', 'disconnecting fleet');
    fleet.forEach((captain) => captain.stop());
    setTimeout(() => process.exit(0), 500).unref?.();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('unhandledRejection', (err) => log('unhandled', err?.message || err));
}

main().catch((err) => {
  console.error('[sim] fatal', err);
  process.exit(1);
});
