#!/usr/bin/env node
// Content-preservation check.
// For every topic that has raw source fragments in content/_audit/fragments/<slug>/,
// split the raw text into sentences and check each one appears (normalized) in the
// topic's learn + questions text, or is explained in the topic ledger.
//
// Fragment formats: .txt/.md (raw PDF/site text), .json/.jsonl (site blocks / row arrays;
// every string value is checked), .html (only when no .txt twin with the same stem exists).
//
// Artefact handling (source-side only; the topic text is never loosened):
//   - `NNN:` line-number prefixes from `grep -n`/`nl` extracts are stripped per line.
//   - pdftotext `-layout` column padding (3+ spaces inside a line) splits the line into cells;
//     each cell is checked on its own (wrapped cells are checked piecewise, still verbatim).
//   - `Q:` / `A:` labels at line start are dropped and start a new segment.
//   - PDF running headers/footers and letter-spaced labels ("F O L LOW- U P", "MODEL ANSWER",
//     "P0", "BASIC" …) are removed as substrings, never whole sentences.
//   - Ledger `deferredRanges: [{ file, from?, to?, ref }]` (no `from` = whole file) excludes source text that is outside the
//     demo slice — only when `ref` names an entry of the ledger's `deferred` list. Reported separately.
//   - Ledger `coverageExplained: [{ sentence, reason }]` (or any ledger text) explains a miss.
// Usage: node tools/coverage.mjs [slug ...] [--min=0.97] [--show=20]
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const args = process.argv.slice(2);
const min = Number((args.find(a => a.startsWith('--min=')) || '--min=0.97').slice(6));
const show = Number((args.find(a => a.startsWith('--show=')) || '--show=15').slice(7));
const only = args.filter(a => !a.startsWith('--'));
const trace = args.includes('--trace'); // print every sentence with its status (H hit, L ledger, K linked topic, D deferred, M missing)
const tr = (st, f, s) => { if (trace) console.log(`${st} [${f}] ${s.slice(0, 140)}`); };

