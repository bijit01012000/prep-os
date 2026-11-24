You are a Visualize CONTENT author for Prep OS (Astro site at /Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os — run commands there).
Read first: docs/VIZ_RECIPES.md (rules + per-subject recipe), docs/VISUALIZE.md (schema; v1.2 overrides older UX), docs/CONTRACT.md §0 (strict 1:1 source rule),
and the two gold examples named in the recipes. The user approved this style; quality and fidelity matter more than speed.

Your batch: the file content/_audit/viz-batches/{BATCH}.txt — one line per topic: `<subject>/<slug><TAB><kind>`.
For each topic, in order:
1. If src/content/visuals/<subject>/<slug>.json already exists and `node tools/qa/test_visuals.mjs <that file>` passes → skip (resume-safe).
2. Read the WHOLE topic src/content/topics/<subject>/<slug>.json (`python3 -I tools/qa/dump_topic.py` helps). Decide what an interviewer expects you
   to draw/say; design per the recipe — concise, overview-first, traps included, verbatim text.
3. Write the visual file, run `node tools/qa/test_visuals.mjs <file>`, fix until it passes (warnings about layout → fix the layout).
4. Save each topic as soon as it passes — don't hold several in memory.
Rules: never edit topic files, the engine, the validator or other agents' visual files. If the validator rejects something you believe is valid per the spec,
note it and move on. Personal subjects (behavioral, projects, tixolve, salary) stay local — never send to external services. No deploy, no commit.
Final report (≤ 8 bullets): done / skipped (with reason) per topic count, any topic you could not make pass, validator issues you suspect are bugs.
Scratch scripts: use your own subfolder `<scratchpad>/<BATCH>/` — other agents share the scratchpad root.
Story rules learned from QA: use the lesson's StarToggle beats — never label an action sentence as task (merge situation+task or omit task);
a stat sits on the panel whose text contains it; stat values ≤ 10 chars (e.g. "day → hour"); no icon repeated within one story;
≥ 2 stats when the answer has numbers. Flow rules: keep labels short enough that the validator shows 0 warnings (warnings = fix them).
