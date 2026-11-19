// Job Hunt OS local e2e. Setup (scratch dir $SP, never the real config):
//   1) npx astro build --outDir $SP/dist
//   2) write $SP/wrangler.test.json: main=<repo>/worker.js, assets.directory=$SP/dist, bindings JOBS_DB (D1), FILES (R2), PROGRESS (KV),
//      vars AUTH_USER=tester AUTH_PASSWORD=test-pass-123, test VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY, CAPTURE_ALLOW_PRIVATE=1, PUSH_ALLOW_INSECURE=1
//   3) npx wrangler@3 d1 execute prep-os-jobs --local -c $SP/wrangler.test.json --persist-to $SP/state --file migrations/jobs/0001_init.sql
//   4) SP=$SP node tools/qa/jobs_e2e/mock.mjs &   (mock push service + fixture job page on :9911)
//   5) npx wrangler@3 dev --local -c $SP/wrangler.test.json --persist-to $SP/state --test-scheduled --port 8787 --ip 127.0.0.1 &
//   6) npm i playwright-core (anywhere on NODE_PATH; uses installed Google Chrome) then:
//      SP=$SP node tools/qa/jobs_e2e/run.mjs 375 && SP=$SP node tools/qa/jobs_e2e/run.mjs 1440 && SP=$SP node tools/qa/jobs_e2e/push.mjs
// API-level e2e for Web Push + scheduled() (wrangler dev --test-scheduled) against the mock push service.
import { execSync } from 'node:child_process';
const B = 'http://127.0.0.1:8787', MOCK = 'http://127.0.0.1:9911', SP = process.env.SP;
const results = []; const ok = (n, c, x = '') => { results.push({ n, c: !!c }); console.log(`${c ? 'PASS' : 'FAIL'} [push] ${n}${x ? ' — ' + x : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lr = await fetch(`${B}/login`, { method: 'POST', body: new URLSearchParams({ user: 'tester', password: 'test-pass-123', next: '/' }), redirect: 'manual' });
const cookie = lr.headers.get('set-cookie').split(';')[0];
const api = async (p, method = 'GET', body) => { const r = await fetch(`${B}/api/jobs/${p}`, { method, headers: { cookie, origin: B, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
const mlog = async () => (await fetch(`${MOCK}/log`)).json();
const cron = async () => { const r = await fetch(`${B}/__scheduled?cron=${encodeURIComponent('*/15 * * * *')}`); await sleep(1500); return r.status; };
const sql = (q) => execSync(`npx --yes wrangler@3 d1 execute prep-os-jobs --local -c ${SP}/wrangler.test.json --persist-to ${SP}/state --command ${JSON.stringify(q)}`, { cwd: SP, stdio: 'pipe' }).toString();

await api('bootstrap');
// clear existing subscriptions (from browser runs) for a clean count
sql('DELETE FROM push_subscriptions');
const sub = await (await fetch(`${MOCK}/new-sub`)).json();
const s1 = await api('push/subscribe', 'POST', sub);
ok('subscribe stored', s1.status === 200 && s1.data.devices === 1, JSON.stringify(s1.data));
const bad = await api('push/subscribe', 'POST', { endpoint: 'ftp://x', keys: {} });
ok('subscribe validates input', bad.status === 422);
await api('settings', 'PUT', { quiet: { enabled: false } });

let before = (await mlog()).length;
const t = await api('push/test', 'POST', {});
await sleep(300);
let log = await mlog();
const last = log.at(-1);
ok('test push delivered + decrypted', t.data.sent === 1 && log.length === before + 1 && last.payload?.title === 'Job Hunt OS', JSON.stringify(last?.payload));
ok('VAPID JWT verified by mock push service', last.vapidOk === true);
ok('aes128gcm + TTL headers', last.headers.enc === 'aes128gcm' && last.headers.ttl === '600');

// due reminder → scheduled() sends it once
const { data: { application: app } } = await api('applications', 'POST', { company_name: 'Cron Co', role: 'SDE', status: 'applied' });
const { data: { item: rem } } = await api('reminders', 'POST', { application_id: app.id, title: 'Follow up: Cron Co', due_at: Date.now() - 60000 });
before = (await mlog()).length;
ok('scheduled endpoint ran', (await cron()) === 200);
log = await mlog();
const got = log.slice(before).filter((e) => e.payload?.rid === rem.id);
ok('scheduled() pushed the due reminder', got.length === 1, JSON.stringify(got[0]?.payload));
ok('notification deep-links into the item', got[0]?.payload?.url === `/jobs/app/?id=${app.id}`);
before = log.length; await cron(); log = await mlog();
ok('de-duplicated: not sent twice', log.slice(before).filter((e) => e.payload?.rid === rem.id).length === 0);
const remRow = (await api(`reminders/${rem.id}`)).data.item;
ok('reminder marked sent', !!remRow.sent_at);

// snooze → re-sent when snooze ends
await api(`reminders/${rem.id}`, 'PATCH', { snooze: Date.now() - 1000 });
before = (await mlog()).length; await cron(); log = await mlog();
ok('snoozed reminder re-notifies after snooze', log.slice(before).filter((e) => e.payload?.rid === rem.id).length === 1);

// quiet hours (IST) → held back, then sent
const ist = new Date(Date.now() + 5.5 * 3600e3); const hh = (h) => String((h + 24) % 24).padStart(2, '0') + ':00';
await api('settings', 'PUT', { quiet: { enabled: true, start: hh(ist.getUTCHours() - 1), end: hh(ist.getUTCHours() + 1) } });
const { data: { item: rem2 } } = await api('reminders', 'POST', { application_id: app.id, title: 'Quiet test', due_at: Date.now() - 1000 });
before = (await mlog()).length; await cron(); log = await mlog();
ok('quiet hours: nothing sent', log.slice(before).filter((e) => e.payload?.rid === rem2.id).length === 0);
await api('settings', 'PUT', { quiet: { enabled: false } });
before = (await mlog()).length; await cron(); log = await mlog();
ok('after quiet hours: sent', log.slice(before).filter((e) => e.payload?.rid === rem2.id).length === 1);
await api('settings', 'PUT', { quiet: { enabled: true, start: '23:00', end: '08:00' } });

// stale > 14 days → "suggest Ghosted" reminder created by cron
sql(`UPDATE applications SET last_activity_at = ${Date.now() - 20 * 864e5} WHERE id = '${app.id}'`);
await cron();
const rems = (await api('reminders')).data.items.filter((r) => r.application_id === app.id && r.kind === 'stale');
ok('cron created stale (suggest Ghosted) reminder', rems.length === 1, rems[0]?.title);

// digest when many are due at once
await api('settings', 'PUT', { quiet: { enabled: false } });
for (let i = 0; i < 6; i++) await api('reminders', 'POST', { application_id: app.id, title: `Batch ${i}`, due_at: Date.now() - 1000 });
before = (await mlog()).length; await cron(); log = await mlog();
const dig = log.slice(before);
ok('many due → one digest notification', dig.length === 1 && /reminders due/.test(dig[0].payload?.title), dig[0]?.payload?.title);

// expired subscription (410) is removed
const gone = { endpoint: `${MOCK}/push/does-not-exist`, keys: sub.keys };
await api('push/subscribe', 'POST', gone);
const tt = await api('push/test', 'POST', {});
const st = (await api('push/status')).data;
ok('410 Gone subscription deleted', st.devices === 1, JSON.stringify(tt.data.results));
await api('settings', 'PUT', { quiet: { enabled: true, start: '23:00', end: '08:00' } });
// unsubscribe
const un = await api('push/unsubscribe', 'POST', { endpoint: sub.endpoint });
ok('unsubscribe', un.data.devices === 0);
// security
const r401 = await fetch(`${B}/api/jobs/push/test`, { method: 'POST' });
ok('push endpoints need login (401)', r401.status === 401);
const big = await fetch(`${B}/api/jobs/applications`, { method: 'POST', headers: { cookie, origin: B, 'content-type': 'application/json' }, body: JSON.stringify({ company_name: 'X', role: 'Y', notes: 'x'.repeat(300000) }) });
ok('JSON size limit (413)', big.status === 413);
console.log(`${results.filter((r) => r.c).length}/${results.length} passed`);
