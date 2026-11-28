# AI-Assisted Coding Interview — new section (plan, for approval; nothing built yet)

Source of requirements: `senior_ai_assisted_interview_preparation_context.md` (candidate profile, 14 abilities, 4 scenarios, the URL-shortener walkthrough,
communication templates, testing/concurrency/debug/git rules, Claude Code memory setup) + the user's brief:
"I give no source material — decide the topics. Only what the *prompt, approach, things to remember and what to SAY* for each question needs; the actual
knowledge already lives in other sections. Add a section of mock interviews of different types. Goal: never forget the concepts / the reusable checklist."

## 1. What this section is (and isn't)
- **Is:** a playbook of *how to behave and what to say* in an AI-assisted coding interview (agent allowed/expected): the loop, the prompts, the review/verify rituals,
  the exact phrases for the interviewer, the traps, the follow-ups — per interview type — plus full timed mock interviews with planted bugs and a debrief.
- **Isn't:** Java/Spring/DB/concurrency teaching. Every topic links to the existing topic that holds the knowledge (e.g. transactions → Spring lecture, retries → HLD idempotency,
  Testcontainers → Interview-QA) via `related` + inline links; no duplicated theory.
- **Tool-agnostic principles, Claude Code concrete examples** (the user uses Claude Code). No claim that any company uses a particular format; examples labelled illustrative.

## 2. New subject
`ai-coding` — "AI-Assisted Coding Interview" (category interview, authored: true, own hue/glyph "AC"). Authored per the user's explicit request (CONTRACT §0 allows
authored subjects only for those the user approves; this is approved) → add to CONTRACT/AGENTS lists. Same JSON topic schema (learn blocks, questions with `cue`,
`revise`), so it automatically gets: sidebar, Revise tab, Reels/Random cards (+ P0 tagging), search, Daily Plan, notes/"My version" editing, PrepOS Bot context, Visualize.

