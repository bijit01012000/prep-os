// Run: node tools/qa/test_merge.mjs   — checks commutativity, associativity, idempotence and removal propagation.
import assert from 'node:assert/strict';
import { mergeStores as m, normalize } from '../../src/lib/merge.js';

const A = { version: 1, days: ['2026-11-10', '2026-11-12'], topics: {
  t1: { status: 'learning', bookmarked: true, difficult: false, revisions: [100], nextReview: '2026-11-13', lastStudied: 500, t: { status: 400, bookmarked: 450, difficult: 100, nextReview: 300 } },
  t2: { status: 'done', bookmarked: false, difficult: true, revisions: [], lastStudied: 900, t: { status: 900, difficult: 900 } } },
  qa: { t1: { q1: { last: 700, streak: 2, due: '2026-11-18', seen: 2, updatedAt: 700 } } } };
const B = { version: 1, days: ['2026-11-11', '2026-11-12'], topics: {
  t1: { status: 'done', bookmarked: false, difficult: false, revisions: [100, 200], nextReview: '2026-11-20', lastStudied: 800, t: { status: 350, bookmarked: 600, difficult: 100, nextReview: 650 } },
  t3: { status: 'learning', bookmarked: true, difficult: false, revisions: [], lastStudied: 10, t: { status: 10, bookmarked: 10 } } },
  qa: { t1: { q1: { last: 650, streak: 0, due: '2026-11-15', seen: 3, updatedAt: 650 }, q2: { last: 1, streak: 1, due: '2026-11-16', seen: 1, updatedAt: 1 } } } };
A.notes = { 'n:t1': { md: 'old', use: true, updatedAt: 10 }, 'e:t1#q:q1': { md: 'mine A', use: true, updatedAt: 50 } };
B.notes = { 'n:t1': { md: 'new', use: true, updatedAt: 20 }, 'e:t1#q:q1': { md: '', use: false, updatedAt: 60 } };
A.plan = { cfg: { hours: { v: 4, t: 10 }, daysOff: { v: [0], t: 10 }, junk: { v: 1, t: 1 } }, checks: { '2026-11-20:warmup': { v: true, t: 30 } } };
B.plan = { cfg: { hours: { v: 6, t: 20 }, weights: { v: { hld: 2, java: 9 }, t: 5 } }, checks: { '2026-11-20:warmup': { v: false, t: 40 }, 'bad key': { v: true, t: 1 } } };
A.cards = { 'x#q:1': { s: 'r', b: 0, n: 5, z: 1, r: 0, w: 1, k: 0, l: 100, u: 100 }, 'x#q:2': { s: 'k', b: 1, n: 9, z: 1, r: 1, w: 0, k: 1, l: 50, u: 50 } };
B.cards = { 'x#q:1': { s: 'k', b: 1, n: 7, z: 2, r: 1, w: 1, k: 1, l: 200, u: 200 }, bad: { s: 'zz' } };
A.probs = { 'dsa.x#1-a': { d: true, r: false, n: '', c: 0, t: 'A', u: 10 }, 'dsa.x#2-b': { d: false, r: true, n: '2026-11-20', c: 1, t: 'B', u: 30 } };
B.probs = { 'dsa.x#1-a': { d: false, r: true, n: '2026-11-21', c: 0, t: 'A', u: 20 }, nohash: { d: true, u: 99 } };
A.p0s = { 'x#q:1': { v: true, u: 10 } }; B.p0s = { 'x#q:1': { v: false, u: 20 }, 'x#q:9': { v: true, u: 5 } };
A.reels = { t: { tA: { s: 3, c: 2, r: 1, l: 100, u: 100 } }, d: { devA: { '2026-11-20': { s: 5, c: 3, r: 1, u: 50 } } }, x: {}, g: { v: 30, u: 1 } };
B.reels = { t: { tA: { s: 9, c: 1, r: 0, l: 200, u: 200 } }, d: { devB: { '2026-11-20': { s: 7, c: 4, r: 0, u: 60 } }, devA: { '2026-11-20': { s: 4, c: 2, r: 1, u: 40 } } }, x: { 'x#q:2': { v: true, u: 9 } } };
const C = { version: 1, resetAt: 1000, topics: { t4: { status: 'learning', bookmarked: false, difficult: false, revisions: [], lastStudied: 2000, t: { status: 2000 } } }, days: [], qa: {} };
const legacy = { version: 1, topics: { t1: { status: 'done', bookmarked: true, difficult: false, revisions: [5], lastStudied: 77 } }, days: ['2026-11-01'], recent: ['t1'], qa: {} };

const eq = (x, y, msg) => assert.deepEqual(x, y, msg);
for (const [n, x, y] of [['A,B', A, B], ['A,C', A, C], ['B,C', B, C], ['A,legacy', A, legacy]]) eq(m(x, y), m(y, x), `commutative ${n}`);
eq(m(m(A, B), C), m(A, m(B, C)), 'associative');
eq(m(m(A, B), C), m(m(C, A), B), 'associative (order)');
for (const x of [A, B, C, legacy]) { eq(m(x, x), normalize(x), 'idempotent'); eq(m(m(x, A), A), m(x, A), 'idempotent re-merge'); }

