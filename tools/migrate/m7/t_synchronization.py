from lib import *
T = base('cs-fundamentals', 'os', 'synchronization', 'Synchronization: Mutex, Semaphore, Monitor & Producer–Consumer',
  'The critical-section problem, hardware atomics (TAS/CAS), mutex vs semaphore vs monitor, the semaphore producer–consumer solution and why wait order matters, spinlocks, priority inversion and the classic problems.',
  'Operating Systems', 4, ['os', 'synchronization', 'mutex', 'semaphore', 'monitor', 'producer-consumer', 'cas'],
  [src('site:lecture-50.html', 'Lecture 50 · Problems in Multithreading (race conditions)', SITE + 'lecture-50.html'),
   src('site:lecture-51.html', 'Lecture 51 · Monitor Locks in Java', SITE + 'lecture-51.html'),
   src('site:lecture-52.html', 'Lecture 52 · Inter-Thread Communication — Producer–Consumer with wait/notify', SITE + 'lecture-52.html'),
   src('site:lecture-53.html', 'Lecture 53 · Java Locks — §11 Semaphore', SITE + 'lecture-53.html'),
   src('pdf:LLD-Book#p36-4-producer-consumer', 'LLD Interview Book, Ch 6 §4 Producer-consumer (p36)'),
   src('pdf:Step-4-Core-Java-L4#Q49', 'Step-4 Core Java L4, Q49 Producer/Consumer with wait and notify')],
  ['cs-fundamentals.os.deadlock', 'cs-fundamentals.os.processes-threads'], 'intermediate', 22)

