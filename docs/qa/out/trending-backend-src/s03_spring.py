META = dict(slug='spring-boot', title='Spring Boot & Spring Internals (Boot 3–4)', order=30, subgroup='Spring',
  summary='Proxies and @Transactional traps, propagation, starters, Boot 3/4 changes, virtual threads, HTTP clients, JPA and testing at senior depth.',
  tags=['spring', 'spring-boot', 'jpa'],
  intro='Senior Spring rounds skip "what is dependency injection" and go straight to why a `@Transactional` method did not roll back, how proxies are created, how you would write a starter, and what Spring Boot 3 and 4 changed. Expect practical follow-ups on HTTP client timeouts, JPA performance, graceful shutdown and testing with real dependencies.')
Q = [
dict(q='Why does @Transactional sometimes have no effect, for example when a method calls another method in the same class?', p=0, d='intermediate', i='warn',
 a='''Spring implements `@Transactional` (and `@Cacheable`, `@Async`, `@Retryable`) with **proxies**. Callers get a proxy that starts the transaction and then delegates to your bean. A call from one method to another **inside the same class** uses `this`, bypassing the proxy, so no transaction starts — this is **self-invocation**.

It is also ignored when:
- The method is `private` or `final`, or the class is `final` (CGLIB cannot override it).
- The bean is created with `new` instead of by Spring.
- The exception is **checked**: by default only unchecked exceptions and errors trigger rollback (use `rollbackFor`).
- The exception is caught and swallowed inside the method.

Fixes: move the method into another bean, inject the bean's own proxy, or use `TransactionTemplate` for explicit control.''',
 f=['JDK dynamic proxy vs CGLIB: when does Spring use each?', 'How would you prove a transaction is active? (TransactionSynchronizationManager)'],
 k=['proxies', 'self-invocation', 'rollbackFor'], h='Proxy only sees outside calls; checked exceptions commit'),
dict(q='Explain transaction propagation: REQUIRED vs REQUIRES_NEW vs NESTED, with a real use case.', p=0, d='intermediate', i='compare',
 a='''- **REQUIRED** (default): join the current transaction or start one. Any failure rolls back everything, and an inner failure marks the whole transaction rollback-only (the familiar `UnexpectedRollbackException`).
- **REQUIRES_NEW**: suspend the outer transaction and run in a new, independent one with its own connection. Use for **audit logs** or outbox records that must persist even if the business transaction fails. Beware: it needs a second pooled connection, so heavy use can exhaust the pool.
- **NESTED**: a savepoint inside the outer transaction; the inner part can roll back alone, but nothing commits until the outer one does. Works only with JDBC savepoints (`DataSourceTransactionManager`), not with JPA.
- Others: `SUPPORTS`, `MANDATORY`, `NOT_SUPPORTED`, `NEVER`.

Also set `readOnly = true` on query methods, which lets Hibernate skip dirty checking.''',
 f=['Why can REQUIRES_NEW deadlock a connection pool?', 'What does readOnly actually change?'],
 k=['REQUIRES_NEW', 'audit logs', 'savepoint'], h='Join, separate, or savepoint'),
dict(q='How would you build your own Spring Boot starter with auto-configuration?', p=1, d='advanced', i='flow',
 a='''1. Create an `-autoconfigure` module with a class annotated `@AutoConfiguration`.
2. Register it in `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` (the old `spring.factories` key is gone in Boot 3).
3. Guard beans with conditions: `@ConditionalOnClass` (library on classpath), `@ConditionalOnMissingBean` (let users override), `@ConditionalOnProperty` (feature flag).
4. Bind settings with a `@ConfigurationProperties` class so users get typed, documented properties (add the configuration processor for IDE hints).
5. Create a thin `-starter` module that only pulls dependencies.
6. Order relative to others with `@AutoConfiguration(after = ...)`.
7. Test with `ApplicationContextRunner`, asserting beans appear or back off under each condition.

Typical uses: a company-wide HTTP client with tracing, an audit library or a standard security setup.''',
 f=['Why is @ConditionalOnMissingBean essential for a good starter?', 'How do you debug which auto-configurations applied? (--debug, conditions report)'],
 k=['@AutoConfiguration', '@ConditionalOnMissingBean', 'ApplicationContextRunner'], h='Imports file, conditions, properties, thin starter, context runner'),
dict(q='What changed in Spring Boot 3, and what does Spring Boot 4 add?', p=0, d='core', i='list',
 a='''**Spring Boot 3** (Spring Framework 6):
- Java 17 baseline and the **`jakarta.*`** namespace instead of `javax.*`.
- AOT processing and GraalVM native image support.
- Observability via the **Micrometer Observation** API and Micrometer Tracing (Sleuth retired).
- `ProblemDetail` error responses, declarative HTTP interface clients, `RestClient` (3.2), virtual-thread support (3.2), `@ServiceConnection` for Testcontainers.

**Spring Boot 4** (Spring Framework 7, late 2025):
- Built-in **API versioning** for MVC and WebFlux.
- JSpecify null-safety annotations across the portfolio.
- Core resilience features such as `@Retryable` and `@ConcurrencyLimit`.
- Jackson 3, modularised auto-configuration, Jakarta EE 11.

Migration usually means fixing imports, Spring Security configuration and libraries that still use `javax`.''',
 f=['How do you migrate a large codebase from javax to jakarta?', 'What replaced Spring Cloud Sleuth?'],
 k=['jakarta.*', 'Micrometer Observation', 'API versioning'], h='Boot 3: jakarta, AOT, observation; Boot 4: versioning, null-safety'),
dict(q='How do you enable virtual threads in a Spring Boot app, and what should you check before turning them on?', p=0, d='intermediate', i='warn',
 a='''Since Boot 3.2, set `spring.threads.virtual.enabled=true` (on Java 21+). Tomcat or Jetty then handle each request on a virtual thread, and `@Async`, scheduling and some messaging listeners use virtual-thread executors.

Before turning it on:
- **Connection pools become the limit**: more concurrent requests now reach HikariCP, so size it deliberately and set `connectionTimeout`; consider a `Semaphore` or bulkhead for fragile downstreams.
- On Java 21–23, `synchronized` around blocking I/O **pins** carriers; upgrade to JDK 24+ or check drivers.
- Remove ThreadLocal-heavy caches and thread-pool tuning that no longer applies.
- CPU-heavy endpoints gain nothing.
- Load test and watch p99, pool wait time and pinning events in JFR.

Typical gain: higher throughput for I/O-bound services without moving to WebFlux.''',
 f=['How does this compare to moving to WebFlux?', 'What happens to HikariCP when 10,000 requests arrive at once?'],
 k=['spring.threads.virtual.enabled', 'Connection pools', 'pins'], h='One property; then the pool is your new bottleneck'),
dict(q='With virtual threads available, when would you still choose Spring WebFlux over Spring MVC?', p=1, d='intermediate', i='compare',
 a='''**Spring MVC + virtual threads** gives most of the scalability benefit for I/O-bound services while keeping simple imperative code, normal stack traces, JDBC/JPA and ThreadLocal-based libraries. It is the default choice for typical CRUD and orchestration services in 2026.

**WebFlux** still makes sense when:
- You **stream** data: server-sent events, WebSockets, long-lived connections, large streaming responses.
- You need **back-pressure** end to end, with reactive drivers (R2DBC, reactive Kafka, reactive Mongo).
- You build gateways or proxies with huge numbers of concurrent connections (Spring Cloud Gateway).
- The team already has strong Reactor skills.

Costs of WebFlux: harder debugging, everything must be non-blocking (one blocking call stalls an event loop) and context propagation is via Reactor `Context`.''',
 f=['What happens if you call a blocking JDBC method inside a WebFlux handler?', 'How does back-pressure work in Reactor?'],
 k=['virtual threads', 'stream', 'back-pressure'], h='MVC plus virtual threads by default; WebFlux for streams and back-pressure'),
dict(q='RestTemplate, WebClient, RestClient, HTTP interface clients: which do you use, and how do you configure them for production?', p=1, d='intermediate', i='compare',
 a='''- **RestTemplate**: in maintenance mode; fine in legacy code.
- **WebClient**: reactive and non-blocking; use it in WebFlux apps or for streaming.
- **RestClient** (Boot 3.2+): fluent, synchronous API built on the same infrastructure; the modern default for MVC and virtual-thread apps.
- **HTTP interface clients**: declare a Java interface with `@GetExchange` and so on, and Spring generates the implementation on top of RestClient or WebClient (similar to Feign).

Production checklist, whichever you pick:
- Set **connect and read timeouts** explicitly; defaults can be infinite.
- Use a pooled connection manager with limits per route.
- Add retries only for idempotent calls, with back-off and a circuit breaker.
- Build clients from Boot's builder so tracing and metrics propagate.
- Map error status codes to domain exceptions.''',
 f=['Why is a missing read timeout so dangerous?', 'How do you add a circuit breaker around a RestClient call?'],
 k=['RestClient', 'HTTP interface clients', 'connect and read timeouts'], h='RestClient default, WebClient for reactive, always timeouts'),
dict(q='What is spring.jpa.open-in-view, and why do many teams disable it?', p=1, d='intermediate', i='warn',
 a='''Open Session in View keeps the Hibernate session (and a DB connection) open for the **entire web request**, including view or JSON rendering, so lazy associations can load outside the service layer. Spring Boot enables it by default and logs a warning at startup.

Problems:
- Lazy loading during serialisation triggers hidden **N+1 queries** that are hard to see in code review.
- The connection is held longer, reducing pool capacity under load.
- It hides a design issue: the service layer does not define what data the endpoint needs.

Set `spring.jpa.open-in-view=false` and fetch what you need explicitly: DTO projections, `JOIN FETCH` or `@EntityGraph`, and map entities to DTOs inside the transactional service method. A `LazyInitializationException` then becomes a clear signal to fix the query.''',
 f=['How do entity graphs differ from JOIN FETCH?', 'Why are DTO projections often faster than entities?'],
 k=['entire web request', 'N+1 queries', 'open-in-view=false'], h='Session per request hides N+1; turn it off'),
dict(q='How do you make bulk inserts fast with JPA/Hibernate?', p=2, d='advanced', i='list',
 a='''- Enable JDBC batching: `spring.jpa.properties.hibernate.jdbc.batch_size=50`, plus `order_inserts` and `order_updates` so statements group by table.
- Avoid **`GenerationType.IDENTITY`**: Hibernate must run each insert immediately to get the id, which disables insert batching. Use a `SEQUENCE` with a pooled optimizer (`allocationSize`) or application-generated ids (UUIDv7).
- `flush()` and `clear()` the persistence context every batch so memory stays flat and dirty checking stays cheap.
- For very large loads, skip the ORM: `JdbcTemplate.batchUpdate` or the database's bulk path (PostgreSQL `COPY`), and for MySQL set `rewriteBatchedStatements=true`.
- Disable unnecessary cascades and listeners during imports.

Measure statements per second and check the SQL log to confirm batching actually happens.''',
 f=['Why are UUIDv7 keys friendlier to B-tree indexes than random UUIDv4?', 'How does the pooled sequence optimizer reduce round trips?'],
 k=['batch_size', 'GenerationType.IDENTITY', 'flush()'], h='Batch size, no IDENTITY, flush and clear, or COPY'),
dict(q='@ConfigurationProperties vs @Value, and how do you manage configuration and secrets across environments?', p=1, d='core', i='compare',
 a='''- **`@Value("${x}")`** injects single values; fine for one-offs but untyped and scattered.
- **`@ConfigurationProperties(prefix = "payment")`** binds a whole tree into a typed class or record, supports validation with `@Validated`, relaxed binding and IDE metadata. Prefer it for anything non-trivial.

Environments:
- Defaults in `application.yml`, overrides per profile (`application-prod.yml`) and, with higher precedence, environment variables and command-line args.
- In Kubernetes, inject config via ConfigMaps and env vars; the app stays identical across environments (one artifact, many configs).

Secrets never go in the repo: load them from Vault, AWS Secrets Manager or Kubernetes Secrets (ideally via the CSI driver or Spring Cloud integrations), rotate them, and keep them out of logs and actuator `env` output.''',
 f=['What is the property source precedence order in Spring Boot?', 'How do you refresh configuration without a restart?'],
 k=['@ConfigurationProperties', '@Validated', 'Vault'], h='Typed properties, profile overrides, secrets from a vault'),
dict(q='How do you implement graceful shutdown for a Spring Boot service on Kubernetes?', p=1, d='intermediate', i='flow',
 a='''1. Set `server.shutdown=graceful` and `spring.lifecycle.timeout-per-shutdown-phase=20s`. On SIGTERM the web server stops accepting new requests and waits for in-flight ones.
2. Expose liveness and readiness probes from Actuator. On shutdown the readiness state goes to refusing traffic.
3. Kubernetes removes the pod from Service endpoints **asynchronously**, so add a short `preStop` sleep (5–10 s) to let load balancers stop routing before the app closes.
4. Make sure `terminationGracePeriodSeconds` is longer than preStop + app shutdown time.
5. Stop consumers cleanly: Kafka listeners commit offsets and leave the group; schedulers finish or abort current jobs; executors `awaitTermination`.

Without this, every deploy produces a burst of 502s and duplicate message processing.''',
 f=['Why does the preStop sleep matter even with graceful shutdown?', 'How do you avoid duplicate processing when a consumer dies mid-batch?'],
 k=['server.shutdown=graceful', 'preStop', 'terminationGracePeriodSeconds'], h='Stop accepting, drain, preStop sleep, grace period'),
dict(q='How do you return consistent API errors in Spring Boot 3?', p=1, d='core', i='list',
 a='''Use **`ProblemDetail`** (RFC 9457, the successor of RFC 7807) with a global handler:
```java
@RestControllerAdvice
class ApiErrors {
  @ExceptionHandler(OrderNotFoundException.class)
  ProblemDetail notFound(OrderNotFoundException e) {
    var pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    pd.setType(URI.create("https://errors.example.com/order-not-found"));
    pd.setProperty("orderId", e.orderId());
    return pd;
  }
}
```
Set `spring.mvc.problemdetails.enabled=true` so framework errors (validation, 405, 415) use the same format.

Good practice: stable machine-readable `type` or error codes, field-level validation errors, a trace id in the body, correct status codes (400 vs 409 vs 422) and no stack traces or SQL in responses.''',
 f=['400 vs 422: when do you use which?', 'How do you include the trace id in every error body?'],
 k=['ProblemDetail', 'RFC 9457', 'trace id'], h='One advice, ProblemDetail everywhere, trace id inside'),
dict(q='How does observability work in Spring Boot 3: metrics, tracing and log correlation?', p=1, d='intermediate', i='flow',
 a='''- **Micrometer** is the metrics facade; Actuator exposes `/actuator/prometheus` with HTTP server/client, JVM, Hikari and Kafka metrics out of the box.
- The **Observation API** instruments a code block once and produces both a timer metric and a trace span.
- **Micrometer Tracing** bridges to OpenTelemetry (or Brave) and propagates W3C `traceparent` headers across RestClient, WebClient and messaging.
- Trace and span ids are put in the logging MDC, so logs carry them; ship logs as structured JSON (built in since Boot 3.4).
- Export via OTLP to a collector, then to Prometheus/Grafana, Tempo/Jaeger or a vendor.

Senior points: watch label **cardinality** (never put user ids in metric tags), sample traces sensibly, and define SLO-based alerts on latency and error rate rather than CPU.''',
 f=['Why are high-cardinality labels dangerous in Prometheus?', 'How do exemplars link metrics to traces?'],
 k=['Micrometer', 'Observation API', 'cardinality'], h='Observe once: metric plus span; ids in logs'),
dict(q='What are the pitfalls of @Cacheable in Spring?', p=1, d='intermediate', i='warn',
 a='''- **Self-invocation**: like `@Transactional`, a call from the same class bypasses the proxy, so the cache is never used.
- **No TTL by default**: the abstraction has no expiry; configure it in the provider (Caffeine spec, Redis `RedisCacheConfiguration.entryTtl`).
- **Keys**: the default key is built from all parameters; objects without proper `equals`/`hashCode` or with irrelevant parameters produce misses or collisions. Define `key` explicitly.
- **Stampede**: many concurrent misses all load the same value; `sync = true` serialises loading per key within one instance.
- **Stale data**: pair writes with `@CacheEvict` or `@CachePut`, and remember eviction happens per instance with local caches.
- **Serialization**: Redis-backed caches need stable serialisation formats across deploys.
- Caching `null` or exceptions unintentionally.''',
 f=['Local Caffeine cache or Redis: how do you decide?', 'How do you evict a cache entry across all pods?'],
 k=['Self-invocation', 'No TTL', 'sync = true'], h='Proxy, TTL, keys, stampede, eviction'),
dict(q='How is Spring Security configured in Boot 3, and how do you set up a JWT resource server?', p=1, d='intermediate', i='flow',
 a='''`WebSecurityConfigurerAdapter` is gone; you declare a **`SecurityFilterChain`** bean with the lambda DSL:
```java
@Bean SecurityFilterChain api(HttpSecurity http) throws Exception {
  return http
    .authorizeHttpRequests(a -> a.requestMatchers("/actuator/health/**").permitAll()
                                 .requestMatchers("/admin/**").hasRole("ADMIN")
                                 .anyRequest().authenticated())
    .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))
    .sessionManagement(s -> s.sessionCreationPolicy(STATELESS))
    .csrf(c -> c.disable())
    .build();
}
```
Set `spring.security.oauth2.resourceserver.jwt.issuer-uri`; Spring fetches the JWKS, validates signature, `iss` and `exp`, and maps scopes to authorities (customise with a `JwtAuthenticationConverter`).

Add method security with `@EnableMethodSecurity` and `@PreAuthorize` for resource-level checks such as ownership.''',
 f=['When is it safe to disable CSRF?', 'How do you map Keycloak roles to Spring authorities?'],
 k=['SecurityFilterChain', 'issuer-uri', '@PreAuthorize'], h='Filter chain bean, issuer URI, method security'),
dict(q='How do you inject a request-scoped or prototype bean into a singleton correctly?', p=2, d='advanced', i='warn',
 a='''A singleton is created once, so a prototype or request-scoped dependency injected directly is resolved **only once** at startup — you get the same instance forever, or an error for request scope outside a request.

Options:
- **`ObjectProvider<T>`** (or `Provider<T>`): call `getObject()` each time you need a fresh or current instance.
- **Scoped proxy**: `@Scope(value = "request", proxyMode = ScopedProxyMode.TARGET_CLASS)` injects a proxy that looks up the current request's instance on every call.
- **Method injection** with `@Lookup`.

Also remember singletons are shared across threads: never store per-request state in their fields; keep it in method variables, request-scoped beans or the security/MDC context.''',
 f=['How does a scoped proxy find the current request?', 'Why are mutable fields in a singleton controller a bug?'],
 k=['only once', 'ObjectProvider', 'Scoped proxy'], h='Singleton resolves once; use provider or scoped proxy'),
dict(q='How do you test a Spring Boot service effectively: slices, full context and real dependencies?', p=1, d='intermediate', i='list',
 a='''- **Unit tests** for domain logic with no Spring at all: fastest and most numerous.
- **Slice tests** load part of the context: `@WebMvcTest` (controllers, validation, error mapping with MockMvc), `@DataJpaTest` (repositories and queries), `@JsonTest`.
- **`@SpringBootTest`** for a few end-to-end flows through the full context.
- **Testcontainers** for real PostgreSQL, Kafka or Redis instead of H2 or mocks. With `@ServiceConnection` (Boot 3.1+) the connection properties are wired automatically.
- **Contract tests** (Spring Cloud Contract or Pact) to keep APIs between services compatible.

Keep context caching effective: avoid a different `@MockitoBean` set in every test class, because each combination creates a new context and slows the suite.''',
 f=['Why is H2 a poor substitute for PostgreSQL in tests?', 'What replaced @MockBean in recent Spring versions?'],
 k=['@WebMvcTest', 'Testcontainers', '@ServiceConnection'], h='Unit, slice, few full, real containers, contracts'),
dict(q='How do you handle concurrent updates to the same entity with JPA optimistic locking?', p=0, d='intermediate', i='flow',
 a='''Add a version column:
```java
@Version private long version;
```
Hibernate adds `WHERE id = ? AND version = ?` to every update and increments the version. If another transaction changed the row first, zero rows match and it throws `OptimisticLockException` (Spring wraps it as `ObjectOptimisticLockingFailureException`).

Handling:
- For background or idempotent operations, **retry** the whole transaction a few times with back-off (Spring Retry or `@Retryable`).
- For user edits, return **409 Conflict** and let the client reload; expose the version as an ETag and require `If-Match`.

Use **pessimistic locking** (`@Lock(PESSIMISTIC_WRITE)`, i.e. `SELECT ... FOR UPDATE`) when conflicts are frequent and retries would waste work, such as hot inventory rows.''',
 f=['Why must the retry wrap the whole transaction, not just the save?', 'How do ETags map to the version column?'],
 k=['@Version', 'OptimisticLockException', '409 Conflict'], h='Version column, retry or 409, pessimistic when hot'),
]
