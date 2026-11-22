META = dict(slug='microservices-resilience', title='Microservices & Resilience Patterns', order=50, subgroup='Architecture',
  summary='Service boundaries, the outbox, retries with jitter, timeout budgets, circuit-breaker tuning, load shedding and migration strategies.',
  tags=['microservices', 'resilience', 'architecture'],
  intro='Senior interviewers no longer ask you to define a circuit breaker; they ask how you would configure one, why retries made an outage worse, and how a request deadline flows through six services. Expect questions about drawing service boundaries, avoiding a distributed monolith, publishing events reliably and degrading gracefully under overload.')
Q = [
dict(q='How do you decide service boundaries, and what are the signs you have built a distributed monolith?', p=0, d='intermediate', i='list',
 a='''Draw boundaries around **business capabilities and data ownership**, not technical layers: each service owns its data and the rules that change it (DDD bounded contexts), and maps to one team that can deploy it independently. Start with a modular monolith when the domain is still unclear; splitting later is cheaper than merging.

Signs of a **distributed monolith**:
- Services must be **deployed together** or in a specific order.
- Several services read and write the same database tables.
- One user request needs long synchronous call chains (A → B → C → D).
- A change to one business rule touches many repositories.
- Shared libraries containing domain models force lock-step upgrades.
- An outage of any single service takes the whole product down.

The fix is usually merging chatty services, moving data to its owner and replacing sync chains with events.''',
 f=['How small should a microservice be?', 'When is a modular monolith the better choice?'],
 k=['data ownership', 'distributed monolith', 'deployed together'], h='Own the data, deploy alone; lock-step deploys mean monolith'),
dict(q='Implement the transactional outbox. Polling publisher or change data capture, and how do consumers stay correct?', p=0, d='advanced', i='flow',
 a='''Problem: writing to the database and publishing to Kafka are two systems; a crash between them loses or invents events (the **dual write** problem).

Outbox: in the **same DB transaction** as the business change, insert a row into an `outbox` table (id, aggregate id, type, payload). A relay publishes rows to the broker afterwards.
- **Polling publisher**: a job selects unsent rows (`FOR UPDATE SKIP LOCKED`), publishes, marks them sent. Simple, adds DB load and some latency.
- **CDC** (Debezium reading the WAL/binlog): low latency, no polling, preserves commit order; more infrastructure.

Guarantee is **at-least-once**, so consumers must be idempotent (dedupe on event id or use versioned upserts). Use the aggregate id as the Kafka key to keep per-entity ordering, and delete or archive old outbox rows regularly.''',
 f=['Why not publish to Kafka inside the DB transaction?', 'How does the inbox pattern complement the outbox?'],
 k=['dual write', 'same DB transaction', 'at-least-once'], h='Write row with the data, relay later, consumers dedupe'),
dict(q='How do you design retries so they help instead of causing an outage?', p=0, d='intermediate', i='warn',
 a='''- Retry only **transient** failures (timeouts, 503, connection resets, `UNAVAILABLE`), never 4xx validation errors.
- Retry only **idempotent** operations, or make them idempotent with keys.
- Use **exponential back-off with jitter** (for example 100 ms, 200 ms, 400 ms ± random) so clients do not retry in lockstep.
- Cap attempts (2–3) and respect the caller's overall deadline.
- Retry at **one layer** only. Three layers retrying 3 times each turns one request into 27 calls on a struggling service.
- Use a **retry budget** (retries limited to roughly 10% of requests) and stop retrying when the circuit breaker is open.
- Honour `Retry-After` from servers.

The failure mode to describe: a slow dependency triggers timeouts, retries multiply load, and the dependency never recovers (a retry storm).''',
 f=['Why does jitter matter so much?', 'How would you detect a retry storm in metrics?'],
 k=['exponential back-off with jitter', 'one layer', 'retry budget'], h='Transient, idempotent, jittered, one layer, budgeted'),
dict(q='How do you choose timeouts for a call chain, and how do deadlines propagate across services?', p=0, d='intermediate', i='number',
 a='''Set timeouts from data: a downstream call's timeout should be a little above its **p99 latency** (for example p99 = 120 ms → 200–250 ms), not a round default like 30 s. Always set both connect and read timeouts, plus a pool-acquire timeout.

**Budget the chain**: if the edge SLO is 1 s, each hop gets a share and inner timeouts must be shorter than outer ones; otherwise the caller gives up while downstream keeps working.

**Deadline propagation**: pass the remaining time (gRPC deadlines do this automatically; for HTTP use a header such as `X-Request-Deadline`). Each service checks it before doing expensive work and passes a reduced deadline downstream, so abandoned requests stop consuming resources.

Measure timeout rates per dependency; a timeout with retries counts against the same overall budget.''',
 f=['What happens when an inner timeout is longer than the outer one?', 'How do you choose a timeout for a brand-new dependency with no data?'],
 k=['p99 latency', 'Budget the chain', 'Deadline propagation'], h='Timeout from p99; inner shorter than outer; pass the deadline'),
dict(q='How would you configure a Resilience4j circuit breaker for a payment-provider call?', p=0, d='advanced', i='number',
 a='''Key settings and reasoning:
- **Sliding window**: count-based (last 100 calls) for steady traffic, time-based (last 60 s) for bursty traffic.
- `minimumNumberOfCalls` (for example 20) so a few failures at low traffic do not trip it.
- `failureRateThreshold` (50%) and **`slowCallRateThreshold`** with `slowCallDurationThreshold` (for example 2 s): slow calls hurt as much as errors.
- `waitDurationInOpenState` (30 s), then half-open with `permittedNumberOfCallsInHalfOpenState` (5) trial calls.
- Count only relevant exceptions (timeouts, 5xx); ignore business errors like "card declined".

Order decorators: bulkhead → time limiter → circuit breaker → retry inside. Define the **fallback**: mark the payment pending and reconcile later, or route to a secondary provider. Expose breaker state as a metric and alert on transitions.''',
 f=['Why should card-declined not count as a failure?', 'One breaker per provider or per endpoint?'],
 k=['Sliding window', 'slowCallRateThreshold', 'fallback'], h='Window, minimum calls, error plus slow thresholds, half-open trials'),
dict(q='What is load shedding, and how do you protect a service from overload?', p=1, d='advanced', i='list',
 a='''When demand exceeds capacity, queues grow, latency rises and every request times out — useful work drops to zero. **Load shedding** rejects some work early and cheaply so the rest succeeds.

Techniques:
- **Bounded queues and concurrency limits** per endpoint; reject with 503/429 when full instead of queueing forever.
- **Adaptive concurrency limits** (based on observed latency, like TCP congestion control) instead of fixed numbers.
- **Prioritise**: shed background, batch and retry traffic before user checkouts; use request criticality headers.
- Drop requests whose deadline has already passed.
- Bulkheads: separate pools per dependency so one slow dependency cannot use every thread.
- Autoscaling helps but is slow; shedding covers the minutes before new capacity is ready.

Clients must handle rejection with back-off, otherwise shedding just triggers retry storms.''',
 f=['How does an adaptive concurrency limiter decide the limit?', 'Which traffic would you shed first at an e-commerce company during a sale?'],
 k=['Load shedding', 'Adaptive concurrency limits', 'Prioritise'], h='Reject early and cheap so the rest succeeds'),
dict(q='How would you migrate a monolith to microservices without a big-bang rewrite?', p=1, d='intermediate', i='flow',
 a='''Use the **strangler fig** pattern:
1. Put a routing layer (gateway or proxy) in front of the monolith.
2. Pick a seam with clear value and low coupling (notifications, search, pricing), not the core first.
3. Build the new service; route a slice of traffic to it, compare results (shadow traffic or dark reads), then shift fully.
4. Move the **data**: the new service gets its own store, synced from the monolith via CDC or events during transition; then reverse the flow and remove the old tables.
5. Inside the monolith, use **branch by abstraction** (introduce an interface, switch implementation behind a feature flag).
6. Repeat, measuring each step: deploy frequency, incidents, latency.

Stop when the remaining monolith is healthy; the goal is independent delivery, not a service count.''',
 f=['How do you handle foreign keys that cross the new boundary?', 'What would make you stop the migration?'],
 k=['strangler fig', 'data', 'branch by abstraction'], h='Route, carve a seam, move data, repeat'),
dict(q='A screen needs data owned by four services. API composition or a CQRS read model?', p=1, d='intermediate', i='compare',
 a='''**API composition**: a BFF or aggregator calls the four services in parallel and merges results.
- Simple, always fresh.
- Latency is the slowest call, availability is the product of all four, joins and filtering across services are done in memory, and pagination or sorting across sources is painful.

**CQRS read model**: services publish events; a dedicated view service maintains a denormalised table or search index built for this screen.
- Fast single-store queries, supports filtering, sorting and search, and survives a source service being down.
- **Eventually consistent**, more infrastructure, and you must handle replay, reordering and backfills.

Rule of thumb: compose for simple detail pages with few calls; build a read model for list or search screens, dashboards and cross-service filtering. Show users freshness when lag matters.''',
 f=['How do you rebuild a read model from scratch?', 'How do you deal with the read model lagging behind a write the user just made?'],
 k=['API composition', 'CQRS read model', 'Eventually consistent'], h='Compose for detail pages, read model for lists and search'),
dict(q='How do you design a multi-tenant SaaS backend, and how do you handle noisy neighbours?', p=1, d='intermediate', i='compare',
 a='''Isolation models:
- **Pool**: all tenants share tables with a `tenant_id` column. Cheapest and easiest to operate; isolation depends on every query filtering correctly (enforce with row-level security or a repository layer that always adds the filter).
- **Bridge**: shared database server, schema per tenant. Easier per-tenant backup and migration, more schemas to manage.
- **Silo**: dedicated database or whole stack per tenant. Strongest isolation and compliance story for enterprise customers, highest cost.

Many products mix them: pool for small tenants, silo for large or regulated ones.

**Noisy neighbours**: per-tenant rate limits and quotas, per-tenant concurrency limits on expensive jobs, separate queues or partitions for big tenants, query timeouts, and per-tenant metrics so you can see who consumes capacity. Put the tenant id in every log line, trace and cache key.''',
 f=['How does PostgreSQL row-level security enforce tenant isolation?', 'How would you move a large tenant from pool to silo?'],
 k=['Pool', 'Silo', 'Noisy neighbours'], h='Pool, bridge, silo; quotas per tenant'),
dict(q='How do you use feature flags safely in a microservices system?', p=1, d='intermediate', i='list',
 a='''Feature flags separate **deploy** from **release**: code ships dark and is enabled for a percentage of users, internal staff or one tenant first.

Practices:
- Types: release flags (short-lived), experiment flags, ops **kill switches** (long-lived, for shedding expensive features) and permission flags.
- Evaluate flags locally from a cached ruleset (SDK with streaming updates) so a flag service outage does not break requests; define a safe default.
- Keep flag checks at the edges of the code, not scattered through deep logic.
- When a feature spans services, use the same flag key and targeting so a user does not see half a feature.
- Log flag decisions in traces for debugging.
- **Remove** stale flags: give each an owner and expiry; old flags become untested branches and technical debt.''',
 f=['How do flags interact with database migrations?', 'What is the risk of a flag evaluated differently in two services?'],
 k=['deploy', 'kill switches', 'Remove'], h='Deploy dark, release gradually, delete when done'),
dict(q='Why is a shared database between services an anti-pattern, and what about shared libraries?', p=1, d='intermediate', i='warn',
 a='''**Shared database**: if two services read and write the same tables, the schema becomes a hidden API. Nobody can change a column without coordinating every team, one service's heavy query slows the others, and ownership of business rules is unclear. Each service should own its schema; others access the data through its API or events. A shared database **server** with separate schemas and credentials per service is acceptable.

**Shared libraries**: fine for infrastructure concerns (logging, tracing, auth clients, HTTP client defaults), ideally versioned and backward compatible. Harmful when they carry **domain models** or business logic, which forces lock-step upgrades and couples teams. Prefer a little duplication of DTOs over coupling, and share contracts through schemas (OpenAPI, Protobuf, Avro) instead of jars.''',
 f=['How do you migrate away from a shared database incrementally?', 'What belongs in a platform library?'],
 k=['hidden API', 'domain models', 'duplication'], h='Schema is a hidden API; share infra, not domain'),
dict(q='When is event sourcing worth it, and what are the hard parts?', p=2, d='advanced', i='compare',
 a='''Event sourcing stores the **sequence of domain events** (`OrderPlaced`, `ItemAdded`, `OrderShipped`) as the source of truth; current state is derived by replaying them.

Worth it when you need a complete audit trail (finance, ledgers), temporal queries ("what was the balance on 1 March?"), or several projections of the same history, and the domain is naturally event-shaped.

Hard parts:
- **Schema evolution**: old events live forever; you need upcasters or versioned event types.
- **Snapshots** to avoid replaying millions of events per aggregate.
- Read models are eventually consistent (it is usually paired with CQRS).
- Fixing bad data means compensating events, not updates.
- GDPR deletion requires crypto-shredding or separating personal data.
- Team learning curve.

For most CRUD services, a normal table plus an outbox and an audit log is enough.''',
 f=['How does crypto-shredding make deletion possible?', 'How often would you snapshot an aggregate?'],
 k=['sequence of domain events', 'Schema evolution', 'Snapshots'], h='Events are truth; evolution and snapshots are the cost'),
dict(q='What is cell-based architecture, and how does it limit blast radius?', p=2, d='advanced', i='flow',
 a='''A **cell** is a complete, independent copy of the service stack (app, database, cache, queues) serving a subset of customers. A thin **routing layer** maps each tenant or user to one cell, for example by tenant id.

Benefits:
- A bad deploy, poison message or overloaded database affects only one cell's customers — a small **blast radius**.
- Deploy cell by cell, like a canary at the infrastructure level.
- Scale by adding cells instead of making one system ever larger; every cell has a known, tested maximum size.

Costs: the router becomes critical (keep it simple and highly available), cross-cell features (global search, analytics) need separate pipelines, moving tenants between cells needs data migration tooling, and there is more infrastructure to run. It is used by large SaaS and cloud providers once a single shared deployment becomes too risky.''',
 f=['How do you handle a very large tenant that does not fit in one cell?', 'How is this different from sharding a database?'],
 k=['cell', 'routing layer', 'blast radius'], h='Many small complete copies; one failure hurts one cell'),
dict(q='What are hedged requests, and how do they reduce tail latency?', p=2, d='advanced', i='flow',
 a='''In a fan-out, the overall latency is set by the slowest backend, so rare slow responses become common at the request level (tail at scale).

A **hedged request** sends the request to one replica, and if no response arrives within roughly that replica's **p95 latency**, sends a second copy to another replica and uses whichever answers first, cancelling the other. Because only about 5% of requests are hedged, extra load is small while the p99 drops sharply.

Rules:
- Only for **idempotent reads**.
- Cap hedges (a budget) so a slow cluster does not double its own load.
- Cancel the losing request.
- Related ideas: tied requests (both replicas know about each other) and avoiding GC or compaction spikes on replicas that serve latency-sensitive traffic.''',
 f=['Why must hedging be budgeted?', 'Why does fan-out amplify tail latency?'],
 k=['hedged request', 'p95 latency', 'idempotent reads'], h='Second copy after p95; first answer wins'),
dict(q='What makes a good fallback when a dependency fails, and when is a fallback dangerous?', p=1, d='intermediate', i='warn',
 a='''Good fallbacks degrade the feature instead of failing the request:
- Serve **cached or stale data** with a freshness indicator (product details, recommendations).
- Return a sensible default (popular items instead of personalised ones).
- Hide a non-critical widget.
- Accept the request and process later (queue an order confirmation email).

Dangerous fallbacks:
- Defaults that look like truth: showing a stock of 0 or a balance of 0, approving a payment because the fraud service is down, or skipping authorisation.
- Fallbacks that call another fragile dependency or a code path never exercised, which fails under load.
- Silently degraded behaviour that nobody notices for days.

Decide fallbacks per feature with the product owner, test them with fault injection, and emit a metric whenever one is used.''',
 f=['Should a fraud check fail open or fail closed?', 'How do you test fallbacks regularly?'],
 k=['cached or stale data', 'Dangerous fallbacks', 'fault injection'], h='Degrade honestly; never fake the truth'),
]