T['learn'] = [
 H('Overview', 'overview'),
 M('''When threads share data, `count++` is three steps — **read, add, write** — and two threads can interleave them and lose an update. That is a **race condition**. The code that touches shared state is a **critical section**, and any correct solution must give:

1. **Mutual exclusion** — at most one thread inside at a time.
2. **Progress** — if nobody is inside, a thread that wants in isn't blocked forever by those not interested.
3. **Bounded waiting** — a waiting thread gets in after a bounded number of others (no starvation).'''),
 H('The building blocks', 'building-blocks'),
 M('''Software-only solutions (Peterson's algorithm for two threads) are elegant but break on modern CPUs that reorder memory accesses unless you add fences. Real locks are built on **atomic hardware instructions**:
- **Test-and-set (TAS)** — atomically set a flag and return its old value.
- **Compare-and-swap (CAS)** — `if (mem == expected) mem = new` atomically, returns success. Java `AtomicInteger.compareAndSet`, x86 `LOCK CMPXCHG`.

On top of these the OS offers *blocking* primitives (Linux **futex**: spin briefly in user space, sleep in the kernel only on contention).'''),
 CMP([('Mutex (lock)', 'Binary: locked/unlocked. **Has an owner** — only the thread that locked it may unlock it. Purpose: **mutual exclusion**. Java: `synchronized`, `ReentrantLock`.'),
      ('Semaphore', 'An integer counter with atomic **`wait()` / P** (decrement, block if it would go below 0) and **`signal()` / V** (increment, wake a waiter). **No owner** — any thread may signal. *Counting* semaphore = N permits (limit concurrency); *binary* semaphore = 0/1 (signalling). Java: `Semaphore`.'),
      ('Monitor', 'A language construct: **mutex + condition variables** bundled with the data. Threads `wait` on a condition (releasing the lock) and are woken by `signal`/`notify`. Java: every object is a monitor (`synchronized` + `wait/notify`); explicit form `ReentrantLock` + `Condition`.')]),
 CO('warn', 'Mutex ≠ binary semaphore', 'They look alike (0/1) but a mutex has **ownership** (only the owner unlocks; can be reentrant; can support priority inheritance), while a semaphore is a **signalling** counter that one thread can release on behalf of another. Use a mutex to protect data, a semaphore to count resources or signal events.'),
 C('text', '''wait(S):   while (S <= 0) block();   S--;     // P, "proberen", acquire
signal(S): S++;   wake one blocked thread;      // V, "verhogen", release
// Both run atomically. Initial value = number of available resources.''', 'Semaphore semantics'),
 H('Producer–consumer (bounded buffer)', 'producer-consumer'),
 M('''Producers put items into a buffer of size **N**, consumers take them out. Three conditions: producers must block when the buffer is **full**, consumers when it is **empty**, and the buffer itself must be modified under **mutual exclusion**. The classic solution uses **three semaphores**: `empty = N` (free slots), `full = 0` (filled slots), `mutex = 1`.'''),
 C('text', '''producer:                       consumer:
  item = produce()                wait(full)      // any item?
  wait(empty)     // free slot?   wait(mutex)
  wait(mutex)                     item = remove()
  insert(item)                    signal(mutex)
  signal(mutex)                   signal(empty)   // one more free slot
  signal(full)    // one more item consume(item)''', 'Classic semaphore solution'),
 CO('mistake', 'The ordering trap', 'Swap `wait(empty)` and `wait(mutex)` in the producer and you get a **deadlock**: a producer holds `mutex`, finds the buffer full and blocks on `empty` — but the consumer that would free a slot is blocked on `mutex`. **Always wait on the counting semaphore first, the mutex second.**'),
 C('java', '''class BoundedBuffer<T> {
    private final Deque<T> items = new ArrayDeque<>();
    private final Semaphore empty, full = new Semaphore(0), mutex = new Semaphore(1);
    BoundedBuffer(int capacity) { empty = new Semaphore(capacity); }

    void put(T item) throws InterruptedException {
        empty.acquire();                          // 1. wait for a free slot
        mutex.acquire();                          // 2. then lock the buffer
        try { items.addLast(item); } finally { mutex.release(); }
        full.release();                           // signal: one more item
    }

    T take() throws InterruptedException {
        full.acquire();
        mutex.acquire();
        T item;
        try { item = items.removeFirst(); } finally { mutex.release(); }
        empty.release();
        return item;
    }
}
// In real code: just use ArrayBlockingQueue<T> (put/take block for you).''', 'Same solution with java.util.concurrent.Semaphore'),
 M('''The **monitor** version (one lock + `notFull` / `notEmpty` conditions, waiting in a `while` loop) is what `ArrayBlockingQueue` does internally and what Java's `wait/notify` solution expresses.'''),
 CO('note', 'Why always `while`, never `if`, around wait()', 'Java monitors use **Mesa semantics**: `notify` only makes a waiter runnable; by the time it re-acquires the lock another thread may have consumed the condition, and **spurious wake-ups** are allowed. So re-check the condition in a loop: `while (queue.isEmpty()) notEmpty.await();`.'),
 SEE('**Java notes — [Lecture 52 Producer–Consumer with wait/notify](' + SITE + 'lecture-52.html)** and **[Lecture 53 §11 Semaphore](' + SITE + 'lecture-53.html)**; **LLD Interview Book Ch 6 §4 Producer-consumer**; **Step-4 Core Java L4 Q49** in Interview Q&A.'),
 H('Spinlocks, CAS and priority inversion', 'advanced'),
 TB(['Concept', 'What it is', 'When / gotcha'],
    [['**Spinlock**', 'Busy-wait on an atomic flag instead of sleeping', 'Good on multi-core when the hold time < cost of two context switches (kernel code, short critical sections). Terrible on a single core or for long holds.'],
     ['**CAS loop (lock-free)**', 'Read, compute, `compareAndSet`; retry on failure', 'No blocking, no deadlock; high contention → many retries (use `LongAdder`). **ABA problem**: value changed A→B→A looks unchanged → `AtomicStampedReference`.'],
     ['**Priority inversion**', 'A high-priority task waits on a lock held by a low-priority one, while a medium task pre-empts the low one', 'Mars Pathfinder (1997). Fix: **priority inheritance** (lock holder temporarily gets the waiter\'s priority) or priority ceiling.'],
     ['**Read–write lock**', 'Many readers or one writer', 'Read-heavy data; writer starvation possible → fair mode or `StampedLock` optimistic reads.']]),
 H('Classic problems', 'classic-problems'),
 TB(['Problem', 'Tests', 'Standard solution'],
    [['Producer–consumer', 'Coordination via counts', 'empty/full counting semaphores + mutex; `BlockingQueue`'],
     ['Readers–writers', 'Shared vs exclusive access, starvation', 'Read-write lock; writer-preference or fair variant'],
     ['Dining philosophers', 'Deadlock and starvation with multiple locks', 'Lock ordering (pick lower-numbered fork first), allow at most N−1 at the table (semaphore), or pick both atomically'],
     ['Sleeping barber', 'Bounded waiting room', 'Semaphores for customers/barber + mutex on the counter']]),
 CO('realworld', 'Where you use these as a backend engineer', '''- **Semaphore = bulkhead:** cap concurrent calls to a slow downstream (`Semaphore(20)` / Resilience4j `Bulkhead`) so it can't exhaust your Tomcat or virtual-thread capacity.
- **Mutex across instances:** a JVM lock doesn't protect 3 pods — use a DB row lock (`SELECT … FOR UPDATE`), optimistic `@Version`, or a lease-based distributed lock with fencing tokens.
- **Producer–consumer at scale:** Kafka/RabbitMQ is the bounded buffer between services; back-pressure replaces `wait(empty)`.'''),
 CO('interview', 'Interview insight', 'Answer "mutex vs semaphore" with **ownership and purpose**, then show the producer–consumer with three semaphores and point out the wait-order deadlock — that one detail signals you really understand it. Finish with the practical choice: *"In Java I would use `ArrayBlockingQueue`; I would reach for `Semaphore` to bound concurrency."*'),
]

