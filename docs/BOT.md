# PrepOS Bot — backend, bridge & operations

Chat assistant on every page, answered by **your own Claude subscription** through Claude Code (`claude -p`) running
on **your Mac**. No API key, no daily cap. If the Mac/bridge is off, the bot shows "offline". Contract:
`docs/PREPOS_BOT_PLAN.md` §7. Widget: `src/components/bot/` (front-end, separate).

## 1. Privacy (read this)
- What is sent: your message, the current page's lesson text (from the built site), search hits from your other
  topics, the open question / selected text, your "My version" (only with *Critique my answer*), and a progress summary.
  Personal subjects (behavioral, projects, salary, Tixolve) are included — you consented (plan §7.2).
- Where it goes: browser → your Worker → your bridge on your Mac (Cloudflare quick tunnel, shared secret) → `claude -p`
  → Anthropic. **Nowhere else.** Thread history is stored in your own D1 (`prep-os-jobs`); "delete" removes it.
- Nothing logs content. The Worker logs short error codes only; the bridge logs sizes, durations and status.
- `claude -p` is isolated (verified 2026-11-28 with Claude Code 2.1.331, see §5): no tools, no files, no MCP, no
  CLAUDE.md / memory / hooks / skills, no saved session, an empty temp working directory, a minimal environment.
  Claude Code itself still puts your **account e-mail** in the model's environment block (it said so and declined to
  repeat it); nothing else about you or your machine.

## 2. One-time setup
1. **Secret** — already generated: `BOT_SHARED_SECRET` is in the git-ignored `wrangler.jsonc` (vars) **and** in the
   git-ignored `tools/prepos-bot-bridge/.env`. Same value in both. Never commit either file. To rotate: generate
   `node -e 'console.log(require("crypto").randomBytes(32).toString("base64url"))'`, put it in both, redeploy.
   (Optional, stricter: delete it from `wrangler.jsonc` and run `npx wrangler secret put BOT_SHARED_SECRET` instead.)
2. **D1 tables** — `migrations/jobs/0002_bot.sql` (`bot_bridge`, `bot_threads`, `bot_messages`). Applied to the remote
   `prep-os-jobs` on 2026-11-28. Re-run is safe: `npx wrangler d1 execute JOBS_DB --remote --file=migrations/jobs/0002_bot.sql`
3. **Deploy** the Worker as usual (`npm run build && npx wrangler deploy`).
4. **cloudflared** (not installed on this Mac yet): `brew install cloudflared` — or just run `start.sh`, which installs it
   with Homebrew, or downloads the official binary into `tools/prepos-bot-bridge/bin/` (git-ignored) when Homebrew is absent.
5. `claude` must be signed in (`claude` once, interactively). Long-running bridge: sign-ins expire (the CLI warns
   "this sign-in ends between …"); run `claude setup-token` and put the token in `.env` as `CLAUDE_CODE_OAUTH_TOKEN=…`.

