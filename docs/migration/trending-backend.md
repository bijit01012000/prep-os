# Trending — Senior Backend question bank (authored, researched)

Files: `src/content/topics/trending/backend-<slug>.json` · revise inputs `docs/qa/out/trending-backend-<slug>.json`
Builder + dedupe: `docs/qa/out/trending-backend-dedupe.py <spec.py>` (token-set Jaccard >= 0.75 vs every non-trending question and own set → skip; prints NEAR >= 0.5 on content words for manual review).
Specs: `docs/qa/out/trending-backend-src/s01…s14_*.py`, revise data `revise_data.py` (+ `make_revise.py` applies via `tools/qa/apply_revise.py`).

- [x] research (web, generic queries: senior backend 2026, Java 21/virtual threads, Spring Boot senior, system design 2026, Kafka/KRaft, distributed systems, DB internals/MVCC, Redis, microservices resilience, prod debugging scenarios, OAuth/OIDC/JWT, API design, SRE/SLO, Indian product-company loops, staff behavioral)
- [x] backend-java-jvm (18 q)
- [x] backend-java-concurrency (17)
- [x] backend-spring-boot (18)
- [x] backend-api-design (16)
- [x] backend-microservices-resilience (15)
- [x] backend-distributed-systems (15)
- [x] backend-databases (16)
- [x] backend-caching-redis (15)
- [x] backend-kafka-events (15)
- [x] backend-cloud-k8s-reliability (16)
- [x] backend-security (16)
- [x] backend-production-scenarios (15)
- [x] backend-coding-patterns (16)
- [x] backend-staff-behavioral (15)
- [x] dedupe (0 auto-skips at J>=0.75; 6 manually replaced near-dupes, see `manual-skips.jsonl` + notes) · revise applied to all 14 · cue keywords verified · qa_content ALL CLEAN · astro build OK (1297 pages)

Totals: 223 questions, 70 P0 (5 per topic so each revise has 5 P0 topQuestions).
Manual replacements: rate limiting for public API, sync vs async, service discovery (existing in hld/interview-qa); HashMap internals, reference types (existing in interview-qa); a heap-leak scenario (duplicated own JVM question).
Not done (outside allowed write paths): status line in docs/PROGRESS.md.
