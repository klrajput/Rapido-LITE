#!/usr/bin/env node
/**
 * Headless UI smoke + screenshot suite for the redesigned frontend.
 *
 *   BASE=http://localhost:8080 node scripts/ui-screenshots.mjs
 *
 * For every viewport (390x844 phone, 1440x900 desktop) and every role it logs in through the real
 * API, opens the screen, waits for data + map tiles, records console errors / tile counts and saves
 * a PNG into OUT (default docs/screenshots/ui). Exit code 1 if a page has a runtime error.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://localhost:8080').replace(/\/$/, '');
const OUT = process.env.OUT || 'docs/screenshots/ui';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const VIEWPORTS = [
  { name: 'mobile', w: 390, h: 844 },
  { name: 'desktop', w: 1440, h: 900 },
];
const CREDS = {
  RIDER: ['rider1@demo.com', 'Rider@123'],
  CAPTAIN: ['captain1@demo.com', 'Captain@123'],
  ADMIN: ['admin@demo.com', 'Admin@123'],
};
const ROUTES = [
  { role: 'RIDER', path: '/rider', name: 'rider-home' },
  { role: 'RIDER', path: '/rider/history', name: 'rider-history' },
  { role: 'RIDER', path: '/rider/wallet', name: 'rider-wallet' },
  { role: 'CAPTAIN', path: '/captain', name: 'captain-home' },
  { role: 'CAPTAIN', path: '/captain/earnings', name: 'captain-earnings' },
  { role: 'CAPTAIN', path: '/captain/onboarding', name: 'captain-onboarding' },
  { role: 'ADMIN', path: '/admin', name: 'admin-console' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

function launch(profile, w, h) {
  const port = 11000 + Math.floor(Math.random() * 400);
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--disable-crash-reporter', '--disable-breakpad',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, `--window-size=${w},${h}`,
    '--hide-scrollbars', 'about:blank',
  ], { stdio: 'ignore' });
  return { chrome, port };
}

async function connect(port) {
  let wsUrl;
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      wsUrl = (await r.json()).webSocketDebuggerUrl;
      if (wsUrl) break;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  if (!wsUrl) throw new Error('chrome devtools endpoint unavailable');
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res);
    ws.addEventListener('error', rej);
  });
  let id = 1;
  const pending = new Map();
  const errors = [];
  const tiles = { loaded: 0, requests: 0 };
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push((msg.params.exceptionDetails?.exception?.description || '').slice(0, 180));
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      const text = msg.params.entry.text || '';
      // Fast test navigations abort in-flight WebSocket handshakes; not an app error.
      if (/WebSocket connection to|WebSocket is closed|websocket error/i.test(text)) return;
      errors.push(text.slice(0, 180));
    }
    if (msg.method === 'Network.responseReceived') {
      const url = msg.params.response.url;
      if (/\.(png|webp|jpg)/.test(url) && /tile/.test(url)) {
        tiles.requests += 1;
        if (msg.params.response.status < 400) tiles.loaded += 1;
      }
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve) => {
      const next = id++;
      pending.set(next, resolve);
      ws.send(JSON.stringify({ id: next, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const { result: created } = await send('Target.createTarget', { url: 'about:blank' });
  const { result: attached } = await send('Target.attachToTarget', { targetId: created.targetId, flatten: true });
  const sessionId = attached.sessionId;
  await send('Network.enable', {}, sessionId);
  await send('Page.enable', {}, sessionId);
  await send('Runtime.enable', {}, sessionId);
  await send('Log.enable', {}, sessionId);
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    return r.result?.result?.value;
  };
  return { send, evaluate, sessionId, errors, tiles, ws, chrome: null };
}

async function main() {
  const failures = [];
  for (const vp of VIEWPORTS) {
    const profile = `/tmp/rapido-ui-${vp.name}-${Date.now()}`;
    const { chrome, port } = launch(profile, vp.w, vp.h);
    let client;
    try {
      client = await connect(port);
      client.chrome = chrome;
      await client.send('Page.navigate', { url: `${BASE}/login` }, client.sessionId);
      await sleep(4000);
      // unauthenticated screenshot
      const loginShot = await client.send('Page.captureScreenshot', { format: 'png' }, client.sessionId);
      fs.writeFileSync(path.join(OUT, `login-${vp.name}.png`), Buffer.from(loginShot.result.data, 'base64'));

      for (const route of ROUTES) {
        const [email, password] = CREDS[route.role];
        await client.evaluate(
          `(async()=>{const r=await fetch('/api/v1/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'${email}',password:'${password}'})});const d=await r.json();localStorage.setItem('rapido_token',d.data.token);localStorage.setItem('rapido_user',JSON.stringify(d.data.user));})();`
        );
        await client.evaluate(`location.href='${route.path}'`);
        await sleep(route.path.includes('onboarding') ? 6000 : 9000);
        const status = await client.evaluate(
          `(()=>{const t=document.body.innerText||'';const tiles=[...document.querySelectorAll('img.leaflet-tile')];return JSON.stringify({path:location.pathname,text:t.length,tiles:tiles.length,loaded:tiles.filter(i=>i.complete&&i.naturalWidth>0).length,hasLogout:/log out/i.test(t),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1});})()`
        );
        const info = JSON.parse(status || '{}');
        const shot = await client.send('Page.captureScreenshot', { format: 'png' }, client.sessionId);
        fs.writeFileSync(path.join(OUT, `${route.name}-${vp.name}.png`), Buffer.from(shot.result.data, 'base64'));
        console.log(
          `${vp.name.padEnd(7)} ${route.name.padEnd(20)} text=${info.text}`.padEnd(58),
          `tiles=${info.loaded}/${info.tiles}`,
          `logout=${info.hasLogout}`,
          info.overflow ? 'OVERFLOW!' : 'ok'
        );
        if (info.overflow) failures.push(`${vp.name} ${route.name}: horizontal overflow`);
      }
      if (client.errors.length) failures.push(`${vp.name}: console errors -> ${client.errors.slice(0, 3).join(' | ')}`);
    } finally {
      client?.ws?.close();
      chrome.kill();
    }
  }
  if (failures.length) {
    console.error('\nUI FAILURES:\n- ' + failures.join('\n- '));
    process.exit(1);
  }
  console.log(`\nUI OK - screenshots written to ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
