# AGENTS.md — Prep OS

Personal interview-prep site: **Astro 5 + Preact**, all content stored as JSON, deployed on Cloudflare
behind a server-side login gate. This directory (`prep-os/`) is its own git repo with remote
`github.com/bijit01012000/prep-os`. Content fidelity rules are the whole point of the project —
treat the JSON as source material, not drafts.

Source PDFs live one level up (`../AAA_Final_materila/`, `../Salary_Negotiation_Guide_Concise.pdf`);
all commands run from here.

## Commands

- `npm run dev` · `npm run build` · `npm run preview`. `astro build` is the main check
  (~27 s, ~1,518 pages, 615 topics, ~2,980 questions).
- No lint, formatter, or test runner. `npx tsc --noEmit` has **3 known errors** (astro.config.mjs
  `process` ×2, `SearchApp.tsx` `sc`) — don't add new ones and don't gate on it.
- Content / verification gates:
  - `node tools/coverage.mjs [slug ...] [--min=0.97] [--show=20] [--trace]` — every source sentence
    must appear verbatim in that topic's `learn`/`questions`; a miss must be explained in its ledger.
  - `node tools/dupes.mjs` — repeated questions / cross-topic sentence duplication.
  - `python3 tools/qa_content.py` — structural sweep (topic counts, block types, island names, cue
    keywords, revise presence). Currently `ALL CLEAN`.
  - `node tools/qa/test_visuals.mjs [file ...]` — Visualize validator (all kinds; also runs `viz_kinds`).
  - `node tools/viz_status.mjs` — Visualize rollout progress (writes `content/_audit/viz-status.json`).
  - `node tools/qa/test_{merge,plan,cards,reels,jobs,guest}.mjs` — pure-logic tests, no framework.
  - `node tools/qa/scan_guest_leaks.mjs` — guest build must have 0 personal-content hits (runs inside `build:all`).
- Deploy only when asked: `npm run build:all` (owner site + guest site in `dist/__guest/` + leak scan), then
  `npx wrangler deploy`. Guest login (public subjects only, own progress, no Jobs/Bot): `docs/GUEST.md`.
  `wrangler.jsonc` is **git-ignored** and contains real login creds, KV/D1/R2 ids and VAPID keys;
  `wrangler.example.jsonc` is the sanitized template. Never commit `wrangler.jsonc`, `.dev.vars`,
  or `.env*`.

## Where things live

- `src/content/topics/<subject>/<slug>.json` — the content. Subject list/metadata in
  `src/content/subjects.json`.
- `src/content/visuals/<subject>/<slug>.json` — Visualize mode data, deliberately separate from topics
  (225 files today, 4 of them `skip`; `{"topicId": "...", "skip": "reason"}` means "no Visualize tab").
- `content/_audit/fragments/<slug>/` + `content/_audit/ledger/<slug>.json` — required for coverage.
  `content/_audit/viz-batches/` holds the current Visualize work lists and `PROMPT.md` (authoring brief).
- Authoritative docs: `docs/CONTRACT.md` (**§0 USER RULES v2 override the rest**), `docs/QUALITY.md`
  (6-check gate), `docs/PROGRESS.md` (status log). Migration checklists `docs/migration/m1…m7.md` are done.
- `docs/VISUALIZE.md` (schema/UX; **v1.2 overrides earlier sections**, v1.3 adds kinds),
  `docs/VIZ_RECIPES.md` (per-subject recipes). Approved visual look: `public/viz-demo/` and
  `tools/viz-demo/template.html`.
- `src/lib/*.js` is pure logic shared by Worker and client (`merge`, `plan`, `cards`, `reels`, `p0`),
  each with a hand-written `.d.ts`; `src/lib/*.ts` is Astro-side. Worker-only code lives in
  `src/server/jobs/` and `src/storage/`.

## Content rules that break the site if missed

- **Verbatim 1:1 for every source topic**, in the source's own structure and wording. No merging sources,
  no summarizing, no authored callouts/questions inside source topics. Only PDF/site extraction artefacts
  (bad wraps, hyphenation, footers, indentation) may be fixed.
- Authored additions allowed: `interactive` blocks where they genuinely fit, per-question
  `cue {keywords, hook, icon}` (keywords must be exact substrings of the answer), and the authored
  subjects `trending`, `docker-k8s`, `cs-fundamentals` (link to sources, never copy them).
