#!/usr/bin/env node
// Visualize rollout status. Read-only scan; writes content/_audit/viz-status.json.
// Usage: node tools/viz_status.mjs [--json]
//
// A topic counts as:
//   done    — src/content/visuals/<subject>/<slug>.json exists, is not `skip`, and has >=1 scene
//   skip    — file exists with a top-level "skip" reason
//   invalid — file exists but has no scenes and no skip (validator would fail)
//   missing — no visual file at all
// Batch metadata comes from content/_audit/viz-batches/*.txt (`<subject>/<slug>\t<kind>`).
// Resume rule: author every `missing` topic in a batch, then run
//   node tools/qa/test_visuals.mjs <file>   (must pass; warnings should be fixed)
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const topicsDir = path.join(root, 'src/content/topics');
const visualsDir = path.join(root, 'src/content/visuals');
const batchesDir = path.join(root, 'content/_audit/viz-batches');
const outFile = path.join(root, 'content/_audit/viz-status.json');

const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith('.json')) out.push(p);
  }
  return out;
};
const rel = (p) => path.relative(root, p).split(path.sep).join('/');
const keyOf = (p, base) => path.relative(base, p).split(path.sep).join('/').replace(/\.json$/, '');

const topics = new Map();
for (const f of walk(topicsDir)) {
  let d;
  try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  if (!d?.subject || !d?.slug) continue;
  topics.set(`${d.subject}/${d.slug}`, { subject: d.subject, slug: d.slug, title: d.title ?? '' });
}

const batches = new Map(); // key -> { file, wave, kind }
const batchFiles = fs.existsSync(batchesDir)
  ? fs.readdirSync(batchesDir).filter((f) => /^w\d.*\.txt$/.test(f)).sort()
  : [];
for (const file of batchFiles) {
  const wave = file.split('-')[0];
  for (const line of fs.readFileSync(path.join(batchesDir, file), 'utf8').split('\n')) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;
    const [key, kind = '?'] = s.split('\t');
    batches.set(key, { file, wave, kind });
  }
}

const visuals = new Map(); // key -> { skip, scenes }
for (const f of walk(visualsDir)) {
  const key = keyOf(f, visualsDir);
  let d;
  try { d = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
  if (!d) continue;
  visuals.set(key, { skip: typeof d.skip === 'string' ? d.skip : undefined, scenes: Array.isArray(d.scenes) ? d.scenes.length : 0 });
}

const statusOf = (key) => {
  const v = visuals.get(key);
  if (!v) return 'missing';
  if (v.skip) return 'skip';
  if (v.scenes > 0) return 'done';
  return 'invalid';
};

const rows = [];
for (const [key, t] of topics) {
  const b = batches.get(key);
  rows.push({ key, subject: t.subject, slug: t.slug, title: t.title, batch: b?.file ?? null, wave: b?.wave ?? 'other', kind: b?.kind ?? null, status: statusOf(key) });
}
rows.sort((a, b) => a.key.localeCompare(b.key));

const blank = () => ({ total: 0, done: 0, skip: 0, missing: 0, invalid: 0 });
const add = (o, status) => { o.total++; o[status]++; };
const totals = blank();
const byWave = {};
const bySubject = {};
for (const r of rows) {
  add(totals, r.status);
  (byWave[r.wave] ??= blank());
  add(byWave[r.wave], r.status);
  (bySubject[r.subject] ??= blank());
  add(bySubject[r.subject], r.status);
}
const batchRows = batchFiles.map((file) => {
  const wave = file.split('-')[0];
  const keys = rows.filter((r) => r.batch === file);
  const o = { file, wave, ...blank() };
  for (const r of keys) add(o, r.status);
  return o;
});
// Visual files that reference no topic (should be empty).
const orphans = [...visuals.keys()].filter((k) => !topics.has(k)).sort();

const report = { generatedAt: new Date().toISOString(), totals, byWave, bySubject, batches: batchRows, orphans, topics: rows };
fs.writeFileSync(outFile, JSON.stringify(report, null, 2) + '\n');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ totals, byWave }, null, 2));
} else {
  console.log(`Visualize status — ${report.generatedAt}`);
  console.log(`topics ${totals.total}: ${totals.done} done · ${totals.skip} skip · ${totals.missing} missing · ${totals.invalid} invalid`);
  console.log('\nby wave:');
  for (const [w, o] of Object.entries(byWave)) console.log(`  ${w.padEnd(6)} ${String(o.done).padStart(3)}/${String(o.total).padEnd(3)} done · ${o.skip} skip · ${o.missing} left`);
  console.log('\nby subject:');
  for (const [s, o] of Object.entries(bySubject).sort((a, b) => b[1].missing - a[1].missing)) {
    if (o.missing || o.invalid) console.log(`  ${s.padEnd(16)} ${String(o.missing).padStart(3)} left / ${o.total}`);
  }
  const open = batchRows.filter((b) => b.missing || b.invalid);
  console.log(`\nopen batches ${open.length}/${batchRows.length}:`);
  for (const b of open.slice(0, 24)) console.log(`  ${b.file.padEnd(10)} ${b.done}/${b.total} done · ${b.missing} left`);
  if (open.length > 24) console.log(`  … ${open.length - 24} more`);
  if (orphans.length) console.log(`\nWARNING: ${orphans.length} visual file(s) have no topic: ${orphans.join(', ')}`);
  console.log(`\nwrote ${rel(outFile)}`);
}
