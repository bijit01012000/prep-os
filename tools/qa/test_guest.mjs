// Guest role (docs/GUEST.md): cookie → role, login, guest asset mapping incl. traversal attempts, API blocks, separate
// progress key, storage adapters. Pure Node (no framework):  node tools/qa/test_guest.mjs
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import worker from '../../worker.js';
import { sessionTokens, roleFromCookie, roleFromCredentials, guestAssetPath, guestLocation, guestApi, shouldClearStorage, lastRoleFromCookie,
  GUEST_PREFIX, GUEST_PROGRESS_KEY } from '../../src/server/guest.js';
import { getStore, kvAdapter, d1Adapter, DOC_KEY } from '../../src/storage/index.js';

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log(`ok ${n} - ${name}`); };
const B = 'https://prep.example';
const ENV0 = { AUTH_USER: 'owner', AUTH_PASSWORD: 'owner-pass-123', GUEST_USER: 'guest', GUEST_PASSWORD: 'fixture-guest-pass' };
const hex = (key, msg) => createHmac('sha256', key).update(msg).digest('hex');
const OWNER_TOKEN = hex(ENV0.AUTH_PASSWORD, 'prepos-session-v1');
const GUEST_TOKEN = hex(ENV0.GUEST_PASSWORD, 'prepos-guest-v1');

// ---------- mocks ----------
function mockKV() {
  const m = new Map();
  return { m, async get(k, type) { const v = m.get(k); return v == null ? null : type === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } };
}
function mockAssets(files) {
  const calls = [];
  return {
    calls,
    async fetch(req) {
      const u = new URL(req.url);
      calls.push(u.pathname);
      const p = decodeURIComponent(u.pathname);
      if (files[p] && files[p].redirect) return new Response(null, { status: 307, headers: { location: files[p].redirect } });
      if (files[p] != null) return new Response(files[p], { status: 200, headers: { 'content-type': 'text/html' } });
      return new Response('not found', { status: 404 });
    },
  };
}
const FILES = {
  '/index.html': 'OWNER-HOME', '/': 'OWNER-HOME', '/jobs/': 'OWNER-JOBS', '/learn/behavioral/q45-a-failure/': 'OWNER-PRIVATE',
  '/__guest/': 'GUEST-HOME', '/__guest/learn/java/x/': 'GUEST-LESSON', '/__guest/learn/java/x': { redirect: '/__guest/learn/java/x/' },
};
const mkEnv = (extra = {}) => ({ ...ENV0, PROGRESS: mockKV(), ASSETS: mockAssets(FILES), ...extra });
const req = (path, { method = 'GET', cookie, body, headers = {} } = {}) =>
  new Request(B + path, { method, headers: { ...(cookie ? { cookie } : {}), ...headers }, body, redirect: 'manual' });
const ownerC = `prepos=${OWNER_TOKEN}`, guestC = `prepos=${GUEST_TOKEN}`;
const call = (env, path, opts) => worker.fetch(req(path, opts), env, { waitUntil() {} });
const login = (env, user, password, cookie) => call(env, '/login', {
  method: 'POST', cookie, body: new URLSearchParams({ user, password, next: '/' }), headers: { 'content-type': 'application/x-www-form-urlencoded' } });

// ---------- tokens / roles ----------
await test('owner token unchanged (HMAC(AUTH_PASSWORD, prepos-session-v1)); guest token differs', async () => {
  const t = await sessionTokens(ENV0);
  assert.equal(t.owner, OWNER_TOKEN);
  assert.equal(t.guest, GUEST_TOKEN);
  assert.notEqual(t.owner, t.guest);
  const same = await sessionTokens({ ...ENV0, GUEST_PASSWORD: ENV0.AUTH_PASSWORD });
  assert.notEqual(same.owner, same.guest, 'same password still yields different tokens');
  assert.equal((await sessionTokens({ AUTH_USER: 'o', AUTH_PASSWORD: 'p' })).guest, null, 'no guest vars → no guest token');
});
await test('roleFromCookie', async () => {
  const t = await sessionTokens(ENV0);
  assert.equal(roleFromCookie(ownerC, t), 'owner');
  assert.equal(roleFromCookie(`a=1; ${guestC}; b=2`, t), 'guest');
  assert.equal(roleFromCookie('', t), null);
  assert.equal(roleFromCookie('prepos=' + '0'.repeat(64), t), null);
  assert.equal(roleFromCookie('xprepos=' + GUEST_TOKEN, t), null);
  assert.equal(roleFromCookie('prepos=' + GUEST_TOKEN.toUpperCase(), t), null);
  assert.equal(roleFromCookie(guestC, { owner: t.owner, guest: null }), null, 'guest disabled → guest cookie is worthless');
});
await test('roleFromCredentials', () => {
  assert.equal(roleFromCredentials('owner', 'owner-pass-123', ENV0), 'owner');
  assert.equal(roleFromCredentials('guest', 'fixture-guest-pass', ENV0), 'guest');
  assert.equal(roleFromCredentials('guest', 'owner-pass-123', ENV0), null);
  assert.equal(roleFromCredentials('owner', 'fixture-guest-pass', ENV0), null);
  assert.equal(roleFromCredentials('', '', ENV0), null);
  assert.equal(roleFromCredentials(null, undefined, ENV0), null);
  assert.equal(roleFromCredentials('guest', 'fixture-guest-pass', { AUTH_USER: 'owner', AUTH_PASSWORD: 'x' }), null, 'guest disabled');
  assert.equal(roleFromCredentials('', '', { AUTH_USER: 'owner', AUTH_PASSWORD: 'x', GUEST_USER: '', GUEST_PASSWORD: '' }), null, 'empty guest vars never match');
});

