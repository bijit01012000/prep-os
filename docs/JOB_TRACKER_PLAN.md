# Job Hunt OS — Product Plan (draft for approval)

Owner: Bijit · PM/Eng: Claude · Status: **PLAN — nothing built yet**

## 1. Problem & goal
Job hunting is scattered: postings on LinkedIn / Naukri / Instahyre / company career pages, applications in each portal,
recruiter threads in Gmail/WhatsApp, interview dates in the calendar, follow-ups in your head. Things slip (missed follow-ups,
forgotten referrals, which résumé went where, what CTC you quoted).

**Goal:** one private place to *capture* every opportunity in seconds, *apply* with everything pre-filled at hand,
*track* every application through its stages, and get *nudged* at the right time — tied into Prep OS so each interview
comes with a revision plan.

**Success metrics:** 0 missed follow-ups/interviews · time to log a new job < 30 s · time to fill an application form
roughly halved via the Apply Kit · weekly funnel visible (applied → response → interview → offer).

## 2. What "apply directly here" can honestly mean
- Portals (LinkedIn, Naukri, Workday, company ATSs) **do not offer an "apply" API** to individuals, and bots that submit
  applications break their terms (account bans) — so the app will **not** auto-submit applications.
- What it *will* do (gets ~90% of the benefit):
  1. **Open the real apply page** from the app in one tap, with your **Apply Kit** beside it: résumé version to upload,
     copy-buttons for every common form field (notice period, current/expected CTC per the salary playbook, links,
     work-auth, "why this company" draft), cover-letter / referral-request templates auto-filled with company + role.
  2. **Email-based applications** (referrals, recruiters): compose with template → opens a prefilled Gmail draft.
  3. **"I applied"** in one tap logs the date, résumé version, source, and schedules the follow-up automatically.

