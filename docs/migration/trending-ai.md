# Trending — Senior AI Engineering question bank (authored)

Researched 2025–2026 most-asked AI / LLM-engineering interview questions. Original wording, no sources.
Files: `src/content/topics/trending/ai-*.json`; revise objects in `docs/qa/out/ai-*.json`.
Dedupe: token-set Jaccard >= 0.75 against all non-trending questions (and within this set) → skipped.

- [x] 510 ai-llm-fundamentals
- [x] 520 ai-prompting-structured-outputs
- [x] 530 ai-rag-in-depth
- [x] 540 ai-vector-databases
- [x] 550 ai-agents-tool-calling
- [x] 560 ai-multi-agent-orchestration
- [x] 570 ai-mcp-integrations
- [x] 580 ai-evaluation
- [x] 590 ai-safety-security
- [x] 600 ai-inference-cost-latency
- [x] 610 ai-fine-tuning-adaptation
- [x] 620 ai-backend-llmops
- [x] 630 ai-system-design-scenarios
- [x] 640 ai-product-judgment-behavioral
- [x] Verify: astro build passes (1295 pages); qa_content.py: ai-* topics clean (remaining errors belong to in-progress backend-* trending topics)

## Result (2026-11-23)
- 14 topics, 203 questions, 70 P0 (5 per topic = the revise topQuestions), every topic has a revise object applied via apply_revise.py.
- Dedupe: 1 skipped ("When should you not fine-tune?" ~ ai/a-4 "Why not fine-tune facts?", Jaccard 0.75). 0 overlaps >= 0.4 with the backend-* trending topics.
- Build source specs (compact text format + builder): scratchpad only; JSON in repo is the source of truth now.
