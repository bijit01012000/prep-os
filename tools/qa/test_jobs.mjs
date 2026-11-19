// Run: node tools/qa/test_jobs.mjs — Job Hunt OS domain logic (src/lib/jobs/*), incl. the RFC 8291 Web Push test vector.
import assert from 'node:assert/strict';
import { canTransition, transition, nextStage } from '../../src/lib/jobs/status.js';
import { evaluatePay, expectedCtc, filterByPay, payCounts, payText } from '../../src/lib/jobs/pay.js';
import { followUpReminder, roundReminders, offerReminder, staleApps, staleReminder, dueForPush, weeklyStats, snoozeUntil, funnel } from '../../src/lib/jobs/reminders.js';
import { fillTemplate, placeholders, templateVars, gmailComposeUrl, defaultTemplates } from '../../src/lib/jobs/templates.js';
import { prepTopics, extractKeywords } from '../../src/lib/jobs/prep.js';
import { buildICS, googleCalendarUrl, icsDate, foldLine, roundEvent } from '../../src/lib/jobs/ics.js';
import { checkUrl, parseJobHtml, parseJobText, sourceFromUrl, looksLoginWalled, htmlToText, payFromText } from '../../src/lib/jobs/capture.js';
import { toCSV, csvCell } from '../../src/lib/jobs/csv.js';
import { validate, validateSettings, deepMerge } from '../../src/lib/jobs/schema.js';
import { fromLocalInput, toLocalInput, inQuietHours, nextAllowed, startOfWeek, dayKey, DAY, HOUR } from '../../src/lib/jobs/time.js';
import { encryptPayload, decryptPayload, importEcKeyPair, unb64u, b64u, vapidAuth, verifyVapidJwt, sendPush, hkdf } from '../../src/lib/jobs/webpush.js';
import { DEFAULT_SETTINGS } from '../../src/lib/jobs/constants.js';

let n = 0;
const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.error(`✗ ${name}`); throw e; } };

// ---------------------------------------------------------------- time (Asia/Kolkata)
await t('IST input round-trip', () => {
  const ms = fromLocalInput('2026-11-20T10:30');
  assert.equal(new Date(ms).toISOString(), '2026-11-20T05:00:00.000Z');
  assert.equal(toLocalInput(ms), '2026-11-20T10:30');
  assert.equal(dayKey(Date.parse('2026-11-19T20:00:00Z')), '2026-11-20'); // 01:30 IST next day
  assert.equal(fromLocalInput('garbage'), null);
});
await t('quiet hours wrap midnight', () => {
  const q = { enabled: true, start: '23:00', end: '08:00' };
  assert.equal(inQuietHours(fromLocalInput('2026-11-20T23:30'), q), true);
  assert.equal(inQuietHours(fromLocalInput('2026-11-20T07:59'), q), true);
  assert.equal(inQuietHours(fromLocalInput('2026-11-20T08:00'), q), false);
  assert.equal(inQuietHours(fromLocalInput('2026-11-20T13:00'), q), false);
  assert.equal(inQuietHours(fromLocalInput('2026-11-20T23:30'), { ...q, enabled: false }), false);
  assert.equal(nextAllowed(fromLocalInput('2026-11-20T23:30'), q), fromLocalInput('2026-11-21T08:00'));
  assert.equal(nextAllowed(fromLocalInput('2026-11-21T02:00'), q), fromLocalInput('2026-11-21T08:00'));
});
await t('week starts Monday IST', () => {
  // 2026-11-22 is a Sunday
  assert.equal(startOfWeek(fromLocalInput('2026-11-22T22:00')), fromLocalInput('2026-11-16T00:00'));
  assert.equal(startOfWeek(fromLocalInput('2026-11-23T00:10')), fromLocalInput('2026-11-23T00:00'));
});