// ---------- path mapping ----------
await test('guestAssetPath: normal paths', () => {
  assert.equal(guestAssetPath('/'), '/__guest/');
  assert.equal(guestAssetPath('/learn/java/x/'), '/__guest/learn/java/x/');
  assert.equal(guestAssetPath('/learn/java/x'), '/__guest/learn/java/x');
  assert.equal(guestAssetPath('/_astro/a.B1c.js'), '/__guest/_astro/a.B1c.js');
  assert.equal(guestAssetPath('/search/Q%26A.json'), '/__guest/search/Q%26A.json');
  assert.equal(guestAssetPath('/a b/'), '/__guest/a%20b/');
});
await test('guestAssetPath: traversal / encoding attacks never leave /__guest/', () => {
  const attacks = ['/..', '/../', '/../jobs/', '/a/../../jobs/', '/%2e%2e/jobs/', '/a/%2E%2E/%2e%2e/index.html', '/a%2F..%2F..%2Fjobs%2F',
    '/..%2f..%2fjobs', '//jobs//', '///', '/.%2e/.%2e/jobs', '/./././jobs', '/learn/..%2F..%2F..%2F', '/a/..//../b'];
  for (const a of attacks) {
    const r = guestAssetPath(a);
    assert.ok(r && r.startsWith(GUEST_PREFIX + '/'), `${a} → ${r}`);
    const segs = decodeURIComponent(r).split('/');
    assert.ok(!segs.includes('..') && !segs.includes('.'), `${a} → ${r} has dot segments`);
    assert.ok(!/%2f|%5c/i.test(r.replace(/%25/g, '')), `${a} → ${r} has an encoded separator`);
  }
  assert.equal(guestAssetPath('/a%2F..%2F..%2Fjobs%2F'), '/__guest/jobs/'); // resolves INSIDE the guest tree (no /jobs there → 404)
  for (const bad of ['/%252e%252e/jobs', '/%25', '/a%5C..%5Cjobs', '/a\\..\\jobs', '/%00', '/a%0a', '/%E0%A4%A', '/%']) assert.equal(guestAssetPath(bad), null, bad);
});
await test('guestLocation strips /__guest from redirects', () => {
  assert.equal(guestLocation('/__guest/learn/x/'), '/learn/x/');
  assert.equal(guestLocation('/__guest'), '/');
  assert.equal(guestLocation('https://prep.example/__guest/a/?q=1'), 'https://prep.example/a/?q=1');
  assert.equal(guestLocation('/other/'), '/other/');
  assert.equal(guestLocation('/__guestx/'), '/__guestx/');
});
await test('guestApi + storage-clear policy + role marker', () => {
  assert.equal(guestApi('/api/progress', 'GET'), 'progress');
  assert.equal(guestApi('/api/progress', 'PUT'), 'progress');
  assert.equal(guestApi('/api/progress', 'DELETE'), 'method');
  for (const p of ['/api/progress/export', '/api/progress/import', '/api/jobs', '/api/jobs/bootstrap', '/api/bot', '/api/bot/chat', '/api/bot/status', '/api/x']) assert.equal(guestApi(p, 'GET'), 'not-found', p);
  assert.equal(guestApi('/learn/', 'GET'), null);
  assert.equal(shouldClearStorage('guest', null), true);
  assert.equal(shouldClearStorage('guest', 'owner'), true);
  assert.equal(shouldClearStorage('guest', 'guest'), false);
  assert.equal(shouldClearStorage('owner', null), false, 'owner keeps local data on a normal login');
  assert.equal(shouldClearStorage('owner', 'owner'), false);
  assert.equal(shouldClearStorage('owner', 'guest'), true);
  assert.equal(lastRoleFromCookie('a=1; prepos_role=guest'), 'guest');
  assert.equal(lastRoleFromCookie('prepos_role=admin'), null);
});