T['questions'] = [
 Q('q-cs-requirements', 'What are the requirements for a correct critical-section solution?',
   '**Mutual exclusion** (only one thread in the critical section), **progress** (if none is inside, the choice of who enters next can\'t be postponed forever by threads not trying to enter) and **bounded waiting** (a thread waiting to enter gets in after a bounded number of other entries — no starvation). Ideally also no assumptions about CPU speed or count.',
   ['Mutual exclusion', 'progress', 'bounded waiting'], 'M-P-B: one inside, keep moving, no starving', 'list',
   ['Why does Peterson\'s algorithm fail on modern CPUs?']),
 Q('q-mutex-vs-semaphore', 'What is the difference between a mutex and a semaphore?',
   'A mutex is a lock with **ownership**: one thread locks it and only that thread unlocks it; it exists for **mutual exclusion** (and can be reentrant and support priority inheritance). A semaphore is an **integer counter** with atomic wait/P and signal/V and **no owner** — any thread can signal. A **counting** semaphore limits concurrent access to N resources; a **binary** semaphore is used for signalling between threads.',
   ['ownership', 'mutual exclusion', 'integer counter', 'no owner', 'counting', 'binary'], 'Mutex owns; semaphore counts', 'compare',
   ['Can a binary semaphore replace a mutex?', 'What is Java\'s Semaphore fairness flag?']),
 Q('q-monitor', 'What is a monitor, and how does Java implement it?',
   'A monitor bundles shared data with a **mutex and condition variables**, so only one thread runs inside at a time and threads can wait for a condition while **releasing the lock**. In Java every object has an intrinsic monitor: `synchronized` acquires it, `wait()` releases it and parks the thread, `notify()/notifyAll()` wakes waiters. The explicit form is `ReentrantLock` with one or more `Condition`s (`await/signal`), which allows separate `notFull`/`notEmpty` queues.',
   ['mutex and condition variables', 'releasing the lock', 'synchronized', 'ReentrantLock'], 'Monitor = lock + conditions + data', 'list',
   ['Why must wait() be called inside synchronized?']),
 Q('q-while-wait', 'Why must you call wait() / await() inside a while loop?',
   'Java monitors follow **Mesa semantics**: a notify only moves the waiter to runnable; before it re-acquires the lock another thread may change the state again. The JVM also permits **spurious wake-ups**. Re-checking the condition in a `while` loop guarantees the thread proceeds only when the condition actually holds.',
   ['Mesa semantics', 'spurious wake-ups', 'while'], 'Woken ≠ condition true → re-check', 'warn',
   ['Hoare vs Mesa semantics?']),
 Q('q-pc-semaphores', 'Solve producer–consumer with semaphores. What goes wrong if you swap the waits?',
   'Use **empty = N**, **full = 0**, **mutex = 1**. Producer: wait(empty), wait(mutex), insert, signal(mutex), signal(full). Consumer: wait(full), wait(mutex), remove, signal(mutex), signal(empty). If the producer does wait(mutex) **before** wait(empty) and the buffer is full, it sleeps **holding the mutex**; the consumer then blocks on the mutex and can never free a slot → **deadlock**. Rule: counting semaphore first, mutex second.',
   ['empty = N', 'full = 0', 'mutex = 1', 'holding the mutex', 'deadlock'], 'empty/full first, mutex second', 'flow',
   ['How does ArrayBlockingQueue implement this?'], 'intermediate'),
 Q('q-spinlock', 'When is a spinlock better than a blocking mutex?',
   'When the lock is held for a **very short time** on a **multi-core** machine: spinning for a few hundred nanoseconds is cheaper than two context switches (sleep + wake-up). On a single core, or for long critical sections, spinning just burns the CPU the holder needs. Real locks are **hybrid** — Linux futexes and Java\'s `synchronized` spin briefly, then park the thread.',
   ['very short time', 'multi-core', 'hybrid'], 'Short hold + many cores → spin', 'compare',
   [], 'intermediate'),
 Q('q-cas-aba', 'What is compare-and-swap, and what is the ABA problem?',
   'CAS atomically sets a memory location to a new value **only if it still holds the expected value**, returning success or failure; lock-free code reads, computes and retries the CAS until it succeeds (`AtomicInteger.incrementAndGet`). **ABA**: a thread reads A, another changes it to B and back to A, and the first thread\'s CAS succeeds although the state changed (e.g. a node was freed and reused). Fix with a **version stamp** — `AtomicStampedReference` — or garbage collection/hazard pointers.',
   ['only if it still holds the expected value', 'ABA', 'version stamp', 'AtomicStampedReference'], 'CAS: swap if unchanged; ABA → add a stamp', 'warn',
   ['Why is LongAdder faster than AtomicLong under contention?'], 'advanced'),
 Q('q-priority-inversion', 'What is priority inversion and how is it solved?',
   'A **high-priority** task blocks on a lock held by a **low-priority** task, and a **medium-priority** task pre-empts the low one — so the high task effectively waits for the medium one. It hung NASA\'s Mars Pathfinder in 1997. Fixes: **priority inheritance** (the lock holder temporarily inherits the highest waiting priority) or the **priority-ceiling** protocol.',
   ['high-priority', 'low-priority', 'medium-priority', 'priority inheritance', 'priority-ceiling'], 'High waits on low, medium cuts in', 'warn',
   [], 'advanced'),
 Q('q-dining', 'How do you prevent deadlock in the dining philosophers problem?',
   'Each philosopher needs both neighbouring forks (locks). Naively everyone picks up the left fork and waits forever for the right one — **circular wait**. Solutions: impose a **global order** (always pick the lower-numbered fork first, so one philosopher picks right first), allow **at most N − 1** philosophers to sit at once (a counting semaphore), or pick **both forks atomically** (or with `tryLock` and release on failure).',
   ['circular wait', 'global order', 'at most N − 1', 'both forks atomically'], 'Order forks, or one fewer seat', 'list',
   ['Which Coffman condition does each solution break?'], 'intermediate'),
 Q('q-semaphore-backend', 'Where would you use a semaphore in a Spring Boot service?',
   'As a **bulkhead** to cap concurrent calls to a slow or fragile dependency: `semaphore.tryAcquire(timeout)` before the call, `release()` in `finally`, and fail fast or fall back when no permit is available — so one bad downstream can\'t consume every request thread (or, with virtual threads, every DB connection). Resilience4j\'s `SemaphoreBulkhead` packages this. A JVM semaphore only limits **one instance**; cluster-wide limits need a shared store (Redis) or the downstream\'s own rate limit.',
   ['bulkhead', 'tryAcquire', 'finally', 'one instance'], 'Semaphore = bulkhead permits', 'list',
   ['Thread-pool bulkhead vs semaphore bulkhead?'], 'intermediate',
   [('java', '''private final Semaphore permits = new Semaphore(20);

Quote fetchQuote(String id) throws InterruptedException {
    if (!permits.tryAcquire(100, TimeUnit.MILLISECONDS)) return Quote.fallback(id); // fail fast
    try { return pricingClient.get(id); }
    finally { permits.release(); }
}''')]),
]

