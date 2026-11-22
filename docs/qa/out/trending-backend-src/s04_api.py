META = dict(slug='api-design', title='API Design: REST, gRPC, GraphQL', order=40, subgroup='APIs',
  summary='Idempotent writes, pagination, versioning, status codes, long-running operations, webhooks, rate limits and choosing REST vs gRPC vs GraphQL.',
  tags=['api', 'rest', 'grpc', 'graphql'],
  intro='API design shows up both as its own round and inside every system design interview. Interviewers look for safe retries (idempotency), evolvable contracts (versioning, additive change), scalable reads (cursor pagination, caching with ETags) and clear failure semantics (status codes, rate-limit headers). Senior candidates are expected to justify REST vs gRPC vs GraphQL for a specific client, not recite definitions.')
Q = [
dict(q='Design idempotency for a create-payment endpoint end to end. What exactly do you store, and how do you handle two concurrent retries?', p=0, d='advanced', i='flow',
 a='''1. The client generates an **`Idempotency-Key`** (UUID) per logical operation and resends it on every retry.
2. The server stores a record keyed by (client id, key): a **hash of the request body**, status (`IN_PROGRESS`/`DONE`), the final response and an expiry (for example 24 h).
3. Insert the record with a **unique constraint** before doing work. If the insert fails because the key exists:
   - same body hash and `DONE` → replay the stored response;
   - `IN_PROGRESS` → return 409 or 425 and let the client retry later;
   - different body → 422, the key was reused for a different request.
4. Do the business write and mark the key `DONE` in the same DB transaction when possible, so a crash cannot leave a charge without a record.
5. Downstream calls (payment gateway) also get an idempotency key derived from ours.''',
 f=['Why must the record be written before calling the payment gateway?', 'Where would you store keys at very high volume: DB or Redis?'],
 k=['Idempotency-Key', 'hash of the request body', 'unique constraint'], h='Key, body hash, unique insert first, replay response'),
dict(q='How do you implement keyset (cursor) pagination when the sort column is not unique, and what goes inside the cursor?', p=0, d='intermediate', i='flow',
 a='''Sort by the column plus a unique tiebreaker, and continue strictly after the last row seen:
```sql
SELECT * FROM orders
WHERE (created_at, id) < (:lastCreatedAt, :lastId)
ORDER BY created_at DESC, id DESC
LIMIT 50;
```
Back it with a composite index on `(created_at, id)`, so each page is an index range scan regardless of depth, unlike `OFFSET 100000`, which reads and throws away 100k rows.

The **cursor** is an opaque, base64-encoded token containing the last row's sort values (and filters or sort direction), optionally signed so clients cannot tamper with it. Return it as `next_cursor`; a missing cursor means the last page.

Trade-offs: no "jump to page 37" and total counts are expensive, but results stay stable when rows are inserted while paging.''',
 f=['How do you support both forward and backward paging?', 'Why does OFFSET pagination show duplicates when new rows arrive?'],
 k=['unique tiebreaker', 'composite index', 'opaque'], h='Sort plus id, seek after last, opaque cursor'),
dict(q='How do you version an API and evolve it without breaking existing clients?', p=0, d='intermediate', i='list',
 a='''Prefer **evolution over versions**: most changes should be additive and backward compatible.
- Safe: adding optional fields, new endpoints, new enum values (if clients were told to tolerate unknown ones).
- Breaking: removing or renaming fields, changing types or meaning, making optional fields required, changing status codes or error formats.

Rules: clients are **tolerant readers** (ignore unknown fields); servers accept old request shapes.

When a breaking change is unavoidable, add a major version:
- URI path (`/v2/orders`): explicit and cache friendly; most common for public APIs.
- Header or media type (`Accept: application/vnd.acme.v2+json`): cleaner URLs, harder to test and route.

Run old and new versions side by side, announce deprecation with the `Deprecation` and `Sunset` headers, track usage per client and remove only when traffic is gone. Detect breaking changes automatically by diffing OpenAPI specs in CI.''',
 f=['Is adding an enum value a breaking change?', 'How does Spring Framework 7 support API versioning?'],
 k=['tolerant readers', 'Sunset', 'OpenAPI'], h='Additive first; v2 only for breaking; sunset with data'),
dict(q='REST, gRPC or GraphQL: which would you choose for a public API, internal service calls and a mobile app backend?', p=0, d='intermediate', i='compare',
 a='''- **Public/partner API → REST + JSON (OpenAPI)**: universally understood, works with any language, HTTP caching, easy to debug with curl.
- **Internal service-to-service → gRPC**: Protobuf contracts with code generation, compact binary payloads, HTTP/2 multiplexing, deadlines and streaming built in. Downsides: not browser-native, needs L7 load balancing and tooling to inspect.
- **Mobile or web frontend aggregating many entities → GraphQL** (or a REST BFF): the client asks for exactly the fields it needs in one round trip, which suits varied screens and slow networks. Downsides: caching is harder, query cost must be limited, and N+1 resolvers need batching.

Many companies mix them: gRPC inside, REST at the edge, GraphQL or a BFF for the app. The deciding factors are the client, the team's tooling and how much the contract changes.''',
 f=['Why does gRPC need special load-balancing configuration?', 'When would you choose a BFF instead of GraphQL?'],
 k=['OpenAPI', 'gRPC', 'GraphQL'], h='REST outside, gRPC inside, GraphQL for many-screen clients'),
dict(q='Which HTTP status codes do people commonly get wrong, and how do you choose between them?', p=0, d='core', i='list',
 a='''- **201 Created** with a `Location` header for creates; **202 Accepted** when work is queued; **204 No Content** for successful deletes or updates with no body.
- **400** malformed request; **422** well-formed but fails validation or business rules (many teams use 400 for both; be consistent).
- **401** not authenticated (missing or invalid token) vs **403** authenticated but not allowed. Return 404 instead of 403 when even revealing existence is a leak.
- **409 Conflict** for state conflicts (duplicate, version mismatch); **412 Precondition Failed** when `If-Match` fails.
- **429 Too Many Requests** with `Retry-After`.
- **502** bad upstream response, **503** temporarily unavailable (also with `Retry-After`), **504** upstream timeout.

Never return 200 with an error in the body; retries, caches and monitoring rely on correct codes.''',
 f=['Should a search with no results return 404?', 'Which status codes are safe for a client to retry automatically?'],
 k=['202 Accepted', '422', '429 Too Many Requests'], h='201/202/204, 401 vs 403, 409/412, 429, 502/503/504'),
dict(q='PUT vs PATCH vs POST: what are their idempotency semantics, and how do you implement partial updates?', p=1, d='core', i='compare',
 a='''- **PUT** replaces the whole resource at a known URI; idempotent, because repeating it gives the same state. Missing fields mean "clear them", which surprises clients.
- **PATCH** applies a partial change; not guaranteed idempotent (for example "increment by 1").
- **POST** creates a subordinate resource or triggers an action; not idempotent unless you add an idempotency key.

Partial update formats:
- **JSON Merge Patch** (`application/merge-patch+json`): send only changed fields, `null` means remove. Simple, but cannot express "set to null" separately from "remove" or update array elements.
- **JSON Patch** (`application/json-patch+json`): a list of operations (`add`, `replace`, `remove`, `test`). Precise, more verbose.

Combine PATCH with `If-Match` and an ETag to avoid lost updates from concurrent editors.''',
 f=['Why is DELETE idempotent even though the second call returns 404?', 'How do you distinguish "absent" from "null" in a Java DTO?'],
 k=['PUT', 'JSON Merge Patch', 'If-Match'], h='PUT replaces, PATCH changes, POST creates; guard with If-Match'),
dict(q='How do you design an API for a long-running operation such as a report export or video transcoding?', p=1, d='intermediate', i='flow',
 a='''Do not hold the HTTP request open for minutes.
1. `POST /exports` validates the input, enqueues a job and returns **202 Accepted** with `Location: /operations/{id}` (accept an idempotency key so retries do not create duplicates).
2. `GET /operations/{id}` returns status (`PENDING`, `RUNNING`, `SUCCEEDED`, `FAILED`), progress, and on success a link to the result (often a **pre-signed URL** to object storage).
3. Clients poll with back-off (send `Retry-After`), or register a **webhook** to be notified, or subscribe through SSE/WebSocket for live progress.
4. Support cancellation (`POST /operations/{id}:cancel` or `DELETE`) and define how long results are kept.

Workers pull from a durable queue, update status in a database, and are idempotent so a crashed job can safely re-run.''',
 f=['Polling vs webhooks vs SSE: trade-offs?', 'How do you keep the operation status consistent if a worker crashes?'],
 k=['202 Accepted', 'pre-signed URL', 'webhook'], h='202 plus operation resource, poll or webhook, idempotent workers'),
dict(q='How do you design reliable webhooks for your customers?', p=1, d='intermediate', i='list',
 a='''- **Sign** every payload with HMAC-SHA256 using a per-customer secret, include a timestamp in the signed content and reject old timestamps to block replays; support secret rotation with two active secrets.
- Deliver **at least once** from a durable queue (outbox), with exponential back-off and jitter for hours or days, then a dead-letter state the customer can see and replay.
- Include a unique **event id** so receivers can de-duplicate; tell them to respond 2xx quickly and process asynchronously.
- Do not promise ordering; include a sequence number or `updated_at` so receivers can discard stale events, or send thin events and let them fetch the latest state.
- Keep payloads versioned, time out slow endpoints (5–10 s), and isolate each customer so one slow endpoint cannot block deliveries to others.''',
 f=['Thin vs fat webhook payloads: which do you prefer?', 'How do you stop a broken customer endpoint from filling your retry queue?'],
 k=['HMAC-SHA256', 'at least once', 'event id'], h='Sign, retry with back-off, event id, no ordering promise'),
dict(q='How do you represent money, time and identifiers in an API so they do not cause bugs later?', p=1, d='core', i='list',
 a='''- **Money**: never use floating point. Send an amount in **minor units** as an integer (`"amount": 49900` paise for Rs 499.00) or a decimal string, always with an ISO 4217 `currency` code. Define rounding rules (for example for GST splits) on the server.
- **Time**: use **ISO 8601** timestamps in UTC with an offset (`2026-03-01T10:15:30Z`); store instants, convert to IST or the user's zone only for display. For dates without time (birthdays, billing dates) use plain `YYYY-MM-DD`.
- **Identifiers**: expose opaque string ids, not auto-increment integers that leak volume and invite enumeration; UUIDv7 or prefixed ids (`ord_...`) sort well and are easy to debug.
- **Enums**: strings, not numbers, and document that new values can appear.
- 64-bit integers as strings for JavaScript clients, which lose precision above 2^53.''',
 f=['Why is a double unsafe for money even for display?', 'Why are sequential ids a security risk?'],
 k=['minor units', 'ISO 8601', 'opaque string ids'], h='Integer minor units, UTC ISO times, opaque ids'),
dict(q='How do ETags and conditional requests help with both caching and concurrency control?', p=1, d='intermediate', i='compare',
 a='''An **ETag** is a version identifier for a representation (a hash, or the entity's version column).

Caching (reads):
- Client sends `If-None-Match: "v42"`. If unchanged, the server answers **304 Not Modified** with no body, saving bandwidth and serialisation. Combine with `Cache-Control` so CDNs and browsers reuse responses.

Concurrency (writes):
- Client sends `PUT` or `PATCH` with `If-Match: "v42"`. If someone else updated it (now `v43`), the server returns **412 Precondition Failed** instead of silently overwriting — optimistic locking over HTTP, preventing lost updates.
- Servers can require `If-Match` on updates (428 Precondition Required if missing).

Use strong ETags for byte-identical content and weak (`W/"..."`) when semantically equivalent is enough.''',
 f=['How do you generate ETags cheaply for large resources?', 'How do ETags interact with JPA @Version?'],
 k=['If-None-Match', '304 Not Modified', '412 Precondition Failed'], h='If-None-Match for reads, If-Match for writes'),
dict(q='How do you avoid chatty APIs, and when do you offer batch or bulk endpoints?', p=2, d='intermediate', i='list',
 a='''Chatty APIs force clients into many round trips (fetch order, then each item, then each product), which hurts mobile clients and multiplies load.

Techniques:
- Design resources around **use cases**, not tables; allow embedding related data (`?include=items`) or sparse fieldsets (`?fields=id,total`).
- Use a **BFF** or GraphQL layer that aggregates for a particular client.
- Offer **batch endpoints** for repeated operations: `POST /orders:batchGet` with ids, or bulk create with up to N items.

Batch design details: cap the batch size, decide between all-or-nothing and **partial success** (return per-item results with status, for example HTTP 207 or 200 with an array of item results), make each item idempotent, and process large batches asynchronously.''',
 f=['All-or-nothing vs partial success for bulk create?', 'Why must batch size be capped?'],
 k=['use cases', 'batch endpoints', 'partial success'], h='Shape around use cases; batch with caps and per-item results'),
dict(q='What do you need to know about gRPC in production: schema evolution, deadlines, streaming and load balancing?', p=2, d='advanced', i='list',
 a='''- **Schema evolution**: Protobuf fields are identified by number. Add new fields with new numbers; never change or reuse a number or type; mark removed fields `reserved`. Old and new clients then interoperate.
- **Deadlines**: every call should carry a deadline; it propagates to downstream calls so work is cancelled once the original caller has given up.
- **Streaming**: unary, server streaming, client streaming and bidirectional streaming, useful for feeds and large transfers.
- **Load balancing**: gRPC multiplexes many calls over one long-lived HTTP/2 connection, so an L4 load balancer pins a client to one backend. Use L7 balancing (Envoy, service mesh) or client-side balancing with periodic reconnects.
- Use rich status codes (`UNAVAILABLE` is retryable, `INVALID_ARGUMENT` is not) and health checking via the standard health service.''',
 f=['Why can gRPC traffic stay unbalanced after scaling up pods?', 'How do you expose a gRPC service to browsers?'],
 k=['reserved', 'deadline', 'L7 balancing'], h='Numbers are forever, deadlines propagate, balance at L7'),
dict(q='What are the main production pitfalls of GraphQL, and how do you address them?', p=2, d='advanced', i='warn',
 a='''- **N+1 resolvers**: resolving `orders { customer }` calls the customer service once per order. Fix with **DataLoader**-style batching and caching per request.
- **Expensive queries**: clients can request deep nested trees. Enforce depth and complexity limits, timeouts, pagination on every list, and **persisted queries** (an allow-list of known queries) for first-party apps.
- **Caching**: everything is a POST to one endpoint, so HTTP caching does not apply by default. Use persisted queries over GET, response caching per field, or client-side normalised caches.
- **Authorization**: must be checked per field and per object in resolvers, not just at the endpoint.
- **Errors**: responses are often 200 with an `errors` array, so monitoring must parse them.
- Schema evolution: deprecate fields with `@deprecated` instead of versioning.''',
 f=['How do you compute query complexity?', 'How does federation split a schema across teams?'],
 k=['DataLoader', 'persisted queries', 'Authorization'], h='Batch resolvers, cap complexity, persisted queries, per-field auth'),
dict(q='API gateway, BFF and service mesh: what belongs in each?', p=1, d='intermediate', i='compare',
 a='''- **API gateway** (edge, north-south traffic): TLS termination, authentication and token validation, rate limiting, routing, request size limits, WAF integration, API keys and usage plans. Keep business logic out of it.
- **BFF (backend for frontend)**: a thin service per client type (mobile, web, partner) that aggregates downstream calls and shapes responses for that UI. Owned by the team that owns the client.
- **Service mesh** (east-west traffic between services, via sidecars or ambient mode): **mTLS** between services, retries and timeouts, traffic splitting for canaries, and uniform telemetry, without changing application code.

Common mistake: putting retries in the gateway, the mesh and the client library at the same time, multiplying load during an outage. Decide which layer owns retries and timeouts.''',
 f=['When is a service mesh not worth the complexity?', 'How do you avoid the gateway becoming a monolith?'],
 k=['API gateway', 'BFF', 'mTLS'], h='Gateway guards the edge, BFF shapes, mesh secures the middle'),
dict(q='How do you run contract-first API development and catch breaking changes before release?', p=1, d='intermediate', i='flow',
 a='''1. Write the **OpenAPI** (or Protobuf) spec first and review it like code: naming, errors, pagination, auth scopes.
2. Generate server stubs and client SDKs from it, or validate the implementation against the spec in tests, so the spec and the code cannot drift.
3. In CI, **diff the spec** against the last released version with a breaking-change checker (removed fields, new required parameters, changed types) and fail the build.
4. Use **consumer-driven contract tests** (Pact or Spring Cloud Contract) for internal APIs: each consumer publishes the interactions it relies on, and the provider verifies them before deploying.
5. Publish documentation and examples from the same spec, and lint it with a style guide (for example Spectral rules).''',
 f=['Code-first vs spec-first: what are the trade-offs?', 'How do consumer-driven contracts differ from integration tests?'],
 k=['OpenAPI', 'diff the spec', 'consumer-driven contract tests'], h='Spec first, generate, diff in CI, consumer contracts'),
dict(q='How do you design file upload and download APIs for large files?', p=2, d='intermediate', i='flow',
 a='''Keep large bytes off your application servers:
1. Client calls `POST /uploads` with metadata; the service checks permissions and quotas and returns a **pre-signed URL** (S3, GCS, Azure Blob) valid for a few minutes, plus an upload id.
2. The client uploads directly to object storage; for big files use **multipart or resumable uploads** so failed parts are retried individually.
3. Object storage sends an event (or the client calls `POST /uploads/{id}:complete`); a worker verifies size and checksum, scans for malware, extracts metadata and marks the file ready.
4. Downloads also use short-lived pre-signed URLs or a CDN with signed URLs.

If files must pass through the service, stream them (no full buffering in memory) and enforce size limits early.''',
 f=['How do you prevent users from uploading to someone else\'s path?', 'How do you resume a failed 5 GB upload?'],
 k=['pre-signed URL', 'multipart or resumable uploads', 'checksum'], h='Presign, upload direct, verify async, presign download'),
]
