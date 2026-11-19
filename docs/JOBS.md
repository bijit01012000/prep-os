# Job Hunt OS — user guide & architecture

A private job-application tracker inside Prep OS, at **`/jobs/`** (same login, separate workspace).
Switch between the two with the **Prep ⇄ Jobs** pill in the top bar.

## 1. Daily use (2 minutes)
1. **Today** (`/jobs/`) — what needs you now: reminders due, interviews today/tomorrow, wishlist jobs to apply to,
   applications with no reply for 14+ days, weekly goal + streak, funnel (applied → replied → interviews → offers).
2. **Add job** (green **+**) — paste a link (LinkedIn, Naukri, Instahyre, any careers page…) → *Fetch details*
   fills title / company / location / pay / JD where the page allows it. Login-walled pages are never scraped —
   paste the JD text instead (the link is still saved). On the phone, install the app and use *Share → Job Hunt*.
   On desktop, drag the **+ Job Hunt OS** bookmarklet (on the Add page) to the bookmarks bar.
3. **Apply** — opens the real apply page in a new tab and the **Apply Kit** panel next to it: résumé to upload,
   copy buttons for every form answer (incl. expected CTC), templates filled with company/role/recruiter, **Compose in
   Gmail**. Then tap **I applied** → date, résumé, source are logged and a follow-up is scheduled.
   Nothing is ever submitted to a job portal for you.
4. **Board** — drag cards between stages (Wishlist → Applied → Screening/OA → Interviews → Offer → Accepted · Rejected ·
   Ghosted · Withdrawn). Keyboard/touch: *Move to…* on every card, or focus a card and press **Alt+→ / Alt+←**.
   Every move shows **Undo**.
5. **Application page** — rounds (date in IST, `.ics`, Google Calendar, *Prep for this interview* = matching Prep OS
   topics), reminders, timeline (log calls/emails), files (offer letter, ≤ 10 MB PDF/DOCX), JD snapshot, notes.
6. **List** — filter by stage / source / priority / pay badge, search, sort, export CSV/JSON.
7. **Interviews** — upcoming rounds by day, all-upcoming `.ics`, past rounds with outcomes.

## 2. Target pay (your pay grade)
Settings → **Target pay**: min **fixed**, min **total CTC** (LPA; currency selectable), optional **stretch**.
- Each job's pay badge: 🟢 meets · 🟡 within 10% below **or not disclosed** · 🔴 below. A job's *fixed* figure is compared
  with min fixed, a *total CTC* figure with min CTC (falls back to the other target if one is empty). ★ = hits stretch.
- 🔴 jobs are hidden by default on Today / Board / List — tick **Show 🔴** to see them. Changing the target re-evaluates
  every job instantly (the Settings preview shows the new 🟢/🟡/🔴 counts before you save).
- **Expected-CTC answers** (Apply Kit) = highest of (playbook *open*, stretch, min fixed); the counter-offer number comes
  from the playbook *counter* (never below min fixed). Your **floor is never put in any answer**.
- First run seeds these numbers from your Salary Negotiation Playbook topic (open / close / floor / counter / current pay)
  — no personal numbers are in the code. Edit them under Settings → *Salary playbook numbers*, or *Reload from playbook*.

## 3. Reminders & notifications
Rules (Settings → Reminder rules, all editable):
| Rule | Default |
|---|---|
| Follow up if no response after applying | 7 days (closed automatically when the stage moves past Applied) |
| Thank-you note after an interview ends | 2 h |
| "Prep for this interview" nudge | 3 days before (immediately if sooner) |
| Offer deadline warning | 48 h before the deadline |
| Stale (no activity) → suggest *Ghosted* | 14 days |
| Weekly application goal + streak | 15 / week (Monday-start, IST) |

Each reminder can be **Done**, **Snoozed** (3 h / tomorrow / 3 d / 1 week) or dismissed — with Undo.
Push notifications are checked every 15 min; nothing is sent during **quiet hours** (default 23:00–08:00 IST — reminders
due then go out when quiet hours end). Many due at once → one summary notification. Tapping a notification opens that
application; the *Done* / *Snooze 1 day* buttons on the notification work without opening the app.

### Turn on push
- **iPhone / iPad (iOS 16.4+)** — push only works from the installed app:
  Safari → open the site → **Share → Add to Home Screen** → open **Job Hunt** from the home screen → sign in →
  Settings → Notifications → **Turn on notifications** → Allow.
- **Android (Chrome)** — menu ⋮ → **Install app** / *Add to Home screen* (optional, also works in the browser) →
  Settings → Notifications → **Turn on notifications** → Allow.
- **Laptop** (Chrome / Edge / Firefox / Safari) — Settings → Notifications → Turn on. Optional: install icon in the
  address bar for a separate window.
- **Send test** checks the whole chain. Each device subscribes separately (the count is shown).

## 4. Your data
D1 database `prep-os-jobs` (records) + R2 bucket `prep-os-files` (résumés, offer letters), all behind the login.
Settings → *Your data*: **CSV** (applications) and **JSON** (everything) export; `.ics` of upcoming interviews.
Deleted applications / files are kept 30 days (Undo restores them), then purged by the cron.