// ---------- storage ----------
await test('getStore(env, key): KV + D1 adapters bind the key; invalid keys rejected', async () => {
  const kv = mockKV();
  const env = { PROGRESS: kv };
  await getStore(env).save({ a: 1 });
  await getStore(env, GUEST_PROGRESS_KEY).save({ g: 1 });
  assert.deepEqual([...kv.m.keys()].sort(), [GUEST_PROGRESS_KEY, DOC_KEY].sort());
  assert.deepEqual(await getStore(env).load(), { a: 1 });
  assert.deepEqual(await kvAdapter(env, GUEST_PROGRESS_KEY).load(), { g: 1 });
  const rows = new Map();
  const db = { prepare(sql) { return { bind(...a) { return {
    async first() { return rows.has(a[0]) ? { doc: rows.get(a[0]) } : null; },
    async run() { assert.match(sql, /INSERT INTO progress/); rows.set(a[0], a[1]); } }; } }; } };
  const denv = { DB: db, STORAGE_BACKEND: 'd1' };
  await getStore(denv, GUEST_PROGRESS_KEY).save({ g: 2 });
  assert.equal(await getStore(denv).load(), null, 'owner doc untouched');
  assert.deepEqual(await d1Adapter(denv, GUEST_PROGRESS_KEY).load(), { g: 2 });
  for (const bad of ['', 'x', 'progress:', 'progress:a/b', 'progress:a b', 42]) assert.throws(() => getStore(env, bad), /invalid progress key/, String(bad));
});

