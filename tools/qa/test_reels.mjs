// Run: node tools/qa/test_reels.mjs — P0 set over the real topic JSON + feed rules + tiers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { topicCards, rate } from '../../src/lib/cards.js';
import { annotateP0, P0_SOURCE, P0_RULE, firstProblemCards } from '../../src/lib/p0.js';
import { nextReel, remindGap, topicTier, bucketOf } from '../../src/lib/reels.js';

const root = new URL('../../src/content/topics/', import.meta.url).pathname;
const subj = JSON.parse(fs.readFileSync(new URL('../../src/content/subjects.json', import.meta.url))).subjects.map((s) => s.id);
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); f.isDirectory() ? walk(p) : p.endsWith('.json') && files.push(p); } })(root);

const cards = []; const table = {}; const topics = [];
let aiTagged = 0, aiFlagged = 0, trendTagged = 0, trendFlagged = 0;
for (const f of files) {
  const t = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!subj.includes(t.subject) || String(t.id).includes('fixture')) continue;
  topics.push(t);
  const cs = annotateP0(t, topicCards({ ...t, revise: t.revise ?? {}, questions: t.questions ?? [] }));
  const row = (table[t.subject] ??= { cards: 0, source: 0, rule: 0, p0: 0 });
  for (const c of cs) {
    row.cards++; if (c[8] === P0_SOURCE) row.source++; if (c[8] === P0_RULE) row.rule++; if (c[8]) row.p0++;
    cards.push({ id: c[0], subject: t.subject, topic: t.id, type: c[1], p0: c[8] });
  }
  const byId = new Map(cs.map((c) => [c[0], c]));
  // ---- every SOURCE-P0 item must be in the P0 set ----
  (t.questions ?? []).forEach((q, i) => {
    const id = `${t.id}#q:${q.id ? String(q.id).replace(/^q-/, '') : String(i + 1)}`;
    if (t.subject === 'ai' && /\bP0\b/.test(String(q.tag ?? ''))) { aiTagged++; assert.ok(byId.get(id)?.[8], `AI P0 question missing: ${id}`); aiFlagged++; }
    if (t.subject === 'trending' && /^\s*P0\b/.test(String(q.tag ?? ''))) { trendTagged++; assert.ok(byId.get(id)?.[8], `trending P0 missing: ${id}`); trendFlagged++; }
  });
  if (t.subject === 'hld' && /P0/.test(String(t.subgroup ?? ''))) assert.ok(cs.every((c) => c[8] === P0_SOURCE), `HLD P0 topic not fully P0: ${t.id}`);
  if (t.subject === 'lld' && (t.tags ?? []).some((x) => /\bP0\b/.test(String(x)))) assert.ok(cs.every((c) => c[8] === P0_SOURCE), `LLD P0 topic not fully P0: ${t.id}`);
  if (t.subject === 'dsa') { const first = firstProblemCards(t); assert.ok([...first].every((id) => byId.get(id)?.[8]), `DSA first problems ${t.id}`); assert.ok(first.size <= 3); }
  if (t.subject === 'java' || t.subject === 'spring') assert.ok(cs.filter((c) => c[1] === 'x').every((c) => c[8]), `lecture explain card ${t.id}`);
}
assert.equal(aiTagged, 48, 'AI questions tagged P0 = 48'); assert.equal(aiFlagged, aiTagged);
assert.equal(trendFlagged, trendTagged);
const hldP0Topics = topics.filter((t) => t.subject === 'hld' && /P0/.test(String(t.subgroup ?? ''))).length;
const lldP0Topics = topics.filter((t) => t.subject === 'lld' && (t.tags ?? []).some((x) => /\bP0\b/.test(String(x)))).length;
assert.equal(hldP0Topics, 12, 'HLD P0 topics = 12'); assert.equal(lldP0Topics, 10, 'LLD P0 topics = 10');
const ids = new Set(cards.map((c) => c.id)); assert.equal(ids.size, cards.length, 'unique ids');

