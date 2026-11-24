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
