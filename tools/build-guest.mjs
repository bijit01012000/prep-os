// Guest site build (docs/GUEST.md). Run AFTER the normal build (`astro build` empties dist/):
//   npm run build:all          = astro build && node tools/build-guest.mjs
//   node tools/build-guest.mjs [--no-scan]
// 1. PUBLIC_BUILD=1 astro build (base '/') into .guest-dist/  — private subjects dropped, personal modules swapped (astro.config.mjs)
// 2. prune: Job Hunt OS + personal lab pages, build by-products, and every /_astro file no remaining page references
// 3. copy to dist/__guest/   (worker.js serves a guest's `/x` from ASSETS `/__guest/x`)
// 4. leak scan (tools/qa/scan_guest_leaks.mjs) — any hit fails the build
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, '.guest-dist');
const DEST = path.join(ROOT, 'dist', '__guest');
const noScan = process.argv.includes('--no-scan');
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error(`build-guest: ${cmd} ${args.join(' ')} failed (${r.status})`); process.exit(r.status || 1); }
};

if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
  console.error('build-guest: dist/index.html missing — run the normal build first (npm run build:all does both)');
  process.exit(1);
}

// 1. build
const env = { PUBLIC_BUILD: '1', BASE_PATH: '/' };
delete process.env.SITE_URL;
run('npx', ['astro', 'build', '--outDir', OUT], env);

// 2. prune
const rm = (p) => fs.rmSync(path.join(OUT, p), { recursive: true, force: true });
for (const p of ['jobs', 'lab/auto-rca-walkthrough', 'lab/offer-calculator', 'collections']) rm(p);
for (const f of fs.readdirSync(OUT)) if (/\.mjs$/.test(f)) rm(f); // content-*.mjs by-products
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const ASTRO = path.join(OUT, '_astro');
const assets = new Set(fs.existsSync(ASTRO) ? fs.readdirSync(ASTRO) : []);
const TEXT = /\.(html|js|mjs|css|json|webmanifest|svg|txt|xml)$/;
const refsIn = (file) => {
  const t = fs.readFileSync(file, 'utf8');
  const out = new Set();
  for (const m of t.matchAll(/[\w@.~-]+\.(?:js|mjs|css|woff2?|ttf|otf|svg|png|jpe?g|webp|avif|gif|wasm|json)/g)) if (assets.has(m[0])) out.add(m[0]);
  return out;
};
const live = new Set();
const queue = [];
for (const f of walk(OUT)) if (!f.startsWith(ASTRO + path.sep) && TEXT.test(f)) for (const a of refsIn(f)) if (!live.has(a)) { live.add(a); queue.push(a); }
while (queue.length) { const a = queue.pop(); if (TEXT.test(a)) for (const b of refsIn(path.join(ASTRO, a))) if (!live.has(b)) { live.add(b); queue.push(b); } }
let pruned = 0;
for (const a of assets) if (!live.has(a)) { fs.rmSync(path.join(ASTRO, a)); pruned++; }
console.log(`build-guest: pruned Job Hunt OS + personal lab pages and ${pruned} unreferenced /_astro files (${live.size} kept)`);

// 3. copy into the deployed assets
fs.rmSync(DEST, { recursive: true, force: true });
fs.cpSync(OUT, DEST, { recursive: true });
fs.rmSync(OUT, { recursive: true, force: true }); // intermediate only (keeps tsc / editors out of it)
console.log(`build-guest: copied to ${path.relative(ROOT, DEST)}/`);

// 4. leak scan
if (!noScan) run('node', ['tools/qa/scan_guest_leaks.mjs', DEST]);
