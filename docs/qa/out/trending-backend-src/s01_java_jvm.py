META = dict(slug='java-jvm', title='Java & JVM Internals (Java 21–25)', order=10, subgroup='Java & JVM',
  summary='GC choice and tuning, memory leaks, JIT, class loading and the modern Java 21–25 language features interviewers now expect.',
  tags=['java', 'jvm', 'gc'],
  intro='Senior Java rounds in 2026 assume Java 21 or 25 LTS. Expect questions on how the JVM actually runs your code (heap layout, GC algorithms, JIT warm-up), how you debug memory and CPU problems in production, and whether you use records, sealed types and pattern matching where they fit. Interviewers reward answers that start from measurement (GC logs, JFR, heap dumps) rather than flag lists.')
Q = [
dict(q='Walk me through the JVM memory areas and what each kind of OutOfMemoryError tells you.', p=0, d='core', i='list',
 a='''- **Heap** (young + old generations): objects. `OutOfMemoryError: Java heap space` means live data exceeds `-Xmx` or a leak keeps objects reachable.
- **Metaspace** (native memory): class metadata. `OutOfMemoryError: Metaspace` usually means a classloader leak or runaway dynamic proxies/codegen.
- **Thread stacks**: one per platform thread; deep recursion gives `StackOverflowError`, too many threads gives `unable to create native thread`.
- **Code cache**: JIT-compiled code; when full, compilation stops and throughput drops silently.
- **Direct/off-heap buffers**: NIO and Netty; `Direct buffer memory` errors are capped by `-XX:MaxDirectMemorySize`.

In containers the process RSS is the sum of all of these, so a pod can be OOMKilled by the kernel while the heap itself looks healthy.''',
 f=['Why can a pod be OOMKilled without any Java OutOfMemoryError?', 'What lives in Metaspace that used to live in PermGen?'],
 k=['Metaspace', 'Code cache', 'OOMKilled'], h='Heap, Meta, Stack, Code, Direct: five places memory hides'),
dict(q='G1, ZGC, Parallel, Shenandoah: how do you pick a garbage collector for a backend service in 2026?', p=0, d='intermediate', i='compare',
 a='''Start from the goal, not the flag:
- **G1** (default): balanced throughput and pause goals (`MaxGCPauseMillis`, default 200 ms). Right for most Spring Boot services with heaps of a few GB.
- **Generational ZGC**: sub-millisecond pauses largely independent of heap size; generational mode is the only mode since JDK 24. Choose it for latency-sensitive APIs or very large heaps, accepting some extra CPU and memory headroom.
- **Parallel GC**: maximum throughput, long stop-the-world pauses; good for batch jobs.
- **Shenandoah**: concurrent compaction like ZGC (generational mode is a product feature in JDK 25), common on Red Hat builds.
- **Serial**: tiny containers with one CPU.

Then validate with GC logs and p99 latency under realistic load; GC choice rarely fixes a high allocation rate.''',
 f=['What does a concurrent collector cost you in exchange for short pauses?', 'Which GC does the JVM pick automatically in a 1-CPU container?'],
 k=['Generational ZGC', 'Parallel GC', 'allocation rate'], h='G1 default, ZGC for latency, Parallel for batch'),
dict(q='A service has long GC pauses. How do you tune it?', p=1, d='advanced', i='flow',
 a='''1. **Measure first**: enable `-Xlog:gc*:file=gc.log` and look at pause times, frequency, promotion rate, and whether pauses are young, mixed or full GCs.
2. **Fix sizing**: set `-Xms` equal to `-Xmx` (or `MaxRAMPercentage` in containers) so the heap does not resize; make sure live data is well below the heap.
3. **Look for full GCs**: usually caused by humongous objects (G1 regions), metaspace growth, explicit `System.gc()`, or evacuation failure from a too-full old gen.
4. **Reduce allocation**: use JFR allocation profiling to find hot allocation sites (logging, boxing, large byte arrays, JSON).
5. **Only then** adjust collector settings (pause target, region size) or switch to ZGC.

Change one thing at a time and compare p99 latency, not just average pause.''',
 f=['What is a humongous allocation in G1?', 'How would you prove GC is the cause of the latency and not something else?'],
 k=['Measure first', 'humongous objects', 'JFR'], h='Logs, size, full GCs, allocation, then flags'),
dict(q='How do you find a memory leak in a production Java service?', p=0, d='intermediate', i='flow',
 a='''1. Confirm it is a leak: heap usage **after** full GC keeps rising over hours (GC logs or Micrometer `jvm.memory.used` after GC).
2. Capture evidence: `jcmd <pid> GC.class_histogram` twice, minutes apart, and diff; or take a heap dump with `jcmd <pid> GC.heap_dump` (also set `-XX:+HeapDumpOnOutOfMemoryError`).
3. Analyse in Eclipse MAT or similar: the **dominator tree** and paths to GC roots show who keeps the objects alive.
4. Usual culprits: static maps or caches without bounds or eviction, `ThreadLocal` values in pooled threads, listeners never removed, unclosed resources, classloader leaks on redeploy.

Fix with bounded caches (Caffeine with size/TTL), `remove()` in `finally` for ThreadLocals, and add a heap-after-GC alert so it is caught early.''',
 f=['Why is a heap dump risky on a large production heap?', 'How can ThreadLocal leak memory in a thread pool?'],
 k=['dominator tree', 'ThreadLocal', 'heap dump'], h='Rising after-GC floor, then dump, dominator tree, GC roots'),
dict(q='Explain how the JIT compiler works and why Java services need warm-up.', p=1, d='intermediate', i='flow',
 a='''Bytecode starts in the **interpreter**. Methods that get hot are compiled by **C1** (fast compile, light optimisation, collects profiles) and later by **C2** (aggressive optimisation using those profiles) — this is tiered compilation.

C2 uses the observed profile for **inlining**, escape analysis, loop unrolling and devirtualisation. If an assumption breaks (a new subclass appears, a branch thought dead is taken) the JVM **deoptimises** back to the interpreter and recompiles.

So a freshly started pod is slow for its first seconds or minutes of traffic. Mitigations: warm-up traffic before readiness, gradual traffic ramp in the load balancer, CDS/AOT cache to cut startup, and avoiding megamorphic call sites in hot paths.''',
 f=['What is a megamorphic call site?', 'How does the JDK 25 AOT cache help warm-up?'],
 k=['C1', 'C2', 'deoptimises'], h='Interpret, C1 profiles, C2 optimises, deopt on surprise'),
dict(q='Describe class loading in the JVM and how classloader leaks happen.', p=2, d='advanced', i='flow',
 a='''Loading has three phases: **loading** (find bytes, create the `Class`), **linking** (verify, prepare static fields, resolve references) and **initialization** (run static initialisers, once, thread-safely).

Loaders follow **parent delegation**: application loader asks the platform loader, which asks the bootstrap loader, so core classes cannot be replaced. Containers and plugin systems use child-first loaders to isolate apps.

A **classloader leak** happens when something long-lived (a JDK static, a thread, a JDBC driver registry, a ThreadLocal) holds a reference to a class from a redeployable app. That pins the whole loader and every class it loaded, so Metaspace grows on each redeploy until `OutOfMemoryError: Metaspace`.''',
 f=['Why is static initialization thread-safe?', 'How do frameworks like Spring Boot DevTools use separate classloaders?'],
 k=['parent delegation', 'classloader leak', 'Metaspace'], h='Load, link, init; parent first; pinned loader leaks Metaspace'),
dict(q='What do Java records give you, and where should you not use them?', p=0, d='core', i='list',
 a='''A record is a transparent, shallowly immutable data carrier: `record Money(BigDecimal amount, String currency) {}` gives a canonical constructor, accessors, `equals`, `hashCode` and `toString`.

Good uses: DTOs, API request/response bodies, value objects, map keys, results of queries, messages in events.

Add validation in a **compact constructor**:
```java
record Money(BigDecimal amount, String currency) {
  Money { Objects.requireNonNull(currency); if (amount.signum() < 0) throw new IllegalArgumentException(); }
}
```
Limits: fields are final, no extending other classes, and immutability is shallow (a `List` component must be copied with `List.copyOf`). Do not use records as **JPA entities** — entities need a no-arg constructor, mutable state and proxies.''',
 f=['How do record patterns work in a switch?', 'Can a record implement an interface?'],
 k=['compact constructor', 'JPA entities', 'shallowly immutable'], h='Data carrier: validate in compact constructor, never an entity'),
dict(q='How do sealed interfaces and pattern matching for switch change how you model a domain?', p=1, d='intermediate', i='compare',
 a='''A **sealed** interface lists its only permitted implementations, so the compiler knows the full set. Combined with records and **pattern matching for switch** (final in Java 21), you get algebraic data types:
```java
sealed interface PaymentResult permits Success, Declined, Pending {}
record Success(String txnId) implements PaymentResult {}
record Declined(String reason) implements PaymentResult {}
record Pending(Instant retryAt) implements PaymentResult {}

String msg = switch (result) {
  case Success s -> "ok " + s.txnId();
  case Declined(var reason) -> "declined: " + reason;
  case Pending p -> "retry at " + p.retryAt();
};
```
The switch is **exhaustive** with no `default`, so adding a new subtype breaks compilation everywhere it is not handled. This replaces visitor boilerplate and error-prone `instanceof` chains, and makes illegal states unrepresentable.''',
 f=['What happens at runtime if a new permitted subtype appears in a separately compiled jar?', 'When would you still prefer polymorphic methods over a switch?'],
 k=['sealed', 'exhaustive', 'algebraic data types'], h='Sealed set + records + exhaustive switch = ADTs'),
dict(q='Which Java 21–25 features actually matter for backend engineers?', p=0, d='core', i='list',
 a='''- **Virtual threads** (21), and since JDK 24 they no longer pin their carrier inside `synchronized`.
- **Pattern matching for switch and record patterns** (21) for cleaner domain logic.
- **Sequenced collections** (21): `getFirst()`, `getLast()`, `reversed()` on lists, deques and linked sets/maps.
- **Generational ZGC** (21, the only ZGC mode from 24).
- **Stream gatherers** (24) for custom intermediate operations such as windowing.
- **Scoped values** (final in 25), a safer, cheaper alternative to ThreadLocal for request context.
- **Structured concurrency** (still preview in 25) for fan-out with clean cancellation.
- **Compact object headers** (product in 25) that shrink every object and the heap.
- **AOT cache** (24–25, Project Leyden) for faster startup and warm-up.
- Flexible constructor bodies and module import declarations (25).''',
 f=['Why did string templates get withdrawn?', 'What would you need to change to move a Spring Boot 3 app from Java 17 to 25?'],
 k=['Virtual threads', 'Scoped values', 'Compact object headers'], h='Threads, patterns, sequenced, ZGC, gatherers, scoped, headers, AOT'),
dict(q='How does a Java String work under the hood: immutability, the string pool and memory?', p=1, d='core', i='list',
 a='''- A `String` is **immutable**, which makes it safe as a map key, safe to share across threads and lets it cache its hash code.
- Since Java 9, **compact strings** store Latin-1 text as one byte per character and switch to UTF-16 only when needed.
- **String literals** are interned in the string pool (on the heap since Java 7); `intern()` adds a runtime string, but manual interning is rarely worth it.
- G1 can de-duplicate the backing arrays of equal strings (`-XX:+UseStringDeduplication`).
- Concatenation in a loop creates garbage; use `StringBuilder`. Single-expression `+` is compiled via `invokedynamic` and is already efficient.

In heap dumps, `byte[]` from strings and JSON is often the largest bucket, so string-heavy code is a common optimisation target.''',
 f=['Why should passwords be held in char[] rather than String?', 'What does String.hashCode caching mean for map lookups?'],
 k=['immutable', 'compact strings', 'StringBuilder'], h='Immutable, compact, pooled literals, builder in loops'),
dict(q='How should Optional be used in a backend codebase, and where is it an anti-pattern?', p=1, d='core', i='warn',
 a='''`Optional<T>` is designed as a **return type** that says "this may have no result", forcing the caller to decide: `findById(id).orElseThrow(() -> new NotFound(id))`, `map`, `filter`, `ifPresentOrElse`.

Anti-patterns:
- Optional **fields** or method **parameters**: it is not serializable, adds allocation, and a parameter can still be null itself.
- `opt.get()` without checking, which just moves the NullPointerException.
- `Optional<List<T>>`: return an empty collection instead.
- `orElse(expensiveCall())` when `orElseGet(() -> expensiveCall())` was meant; `orElse` always evaluates its argument.
- Using Optional in hot loops where a null check is clearer and cheaper.

For JPA and JSON mapping, keep nullable fields and expose Optional only from getters or repository methods.''',
 f=['What is the difference between orElse and orElseGet?', 'How do Spring Data repositories use Optional?'],
 k=['return type', 'orElseGet', 'fields'], h='Return type only; orElseGet for expensive defaults'),
dict(q='What do you need to know about running the JVM inside containers?', p=1, d='intermediate', i='warn',
 a='''- The JVM is **container-aware**: it reads cgroup memory and CPU limits. Size the heap with `-XX:MaxRAMPercentage` (often 60–75%) instead of a fixed `-Xmx`, leaving room for metaspace, thread stacks, direct buffers and the code cache.
- **CPU limits** drive `availableProcessors()`, which sizes GC threads, the common ForkJoinPool and many framework pools. A 1-CPU limit can make the JVM pick Serial GC.
- CFS throttling with tight CPU limits shows up as latency spikes, not CPU alerts.
- An `OutOfMemoryError` is the JVM's choice; an **OOMKilled** pod is the kernel killing the process because total RSS crossed the limit.
- Use `-XX:+ExitOnOutOfMemoryError` so a broken pod restarts instead of limping.''',
 f=['Why set requests and limits differently for CPU versus memory?', 'How do you see native memory usage? (Native Memory Tracking)'],
 k=['MaxRAMPercentage', 'CPU limits', 'OOMKilled'], h='Percent heap, CPU limit sizes pools, OOMKilled is the kernel'),
dict(q='How would you reduce startup time and warm-up for a Java microservice?', p=1, d='intermediate', i='compare',
 a='''Options, from least to most invasive:
- **Trim the app**: fewer auto-configurations, lazy initialisation where safe, avoid classpath scanning of huge packages.
- **Class Data Sharing / AOT cache**: AppCDS archives parsed classes; JDK 24–25 extend this into an AOT cache that also stores linked classes and method profiles, cutting startup and warm-up with no code changes.
- **CRaC** (Coordinated Restore at Checkpoint): snapshot a warmed-up JVM and restore it in milliseconds; needs supported JDKs and care with open sockets and secrets.
- **GraalVM native image**: starts in tens of milliseconds with low memory, but builds are slow, reflection needs configuration, and peak throughput can be lower than a warmed C2 JIT.

Pick native image for scale-to-zero or CLI tools; AOT cache for normal long-running services.''',
 f=['Which Spring Boot features help with native images?', 'Why can native image have lower peak throughput?'],
 k=['AOT cache', 'CRaC', 'native image'], h='Trim, CDS/AOT cache, CRaC, native image'),
dict(q='What is escape analysis and how does it affect allocation?', p=2, d='advanced', i='flow',
 a='''C2 checks whether an object **escapes** the method or thread that created it. If it never escapes, the JIT can:
- **Scalar-replace** it: keep its fields in registers or on the stack, so no heap allocation happens at all.
- **Eliminate locks** on it, since no other thread can see it.

This is why small, short-lived objects (iterators, `Optional`, builders, boxed values inside a loop) are often free in hot code. It depends on **inlining**: if the method that receives the object is not inlined, the object is treated as escaping.

Practical lesson: do not micro-optimise allocations by hand based on intuition. Profile with JFR or async-profiler in allocation mode, and focus on allocations that really reach the heap.''',
 f=['Why does escape analysis depend on inlining?', 'How would you verify scalar replacement happened? (JMH, JIT logs)'],
 k=['escapes', 'Scalar-replace', 'inlining'], h='Does not escape, never allocated'),
dict(q='When do parallel streams help, and when do they hurt?', p=1, d='intermediate', i='warn',
 a='''Parallel streams split work across the **common ForkJoinPool**, sized to CPU count minus one.

They help for large, CPU-bound, stateless work on easily split sources (arrays, `ArrayList`, ranges) where each element costs enough to beat the split/merge overhead.

They hurt when:
- The work is **blocking I/O** (DB calls, HTTP): you starve the shared pool used by the whole JVM, including other libraries.
- The source splits badly (`LinkedList`, `Stream.iterate`, I/O-backed).
- Operations are stateful or order-dependent (`sorted`, `limit`, `forEachOrdered`) or touch shared mutable state.
- Data is small, so overhead dominates.

In a web service, request threads already give you parallelism; for concurrent I/O use virtual threads or `CompletableFuture` with a dedicated executor instead.''',
 f=['How do you run a parallel stream in a custom pool?', 'Why is LinkedList a bad parallel source?'],
 k=['common ForkJoinPool', 'blocking I/O', 'virtual threads'], h='CPU-bound, big, splittable; never blocking I/O'),
dict(q='Checked vs unchecked exceptions: how do you design error handling in a Java service, and what do exceptions cost?', p=1, d='intermediate', i='compare',
 a='''- **Checked** exceptions force callers to handle or declare them; useful for recoverable conditions at library boundaries, but they leak through layers and do not compose with lambdas and streams.
- **Unchecked** (runtime) exceptions are the norm in Spring services: domain errors like `OrderNotFoundException` extend `RuntimeException`, and a global `@RestControllerAdvice` maps them to HTTP status codes and a consistent error body.

Guidelines: wrap low-level exceptions with context at boundaries (keep the cause), never swallow them, log once at the edge rather than at every layer, and do not use exceptions for normal control flow.

Cost: creating an exception captures the **stack trace**, which is expensive in hot paths. For high-volume expected failures (validation) return a result type, or use an exception that skips the stack trace (`writableStackTrace = false`).''',
 f=['Why does Spring roll back on unchecked but not checked exceptions by default?', 'What does log-once-at-the-edge mean in practice?'],
 k=['Checked', '@RestControllerAdvice', 'stack trace'], h='Runtime domain errors, advice maps them, stack traces cost'),
dict(q='Explain type erasure and the PECS rule for generics.', p=1, d='intermediate', i='compare',
 a='''Java generics are checked at compile time and **erased** at runtime: `List<String>` and `List<Integer>` are both `List`. So you cannot do `new T()`, `instanceof List<String>`, or overload on generic parameters; frameworks recover types via `Class<T>` tokens or `ParameterizedTypeReference`.

**PECS** — Producer Extends, Consumer Super:
- Read items out of a collection: `List<? extends Number>` (it produces `Number`s, you cannot add).
- Write items in: `List<? super Integer>` (it consumes `Integer`s).

```java
static <T> void copy(List<? super T> dst, List<? extends T> src) { dst.addAll(src); }
```
This makes APIs flexible for callers, as in `Collections.copy` and `Comparator<? super T>`.''',
 f=['How does Jackson deserialize a List<Order> despite erasure?', 'What is heap pollution?'],
 k=['erased', 'Producer Extends, Consumer Super', 'ParameterizedTypeReference'], h='Erased at runtime; extends to read, super to write'),
dict(q='How do you find CPU hotspots in a running production JVM?', p=1, d='advanced', i='flow',
 a='''1. Confirm the CPU is in the JVM and which threads: `top -H` for the hottest thread ids, then match them in `jcmd <pid> Thread.print`.
2. Record with **Java Flight Recorder**: `jcmd <pid> JFR.start duration=60s filename=cpu.jfr`. It is low overhead and safe in production; open it in JDK Mission Control.
3. Use **async-profiler** for flame graphs; it avoids safepoint bias, so it shows the real hot frames, including native and GC time.
4. Read the flame graph from the widest frames: typical culprits are JSON serialisation, regex, logging, crypto, lock spinning, or GC threads.

Then confirm the fix with a before/after profile and a load test, not a single benchmark.''',
 f=['What is safepoint bias?', 'How would you tell GC CPU from application CPU?'],
 k=['Java Flight Recorder', 'async-profiler', 'safepoint bias'], h='Hot thread, JFR, flame graph, widest frame'),
]