// ---------------------------------------------------------------- status pipeline
await t('transitions', () => {
  assert.equal(canTransition('wishlist', 'applied').ok, true);
  assert.equal(canTransition('applied', 'interviews').ok, true, 'skipping stages is fine');
  assert.equal(canTransition('applied', 'accepted').ok, false, 'accept needs offer');
  assert.equal(canTransition('interviews', 'wishlist').ok, false);
  assert.equal(canTransition('ghosted', 'interviews').ok, true, 'reopen');
  assert.equal(canTransition('offer', 'offer').ok, false);
  assert.equal(canTransition('offer', 'nope').ok, false);
  const r = transition({ id: 'a1', status: 'applied', applied_at: 5, max_stage: 1 }, 'screening', 100);
  assert.equal(r.ok, true);
  assert.deepEqual(r.patch.status, 'screening');
  assert.equal(r.patch.max_stage, 2);
  assert.ok(r.closeReminders.includes('follow_up'), 'a response closes the follow-up');
  const w = transition({ id: 'a1', status: 'wishlist' }, 'applied', 100);
  assert.equal(w.patch.applied_at, 100);
  assert.equal(w.closeReminders.includes('follow_up'), false);
  const rej = transition({ id: 'a1', status: 'interviews', max_stage: 3 }, 'rejected', 100);
  assert.ok(rej.closeReminders.includes('prep') && rej.closeReminders.includes('thank_you'));
  assert.equal(rej.patch.max_stage, undefined, 'terminal does not raise stage');
  assert.equal(nextStage('offer'), 'accepted');
});

// ---------------------------------------------------------------- pay evaluation
const target = { minFixed: 27, minCtc: 30, currency: 'INR', stretch: 35 };
await t('pay badge levels', () => {
  assert.equal(evaluatePay({ pay_min: 28, pay_max: 32, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 }, target).level, 'green');
  assert.equal(evaluatePay({ pay_min: 20, pay_max: 25, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 }, target).level, 'yellow', '25 is within 10% below 27');
  assert.equal(evaluatePay({ pay_min: 15, pay_max: 20, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 }, target).level, 'red');
  assert.equal(evaluatePay({ pay_min: 28, pay_max: 29, pay_basis: 'ctc', currency: 'INR', pay_disclosed: 1 }, target).level, 'yellow', 'CTC compared with CTC target');
  assert.equal(evaluatePay({ pay_disclosed: 0 }, target).level, 'yellow', 'not disclosed = yellow');
  assert.equal(evaluatePay({ pay_min: 40, pay_max: 40, pay_basis: 'ctc', currency: 'USD', pay_disclosed: 1 }, target).level, 'yellow', 'other currency = unknown');
  assert.equal(evaluatePay({ pay_min: 36, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 }, target).stretch, true);
  assert.equal(evaluatePay({ pay_min: 36 }, {}).level, 'none');
  // changing the target re-evaluates
  const job = { pay_min: 22, pay_max: 26, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 };
  assert.equal(evaluatePay(job, { minFixed: 25 }).level, 'green');
  assert.equal(evaluatePay(job, { minFixed: 28 }).level, 'yellow');
  assert.equal(evaluatePay(job, { minFixed: 40 }).level, 'red');
  // fallback to the other target when one is unset
  assert.equal(evaluatePay({ pay_max: 31, pay_basis: 'ctc', currency: 'INR', pay_disclosed: 1 }, { minFixed: 30 }).level, 'green');
});
await t('hide red + counts + text', () => {
  const apps = [
    { id: 1, pay_max: 30, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 },
    { id: 2, pay_max: 10, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 },
    { id: 3, pay_disclosed: 0 }];
  const [vis, hidden] = filterByPay(apps, target, false);
  assert.deepEqual(vis.map((a) => a.id), [1, 3]); assert.equal(hidden, 1);
  assert.equal(filterByPay(apps, target, true)[0].length, 3);
  assert.deepEqual(payCounts(apps, target), { green: 1, yellow: 1, red: 1, none: 0 });
  assert.equal(payText({ pay_min: 25, pay_max: 32, pay_basis: 'fixed', currency: 'INR', pay_disclosed: 1 }), '25–32 LPA fixed');
  assert.equal(payText({ pay_disclosed: 0 }), 'Not disclosed');
});
await t('expected CTC derives from target + playbook (synthetic numbers)', () => {
  const s = { target: { minFixed: 20, currency: 'INR', stretch: null }, playbook: { open: 24, closeLow: 22, closeHigh: 24, floor: 21, counter: 23, currentFixed: 12, currentVariablePct: 10, currentRecurring: 13.2 } };
  const e = expectedCtc(s);
  assert.equal(e.anchor, 24); assert.equal(e.counter, 23); assert.equal(e.floor, 21);
  assert.match(e.short, /^24 LPA fixed/);
  assert.equal(e.range, '23–26 LPA fixed', 'low end of the range = a number you would sign');
  assert.equal(e.numericRupees, '2400000');
  assert.match(e.current, /12 LPA fixed \+ 10% target variable \(about 13.2 recurring\)/);
  assert.ok(!JSON.stringify([e.short, e.range, e.script]).includes('21'), 'floor never appears in answers');
  // raising the target above the playbook open raises the anchor
  const e2 = expectedCtc({ ...s, target: { minFixed: 30, currency: 'INR' } });
  assert.equal(e2.anchor, 30); assert.ok(e2.counter >= 30);
  assert.equal(expectedCtc({ target: {}, playbook: {} }), null);
});

