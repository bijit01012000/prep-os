#!/usr/bin/env node
// Repetition check: finds sentences (learn + questions) that appear in more than one topic,
// and repeated questions inside a single topic. Usage: node tools/dupes.mjs
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const norm = s => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const walk = (d, o = []) => { if (!fs.existsSync(d)) return o; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p, o) : p.endsWith('.json') && o.push(p); } return o; };
const strings = (v, o = []) => { if (typeof v === 'string') o.push(v); else if (Array.isArray(v)) v.forEach(x => strings(x, o)); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['revise', 'sources', 'id', 'related', 'tags'].includes(k)) strings(x, o); return o; };

const seen = new Map();
const inTopic = [];
for (const f of walk(path.join(root, 'src/content/topics')).filter(f => !f.includes('_fixture'))) {
  const t = JSON.parse(fs.readFileSync(f, 'utf8'));
  const sents = new Set();
  for (const s of strings({ learn: t.learn, questions: t.questions }).join('\n').split(/(?<=[.!?])\s+|\n+/)) {
    const n = norm(s);
    if (n.split(' ').length < 10) continue;
    sents.add(n);
  }
  for (const n of sents) { if (!seen.has(n)) seen.set(n, new Set()); seen.get(n).add(t.id); }
  const qs = new Map();
  for (const q of t.questions || []) {
    const n = norm(q.q || '');
    if (qs.has(n)) inTopic.push({ topic: t.id, question: q.q });
    qs.set(n, true);
  }
}
const cross = [...seen.entries()].filter(([, s]) => s.size > 1).map(([n, s]) => ({ sentence: n.slice(0, 160), topics: [...s] }));
fs.writeFileSync(path.join(root, 'content/_audit/dupes-report.json'), JSON.stringify({ cross, inTopic }, null, 2));
console.log(`Cross-topic repeated sentences: ${cross.length}`);
cross.slice(0, 15).forEach(c => console.log(`  · ${c.topics.join(' & ')} :: ${c.sentence}`));
console.log(`Repeated questions within a topic: ${inTopic.length}`);
inTopic.slice(0, 15).forEach(c => console.log(`  · ${c.topic} :: ${c.question}`));
process.exit(cross.length || inTopic.length ? 1 : 0);
