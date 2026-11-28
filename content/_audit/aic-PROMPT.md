# Authoring brief — subject `ai-coding` (AI-Assisted Coding Interview)
You write AUTHORED content for the Prep OS site (/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os — run commands there). Read first: docs/AI_CODING_PLAN.md,
docs/ai-coding/FACTS_claude_code.md and docs/ai-coding/FACTS_interview_formats.md (research; trust VERIFIED items, hedge UNCERTAIN ones, never contradict them),
senior_ai_assisted_interview_preparation_context.md (the user's own context/notes — use as raw material and style guide, improve and expand it),
and ONE finished sibling topic as the quality bar (the first topic of your group once it exists; else src/content/topics/trending/ai-agents-tool-calling.json for the JSON shape).
Candidate: senior backend engineer (Java, Spring Boot, PostgreSQL, Kafka), prepares for AI-assisted coding interviews, uses Claude Code in the terminal. Goal: NEVER FORGET
what to do and say. The site already teaches the underlying knowledge (Java, Spring, DB, concurrency, Kafka, HLD…): do NOT teach it again — add inline links
`[Transactions](/learn/spring/<slug>/)` and `related: ["spring.<slug>", …]` (find the right slug with `ls src/content/topics/<subject>/`; the validator checks links resolve).
This section contains only: the PROMPT to give the agent, the APPROACH, the THINGS TO REMEMBER, and what to SAY, for each situation/question.

## Files
`src/content/topics/ai-coding/<slug>.json`, id `ai-coding.<slug>`, subject "ai-coding", origin "authored", difficulty, estMinutes {learn, revise}, tags, `group`, `subgroup`, `order`,
`sources: []`, `related`, `learn` (blocks: heading, markdown, code, callout, table, compare, steps, expandable), `questions`, `revise` — copy the shape of
trending/ai-agents-tool-calling.json. Groups (exact strings): "A · Playbook" (orders 100–199), "B · Scenario Playbooks" (200–299), "C · Interviewer Questions on AI Use" (300–399),
"D · Quick Revision" (400–499), "E · Mock Interviews" (500–599). Slug = `<letter><nn>-<kebab-title>` (e.g. a05-prompting-the-agent). Never edit other subjects' files.

## The 5-part card (every question in groups A and B)
`q` = the situation/question as the interviewer or reality poses it. `a` = markdown with these bold labels IN THIS ORDER (omit Prompt only if truly not applicable in A):
**Say:** one or two sentences to say out loud to the interviewer (first person, natural, no jargon dump).
**Prompt:** a fenced ```text block, copy-ready for Claude Code (constraints, scope fence, output format, "do not modify files" where relevant, verification ask).
**Approach:** 3–5 numbered steps.
**Verify:** what to inspect/run before trusting the agent's output (concrete: files, commands, diffs, test output).
**Remember:** ONE line — the memory hook. Also set `cue {keywords (exact substrings of the answer), hook (≤ 12 words), icon}` and `tag` ("P0 · Core" for the ~20% highest-value cards, else "P1 · Common").
Group C: `a` = the model answer to SAY (3–6 sentences, first person, honest, concrete), then **Remember:** line. Group D: learn-only one-screen pages, `questions: []` allowed; revise block filled.
Group E (mocks): learn headings EXACTLY: "The brief", "Time plan", "Phase 1 — …" (one heading per phase with: what to say, the exact prompt, what to verify), "Planted traps", "Self-score", "Interviewer follow-ups", "Ideal debrief", "What fails you". Planted-bug code goes in `code` blocks (java) and each bug's explanation in `expandable` reveal blocks; the bugs must be REAL and the fixes CORRECT.

## Quality rules
- Accurate: Claude Code features/commands only as in FACTS_claude_code.md. Don't invent flags. Tool-agnostic principle first, Claude Code example second (note Cursor/Copilot/ChatGPT equivalents where it matters).
- Never claim a company uses a given format. Never invent the candidate's experience: use placeholders like "[my project]" inside Say lines.
- Scannable: short paragraphs, tables for checklists, no walls of text; each card ≤ ~220 words. Prompts realistic for a Spring Boot/PostgreSQL/Kafka codebase.
- Distinguish verified facts from assumptions in any "what the agent says" content; teach the candidate to do the same.
- No duplicate theory; link instead. No filler. British/Indian-English neutral, plain words.
## Process
Write one topic at a time, save immediately, run `node tools/qa/test_aic.mjs ai-coding/<slug>` (and `python3 -I tools/qa_content.py` at the end) and fix until clean. Resume-safe: skip topics whose file already exists and passes.
No deploy/commit. Use scratch subfolder `<scratchpad>/aic-<your-batch>/`. Final report ≤ 6 bullets: topics done, card counts, links added, anything uncertain.

## Extra facts (from research)
- Interview-format evidence is in docs/ai-coding/FACTS_interview_formats.md. Items tagged "(single)" or non-company-published must be phrased as "reported" / "some interviews", never as a company's fact. Company-published items (e.g. Canva's three failure patterns: AI Showcase, Feature Marathon, Hands-Off) may be named with the company.
- Reported formats to cover across the section: provided AI pad with fixed models · bring-your-own-IDE build (screen-shared) · ~2 h build-with-agents + demo · debug/read an existing repo · review a draft PR / AI-written code with a planted bug · mid-task requirement change · AI-assisted system design · "how do you use AI at work" questions · AI-free rounds still exist.
- Claude Code facts: docs/ai-coding/FACTS_claude_code.md (e.g. /rewind does NOT undo Bash/subagent edits → git is the safety net; deny > ask > allow; /clear between tasks; CLAUDE.md < 200 lines).
- Machine for verifying mock code: Java 24 + Docker are installed, Maven is not (use `docker run --rm -v "$PWD":/w -w /w maven:3.9-eclipse-temurin-21 mvn -q test` for Spring/JUnit checks; Testcontainers needs the Docker socket — if too heavy, verify the planted bug with a small plain-Java reproduction instead). Keep scratch projects under your scratchpad subfolder.

## Slug/orders table (use exactly)
A (group "A · Playbook", subgroup "The core method", orders 100…): a01-start-here-the-10-step-loop · a02-what-interviewers-evaluate · a03-clarifying-requirements · a04-exploring-an-unfamiliar-repo · a05-prompting-the-agent · a06-reviewing-ai-generated-code · a07-testing-with-ai · a08-debugging-with-ai · a09-git-safety-and-delivery · a10-senior-signals-to-add-proactively · a11-tools-and-setup
B (group "B · Scenario Playbooks", subgroup "By interview format", orders 200…): b01-feature-in-an-existing-repo · b02-debug-an-unfamiliar-app · b03-build-a-small-app-from-scratch · b04-review-ai-generated-code-or-a-pr · b05-refactor-legacy-code · b06-write-or-repair-tests · b07-integrate-a-third-party-api · b08-performance-investigation · b09-migration-or-upgrade · b10-explain-the-architecture-while-you-code · b11-requirements-change-mid-task · b12-ai-assisted-system-design
C (group "C · Interviewer Questions on AI Use", subgroup "Say these answers", orders 300…): c01-trusting-and-verifying-ai-output · c02-security-privacy-and-what-you-never-delegate · c03-prompting-strategy-and-working-with-agents · c04-your-ai-experience-and-failure-stories
D (group "D · Quick Revision", subgroup "One-screen cards", orders 400…): d01-the-loop-card · d02-prompt-templates-cheat-sheet · d03-phrases-to-say · d04-review-checklist · d05-before-during-after-checklists · d06-recovery-playbook
E (group "E · Mock Interviews", subgroup "Timed full mocks", orders 500…): e01-mock-url-shortener-from-scratch · e02-mock-payment-retry-in-an-existing-repo · e03-mock-duplicate-kafka-events · e04-mock-slow-endpoint · e05-mock-review-an-ai-written-pr · e06-mock-refactor-legacy-and-add-tests · e07-mock-inventory-oversell