// ---------------------------------------------------------------- reminders
const S = { ...DEFAULT_SETTINGS };
const app = { id: 'app1', company_name: 'Acme', role: 'SDE II', status: 'applied', applied_at: Date.parse('2026-11-01T06:00:00Z') };
await t('follow-up N days after applying', () => {
  const r = followUpReminder(app, S);
  assert.equal(r.due_at, app.applied_at + 7 * DAY);
  assert.equal(r.dedupe_key, `fu:app1:${app.applied_at}`);
  assert.equal(followUpReminder(app, { rules: { followUpDays: 5 } }).due_at, app.applied_at + 5 * DAY);
  assert.equal(followUpReminder({ ...app, applied_at: null }, S), null);
});
await t('round: prep 3 days before + thank-you 2 h after', () => {
  const now = Date.parse('2026-11-10T00:00:00Z');
  const at = Date.parse('2026-11-20T05:00:00Z');
  const [prep, ty] = roundReminders({ id: 'r1', scheduled_at: at, duration_min: 60, kind: 'hld', title: 'HLD' }, app, S, now);
  assert.equal(prep.kind, 'prep'); assert.equal(prep.due_at, at - 3 * DAY);
  assert.equal(ty.kind, 'thank_you'); assert.equal(ty.due_at, at + HOUR + 2 * HOUR);
  // interview sooner than 3 days → prep reminder due now
  const soon = roundReminders({ id: 'r2', scheduled_at: now + DAY, duration_min: 45 }, app, S, now);
  assert.equal(soon[0].due_at, now);
  assert.notEqual(roundReminders({ id: 'r1', scheduled_at: at + HOUR }, app, S, now)[0].dedupe_key, prep.dedupe_key, 'reschedule → new key');
  assert.deepEqual(roundReminders({ id: 'r3', scheduled_at: at, status: 'cancelled' }, app, S, now), []);
});
await t('offer deadline 48 h', () => {
  const dl = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(offerReminder({ ...app, offer_deadline: dl }, S, 0).due_at, dl - 48 * HOUR);
  assert.equal(offerReminder({ ...app }, S), null);
});
await t('stale > 14 days → suggest ghosted', () => {
  const now = Date.parse('2026-11-30T00:00:00Z');
  const apps = [{ ...app, last_activity_at: now - 15 * DAY }, { ...app, id: 'x', last_activity_at: now - 3 * DAY }, { ...app, id: 'w', status: 'wishlist', last_activity_at: 0 }, { ...app, id: 'o', status: 'offer', last_activity_at: 0 }];
  const st = staleApps(apps, S, now);
  assert.deepEqual(st.map((a) => a.id), ['app1']);
  assert.match(staleReminder(st[0], S).body, /Ghosted/);
});
await t('due/snooze/dedupe', () => {
  const now = 1000;
  const rs = [{ id: 1, status: 'pending', due_at: 900 }, { id: 2, status: 'pending', due_at: 900, sent_at: 950 }, { id: 3, status: 'pending', due_at: 900, snoozed_until: 2000 }, { id: 4, status: 'done', due_at: 1 }, { id: 5, status: 'pending', due_at: 5000 }];
  assert.deepEqual(dueForPush(rs, now).map((r) => r.id), [1]);
  assert.equal(snoozeUntil('3h', 0), 3 * HOUR); assert.equal(snoozeUntil('2d', 0), 2 * DAY); assert.equal(snoozeUntil('x', 0), DAY);
});
await t('weekly goal + streak', () => {
  const now = fromLocalInput('2026-11-25T12:00'); // Wednesday
  const wk = startOfWeek(now);
  const mk = (ms, i) => ({ id: 'a' + i, applied_at: ms });
  const apps = [];
  for (let i = 0; i < 3; i++) apps.push(mk(wk + HOUR * (i + 1), 'c' + i));             // this week: 3
  for (let i = 0; i < 3; i++) apps.push(mk(wk - 7 * DAY + HOUR * (i + 1), 'p' + i));    // last week: 3
  for (let i = 0; i < 3; i++) apps.push(mk(wk - 14 * DAY + HOUR * (i + 1), 'q' + i));   // 2 weeks ago: 3
  apps.push(mk(wk - 21 * DAY + HOUR, 'r'));                                              // 3 weeks ago: 1
  const s = weeklyStats(apps, 3, now);
  assert.equal(s.thisWeek, 3); assert.equal(s.streak, 3); assert.equal(s.remaining, 0);
  const s2 = weeklyStats(apps, 4, now);
  assert.equal(s2.streak, 0); assert.equal(s2.remaining, 1);
  const s3 = weeklyStats(apps.filter((a) => !String(a.id).startsWith('ac')), 3, now);
  assert.equal(s3.thisWeek, 0); assert.equal(s3.streak, 2, 'current week not yet met → streak up to last week');
});
await t('funnel', () => {
  const f = funnel([{ applied_at: 1, max_stage: 1 }, { applied_at: 1, max_stage: 3 }, { applied_at: 1, max_stage: 4 }, { max_stage: 0 }, { applied_at: 1, max_stage: 1, status: 'rejected' }]);
  assert.deepEqual(f, { applied: 4, responded: 3, interviews: 2, offers: 1 });
});

