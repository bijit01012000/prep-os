META = dict(slug='caching-redis', title='Caching & Redis in Production', order=80, subgroup='Data',
  summary='Caching strategies, stampedes, invalidation races, Redis internals, data structures, persistence, eviction, HA, big/hot keys and CDN caching.',
  tags=['caching', 'redis', 'performance'],
  intro='Caching questions test operational judgment: which pattern you use, what happens when a hot key expires, how stale data sneaks in, and what Redis does when memory is full or the primary fails. Mentioning stampede protection and invalidation races without being asked is a strong senior signal. Expect Redis-specific follow-ups on data structures, persistence and clustering.')
Q = [
dict(q='Compare cache-aside, read-through, write-through, write-behind and refresh-ahead. Which do you use by default?', p=0, d='core', i='compare',
 a='''- **Cache-aside** (lazy loading): the app reads the cache; on a miss it loads from the DB and populates the cache; on writes it updates the DB and **deletes** the key. The default for most services: simple, and the cache holds only data that is actually read.
- **Read-through**: the cache library or provider loads misses itself (Caffeine `LoadingCache`); same idea with less app code.
- **Write-through**: writes go to the cache and the DB synchronously; reads are always warm, writes are slower, and you cache data that may never be read.
- **Write-behind** (write-back): write to the cache and persist to the DB asynchronously in batches. Very fast writes for counters or metrics, but data is lost if the cache dies before flushing.
- **Refresh-ahead**: reload popular keys before they expire so users never pay for the miss.

Default: cache-aside with TTLs, plus refresh-ahead for a few very hot keys.''',
 f=['Why delete the key on write instead of updating it?', 'When is write-behind acceptable?'],
 k=['Cache-aside', 'Write-through', 'Write-behind'], h='Aside by default; through for warm; behind for speed with risk'),
dict(q='A hot key expires and thousands of requests hit the database at once. How do you prevent cache stampedes?', p=0, d='intermediate', i='list',
 a='''This is a **cache stampede** (thundering herd). Mitigations, usually combined:
- **Request coalescing / single-flight**: only one request per key loads from the DB; others wait for its result. In one JVM: Caffeine's loading cache or `@Cacheable(sync = true)`. Across instances: a short Redis lock (`SET lock:key token NX PX 5000`) with others serving stale data or waiting briefly.
- **Stale-while-revalidate**: keep a soft expiry inside the value; after it passes, serve the stale value while one request refreshes in the background.
- **Refresh-ahead** or probabilistic early expiration: refresh before the TTL ends, with probability increasing near expiry.
- **TTL jitter**: add randomness (for example ±10%) so many keys written together do not expire together (avoiding a cache **avalanche**).
- Protect the DB anyway with connection pool limits and rate limiting so a stampede degrades instead of cascading.''',
 f=['How does probabilistic early expiration work?', 'What happens if the request holding the lock crashes?'],
 k=['cache stampede', 'single-flight', 'TTL jitter'], h='One loader, serve stale, refresh early, jitter TTLs'),
dict(q='In cache-aside, why delete the key on writes rather than update it, and what race can still leave stale data?', p=1, d='advanced', i='warn',
 a='''Updating the cache on writes races: two concurrent writers can update the DB in order A, B but the cache in order B, A, leaving A's old value cached indefinitely. **Deleting** is safer because the next read reloads the current DB value.

The remaining race:
1. Reader misses and reads the **old** value from the DB.
2. Writer updates the DB and deletes the key.
3. Reader, delayed, writes the old value into the cache.
Now the cache is stale until the TTL expires.

Mitigations:
- Always set a **TTL** so staleness is bounded.
- Delayed double delete: delete again a short time after the write.
- Version the value (store the row version; only set if newer, via a Lua script).
- Drive invalidation from **CDC** (Debezium events after commit), which also covers writes from other services and scripts.''',
 f=['Why must invalidation happen after the DB commit, not before?', 'How would you invalidate caches in many services when one table changes?'],
 k=['Deleting', 'TTL', 'CDC'], h='Delete not update; late reader can still re-cache old data'),
dict(q='Why is Redis so fast, and what does its single-threaded model mean for how you use it?', p=0, d='core', i='warn',
 a='''Redis keeps data **in memory**, uses compact data structures, and executes commands on a **single main thread** with an event loop (epoll), so there is no locking or context switching per command. Since Redis 6, optional I/O threads handle socket reads and writes, but command execution is still sequential.

Consequences:
- Each command is **atomic**, which makes `INCR`, `SETNX` and Lua scripts reliable building blocks.
- One slow command blocks everyone: `KEYS *`, `SMEMBERS` or `HGETALL` on huge collections, `DEL` of a large key, long Lua scripts. Use `SCAN`, `UNLINK` (async free) and bounded ranges.
- Throughput per instance is bounded by one core for commands; scale out with Redis Cluster or more shards.
- Use **pipelining** to cut network round trips; the network, not CPU, is usually the bottleneck.

Watch `SLOWLOG` and latency metrics to catch blocking commands.''',
 f=['Why use UNLINK instead of DEL for big keys?', 'How much does pipelining help, and why?'],
 k=['in memory', 'single main thread', 'atomic'], h='Memory plus one thread: atomic, but one slow command blocks all'),
dict(q='Which Redis data structures do you use for which problems?', p=0, d='core', i='list',
 a='''- **String**: cached JSON, counters (`INCR`), simple locks (`SET NX PX`), rate-limit counters.
- **Hash**: an object with fields (user session, cart) you update partially with `HSET`/`HINCRBY`.
- **List**: simple queues and recent-items lists (`LPUSH` + `LTRIM`).
- **Set**: unique members, tags, "who liked this", set intersections.
- **Sorted set**: **leaderboards** and rankings (`ZINCRBY`, `ZREVRANGE`), priority queues, sliding-window rate limiting by timestamp, delayed jobs.
- **Stream**: append-only log with consumer groups and acknowledgements, for lightweight event processing.
- **HyperLogLog**: approximate unique counts (daily active users) in about 12 KB per counter.
- **Bitmap**: per-user flags or daily check-ins by user id offset.
- **Geo**: nearby drivers or stores (`GEOSEARCH`).

Picking the right structure usually removes the need for application-side read-modify-write races.''',
 f=['How would you build a top-100 leaderboard with ties?', 'HyperLogLog error rate: how accurate is it?'],
 k=['Hash', 'leaderboards', 'HyperLogLog'], h='Strings count, hashes objects, sorted sets rank, HLL estimates'),
dict(q='How does Redis persistence work (RDB vs AOF), and should Redis ever be your source of truth?', p=1, d='intermediate', i='compare',
 a='''- **RDB**: periodic point-in-time snapshots via a forked child process. Compact, fast restarts, good for backups, but you lose writes since the last snapshot. Forking a large instance needs spare memory (copy-on-write).
- **AOF**: logs every write command; `appendfsync everysec` (the common setting) loses at most about a second of writes; `always` is safest and slowest. AOF is rewritten in the background to stay compact.
- Modern setups often enable both (AOF for durability, RDB for backups).

Even with persistence, replication is **asynchronous**, so a failover can lose acknowledged writes. So Redis is fine as the system of record only for data you can afford to lose or rebuild (sessions, rate limits, caches, leaderboards rebuilt from events). Money, orders and inventory truth belong in a database, with Redis as a fast layer in front.''',
 f=['What does the WAIT command give you?', 'Why can BGSAVE cause latency spikes on large instances?'],
 k=['RDB', 'AOF', 'asynchronous'], h='Snapshots or command log; async replicas can still lose writes'),
dict(q='What happens when Redis reaches maxmemory, and how do you choose an eviction policy?', p=0, d='intermediate', i='compare',
 a='''With `maxmemory` set, Redis applies `maxmemory-policy` when it is full:
- **`noeviction`**: writes fail with an OOM error. Right when Redis holds data you must not lose (queues, locks, sessions).
- **`allkeys-lru`**: evict the least recently used keys from all keys. Good default for a pure cache.
- **`allkeys-lfu`**: evict least frequently used; better when some keys are consistently popular and scans would otherwise pollute LRU.
- `volatile-lru`, `volatile-lfu`, `volatile-ttl`, `volatile-random`: only keys with a TTL are candidates; useful when a cache and persistent data share an instance (better to separate them).
- `allkeys-random`.

Redis LRU/LFU is approximate (it samples keys). Monitor `evicted_keys`, hit ratio and memory fragmentation, and alert before memory is full; an eviction storm looks like a sudden drop in hit ratio and a database load spike.''',
 f=['Why separate cache data from persistent data into different instances?', 'What does maxmemory-samples change?'],
 k=['noeviction', 'allkeys-lru', 'allkeys-lfu'], h='noeviction for data, allkeys-lru or lfu for cache'),
dict(q='Redis Sentinel vs Redis Cluster: how does high availability work, and what can you lose in a failover?', p=1, d='advanced', i='compare',
 a='''- **Replication**: a primary streams writes to replicas **asynchronously**.
- **Sentinel**: a group of sentinel processes monitors one primary and its replicas, agrees by quorum that the primary is down, promotes a replica and tells clients the new address. One shard only, so write capacity is one primary.
- **Cluster**: data is split into 16,384 **hash slots** across several primaries, each with replicas; nodes gossip and promote replicas automatically. Scales writes and memory, but multi-key operations require keys in the same slot (use hash tags like `{user:42}`), and clients must handle `MOVED`/`ASK` redirects.

Failover risk: writes acknowledged by the old primary but not yet replicated are **lost**. During a partition, a minority primary may keep accepting writes briefly (limit with `min-replicas-to-write`). `WAIT` can require replica acknowledgement for important writes, reducing but not eliminating loss. Managed services (ElastiCache, Memorystore, Valkey-based offerings) wrap the same mechanics.''',
 f=['How do hash tags affect slot distribution?', 'What does a client library need to support for Cluster?'],
 k=['asynchronously', 'hash slots', 'lost'], h='Sentinel fails over one shard; Cluster shards slots; async loses writes'),
dict(q='What are big keys and hot keys in Redis, how do you find them, and how do you fix them?', p=1, d='intermediate', i='warn',
 a='''- **Big key**: a huge value or collection (a 50 MB string, a hash with millions of fields). Reading or deleting it blocks the single thread, causes network spikes, uneven memory in a cluster and slow failover syncs.
- **Hot key**: a key receiving a large share of traffic (a celebrity profile, a flash-sale product), saturating one shard's CPU or network while others idle.

Find them: `redis-cli --bigkeys` and `--memkeys`, `MEMORY USAGE key`, `redis-cli --hotkeys` (with an LFU policy), slowlog, and per-key metrics from a proxy or client.

Fixes:
- Big keys: split into buckets (`cart:42:0..15`), paginate with `HSCAN`/`ZRANGE` limits, delete with `UNLINK`, compress values.
- Hot keys: add a short-lived **local in-process cache** in front, replicate the key under several names (`product:1#1..#8`) and read one at random, or use replicas for reads.''',
 f=['Why do big keys slow down failover?', 'How long should a local cache in front of a hot key live?'],
 k=['Big key', 'Hot key', 'local in-process cache'], h='Split the big, spread or locally cache the hot'),
dict(q='Local in-process cache, distributed cache, or both? How do you keep a two-level cache consistent?', p=1, d='intermediate', i='compare',
 a='''- **Local cache** (Caffeine): nanosecond reads with no network hop or serialisation, but each pod has its own copy, so pods disagree after writes and memory multiplies with replica count.
- **Distributed cache** (Redis): one shared copy, consistent across pods, survives deploys, but costs a network round trip (~0.2–1 ms) and is another dependency to run.
- **Two-level (near cache)**: local cache in front of Redis for the hottest, rarely changing data (configuration, product catalogue, feature rules).

Keeping L1 consistent:
- Short local TTLs (seconds), which bound staleness.
- Broadcast invalidations on write via **Redis pub/sub**, Kafka or a CDC stream; each pod evicts its local entry. Treat messages as best-effort and still rely on the TTL.
- Version stamps to ignore older values.

Do not use local caches for data where any staleness is unacceptable (balances, permissions just revoked).''',
 f=['How big should a local cache be in a 512 MB heap pod?', 'What happens to local caches during a rolling deploy?'],
 k=['Local cache', 'Distributed cache', 'Redis pub/sub'], h='L1 fast and local, L2 shared; short TTL plus broadcast evict'),
dict(q='What are cache penetration and cache avalanche, and how do you defend against them?', p=1, d='intermediate', i='list',
 a='''- **Cache penetration**: requests for keys that do not exist (random ids from a bot, deleted items) always miss the cache and hit the database.
  - Cache negative results ("not found") with a short TTL.
  - Put a **Bloom filter** of valid ids in front, rejecting definitely-missing ids without touching the DB.
  - Validate id formats and rate-limit abusive clients.
- **Cache avalanche**: a large fraction of keys expire at the same moment (all loaded at startup with the same TTL) or the cache cluster restarts, and the database is flooded.
  - Add **random jitter** to TTLs.
  - Warm the cache gradually after restarts; use replicas and persistence so the cache does not start empty.
  - Circuit breakers and rate limits in front of the database, and serve stale data when possible.
- **Breakdown** (stampede) is the single-hot-key version, solved with single-flight loading.''',
 f=['How do you keep a Bloom filter in sync when new ids are created?', 'How would you warm a cache after a full flush?'],
 k=['Cache penetration', 'Bloom filter', 'random jitter'], h='Missing keys: cache nulls, Bloom filter; mass expiry: jitter'),
dict(q='How do you make multi-step operations atomic in Redis: MULTI/EXEC, Lua scripts or pipelines?', p=1, d='advanced', i='compare',
 a='''- **Pipelining** only batches commands to save round trips; it gives **no atomicity**, other clients' commands can interleave.
- **MULTI/EXEC** queues commands and runs them together without interleaving, but you cannot read a value and decide within the transaction. Optimistic concurrency uses `WATCH`: if a watched key changes before `EXEC`, the transaction aborts and you retry. There is no rollback if a command fails mid-way.
- **Lua scripts** (`EVAL`, or Redis 7 functions) run atomically on the server and can read, branch and write. The usual choice for check-and-set logic: rate limiters, safe lock release (`if GET == token then DEL`), inventory decrements with checks.

Keep scripts short (they block the server), pass all keys as `KEYS` arguments so they work in Cluster (all in one slot), and load them once with `SCRIPT LOAD`/`EVALSHA`.''',
 f=['Write the Lua logic for releasing a lock safely.', 'Why must all keys in a script be in the same cluster slot?'],
 k=['no atomicity', 'WATCH', 'Lua scripts'], h='Pipeline batches, MULTI groups, Lua decides atomically'),
dict(q='Redis Pub/Sub, Redis Streams or Kafka: how do you choose for messaging?', p=1, d='intermediate', i='compare',
 a='''- **Redis Pub/Sub**: fire-and-forget fan-out to currently connected subscribers. No persistence, no acknowledgement; a disconnected subscriber misses messages. Good for cache invalidation broadcasts, live notifications and chat presence.
- **Redis Streams**: persisted append-only log with **consumer groups**, acknowledgements (`XACK`), pending-entry lists and redelivery (`XAUTOCLAIM`). Good for modest-volume job queues and event processing when you already run Redis. Limited by memory and by Redis's async-replication durability.
- **Kafka**: disk-based, replicated, partitioned log built for high throughput, long retention, replay, many independent consumer groups and stream processing. More operational weight.

Choose Pub/Sub for ephemeral signals, Streams for lightweight durable queues, and Kafka when events are a long-lived, high-volume source of truth for many consumers.''',
 f=['How do you handle a consumer that crashed with pending Stream entries?', 'Why is Pub/Sub unsuitable for order events?'],
 k=['Pub/Sub', 'consumer groups', 'Kafka'], h='Pub/Sub ephemeral, Streams light durable, Kafka heavy durable'),
dict(q='How do you use HTTP and CDN caching correctly for an API or website?', p=1, d='intermediate', i='list',
 a='''- `Cache-Control: public, max-age=60, s-maxage=300` — browsers keep it 60 s, shared caches (CDN) 300 s. `private` for user-specific responses so CDNs never store them; `no-store` for sensitive data.
- **`stale-while-revalidate`** and `stale-if-error` let the CDN serve slightly stale content while refreshing, or during origin outages.
- Validators (`ETag`, `Last-Modified`) allow cheap 304 revalidation.
- **Cache key**: by default URL plus some headers; `Vary` (for example on `Accept-Encoding`) changes it. Avoid varying on cookies or every query parameter, which destroys the hit ratio.
- Versioned asset URLs (`app.3f9a1c.js`) with a long `max-age` and `immutable`; purge or use surrogate keys (cache tags) for content updates.
- Never cache responses containing personal data under a shared key; that is a classic data-leak incident.''',
 f=['How do surrogate keys make purging easier?', 'Why can Vary: Cookie ruin CDN performance?'],
 k=['Cache-Control', 'stale-while-revalidate', 'Cache key'], h='Right headers, tight cache key, never share private data'),
dict(q='How do you decide what to cache and for how long, and which cache metrics do you watch?', p=1, d='intermediate', i='number',
 a='''Cache data that is **read much more than written**, expensive to compute or fetch, and acceptable to serve slightly stale. Measure first: per-query frequency and cost (APM, `pg_stat_statements`) usually show a few queries dominating.

**TTL** follows business tolerance for staleness: product descriptions hours, prices minutes, stock seconds or not at all, permissions very short or event-invalidated. Add jitter.

Sizing: estimate the working set (hot keys × average value size) and keep memory headroom for fragmentation and replication buffers.

Metrics:
- **Hit ratio** per key prefix (a drop after a deploy often means the key format changed).
- p50/p99 cache latency and timeouts.
- Evictions and memory usage.
- Load on the backing store when the hit ratio drops.
- Key count and big keys.

A cache that hides a slow query is technical debt; also fix the query if it would melt the DB on a cold start.''',
 f=['What happens to your database if the cache is empty after a region failover?', 'How would you cache per-user data efficiently?'],
 k=['read much more than written', 'TTL', 'Hit ratio'], h='Cache hot, costly, tolerant data; watch hit ratio and evictions'),
]