// ---- feed rules ----
let seed = 7; const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const now = 1_800_000_000_000;
const states = {}; const recent = []; const exclude = new Set(); const share = { remind: 0, p0: 0, fresh: 0, review: 0 };
// put 40 cards into the revision pile (due) and hide a few
cards.slice(0, 40).forEach((c) => { states[c.id] = { ...rate(undefined, 'wrong', now - 3 * 86400000), n: now - 1 }; });
const hidden = Object.fromEntries(cards.slice(100, 110).map((c) => [c.id, { v: true }]));
let sameTopic = 0, subj3 = 0, type3 = 0;
for (let i = 0; i < 2000; i++) {
  const c = nextReel({ cards, states, hidden, now, rng, recent, exclude });
  assert.ok(c, 'feed never runs dry here');
  assert.ok(!hidden[c.id], 'hidden cards never shown');
  assert.ok(!exclude.has(c.id), 'no repeats in a session');
  share[c.bucket]++;
  const l = recent[recent.length - 1], p = recent[recent.length - 2];
  if (l && l.topic === c.topic) sameTopic++;
  if (l && p && l.subject === p.subject && c.subject === l.subject) subj3++;
  if (l && p && l.type === p.type && c.type === l.type) type3++;
  recent.push(c); exclude.add(c.id);
}
assert.equal(sameTopic, 0, 'never the same topic twice in a row');
assert.ok(subj3 / 2000 < 0.02, `≤2 same subject in a row (violations ${subj3})`);
assert.ok(type3 / 2000 < 0.05, `types mixed (violations ${type3})`);
assert.equal(share.remind, 40, 'every due remind card is shown');
assert.ok(share.p0 / 2000 > 0.3, `P0 share ${share.p0 / 2000}`);
// filters
const fs1 = nextReel({ cards, states, now, rng, filters: { subjects: ['dsa'] } }); assert.equal(fs1.subject, 'dsa');
const fp = nextReel({ cards, states, now, rng, filters: { p0Only: true } }); assert.ok(fp.p0);
const fr = nextReel({ cards, states, now, rng, filters: { remindOnly: true } }); assert.equal(states[fr.id]?.s, 'r');
const ft = nextReel({ cards, states, now, rng, filters: { topic: cards[500].topic } }); assert.equal(ft.topic, cards[500].topic);
const fn = nextReel({ cards, states, now, rng, filters: { newOnly: true } }); assert.ok(!states[fn.id] || states[fn.id].s === 'n');
// star makes a card P0; covered (known, not due) cards leave the feed
const plain = cards.find((c) => !c.p0);
assert.equal(bucketOf(plain, undefined, now, false), 'fresh'); assert.equal(bucketOf(plain, undefined, now, true), 'p0');
assert.equal(bucketOf(plain, rate(undefined, 'right', now), now, true), null, 'covered card not due → out of the feed');
// all P0 covered → P0 share moves to new/review
const allKnown = Object.fromEntries(cards.filter((c) => c.p0).map((c) => [c.id, rate(undefined, 'right', now)]));
for (let i = 0; i < 50; i++) assert.notEqual(nextReel({ cards, states: allKnown, now, rng }).bucket, 'p0');
// remind requeue gap
const gaps = new Set(Array.from({ length: 300 }, () => remindGap())); assert.deepEqual([...gaps].sort((a, b) => a - b), [8, 9, 10, 11, 12]);
// tiers
assert.equal(topicTier({ total: 10, known: 0, acted: 0, seen: 0, p0Total: 2, p0Known: 0 }), 0);
assert.equal(topicTier({ total: 10, known: 0, acted: 0, seen: 1, p0Total: 2, p0Known: 0 }), 1);
assert.equal(topicTier({ total: 10, known: 5, acted: 5, seen: 5, p0Total: 2, p0Known: 0 }), 2);
assert.equal(topicTier({ total: 10, known: 10, acted: 10, seen: 10, p0Total: 2, p0Known: 2 }), 3);

const tot = Object.values(table).reduce((a, r) => ({ cards: a.cards + r.cards, source: a.source + r.source, rule: a.rule + r.rule, p0: a.p0 + r.p0 }), { cards: 0, source: 0, rule: 0, p0: 0 });
console.log(`reels tests passed — ${cards.length} cards, ${tot.p0} P0 (${tot.source} source + ${tot.rule} rule); AI P0 questions ${aiTagged}, HLD P0 topics ${hldP0Topics}, LLD P0 topics ${lldP0Topics}, trending P0 questions ${trendTagged}; feed mix ${JSON.stringify(Object.fromEntries(Object.entries(share).map(([k, v]) => [k, `${((v / 2000) * 100).toFixed(0)}%`])))}`);
console.table(Object.fromEntries([...Object.entries(table).sort((a, b) => b[1].p0 - a[1].p0), ['TOTAL', tot]]));
