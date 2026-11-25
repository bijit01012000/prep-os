# Visualize — authoring recipes (read with docs/VISUALIZE.md v1.2)

**Approved by the user:** look of `/viz-demo/` and the v1.2 UX — the whole diagram is visible at once, with 4–6 point cards. Be concise: don't teach everything.
**Gold examples (copy their shape):**
- `src/content/visuals/hld/book-21-design-a-url-shortener-tinyurl-bit-ly.json` (flow: 3 scenes, 17 points, rejected options, annotations)
- `src/content/visuals/behavioral/q23-production-incident.json` (story: 6 panels, gists, distinct icons)

## Universal rules (validator-enforced: `node tools/qa/test_visuals.mjs <file>`)
- File `src/content/visuals/<subject>/<slug>.json`; `topicId` = `"<subject>/<slug>"`.
- `text` must be VERBATIM from that topic's `learn` content or its own Q&A answers (`questions[].a`, use the `questions` anchor). Authored text is limited to: titles ≤ 6 words, node/edge labels ≤ 4 words (≤ 18 chars),
  `keyIdea` ≤ 25 words (restates the source), annotations ≤ 5 words. Every number must exist in the lesson. `source` must be a real anchor.
- **flow:** 1–3 scenes (most topics 2), 4–6 points per scene. The first point's `show` lists every node. Every point lists its nodes in `focus`.
  Use `flow` packets (request / response / async / error), `annotations` [{node, text}] for numbers and facts pinned on the diagram,
  `metrics` only where the lesson has numbers. Include ≥ 1 `trap` or `tradeoff` point per scene where the lesson has one.
  Rejected alternatives are nodes with `"rejected": true` plus an error packet.
- **Layout:** grid x 0–6 × y 0–4, flows left→right, stores right/bottom, async below. Never put two nodes in adjacent cells when both
  labels are long (> 12 chars). No edge may pass through a node; avoid crossings. ≤ 10 nodes per scene.
- **Icons** (engine): user browser phone server lb gateway cache db queue worker cdn dns globe key counter clock chart lock file code
  cloud shield gear bolt fire pager calendar people handshake chat megaphone lightbulb wrench magnifier rocket trophy flag book target
  warning check money map puzzle heart star. **Shapes:** box cylinder hex actor stack note. **Tiers:** edge app data async ext.
- **mentalModel:** analogy = one memorable sentence (a memory cue); chunks = 3–6 items, each ≤ 8 words. `hook` = the topic's own framing line.
- Topic with no diagrammable content (pure list or index): write `{"topicId":…, "skip": "reason"}` and move on.

## Per subject
- **HLD questions and book designs:** like book-21. Scenes: *Big picture* (architecture + capacity metrics), then 1–2 scenes for the deep dives
  the lesson stresses most (write path / read path / the hard part). Show rejected options as traps. Failure handling goes in annotations.
- **Spring lectures:** what happens at runtime. Examples: request through DispatcherServlet → controller → service → repository;
  bean lifecycle; proxy around `@Transactional`; filter chain; auto-config conditions. 1–2 scenes. Annotations carry the annotation names.
  Traps are the lecture's own pitfalls (self-invocation, N+1, …).
- **AI guide and Q-bank:** pipelines and agent loops. Examples: RAG ingest → chunk → embed → index and query → retrieve → rerank → LLM;
  agent ↔ tools loop; eval harness; guardrails in front and behind; caching and cost. Use metrics for latency, cost and token numbers in the text.
- **Tixolve:** the product's end-to-end architecture and each section's mechanism. Personal material: keep it local.
- **Projects (AutoRCA etc.):** system architecture + the incident or alert flow. Personal material: keep it local. Use the 30–90 min baseline, not 90–120.
- **Behavioral (story):** like q23. 6 panels max, beats from the answer's own STAR split, distinct icons per panel, cue titles that don't
  give the answer away, stat badges for every number, keyIdea gists ≤ 15 words. Personal material: keep it local.
- **Salary (story or flow):** the negotiation sequence as panels or a decision flow. Personal material: keep it local.

## v1.3 kinds (schema: docs/VISUALIZE.md "v1.3 kinds"; gold: lld/behavioural-observer, dsa/binary-search, interview-qa/step-05-java-design-patterns)
- **LLD patterns (sequence, + flow if a class/object picture helps):** who calls whom, in order: client → context → strategy/observer/handler…;
  one scene = the pattern at runtime, optional 2nd scene = the interview problem it solves or the trap (misuse drawn as a red ✗ message).
  **Machine-coding problems (flow or sequence):** the core entities and the main use-case call sequence (e.g. park → allocate spot → ticket).
  **Concurrency for LLD (sequence):** threads as actors, locks and waits as frames, the race or deadlock as the ✗ trap.
- **DSA (cells):** one technique per topic. Scene 1 = the canonical example of the technique as 4–6 snapshots (pointers moving, window,
  table filling, tree or graph traversal), scene 2 (optional) = the classic trap or variant. Use the topic's own example values. Complexity chips come from the lesson.
- **Java lectures:** a runtime picture where one exists. Use flow (JVM memory: stack → heap; class loading; thread pool), cells (HashMap buckets,
  ArrayList growth, String pool, collections internals) or sequence (thread interactions, try/finally, constructor chaining).
  Pick the ONE mechanism the lecture is about. A pure syntax or listing lecture → `skip`.
- **Interview-Q&A PDFs, Most-Asked (trending) and index/overview pages (map):** 3–7 clusters (the ideas) with the topic's own question
  chips around them. Link chips to the lesson anchor or to `/visualize/<subject>/<slug>/` of a topic that draws it. 1–2 scenes.
- **CS fundamentals:** sequence (TCP handshake, process/thread states via messages) or flow; DBMS normalization/isolation → cells (tables) or flow.
