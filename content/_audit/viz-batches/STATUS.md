# Visualize rollout — status & resume

Last updated: **2026-11-25** (UTC). Regenerate every number on this page with:

```bash
cd /Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os
node tools/viz_status.mjs          # prints summary + writes content/_audit/viz-status.json
```

## Goal

Every topic (615) gets a concise, one-glance Visualize page in the approved style: 2–3 scenes,
4–6 points per scene, overview-first, verbatim lesson text, traps included. Files live in
`src/content/visuals/<subject>/<slug>.json`; a file with `{"topicId": ..., "skip": "reason"}` means
“no Visualize tab” (allowed for pure indexes/listings).

## Snapshot

- **324 rendered**, **7 deliberate skips**, **284 still missing** (of 615 topics).
- **27/66 batch files complete**; 39 still have work.
- Validator: `node tools/qa/test_visuals.mjs` → **324 pass, 0 fail, 7 skip**, 273 layout warnings.
  Warnings are polish items (long adjacent labels / edges), not failures; the authoring brief asks for zero.
- All topic JSON is untouched; only visual files and the validator were changed in this pass.

| Wave | Done | Skip | Missing |
|---|---:|---:|---:|
| w1 | 164/171 | 5 | 2 |
| w2 | 60/192 | 0 | 132 |
| w3 | 55/55 | 0 | 0 |
| w4j | 10/57 | 0 | 47 |
| w4l | 9/64 | 1 | 54 |
| w5d | 6/17 | 1 | 10 |
| w5m | 15/52 | 0 | 37 |
| other | 5/7 | 0 | 2 |

Remaining by subject:

| Subject | Left / total |
|---|---:|
| hld | 126 / 228 |
| lld | 54 / 65 |
| java | 47 / 57 |
| trending | 24 / 28 |
| interview-qa | 13 / 25 |
| dsa | 10 / 18 |
| cs-fundamentals | 4 / 7 |
| docker-k8s | 4 / 7 |
| behavioral | 2 / 57 |

## How to resume (any model / new session)

1. Run `node tools/viz_status.mjs` — it lists every open batch and exact missing count.
2. Read, in this order: `content/_audit/viz-batches/PROMPT.md`, `docs/VIZ_RECIPES.md`,
   `docs/VISUALIZE.md` (v1.2 overrides older sections; v1.3 kinds), `docs/CONTRACT.md` §0,
   and the gold examples named in `VIZ_RECIPES.md`.
3. Pick an open batch from the table below. Launch one authoring subagent per batch, 6–10 at a time;
   give it the batch file path and the `PROMPT.md` instructions. Authoring model that worked well:
   `opencode-go/claude-haiku-5-5` (the subagent API rejects the dotted catalog form `claude-haiku-5.5`).
   `opencode-go/gpt-6-luna` is the second author model (used for Java/DSA/map batches).
4. The agent must, per topic: skip if the file exists and passes; read the whole topic; write one file;
   run `node tools/qa/test_visuals.mjs <file>`; fix errors and warnings; save immediately. Never edit topic
   JSON, the engine, the validator, docs, or another batch.
5. After each batch: `node tools/viz_status.mjs`, then update the snapshot in this file.

## Open batches