## 3. Start / stop the bridge
```sh
cd ~/Desktop/AAA_Final_preparation_site/prep-os
./tools/prepos-bot-bridge/start.sh          # Ctrl-C to stop → the bot goes offline within seconds
```
`start.sh` checks `.env`, node and claude, installs cloudflared if missing, runs the bridge under `caffeinate -i`
(the Mac doesn't idle-sleep; closing the lid still sleeps it) and restarts it if it crashes. Healthy log:
`tunnel up: https://…trycloudflare.com` then `heartbeat → https://prep-os…: ok (online as …)`.
- At login, always on: copy `tools/prepos-bot-bridge/com.prepos.bot-bridge.plist.example` to
  `~/Library/LaunchAgents/com.prepos.bot-bridge.plist`, fix the paths, `launchctl load ~/Library/LaunchAgents/com.prepos.bot-bridge.plist`.
- Heartbeat errors are explained in the log: 401 = secret differs between `.env` and the deployed Worker;
  501 = Worker not deployed with `BOT_SHARED_SECRET`/`JOBS_DB`; 503 = D1 tables missing.

## 4. How it works
```
widget ─POST /api/bot/chat (cookie)─► Worker ─► D1 bot_bridge: last heartbeat < 60 s?  no → 503 {error:'offline'}
                                        │ context: lesson text (ASSETS + HTMLRewriter) + top-6 search hits + page context
                                        └─POST <tunnel>/chat (x-bot-secret) ─► bridge 127.0.0.1:8799 ─► claude -p (stream-json)
widget ◄── SSE delta… done{threadId,sources} ◄── Worker (re-emits, saves thread) ◄── SSE delta… done ◄──┘
bridge ─POST /api/bot/heartbeat {url} (x-bot-secret, every 20 s, BEFORE the cookie gate)─► Worker → D1
```
- **Worker** (`worker.js` → `src/server/bot/`): `api.js` routes, `util.js` validation / constant-time secret compare /
  heartbeat TTL / bridge-URL allowlist (`https://*.trycloudflare.com`; extra hosts via var `BOT_BRIDGE_HOSTS`;
  `http://127.0.0.1` only with `BOT_ALLOW_LOCAL=1` for tests), `prompt.js` system prompt + chip templates + transcript,
  `retrieve.js` lexical top-k, `lesson.js` page-text extraction, `sse.js` SSE encode/parse.
- **Heartbeat in D1, not KV** (deviation from plan §7): 20 s heartbeats ≈ 4,300 writes/day, above the KV free-plan
  write quota (1,000/day, shared with progress sync), and D1 reads are strongly consistent.
- **Retrieval**: `/search/<subject>.json` (or `/search-index.json` on pages without a subject), cached per isolate for
  10 min. Query = message + open question + selection + title → stop-words out, tiny stemmer on both sides, idf-weighted
  exact-word hits (title ×2, hits inside compound words ×0.3), dedupe by URL, top 6; the current page is skipped
  (its text is sent separately, ≤ 14,000 chars: whole page if it fits, else outline + intro + best-matching blocks).
- **Sources** in `done` = cited URLs first, then the remaining retrieved ones (max 6).
- **Chips** (ids from the client, wording server-side): explain-simply, different-approach, why-this-trap, quiz-me,
  follow-ups, critique-my-answer, study-today (uses `progress.dueTopicIds`), summarize-page.
- **Limits**: body 64 KB, message 8,000 chars, selection 4,000, My version 8,000, progress JSON 4,000; history = last
  16 rows within 24,000 chars; reply ≤ 40,000 chars; bridge timeout 120 s (Worker 130 s); one concurrent reply per
  thread (409 `busy`), two overall (429). Browser closes → Worker aborts → bridge kills `claude`.
- Models: widget sends `claude-haiku-5-5` / `claude-sonnet-5-5` / `claude-opus-5-5` (or `haiku|sonnet|opus`); the bridge
  runs `claude --model haiku|sonnet|opus` (latest of each). Default sonnet.

### API (all cookie-auth except heartbeat; writes need same origin)
| Route | Result |
|---|---|
| `GET /api/bot/status` | `{online, lastSeen, configured}` |
| `POST /api/bot/chat` `{threadId?, message, model?, chip?, context:{path, subject, topicId, title, questionId?, question?, selection?, myVersion?, progress?}}` | SSE `delta {text}` · `done {threadId, sources:[{title,url}]}` · `error {message}`; 503 `{error:'offline'}`; 409 busy; 422 invalid |
| `GET /api/bot/threads?topicId=` | `{threads:[{id,title,topicId,path,subject,createdAt,updatedAt,messages}]}` (no param = all, newest 100) |
| `GET /api/bot/threads/:id` | `{thread, messages:[{id,role,content,chip?,model?,sources,createdAt}]}` |
| `DELETE /api/bot/threads/:id` · `DELETE /api/bot/threads` | `{ok:true}` · `{ok:true, deleted:n}` |
| `POST /api/bot/heartbeat` `{url}` / `{stopping:true}` + header `x-bot-secret` | `{ok, ttlMs}`; 401 bad secret; 422 bad URL |

Bridge (`tools/prepos-bot-bridge/`): `POST /chat {system, messages, model, threadId}` → SSE `delta`/`done`/`error`
(+ `: ping` every 15 s); `GET /health`. Both require `x-bot-secret`; listens on 127.0.0.1 only.

## 5. Verification (2026-11-28)
- `node tools/qa/test_bot.mjs` — 27 groups: secret compare, TTL, URL allowlist, validation, SSE (any chunking, CRLF),
  tokenizer/stemmer/ranking, block selection, prompt + chips, transcript, bridge flags/env/parsers, Worker routes with an
  in-memory D1 + mocked bridge (offline 503s, passthrough, storage, follow-up history, errors, deletes).
- Local e2e (`wrangler dev --local` + bridge with `NO_TUNNEL=1 BRIDGE_PUBLIC_URL=http://127.0.0.1:8799` +
  `BOT_ALLOW_LOCAL=1`): no-cookie 401, bad-secret heartbeat 401, heartbeat → online, real `claude -p` (haiku) streamed
  ~130 deltas (first ≈ 1.6–3 s), quiz chip + graded follow-up on the same thread, threads list/detail, client abort
  kills `claude`, no temp dirs or saved sessions left behind.
- Isolation experiment (through the full stack): asked "what do you know about me / which files, tools, MCP servers,
  CLAUDE.md, memory can you see / cwd / can you run shell" → no name/projects/preferences, no files, no tools, no MCP,
  no CLAUDE.md or memory, only the PrepOS system prompt; it mentioned an account e-mail exists but didn't repeat it.
  `--bare` was tested and rejected: it forces API-key auth ("Not logged in").
- Not yet verified: a real `cloudflared` quick tunnel (cloudflared isn't installed here) — first run of `start.sh` does that.
