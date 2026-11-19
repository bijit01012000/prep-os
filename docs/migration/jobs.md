# Job Hunt OS — build checklist (Phases 1 + 2) — resumable

Plan: docs/JOB_TRACKER_PLAN.md · Guide: docs/JOBS.md · Scratch test env: $SCRATCH/jobs/ (wrangler.test.jsonc, state/, dist/)

## Status
- [x] 1. Domain lib `src/lib/jobs/*` (status, pay, reminders, templates, prep, ics, capture, csv, schema, time, webpush)
- [x] 2. Unit tests `tools/qa/test_jobs.mjs` (incl. RFC 8291 vector)
- [x] 3. D1 migration `migrations/jobs/0001_init.sql`
- [x] 4. Worker API `src/server/jobs/api.js` + cron `src/server/jobs/cron.js` + `worker.js` wiring
- [x] 5. Build-time endpoints `/jobs/seed.json`, `/jobs/topics.json`
- [x] 6. UI: JobsLayout, jobs.css, islands (Today, Board, List, Detail, Add, Kit, Settings, Interviews)
- [x] 7. PWA: manifest, sw.js (scope /jobs/), icons; Prep ⇄ Jobs switch in Base
- [x] 8. VAPID keys → git-ignored wrangler.jsonc vars
- [x] 9. Local e2e (wrangler dev --local + Playwright 375/1440) + scheduled() + mock push
- [x] 10. Existing tests + astro build (to scratch)
- [x] 11. docs/JOBS.md
- [x] 12. Remote D1 migration applied (`wrangler d1 execute prep-os-jobs --remote --file ...`) — then STOP (assistant deploys)

## Log
- 2026-11-18: domain lib + 25 unit test groups pass (RFC 8291 vector OK); migration 0001; API + cron + worker wiring; seed/topics endpoints.
- UI islands, layout, CSS, PWA (manifest/sw/icons), Prep⇄Jobs switch written; next: build + local e2e.
- 2026-11-19: VAPID keys in git-ignored wrangler.jsonc vars; local env up (scratch wrangler.test.json, mock push :9911, dev :8787); e2e scripts scratch/jobs/e2e/{run,push}.mjs; fixes: stale-bootstrap race, detail-delete undo toast.
- 2026-11-19: e2e PASS — 1440px 59/59, 375px 57/57, push/cron 19/19; existing tests pass (merge, plan, cards, jobs, qa_content). UI polish (stats grid, nav align, kit dup) → needs rebuild + re-run.
- 2026-11-19: after UI polish rebuild: e2e 375 57/57, 1440 59/59, push/cron 19/19; tsc: no new errors; docs/JOBS.md written; e2e scripts copied to tools/qa/jobs_e2e/. Next: remote D1 migration.
- 2026-11-19: remote D1 migration 0001 applied to prep-os-jobs (success, 13 tables). STOP — deploy is done by the assistant.
