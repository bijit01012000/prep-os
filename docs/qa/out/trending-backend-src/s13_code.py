META = dict(slug='coding-patterns', title='Senior Coding Rounds: Backend-Flavoured Problems', order=130, subgroup='Coding',
  summary='Short practical prompts with the expected approach and complexity: rate limiter, TTL store, topological sort, merging logs, top-K, intervals, union-find and more.',
  tags=['coding', 'dsa', 'java'],
  intro='Senior coding rounds increasingly use practical, backend-flavoured problems (machine-coding or 45-minute prompts) instead of pure puzzles: build a rate limiter, a key-value store with expiry, a dependency resolver, or process logs that do not fit in memory. Interviewers judge clarifying questions, clean thread-safe code, complexity analysis and how you would test and extend it.')
Q = [
dict(q='How do you approach a coding round as a senior engineer?', p=0, d='core', i='flow',
 a='''1. **Clarify** (2–5 min): inputs, sizes, constraints, edge cases, expected output, concurrency needs. Restate the problem with a small example.
2. **Brute force first**, out loud, with its complexity, so there is always a working baseline.
3. **Optimise** by naming the pattern: hashing, two pointers, sliding window, heap, binary search on the answer, BFS/DFS, union-find, dynamic programming.
4. **Code cleanly**: meaningful names, small helper methods, no premature cleverness; mention production concerns (thread safety, input validation) without gold-plating.
5. **Test** by walking through your example and edge cases (empty input, one element, duplicates, very large values, overflow).
6. State **time and space complexity** and how you would extend it (concurrency, distribution, persistence).

Communicating trade-offs throughout matters as much as reaching the optimal solution.''',
 f=['What do you do when you are stuck?', 'How much should you talk while coding?'],
 k=['Clarify', 'Brute force first', 'time and space complexity'], h='Clarify, brute force, optimise, code, test, complexity'),
dict(q='Implement a thread-safe token-bucket rate limiter.', p=0, d='intermediate', i='flow',
 a='''Refill lazily from elapsed time instead of using a timer thread:
```java
final class TokenBucket {
  private final long capacity; private final double refillPerNano;
  private double tokens; private long last = System.nanoTime();
  TokenBucket(long capacity, double perSecond) {
    this.capacity = capacity; this.tokens = capacity; this.refillPerNano = perSecond / 1e9; }
  synchronized boolean tryAcquire() {
    long now = System.nanoTime();
    tokens = Math.min(capacity, tokens + (now - last) * refillPerNano);
    last = now;
    if (tokens >= 1) { tokens -= 1; return true; }
    return false;
  }
}
```
O(1) time and space per bucket. Use `nanoTime` (monotonic), not wall-clock time. For per-user limits, keep buckets in a `ConcurrentHashMap` with `computeIfAbsent` and evict idle ones. For a cluster, move the same logic into a Redis Lua script so all instances share state.''',
 f=['How would you support a cost per request (tokens > 1)?', 'Token bucket vs sliding window log: memory trade-offs?'],
 k=['Refill lazily', 'nanoTime', 'Lua script'], h='Lazy refill from elapsed time; synchronized; Redis for clusters'),
dict(q='Implement an in-memory key-value store with per-key TTL expiry.', p=0, d='intermediate', i='list',
 a='''Design:
- `ConcurrentHashMap<K, Entry<V>>` where `Entry` holds the value and `expiresAt` (from `nanoTime`).
- **Lazy expiry** on read: if `now >= expiresAt`, remove the entry (`map.remove(key, entry)` so a newer value is not deleted) and return empty.
- **Active expiry** so unread keys do not leak memory: a `PriorityQueue`/`DelayQueue` of (expiresAt, key) processed by a background thread, or periodic sampling of random keys as Redis does.
- Updating a key's TTL leaves stale queue entries; when popped, check that the stored entry is still the same object before removing.

Complexity: `get`/`put` O(1) average; queue insert O(log n). Extensions to mention: a max size with LRU eviction (`LinkedHashMap` with access order, guarded by a lock), snapshots for persistence, and metrics for hit ratio and expirations.''',
 f=['How would you add LRU eviction on top?', 'How do you test expiry without sleeping in tests? (inject a clock)'],
 k=['Lazy expiry', 'Active expiry', 'DelayQueue'], h='Map plus expiresAt; lazy check plus background sweep'),
dict(q='Given services and their dependencies, find a valid startup order or report a cycle.', p=0, d='intermediate', i='flow',
 a='''This is **topological sorting** of a directed graph. Kahn's algorithm:
1. Build an adjacency list and **in-degree** count for each node (edge dependency → dependent).
2. Put all nodes with in-degree 0 in a queue.
3. Pop a node, append it to the order, decrement the in-degree of its dependents, and enqueue any that reach 0.
4. If the order contains fewer nodes than the graph, the remaining nodes form a **cycle**.

```java
while (!q.isEmpty()) { var n = q.poll(); order.add(n);
  for (var m : adj.getOrDefault(n, List.of())) if (--indeg.merge(m, 0, Integer::sum) == 0) q.add(m); }
```
Time **O(V + E)**, space O(V + E). To start independent services in parallel, process the queue level by level. To report the actual cycle, run DFS with white/grey/black colouring and record the path when you meet a grey node. Same pattern: build systems, migrations, task schedulers, spreadsheet formulas.''',
 f=['How would you start services in parallel waves?', 'How do you print the cycle path?'],
 k=['topological sorting', 'in-degree', 'O(V + E)'], h='In-degree zero first; leftovers mean a cycle'),
dict(q='Find the top 10 most requested URLs in a 200 GB log file on a machine with 4 GB RAM.', p=1, d='advanced', i='flow',
 a='''If the number of distinct URLs fits in memory, stream the file once with a `HashMap<String, Long>` counter, then keep a **min-heap of size K**: O(N + U log K).

If distinct URLs do not fit:
1. **Partition by hash**: stream the file and write each URL to one of, say, 256 bucket files by `hash(url) % 256`. The same URL always lands in the same bucket.
2. For each bucket, count in memory and keep that bucket's top K.
3. Merge the per-bucket top-K lists with one more heap. This is correct because each URL's full count lives in exactly one bucket.

Complexity: two sequential passes over the data, O(N) time, memory bounded by the largest bucket. At cluster scale, this is a MapReduce or Spark job. For approximate answers on a live stream, use a **Count-Min Sketch** plus a heap, or the Space-Saving algorithm, with tiny memory.''',
 f=['Why does hash partitioning guarantee correctness here?', 'When is an approximate top-K acceptable?'],
 k=['min-heap of size K', 'Partition by hash', 'Count-Min Sketch'], h='Hash-partition to disk, count per bucket, heap-merge'),
dict(q='Merge log files from 50 servers, each already sorted by timestamp, into one sorted stream.', p=1, d='intermediate', i='flow',
 a='''Use a **k-way merge** with a min-heap:
1. Open a reader per file and push the first line of each into a `PriorityQueue` ordered by timestamp (store the timestamp, line and the reader it came from).
2. Repeatedly poll the smallest entry, write it out, and push the next line from the same reader.
3. Stop when the heap is empty.

```java
PriorityQueue<Item> pq = new PriorityQueue<>(Comparator.comparing(Item::ts));
```
Time **O(N log k)** for N total lines and k files; memory O(k), so it works for files of any size because only one line per file is in memory. Use buffered readers for I/O efficiency.

Edge cases: equal timestamps (tie-break by server id for a stable order), malformed lines, slightly out-of-order logs because of clock skew (use a small reorder buffer), and compressed files.''',
 f=['How does this relate to merge sort and external sorting?', 'What if the files are not individually sorted?'],
 k=['k-way merge', 'PriorityQueue', 'O(N log k)'], h='One head per file in a heap; pop smallest, push next'),
dict(q='Implement a hit counter that returns the number of requests in the last 5 minutes.', p=1, d='intermediate', i='compare',
 a='''Options:
- **Queue of timestamps**: append on each hit, drop entries older than 300 s on read. Exact, but memory grows with traffic: O(hits in window).
- **Circular buckets**: 300 one-second buckets, each storing `(second, count)`. On a hit at second `t`, use bucket `t % 300`; if its stored second is not `t`, reset it. To read, sum buckets whose second is within the last 300. **O(1)** memory and O(300) read.

```java
void hit(long t) { int i = (int) (t % 300);
  if (sec[i] != t) { sec[i] = t; cnt[i] = 0; } cnt[i]++; }
```
Thread safety: `AtomicLongArray` with care for the reset, a lock per bucket, or a `LongAdder` per bucket. In production this is a **sliding window** counter; across servers you would keep the buckets in Redis (`INCR` with `EXPIRE` per second key) or use the metrics system.''',
 f=['How do you make the bucket reset race-free?', 'How would you change the granularity to 100 ms?'],
 k=['Queue of timestamps', 'Circular buckets', 'sliding window'], h='Ring of per-second buckets; reset stale ones'),
dict(q='Given meeting or booking intervals, merge overlaps and find the minimum number of rooms needed.', p=0, d='core', i='list',
 a='''**Merge intervals**: sort by start; walk through, extending the current interval while the next start ≤ current end, otherwise emit it. O(n log n).

**Minimum rooms**: the maximum number of intervals active at once.
- Sort starts and ends separately; sweep with two pointers: when the next start is before the next end, a room is needed (count++), otherwise a room frees (count--). Track the maximum.
- Or sort by start and keep a min-heap of end times; if the earliest end ≤ the new start, reuse that room (poll), then push the new end. Heap size at the end is the answer.

Both are **O(n log n)** time and O(n) space.

Clarify inclusivity: does a meeting ending at 10:00 conflict with one starting at 10:00? Backend relevance: slot booking, overlapping reservations and computing peak concurrency from request logs.''',
 f=['How would you check a new booking against existing ones quickly? (TreeMap floor/ceiling)', 'How do you find free slots common to all participants?'],
 k=['sort by start', 'min-heap of end times', 'O(n log n)'], h='Sort by start; heap of ends counts rooms'),
dict(q='Implement a consistent hashing ring with virtual nodes.', p=1, d='intermediate', i='flow',
 a='''Use a sorted map from hash positions to nodes:
```java
final class Ring<N> {
  private final TreeMap<Long, N> ring = new TreeMap<>(); private final int vnodes;
  Ring(int vnodes) { this.vnodes = vnodes; }
  void add(N node)    { for (int i = 0; i < vnodes; i++) ring.put(hash(node + "#" + i), node); }
  void remove(N node) { for (int i = 0; i < vnodes; i++) ring.remove(hash(node + "#" + i)); }
  N nodeFor(String key) {
    var e = ring.ceilingEntry(hash(key));
    return (e != null ? e : ring.firstEntry()).getValue(); // wrap around
  }
}
```
Use a well-distributed hash (Murmur3 or the first 8 bytes of MD5), not `String.hashCode`. **Virtual nodes** (100–200 per server) even out the load and spread a removed node's keys across many servers.

Lookup O(log V) for V virtual nodes. Adding or removing a node moves only about **1/N of the keys**. Use `ConcurrentSkipListMap` or copy-on-write for concurrent membership changes.''',
 f=['How do you give a bigger server more load? (more vnodes)', 'How do you find replicas for a key?'],
 k=['ceilingEntry', 'Virtual nodes', '1/N of the keys'], h='TreeMap ring; ceiling lookup; vnodes smooth load'),
dict(q='Write a reusable helper that retries an operation with exponential back-off and jitter.', p=1, d='intermediate', i='flow',
 a='''```java
static <T> T retry(Callable<T> op, int maxAttempts, Duration base, Duration cap,
                   Predicate<Exception> retryable) throws Exception {
  for (int attempt = 1; ; attempt++) {
    try { return op.call(); }
    catch (Exception e) {
      if (attempt >= maxAttempts || !retryable.test(e)) throw e;
      long exp = Math.min(cap.toMillis(), base.toMillis() << (attempt - 1));
      Thread.sleep(ThreadLocalRandom.current().nextLong(exp + 1)); // full jitter
    }
  }
}
```
Points interviewers look for:
- A **retryable predicate** so validation errors are not retried.
- **Full jitter** (random between 0 and the exponential delay) to avoid synchronised retries.
- A cap on the delay and on attempts, and ideally an overall deadline.
- Handle `InterruptedException` correctly (it propagates here).
- Production code would use Resilience4j or Spring's `@Retryable` and record metrics per attempt.''',
 f=['Why is full jitter better than adding a small random offset?', 'How would you make this non-blocking with CompletableFuture?'],
 k=['retryable predicate', 'Full jitter', 'cap'], h='Loop, classify, exponential capped delay with full jitter'),
dict(q='Find transactions from the same card with the same amount within 10 minutes of each other.', p=1, d='intermediate', i='flow',
 a='''Group, then sort within groups:
1. **Group** transactions by `(cardId, amount)` with a `HashMap`.
2. Within each group, **sort by timestamp**.
3. Slide through adjacent pairs (or a two-pointer window): if `t[j] - t[i] <= 10 minutes`, flag them as suspected duplicates.

Time **O(n log n)** for sorting, O(n) extra space.

Streaming version (real-time fraud check): keep, per `(card, amount)` key, the timestamps of the last 10 minutes in a deque or in Redis with a TTL; on each new transaction, evict old entries and check whether any remain.

Clarify: exact amount or within a tolerance? Same merchant required? How should time zones and out-of-order events be handled? Discussing these questions is part of the evaluation.''',
 f=['How would you handle amounts that differ by a few paise?', 'How do you scale the streaming version across many servers?'],
 k=['Group', 'sort by timestamp', 'O(n log n)'], h='Group by card and amount, sort by time, check the gap'),
dict(q='Find the cheapest delivery route between two locations in a weighted road graph.', p=2, d='intermediate', i='flow',
 a='''With non-negative weights, use **Dijkstra's algorithm**:
1. `dist[source] = 0`, all others infinity; push `(0, source)` into a min-heap.
2. Pop the closest node; skip it if the popped distance is stale (greater than `dist[node]`).
3. Relax each edge: if `dist[u] + w < dist[v]`, update and push `(newDist, v)`.
4. Stop early when the target is popped; keep a `parent` map to rebuild the path.

Complexity **O((V + E) log V)** with a binary heap.

Variants to mention: negative weights need Bellman-Ford; unweighted graphs need plain BFS; **A\\*** with a straight-line-distance heuristic is much faster on maps. Real routing engines precompute (contraction hierarchies) and include live traffic. For "at most k stops" constraints, use BFS by levels or Bellman-Ford limited to k iterations.''',
 f=['Why does Dijkstra fail with negative edges?', 'How does A* choose an admissible heuristic?'],
 k=["Dijkstra's algorithm", 'O((V + E) log V)', 'Bellman-Ford'], h='Min-heap of distances; relax edges; stop at target'),
dict(q='Group user accounts that share any email or phone number (to detect duplicate or linked accounts).', p=1, d='advanced', i='flow',
 a='''Use **union-find** (disjoint set union):
1. Give each account an index. Keep a map from each identifier (email or phone) to the first account index that used it.
2. For each account and each identifier: if the identifier was seen before, `union(current, firstOwner)`; otherwise record it.
3. Group accounts by `find(i)`.

```java
int find(int x) { return parent[x] == x ? x : (parent[x] = find(parent[x])); } // path compression
void union(int a, int b) { a = find(a); b = find(b); if (a != b) { if (rank[a] < rank[b]) { int t = a; a = b; b = t; } parent[b] = a; if (rank[a] == rank[b]) rank[a]++; } }
```
With path compression and union by rank, operations are nearly O(1) (inverse Ackermann), so total time is about **O(N × identifiers)**.

Alternative: build a graph and run BFS/DFS for connected components. At very large scale, run connected components in Spark or a graph database. Normalise identifiers first (lowercase emails, E.164 phone format).''',
 f=['Why normalise identifiers before grouping?', 'How would you do this incrementally as new accounts arrive?'],
 k=['union-find', 'path compression', 'connected components'], h='Union accounts sharing an identifier; group by root'),
dict(q='Implement a scheduler that runs tasks at a given future time.', p=1, d='advanced', i='list',
 a='''Single process:
- A **`DelayQueue`** or a `PriorityQueue` ordered by run time, guarded by a lock with a `Condition`: the worker waits until the earliest task's time (`awaitNanos`), and is signalled when a new, earlier task arrives.
- Hand due tasks to a separate executor so a slow task does not delay others.
- `ScheduledThreadPoolExecutor` already implements this; say you would use it in practice.

Points to discuss:
- Cancellation (keep a handle or mark the task cancelled and skip it when it comes due).
- Use a monotonic clock (`nanoTime`) for delays.
- Recurring tasks: fixed rate vs fixed delay.

Distributed and durable version: store tasks in a database table indexed by `run_at`; workers claim due rows with `SELECT ... FOR UPDATE SKIP LOCKED` (or use Redis sorted sets scored by time), execute idempotently, and record status. Timing wheels are used when there are millions of timers (Kafka, Netty).''',
 f=['How do you avoid two workers running the same task?', 'What is a hierarchical timing wheel?'],
 k=['`DelayQueue`', 'ScheduledThreadPoolExecutor', 'SKIP LOCKED'], h='Heap by run time, wait until due; SKIP LOCKED when distributed'),
dict(q='Pick a uniform random sample of k log lines from a stream of unknown length.', p=2, d='intermediate', i='flow',
 a='''Use **reservoir sampling** (Algorithm R):
1. Put the first k items in the reservoir.
2. For the i-th item (1-based, i > k), draw a random integer `j` in [1, i]. If `j <= k`, replace `reservoir[j-1]` with the item.

```java
for (long i = 1; it.hasNext(); i++) { var x = it.next();
  if (i <= k) res.add(x);
  else { long j = ThreadLocalRandom.current().nextLong(i) + 1; if (j <= k) res.set((int) (j - 1), x); } }
```
Every item ends up in the sample with probability **k / n**, with one pass, O(k) memory, and without knowing n in advance.

Uses: sampling requests for debugging or tracing, quality checks on large datasets, picking examples from logs. For distributed streams, take a weighted sample per partition (or assign each item a random key and keep the k smallest keys), which merges correctly.''',
 f=['Prove why each item has probability k/n.', 'How would you sample from several partitions and merge?'],
 k=['reservoir sampling', 'k / n', 'one pass'], h='Keep first k; replace with probability k over i'),
dict(q='What is the minimum capacity needed to process N jobs within D hours, given jobs must be processed in order?', p=2, d='advanced', i='flow',
 a='''This is **binary search on the answer** (same shape as the "ship packages within D days" problem).
1. The answer lies between `max(job)` (must fit the largest job) and `sum(jobs)` (everything in one hour).
2. For a candidate capacity `c`, a greedy check walks through the jobs in order, filling each hour up to `c`, and counts the hours needed. Feasibility is **monotonic**: if `c` works, any larger capacity works.
3. Binary search for the smallest feasible `c`.

```java
long lo = max, hi = sum;
while (lo < hi) { long mid = (lo + hi) >>> 1; if (hoursNeeded(mid) <= D) hi = mid; else lo = mid + 1; }
```
Time **O(n log(sum))**, space O(1).

The pattern applies to many sizing questions: minimum number of workers for a deadline, smallest rate limit that keeps a queue below a threshold, minimum shard count for a load.''',
 f=['How do you recognise when binary search on the answer applies?', 'What if jobs can be reordered?'],
 k=['binary search on the answer', 'monotonic', 'O(n log(sum))'], h='Answer range, greedy feasibility, binary search'),
]
