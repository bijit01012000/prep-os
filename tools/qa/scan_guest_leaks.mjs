// Guest-build leak scan (docs/GUEST.md). Scans EVERY file of the guest output for personal / account-bound content
// and exits 1 on any hit.
//   node tools/qa/scan_guest_leaks.mjs [dir]        (default: dist/__guest)   --show=N  hits printed per marker (default 5)
// Markers (built automatically from the private sources, nothing personal is hard-coded except the fixed list below):
//   • paths/ids of the private subjects (salary, behavioral, projects, tixolve): /learn|revise|visualize|subjects|search|cards/<s>,
//     every private topic id, "subject":"<s>" in data, and the Job Hunt OS (/jobs/, /api/jobs) + PrepOS Bot (/api/bot, BotWidget bundle)
//   • every 6-word phrase of the private topics/visuals that never occurs in a public topic/visual (distinctive phrases)
//   • proper nouns of the private topics that never occur (any case) in the public topics
//   • fixed: AutoRCA, Tixolve, LPA, résumé/resume, the owner's GitHub user and git e-mail, any "__guest" reference
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const args = process.argv.slice(2);
const SHOW = Number((args.find((a) => a.startsWith('--show=')) || '--show=5').slice(7));
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'dist/__guest'));
if (!fs.existsSync(OUT)) { console.error(`scan_guest_leaks: ${OUT} does not exist — run npm run build:all first`); process.exit(2); }

const PRIVATE = ['salary', 'behavioral', 'projects', 'tixolve'];
const REMOVED = ['sql', 'microservices', 'build-testing', 'hr'];

/** Genuine false positives, reviewed by hand (docs/GUEST.md §Leak scan): marker + file pattern + reason. Keep it short. */
const ALLOW = [
  { marker: /^private (phrase|proper noun): /, file: /^_astro\/(Flashcards|RagPipeline|ParkingLotClassDiagram)\.[\w-]+\.js$/,
    why: 'generic textbook wording of public islands (outbox definition, RAG query embedding, parking-lot TicketStatus) that the private notes happen to share' },
  { marker: /^private (phrase: "[^"]*"|proper noun: OutboxEventPoller)$/, file: /^(_astro\/OutboxAnimation\.[\w-]+\.js|lab\/outbox-animation\/index\.html|learn\/(hld\/outbox-pattern|hld\/book-10-distributed-transactions-and-data-integrity|ai-coding\/e03-mock-duplicate-kafka-events)\/index\.html)$/,
    why: 'OutboxAnimation island (public HLD/AI-coding lessons): a generic outbox-pattern demo with a ticket-service example; no names, numbers or stories of the owner' },
  { marker: /^resume \(CV\): résum$/, file: /^learn\/hld\/01-what-is-system-design\/index\.html$/,
    why: 'public HLD lesson: "…not a résumé keyword" (generic advice)' },
];
const allowed = (marker, rel) => ALLOW.some((a) => a.marker.test(marker) && a.file.test(rel));

// ---------- sources ----------
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]) : [];
const strings = (v, out = []) => {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
};
const subjectsOf = (base) => fs.readdirSync(base).filter((d) => fs.statSync(path.join(base, d)).isDirectory());
const loadText = (base, subs) => subs.flatMap((s) => walk(path.join(base, s)).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(f, 'utf8'))));
const TOP = path.join(ROOT, 'src/content/topics'), VIS = path.join(ROOT, 'src/content/visuals');
const pubSubs = subjectsOf(TOP).filter((s) => !PRIVATE.includes(s) && !REMOVED.includes(s));
const privDocs = [...loadText(TOP, PRIVATE), ...loadText(VIS, PRIVATE)];
const pubDocs = [...loadText(TOP, pubSubs), ...loadText(VIS, pubSubs.filter((s) => fs.existsSync(path.join(VIS, s))))];
const privText = privDocs.map((d) => strings(d).join('\n')).join('\n');
const pubText = pubDocs.map((d) => strings(d).join('\n')).join('\n');

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[’‘]/g, "'");
const tokens = (s) => norm(s).match(/[a-z0-9]+/g) || [];
const N = 6;
const grams = (toks, cb) => { for (let i = 0; i + N <= toks.length; i++) cb(toks.slice(i, i + N).join(' ')); };

// Distinctive phrases: private 6-grams that are not in any public topic. Skip grams that are mostly numbers/1-letter tokens.
const pubGrams = new Set(); grams(tokens(pubText), (g) => pubGrams.add(g));
const privGrams = new Set();
for (const para of privText.split(/\n+/)) grams(tokens(para), (g) => {
  if (pubGrams.has(g)) return;
  const w = g.split(' ');
  if (w.filter((x) => x.length >= 3 && !/^\d+$/.test(x)).length < 4) return;
  privGrams.add(g);
});

// Proper nouns: capitalised words (not sentence-initial) of the private text that never appear in any case in public text.
const pubWords = new Set(tokens(pubText));
const proper = new Set();
for (const m of privText.matchAll(/(?<=[a-z0-9,;:)]\s+)([A-Z][a-zA-Z]{3,}|[A-Z]{2,}[a-z]*[A-Z]*)\b/g)) {
  const w = m[1];
  if (!pubWords.has(w.toLowerCase())) proper.add(w);
}

