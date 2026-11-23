// Run: node tools/qa/test_cards.mjs — card generation over the real topic JSON + scheduling + draw.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { topicCards, rate, markKnown, drawCard, weightOf, requeueGap, DAY, BOX_DAYS, hashStr, TYPES, attachExcerpts, lessonSections } from '../../src/lib/cards.js';

const root = new URL('../../src/content/topics/', import.meta.url).pathname;
const subj = JSON.parse(fs.readFileSync(new URL('../../src/content/subjects.json', import.meta.url))).subjects.map((s) => s.id);
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); f.isDirectory() ? walk(p) : p.endsWith('.json') && files.push(p); } })(root);

const all = []; const ids = new Set(); const byS = {}; const byT = { q: 0, rq: 0, x: 0, d: 0 }; let topics = 0;
const EX = { need: 0, got: 0, missingWithProse: [], words: [], bySub: {} };
const norm = (x) => String(x).replace(/\s+/g, ' ').trim();
const corpusOf = (learn) => { const out = []; (function walk(v) { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })(learn); return norm(out.join(' \n ')); };
const verbatim = (corpus, md) => md.split(/\n{2,}/).every((unit) => {
  if (corpus.includes(norm(unit))) return true;
  const frags = unit.replace(/^```\w*\n|\n```$/g, '').split(/\*\*|\n|(?<!\\)\||^- /).map((f) => norm(f.replace(/\\\|/g, '|'))).filter((f) => f.length >= 3 && !/^-+$/.test(f) && !/^(---\s*)+$/.test(f));
  return frags.every((f) => corpus.includes(f));
});
for (const f of files) {
  const t = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!subj.includes(t.subject) || String(t.id).includes('fixture')) continue;
  topics++;
  const base = topicCards({ ...t, revise: t.revise ?? {}, questions: t.questions ?? [] });
  const withEx = attachExcerpts(t, base);
  assert.deepEqual(withEx.map((c) => c[0]), base.map((c) => c[0]), `excerpts must not change card ids (${t.id})`);
  const corpus = corpusOf(t.learn ?? []);
  const hasProse = lessonSections(t).some((sec) => sec.units.some((u) => !/^```/.test(u)));
  for (const c of withEx) {
    if (c[1] !== 'rq' && c[1] !== 'd') { if (c[10]) { assert.ok(verbatim(corpus, c[10][2]), `q excerpt not verbatim ${c[0]}`); } continue; }
    EX.need++;
    const sb = (EX.bySub[t.subject] ??= { need: 0, got: 0 }); sb.need++;
    if (!c[10]) { if (hasProse) EX.missingWithProse.push(c[0]); continue; }
    EX.got++; sb.got++;
    const [title, anchor, md] = c[10];
    assert.ok(title && anchor && md.trim(), `empty excerpt ${c[0]}`);
    assert.ok(verbatim(corpus, md), `excerpt not verbatim ${c[0]}: ${md.slice(0, 120)}`);
    assert.ok(!/\S…\S/.test(md) || corpus.includes('…'), `inserted ellipsis ${c[0]}`);
    EX.words.push(md.split(/\s+/).length);
  }
  for (const c of base) {
    const [id, type, p, front, back] = c;
    assert.ok(front.trim() && back.trim(), `empty front/back ${id}`);
    assert.ok(!ids.has(id), `duplicate id ${id}`); ids.add(id);
    assert.ok(id.startsWith(p + '#'), `id prefix ${id}`);
    assert.ok(['q', 'rq', 'x', 'd'].includes(type));
    byS[t.subject] ??= { q: 0, rq: 0, x: 0, d: 0 }; byS[t.subject][type]++; byT[type]++;
    all.push({ id, subject: t.subject, topic: p, type });
  }
}
assert.ok(all.length > 100, 'cards generated');
// stable ids: hash is deterministic and whitespace/case-insensitive
assert.equal(hashStr('abc'), hashStr('abc'));
const sample = topicCards({ id: 't', subject: 'dsa', title: 'T', revise: { mustKnow: ['**Binary search** — O(log n) time, O(1) space', 'plain bullet'], memoryCue: 'cue', topQuestions: [{ q: 'What  IS it?', a: 'a' }] }, questions: [{ id: 'q-1', q: 'What is it?', a: 'ans', followUps: ['why?'], code: [{ lang: 'java', code: 'int a;' }], cue: { hook: 'h', keywords: ['ans'] } }] });
assert.deepEqual(sample.map((c) => c[0]), ['t#q:1', `t#x`, `t#d:${hashStr('binary search')}`], 'ids + dedupe of rq equal to QA question');
assert.ok(sample[0][4].includes('```java\nint a;\n```') && sample[0][5][0] === 'why?' && sample[0][6] === 'h');
assert.equal(sample[2][3], 'Idea + complexity: Binary search'); assert.equal(sample[2][4], 'O(log n) time, O(1) space');

// ---- scheduling ----
const now = 1_800_000_000_000;
let s = rate(undefined, 'right', now);
assert.equal(s.s, 'k'); assert.equal(s.b, 1); assert.equal(s.n, now + 3 * DAY); assert.equal(s.z, 1);
for (const [i, d] of [[2, 7], [3, 14], [4, 30], [5, 60], [5, 60]]) { s = rate(s, 'right', now); assert.equal(s.b, i); assert.equal(s.n, now + d * DAY); }
let w = rate(s, 'wrong', now); assert.equal(w.s, 'r'); assert.equal(w.b, 0); assert.equal(w.n, now + DAY); assert.equal(w.k, 0);
let g = rate(w, 'right', now); assert.equal(g.s, 'r'); assert.equal(g.k, 1);
assert.equal(rate(g, 'wrong', now).k, 0, 'streak resets on wrong');
g = rate(g, 'right', now); assert.equal(g.s, 'k'); assert.equal(g.b, 1); assert.equal(g.n, now + 3 * DAY);
assert.equal(rate(undefined, 'wrong', now).s, 'r');
assert.ok(rate(w, 'right', now).u > w.u, 'updatedAt strictly increases');
assert.equal(markKnown(w, now).s, 'k');
// weights
assert.equal(weightOf(undefined, now, false), 2); assert.equal(weightOf(w, now, false), 3);
assert.equal(weightOf(g, now, false), 0); assert.equal(weightOf(g, now, true), 0.3); assert.equal(weightOf({ ...g, n: now - 1 }, now, false), 3);
const gaps = new Set(Array.from({ length: 200 }, () => requeueGap())); assert.deepEqual([...gaps].sort(), [3, 4, 5, 6]);

// ---- draw ----
let seed = 42; const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const pool = all;
const share = {}; let last;
for (let i = 0; i < 4000; i++) { const c = drawCard({ cards: pool, states: {}, now, rng, lastId: last }); assert.ok(c && c.id !== last, 'never twice in a row'); last = c.id; share[c.subject] = (share[c.subject] || 0) + 1; }
const nSub = Object.keys(byS).length; const biggest = Math.max(...Object.values(byS).map((v) => v.q + v.rq + v.x + v.d));
const qa = share['interview-qa'] / 4000;
assert.ok(qa < 0.35, `interview-qa share ${qa} (sqrt weighting keeps big subjects from drowning others; ${nSub} subjects, biggest ${biggest} cards)`);
assert.ok(Object.keys(share).length === nSub, 'every subject appears');
// excludes / revision-only / mastered
const ex = new Set(pool.slice(0, pool.length - 1).map((c) => c.id));
assert.equal(drawCard({ cards: pool, states: {}, now, rng, exclude: ex }).id, pool[pool.length - 1].id);
assert.equal(drawCard({ cards: pool, states: {}, now, rng, revisionOnly: true }), null);
const st = { [pool[5].id]: rate(undefined, 'wrong', now), [pool[6].id]: rate(undefined, 'right', now) };
for (let i = 0; i < 50; i++) assert.equal(drawCard({ cards: pool, states: st, now, rng, revisionOnly: true }).id, pool[5].id);
const known = Object.fromEntries(pool.map((c) => [c.id, rate(undefined, 'right', now)]));
assert.equal(drawCard({ cards: pool, states: known, now, rng }), null, 'mastered excluded by default');
assert.ok(drawCard({ cards: pool, states: known, now, rng, includeMastered: true }));
// revision cards are drawn more often than new ones
let rev = 0; const stR = { [pool[10].id]: rate(undefined, 'wrong', now) };
const small = pool.filter((c) => c.topic === pool[10].topic);
for (let i = 0; i < 3000; i++) if (drawCard({ cards: small, states: stR, now, rng }).id === pool[10].id) rev++;
assert.ok(rev / 3000 > 1.2 / small.length, 'revision card boosted');

const rows = Object.entries(byS).sort((a, b) => (b[1].q + b[1].rq + b[1].x + b[1].d) - (a[1].q + a[1].rq + a[1].x + a[1].d));
assert.equal(EX.missingWithProse.length, 0, `rq/d cards without an excerpt although the topic has prose: ${EX.missingWithProse.slice(0, 5).join(', ')}`);
EX.words.sort((a, b) => a - b);
console.log(`excerpts: ${EX.got}/${EX.need} rq+d cards (median ${EX.words[Math.floor(EX.words.length / 2)]} words, max ${EX.words[EX.words.length - 1]}); per subject ${JSON.stringify(Object.fromEntries(Object.entries(EX.bySub).map(([k, v]) => [k, `${v.got}/${v.need}`])))}`);
console.log(`cards tests passed — ${topics} topics, ${all.length} cards`);
console.table(Object.fromEntries([...rows.map(([k, v]) => [k, { ...v, total: v.q + v.rq + v.x + v.d }]), ['TOTAL', { ...byT, total: all.length }]]));