## 3. Separate workspace (not mixed with prep)
- Same site + same login, but a separate area **/jobs/** with its own top bar, nav, dashboard and colour accent; a small
  "Prep ⇄ Jobs" switch in the header. Prep dashboard stays untouched.
- Only deliberate bridges: an interview card links to a generated **"Prep for this interview"** list of Prep OS topics;
  offers link to the Salary playbook's offer calculator.

## 4. Features (MVP → later)
### MVP (Phase 1)
- **Quick capture:** paste a job URL (or text of the JD) → server fetches page title/company where the site allows it,
  else manual fields; also a mobile **Share-to-Prep-OS** target (installable app) and a bookmarklet for desktop.
- **Application record:** company, role, link, source, location/remote, CTC range, status, priority (A/B/C), referral &
  contact, résumé version used, JD snapshot (saved text — postings disappear), notes, tags.
- **Pipeline board** (drag cards): Wishlist → Applied → Screening/OA → Interviews (rounds) → Offer → Accepted ·
  Rejected · Ghosted · Withdrawn. List + table views with filters/search.
- **Timeline per application:** every status change, email, call, round, outcome — auto-logged + manual entries.
- **Interviews:** rounds with date/time, type (DSA / LLD / HLD / behavioral / HR), interviewer, link, feedback, outcome.
- **Today view (jobs dashboard):** follow-ups due, interviews today/tomorrow, applications to send, stale ones
  (no reply in N days), weekly goal (e.g. 15 applications/week) with streak.
- **Apply Kit:** profile answers, résumé versions (PDF upload), templates with {{company}}/{{role}}/{{recruiter}} fields:
  cold email, referral ask, follow-up after 7 days, thank-you after interview, offer negotiation (from your salary guide).
- **Reminders engine:** rules like "follow up 7 days after applying if no response", "thank-you note 2 h after an
  interview", "prep plan 3 days before an interview", "offer deadline in 48 h".

### Phase 2 — Notifications & calendar
- **Push notifications** to phone + laptop (installable web app; works on Android/desktop, iOS 16.4+ once installed).
- **Daily digest email** at 8:30 am (what's due today) + instant alerts for interviews/offer deadlines.
- **Calendar:** each interview gets an "Add to calendar" (.ics) or Google Calendar event.
- Scheduled checks run on Cloudflare Cron (every 15 min) — no server to maintain.

### Phase 3 — Job discovery in one place
- **Company watchlist:** for companies using Greenhouse / Lever / Ashby / SmartRecruiters, their **public job-board
  feeds** are polled daily; new roles matching your filters (e.g. "Backend", "SDE II", "Bengaluru/Remote", Java/AI) land in
  an inbox with a notification — no scraping, official public feeds.
- **Job-alert emails** (LinkedIn/Naukri/Instahyre alerts) → optional: forward them to a dedicated address that the app
  parses into the inbox. (Needs email routing on a custom domain — optional.)
- De-duplication across sources; "Not interested" learns your filters.

### Phase 4 — Insights & AI helpers (optional)
- **Funnel analytics:** response rate by source, by résumé version, by referral vs cold; time-in-stage; weekly trends.
- **JD → prep:** extracts skills from the JD and builds a Prep OS revision list (e.g. Kafka, rate limiter, Spring
  Security) and a mini Daily-Plan block for that interview.
- **AI drafts** (needs a Claude API key, small cost): tailored cover letter / referral message / "why this company",
  résumé-bullet suggestions per JD, post-interview reflection. Always editable, never sent automatically.

## 5. Data & architecture
- Relational data (companies, applications, rounds, contacts, events, reminders) → **Cloudflare D1** (SQLite, 5 GB free) —
  the storage layer from the Prep sync already has a D1 adapter; job data gets its own tables. Files (résumé PDFs, offer
  letters) → **Cloudflare R2** (10 GB free). Everything stays behind the existing login; private; exportable as JSON/CSV.
- Worker API: `/api/jobs/*` (CRUD), `/api/jobs/capture` (URL → metadata), cron handler for reminders/feeds,
  Web Push (VAPID keys as Worker secrets).
- UI: Astro pages + Preact islands under `/jobs/` (board, table, record, today, kit, settings), mobile-first.

## 6. Phased delivery (each phase = build → e2e test → deploy → your review)
| Phase | Scope | Rough effort |
|---|---|---|
| 1 | Separate /jobs workspace, capture, records, board, timeline, interviews, Today view, Apply Kit, in-app reminders, D1 + R2 | 1 day of agent work |
| 2 | Push + daily email digest + calendar | ½ day |
| 3 | Company watchlist feeds (Greenhouse/Lever/Ashby) + inbox | ½–1 day |
| 4 | Analytics, JD → prep, AI drafts | ½–1 day |

## 7. Risks
- Portals change pages → URL auto-fill may fail for some sites (manual fields always work).
- iOS push needs the app installed to the home screen.
- Email sending/forwarding needs a domain on Cloudflare (optional; push covers notifications without it).
- Personal data (CTC, offers, contacts): stays private behind login; strong password strongly recommended first.

## 8. Decisions (confirmed 2026-11-18)
1. **Notifications: push only** (no email). Phase 2 = Web Push + Cloudflare Cron + calendar (.ics).
2. **Sources: all** — LinkedIn, Naukri, Instahyre, company career pages, referrals/recruiters, plus every other channel
   (Wellfound/AngelList, Cutshort, Hirist, IIMJobs, Indeed, Glassdoor, X/Twitter, communities, campus/alumni, hiring events).
   Source is a first-class field with per-source analytics; capture works for any URL or pasted text.
3. **Pay-grade filter (new requirement):** a **Target pay** setting you can change any time —
   minimum **fixed** and minimum **total CTC** (LPA, currency selectable), optional "stretch target".
   Every job stores its pay range (min/max, fixed vs total, "not disclosed"). The board/inbox shows a pay badge:
   🟢 meets target · 🟡 within 10% below / unknown · 🔴 below target. Default view hides 🔴 (toggle to show);
   changing the target re-evaluates every job instantly. Expected-CTC answers in the Apply Kit are derived from the
   target + your salary guide (open/close numbers). Discovery (Phase 3) applies the same filter where salary is published.
4. **Rollout: Phases 1 + 2 together**, then your review. AI drafts (Phase 4) decided later (needs a Claude API key).