// ---------------------------------------------------------------- templates
await t('template filling', () => {
  assert.equal(fillTemplate('Hi {{recruiter}}, {{role}} at {{ company }}', { recruiter: 'Asha', role: 'SDE', company: 'Acme' }), 'Hi Asha, SDE at Acme');
  assert.equal(fillTemplate('x {{missing}}', {}), 'x [missing]');
  assert.deepEqual(placeholders('{{a}} {{b}} {{a}}'), ['a', 'b']);
  const v = templateVars({ company_name: 'Acme', role: 'SDE II', recruiter_name: 'Asha Rao', url: 'https://x' }, { target: { minFixed: 20 }, playbook: { open: 24, counter: 23 }, profile: { name: 'Me' } });
  assert.equal(v.recruiter, 'Asha'); assert.equal(v.counter_ctc, '23 LPA'); assert.match(v.expected_ctc, /^24 LPA/);
  const tpls = defaultTemplates({});
  assert.deepEqual(tpls.map((x) => x.key), ['cold_email', 'referral_ask', 'follow_up', 'thank_you', 'offer_negotiation', 'more_time', 'accept']);
  for (const tp of tpls) assert.ok(!/\b\d{2} LPA/.test(tp.body), `no hard-coded LPA numbers in ${tp.key}`);
  const filled = fillTemplate(tpls[4].body, v);
  assert.match(filled, /23 LPA/);
  const g = new URL(gmailComposeUrl({ to: 'a@b.c', subject: 'Hi & bye', body: 'line1\nline2' }));
  assert.equal(g.searchParams.get('su'), 'Hi & bye'); assert.equal(g.searchParams.get('body'), 'line1\nline2'); assert.equal(g.searchParams.get('view'), 'cm');
});

// ---------------------------------------------------------------- prep topic matching
await t('prep topics', () => {
  const topics = [
    ['Kafka consumer groups', ['kafka', 'messaging'], 'hld', '/learn/hld/kafka/'],
    ['Rate limiter design', ['system-design'], 'hld', '/learn/hld/rate/'],
    ['Binary search', ['dsa'], 'dsa', '/learn/dsa/bs/'],
    ['Spring Security basics', ['spring', 'security'], 'spring', '/learn/spring/sec/'],
    ['Salary Negotiation Playbook', ['salary'], 'salary', '/learn/salary/p/'],
  ];
  assert.deepEqual(extractKeywords('We use Java, Spring Boot and Kafka; Redis caching.').sort(), ['java', 'kafka', 'redis', 'spring'].sort());
  const r = prepTopics({ kind: 'hld' }, { jd_text: 'Kafka, Spring Boot microservices', role: 'Backend' }, topics);
  assert.equal(r[0].title, 'Kafka consumer groups');
  assert.ok(r.some((x) => x.title.startsWith('Spring')));
  assert.ok(!r.some((x) => x.subject === 'dsa'));
  assert.equal(prepTopics({ kind: 'hr' }, {}, topics)[0].subject, 'salary');
});

