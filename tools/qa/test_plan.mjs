// Run: node tools/qa/test_plan.mjs — checks the plan generator on synthetic data shaped like the real corpus.
import assert from 'node:assert/strict';
import { buildPlan, paceStatus, requiredHoursForDate, dayBudget, addDays, weekday, DEFAULT_CFG, expandUnits } from '../../src/lib/plan.js';

// minutes per subject (hours × 60) split into topics
const SUBJ = { hld: 50, ai: 31, lld: 19, java: 17, spring: 15, 'interview-qa': 11, dsa: 9, behavioral: 5, 'cs-fundamentals': 2.5, 'docker-k8s': 2.5, tixolve: 2, projects: 1.4, salary: 0.8 };
const topics = []; let ord = 0;
for (const [s, h] of Object.entries(SUBJ)) {
  const n = Math.max(1, Math.round((h * 60) / 17));
  for (let i = 0; i < n; i++) topics.push({ id: `${s}.${i}`, subject: s, slug: `t${i}`, ord: ord++, title: `${s} ${i}`, diff: i % 5 === 4 ? 2 : 0, learn: Math.round((h * 60) / n), revise: 2, q: ['interview-qa', 'behavioral', 'tixolve'].includes(s) ? 8 : 0 });
}
const today = '2026-11-16'; // Monday
const base = { topics, doneIds: new Set(), cfg: { ...DEFAULT_CFG }, today };
const totalMin = topics.reduce((n, t) => n + t.learn, 0);

const P = buildPlan(base);
const learn = P.days.filter((d) => d.kind === 'learn');
const rev = P.days.filter((d) => d.kind === 'revision');
// every topic scheduled exactly once
const ids = learn.flatMap((d) => d.blocks.filter((b) => b.kind === 'learn').map((b) => b.topicId));
assert.equal(ids.length, topics.length); assert.equal(new Set(ids).size, topics.length);
// source order inside a subject is preserved (ignoring the advanced look-ahead swaps: ord distance small)
for (const s of Object.keys(SUBJ)) {
  const o = ids.filter((i) => i.startsWith(s + '.')).map((i) => topics.find((t) => t.id === i).ord);
  for (let i = 1; i < o.length; i++) assert.ok(o[i] > o[i - 1] - 4, `order ${s} ${o.slice(Math.max(0, i - 4), i + 2)}`);
}
// mixing: most days have 3+ subjects until the tail
const mixed = learn.filter((d) => d.subjects.length >= 3 && d.subjects.length <= 4).length / learn.length;
assert.ok(mixed > 0.8, `3–4 subjects/day ratio ${mixed}`);
assert.ok(learn.every((d) => d.subjects.length <= 4), 'never more than 4 subjects in a day');
// days off respected (Sunday = 0), budget respected
assert.ok(P.days.every((d) => d.kind === 'rest' || weekday(d.date) !== 0));
const b = dayBudget(300);
assert.ok(learn.every((d) => d.blocks.filter((x) => x.kind === 'learn').reduce((n, x) => n + x.minutes, 0) <= b.learn * 1.3 + 40));
// structure of a day
const d1 = learn[0]; assert.equal(d1.blocks[0].kind, 'warmup'); assert.equal(d1.blocks.at(-1).kind, 'revise');
assert.ok(learn.some((d) => d.blocks.some((x) => x.kind === 'drill')));
// revision week ≈ 10 %
assert.ok(rev.length >= 2 && rev.length <= Math.ceil(learn.length * 0.1) + 1, `revision days ${rev.length}`);
assert.ok(rev.every((d) => d.blocks.some((x) => x.kind === 'revise')));
// interview-critical subjects finish earlier than the average
const lastDay = (s) => Math.max(...learn.map((d, i) => (d.subjects.includes(s) ? i : -1)));
assert.ok(lastDay('behavioral') < lastDay('hld'), 'behavioral finishes before hld');
// roughly competitive: 166h at 5h/day (6 d/w) finishes in < 9 weeks incl. revision
const weeks = (P.days.length ? (new Date(P.summary.finishDate) - new Date(today)) / 86400000 : 0) / 7;
assert.ok(weeks < 9, `finish in ${weeks.toFixed(1)} weeks`);

// re-plan: marking topics done removes them and compresses
const done = new Set(ids.slice(0, 40));
const P2 = buildPlan({ ...base, doneIds: done });
assert.ok(P2.summary.finishDate < P.summary.finishDate, 'finish date moves earlier');
assert.ok(!P2.days.flatMap((d) => d.blocks.filter((x) => x.kind === 'learn').map((x) => x.topicId)).some((i) => done.has(i)), 'done topics leave the plan');

// today stays stable when a topic finished today is ticked
const t0 = learn[0].blocks.filter((x) => x.kind === 'learn')[0].topicId;
const P3 = buildPlan({ ...base, doneIds: new Set([t0]), doneToday: new Set([t0]) });
const today3 = P3.days[0].blocks.filter((x) => x.kind === 'learn').map((x) => x.topicId);
assert.ok(today3.includes(t0), 'done-today topic stays on today');
assert.deepEqual(today3, learn[0].blocks.filter((x) => x.kind === 'learn').map((x) => x.topicId), 'today list unchanged after ticking');

// excluded subject
const P4 = buildPlan({ ...base, cfg: { ...DEFAULT_CFG, weights: { ai: 0 } } });
assert.ok(!P4.days.flatMap((d) => d.blocks).some((x) => x.topicId?.startsWith('ai.')));
// weights: java-heavy finishes java earlier
const P5 = buildPlan({ ...base, cfg: { ...DEFAULT_CFG, weights: { java: 3 } } });
const l5 = P5.days.filter((d) => d.kind === 'learn'); const ld = (s) => Math.max(...l5.map((d, i) => (d.subjects.includes(s) ? i : -1)));
assert.ok(ld('java') < lastDay('java'), 'weight 3 pulls java earlier');

