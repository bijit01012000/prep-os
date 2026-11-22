META = dict(slug='java-concurrency', title='Java Concurrency & Virtual Threads', order=20, subgroup='Java & JVM',
  summary='Virtual threads, the memory model, locks, executors, CompletableFuture and the concurrency bugs seniors are asked to spot.',
  tags=['java', 'concurrency', 'virtual-threads'],
  intro='Concurrency is where senior Java interviews go deep fast. Once you mention virtual threads, expect follow-ups on carriers, pinning, ThreadLocal and when not to use them, then the classics: happens-before, lock choice, pool sizing, CompletableFuture composition and deadlock diagnosis. Interviewers often show a short snippet and ask you to find the race.')
Q = [
dict(q='How do virtual threads work, and when should you not use them?', p=0, d='intermediate', i='compare',
 a='''A **virtual thread** is a lightweight thread managed by the JVM. Many virtual threads are multiplexed onto a small pool of **carrier** (platform) threads, a ForkJoinPool sized to CPU count. When a virtual thread blocks on I/O, the JVM unmounts it and saves its stack on the heap, freeing the carrier for other work.

Result: you can run a thread per request with millions of threads, writing simple blocking code (JDBC, HTTP clients) that scales like async code.

Do not expect gains when:
- Work is **CPU-bound**: there are still only N cores.
- The real bottleneck is a pooled resource (a 20-connection DB pool still allows 20 queries).
- Code relies on pooled-thread tricks (heavy ThreadLocal caches).

Never pool virtual threads; create one per task and limit concurrency with a `Semaphore`.''',
 f=['How do you enable virtual threads in Spring Boot?', 'Why is pooling virtual threads an anti-pattern?'],
 k=['carrier', 'CPU-bound', 'Semaphore'], h='Cheap blocking threads on few carriers; not for CPU work'),
dict(q='What is virtual-thread pinning, and what changed in JDK 24?', p=1, d='advanced', i='warn',
 a='''A virtual thread is **pinned** when it cannot unmount from its carrier while blocked, so it holds an OS thread like a platform thread would. With enough pinned threads, the carrier pool is exhausted and throughput collapses.

Causes:
- Up to JDK 23, blocking inside a **`synchronized`** block or method pinned the carrier. The usual advice was to switch hot paths to `ReentrantLock`.
- Since **JDK 24** (JEP 491) virtual threads can acquire, hold and release monitors without pinning, so `synchronized` is fine again on 24+.
- Still pinning: blocking inside **native code / JNI** frames, and some class-initialisation paths.

Diagnose with JFR's `jdk.VirtualThreadPinned` event. If you are on Java 21, check drivers and libraries (older JDBC drivers used `synchronized` heavily).''',
 f=['Why does a pinned virtual thread hurt more than a blocked platform thread?', 'Which JFR event shows pinning?'],
 k=['pinned', 'JDK 24', 'synchronized'], h='Pinned = stuck on carrier; JDK 24 fixed synchronized'),
dict(q='Explain the Java Memory Model and happens-before. Why does double-checked locking need volatile?', p=0, d='advanced', i='flow',
 a='''Without synchronisation, the compiler and CPU may **reorder** instructions and threads may see stale cached values. The JMM defines **happens-before** edges that guarantee visibility and ordering, for example:
- Unlocking a monitor happens-before every later lock of it.
- A write to a `volatile` field happens-before every later read of it.
- `Thread.start()` and `join()`, and completion of a `Future`, create edges.

In double-checked locking, `instance = new Singleton()` can be reordered so the reference is published **before** the constructor finishes. Another thread then sees a non-null but half-built object. Declaring the field `volatile` forbids that reordering.

Simpler alternatives: the holder-class idiom or an `enum` singleton.''',
 f=['Does volatile make count++ atomic?', 'What guarantee do final fields give?'],
 k=['happens-before', 'reorder', 'volatile'], h='Edges guarantee visibility; volatile stops half-built publish'),
dict(q='synchronized, ReentrantLock, ReadWriteLock or StampedLock: how do you choose?', p=0, d='intermediate', i='compare',
 a='''- **`synchronized`**: simplest, block-scoped, cannot forget to unlock. Fine as a default, and virtual-thread friendly since JDK 24.
- **`ReentrantLock`**: adds `tryLock` with timeout, interruptible locking, fairness, and multiple `Condition`s. Always unlock in `finally`.
- **`ReentrantReadWriteLock`**: many concurrent readers or one writer. Worth it only for read-heavy data with non-trivial read sections; writers can starve.
- **`StampedLock`**: adds optimistic reads (`tryOptimisticRead` + `validate`) for very hot read paths; not reentrant, no conditions, easy to misuse.

Before choosing any lock, ask whether you can avoid shared mutable state: immutable snapshots, `ConcurrentHashMap.compute`, atomics, or confining state to one thread.''',
 f=['What does lock fairness cost?', 'Show how to avoid deadlock using tryLock.'],
 k=['tryLock', 'StampedLock', 'optimistic reads'], h='synchronized default; ReentrantLock for tryLock; Stamped for hot reads'),
dict(q='How do you configure and size a ThreadPoolExecutor?', p=0, d='intermediate', i='number',
 a='''Key parameters: `corePoolSize`, `maximumPoolSize`, `keepAliveTime`, the **work queue** and the **rejection policy**.

Gotcha: threads beyond core are created only when the queue is full, so with an unbounded `LinkedBlockingQueue` the pool never grows and the queue can eat the heap. Prefer a **bounded queue**.

Sizing:
- CPU-bound: about N cores (N+1).
- I/O-bound: N × (1 + wait time / compute time), or use **Little's law**: threads ≈ throughput × latency (100 req/s × 0.2 s = 20).

Rejection policies: `AbortPolicy` (fail fast), `CallerRunsPolicy` (natural back-pressure), discard variants. Name your threads, expose queue depth and active count as metrics, and never use `Executors.newCachedThreadPool` for unbounded external input.''',
 f=['Why is Executors.newFixedThreadPool risky under overload?', 'How do virtual threads change pool sizing?'],
 k=['bounded queue', "Little's law", 'CallerRunsPolicy'], h='Bounded queue, Little law sizing, explicit rejection'),
dict(q='CompletableFuture: what is the difference between thenApply and thenCompose, and what are the common pitfalls?', p=1, d='intermediate', i='compare',
 a='''- **`thenApply(fn)`** maps the result synchronously: `T -> U`.
- **`thenCompose(fn)`** flat-maps when the function itself returns a future: `T -> CompletableFuture<U>`, avoiding `CompletableFuture<CompletableFuture<U>>`.
- **`thenCombine`** joins two independent futures; `allOf` waits for many.

Pitfalls:
- `supplyAsync` without an executor uses the **common ForkJoinPool**; blocking I/O there starves the whole JVM. Pass a dedicated executor.
- Exceptions are wrapped in `CompletionException`; handle with `exceptionally`, `handle` or `whenComplete`, or failures vanish silently.
- Calling `join()`/`get()` on request threads defeats the purpose.
- Add deadlines with `orTimeout` / `completeOnTimeout`.
- Context like MDC or security does not propagate automatically.''',
 f=['How do you cancel the remaining futures when one fails?', 'What does the Async suffix change, e.g. thenApplyAsync?'],
 k=['thenCompose', 'common ForkJoinPool', 'orTimeout'], h='Apply maps, compose flattens; own executor, own timeout'),
dict(q='How does ConcurrentHashMap achieve thread safety, and how do you do atomic compound updates on it?', p=1, d='intermediate', i='list',
 a='''Since Java 8, `ConcurrentHashMap` uses **CAS** to insert into empty buckets and locks only the **single bucket head** for updates, so writers to different buckets do not block each other. Reads are lock-free. Like `HashMap`, long bins become trees. Null keys and values are not allowed (null would be ambiguous with "absent").

A common bug is check-then-act:
```java
if (!map.containsKey(k)) map.put(k, load(k)); // race
```
Use the atomic methods instead:
- `computeIfAbsent(k, this::load)`
- `merge(word, 1, Integer::sum)` for counters
- `compute` for read-modify-write

Keep the remapping function short and free of side effects; it runs while the bin is locked and must not touch the same map.''',
 f=['Why can size() be only approximate under concurrent updates?', 'What happens if computeIfAbsent recursively updates the same map?'],
 k=['CAS', 'computeIfAbsent', 'merge'], h='Per-bin locks; use compute and merge, not check-then-act'),
dict(q='How do deadlocks happen, how do you detect them, and how do you prevent them?', p=1, d='core', i='flow',
 a='''Deadlock needs four conditions together: mutual exclusion, hold-and-wait, no preemption and **circular wait**. Typical case: thread A locks account 1 then 2, thread B locks 2 then 1.

Detect:
- `jcmd <pid> Thread.print` or `jstack` prints "Found one Java-level deadlock" with the cycle.
- `ThreadMXBean.findDeadlockedThreads()` for a health check.
- In databases, the engine detects the cycle and aborts one transaction.

Prevent:
- **Global lock ordering** (e.g. always lock the lower account id first).
- `tryLock` with timeout and back off.
- Hold locks briefly and never call unknown code (callbacks, remote calls) while holding one.
- Prefer one coarser lock or lock-free designs where contention is low.''',
 f=['What is the difference between deadlock and livelock?', 'How would you avoid deadlock when transferring money between two accounts?'],
 k=['circular wait', 'lock ordering', 'Thread.print'], h='Break the circle: order locks, time out, hold briefly'),
dict(q='How does CAS work, what is the ABA problem, and when is LongAdder better than AtomicLong?', p=1, d='advanced', i='compare',
 a='''**Compare-and-swap** atomically sets a value only if it still equals the expected value; `AtomicLong.incrementAndGet` loops on CAS until it wins. It is lock-free, but under heavy contention threads keep retrying.

**ABA**: a thread reads A, others change it to B and back to A, and the CAS succeeds although the state changed in between. It matters for lock-free structures that reuse nodes; fix it with a version stamp (`AtomicStampedReference`).

**`LongAdder`** spreads updates across per-thread cells and sums them on read. It is much faster for write-heavy counters (metrics, hit counts), but `sum()` is not an atomic snapshot. Use `AtomicLong` when you need an exact value for decisions such as sequence numbers.''',
 f=['How do Java atomics map to CPU instructions?', 'Why is LongAdder.sum() not linearizable?'],
 k=['Compare-and-swap', 'ABA', 'LongAdder'], h='CAS retries; ABA needs stamps; LongAdder for hot counters'),
dict(q='What are structured concurrency and scoped values, and why do they matter with virtual threads?', p=2, d='advanced', i='flow',
 a='''**Structured concurrency** (`StructuredTaskScope`, still a preview API in JDK 25) treats a group of subtasks as one unit with a lexical scope: you fork tasks, join them, and when the scope closes every subtask has finished. If one fails, the others are **cancelled** automatically, and thread dumps show the parent-child tree. It replaces ad-hoc `CompletableFuture` fan-out where failed calls leave orphaned work behind.

**Scoped values** (`ScopedValue`, final in JDK 25) carry immutable context such as a request id or tenant for a bounded scope and are inherited by forked subtasks. Compared with `ThreadLocal`, they cannot be mutated, have a clear lifetime, cannot leak across pooled tasks and are cheap with millions of virtual threads.''',
 f=['How would you fan out three downstream calls with a shared deadline?', 'Why are ThreadLocals expensive with millions of virtual threads?'],
 k=['StructuredTaskScope', 'cancelled', 'ScopedValue'], h='Scope owns subtasks; scoped values replace ThreadLocal'),
dict(q='What problems does ThreadLocal cause in thread pools, and how do you propagate request context like MDC?', p=1, d='intermediate', i='warn',
 a='''Pooled threads live forever, so a `ThreadLocal` set during one request survives into the next request on that thread unless removed. That causes **data leaking between users** (security context, tenant id) and memory leaks of large values.

Rules:
- Always `remove()` in a `finally` block or in a filter/interceptor that wraps the request.
- Do not cache expensive objects per thread when using virtual threads; there may be millions of them.

Context does not cross thread boundaries on its own. When you hand work to an executor or `CompletableFuture`, capture and restore it with a task decorator (Spring `TaskDecorator`), Micrometer **context propagation**, or use OpenTelemetry's context, so logs keep the trace id and MDC fields.''',
 f=['How does Spring Security store the SecurityContext per request?', 'How does Reactor carry context without ThreadLocal?'],
 k=['remove()', 'data leaking between users', 'context propagation'], h='Set, use, remove in finally; propagate explicitly'),
dict(q='CountDownLatch, CyclicBarrier, Semaphore and Phaser: when do you use each?', p=1, d='core', i='compare',
 a='''- **`CountDownLatch`**: one-shot gate. Threads wait until a count reaches zero, e.g. the main thread waits for N workers to finish warming caches. Cannot be reset.
- **`CyclicBarrier`**: a fixed group of threads waits for each other at a point, then all proceed; reusable for repeated rounds (simulations, phased computation).
- **`Semaphore`**: limits how many threads use a resource at once, e.g. at most 10 concurrent calls to a fragile downstream. The natural way to cap concurrency with virtual threads.
- **`Phaser`**: a flexible, reusable barrier where parties can register and deregister dynamically across phases.

In application code the Semaphore is the one you will use most; latches show up in tests and startup coordination.''',
 f=['How would you use a Semaphore to protect a third-party API?', 'What happens to a CyclicBarrier if one thread is interrupted?'],
 k=['CountDownLatch', 'CyclicBarrier', 'Semaphore'], h='Latch once, barrier repeat, semaphore limits, phaser flexes'),
dict(q='Implement a producer-consumer pipeline. How do you handle back-pressure and shutdown?', p=1, d='intermediate', i='flow',
 a='''Use a **bounded `BlockingQueue`** between producers and consumers:
```java
BlockingQueue<Job> q = new ArrayBlockingQueue<>(1000);
// producer
if (!q.offer(job, 100, MILLISECONDS)) reject(job); // back-pressure
// consumer
while (running) { Job j = q.poll(1, SECONDS); if (j != null) handle(j); }
```
The bound is the back-pressure: when consumers fall behind, producers block or are rejected instead of exhausting memory.

For shutdown, stop producers first, then either send a **poison pill** per consumer or set a flag and drain the queue, and finally `awaitTermination` with a timeout. Handle `InterruptedException` by restoring the interrupt flag. In production you would often use an executor with a bounded queue, or a broker like Kafka when work must survive restarts.''',
 f=['How does a poison pill work with multiple consumers?', 'Why is LinkedBlockingQueue without a capacity dangerous here?'],
 k=['bounded `BlockingQueue`', 'back-pressure', 'poison pill'], h='Bounded queue is back-pressure; pill to stop'),
dict(q='How does thread interruption work, and how should code respond to InterruptedException?', p=1, d='intermediate', i='warn',
 a='''Interruption is cooperative. `thread.interrupt()` only sets a flag; blocking methods such as `sleep`, `wait`, `join`, and `BlockingQueue.take` notice it and throw `InterruptedException`, clearing the flag.

Correct handling:
- Propagate it (declare `throws InterruptedException`), or
- If you cannot rethrow, **restore the flag** with `Thread.currentThread().interrupt()` and exit the loop.

Never swallow it with an empty catch: executors use interruption for `shutdownNow()` and `Future.cancel(true)`, so swallowing makes tasks impossible to stop and hangs graceful shutdown.

Long CPU loops should check `Thread.interrupted()` periodically. Socket I/O on classic streams ignores interruption, which is one reason to always set read timeouts.''',
 f=['How does Future.cancel(true) stop a running task?', 'Do virtual threads respond to interruption differently?'],
 k=['cooperative', 'restore the flag', 'shutdownNow()'], h='Interrupt is a flag; rethrow or restore, never swallow'),
dict(q='What is false sharing, and how do you avoid it?', p=2, d='advanced', i='warn',
 a='''CPU caches move data in **cache lines** (usually 64 bytes). If two threads repeatedly write different variables that sit on the same line, each write invalidates the other core's copy, so the line bounces between cores. Performance falls sharply although the threads never touch the same variable.

Typical victims: per-thread counters stored in an array, or adjacent hot fields in one object.

Fixes:
- Pad or separate hot fields so each sits on its own line; the JDK uses `@jdk.internal.vm.annotation.Contended` internally (in `LongAdder` cells, `Thread` fields).
- Use per-thread accumulation and merge at the end.
- Prefer `LongAdder`, which already avoids the problem.

Measure with a JMH benchmark and hardware counters before padding.''',
 f=['Why is @Contended not usable by default in application code?', 'How does LongAdder avoid contention?'],
 k=['cache lines', '@jdk.internal.vm.annotation.Contended', 'LongAdder'], h='Different variables, same 64-byte line, ping-pong'),
dict(q='Spot the bug: a lazily initialised field shared by many request threads. How would you make a class thread-safe?', p=0, d='core', i='list',
 a='''Typical buggy code:
```java
private Map<String, Rate> rates;
Map<String, Rate> rates() { if (rates == null) rates = load(); return rates; }
```
Two threads can both see null and load twice, and without a happens-before edge a thread can see a partially built map.

Ways to make a class thread-safe, from best to last resort:
1. **Immutability**: final fields, copy on construction, publish new snapshots (`volatile` reference to an immutable map).
2. **Confinement**: keep state local to a thread or a single-threaded actor/event loop.
3. **Thread-safe building blocks**: `ConcurrentHashMap`, atomics, `computeIfAbsent`.
4. **Locking**: guard every access to the same state with the same lock, and document it.

Here, a holder class or `volatile` with double-checked locking fixes it.''',
 f=['Why is publishing a mutable HashMap through a volatile field still unsafe if it is modified later?', 'How do you test for race conditions?'],
 k=['Immutability', 'Confinement', 'happens-before'], h='Immutable, confined, concurrent building blocks, then locks'),
dict(q='What are livelock and starvation, and how do fairness settings affect them?', p=2, d='intermediate', i='compare',
 a='''- **Livelock**: threads keep reacting to each other and retrying but make no progress, e.g. two threads that both release and retry a lock at the same rhythm. Fix with randomised back-off (jitter).
- **Starvation**: a thread never gets the resource because others always win, e.g. writers waiting forever behind a stream of readers on a read-write lock, or low-priority tasks behind a hot queue.

**Fair locks** (`new ReentrantLock(true)`) grant the lock in arrival order, preventing starvation but lowering throughput noticeably because they forbid barging. Most systems use unfair locks and fix starvation structurally: separate pools or queues per priority, bounded work per task, and timeouts.

The same ideas apply to distributed retries: synchronised retries create retry storms.''',
 f=['How does jitter prevent livelock in retries?', 'Why are unfair locks faster?'],
 k=['Livelock', 'Starvation', 'Fair locks'], h='Livelock busy no progress; starvation never wins; jitter and fairness'),
]
