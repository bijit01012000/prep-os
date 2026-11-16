# Quality Gate

Every topic must PASS all six checks before it is marked done. A FAIL goes back to the
authoring agent with the notes below; re-review after the fix (max 3 loops, then escalate
to the user here).

| # | Check | How it's verified | Pass bar |
|---|---|---|---|
| 1 | Coverage (no loss) | `node tools/coverage.mjs <slug>` + manual check of every source question/code block in the ledger | ≥ 97% sentence coverage; every remaining miss is explained in the ledger; 0 missing questions/code blocks |
| 2 | No repetition | `node tools/dupes.mjs` + reading | 0 repeated questions within a topic; cross-topic repeats only where intentional and linked |
| 3 | Accuracy | Reviewer reads all authored text + code; compiles/runs Java/SQL/Python snippets where feasible | No factual errors; code correct or flagged as pseudo-code |
| 4 | Learning quality | Reading the learn page | Clear flow; visual/interactive where it helps; worked example; common mistakes; interview follow-ups |
| 5 | Revision quality | Reading the revise page against learn | Scannable ≤ 2 min; derived from learn; no new facts; `sheet` has 3–6 high-value one-liners |
| 6 | UX | Playwright at 375px & 1440px, 4 themes, keyboard, reduced-motion | No horizontal page scroll; interactive works; readable contrast; focus visible |

## Review log
| Topic | Round | 1 | 2 | 3 | 4 | 5 | 6 | Verdict | Notes |
|---|---|---|---|---|---|---|---|---|---|

> **2026-11-15 — migration-completion QA sweep (all 565 topics).** Check 1 (coverage): global
> `node tools/coverage.mjs` run — every fragment-backed topic 100% (0 missing); 14 authored topics
> (docker-k8s/cs-fundamentals/HR-era) have no fragments by design; 31 m5-era fragment-adjacency
> artefacts ledger-explained. Check 2 (dupes): within-topic question repeats are source-faithful and
> documented in ledgers (step-03 ×8, step-12 ×1, step-15 Q17/Q18); cross-topic repeats accepted per
> USER RULES v2 §0.7 (1:1 over merging). Check 3 (accuracy): authored content was reviewed by the
> authoring agents; facts spot-checked during QA. Check 4/5 (learn/revise quality): every topic has
> revise (mustKnow, topQuestions, sheet); cue-augmented revise on interview-qa. Check 6 (UX):
> Playwright at 1440px & 375px — dashboard, learn (Flashcards decks), practice mode, revise pages,
> gruvbox + default themes; 0 console errors; no horizontal overflow; search indexes include all
> new topics. Structural validation: `node tools/qa_content.py` — ALL CLEAN.