// ---------------------------------------------------------------- calendar
await t('ics + google calendar', () => {
  const at = Date.parse('2026-11-20T05:00:00Z');
  const ev = roundEvent({ id: 'r1', scheduled_at: at, duration_min: 45, title: 'HLD round', interviewer: 'Ravi', link: 'https://meet.example/abc' }, { id: 'a1', company_name: 'Acme, Inc', role: 'SDE II' }, 'https://x.dev');
  const ics = buildICS([ev], at);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART:20261120T050000Z\r\n/); assert.match(ics, /DTEND:20261120T054500Z\r\n/);
  assert.match(ics, /SUMMARY:HLD round — Acme\\, Inc \(SDE II\)/);
  assert.ok(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'folded');
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(icsDate(0), '19700101T000000Z');
  assert.ok(foldLine('x'.repeat(200)).includes('\r\n '));
  const g = new URL(googleCalendarUrl(ev));
  assert.equal(g.searchParams.get('dates'), '20261120T050000Z/20261120T054500Z');
});

// ---------------------------------------------------------------- capture
const FIXTURE = `<!doctype html><html><head><title>Backend Engineer at Fixture Labs | Careers</title>
<meta property="og:site_name" content="Fixture Labs">
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":"JobPosting","title":"Senior Backend Engineer (Java)","hiringOrganization":{"@type":"Organization","name":"Fixture Labs"},
"jobLocation":[{"@type":"Place","address":{"@type":"PostalAddress","addressLocality":"Bengaluru","addressRegion":"KA","addressCountry":"IN"}}],
"jobLocationType":"TELECOMMUTE","description":"&lt;p&gt;Build &lt;b&gt;Kafka&lt;/b&gt; pipelines &amp;amp; Spring Boot services.&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Redis&lt;/li&gt;&lt;/ul&gt;",
"baseSalary":{"@type":"MonetaryAmount","currency":"INR","value":{"@type":"QuantitativeValue","minValue":2800000,"maxValue":3600000,"unitText":"YEAR"}},"datePosted":"2026-11-01"}]}</script>
</head><body><main><h1>Senior Backend Engineer</h1></main></body></html>`;
await t('capture JSON-LD JobPosting', () => {
  const f = parseJobHtml(FIXTURE, 'https://jobs.fixture.dev/1');
  assert.equal(f.title, 'Senior Backend Engineer (Java)');
  assert.equal(f.company, 'Fixture Labs');
  assert.equal(f.location, 'Bengaluru, KA, IN');
  assert.equal(f.workMode, 'remote');
  assert.match(f.jdText, /Build Kafka pipelines & Spring Boot services/); assert.match(f.jdText, /• Redis/);
  assert.deepEqual(f.pay, { min: 28, max: 36, currency: 'INR', basis: 'ctc' });
  assert.ok(f.via.includes('json-ld'));
});
await t('capture OpenGraph / <title> fallback', () => {
  const f = parseJobHtml('<html><head><meta property="og:title" content="Platform Engineer - Nimbus Cloud | LinkedIn"><meta name="description" content="Hybrid role, 25-30 LPA fixed. Go and Kubernetes."></head></html>', 'https://www.linkedin.com/jobs/view/1');
  assert.equal(f.title, 'Platform Engineer'); assert.equal(f.company, 'Nimbus Cloud');
  assert.equal(f.workMode, 'hybrid'); assert.deepEqual(f.pay, { min: 25, max: 30, currency: 'INR', basis: 'fixed' });
  const g = parseJobHtml('<title>SDE II &amp; Infra at Zeta</title>');
  assert.equal(g.title, 'SDE II & Infra'); assert.equal(g.company, 'Zeta');
  assert.doesNotThrow(() => parseJobHtml('<script type="application/ld+json">{broken</script>'));
});
await t('capture safety + sources', () => {
  assert.equal(checkUrl('ftp://x.com').ok, false);
  assert.equal(checkUrl('http://localhost:8080/a').ok, false);
  assert.equal(checkUrl('http://192.168.1.4/').ok, false);
  assert.equal(checkUrl('http://169.254.169.254/latest').ok, false);
  assert.equal(checkUrl('https://user:pw@x.com/').ok, false);
  assert.equal(checkUrl('http://127.0.0.1:9/x', { allowPrivate: true }).ok, true);
  assert.equal(checkUrl('https://boards.greenhouse.io/acme/jobs/1').ok, true);
  assert.equal(sourceFromUrl('https://www.linkedin.com/jobs/view/1'), 'linkedin');
  assert.equal(sourceFromUrl('https://www.naukri.com/job-listings-x'), 'naukri');
  assert.equal(sourceFromUrl('https://boards.greenhouse.io/acme'), 'careers');
  assert.equal(sourceFromUrl('https://wellfound.com/jobs/1'), 'wellfound');
  assert.equal(sourceFromUrl('https://x.com/someone/status/1'), 'twitter');
  assert.equal(sourceFromUrl('https://netflix.com/jobs'), 'careers', 'x.com must not match netflix.com');
  assert.equal(looksLoginWalled('https://www.linkedin.com/authwall?x', ''), true);
  assert.equal(looksLoginWalled('https://a.com/job', '<title>Sign in | Portal</title>'), true);
  assert.equal(looksLoginWalled('https://a.com/job', '<title>Backend Engineer</title>'), false);
});
await t('capture pasted text', () => {
  const f = parseJobText('Senior Java Developer at Orbit Pay\nLocation: Pune\nCTC: 32 LPA\nRemote friendly. Kafka.');
  assert.equal(f.title, 'Senior Java Developer'); assert.equal(f.company, 'Orbit Pay'); assert.equal(f.location, 'Pune');
  assert.equal(f.workMode, 'remote'); assert.deepEqual(f.pay, { min: 32, max: 32, currency: 'INR', basis: 'ctc' });
  assert.equal(htmlToText('<p>a</p><p>b</p>'), 'a\nb');
  assert.equal(payFromText('salary 999999 lakhs'), null);
});