// ---------- worker end-to-end (mocked ASSETS + KV) ----------
await test('login: same form decides the role; cookies + Clear-Site-Data', async () => {
  const env = mkEnv();
  let r = await login(env, 'guest', 'fixture-guest-pass');
  assert.equal(r.status, 303);
  let sc = r.headers.getSetCookie();
  assert.ok(sc.some((c) => c.startsWith(`prepos=${GUEST_TOKEN};`) && /HttpOnly/.test(c) && /Secure/.test(c)));
  assert.ok(sc.some((c) => c.startsWith('prepos_role=guest;')));
  assert.equal(r.headers.get('clear-site-data'), '"cache", "storage"');
  r = await login(env, 'owner', 'owner-pass-123');
  sc = r.headers.getSetCookie();
  assert.ok(sc.some((c) => c.startsWith(`prepos=${OWNER_TOKEN};`)));
  assert.equal(r.headers.get('clear-site-data'), null, 'owner login keeps local data');
  r = await login(env, 'owner', 'owner-pass-123', 'prepos_role=guest');
  assert.equal(r.headers.get('clear-site-data'), '"cache", "storage"', 'owner after guest in the same browser');
  r = await login(env, 'guest', 'wrong');
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Wrong login ID or password/);
  const noGuest = mkEnv({ GUEST_USER: undefined, GUEST_PASSWORD: undefined });
  assert.equal((await login(noGuest, 'guest', 'fixture-guest-pass')).status, 200, 'guest disabled');
  assert.equal((await call(noGuest, '/', { cookie: guestC })).status, 303, 'guest cookie is not a session when disabled');
});
await test('logout clears the guest browser data', async () => {
  const env = mkEnv();
  let r = await call(env, '/logout', { cookie: guestC });
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('clear-site-data'), '"cache", "storage"');
  r = await call(env, '/logout', { cookie: ownerC });
  assert.equal(r.headers.get('clear-site-data'), null);
});
await test('guest assets: only /__guest/*, traversal attempts stay inside, redirects rewritten', async () => {
  const env = mkEnv();
  let r = await call(env, '/', { cookie: guestC });
  assert.equal(await r.text(), 'GUEST-HOME');
  assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  r = await call(env, '/learn/java/x/', { cookie: guestC });
  assert.equal(await r.text(), 'GUEST-LESSON');
  r = await call(env, '/learn/java/x', { cookie: guestC });
  assert.equal(r.status, 307);
  assert.equal(r.headers.get('location'), '/learn/java/x/');
  for (const p of ['/jobs/', '/learn/behavioral/q45-a-failure/', '/..%2Fjobs/', '/a%2F..%2F..%2Fjobs%2F', '/%2e%2e/index.html', '//jobs/', '/__guest/../jobs/']) {
    r = await call(env, p, { cookie: guestC });
    assert.equal(r.status, 404, `${p} → ${r.status}`);
  }
  for (const p of ['/%252e%252e/jobs/', '/a%5C..%5Cjobs']) assert.equal((await call(env, p, { cookie: guestC })).status, 400, p);
  assert.ok(env.ASSETS.calls.length > 0 && env.ASSETS.calls.every((p) => p.startsWith('/__guest/')), env.ASSETS.calls.join(' '));
  assert.equal((await call(env, '/', { cookie: guestC, method: 'POST', body: 'x' })).status, 405);
});
await test('guest APIs: Jobs / Bot / export / import blocked; progress in its own key', async () => {
  const env = mkEnv();
  await env.PROGRESS.put(DOC_KEY, JSON.stringify({ v: 1, topics: { 'java.x': { status: 'done', t: 5 } }, secretNote: 'OWNER' }));
  const ownerBefore = env.PROGRESS.m.get(DOC_KEY);
  for (const [p, method] of [['/api/jobs/bootstrap', 'GET'], ['/api/jobs/applications', 'POST'], ['/api/bot/status', 'GET'], ['/api/bot/chat', 'POST'],
    ['/api/bot/threads', 'GET'], ['/api/progress/export', 'GET'], ['/api/progress/import', 'POST'], ['/api/anything', 'GET']]) {
    const r = await call(env, p, { cookie: guestC, method, body: method === 'POST' ? '{}' : undefined, headers: { 'content-type': 'application/json', origin: B } });
    assert.equal(r.status, 404, `${method} ${p} → ${r.status}`);
  }
  let r = await call(env, '/api/progress', { cookie: guestC });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).doc, null, 'guest never reads the owner doc');
  const doc = { v: 1, topics: { 'java.y': { status: 'learning', t: 10 } } };
  r = await call(env, '/api/progress', { cookie: guestC, method: 'PUT', body: JSON.stringify(doc), headers: { 'content-type': 'application/json', origin: B } });
  assert.equal(r.status, 200);
  assert.ok(env.PROGRESS.m.has(GUEST_PROGRESS_KEY));
  assert.equal(env.PROGRESS.m.get(DOC_KEY), ownerBefore, 'owner doc untouched');
  r = await call(env, '/api/progress', { cookie: guestC });
  const g = (await r.json()).doc;
  assert.ok(g.topics['java.y'] && !g.topics['java.x'] && !JSON.stringify(g).includes('OWNER'));
  r = await call(env, '/api/progress', { cookie: guestC, method: 'PUT', body: JSON.stringify(doc), headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403, 'cross-origin write');
  r = await call(env, '/api/progress', { cookie: guestC, method: 'PUT', body: JSON.stringify({ pad: 'x'.repeat(600 * 1024) }), headers: { origin: B } });
  assert.equal(r.status, 413, 'guest doc size cap');
  assert.equal((await call(env, '/api/progress', { cookie: guestC, method: 'DELETE' })).status, 405);
});
await test('owner experience unchanged: own doc, original asset paths, APIs reachable', async () => {
  const env = mkEnv();
  await env.PROGRESS.put(GUEST_PROGRESS_KEY, JSON.stringify({ v: 1, topics: { 'java.g': { status: 'done', t: 1 } } }));
  let r = await call(env, '/', { cookie: ownerC });
  assert.equal(await r.text(), 'OWNER-HOME');
  r = await call(env, '/jobs/', { cookie: ownerC });
  assert.equal(await r.text(), 'OWNER-JOBS');
  assert.deepEqual(env.ASSETS.calls, ['/', '/jobs/']);
  r = await call(env, '/api/progress', { cookie: ownerC });
  assert.equal((await r.json()).doc, null, 'owner does not see the guest doc');
  r = await call(env, '/api/progress', { cookie: ownerC, method: 'PUT', body: JSON.stringify({ v: 1, topics: {} }), headers: { origin: B } });
  assert.equal(r.status, 200);
  assert.ok(env.PROGRESS.m.has(DOC_KEY));
  r = await call(env, '/api/progress/export', { cookie: ownerC });
  assert.equal(r.status, 200);
  r = await call(env, '/api/bot/status', { cookie: ownerC });
  assert.notEqual(r.status, 401);
  assert.notEqual(r.status, 404);
});
await test('anonymous: login redirect / 401 as before; /__guest not reachable without a session', async () => {
  const env = mkEnv();
  let r = await call(env, '/learn/java/x/');
  assert.equal(r.status, 303);
  assert.match(r.headers.get('location'), /^\/login\?next=/);
  r = await call(env, '/__guest/');
  assert.equal(r.status, 303);
  for (const p of ['/api/progress', '/api/jobs/bootstrap', '/api/bot/status']) assert.equal((await call(env, p)).status, 401, p);
  r = await call(env, '/api/progress', { cookie: 'prepos=' + hex('fixture-guest-pass', 'prepos-session-v1') });
  assert.equal(r.status, 401, 'guest password with the owner token recipe is not a session');
  assert.equal(env.ASSETS.calls.length, 0);
});

console.log(`\n${n} tests passed`);
