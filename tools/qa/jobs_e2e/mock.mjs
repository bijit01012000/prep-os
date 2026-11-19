// Job Hunt OS local e2e. Setup (scratch dir $SP, never the real config):
//   1) npx astro build --outDir $SP/dist
//   2) write $SP/wrangler.test.json: main=<repo>/worker.js, assets.directory=$SP/dist, bindings JOBS_DB (D1), FILES (R2), PROGRESS (KV),
//      vars AUTH_USER=tester AUTH_PASSWORD=test-pass-123, test VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY, CAPTURE_ALLOW_PRIVATE=1, PUSH_ALLOW_INSECURE=1
//   3) npx wrangler@3 d1 execute prep-os-jobs --local -c $SP/wrangler.test.json --persist-to $SP/state --file migrations/jobs/0001_init.sql
//   4) SP=$SP node tools/qa/jobs_e2e/mock.mjs &   (mock push service + fixture job page on :9911)
//   5) npx wrangler@3 dev --local -c $SP/wrangler.test.json --persist-to $SP/state --test-scheduled --port 8787 --ip 127.0.0.1 &
//   6) npm i playwright-core (anywhere on NODE_PATH; uses installed Google Chrome) then:
//      SP=$SP node tools/qa/jobs_e2e/run.mjs 375 && SP=$SP node tools/qa/jobs_e2e/run.mjs 1440 && SP=$SP node tools/qa/jobs_e2e/push.mjs
// Mock push service + fixture job page for local e2e.
import http from 'node:http';
import fs from 'node:fs';
import { decryptPayload, verifyVapidJwt, b64u } from '../../../src/lib/jobs/webpush.js';
const cfg = JSON.parse(fs.readFileSync(`${process.env.SP}/wrangler.test.json`));
const VAPID_PUB = cfg.vars.VAPID_PUBLIC_KEY;
const subs = new Map(); const log = [];
const FIXTURE = `<!doctype html><html><head><title>Senior Backend Engineer at Fixture Labs</title>
<meta property="og:site_name" content="Fixture Labs"><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Senior Backend Engineer (Java, Kafka)', hiringOrganization: { '@type': 'Organization', name: 'Fixture Labs' }, jobLocation: { '@type': 'Place', address: { addressLocality: 'Bengaluru', addressCountry: 'IN' } }, description: '<p>Build <b>Kafka</b> pipelines and Spring Boot microservices. Redis caching, system design.</p>', baseSalary: { '@type': 'MonetaryAmount', currency: 'INR', value: { minValue: 3000000, maxValue: 4000000, unitText: 'YEAR' } } })}</script></head><body><h1>Senior Backend Engineer</h1></body></html>`;
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/job/1') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(FIXTURE); }
  if (u.pathname === '/job/login') { res.writeHead(302, { location: '/authwall?x=1' }); return res.end(); }
  if (u.pathname === '/authwall') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<title>Sign in</title>'); }
  if (u.pathname === '/new-sub') {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const id = Math.random().toString(36).slice(2);
    const s = { endpoint: `http://127.0.0.1:9911/push/${id}`, keys: { p256dh: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), auth: b64u(crypto.getRandomValues(new Uint8Array(16))) } };
    subs.set(id, { ...s, priv: (await crypto.subtle.exportKey('jwk', kp.privateKey)).d });
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(s));
  }
  if (u.pathname === '/log') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  if (u.pathname.startsWith('/push/') && req.method === 'POST') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = new Uint8Array(Buffer.concat(chunks));
    const s = subs.get(u.pathname.slice(6));
    const entry = { at: Date.now(), headers: { enc: req.headers['content-encoding'], ttl: req.headers.ttl, urgency: req.headers.urgency, topic: req.headers.topic } };
    try {
      const m = /^vapid t=([^,]+), k=(.+)$/.exec(req.headers.authorization || '');
      entry.vapidOk = !!(m && m[2] === VAPID_PUB && (await verifyVapidJwt(m[1], VAPID_PUB))?.aud === 'http://127.0.0.1:9911');
      entry.payload = s ? JSON.parse(new TextDecoder().decode(await decryptPayload(body, s.keys.p256dh, s.priv, s.keys.auth))) : null;
    } catch (e) { entry.error = String(e); }
    log.push(entry);
    res.writeHead(s ? 201 : 410); return res.end();
  }
  res.writeHead(404); res.end();
}).listen(9911, '127.0.0.1', () => console.log('mock on 9911'));