| Batch | Wave | Done | Skip | Left |
|---|---|---:|---:|---:|
| `w1-05.txt` | w1 | 8/10 | 0 | 2 |
| `w2-03.txt` | w2 | 6/10 | 0 | 4 |
| `w2-04.txt` | w2 | 5/10 | 0 | 5 |
| `w2-05.txt` | w2 | 3/10 | 0 | 7 |
| `w2-06.txt` | w2 | 6/10 | 0 | 4 |
| `w2-07.txt` | w2 | 2/10 | 0 | 8 |
| `w2-08.txt` | w2 | 1/10 | 0 | 9 |
| `w2-09.txt` | w2 | 2/10 | 0 | 8 |
| `w2-10.txt` | w2 | 2/10 | 0 | 8 |
| `w2-11.txt` | w2 | 2/10 | 0 | 8 |
| `w2-12.txt` | w2 | 2/10 | 0 | 8 |
| `w2-13.txt` | w2 | 2/10 | 0 | 8 |
| `w2-14.txt` | w2 | 2/10 | 0 | 8 |
| `w2-15.txt` | w2 | 1/10 | 0 | 9 |
| `w2-16.txt` | w2 | 1/10 | 0 | 9 |
| `w2-17.txt` | w2 | 0/10 | 0 | 10 |
| `w2-18.txt` | w2 | 1/10 | 0 | 9 |
| `w2-19.txt` | w2 | 1/10 | 0 | 9 |
| `w2-20.txt` | w2 | 1/2 | 0 | 1 |
| `w4j-01.txt` | w4j | 7/10 | 0 | 3 |
| `w4j-02.txt` | w4j | 2/10 | 0 | 8 |
| `w4j-03.txt` | w4j | 1/10 | 0 | 9 |
| `w4j-04.txt` | w4j | 0/10 | 0 | 10 |
| `w4j-05.txt` | w4j | 0/10 | 0 | 10 |
| `w4j-06.txt` | w4j | 0/7 | 0 | 7 |
| `w4l-01.txt` | w4l | 8/10 | 1 | 1 |
| `w4l-02.txt` | w4l | 0/10 | 0 | 10 |
| `w4l-03.txt` | w4l | 1/10 | 0 | 9 |
| `w4l-04.txt` | w4l | 0/10 | 0 | 10 |
| `w4l-05.txt` | w4l | 0/10 | 0 | 10 |
| `w4l-06.txt` | w4l | 0/10 | 0 | 10 |
| `w4l-07.txt` | w4l | 0/4 | 0 | 4 |
| `w5d-02.txt` | w5d | 1/6 | 0 | 5 |
| `w5d-03.txt` | w5d | 0/5 | 0 | 5 |
| `w5m-01.txt` | w5m | 5/10 | 0 | 5 |
| `w5m-03.txt` | w5m | 0/10 | 0 | 10 |
| `w5m-04.txt` | w5m | 0/10 | 0 | 10 |
| `w5m-05.txt` | w5m | 0/10 | 0 | 10 |
| `w5m-06.txt` | w5m | 0/2 | 0 | 2 |

Completed batches: the other 27 files in `content/_audit/viz-batches/` (all lines done or skipped).

### Not in any batch

- `behavioral/how-to-use` — index/how-to page; `skip` is the sensible outcome.
- `behavioral/part-viii-reference` — reference/part map; use `map` or `skip`.
- Five gold/demo visuals exist outside batches: `behavioral/q23-production-incident`,
  `dsa/binary-search`, `hld/book-21-...`, `interview-qa/step-05-java-design-patterns`,
  `lld/behavioural-observer`.

## Gotchas learned so far

- **Validator now exempts map/sequence IDs.** `test_visuals.mjs` used to number-check `questions`/`clusters`/
  `msgs`/`focus`/`href` ID strings; that produced 115 false failures on concept maps. Fixed 2026-11-25.
- **Verbatim across markdown blocks:** the lesson corpus is joined with spaces. A sentence split across two
  markdown blocks can fail; quote the part that sits in one block (or the exact whole sentence).
- **Trailing punctuation matters:** copy the lesson sentence exactly (`ISR (in-sync replicas)` had no period).
- **Layout warnings:** the validator compresses empty grid rows/columns before the adjacency check, so spacing
  nodes apart with gaps does not help. Keep adjacent labels ≤ 12 chars; shorten titles to ≤ 6 words.
- **Icons:** only the shared set is accepted. `memory`, `stack`, `arrows`, `box` are rejected; use
  `server`, `db`/`queue`, `map`, `gear`, `book` as appropriate.
- **Map cap:** 24 chips per scene, ≤ 8 per cluster. The 53-question AI appendix legitimately uses 3 scenes.
- **Flow `show`:** the first point lists every node so the overview is complete; later points inherit.
- **No topic/engine edits, no commits, no deploys, no external services.** Content is personal.

## Definition of done

1. Every batch in the table has 0 missing (rendered or `skip`).
2. `node tools/qa/test_visuals.mjs` → 0 failed; aim for 0 warnings (currently 273 across ~50 files).
3. `python3 tools/qa_content.py` still `ALL CLEAN` (topics untouched).
4. `npm run build` succeeds; new `/visualize/...` routes appear.
5. Update `docs/PROGRESS.md`; commit/push/deploy only when the user explicitly asks.

