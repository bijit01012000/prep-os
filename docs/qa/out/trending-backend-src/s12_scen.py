META = dict(slug='production-scenarios', title='Production Debugging Scenarios', order=120, subgroup='Operations',
  summary='"What would you do?" incidents: latency after deploy, OOMKilled loops, database at 100% CPU, hung threads, duplicate payments, bad data, 502s and traffic spikes.',
  tags=['debugging', 'incidents', 'scenarios'],
  intro='Scenario questions are now a staple of senior loops, often after the coding round: the interviewer describes a production symptom and keeps removing the obvious cause. They want a calm, structured approach — scope the impact, mitigate first, form hypotheses from data, confirm with evidence, then fix and prevent. Name the exact tools and metrics you would look at.')
Q = [
dict(q='p99 latency doubled right after a deploy, but error rates are normal and health checks are green. What do you do?', p=0, d='intermediate', i='flow',
 a='''1. **Scope**: which endpoints, all pods or only new ones, all regions? Compare old vs new version side by side if a canary is still running.
2. **Mitigate**: if the correlation with the deploy is clear and impact is significant, **roll back first** and investigate afterwards. Rollback is cheap; prolonged latency is not.
3. **Find what changed**: the diff, dependency upgrades, configuration (pool sizes, timeouts, log level), feature flags switched with the release.
4. **Use the data**: traces for slow requests (which span grew?), DB metrics (a new query or missing index, an N+1 introduced), JVM metrics (GC pauses, heap, thread pool saturation), downstream latency, cache hit ratio (a key format change empties the cache).
5. **Check cold-start effects**: JIT warm-up, empty local caches, connection pools filling — latency that improves over 10–20 minutes points here.
6. Fix, redeploy through a canary, and add a latency gate to the rollout so it is caught automatically next time.''',
 f=['The rollback did not fix it. What now?', 'How would you tell a JIT warm-up problem from a real regression?'],
 k=['Scope', 'roll back first', 'cold-start effects'], h='Scope, roll back, diff, traces, warm-up'),
dict(q='Pods are restarting in a loop with OOMKilled, but the heap looks fine in metrics. How do you investigate?', p=0, d='advanced', i='warn',
 a='''**OOMKilled** means the kernel killed the container because total process memory exceeded the container limit; the Java heap is only one part.

Investigate:
1. `kubectl describe pod` shows the reason and exit code 137; compare the memory limit with `-Xmx` or `MaxRAMPercentage`.
2. Account for **non-heap memory**: metaspace, thread stacks (hundreds of threads × 1 MB), code cache, GC structures, direct buffers (Netty, NIO), and native allocations from libraries. Enable **Native Memory Tracking** (`-XX:NativeMemoryTracking=summary`, then `jcmd <pid> VM.native_memory summary`).
3. Check what changed: a higher heap percentage, a new library using off-heap buffers, more threads, a bigger traffic burst, or a reduced limit.

Fix: leave 25–40% of the container for non-heap memory, cap direct memory and thread counts, fix the leaking component, or raise the limit. Add `-XX:+ExitOnOutOfMemoryError` so true heap OOMs restart cleanly as well.''',
 f=['Why can glibc malloc arenas inflate native memory?', 'How do you size memory requests vs limits?'],
 k=['OOMKilled', 'non-heap memory', 'Native Memory Tracking'], h='Kernel kill: count everything outside the heap'),
dict(q='The primary database hits 100% CPU and every service starts timing out. Walk me through it.', p=0, d='advanced', i='flow',
 a='''1. **Stabilise**: shed or rate-limit non-critical traffic (reports, batch jobs, search), pause heavy background jobs, and enable fallbacks or cached responses so user-facing flows survive.
2. **Find the top consumers**: `pg_stat_statements` or Performance Schema sorted by total time, plus `pg_stat_activity` to see what is running now, long-running queries and lock waits.
3. Typical culprits: a new query without an index from a recent deploy, a plan flip after stale statistics, a cache outage sending all reads to the DB, a retry storm multiplying traffic, a runaway job or report, or connection storms after a restart.
4. **Act on the cause**: kill runaway queries, roll back the offending deploy, add the missing index (concurrently), restore the cache, cut retries.
5. **Prevent**: statement timeouts per role, query review for new endpoints, read replicas for heavy reads, connection limits per service, load tests including cold-cache scenarios, and alerts on DB CPU and slow-query count.''',
 f=['How do you add an index safely while the database is already overloaded?', 'Why does a cache outage often look like a database problem?'],
 k=['Stabilise', 'pg_stat_statements', 'retry storm'], h='Shed load, find top queries, remove the cause'),
dict(q='Errors affect only about 2% of requests. How do you find the pattern?', p=1, d='intermediate', i='flow',
 a='''Small error rates usually have a **common dimension**. Slice the failing requests by:
- Pod, node, zone and version (one bad pod, a node with a full disk, an old version left behind).
- Endpoint, client app version, tenant or customer, payload size, locale or region.
- Downstream dependency and its specific instance (one bad replica behind a load balancer).
- Time pattern (every hour → a cron job or token expiry; every 5 minutes → a cache TTL).

Tools: structured logs with consistent fields queried in your log platform, traces filtered by error status, and **exemplars** linking error metrics to example traces.

Then reproduce with the specific input, add a targeted log or metric if needed, fix and verify that the error rate drops to the baseline. If one pod is bad, remove it from rotation immediately while you investigate.''',
 f=['What if the failing requests have no obvious common attribute?', 'Why do structured logs matter for this?'],
 k=['common dimension', 'one bad replica', 'exemplars'], h='Slice by every dimension until the pattern appears'),
dict(q='Requests hang and time out, CPU is low, and there are no errors in the logs. What do you check?', p=0, d='intermediate', i='flow',
 a='''Low CPU with hanging requests means threads are **waiting**, not working.
1. Take several **thread dumps** a few seconds apart (`jcmd <pid> Thread.print` or the Actuator `threaddump` endpoint). Look for many threads stuck in the same place:
   - waiting for a JDBC connection (`HikariPool.getConnection`) → pool exhausted by slow queries or leaks;
   - blocked on a lock (`BLOCKED`, `parkAndCheckInterrupt`) → contention or a deadlock;
   - in socket reads with no timeout → a downstream service that never answers.
2. Check pool metrics: Hikari pending threads, HTTP client pool leases, executor queue depth.
3. Check dependencies: database locks (`pg_locks`), downstream latency, DNS resolution.
4. Fix the cause and add guards: timeouts on every network call, pool acquisition timeouts, bulkheads per dependency, and alerts on pool saturation.

A missing read timeout is the most common root cause.''',
 f=['How does the picture change with virtual threads?', 'What does a deadlock look like in a thread dump?'],
 k=['waiting', 'thread dumps', 'read timeout'], h='Low CPU means waiting; thread dumps show where'),
dict(q='Customers report being charged twice for one order. How do you investigate and fix it?', p=0, d='advanced', i='flow',
 a='''1. **Contain**: identify affected payments from gateway records vs your orders, refund duplicates proactively and communicate with support. If the cause is clearly a recent change, disable or roll it back.
2. **Trace the path**: for a few affected orders, follow trace ids and logs from the client tap to the gateway call. Usual causes:
   - The client or a proxy retried a POST after a timeout, and the server had no **idempotency key**.
   - A Kafka consumer reprocessed a "capture payment" event after a rebalance and the consumer was not idempotent.
   - A timeout on the gateway call was treated as failure and retried, although the first charge succeeded.
3. **Fix**: idempotency keys end to end (client → API → gateway's own idempotency key), dedupe of events in the same transaction as the state change, and treat timeouts as "unknown", resolved by querying the gateway status before retrying.
4. **Prevent**: a daily **reconciliation** job comparing your ledger with gateway settlements, alerting on mismatches.''',
 f=['Why is a timeout neither success nor failure?', 'How does reconciliation catch issues the code missed?'],
 k=['idempotency key', 'Usual causes', 'reconciliation'], h='Contain, trace one order, idempotency everywhere, reconcile'),
dict(q='A nightly batch job that used to take one hour now takes six. How do you approach it?', p=1, d='intermediate', i='list',
 a='''- **Compare runs**: data volume processed, per-step timings, and when the slowdown began (gradual growth vs a sudden jump tied to a change).
- **Gradual**: data growth exposing an O(n²) step, queries without indexes on a now-large table, OFFSET pagination getting slower with depth, or one transaction growing huge.
- **Sudden**: a deploy, a new index or constraint slowing writes, plan changes, a dependency rate limit, contention with another job or with daytime traffic moving into the window.
- Profile the slowest step: query plans, JFR on the worker, DB wait events, lock waits.

Typical fixes: keyset pagination or chunking by id ranges, bulk operations instead of row-by-row calls (batch inserts, `COPY`), parallel workers over partitions, incremental processing (only changed rows since the last run, watermarks), and moving heavy reads to a replica. Make it **restartable** with checkpoints so a failure at hour five does not restart from zero.''',
 f=['How would you make the job incremental?', 'How do you run it in parallel without double-processing rows?'],
 k=['Compare runs', 'keyset pagination', 'restartable'], h='Compare runs, find the step, chunk, parallelise, checkpoint'),
dict(q='Your load balancer shows intermittent 502 errors, but the application logs show no errors. What could cause it?', p=2, d='advanced', i='warn',
 a='''The 502 is produced by the proxy, often when a connection to the backend fails before the app logs anything:
- **Keep-alive timeout mismatch**: the app server closes idle connections (for example after 60 s) before the load balancer does (for example 350 s or a mismatched default); the LB reuses a connection the backend just closed and gets a reset. Fix: backend idle timeout **longer** than the load balancer's.
- **Pods terminating** during deploys or scale-in: traffic still routed to a pod that has stopped; fix with graceful shutdown, readiness and a preStop delay.
- Response headers too large for the proxy's buffer, or invalid HTTP responses.
- The app crashing or being OOMKilled mid-request.
- Network-level limits: conntrack table full, SNAT port exhaustion on NAT gateways.

Correlate 502 timestamps with deploys, pod restarts and connection reuse; the LB's access logs usually include a reason code.''',
 f=['Why must the backend idle timeout exceed the load balancer\'s?', 'What is SNAT port exhaustion?'],
 k=['Keep-alive timeout mismatch', 'Pods terminating', 'conntrack'], h='Proxy errors: idle timeouts, dying pods, network limits'),
dict(q='The database disk is almost full and growing fast. What do you do right now and afterwards?', p=2, d='intermediate', i='flow',
 a='''Right now:
1. Find what is growing: data or index size per table, WAL or binlog files, temporary files, logs.
2. Common emergencies: **WAL retained** by an inactive replication slot or a lagging replica (drop or fix the slot), archiving failing, a runaway insert loop or audit table, bloat from a long-running transaction blocking vacuum, huge temporary files from a bad query.
3. Buy time safely: expand the volume (most cloud disks grow online), purge old logs, stop the runaway writer. Do **not** delete database files by hand.

Afterwards:
- Alert on disk usage growth rate (time-to-full), not just a fixed percentage.
- Monitor replication slots and WAL size.
- Add retention: partition time-series tables and drop old partitions; archive cold data.
- Capacity forecasts in regular operations reviews.''',
 f=['Why can an unused replication slot fill a disk?', 'What alert would have caught this days earlier?'],
 k=['WAL retained', 'replication slot', 'time-to-full'], h='Find the growth, free safely, alert on time-to-full'),
dict(q='A configuration change took down the service in every region at once. How do you prevent this class of incident?', p=1, d='intermediate', i='list',
 a='''Configuration is code and needs the same safety as code:
- Store it **as code** in Git with review, schema validation and automated tests (a typo in a YAML key or a bad regex should fail in CI).
- **Roll out progressively**: one canary instance, one zone, one region, with health and SLO checks between steps and automatic rollback, exactly like binaries. A global push of configuration is the most common cause of global outages.
- Make the system validate configuration at load time and **keep the last known good** version if the new one is invalid, instead of crashing.
- Feature flags and dynamic config systems need the same staged targeting and audit logs.
- Fast rollback: one command or a Git revert.
- Separate blast radius: per-region configuration where possible, and limit who can change global settings.

In the postmortem, ask why the change could reach every region before any signal stopped it.''',
 f=['How do you canary a configuration change for a shared gateway?', 'What should happen when a service receives invalid config at runtime?'],
 k=['as code', 'Roll out progressively', 'keep the last known good'], h='Config is code: review, stage, validate, fall back'),
dict(q='A bug wrote wrong prices for two hours before anyone noticed. How do you recover the data?', p=1, d='advanced', i='flow',
 a='''1. **Stop the bleeding**: roll back or disable the bug; decide whether to pause affected flows (checkout for affected products).
2. **Scope**: exactly which rows changed and when; use audit tables, CDC streams, Kafka topics or the database's WAL and point-in-time recovery to see before and after values.
3. **Reconstruct correct values**: restore a point-in-time copy to a separate instance and compare, or replay the correct events through the fixed code. Never overwrite production blindly.
4. **Repair with a reviewed script**: idempotent, batched, logged, tested on a copy first, with counts checked before and after.
5. **Handle downstream effects**: orders placed at wrong prices, caches, search indexes, partner feeds, invoices; agree with business and finance how to treat affected customers.
6. **Prevent and detect**: validation rules (price cannot drop 90% without approval), anomaly alerts on business metrics, audit history on critical tables and data-quality checks.''',
 f=['How does point-in-time recovery help without rolling back the whole database?', 'Which business metric alert would have caught this within minutes?'],
 k=['Stop the bleeding', 'point-in-time recovery', 'reviewed script'], h='Stop, scope, reconstruct off-prod, repair carefully, detect next time'),
dict(q='A TLS certificate expired in production and broke calls between services. How do you respond and prevent it?', p=2, d='core', i='list',
 a='''Respond:
- Issue and deploy a valid certificate immediately (the CA or ACME client, cert-manager in Kubernetes, the cloud certificate manager), then restart or reload components that cache certificates, including clients that pin them.
- Check every place the same certificate or CA was used, including truststores bundled in Java images.

Prevent:
- **Automate issuance and renewal** (ACME, cert-manager, mesh-issued short-lived certificates) so humans do not renew certificates.
- **Monitor expiry**: alert at 30, 14 and 7 days for every endpoint and certificate in inventory, including internal and third-party ones; synthetic checks that inspect the certificate chain.
- Keep an inventory of certificates and owners.
- Shorter lifetimes are fine when automated: public certificate lifetimes are being reduced in steps over the next few years, so manual renewal will become impossible anyway.
- Test renewal paths regularly, including Java truststore updates.''',
 f=['Why do Java services sometimes keep failing after the certificate is replaced?', 'How do service meshes avoid this problem?'],
 k=['Automate issuance and renewal', 'Monitor expiry', 'inventory'], h='Renew now; automate renewal; alert well before expiry'),
dict(q='Backend dashboards look healthy, but users say the app is slow. What do you look at?', p=2, d='intermediate', i='list',
 a='''Server metrics measure only time inside your services; users feel the whole path.
- **Measure from the client**: real user monitoring (RUM) and mobile performance SDKs for time to first byte, page or screen load, and API latency as seen by devices, sliced by region, network type and app version.
- **Network and edge**: DNS resolution, TLS handshakes, CDN cache misses, routing to a distant region, mobile networks in specific areas.
- **Chatty clients**: a screen making 15 sequential calls; each is fast but the total is slow. Look at traces from the client and consider a BFF or batching.
- **Percentiles hidden by averages**: check p95/p99 and the long tail for specific customers.
- Front-end issues: large bundles, heavy rendering, third-party scripts.
- Measurement gaps: the load balancer may queue requests before your app timer starts; compare LB latency with app latency.

Add synthetic monitoring from user regions and an SLO defined at the edge.''',
 f=['How would you measure latency for users on slow mobile networks?', 'Where does request queueing hide from app metrics?'],
 k=['Measure from the client', 'Chatty clients', 'synthetic monitoring'], h='Measure where users are, not just in the server'),
dict(q='Traffic suddenly jumps 20× within minutes. How do you tell a bot attack from real demand, and what do you do?', p=1, d='intermediate', i='flow',
 a='''1. **Characterise the traffic**: which endpoints, user agents, IP ranges and ASNs, geographic spread, logged-in vs anonymous, conversion rate. Real demand follows normal user journeys and converts; bots hammer a few endpoints (login, search, OTP, inventory) with odd patterns.
2. **Protect the core**: turn on stricter rate limits and WAF rules, bot management or challenges at the CDN for suspicious traffic, and shed non-critical features. Keep checkout and payment capacity for real users.
3. If it is **real** (a viral post, a marketing push nobody told you about): scale out, raise minimum replicas, enable waiting rooms or queues for hot items, and serve cached pages for anonymous browsing.
4. If it is an **attack**: block at the edge (cheapest place), coordinate with the CDN or cloud provider's DDoS response, and watch for the attack shifting endpoints.
5. Afterwards: tune autoscaling, add per-endpoint limits and set up a channel with marketing for planned campaigns.''',
 f=['Which endpoints are usually targeted by bots in Indian consumer apps?', 'Why block at the edge rather than in the application?'],
 k=['Characterise the traffic', 'Protect the core', 'block at the edge'], h='Characterise, protect core, scale or block'),
dict(q='Some pods of the same deployment are consistently much slower than others. What could explain it?', p=2, d='advanced', i='list',
 a='''Same code, different behaviour points at the **environment** or at uneven load:
- **CPU throttling**: pods near their CPU limit get throttled by CFS quotas in short bursts, visible as `container_cpu_cfs_throttled_periods_total`; latency spikes with modest average CPU. Fix by raising limits or removing CPU limits while keeping requests.
- **Noisy neighbours** on the node: another workload saturating CPU, memory bandwidth, disk or network. Compare node-level metrics and spread pods with anti-affinity.
- Different node types or older hardware after a node-pool upgrade; zone differences such as a cross-zone hop to the database.
- **Uneven load balancing**: long-lived HTTP/2 or gRPC connections, or sticky sessions, sending more traffic to some pods.
- A pod-specific state: a cold local cache, a full disk, a slow DNS resolver, or a larger heap with longer GC pauses.

Compare slow and fast pods side by side by node, zone, request rate, throttling and GC, then fix the outlier dimension.''',
 f=['Should Java services have CPU limits at all?', 'How do you spot uneven gRPC load across pods?'],
 k=['environment', 'CPU throttling', 'Uneven load balancing'], h='Same code, different node, throttling or load skew'),
]