// Ids, paths, fixed markers.
const ids = new Set(privDocs.map((d) => d.id || d.topicId).filter(Boolean));
let gitEmail = ''; try { gitEmail = execSync('git config user.email', { cwd: ROOT }).toString().trim(); } catch { /* none */ }
let ghUser = ''; try { ghUser = (execSync('git remote get-url origin', { cwd: ROOT }).toString().match(/github\.com[/:]([^/]+)\//) || [])[1] || ''; } catch { /* none */ }
if (!ghUser) { try { ghUser = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/owner.json'), 'utf8')).github || ''; } catch { /* none */ } }
if (!ghUser) { console.error('scan_guest_leaks: owner GitHub user unknown (no git remote, no tools/owner.json) — refusing to report CLEAN'); process.exit(2); }
const pkgEmails = [...fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8').matchAll(/[\w.+-]+@[\w-]+\.[\w.]+/g)].map((m) => m[0]);
const botBundles = fs.existsSync(path.join(ROOT, 'dist/_astro')) ? fs.readdirSync(path.join(ROOT, 'dist/_astro')).filter((f) => /^BotWidget\./.test(f)) : [];
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PS = PRIVATE.join('|');
const REGEX = [
  ['private subject path', new RegExp(`(?:/|\\b)(?:learn|revise|visualize|subjects|search|cards)/(?:${PS})(?:[/."'?#\\s]|$)`, 'g')],
  ['private subject id in data', new RegExp(`["']?(?:subject|s)["']?\\s*[:=]\\s*["'](?:${PS})["']`, 'g')],
  // the app's own Job Hunt OS routes/assets/styles (HLD lessons legitimately say "POST /jobs", "/jobs/{id}")
  ['job hunt OS', /\/jobs\/(?:add|app|board|list|kit|settings|interviews|seed\.json|topics\.json|sw\.js|manifest\.webmanifest|icons)\b|["'`(=]\/jobs\/?["'`)?#]|\/api\/jobs\b|JobsLayout|jobs-shell|["'\s.]jx-[a-z]/g],
  ['PrepOS Bot', new RegExp(`/api/bot|BotWidget|prepos-bot${botBundles.map((b) => '|' + esc(b)).join('')}`, 'g')],
  ['__guest reference', /__guest/g],
  ['AutoRCA', /auto[-\s]?rca/gi],
  ['Tixolve', /tixolve/gi],
  ['LPA', /\bLPA\b/g],
  // CV sense only ("threads resume", "Resume the scan" are technical): accented spelling, or résumé-specific wording
  ['resume (CV)', /résum|resumé|\b(?:your|my|upload(?:ed)?|attach(?:ed)?|default|tailor(?:ed)?)\s+(?:a\s+|the\s+)?resumes?\b|\bresumes?[\s_-]*(?:version|file|upload|pdf|id)s?\b|\bcurriculum vitae\b/gi],
  ...(ghUser ? [['GitHub user', new RegExp(esc(ghUser), 'gi')]] : []),
  ...[gitEmail, ...pkgEmails].filter(Boolean).map((e) => ['e-mail', new RegExp(esc(e), 'gi')]),
  ...(ids.size ? [['private topic id', new RegExp(`(?:${[...ids].map(esc).join('|')})(?![\\w-])`, 'g')]] : []),
  ...(proper.size ? [['private proper noun', new RegExp(`\\b(?:${[...proper].map(esc).join('|')})\\b`, 'g')]] : []),
];

// ---------- scan ----------
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#34;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const unesc = (s) => s.replace(/\\[nrt]/g, ' ').replace(/\\u([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(["'\\/])/g, '$1');
const hits = new Map(); // marker → [{file, sample}]
let allowedHits = 0;
const add = (marker, file, sample) => {
  if (allowed(marker, path.relative(OUT, file))) { allowedHits++; return; }
  if (!hits.has(marker)) hits.set(marker, []);
  hits.get(marker).push({ file: path.relative(OUT, file), sample });
};
const files = walk(OUT);
let bytes = 0;
for (const f of files) {
  const buf = fs.readFileSync(f);
  bytes += buf.length;
  if (buf.includes(0) && !/\.(json|html|js|css|txt|svg|webmanifest|xml|mjs)$/.test(f)) continue; // binary (images)
  const raw = buf.toString('utf8');
  const text = unesc(decode(raw));
  const stripped = unesc(decode(raw.replace(/<[^>]*>/g, ' ')));
  const rel = path.relative(OUT, f);
  if (/^(jobs|lab\/(auto-rca|offer-calculator))/.test(rel)) add('forbidden output path', f, rel);
  for (const [name, re] of REGEX) {
    re.lastIndex = 0;
    const seen = new Set();
    for (const m of text.matchAll(re)) {
      const ctx = text.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).replace(/\s+/g, ' ');
      const key = `${name}:${m[0]}`;
      if (seen.has(key)) continue; seen.add(key);
      add(`${name}: ${m[0]}`, f, ctx);
    }
  }
  const found = new Set();
  for (const t of [text, stripped]) grams(tokens(t), (g) => { if (privGrams.has(g)) found.add(g); });
  for (const g of found) add(`private phrase: "${g}"`, f, g);
}

console.log(`scan_guest_leaks: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MB in ${path.relative(ROOT, OUT) || OUT}`);
console.log(`  markers: ${privGrams.size} private 6-word phrases, ${proper.size} proper nouns, ${ids.size} topic ids, ${REGEX.length} patterns`);
if (allowedHits) console.log(`  ${allowedHits} reviewed false positive(s) skipped (ALLOW list, ${ALLOW.length} entries)`);
if (!hits.size) { console.log('  0 hits — CLEAN'); process.exit(0); }
let total = 0;
for (const [marker, list] of [...hits].sort((a, b) => b[1].length - a[1].length)) {
  total += list.length;
  console.log(`\nHIT ${marker}  (${list.length} file${list.length > 1 ? 's' : ''})`);
  for (const h of list.slice(0, SHOW)) console.log(`   ${h.file}  …${h.sample}…`);
}
console.log(`\n${hits.size} markers, ${total} hits — FAIL`);
process.exit(1);