- Never add topics for `sql`, `microservices`, `build-testing`, `hr` — removed subjects; stray files are
  silently ignored.
- Keep `group` / `subgroup` / `order` on topics. Sort is subject → group rank (min `order` in group) →
  subgroup → `order` → title, so missing `order` silently reorders sections.
- `src/content.config.ts` is deliberately lenient; passing validation proves nothing about quality.
  `tools/qa_content.py` is the real structural check.
- Generator scripts under `tools/migrate/` are historical (m1–m7 complete). Re-running them can regress
  later manual regrouping (HLD was regrouped by hand); prefer editing JSON unless rebuilding a whole unit.

## Visualize mode (active workstream)

- **Live rollout state:** `content/_audit/viz-batches/STATUS.md` (counts, open batches, how to resume).
  Regenerate with `node tools/viz_status.mjs`; do not hand-maintain the counts.
- Visuals are additive memory aids: step `text` must be **verbatim** from that topic's `learn` or its own
  Q&A answers; `keyIdea` restates the source; authored text is limited to short titles (≤6 words),
  labels (≤4 words), hooks/annotations. Every number in authored text must already appear in the lesson,
  and every `source` must be a real lesson heading anchor.
- Design: overview first, **2–3 scenes × 4–6 points**, whole diagram visible without clicking, include a
  `trap`/`tradeoff` where the lesson has one. Kinds: `flow`, `story` (behavioral), `sequence`, `cells`,
  `map`. Gold examples are named in `docs/VIZ_RECIPES.md`.
- Never edit topic JSON, the engine, or the validator to make a visual pass. A file that fails the
  validator is not done. Layout warnings (long adjacent labels) are expected to be fixed, not ignored.
- Validate one file at a time while authoring: `node tools/qa/test_visuals.mjs <file>`.
- Large topics: `python3 -I tools/qa/dump_topic.py <subject>/<slug> [--revise]` prints learn/Q&A as
  readable text (much cheaper than loading the whole JSON).

## Runtime wiring

- Routes: `/`, `/subjects/<s>/`, `/learn|/revise|/visualize/<s>/<slug>/`, `/revision-sheet/`, `/search/`,
  `/plan/`, `/shuffle/`, `/reels/`, `/reels/stats/`, `/jobs/*`, plus `/lab/*` island demos.
- Data endpoints are generated at build from content: `/search-index.json`, `/search/<subject>.json`,
  `/cards/<subject>.json`, `/jobs/seed.json`, `/jobs/topics.json`. Editing content requires a rebuild
  for those.
- Islands: 24 names, registered exactly in `src/components/blocks/Interactive.astro` (import + `KNOWN` +
  render line). Style with theme tokens only, from `src/styles/themes.css` — 5 themes:
  `dark`, `light`, `midnight`, `paper`, `gruvbox`. Must work at 320 px with keyboard and reduced motion.
- Client state is all `prepos:*` localStorage (`prepos:v1` is the main progress doc, see
  `src/lib/progress.ts`; also `prepos:viz:<topicId>`, `prepos:place:<topicId>`). Server sync merges via
  `src/lib/merge.js`, shared by `worker.js` and the client — change both sides together and run
  `test_merge.mjs`.
- `unitTracking: "h2"` on the `dsa` subject means every top-level H2 of a topic is a trackable unit
  (sidebar counts, plan, revise, per-problem Done/Revise).

## Gotchas

- `npm run dev` serves static Astro only. The login gate, `/api/progress`, Job Hunt APIs, cron and Web
  Push need the Worker: `wrangler dev` (setup header in `tools/qa/jobs_e2e/run.mjs`; `docs/JOBS.md`).
- The Cloudflare deploy is the **full** site plus the guest site; `PUBLIC_BUILD=1` drops `salary`, `behavioral`,
  `projects`, `tixolve` (plus their topics) and swaps personal modules (`tools/public-build.mjs`). Anything that names
  those subjects in client code goes in `src/lib/personal.js` (empty `personal.public.js` in the guest build).
- `BASE_PATH` / `SITE_URL` matter only for GitHub-Pages-style subpath builds; Cloudflare serves at `/`.
- The tree may be dirty with an in-progress Visualize wave: untracked `src/content/visuals/**` and
  `content/_audit/viz-batches/**` are work products — do not "clean" or bulk-delete them.
- Content and PDFs are personal interview material: never send them to external services or third-party
  APIs.
