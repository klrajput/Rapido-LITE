#!/usr/bin/env node
/* Race proof: two riders POST /rides for the same free captain at the same instant.
   Pass condition: exactly one ride becomes ACCEPTED and the other never shares that captain. */
const API = (process.env.API_URL || 'http://localhost:5050').replace(/\/$/, '') + '/api/v1';

async function call(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json?.error?.message || `HTTP ${res.status}`), { code: json?.error?.code });
  return json.data;
}
const login = (email, password) => call('/auth/login', { method: 'POST', body: { email, password } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const admin = await login('admin@demo.com', 'Admin@123');

  // Pick a free (approved, not-on-a-trip) seeded captain so the proof is repeatable.
  let captainLogin = null;
  for (let i = 2; i <= 20; i += 1) {
    const candidate = await login(`captain${i}@demo.com`, 'Captain@123').catch(() => null);
    if (!candidate?.captain?.approved) continue;
    const me = await call('/captains/me', { token: candidate.token }).catch(() => null);
    if (me?.captain?.status !== 'ON_TRIP') {
      captainLogin = candidate;
      break;
    }
  }
  if (!captainLogin) throw new Error('no free captain available; reseed the database first');
  const captainId = captainLogin.captain.id;
  const ct = captainLogin.token;

  // Race proof requires exactly ONE free captain: force every other captain offline first
  // (captains already on a trip are busy, so they cannot take an offer anyway).
  const live = await call('/admin/live', { token: admin.token });
  for (const c of live.captains) {
    if (c.status === 'ONLINE' && c.id !== captainId) {
      await call(`/admin/captains/${c.id}`, { method: 'PATCH', token: admin.token, body: { status: 'OFFLINE' } }).catch(() => {});
    }
  }
  await call('/captains/me/status', { method: 'PATCH', token: ct, body: { status: 'ONLINE' } });
  console.log(`captains online: 1 (${captainId})`);

  const [r1, r2] = await Promise.all([login('rider2@demo.com', 'Rider@123'), login('rider3@demo.com', 'Rider@123')]);
  const mkRide = async (r, n, latOff) => {
    const est = await call('/fares/estimate', {
      method: 'POST',
      token: r.token,
      body: {
        pickup: { address: `Race pickup ${n}`, lat: 27.4924 + latOff, lng: 77.6737 },
        drop: { address: `Race drop ${n}`, lat: 27.503, lng: 77.681 },
        paymentMethod: 'CASH',
      },
    });
    return call('/rides', { method: 'POST', token: r.token, body: { estimateId: est.estimateId, paymentMethod: 'CASH' } });
  };

  const [rideA, rideB] = await Promise.all([mkRide(r1, 'A', 0.0005), mkRide(r2, 'B', -0.0005)]);
  console.log(`rides: A=${rideA.id} B=${rideB.id}`);
  // Let the dispatcher create the offers for the single free captain, then race the two accepts
  // in the same tick (well inside the 15 s offer window).
  await sleep(1500);
  const attempts = await Promise.allSettled([
    call(`/rides/${rideA.id}/accept`, { method: 'POST', token: ct }),
    call(`/rides/${rideB.id}/accept`, { method: 'POST', token: ct }),
  ]);
  await sleep(4000);
  const a = await call(`/rides/${rideA.id}`, { token: r1.token }).catch(() => null);
  const b = await call(`/rides/${rideB.id}`, { token: r2.token }).catch(() => null);
  const results = [a, b].filter(Boolean).map((r) => ({ id: r.id, status: r.status, captainId: r.captainId || null }));
  console.table(results);

  const accepted = results.filter((r) => r.status === 'ACCEPTED');
  const sameCaptain = results.length === 2 && results[0].captainId && results[0].captainId === results[1].captainId;
  const fulfilled = attempts.filter((x) => x.status === 'fulfilled').length;
  console.log(`accept calls fulfilled: ${fulfilled} / 2, accepted rides: ${accepted.length}`);

  const pass = accepted.length === 1 && !sameCaptain;
  console.log(pass ? 'RACE PASS: exactly one ride got the captain' : 'RACE FAIL');
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error('RACE ERROR:', err.message);
  process.exit(1);
});