## 5. Owner setup / operations
- Bindings already in the git-ignored `wrangler.jsonc`: `JOBS_DB` (D1), `FILES` (R2), cron `*/15 * * * *`.
- **VAPID keys**: a P-256 key pair was generated locally and put in the `vars` of `wrangler.jsonc` (git-ignored).
  **Move the private key to a secret** (recommended):
  1. `npx wrangler secret put VAPID_PRIVATE_KEY` → paste the value of `VAPID_PRIVATE_KEY` from `wrangler.jsonc`.
  2. Delete the `VAPID_PRIVATE_KEY` line from `wrangler.jsonc` and redeploy. Keep `VAPID_PUBLIC_KEY` / `VAPID_SUBJECT`.
  Never change the key pair casually — existing device subscriptions are bound to the public key (re-subscribe if you do).
- **Schema**: versioned SQL in `migrations/jobs/NNNN_*.sql` (idempotent). Apply:
  `npx wrangler d1 execute prep-os-jobs --remote --file migrations/jobs/0001_init.sql`. The API answers
  `503 db-not-migrated` until it is applied.
- Deploy as usual (`npm run build && npx wrangler deploy`). Prep pages and `/api/progress` are unchanged.

## 6. Architecture
```
browser (/jobs/* Astro pages + Preact islands, SW scope /jobs/)
   │  fetch /api/jobs/*  (cookie auth, same-origin writes)
   ▼
worker.js ── /api/jobs/* → src/server/jobs/api.js ── D1 JOBS_DB (migrations/jobs)
         │                                       └─ R2 FILES (résumés / attachments)
         ├─ scheduled() (cron 15 min) → src/server/jobs/cron.js → Web Push (RFC 8291 + VAPID RFC 8292)
         └─ ASSETS (dist/) — /jobs/manifest.webmanifest + /jobs/icons/* are public (no data); everything else behind login
pure domain logic: src/lib/jobs/*  (status, pay, reminders, templates, prep, ics, capture, csv, schema, time, webpush)
```
- **Pages**: `src/pages/jobs/{index,board,list,app,add,kit,settings,interviews}` with `src/layouts/JobsLayout.astro`
  (own header/nav, green accent per theme in `src/styles/jobs-shell.css`); islands in `src/components/jobs/`.
  Build-time data: `/jobs/seed.json` (first-run seed from the salary + behavioral topics) and `/jobs/topics.json`
  (topic titles/tags for prep matching).
- **Client data**: one `GET /api/jobs/bootstrap` (seeds on first run) cached in `localStorage` (`jobs:cache:v1`) for instant
  paint/offline read; mutations call the API and refresh. Only the newest bootstrap response is applied.
- **API** (all JSON, 401 without the cookie, 403 cross-origin writes, 415 non-JSON bodies, 413 > 256 KB / files > 10 MB,
  422 with field errors): `bootstrap`, `settings` (GET/PUT, `settings/reseed`), `applications` (CRUD, `/:id/status`,
  `/:id/applied`, `/:id/events`, `/:id/restore`), `rounds` (+ `/:id/ics`), `events`, `reminders` (PATCH `snooze`),
  `contacts`, `companies`, `templates`, `answers`, `resumes` (+ `/:id/file`, `/:id/restore`), `files` (+ `/:id/file`),
  `upload` (multipart, PDF/DOCX magic-byte check), `capture` (URL or text), `export.csv`, `export.json`, `calendar.ics`,
  `push/subscribe|unsubscribe|test|status`.
- **Capture**: server-side GET (no cookies, 8 s timeout, ≤ 2 MB, ≤ 5 redirects each re-checked, private/internal
  addresses refused), parses JSON-LD `JobPosting` → OpenGraph → `<title>`; login walls detected and left alone.
- **Reminders**: drafts with stable `dedupe_key` (unique), so re-running rules never duplicates; rescheduling a round
  replaces its prep/thank-you nudges. Cron claims each reminder (`UPDATE … WHERE sent_at IS NULL`) before sending.
- **Service worker** `/jobs/sw.js`: push + notification click/actions; network-first cache of `/jobs/` pages and the
  bootstrap JSON (offline read-only shell), cache-first `/_astro/` assets. Scoped to `/jobs/` — never controls Prep pages.

## 7. Tests
- `node tools/qa/test_jobs.mjs` — domain logic (status, pay badge, expected CTC, reminder rules, weekly streak, templates,
  prep matching, ICS, capture parsing + SSRF checks, CSV, validation) and Web Push: **RFC 8291 Appendix A test vector**,
  round-trip decrypt, VAPID JWT verify, 410 handling.
- E2E (local, `wrangler dev --local` + Playwright, 375 px & 1440 px, mock push service, `--test-scheduled`):
  scripts in `tools/qa/jobs_e2e/` (see the header of each file for how to run).

## 8. Known limits
- No auto-apply (by design); capture can't read login-walled pages (LinkedIn often needs a login) → paste JD text.
- Push needs the app installed on iOS; headless browsers can't create real push subscriptions (tested with a mock
  push service instead). Notifications arrive within ~15 min of the due time (cron granularity).
- Pay comparison only within the same currency (others show 🟡). Amounts: INR in LPA, other currencies in thousands/yr.
- Offline mode is read-only (writes need a connection).