## 3. Content map (≈ 38 topics, ≈ 300 Q&A cards)
**A. The Playbook (the reusable core) — 11 topics**
1. Start here: the 10-step loop (Understand→Clarify→Explore→Plan→Delegate→Review→Test→Debug→Verify→Deliver), the one-page "never forget" card, how to use this section.
2. What interviewers evaluate (rubric, green/red flags, ownership signals, how to narrate while the agent works, time-boxing a 60–90 min slot).
3. Clarifying requirements (priority question bank by archetype; assumptions log; the opening line).
4. Exploring an unfamiliar repo (read-only first; commands; verify the agent's claims; trace one request; Java/Spring, Node, Python layouts).
5. Prompting the agent (anatomy: goal · context · constraints · scope fence · output format · verification; templates for explore/plan/implement/test/debug/review/refactor; anti-patterns; decomposition; context hygiene: plan mode, /clear, /compact, fresh sessions, subagents).
6. Reviewing AI-generated code (risk-class checklist: correctness, concurrency, transactions, security, perf, error handling, tests, scope creep; hallucinated APIs; over-engineering; the diff ritual).
7. Testing with AI (what to ask per layer; fail-first; are these tests meaningful; Testcontainers vs mocks; concurrency tests; "never say tests passed unless run").
8. Debugging with AI (disciplined loop; symptom→hypothesis tables: latency, duplicates, OOM, slow query, flaky/concurrency; investigate-before-edit; regression test).
9. Git safety & delivery (status/diff ritual, scope check, secrets, commit etiquette; the final-summary template; defending decisions; stating limitations & deferred work).
10. Senior signals to add proactively (trade-offs, security, observability, rollout/rollback, idempotency, failure modes, "what I'd do with more time").
11. Tools & setup (Claude Code essentials: CLAUDE.md, permissions, plan mode, memory, skills, subagents, hooks — **verified against current docs**; Cursor/Copilot/ChatGPT equivalents; pre-interview setup checklist; what to do when the tool is slow/wrong/unavailable; transparency about AI use).

**B. Scenario playbooks — 10 topics**, each = "questions the interviewer will effectively ask in this format", with for each: *what to say · the prompt · approach · what to verify · remember · traps · follow-ups*:
feature in an existing repo · debug an unfamiliar app · build a small app from scratch · review AI-generated code/PR · refactor legacy code · write/repair tests · integrate a third-party API · performance investigation · migration/upgrade (library, schema) · "explain the architecture while you code".

**C. Interviewer questions about AI usage — 3 topics (≈ 60 Q&A with model answers to *say*):** trusting & verifying AI output, hallucinations, security/privacy of code sent to AI, what you never delegate, prompting strategy, AI vs own skill, handling disagreement with the agent, failure stories.

**D. Quick revision — 6 one-screen topics:** the loop card · prompt templates cheat-sheet · phrases to say (communication templates) · review checklist · before/during/after checklists · recovery playbook ("agent went off the rails" / out of time / stuck).

**E. Mock interviews — 7 full mocks (different types)**, each: the interviewer's brief · minute-by-minute plan · the phases with the *exact prompts* and *what to say* · the planted traps/bugs (shown as realistic code in the page, with reveal-answer blocks) · checkpoints + self-score rubric · interviewer follow-ups · ideal debrief · "what fails you":
1. From scratch: URL shortener (uses your context file's walkthrough, hardened).
2. Feature in an existing Spring Boot repo: payment retry with idempotency.
3. Debug: duplicate Kafka events / consumer.
4. Performance: slow endpoint (N+1 / missing index / unbounded query).
5. Review: AI-generated PR with ~6 planted defects (race, transaction, injection, validation, swallowed exception, scope creep).
6. Refactor legacy + add tests (characterization tests first).
7. Data-integrity/concurrency: inventory oversell / double booking.
(Optionally later: a "Mock Runner" island — timer + phase checklist + self-score, saved to progress.)

## 4. Per-question format (so you can recall it under pressure)
Each Q&A card answers in the same 5 labelled parts: **Say** (verbatim phrase for the interviewer) · **Prompt** (copy-ready text for the agent) · **Approach** (3–5 steps) · **Verify** (what to inspect) · **Remember** (one memory hook, the existing `cue {keywords, hook, icon}`). P0-tag the ~60 highest-value cards so Reels shows them first.
Memory aids: Visualize page per scenario (flow: the loop + where verification gates sit; sequence: you ⇄ agent ⇄ repo ⇄ tests), mnemonic for the loop, flashcards via the existing card system.

## 5. Build process
1. **Research (Opus agent):** verify current Claude Code features/commands from official docs + survey publicly described AI-assisted interview formats → `docs/ai-coding/FACTS.md` with citations; flag anything uncertain. No claims about specific companies.
2. **Skeleton (me):** subject entry, group/subgroup/order, topic stubs, authoring brief (`content/_audit/aic-PROMPT.md`), validator for the 5-part card format (`tools/qa/test_aic.mjs`: required labels, copy-ready prompt present, hook present, links resolve, no copied source text).
3. **Authoring waves (Opus for playbook + mocks + planted-bug code; Sonnet for quick-revision & Q&A-bank drafts), 6–8 parallel agents.**
4. **Independent QA (Opus):** technical accuracy (Java/Spring/DB/concurrency claims, planted bugs really bug and fixes really fix — executed where possible in a scratch Spring project), realism for a senior interview, tool-fact check against FACTS.md, tone/length (scannable), duplicate theory check.
5. **Ship:** build + deploy from a clean worktree, Visualize + cards check, commit.

## 6. Risks / honesty rules
- Tool features change fast → everything tool-specific is tagged with the version/date verified and links to docs.
- Planted-bug mocks must be *actually* buggy and the fixes *actually* correct → compile/run in a scratch project (Java 21 + Spring Boot + Testcontainers if Docker is available; otherwise unit-level verification).
- Don't invent the user's experience: phrases like "In my project…" are templates with placeholders, never claims.

## 7. Estimate
Research ~30 min · skeleton ~30 min · authoring ~3–4 h (parallel) · QA ~1 h · ship ~20 min → **≈ 5–6 hours of agent work** (plus any usage-limit pauses).

## 8. Decisions needed
1. Subject name/placement: new top-level subject **"AI-Assisted Coding Interview"** (recommended) vs inside Interview Q&A?
2. 7 mocks OK (or fewer/more)? Include a "Mock Runner" timer/score island (+½ h)?
3. Primary tool for the concrete prompts: **Claude Code** with notes for Cursor/Copilot/ChatGPT (recommended)?
4. Stack for the code in mocks: **Java 21 + Spring Boot + PostgreSQL/Kafka** (your target) — keep, or add a second language (Python/Node) variant for one mock?
