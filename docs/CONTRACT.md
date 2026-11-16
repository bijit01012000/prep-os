# Prep OS — Shared Contract (ALL agents must follow)

Project root: `/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os`
Sources: PDFs in `/Users/bijitsahu/Desktop/AAA_Final_preparation_site/AAA_Final_materila/`,
salary PDF at `/Users/bijitsahu/Desktop/AAA_Final_preparation_site/Salary_Negotiation_Guide_Concise.pdf`,
existing site `https://bijit01012000.github.io/java-full-course-notes/` (fetch with `curl -sL`).
Plan: `/Users/bijitsahu/.claude/plans/users-bijitsahu-desktop-aaa-final-prepa-tingly-dahl.md`.
Stack: Astro 5 + Preact islands (`@astrojs/preact`), `marked` for markdown, Astro `<Code>` (Shiki) for code. No other deps without need.

## 0. USER RULES v2 (2026-11-15) — OVERRIDE everything below where they conflict
Goal: help the user **learn by heart** their own material for interviews.
1. **Original material 1:1, everywhere.** Each source is shown under its OWN topic, in its own structure and wording. No merging of different sources into one topic, no rewriting, no restructuring, no authored callouts / "common mistakes" / extra questions inside source topics. Only fix extraction artefacts (wraps, hyphens, footers, code indentation).
2. **Topic = the source's own unit.** Site: one topic per site page (lecture/page), its headings kept. PDFs: one topic per PDF chapter/part (books) or per PDF (Q&A PDFs).
3. **Allowed additions only:** (a) `interactive` blocks where they genuinely help — if nothing fits, add nothing; (b) small **memory cues** on questions (see `cue` below), marked authored. Never alter the source text to make room.
4. **Interview Q&A section** (subject `interview-qa`): every Step-1…Step-23 PDF and the 3 Common coding PDFs, one topic per PDF, every question with its answer **1:1 verbatim**, in PDF order. These questions are NOT copied into Java/Spring topics.
5. **No extra subjects** for SQL, Microservices, Build/Testing, HR. Allowed authored subjects: `cs-fundamentals`, `docker-k8s` only (pure authored; link to sources, don't copy them).
6. **Revise mode:** bullet points to remember, derived from the topic (for DSA: only bullets). Keep it short.
7. Duplication across different sources is accepted (user chose 1:1 over merging). Within one source, keep the source as-is.

Question memory cue (optional, authored):
```jsonc
"cue": { "keywords": ["platform independent", "bytecode", "JVM"],   // words/phrases that appear in the answer → highlighted when rendered
         "hook": "Write once → bytecode → any JVM",                  // ≤ 12 words mnemonic / mini-flow
         "icon": "flow" }                                            // optional: flow | compare | list | warn | number
```

## 0b. FULL MIGRATION v3 (approved by user 2026-11-15) — topic units & extra rules
Format = demo v2 (see the existing topic files as reference; they are correct). All §0 rules apply.
- New optional topic fields: `group` (string, sub-section inside a subject, e.g. "HLD Interview Book") and `order` (number, source order). Always set both.
- **Units** (one topic JSON per unit, `src/content/topics/<subject>/<slug>.json`):
  | subject | group | unit | source |
  |---|---|---|---|
  | java | "Java Full Course" | each site `lecture-NN.html` (57) | site |
  | spring | "Spring Boot Full Course" | each `spring-NN.html` (42) | site |
  | dsa | "A2Z DSA Sheet" | each `dsa-NN.html` (18) | site |
  | hld | "HLD Basics" / "HLD Fundamentals" / "HLD Interview Course" / "HLD Questions" | each site hld page (see site.json inventory) | site |
  | hld | "HLD Interview Book" | each level-1 outline chapter of HLD-Interview-Book.pdf | pdf |
  | lld | "LLD Interview Book" | each level-1 outline chapter of LLD-Interview-Book-Complete.pdf | pdf |
  | ai | "Applied AI Guide" | Read-me-first, Modules 1–30, A1–A8 | pdf |
  | ai | "AI in Production Q-Bank" | each of its 6 sections (Q&A in `questions[]`) | pdf |
  | interview-qa | "Java" / "Spring Boot" / "Data & Messaging" / "Microservices" / "Build, Git & Testing" / "Coding" | each Step-N PDF and each Common PDF (Q&A in `questions[]` with cues) | pdf |
  | behavioral | "Part I — Motivation and Fit" … "Part VIII — Reference" | each question Q1–Q55 (+ the doc's how-to/reference parts as their own topics) | pdf |
  | projects | "Project Deep Dive" / "Resume" | Deep Dive Parts 1–5; Resume | pdf |
  | tixolve | "Tixolve Interview Prep" | each of the 21 sections (Q&A in `questions[]`) | pdf |
  | salary | "Salary Negotiation" | the whole guide as one topic (sections as headings) | pdf |
  | docker-k8s, cs-fundamentals | authored | a few focused authored topics | authored |
- **Behavioral:** the answer's "Remember" / "In one line" points go FIRST (top of learn), then the answer (StarToggle where the answer splits cleanly), then the rest.
- **Interactives:** reuse existing islands only where they genuinely fit the content (e.g. DeadlockSim in Java concurrency lectures, MockSpyToggle in spring-40, KafkaConsumerGroups in HLD Kafka chapters, IndexScanVisual in HLD indexing pages, OutboxAnimation in HLD/Tixolve outbox pages, RagPipeline in AI RAG modules). Never force one. No new islands in this phase.
- **Revise** for every topic: short bullets to remember derived only from that topic (mustKnow 5–12; for long pages one bullet group per section/problem is OK), traps/compare only if the source has them, memoryCue, sheet 3–6. DSA: bullets only.
- Q&A topics: every question gets a `cue` where it genuinely helps (keywords must be exact substrings of the answer).
- Every topic: ledger + fragments (exact source text used) so `node tools/coverage.mjs <slug>` can verify ≥ 97% (target 100%).
- **Never overwrite another agent's subject folder.** Existing demo files: java/hashmap-internals (= lecture-33), spring/bean-lifecycle (= spring-07), hld/handling-hot-keys (site page) are final — skip those units (just set `group`/`order` on them). dsa/binary-search is a demo slice — the DSA agent rebuilds it as the WHOLE dsa-03 page. Other demo topics are rebuilt by their subject's agent to full scope.
- Save each topic as soon as it's done (rate limits can cut agents off). Keep a resumable checklist in `docs/migration/<agent>.md`.

## 1. Content rules (v1 — superseded by §0 where they conflict)
- **Learn mode preserves source text.** Copy original explanations, Q&As, code and examples verbatim (fix only PDF extraction artefacts: broken line wraps, page headers/footers like "GenZ Career on YouTube", hyphenation). Never summarize or shorten in `learn` / `questions`.
- **No repetition.** One canonical topic per concept. If two sources say the same thing (near-identical sentence/question), keep ONE copy and list both source ids on it (`sources: [..]`). Distinct points from each source are all kept. Record every collapse in the topic's ledger file.
- Added material (diagrams, analogies, common mistakes, follow-ups, interview insights) is allowed and marked `"origin": "authored"` on the block.
- **Revise mode** is the only condensed place: derived from the full learn content, no new facts, readable in ≤ 2 minutes.
- Traceability: every block / question has `sources` (array of source ids) or `origin: "authored"`.

Source id format: `site:<page-path>` (e.g. `site:lecture-33.html`, `site:hld/interview-course/patterns/handling-hot-keys.html`), `pdf:<short-name>#<locator>` (e.g. `pdf:Step-3-Core-Java-L3#Q12`, `pdf:HLD-Book#p57`, `pdf:Salary-Guide#s5`).

## 2. Topic file — `src/content/topics/<subject>/<slug>.json`
```jsonc
{
  "id": "java.collections.hashmap",          // <subject>.<area>.<slug>
  "subject": "java",                          // one of the subject ids in §4
  "slug": "hashmap-internals",
  "title": "HashMap, HashSet & TreeMap Internals",
  "summary": "One-sentence what-you'll-learn.",
  "difficulty": "core",                       // core | intermediate | advanced
  "estMinutes": { "learn": 45, "revise": 2 },
  "origin": "source",                         // source | authored | mixed
  "tags": ["collections", "hashing"],
  "sources": [ { "id": "site:lecture-33.html", "title": "Lecture 33 …", "url": "https://…" },
               { "id": "pdf:Step-3-Core-Java-L3#Q40-Q47", "title": "Step-3 Core Java L3, Q40–47" } ],
  "related": ["java.collections.treemap"],    // other topic ids (may not exist yet)
  "learn": [ Block, ... ],
  "questions": [ Question, ... ],
  "revise": Revise
}
```

### Block types (`learn` array; every block may carry `sources: [...]` and/or `origin`)
| type | fields |
|---|---|
| `heading` | `level` (2 or 3), `text`, `id` (anchor slug) |
| `markdown` | `md` (GitHub markdown; inline code, lists, bold, tables OK) |
| `code` | `lang` (java, sql, yaml, bash, python, json, text…), `code`, `caption?` |
| `callout` | `variant`: `tip` \| `warn` \| `mistake` \| `interview` \| `realworld` \| `note`, `title?`, `md` |
| `table` | `headers: string[]`, `rows: string[][]` (cells may contain inline markdown) |
| `compare` | `title?`, `items: [{ "label": "...", "md": "..." }]` (2–4 side-by-side cards) |
| `steps` | `title?`, `items: [{ "title": "...", "md": "..." }]` (numbered flow) |
| `expandable` | `title`, `blocks: Block[]` (collapsed deep-dive) |
| `interactive` | `component` (exact island name, §5), `props` ({} unless §5 says otherwise), `caption?` |

### Question
```jsonc
{ "id": "q-hashmap-collision", "q": "How does HashMap handle collisions?",
  "a": "markdown answer (verbatim source answer; union of distinct points if merged)",
  "code": [ { "lang": "java", "code": "..." } ],   // optional
  "followUps": ["What happens when a bucket exceeds 8 nodes?"],
  "followUpsOrigin": "authored",                // optional: origin of followUps when it differs from the answer
  "difficulty": "core", "sources": ["pdf:...#Q12", "site:..."], "origin": "source" }
```

### Revise
```jsonc
{
  "mustKnow": ["bullet", ...],            // 6–12 crisp bullets
  "traps": ["tricky edge case", ...],
  "compare": [ { "title": "HashMap vs Hashtable", "headers": ["", "HashMap", "Hashtable"], "rows": [["Sync", "No", "Yes"]] } ],
  "complexity": [ { "op": "get (avg)", "value": "O(1)", "note": "O(log n) treeified bucket" } ],  // [] if N/A
  "codePatterns": [ { "lang": "java", "code": "...", "caption": "..." } ],
  "topQuestions": [ { "q": "...", "a": "1–2 line answer", "followUps": ["..."] } ],
  "memoryCue": "short mnemonic / picture",
  "sheet": ["3–6 highest-value one-liners for the Night-Before Revision Sheet"]
}
```

## 3. Ledger — `content/_audit/ledger/<slug>.json`
```jsonc
{ "topic": "java.collections.hashmap",
  "sourcesRead": [ { "id": "site:lecture-33.html", "fragments": 84, "words": 4798 } ],
  "decisions": [ { "action": "merged", "kept": "site:lecture-33.html#hashing", "dropped": "pdf:Step-3#Q41", "reason": "same definition, near-identical" },
                 { "action": "kept-both", "items": ["..."], "reason": "different points" },
                 { "action": "linked", "to": "java.collections.treemap", "reason": "belongs to canonical topic X" } ],
  "verbatimCheck": "how you verified nothing was dropped (e.g. word counts in vs out)" }
```
Also save raw extracted source text to `content/_audit/fragments/<slug>/<source-file>.txt` for QA diffing.

## 4. Subjects (ids) & categories
| category | subject id | label |
|---|---|---|
| programming | `java` | Java |
| programming | `spring` | Spring & Spring Boot |
| programming | `dsa` | DSA |
| programming | `sql` | SQL |
| programming | `build-testing` | Build & Testing |
| system-design | `hld` | High-Level Design |
| system-design | `lld` | Low-Level Design |
| system-design | `microservices` | Microservices & Messaging |
| system-design | `docker-k8s` | Docker & Kubernetes |
| system-design | `cs-fundamentals` | CS Fundamentals |
| ai | `ai` | AI Engineering |
| professional | `projects` | Work Projects |
| professional | `tixolve` | Tixolve |
| interview | `behavioral` | Behavioral |
| interview | `hr` | HR Round |
| interview | `salary` | Salary Negotiation |
Subject metadata lives in `src/content/subjects.json` (owned by Frontend agent).

## 5. Interactive islands — `src/components/islands/<Name>.tsx` (Preact, default export)
Fixed names (frontend registry imports exactly these):
`HashMapVisualizer`, `BeanLifecycleFlow`, `BinarySearchVisualizer`, `HotKeySimulator`,
`ParkingLotClassDiagram`, `RagPipeline`, `StarToggle`, `OfferCalculator`, `AutoRcaWalkthrough`,
`OutboxAnimation`, `IndexScanVisual`, `KafkaConsumerGroups`, `MockSpyToggle`, `K8sLayers`,
`DeadlockSim`, `Flashcards`, `TixolveFlow` (added for the Tixolve start-here topic: scenario picker + SVG walkthrough of ingest / ask / escalate / notify; props `{}`).
- Self-contained with built-in default data; `props` from content are optional overrides.
  Data-driven exceptions: `StarToggle` props `{ "situation","task","action","result","oneLiner"? }` (markdown strings);
  `Flashcards` props `{ "cards": [ { "front": "...", "back": "..." } ] }`.
- Styling: plain CSS in a sibling `<Name>.css` imported by the component, using ONLY theme tokens (§6). Class prefix = component name in kebab-case.
- Must: work from 320px width (no horizontal page scroll; inner scroll allowed), touch + keyboard operable, visible focus, `aria-live` for step narration, honour `prefers-reduced-motion` (no animation, instant steps), play/pause/step/reset controls for animations. No external libs, no network.

## 6. Design tokens (CSS custom properties, defined in `src/styles/themes.css`)
`--bg --surface --surface-2 --border --text --text-muted --accent --accent-contrast --accent-2 --success --warning --danger --info --code-bg --code-text --shadow --radius (12px) --radius-sm (8px) --font-sans --font-mono --space-1..6`
Themes via `<html data-theme="dark|light|midnight|paper">`. Islands must look right in all four.

## 7. Routes (Frontend agent)
`/` dashboard · `/subjects/<subject>/` · `/learn/<subject>/<slug>/` · `/revise/<subject>/<slug>/` · `/revision-sheet/` · `/search/` (optional).
Progress in localStorage key `prepos:v1` (see `src/lib/progress.ts`).

## 8. Working rules for agents
- Only write inside your assigned paths. Do not edit another agent's files; if you need a contract change, note it in `docs/PROGRESS.md` under "Contract requests".
- Validate your JSON (`node -e "JSON.parse(require('fs').readFileSync(f))"`).
- Append a short status line to `docs/PROGRESS.md` when done (what, files, any gaps).
- Don't send any personal data to external services. No git commits, no deploys.