const norm = s => s
  .toLowerCase()
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/[*_`#>|\\]/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// Running headers / footers / page furniture: removed as substrings.
const FURNITURE = [
  /genz career on youtube/gi,
  /subscribe for interview[^.]*\.?/gi,
  /page \d+ of \d+/gi,
  /\b(?:HLD|LLD) Interview Book(?: · Java · Complete Edition)?(?: \d+)?/g,
  /Applied AI Engineering Interview Guide · Edition \d+(?: \d+)?/g,
  /Salary Negotiation Guide \(condensed\) \| Private - for your preparation only/g,
  /\bBijit Sahu\b/g,
  /KNOWLEDGE: MAKING THE MODEL USE YOUR DATA(?: RAG end to end: grounding answers in your documents)?/g,
  /I N T E R V I E W\s+PAT T E R N S/g,
  /Scaling under load — reads, writes, hot keys, spikes/g,
  /PROBLEMS\s+Parking Lot(?:\s+CHAPTER 15)?/g,
  /P R OBL E M S · \d+ M IN/g,
];
// Letter-spaced / boxed PDF labels (case-sensitive, uppercase only).
const LABELS = ['MODEL ANSWER', 'FOLLOW-UP', 'FOLLOW-UPS', 'SAY THIS OUT LOUD', 'WHEN IT SHOWS UP', "WHAT'S GOING ON",
  'BASIC', 'INTERMEDIATE', 'ADVANCED', 'INTERVIEWER', 'YOU', 'P0', 'P1', 'P2', 'YOU WILL BE ABLE TO', 'PREREQUISITES', 'PROBLEMS'];
const spaced = w => w.split('').map(c => c === ' ' ? '\\s+' : c.replace(/[-'’]/, "[-'’]") ).join('\\s?');
const LABEL_RE = new RegExp(`(?<![A-Za-z])(?:${LABELS.sort((a, b) => b.length - a.length).map(spaced).join('|')})(?![A-Za-z])`, 'g');

function cleanLine(line) {
  let l = line.replace(/^\s*\d+:\s?/, '');          // grep -n / nl prefixes
  for (const re of FURNITURE) l = l.replace(re, ' ');
  l = l.replace(LABEL_RE, ' ');
  return l;
}

// Numbering / bullets: dropped from the start of every unit (a bare number is never content).
const NUM_RE = /^(?:Q?\d+(?:\.\d+)*[).:]?|[•·▪●-])\s+/;
const stripNum = u => { let p; do { p = u; u = u.replace(NUM_RE, ''); } while (u !== p); return u; };

// Turn raw text into checkable segments (each later split into sentences).
function segmentsFromText(text) {
  const segs = [];
  let buf = [];
  const flush = () => { if (buf.length) segs.push(buf.join(' ')); buf = []; };
  for (const raw of text.split('\n')) {
    let line = cleanLine(raw);
    if (!line.trim()) { flush(); continue; }
    if (/^\s*(?:[QA]|Ques(?:tion)?)\s*:\s*/.test(line)) { flush(); line = line.replace(/^\s*(?:[QA]|Ques(?:tion)?)\s*:\s*/, ''); }
    const trimmed = line.trim();
    // list-item / question / section numbering at line start ("2) ", "Q15.1 ", "1.13 ", "02 ") starts a new segment
    if (NUM_RE.test(trimmed)) flush();
    if (/\S\s{3,}\S/.test(trimmed)) { flush(); trimmed.split(/\s{3,}/).forEach(c => segs.push(c)); continue; }
    buf.push(trimmed);
    // a short line with no terminal punctuation is a heading/label: it ends the segment
    if (trimmed.length < 40 && !/[.!?:;,"”)\]]$/.test(trimmed)) flush();
  }
  flush();
  // inline bullets ("• a • b") are separate list items
  return segs.flatMap(x => x.split(/\s[•▪●·]\s/)).map(x => stripNum(x.trim())).filter(Boolean);
}

const SKIP_KEYS = new Set(['type', 'id', 'level', 'lang', 'variant', 'component', 'origin']);
function jsonStrings(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(x => jsonStrings(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (!SKIP_KEYS.has(k)) jsonStrings(x, out); }
  return out;
}

function fragmentSegments(file, all) {
  const raw = fs.readFileSync(file, 'utf8');
  const ext = path.extname(file);
  if (ext === '.jsonl') return raw.split('\n').filter(l => l.trim()).flatMap(l => jsonStrings(JSON.parse(l)).flatMap(segmentsFromText));
  if (ext === '.json') return jsonStrings(JSON.parse(raw)).flatMap(segmentsFromText);
  if (ext === '.html') {
    const stem = file.slice(0, -5);
    if (all.some(f => f === stem + '.txt' || f === stem + '.md')) return null; // twin text checked instead
    return segmentsFromText(raw.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, '\n')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' '));
  }
  return segmentsFromText(raw);
}

function walkJson(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkJson(p, out); else if (e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

// Topic text in reading order. Structural keys (block type, anchor id, origin…) and source metadata are skipped
// so that a heading and the paragraph after it are adjacent, exactly as a reader sees them. Revise is excluded.
const TOPIC_SKIP = new Set(['revise', 'type', 'id', 'level', 'lang', 'variant', 'component', 'origin', 'followUpsOrigin',
  'sources', 'related', 'tags', 'subject', 'slug', 'difficulty', 'estMinutes', 'url']);
function collectStrings(v, out) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach(x => collectStrings(x, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (!TOPIC_SKIP.has(k)) collectStrings(x, out); }
  return out;
}

function sentences(seg) {
  return seg
    .replace(/-\n(?=[a-z])/g, '')
    .replace(/\s*\n\s*/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(“‘])/)
    .map(s => stripNum(s.trim()))
    .filter(s => s.split(/\s+/).length >= 6);
}

const shingles = (words, k = 4) => { const o = []; for (let i = 0; i + k <= words.length; i++) o.push(words.slice(i, i + k).join(' ')); return o; };

const topics = walkJson(path.join(root, 'src/content/topics')).filter(f => !f.includes('_fixture'));
// Canonical-home check: text the ledger says was `linked` to another (existing) topic may live there instead.
const topicHay = new Map(topics.map(f => { const t = JSON.parse(fs.readFileSync(f, 'utf8')); return [t.id, ' ' + norm(collectStrings({ learn: t.learn, questions: t.questions }, []).join(' ')) + ' ']; }));
const fragRoot = path.join(root, 'content/_audit/fragments');
const ledgerRoot = path.join(root, 'content/_audit/ledger');
let failed = 0;
const report = [];

for (const file of topics) {
  const topic = JSON.parse(fs.readFileSync(file, 'utf8'));
  const slug = topic.slug || path.basename(file, '.json');
  if (only.length && !only.includes(slug)) continue;
  const fragDir = path.join(fragRoot, slug);
  if (!fs.existsSync(fragDir)) { report.push({ slug, status: 'no-fragments', origin: topic.origin }); continue; }

  const haystack = ' ' + norm(collectStrings(topic, []).join(' ')) + ' ';
  // PDF extraction drops the hyphen in wrapped compounds ("self-\ndeadlock" → "selfdeadlock") while other
  // compounds keep it: also compare with word gaps removed (same characters, same order).
  const haystackTight = haystack.replace(/ /g, '');
  const hayShingles = new Set(shingles(haystack.trim().split(' ')));
  const ledgerPath = path.join(ledgerRoot, `${slug}.json`);
  const ledger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, 'utf8')) : {};
  const ledgerText = ' ' + norm(JSON.stringify(ledger)) + ' ';
  const deferredList = JSON.stringify(ledger.deferred || []);
  const ranges = (ledger.deferredRanges || []).map(r => {
    if (!r.ref || !deferredList.includes(r.ref)) throw new Error(`${slug}: deferredRange ref "${r.ref}" not listed in ledger.deferred`);
    return { ...r, whole: !r.from, fromN: r.from ? norm(r.from) : '', toN: r.to ? norm(r.to) : '\u0000' };
  });

  const linkedHay = (ledger.decisions || []).filter(d => d.action === 'linked' && topicHay.has(d.to) && d.to !== topic.id).map(d => topicHay.get(d.to));
  let total = 0, hit = 0, viaLedger = 0, deferred = 0, viaLinked = 0;
  const missing = [];
  const all = fs.readdirSync(fragDir, { recursive: true }).map(f => path.join(fragDir, String(f)))
    .filter(f => /\.(txt|md|json|jsonl|html)$/.test(f));
  for (const f of all) {
    const segs = fragmentSegments(f, all);
    if (!segs) continue;
    const rel = path.relative(fragDir, f);
    const fileRanges = ranges.filter(r => r.file === rel);
    let inRange = null;
    for (const seg of segs) for (const s of sentences(seg)) {
      const n = norm(s);
      if (n.length < 25) continue;
      // deferred-range tracking (from/to are sentence-start markers, inclusive)
      if (fileRanges.some(r => r.whole)) { deferred++; tr('D', rel, s); continue; }
      if (!inRange) inRange = fileRanges.find(r => n.includes(r.fromN)) || null;
      if (inRange) { deferred++; tr('D', rel, s); if (n.includes(inRange.toN)) inRange = null; continue; }
      total++;
      // match on a long central window to tolerate small edge differences
      const words = n.split(' ');
      const win = words.length > 14 ? words.slice(2, -2).join(' ') : n;
      if (haystack.includes(win) || haystackTight.includes(win.replace(/ /g, ''))) { hit++; tr('H', rel, s); }
      else if (ledgerText.includes(win)) { viaLedger++; tr('L', rel, s); }
      else if (linkedHay.some(h => h.includes(win))) { viaLinked++; tr('K', rel, s); }
      else {
        const sh = shingles(words);
        const near = sh.length ? sh.filter(x => hayShingles.has(x)).length / sh.length : 0;
        tr('M', rel, s);
        missing.push({ file: rel, near: +near.toFixed(2), sentence: s.slice(0, 260) });
      }
    }
  }
  const ratio = total ? (hit + viaLedger + viaLinked) / total : 1;
  const ok = ratio >= min;
  if (!ok) failed++;
  report.push({ slug, origin: topic.origin, sentences: total, inTopic: hit, inLedger: viaLedger, inLinkedTopic: viaLinked, deferred, coverage: +ratio.toFixed(4), ok, missingCount: missing.length, missingSample: missing.slice(0, show) });
}

fs.mkdirSync(path.join(root, 'content/_audit'), { recursive: true });
fs.writeFileSync(path.join(root, 'content/_audit/coverage-report.json'), JSON.stringify(report, null, 2));
for (const r of report) {
  if (r.status) { console.log(`- ${r.slug}: ${r.status} (origin ${r.origin})`); continue; }
  console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.slug}: ${(r.coverage * 100).toFixed(1)}% (topic ${r.inTopic} + ledger ${r.inLedger} + linked ${r.inLinkedTopic} / ${r.sentences}; deferred ${r.deferred}), missing ${r.missingCount}`);
  if (!r.ok) r.missingSample.slice(0, 5).forEach(m => console.log(`    · [${m.file}] (near ${m.near}) ${m.sentence}`));
}
console.log(`\nFull report: content/_audit/coverage-report.json  (threshold ${min * 100}%)`);
process.exit(failed ? 1 : 0);
