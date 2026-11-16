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
const C = { version: 1, resetAt: 1000, topics: { t4: { status: 'learning', bookmarked: false, difficult: false, revisions: [], lastStudied: 2000, t: { status: 2000 } } }, days: [], qa: {} };
const legacy = { version: 1, topics: { t1: { status: 'done', bookmarked: true, difficult: false, revisions: [5], lastStudied: 77 } }, days: ['2026-11-01'], recent: ['t1'], qa: {} };

const eq = (x, y, msg) => assert.deepEqual(x, y, msg);
for (const [n, x, y] of [['A,B', A, B], ['A,C', A, C], ['B,C', B, C], ['A,legacy', A, legacy]]) eq(m(x, y), m(y, x), `commutative ${n}`);
eq(m(m(A, B), C), m(A, m(B, C)), 'associative');
eq(m(m(A, B), C), m(m(C, A), B), 'associative (order)');
for (const x of [A, B, C, legacy]) { eq(m(x, x), normalize(x), 'idempotent'); eq(m(m(x, A), A), m(x, A), 'idempotent re-merge'); }

const AB = m(A, B);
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
assert.ok(!ABC.notes['n:t1'], 'reset drops older notes');
assert.ok(!ABC.topics.t2 && !ABC.topics.t3 && !ABC.qa.t1, 'reset drops older entries');
assert.ok(ABC.topics.t4, 'post-reset entries survive');
// legacy migration: stamped once, remote newer wins
assert.equal(m(legacy, { topics: { t1: { status: 'new', t: { status: 5000 } } } }).topics.t1.status, 'new');
// garbage in → no throw
assert.doesNotThrow(() => m(null, { topics: 5, days: 'x', qa: [] }));
console.log('merge tests passed');
