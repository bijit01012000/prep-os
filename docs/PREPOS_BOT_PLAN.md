# PrepOS Bot — plan (draft for approval; nothing built yet)

## 1. What it is
A chat assistant available on **every page** (floating button → bottom sheet on phones, side panel on desktop), that knows
which page/topic/question you're on, your progress, and your own lesson text. Uses: doubt clearing, a different approach to a
question, explain a topic, follow-up questions / quiz me, critique my behavioral answer, "what should I study today".

## 2. The hard constraint: "use my Claude subscription"
Sources (verify before relying on them — policy text and dates have changed more than once):
- Legal & compliance: https://code.claude.com/docs/en/legal-and-compliance — subscription OAuth is for ordinary use of Claude Code / Anthropic's own apps;
  third-party apps may not route requests through Free/Pro/Max credentials.
- Agent SDK with your plan: https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan — plan-credit rules for `claude -p` / Agent SDK; dates conflicting.
- Community summary: https://dev.to/aviv_shaked/how-to-use-your-claude-promax-subscription-with-the-agent-sdk-python-typescript-4emi

So a Claude.ai subscription is **not an API key**. Two honest ways:
| | A. Anthropic API key (Console, pay-as-you-go) | B. Your subscription via Claude Code / Agent SDK on YOUR Mac |
|---|---|---|
| Billing | separate from the subscription, per token (cents per chat with Haiku/Sonnet) | your plan (credit/limits per Anthropic's current rules) |
| Works when Mac is off / on phone away from home | **yes** | **no** (a small bridge must run on your Mac) |
| Terms | clearly fine | personal use of your own Claude Code login appears fine; a *hosted app* using your plan credentials is what the terms prohibit — a private bridge on your own machine for yourself is the grey zone; **you** should read the policy and decide |
| Complexity | low | medium (bridge + Cloudflare Tunnel + shared secret) |

**Recommendation:** build a **provider interface** (`ask(messages, context) → stream`) with two backends, B first (matches your request),
A as the fallback/switch. Switch in Settings; the Worker tries B, falls back to A if the bridge is offline (only if you add a key).

## 3. Architecture
```
Any page ──► BotWidget (Preact island in Base.astro, lazy-loaded)
              │ POST /api/bot  (cookie-auth like the rest; SSE stream back)
              ▼
        Worker  ──► context builder:  page topic id + selected text/question + your edited "My version"
              │                       + compact progress summary (done/revise/due cards, streak) sent by the client
              │                       + top-k lesson passages from the site's own search index (grounding + "open section" links)
              ├──► Provider B: Cloudflare Tunnel → bridge on your Mac (Agent SDK / `claude -p`, your login)
              └──► Provider A: api.anthropic.com (secret ANTHROPIC_API_KEY)  — models: claude-haiku-5-5 (quick) / claude-sonnet-5-5 (default) / claude-opus-5-5 (deep)
        D1: threads + messages (per-page threads, delete anytime) · KV: daily usage counters
```
- System prompt: senior-interview coach; answer **grounded in your material**, cite section links, say clearly when going beyond it; no inventing facts about *your* projects.
- Quick-action chips by page type: Explain simply · Different approach · Why this trap? · Quiz me · Likely follow-ups · Critique my answer (behavioral/project, uses My version) · What should I study today (progress) · Save reply to my notes.
- Phase-3 tools (model calls them): `search_content`, `get_progress`, `open_topic`, `add_to_plan`.

## 4. Privacy & safety (matters: your rule "personal material never goes to external services")
- Anything the bot sends goes to Anthropic. So **personal subjects (salary, behavioral, projects, Tixolve, resume) are OFF by default**; a per-subject switch lets you opt in. The widget shows a small "sent to Claude" indicator.
- Keys/tokens only in Worker secrets (you run `wrangler secret put`; I can't). Bridge secret + Cloudflare Access/service token so the tunnel isn't public.
- Daily message/token cap + max tokens per reply; prompt caching of the static system prompt; no content logged outside your D1; "delete history" button.

## 5. Phases
1. **MVP (≈½ day):** widget on every page, streaming chat, page-aware context, provider interface + bridge (B) + key backend (A), thread history, daily cap.
2. **Grounding & progress (≈½ day):** retrieval from the search index with section links; progress summary; chips per page type; save-to-notes; settings (provider, model, personal-subject opt-ins).
3. **Tools & coaching (≈½ day):** tool use, mock-interview mode (behavioral/HLD follow-ups), "study today" using the Daily Plan.
4. **Polish/QA:** phone UX, offline/bridge-down states, cost counter, independent QA agent (content + security + a11y), deploy from a clean worktree.

## 6. Decisions I need from you
1. Billing path: **B first** (your subscription, Mac must be on) with A as fallback — or **A only** (simplest, always on)?
2. Personal subjects (behavioral/projects/salary/Tixolve): keep OFF by default?
3. Daily cap (messages) — suggest 40.
4. Okay that I use Opus for backend/security work, Sonnet for the widget UI, and an independent reviewer?

---
## 7. DECISIONS (user, 2026-11-28) + build contract
1. **Provider B only** (user's own Claude subscription via Claude Code on their Mac). If the Mac/bridge is offline → bot shows "offline" and is disabled. **No API-key backend.**
2. **Personal subjects are INCLUDED** (behavioral, projects, salary, Tixolve, resume) — the user explicitly consented; keep a small "sent to Claude" hint in the UI.
3. **No daily cap** (personal use). Still keep a sane max reply length and a per-request timeout.
4. Models: Opus for backend/security, Sonnet for UI, independent reviewer.

### Transport (no inbound ports on the Mac)
`cloudflared` quick tunnel (`cloudflared tunnel --url http://127.0.0.1:PORT`, no Cloudflare login needed, random *.trycloudflare.com URL) → the bridge
**heartbeats its current tunnel URL to the Worker** (`POST /api/bot/heartbeat`, header `x-bot-secret`, every 20 s) → Worker stores `{url, ts}` in KV key `bot:bridge`
(TTL ~60 s). Bot is "online" iff a heartbeat < 60 s old exists. cloudflared is NOT installed on this Mac: the start script installs/downloads it (brew or the
official binary into `tools/prepos-bot-bridge/bin/`, git-ignored) or tells the user the exact command.

### Bridge (`tools/prepos-bot-bridge/`, Node, no deps if possible)
- Listens on 127.0.0.1 only; every request must carry `x-bot-secret` (shared secret from git-ignored `.env`; the same value is a var in the git-ignored `wrangler.jsonc` as `BOT_SHARED_SECRET`).
- `POST /chat {system, messages:[{role,content}], model}` → runs `claude -p --output-format stream-json --include-partial-messages --model <alias> --tools "" --no-session-persistence --setting-sources ""` with an EMPTY temp cwd and a prompt built from system + transcript, streams text deltas back as SSE. It must NOT load the user's CLAUDE.md / memory / MCP / hooks, and must have NO tools (no file/shell access). Timeout 120 s; one concurrent request per thread; kill child on client abort.
- `GET /health`. Auto-restart wrapper + a launchd plist example; `caffeinate` note.

### Worker API (cookie-authenticated unless noted; add before the asset fallthrough in worker.js)
- `GET  /api/bot/status` → `{online, lastSeen}`
- `POST /api/bot/chat` body `{threadId?, message, model?, chip?, context:{path, subject, topicId, title, questionId?, selection?, progress?}}` → SSE events: `delta {text}`, `done {threadId, sources:[{title,url}]}`, `error {message}`; offline → 503 `{error:'offline'}`.
- `GET /api/bot/threads?topicId=`, `GET /api/bot/threads/:id`, `DELETE /api/bot/threads/:id`, `DELETE /api/bot/threads` (all). Stored in D1 (new `bot_threads`, `bot_messages` tables; migration file + docs/STORAGE-style note).
- `POST /api/bot/heartbeat` (secret auth, NOT cookie) `{url}`.
- Context builder (server-side): topic text/outline for `context.topicId` + selected question/answer (+ the user's "My version" if the client sends it) + top-k passages from the site's own search index
  (env.ASSETS) for grounding with section links → `sources`. System prompt = senior-interview coach: ground in the user's material, cite sections, say when going beyond it, never invent facts about the user's own projects/experience.
- Chips (prompt templates live server-side, client sends the chip id): explain-simply, different-approach, why-this-trap, quiz-me, follow-ups, critique-my-answer, study-today (uses `progress`), summarize-page.

### Widget (Preact island `BotWidget`, lazy; mounted once in `Base.astro`, every page except /login)
Floating button (bottom-right, above sticky bars; hidden while the Visualize phone bar is up or moved clear of it), sheet/panel, streaming markdown render (safe renderer `md-client.ts`), chips by page type, model picker (Haiku/Sonnet/Opus), thread history per page with delete, "Save reply to my notes" (reuse UserNotes storage), offline state (disabled with explanation), keyboard (Esc closes), a11y, 5 themes, 320 px OK, reduced motion. Page context from `data-*`/props on the page; progress summary built client-side from `prepos:v1`.