// rest day today (Sunday)
const P6 = buildPlan({ ...base, today: '2026-11-15' });
assert.equal(P6.days[0].kind, 'rest');
// target date → required hours is monotone
const h30 = requiredHoursForDate({ ...base, cfg: { ...DEFAULT_CFG, targetDate: addDays(today, 30) } });
const h60 = requiredHoursForDate({ ...base, cfg: { ...DEFAULT_CFG, targetDate: addDays(today, 60) } });
assert.ok(h30 > h60 && h60 >= 1, `required hours ${h30} > ${h60}`);
assert.equal(requiredHoursForDate({ ...base, cfg: { ...DEFAULT_CFG, targetDate: addDays(today, 3) } }), null, 'impossible target');

// pace
const cfg = { ...DEFAULT_CFG, startDate: addDays(today, -7), baseDone: 0 };
const behind = paceStatus({ topics, doneIds: new Set(), cfg, today });
assert.equal(behind.state, 'behind'); assert.ok(behind.extraPerDay > 0);
const ahead = paceStatus({ topics, doneIds: new Set(ids.slice(0, 120)), cfg, today });
assert.equal(ahead.state, 'ahead');
const finished = paceStatus({ topics, doneIds: new Set(topics.map((t) => t.id)), cfg, today });
assert.equal(finished.remainingMin, 0);
// no topics left
assert.equal(buildPlan({ ...base, doneIds: new Set(topics.map((t) => t.id)) }).days.length, 0);
// ---- per-problem planning (unit-tracked DSA topics) ----
const dsaTopics = [0, 1].map((k) => ({ id: `dsa.t${k}`, subject: 'dsa', slug: `t${k}`, ord: 1000 + k, title: `DSA ${k}`, diff: 0, learn: 40, revise: 2, q: 0,
  units: Array.from({ length: 10 }, (_, i) => [`${i + 1}-p${i}`, `Problem ${i}`, i === 0 ? 1 : 0, 0]) }));
const others = topics.filter((t) => t.subject !== 'dsa');
const probs0 = {};
const E0 = expandUnits([...others, ...dsaTopics], probs0, DEFAULT_CFG, today, new Set(), new Set());
const chunks = E0.items.filter((t) => t.parent);
assert.ok(chunks.every((c) => c.units.length >= 1 && c.units.length <= 3), '1–3 problems per block');
assert.ok(chunks.every((c) => c.units.reduce((n, u) => n + u.min, 0) <= 45 || c.units.length === 1), '≤ 45 min per block');
assert.equal(E0.unitStats.problems, 20); assert.equal(E0.unitStats.theory, 2);
assert.equal(E0.unitStats.minutes, 18 * 15 + 2 * 8, 'theory 8 min, others unitMin');
assert.ok(E0.unitStats.minutes > E0.unitStats.topicMinutes, 'per-problem estimate raises DSA hours');
assert.equal(chunks[0].anchor, '1-p0'); assert.ok(chunks[0].title.includes('P1'), 'chunk title names problem numbers');
assert.ok(!E0.items.some((t) => t.id === 'dsa.t0'), 'unit-tracked topic replaced by its chunks');
// tick problems: done ones never scheduled; chunk ids stay stable; fully done chunk leaves the plan
const probs1 = { [`dsa.t0#1-p0`]: { d: true, u: Date.now() }, [`dsa.t0#2-p1`]: { d: true, u: Date.now() } };
const E1 = expandUnits([...others, ...dsaTopics], probs1, DEFAULT_CFG, today, new Set(), new Set());
assert.deepEqual(E1.items.filter((t) => t.parent).map((c) => c.id), chunks.map((c) => c.id), 'chunk ids stable');
const c0 = E1.items.find((t) => t.id === chunks[0].id);
const pending0 = chunks[0].units.filter((u) => !probs1[`dsa.t0#${u.id}`]);
if (!pending0.length) assert.ok(E1.doneIds.has(c0.id), 'fully done chunk is done');
else assert.equal(c0.learn, pending0.reduce((n, u) => n + u.min, 0), 'partially done chunk only counts remaining problems');
const P7 = buildPlan({ topics: E1.items, doneIds: E1.doneIds, doneToday: E1.doneToday, cfg: DEFAULT_CFG, today });
const sched = P7.days.flatMap((d) => d.blocks.filter((b) => b.kind === 'learn').map((b) => b.topicId));
assert.ok(sched.some((id) => id.includes('@')), 'DSA scheduled as problem blocks');
assert.ok(!sched.some((id) => E1.doneIds.has(id)), 'done problem blocks never scheduled');
const order = sched.filter((id) => id.startsWith('dsa.t0@')); assert.deepEqual(order, [...order].sort((a, b) => E1.items.find((x) => x.id === a).ord - E1.items.find((x) => x.id === b).ord), 'problem order kept');
const E2 = expandUnits([...others, ...dsaTopics], {}, { ...DEFAULT_CFG, unitMin: 30 }, today, new Set(), new Set());
assert.ok(E2.unitStats.minutes > E0.unitStats.minutes, 'unitMin setting changes the estimate');
console.log(`DSA per-problem: ${E0.unitStats.problems} problems → ${E0.unitStats.minutes} min (topic estimate ${E0.unitStats.topicMinutes} min)`);

console.log(`plan tests passed — ${learn.length} learn days + ${rev.length} revision days, ${(totalMin / 60).toFixed(0)}h, finish ${P.summary.finishDate} (${weeks.toFixed(1)} weeks), mixed-day ratio ${(mixed * 100).toFixed(0)}%`);