const AB = m(A, B);
assert.equal(AB.plan.cfg.hours.v, 6, 'plan cfg: newer wins');
assert.deepEqual(AB.plan.cfg.daysOff.v, [0], 'plan cfg: field only on A kept');
assert.equal(AB.plan.cfg.weights.v.java, 3, 'plan weights clamped');
assert.ok(!AB.plan.cfg.junk && !AB.plan.checks['bad key'], 'unknown plan keys dropped');
assert.equal(AB.plan.checks['2026-11-20:warmup'].v, false, 'plan check: newer wins (uncheck propagates)');
assert.equal(AB.cards['x#q:1'].s, 'k', 'cards: newest u wins');
assert.ok(AB.cards['x#q:2'] && !AB.cards.bad, 'cards: A-only kept, junk dropped');
assert.deepEqual([AB.probs['dsa.x#1-a'].d, AB.probs['dsa.x#1-a'].r], [false, true], 'probs: newest u wins (un-done propagates)');
assert.ok(AB.probs['dsa.x#2-b'] && !AB.probs.nohash, 'probs: one-sided kept, invalid key dropped');
assert.equal(AB.plan.cfg.unitMin?.v, undefined);
assert.equal(AB.p0s['x#q:1'].v, false, 'p0 star: newest wins (unstar propagates)');
assert.equal(AB.reels.t.tA.s, 9, 'reels topic totals newest-wins');
assert.equal(AB.reels.d.devA['2026-11-20'].c, 3, 'device day: newest entry of that device wins');
assert.equal(AB.reels.d.devB['2026-11-20'].c, 4, 'other device kept separately (never overwritten)');
assert.equal(Object.values(AB.reels.d).reduce((n, days) => n + (days['2026-11-20']?.c ?? 0), 0), 7, 'display sum across devices');
assert.ok(AB.reels.x['x#q:2'].v && AB.reels.g.v === 30, 'hidden + goal kept');
{ const many = { reels: { d: { dev1: Object.fromEntries(Array.from({ length: 450 }, (_, i) => { const dt = new Date(2025, 0, 1 + i); return [`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`, { s: 1, c: 1, r: 0, u: i + 1 }]; })) } } };
  assert.equal(Object.keys(m(many, null).reels.d.dev1).length, 400, 'keeps 400 days per device'); }
assert.equal(AB.notes['n:t1'].md, 'new', 'notes: newer wins');
assert.equal(AB.notes['e:t1#q:q1'].md, '', 'edit reset (newer) wins');
assert.equal(AB.topics.t1.bookmarked, false, 'B removed bookmark later (t600 > t450) → removal wins');
assert.equal(AB.topics.t1.status, 'learning', 'status: A t400 > B t350');
assert.equal(AB.topics.t1.nextReview, '2026-11-20', 'nextReview: B newer');
assert.deepEqual(AB.topics.t1.revisions, [100, 200], 'revisions union');
assert.equal(AB.topics.t1.lastStudied, 800, 'lastStudied max');
assert.equal(AB.topics.t3.bookmarked, true, 'topic only on B kept');
assert.deepEqual(AB.days, ['2026-11-10', '2026-11-11', '2026-11-12'], 'days union');
assert.equal(AB.qa.t1.q1.streak, 2, 'qa: A updatedAt 700 > B 650');
assert.ok(AB.qa.t1.q2, 'qa entry from B kept');
assert.deepEqual(AB.recent, ['t2', 't1', 't3'], 'recent derived from lastStudied');
const ABC = m(AB, C);
assert.ok(!ABC.plan.cfg.hours, 'reset drops older plan settings');
assert.ok(!ABC.reels.t.tA && !ABC.p0s['x#q:1'], 'reset drops older reels + stars');
assert.ok(!ABC.probs['dsa.x#2-b'], 'reset drops older probs');
assert.ok(!ABC.cards['x#q:2'], 'reset drops older cards');
assert.ok(!ABC.notes['n:t1'], 'reset drops older notes');
assert.ok(!ABC.topics.t2 && !ABC.topics.t3 && !ABC.qa.t1, 'reset drops older entries');
assert.ok(ABC.topics.t4, 'post-reset entries survive');
// legacy migration: stamped once, remote newer wins
assert.equal(m(legacy, { topics: { t1: { status: 'new', t: { status: 5000 } } } }).topics.t1.status, 'new');
// garbage in → no throw
assert.doesNotThrow(() => m(null, { topics: 5, days: 'x', qa: [] }));
console.log('merge tests passed');

// size: 2,000 acted cards stay far below the Worker's 1 MB limit
const big = { version: 1, cards: {} };
for (let i = 0; i < 2000; i++) big.cards[`interview-qa.step-0${i % 9}-core-java-level-${i % 5}#q:q${String(i).padStart(4, '0')}`] = { s: 'r', b: 0, n: 1794800000000 + i, z: 12, r: 5, w: 7, k: 1, l: 1794700000000 + i, u: 1794700000000 + i };
const bytes = JSON.stringify(m(big, null)).length;
assert.ok(bytes < 400000, `2,000 cards doc = ${bytes} bytes`);
console.log(`cards doc (2,000 acted cards): ${(bytes / 1024).toFixed(0)} KB`);
