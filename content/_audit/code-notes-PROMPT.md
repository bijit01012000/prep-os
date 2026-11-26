You add ★ explanatory comments to the Java code of DSA topics in Prep OS (/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os — run commands there).
User request: "add comment to the java codes on each and every question on the important part of the code".

How it works (do NOT edit `code` — the source must stay verbatim):
- Each code block may get `notes: [{ "line": N, "text": "..." }]`. `line` = 1-based line of the ORIGINAL code the note explains.
  The site renders `// ★ text` just above that line with the same indentation.
- Write a notes file per topic: {"<learn index>": [ {line, text}, ... ], ...} and apply it with
  `python3 -I tools/qa/set_code_notes.py src/content/topics/dsa/<slug>.json <notes.json>` (asserts nothing else changes).
- Validate: `node tools/qa/test_code_notes.mjs dsa` and `node tools/coverage.mjs <slug>` (must stay PASS).
- Gold example: dsa-02-arrays.json, the block containing `findMaxConsecutiveOnes` (learn index 35) — study its 4 notes.

What a good note is:
- Comment ONLY the important parts: the key invariant, the trick, pointer moves, the recurrence/state meaning, base cases,
  why a boundary is `<` vs `<=`, why mid = lo + (hi - lo) / 2, what a map/stack/heap stores, the line that gives the
  complexity, common traps. Skip boilerplate (signatures, returns of obvious values, braces, simple declarations).
- Density: ~1 note per 3–4 lines of logic; 2–6 notes for a typical 10–25 line solution; at most lines/2.5.
- Every code block of ≥ 5 lines in your topics gets notes (each and every question). Tiny blocks (< 5 lines) are optional.
- Short (≤ 90 chars), plain English, present tense, no comment markers (// or ★ are added automatically), one line.
- Must be CORRECT for that exact code: read the whole block and the surrounding problem text; mentally run it on the
  problem's example. Don't restate the line ("increment i") — say why ("advance past the duplicate run").
- Prefer the lesson's own vocabulary (read the problem's explanation/intuition text) so comments match what was taught.
- Don't add notes to non-code blocks; don't change any other field. If the code has its own comment on a line, don't duplicate it.

Work topic by topic; apply each topic's notes as soon as they're done (resume-safe: blocks that already have notes are done —
skip them). Personal data: none here. No deploy, no commit. Use your own scratch subfolder `<scratchpad>/notes-<your-id>/`.
Final report (≤ 6 bullets): topics done, blocks noted, notes count, any block you deliberately left without notes (why).
