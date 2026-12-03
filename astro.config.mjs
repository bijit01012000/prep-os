// @ts-check
import { defineConfig } from 'astro/config';
import preact from '@astrojs/preact';
import { publicBuildVite } from './tools/public-build.mjs';

// BASE_PATH: '/' locally, e.g. '/prep-os/' for GitHub Pages project sites.
// SITE_URL:  absolute origin, e.g. 'https://<user>.github.io'.
// PUBLIC_BUILD=1 drops private subjects (salary, behavioral, projects, tixolve) — see src/lib/subjects.ts — and is also the
// guest site (docs/GUEST.md): tools/public-build.mjs swaps personal / account-bound modules for empty stand-ins.
const rawBase = process.env.BASE_PATH || '/';
const base = rawBase.endsWith('/') ? rawBase : rawBase + '/';

export default defineConfig({
  site: process.env.SITE_URL || undefined,
  base,
  trailingSlash: 'ignore',
  integrations: [preact()],
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  vite: publicBuildVite(),
});
