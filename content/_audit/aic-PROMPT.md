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
