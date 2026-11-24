# Visualize — full roll-out plan (this session)

Goal: every topic (615) gets a concise, one-glance Visualize page in the approved demo style
(`/viz-demo/`: overview-first diagram + 4–6 point cards; behavioral = 6-panel comic + Recall mode).

## Step 1 — Finish the engine (in progress, 1 agent)
Real `Visualize` tab on every topic (Learn · Revise · Visualize), built from the approved demo look + UX.
Add the 3 extra diagram kinds the other subjects need (same visual language, same point cards):
| kind | used for |
|---|---|
| `flow` ✅ | HLD, Spring, AI, Docker/K8s, Tixolve, Projects, parts of Java/CS |
| `story` ✅ | Behavioral (57), Salary |
| `sequence` | LLD patterns (who calls whom), CS (TCP handshake…), Spring internals |
| `cells` | DSA techniques (array / pointers / window / tree / graph / DP grid snapshots), Java collections internals |
| `map` | Interview-Q&A PDFs, Most-Asked, index/overview pages → concept map: questions clustered around the ideas, each linked to the topic that visualizes it |
Validator + QA gate cover all kinds. Gate: reviewer agent passes engine before any content wave ships.

## Step 2 — Authoring kit (me, ~30 min)
One recipe per subject (`docs/viz-recipes/<subject>.md`): which kind, typical scenes, node/icon vocabulary,
what to leave out, 1 gold example per subject (written + reviewed first). Batch script that lists topics,
tracks status (`content/_audit/viz-status.json`: todo / done / qa-pass / skip) so agents resume after rate limits.

## Step 3 — Content waves (6–8 parallel content agents, ~10–15 topics per agent run)
| wave | subjects | topics |
|---|---|---|
| 1 | HLD P0 questions + HLD book designs, Spring, AI, Tixolve, Projects | ~150 |
| 2 | Rest of HLD (fundamentals + patterns) , Docker/K8s, CS fundamentals | ~200 |
| 3 | Behavioral stories (57) + Salary | ~58 |
| 4 | Java, LLD (sequence/cells) | ~122 |
| 5 | DSA (18, cells), Interview-Q&A (25) + Most-Asked (28) concept maps | ~71 |
Meta/index pages (how-to-use, course index, book index…) get a small `map` or are marked skip.

## Step 4 — QA per wave (1–2 reviewer agents)
Validator on 100 % of files (verbatim text, numbers, anchors, overlap/crossing check, point/scene limits);
expert review on a sample (≥ 20 % per subject + every P0 topic): technical correctness, traps present, concise.
Failures go back to the content agent; reviewer fixes clear-cut defects itself.

## Step 5 — Ship each wave
Build + deploy from a clean git worktree (never the shared tree), Playwright smoke at 412 px and 1440 px on
3 topics per subject, commit + push. User reviews after wave 1 and can redirect style before the rest.

## Risks
- **Usage limits:** ~600 topics ≈ 8–12 hours of agent work; 5-hour/weekly limits will pause agents — all work is
  resumable from `viz-status.json`.
- **Fidelity:** every text stays verbatim; authored = short titles/labels/gists only (validator-enforced).
- **Hard subjects** (Q&A banks, Most-Asked) get concept maps, not system diagrams — lower value, done last.
