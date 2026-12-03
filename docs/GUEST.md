# Guest login — how it works, rotate, deploy

A second account that sees **only the study content**: no personal subjects (Behavioral, Work Projects, Tixolve, Salary
Negotiation), no Job Hunt OS, no PrepOS Bot, no links into any of them, and its own progress. Same login page; the role
is decided by which credentials match.

## 1. Deploy (build command changed)
```sh
npm run build:all          # = astro build (owner site → dist/)  +  node tools/build-guest.mjs (guest site → dist/__guest/ + leak scan)
npx wrangler deploy
```
- `build:all` **fails** if the leak scan finds anything — do not deploy then.
- Deploying after a plain `npm run build` is safe but breaks the guest: there is no `dist/__guest/`, so a guest gets 404 on
  every page (nothing of the owner site is ever served to a guest).
- `npm run build:guest` re-runs only the guest half (needs a fresh `dist/` from `astro build` first).

## 2. Credentials and rotation
- `GUEST_USER` / `GUEST_PASSWORD` in the `vars` of the git-ignored `wrangler.jsonc` (template: `wrangler.example.jsonc`).
- **Rotate:** change `GUEST_PASSWORD` (or `npx wrangler secret put GUEST_PASSWORD` and delete the line), then
  `npx wrangler deploy`. Every existing guest session ends immediately (its cookie is derived from the password).
- **Disable:** delete both lines and redeploy — guest logins fail and old guest cookies are worthless.
- The owner's login, cookie and token are unchanged.

## 3. How it works
| Piece | Where |
|---|---|
| Role from cookie: owner token = HMAC(AUTH_PASSWORD, `prepos-session-v1`) (as before), guest = HMAC(GUEST_PASSWORD, `prepos-guest-v1`); constant-time compares | `src/server/guest.js`, `worker.js` |
| Guest assets: `/x` → ASSETS `/__guest/x`. Path decoded once, `%`/`\`/control chars after decoding → 400, dot segments resolved and clamped, every segment re-encoded → can never leave `/__guest/`. Redirect `Location`s are rewritten back. | `guestAssetPath`, `guestLocation` |
| Guest APIs: only `GET/PUT /api/progress`, stored under key `progress:guest` (never the owner's `progress:v1`), 512 KB cap (`GUEST_MAX_DOC_BYTES`). `/api/jobs/*`, `/api/bot/*`, progress export/import and any other `/api/*` → 404. | `guestApi`, `progressApi(…, 'guest')`, `getStore(env, key)` in `src/storage/index.js` (KV + D1) |
| Shared browser: login sets a non-secret `prepos_role` cookie. Switching account in one browser sends `Clear-Site-Data: "cache", "storage"` (guest login unless the last role was guest; owner login after a guest; guest logout), and the head script in `Base.astro` wipes `prepos:*` / `jobs:*` localStorage when the role changed. | `shouldClearStorage`, `Base.astro` |
| Guest site = `PUBLIC_BUILD=1` build (base `/`): private subjects dropped (`src/lib/subjects.ts`); `tools/public-build.mjs` swaps BotWidget, TixolveFlow / AutoRcaWalkthrough / OfferCalculator islands, `/jobs/*` pages + endpoints, the two personal lab pages and `src/lib/personal.js` (plan boosts, P0 rules, plan hint) for empty stand-ins. | `astro.config.mjs`, `tools/public-build.mjs`, `src/components/public/`, `src/lib/personal*.js` |
| Content scrub at build time (JSON on disk untouched): markdown links into private subjects / `/jobs` / the owner's GitHub pages → plain text; "See also" items naming Tixolve/AutoRCA dropped; private `sources` and `related` ids dropped; owner GitHub source URLs unlinked. | `src/lib/public-scrub.ts` (called from `getTopics()` and `visuals.ts`) |
| Prune: `jobs/`, personal lab pages, by-products, and every `/_astro` file no remaining page references. | `tools/build-guest.mjs` |

## 4. Leak scan
`node tools/qa/scan_guest_leaks.mjs [dir]` (default `dist/__guest`) — fails on any hit. Markers are built automatically:
private subject paths and topic ids, every 6-word phrase of the private topics/visuals that never occurs in a public one,
proper nouns of the private topics absent from public ones, plus AutoRCA, Tixolve, LPA, résumé/CV wording, the owner's
GitHub user and git e-mail, Job Hunt OS routes/styles, the Bot bundle/API, and any `__guest` reference.

Reviewed false positives (the `ALLOW` list in the script, 3 entries):
1. `Flashcards`, `RagPipeline`, `ParkingLotClassDiagram` island bundles — generic textbook wording (outbox definition,
   "query with the same model used at ingestion", `TicketStatus`) that the private notes happen to share.
2. `OutboxAnimation` island (lab page + HLD outbox / book-10 and AI-coding e03 lessons) — a generic outbox-pattern demo with a
   ticket-service example (`OutboxEventPoller`, `processed_events`). It was modelled on the owner's project but names no
   company, person, number or story. Swap it in `tools/public-build.mjs` if you want it gone too.
3. HLD lesson "What is system design": "…not a résumé keyword" (generic advice).

## 5. Tests
- `node tools/qa/test_guest.mjs` — tokens, cookie → role, credentials, path mapping incl. traversal/encoding attacks,
  redirects, API blocks, separate progress key (KV + D1), Clear-Site-Data policy, owner + anonymous behaviour unchanged.
- Local e2e: scratch wrangler config (assets = `dist/` after `build:all`, a `PROGRESS` KV, test AUTH_* and GUEST_* vars,
  `compatibility_date` ≤ the local runtime's newest, e.g. `2026-05-01`) → `npx wrangler dev --local -c <scratch config>`.
