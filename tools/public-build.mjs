import fs from 'node:fs';
// PUBLIC_BUILD / guest-site build helpers for astro.config.mjs (docs/GUEST.md). Kept out of the @ts-check config file.
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const isPublicBuild = () => process.env.PUBLIC_BUILD === '1' || process.env.PUBLIC_BUILD === 'true';

const src = (p) => fileURLToPath(new URL(`../src/${p}`, import.meta.url));
/** [matcher on the resolved file, replacement file] — personal / account-bound modules → empty stand-ins. */
const PUBLIC_SWAPS = [
  [/\/src\/components\/bot\/BotWidget\.tsx$/, src('components/public/Empty.tsx')],
  [/\/src\/components\/islands\/(TixolveFlow|AutoRcaWalkthrough|OfferCalculator)\.tsx$/, src('components/public/Empty.tsx')],
  [/\/src\/lib\/personal\.js$/, src('lib/personal.public.js')],
  [/\/src\/pages\/jobs\/.*\.astro$/, src('components/public/RemovedPage.astro')],
  [/\/src\/pages\/jobs\/.*\.ts$/, src('components/public/removed-endpoint.ts')],
  [/\/src\/pages\/lab\/(auto-rca-walkthrough|offer-calculator)\.astro$/, src('components/public/RemovedPage.astro')],
];

/** Vite config for astro.config.mjs: {} for the normal build; the swap plugin for PUBLIC_BUILD.
 *  @returns {any} */
export function publicBuildVite() {
  if (!isPublicBuild()) return {};
  if (!process.env.GUEST_SCRUB_GITHUB) {
    // Owner's GitHub user (from the git remote): links to <user>.github.io / github.com/<user> are personal → scrubbed
    // by src/lib/public-scrub.ts. Without a remote, set GUEST_SCRUB_GITHUB=<user>; the leak scan fails otherwise.
    try {
      const m = /github\.com[/:]([^/]+)\//.exec(execSync('git remote get-url origin', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
      if (m) process.env.GUEST_SCRUB_GITHUB = m[1];
    } catch { /* no git remote */ }
    // Fallback for builds outside a git checkout (clean deploy copies): tools/owner.json
    if (!process.env.GUEST_SCRUB_GITHUB) { try { process.env.GUEST_SCRUB_GITHUB = JSON.parse(fs.readFileSync(new URL('./owner.json', import.meta.url), 'utf8')).github || ''; } catch { /* none */ } }
    if (!process.env.GUEST_SCRUB_GITHUB) throw new Error('PUBLIC_BUILD: owner GitHub user unknown — set GUEST_SCRUB_GITHUB or tools/owner.json');
  }
  return {
    plugins: [{
      name: 'prepos-public-swaps',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        if (source.startsWith('\0')) return null;
        const r = await this.resolve(source, importer, { ...options, skipSelf: true });
        if (!r || r.external) return r;
        const file = r.id.split('?')[0];
        const hit = PUBLIC_SWAPS.find(([re]) => re.test(file));
        return hit ? { ...r, id: hit[1] + r.id.slice(file.length) } : r;
      },
    }],
  };
}