// ---------------------------------------------------------------- csv + validation
await t('csv', () => {
  assert.equal(csvCell('a,b'), '"a,b"'); assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`); assert.equal(csvCell(-5), '-5'); assert.equal(csvCell(['a', 'b']), 'a; b');
  assert.equal(toCSV(['h1', 'h2'], [[1, null]]), 'h1,h2\r\n1,\r\n');
});
await t('validation', () => {
  assert.equal(validate('applications', { company_name: 'A' }).ok, false, 'role required');
  const ok = validate('applications', { company_name: ' Acme ', role: 'SDE', tags: 'Java, kafka,java', pay_min: '20', pay_max: 30, status: 'applied', url: 'https://a.com/x', bogus: 1 });
  assert.equal(ok.ok, true); assert.equal(ok.value.company_name, 'Acme'); assert.equal(ok.value.tags, '["java","kafka"]'); assert.equal(ok.value.pay_min, 20); assert.equal('bogus' in ok.value, false);
  assert.equal(validate('applications', { company_name: 'A', role: 'B', url: 'javascript:alert(1)' }).ok, false);
  assert.equal(validate('applications', { company_name: 'A', role: 'B', status: 'hired' }).ok, false);
  assert.equal(validate('applications', { company_name: 'A', role: 'B', pay_min: 30, pay_max: 20 }).ok, false);
  assert.equal(validate('applications', { role: 'x'.repeat(201) }, { partial: true }).ok, false);
  assert.equal(validate('rounds', { application_id: 'abcdefgh', kind: 'hld', scheduled_at: 1 }).ok, true);
  assert.equal(validate('rounds', { application_id: 'a b' }).ok, false);
  assert.equal(validate('rounds', { application_id: 'abcdefgh' }, { partial: true }).value.application_id, undefined, 'immutable on patch');
  const s = validateSettings({ target: { minFixed: '28', minCtc: null, currency: 'INR' }, quiet: { start: '23:00', end: '8:00' } });
  assert.equal(s.ok, false);
  const s2 = validateSettings({ target: { minFixed: '28', minCtc: '', currency: 'INR' }, weeklyGoal: 12, timezone: 'Asia/Kolkata' });
  assert.equal(s2.ok, true); assert.equal(s2.value.target.minFixed, 28); assert.equal(s2.value.target.minCtc, null);
  assert.equal(validateSettings({ timezone: 'Mars/Base' }).ok, false);
  assert.deepEqual(deepMerge({ a: { b: 1, c: 2 }, d: [1] }, { a: { b: 3 }, d: [2] }), { a: { b: 3, c: 2 }, d: [2] });
});

// ---------------------------------------------------------------- Web Push (RFC 8291 test vector + VAPID)
const V = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  result: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8' + '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};
await t('RFC 8291 Appendix A test vector (aes128gcm)', async () => {
  const as = await importEcKeyPair(unb64u(V.asPublic), unb64u(V.asPrivate));
  const body = await encryptPayload(unb64u(V.plaintext), { p256dh: V.uaPublic, auth: V.auth }, { salt: unb64u(V.salt), asKeys: as });
  // The RFC prints header and ciphertext separately; compare bytes.
  const expectHeader = unb64u('DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8');
  const expectCt = unb64u('8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ');
  assert.equal(body.length, 86 + expectCt.length);
  assert.equal(b64u(body.slice(0, 86)), b64u(expectHeader), 'header');
  assert.equal(b64u(body.slice(86)), b64u(expectCt), 'ciphertext');
  // intermediate values from the RFC
  const ecdh = unb64u('kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs');
  const keyInfo = unb64u('V2ViUHVzaDogaW5mbwAEJXGyvs3942BVGq8e0PTNNmwRzr5VX4m8t7GGpTM5FzFo7OLr4BhZe9MEebhuPI-OztV3ylkYfpJGmQ22ggCLDgT-M_SrDepxkU21WCP3O1SUj0EwbZIHMtu5pZpTKGSCIA5Zent7wmC6HCJ5mFgJkuk5cwAvMBKiiujwa7t45ewP');
  assert.equal(b64u(await hkdf(unb64u(V.auth), ecdh, keyInfo, 32)), 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg', 'IKM');
  const pt = await decryptPayload(body, V.uaPublic, V.uaPrivate, V.auth);
  assert.equal(new TextDecoder().decode(pt), 'When I grow up, I want to be a watermelon');
});
await t('random encryption round-trip + VAPID JWT + send', async () => {
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPub = b64u(await crypto.subtle.exportKey('raw', ua.publicKey));
  const uaPriv = (await crypto.subtle.exportKey('jwk', ua.privateKey)).d;
  const auth = b64u(crypto.getRandomValues(new Uint8Array(16)));
  const msg = JSON.stringify({ title: 'Follow up: SDE @ Acme', url: '/jobs/app/?id=x' });
  const body = await encryptPayload(new TextEncoder().encode(msg), { p256dh: uaPub, auth });
  assert.equal(new TextDecoder().decode(await decryptPayload(body, uaPub, uaPriv, auth)), msg);
  // VAPID keys
  const vk = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const vapid = { publicKey: b64u(await crypto.subtle.exportKey('raw', vk.publicKey)), privateKey: (await crypto.subtle.exportKey('jwk', vk.privateKey)).d, subject: 'mailto:noreply@example.com' };
  const { authorization, jwt } = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc', vapid, 1_800_000_000_000);
  assert.match(authorization, /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
  const claims = await verifyVapidJwt(jwt, vapid.publicKey);
  assert.equal(claims.aud, 'https://fcm.googleapis.com'); assert.equal(claims.sub, 'mailto:noreply@example.com'); assert.equal(claims.exp, 1_800_000_000 + 12 * 3600);
  // sendPush against a fake push service
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return new Response(null, { status: 201 }); };
  const r = await sendPush({ endpoint: 'https://push.example/x', p256dh: uaPub, auth }, { title: 'hi' }, vapid, { fetchImpl: fake, topic: 'r!abc' });
  assert.equal(r.ok, true);
  assert.equal(seen.init.headers['content-encoding'], 'aes128gcm'); assert.equal(seen.init.headers.ttl, '86400'); assert.equal(seen.init.headers.topic, 'rabc');
  assert.equal(JSON.parse(new TextDecoder().decode(await decryptPayload(seen.init.body, uaPub, uaPriv, auth))).title, 'hi');
  const gone = await sendPush({ endpoint: 'https://push.example/x', p256dh: uaPub, auth }, 'x', vapid, { fetchImpl: async () => new Response(null, { status: 410 }) });
  assert.equal(gone.gone, true);
});

console.log(`jobs tests passed (${n} groups)`);