T['revise'] = {
 'mustKnow': [
  'Race condition = unsynchronised read-modify-write; critical section needs mutual exclusion, progress, bounded waiting.',
  'Hardware atomics: test-and-set, compare-and-swap; OS blocks via futex (spin then sleep).',
  'Mutex: owner, mutual exclusion. Semaphore: counter, no owner — counting (N resources) or binary (signal).',
  'Monitor = data + mutex + condition variables; Java synchronized/wait/notify or ReentrantLock + Condition.',
  'Always wait in a while loop (Mesa semantics, spurious wake-ups).',
  'Producer–consumer: empty=N, full=0, mutex=1; counting semaphore before mutex, else deadlock.',
  'Spinlock only for very short holds on multi-core; real locks are hybrid.',
  'CAS ABA → AtomicStampedReference; priority inversion → priority inheritance.',
  'Dining philosophers: global fork order, N−1 seats, or both forks atomically.',
  'Backend: Semaphore = bulkhead; JVM locks don\'t span pods (use DB/distributed locks).',
 ],
 'traps': ['Binary semaphore is not a mutex (no ownership).', 'wait(mutex) before wait(empty) deadlocks.', 'notify() wakes one arbitrary waiter — prefer notifyAll or separate Conditions.'],
 'compare': [{'title': 'Mutex vs semaphore vs monitor', 'headers': ['', 'Mutex', 'Semaphore', 'Monitor'],
   'rows': [['State', 'Locked/unlocked', 'Integer count', 'Lock + conditions'], ['Owner', 'Yes', 'No', 'Yes (lock)'],
            ['Use', 'Protect data', 'Count / signal', 'Wait for a condition'], ['Java', 'synchronized, ReentrantLock', 'Semaphore', 'wait/notify, Condition']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'text', 'caption': 'Bounded buffer', 'code': 'P: wait(empty); wait(mutex); put; signal(mutex); signal(full)\nC: wait(full);  wait(mutex); take; signal(mutex); signal(empty)'}],
 'topQuestions': [
  {'q': 'Mutex vs semaphore?', 'a': 'Mutex = owned lock for exclusion; semaphore = ownerless counter for N resources/signalling.', 'followUps': []},
  {'q': 'Producer–consumer with semaphores?', 'a': 'empty=N, full=0, mutex=1; counting wait before mutex.', 'followUps': ['What if swapped?']}],
 'memoryCue': 'Bathroom key (mutex — you hold it, you return it), car-park display with free spaces (semaphore — anyone leaving increments it), and a doctor\'s waiting room with a receptionist (monitor — wait inside until your name is called).',
 'sheet': [
  'Mutex owns, semaphore counts, monitor = lock + condition variables.',
  'Producer–consumer: empty=N, full=0, mutex=1 — counting wait first.',
  'wait() always in a while loop.',
  'Priority inversion → priority inheritance; ABA → stamped CAS.',
 ],
}

build(T, [
 ('site:lecture-50.html', 'race conditions / thread interference (Java)', 'see-also (source list)'),
 ('site:lecture-51.html', 'monitor locks, synchronized', 'see-also (source list)'),
 ('site:lecture-52.html', 'producer-consumer with wait/notify — full Java implementation', 'see-also note; NOT copied (topic uses semaphore version instead)'),
 ('site:lecture-53.html', '§11 Semaphore permits', 'see-also note'),
 ('pdf:LLD-Book#p36-4-producer-consumer', 'producer-consumer (LLD book)', 'see-also note'),
 ('pdf:Step-4-Core-Java-L4#Q49', 'producer/consumer with wait and notify', 'see-also note'),
 ('site:hld/fundamentals/bulkhead-pattern.html', '§06 semaphore isolation', 'not linked in text — HLD angle; mentioned conceptually only'),
])
