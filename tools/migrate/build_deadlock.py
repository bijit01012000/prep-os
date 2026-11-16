import json, sys, re
OUT, L51, LLDP36 = sys.argv[1], sys.argv[2], sys.argv[3]
A = "authored"
def h(level, text, id_, **kw):
    b = {"type": "heading", "level": level, "text": text, "id": id_}; b.update(kw); return b
def md(t, **kw):
    b = {"type": "markdown", "md": t}; b.update(kw); return b

# --- LLD p36 code, verbatim from -layout extraction (dedented) ---
raw = open(LLDP36).read()
code_lines = raw.split("Transfers.java", 1)[1].split("Other cures:", 1)[0].splitlines()
code_lines = [l for l in code_lines if "lld.concurrency" not in l]
while code_lines and not code_lines[0].strip(): code_lines.pop(0)
while code_lines and not code_lines[-1].strip(): code_lines.pop()
ind = min(len(l) - len(l.lstrip()) for l in code_lines if l.strip())
lld_code = "\n".join(l[ind:].rstrip() for l in code_lines)
lld_code = re.sub(r"\n{3,}", "\n\n", lld_code)
lld_code = """import java.util.concurrent.locks.ReentrantLock;

class Account {
    final int id;
    final ReentrantLock lock = new ReentrantLock();
    private long balancePaise;

    Account(int id, long balancePaise) {
        this.id = id;
        this.balancePaise = balancePaise;
    }

    long balancePaise() { return balancePaise; }
    void add(long paise) { balancePaise += paise; }
}

class TransferService {
    void transfer(Account from, Account to, long paise) {
        Account first = from.id < to.id ? from : to;            // (1) global order: lower id first
        Account second = first == from ? to : from;
        first.lock.lock();
        try {
            second.lock.lock();
            try {
                if (from.balancePaise() < paise) throw new IllegalStateException("insufficient funds");
                from.add(-paise);                               // (2) both updates under both locks
                to.add(paise);
            } finally {
                second.lock.unlock();                           // (3) release in reverse order
            }
        } finally {
            first.lock.unlock();
        }
    }
}"""
layout_code = lld_code_layout = None
LLD = "pdf:LLD-Book#p36-ch6-s3"

l51 = json.load(open(L51))
L51SRC = "site:lecture-51.html#20-deadlock-and-safe-lock-ordering"
for b in l51:
    b["sources"] = [L51SRC]
    if b["type"] == "heading": b["level"] = 3; b["text"] = "Java notes, Lecture 51 §20 — Deadlock and Safe Lock Ordering"

TRYLOCK = """import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;

class TryLockTransferService {
    /** Returns false if both locks could not be taken within the budget. */
    boolean transfer(Account from, Account to, long paise) throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(1);
        while (System.nanoTime() < deadline) {
            if (from.lock.tryLock(50, TimeUnit.MILLISECONDS)) {      // never block forever
                try {
                    if (to.lock.tryLock(50, TimeUnit.MILLISECONDS)) {
                        try {
                            if (from.balancePaise() < paise) throw new IllegalStateException("insufficient funds");
                            from.add(-paise);
                            to.add(paise);
                            return true;
                        } finally {
                            to.lock.unlock();
                        }
                    }
                } finally {
                    from.lock.unlock();                               // give up what we hold -> breaks hold-and-wait
                }
            }
            Thread.sleep(ThreadLocalRandom.current().nextLong(1, 20)); // random back-off avoids livelock
        }
        return false;
    }
}"""

learn = [
 h(2, "Overview", "overview", origin=A),
 md("A **deadlock** is a set of threads (or processes, or transactions) in which **each one waits for a resource held by another member of the set**, so none can ever proceed. Nothing crashes and CPU is idle — the work just stops. Draw it as a *wait-for graph* (an arrow T1 → T2 means \"T1 waits for something T2 holds\"): with single-instance resources such as locks, **a deadlock exists exactly when that graph has a cycle**.\n\nCoffman (1971) showed four conditions must **all** hold at once. That gives the whole prevention strategy in one line: **make sure at least one of them can never hold.**", origin=A),

 h(2, "The four Coffman conditions", "coffman-conditions", origin=A),
 {"type": "table", "origin": A, "headers": ["Condition", "Meaning", "Break it by…", "Practical?"], "rows": [
   ["**1. Mutual exclusion**", "A resource can be held by only one thread at a time (a lock, a row being updated, a printer).", "Making the resource shareable: immutable data, read-only access, lock-free structures (`AtomicLong`, `ConcurrentHashMap`), a single-writer thread that owns the data.", "Sometimes — only where the data can be shared or redesigned."],
   ["**2. Hold and wait**", "A thread holds at least one resource while waiting to acquire another.", "Taking **all** needed locks at once (or one coarse lock), or **releasing what you hold** when the next lock isn't available (`tryLock` + back-off).", "Yes — `tryLock` with timeout is the everyday tool."],
   ["**3. No pre-emption**", "A resource can't be forcibly taken away; only the holder releases it.", "Letting the system revoke it: lock timeouts, the database aborting a victim transaction, interruptible acquisition (`lockInterruptibly`).", "Yes for DBs (abort and retry); limited for in-memory locks."],
   ["**4. Circular wait**", "A closed chain T1 → T2 → … → T1 in which each waits for the next one's resource.", "A **global lock order**: number every resource and always acquire in ascending order, so a cycle can't form.", "**Best default** — cheap and needs no runtime machinery."]]},
 {"type": "interactive", "component": "DeadlockSim", "props": {}, "origin": A,
  "caption": "Toggle each Coffman condition on or off and step two threads through acquiring locks A and B — watch the wait-for graph form a cycle, then remove one condition and see the deadlock disappear."},
 h(2, "Prevention techniques in code", "prevention-techniques", origin=A),
 {"type": "steps", "origin": A, "items": [
   {"title": "Global lock ordering (breaks circular wait)", "md": "Pick a total order — account id, primary key, or `System.identityHashCode` with a tie-breaker lock — and always lock lower-first. The LLD book example below does exactly this."},
   {"title": "Timed / try locks with back-off (breaks hold-and-wait)", "md": "`ReentrantLock.tryLock(timeout, unit)`; if the second lock isn't available, **release the first**, sleep a random short time, retry. Random back-off is what stops two threads from retrying in lock-step (livelock)."},
   {"title": "Hold fewer locks, for less time", "md": "One lock per operation where possible; do I/O, logging and remote calls **outside** the critical section."},
   {"title": "Never call alien code while holding a lock", "md": "Listeners, callbacks, strategies, overridable methods may take locks you don't know about — copy the data, release, then call."},
   {"title": "Prefer higher-level concurrency", "md": "Concurrent collections, atomics, a single owner thread fed by a `BlockingQueue` — no nested locks, no ordering to get wrong."},
   {"title": "Same rule in the database", "md": "Update rows in a consistent order (e.g. `ORDER BY id` before `SELECT … FOR UPDATE`), keep transactions short, and **retry** when the DB reports a deadlock victim."}]},

 h(3, "Java lock-ordering example (LLD Interview Book, Ch 6 §3)", "java-lock-ordering", sources=[LLD]),
 md("Two threads each hold a lock the other needs. Requires mutual exclusion + hold-and-wait + no pre-emption + circular wait. Break the cycle: always lock in a global order.", sources=[LLD]),
 {"type": "code", "lang": "java", "code": lld_code, "caption": "Transfers.java — lower id first, both updates under both locks, release in reverse order.", "sources": [LLD]},
 md("Other cures: hold one lock at a time; tryLock(timeout) and back off; never call listeners/strategies while holding a lock. Livelock = busy retrying, no progress. Starvation = never gets the lock.", sources=[LLD]),
 {"type": "code", "lang": "java", "code": TRYLOCK, "origin": A,
  "caption": "The same transfer with tryLock + timeout + random back-off: no global order needed, because a thread never waits while holding a lock."},
] + l51 + [
 {"type": "callout", "variant": "mistake", "origin": A, "title": "Common mistakes",
  "md": "- **Ordering by argument position** (`lock(from); lock(to)`) — `transfer(a,b)` and `transfer(b,a)` run concurrently form the classic cycle.\n- **Ordering by `identityHashCode` without a tie-breaker** — two different objects can share a hash; take an extra global \"tie\" lock in that case.\n- **`tryLock` without back-off or a deadline** — threads spin and keep colliding (livelock) instead of deadlocking.\n- **Assuming `synchronized` can time out** — it can't; use `ReentrantLock` when you need `tryLock` or interruptible acquisition.\n- **Nested locks across a remote call** — the call takes seconds and other threads pile up behind both locks."},
 {"type": "callout", "variant": "interview", "origin": A, "title": "Interview insight",
  "md": "Name all four conditions, then say which one you break and why: *\"I break circular wait with a global ordering because it's free at runtime; where I can't order — locks discovered dynamically — I break hold-and-wait with `tryLock` and back-off. In the database I rely on detection: the DB picks a victim, and the code retries the transaction.\"* Then offer how you'd confirm it in production: a thread dump (`jstack <pid>` / `jcmd <pid> Thread.print`) prints \"Found one Java-level deadlock\" with the cycle."},
]

Q = [
 {"id": "q-deadlock-what-prevent", "q": "What is a deadlock in multithreading? How can you prevent it?",
  "a": "A deadlock in multithreading occurs when two or more threads are each waiting for the other to release a resource they need to continue, resulting in all involved threads being blocked indefinitely. To prevent deadlocks, ensure that all threads acquire locks in a consistent order, avoid holding multiple locks if possible, and use timeout options with lock attempts. Another strategy is to use a lock hierarchy or a try-lock method to manage resources dynamically without stalling.\n\n**Also (LLD Interview Book, Q6.5 model answer):** Threads each holding a lock another needs, waiting forever. Needs mutual exclusion, hold-and-wait, no pre-emption and circular wait. Prevent mainly with a global lock order (e.g. lower account id first); also hold fewer locks, use tryLock with timeout, and never call foreign code under a lock.",
  "followUps": ["“Detect in production?” → Thread dump ( jstack / jcmd Thread.print ) reports the lock cycle.", "Which Coffman condition does lock ordering break, and which does tryLock break?", "What is livelock, and how does random back-off prevent it?"],
  "difficulty": "core", "sources": ["pdf:Step-3-Core-Java-L3#ExceptionHandling-Q5", "pdf:LLD-Book#p38-Q6.5"], "origin": "source"},
 {"id": "q-deadlock-single-thread", "q": "Can a deadlock occur with a single thread?",
  "a": "A deadlock typically involves two or more threads, where each thread is waiting for another to release a resource they need. However, a single thread can experience a similar issue called a self-deadlock or resource starvation if it recursively acquires a non-reentrant lock it already holds without releasing it first. This situation causes the thread to wait indefinitely for its own lock to be released, effectively deadlocking itself. Such cases are rare and usually result from programming errors.",
  "followUps": ["Why can't this happen with `synchronized` or `ReentrantLock`? (both are reentrant — the owner's hold count just increments)", "Which JDK lock is not reentrant? (`StampedLock` — nested reacquisition can deadlock)"],
  "difficulty": "intermediate", "sources": ["pdf:Step-3-Core-Java-L3#Concurrency-Q9"], "origin": "source"},
 {"id": "q-deadlock-coffman", "q": "What are the four Coffman conditions, and which one is most practical to break?",
  "a": "Mutual exclusion, hold and wait, no pre-emption, circular wait — all four must hold simultaneously. Circular wait is usually the cheapest to break: impose a global acquisition order and a cycle can never form. Hold-and-wait is next (acquire everything at once, or `tryLock` and release on failure). Pre-emption is what databases use (abort a victim). Mutual exclusion can only be removed by redesigning the data to be shareable (immutable, atomic, single-writer).",
  "followUps": ["Why is breaking mutual exclusion usually not an option?", "How does a database “pre-empt” a lock?"],
  "difficulty": "core", "origin": A},
 {"id": "q-deadlock-order-without-id", "q": "How do you order locks when the objects have no natural id?",
  "a": "Use `System.identityHashCode` as the order, and handle the rare tie (two objects with the same hash) with a third global tie-breaker lock taken first, so the tie case is serialised. If objects do have a stable key (account number, primary key), prefer it — it is deterministic and readable.",
  "code": [{"lang": "java", "code": "private static final Object TIE_LOCK = new Object();\n\nvoid transfer(Account a, Account b, long amt) {\n    int ha = System.identityHashCode(a), hb = System.identityHashCode(b);\n    if (ha < hb)      { synchronized (a) { synchronized (b) { move(a, b, amt); } } }\n    else if (ha > hb) { synchronized (b) { synchronized (a) { move(a, b, amt); } } }\n    else { synchronized (TIE_LOCK) { synchronized (a) { synchronized (b) { move(a, b, amt); } } } }\n}"}],
  "followUps": ["Why is the tie lock needed at all?", "How would you enforce a lock order across a large codebase?"],
  "difficulty": "advanced", "origin": A},
 {"id": "q-deadlock-trylock-livelock", "q": "Does tryLock with a timeout eliminate deadlock? What new problem can it introduce?",
  "a": "It prevents threads from waiting forever because a thread that can't get the second lock releases the first (breaking hold-and-wait). But two threads can keep acquiring one lock, failing on the other, releasing and retrying in lock-step — **livelock**: busy, no progress. Fix it with random back-off and an overall deadline after which the operation fails cleanly. It also adds latency and complexity, so lock ordering is still the default where an order exists.",
  "followUps": ["Livelock vs starvation?", "Why is `synchronized` not an option here?"],
  "difficulty": "intermediate", "origin": A},
 {"id": "q-deadlock-strategies", "q": "Prevention vs avoidance vs detection — which do real systems use?",
  "a": "Application code uses **prevention** (lock ordering, tryLock). **Avoidance** (Banker's algorithm: grant only if the system stays in a safe state) needs every thread's maximum demand in advance, so it is rare in practice. **Databases use detection and recovery**: they build a wait-for graph (or use lock timeouts), find the cycle, abort a victim transaction (e.g. the one with the least work to roll back) and return a deadlock error — your code must retry. General-purpose OSes mostly **ignore** deadlock among user-level locks (the ostrich approach).",
  "followUps": ["What error does your code see when MySQL/PostgreSQL picks it as the victim, and what should it do?", "Why does Banker's algorithm need maximum demands upfront?"],
  "difficulty": "advanced", "origin": A},
]

doc = {
 "id": "cs-fundamentals.os.deadlock", "subject": "cs-fundamentals", "slug": "deadlock",
 "title": "Deadlock: Coffman Conditions & Prevention",
 "summary": "The four conditions every deadlock needs, which one to break and how — lock ordering, tryLock with back-off, fewer locks, no alien calls — with Java transfer examples.",
 "difficulty": "intermediate", "estMinutes": {"learn": 20, "revise": 2}, "origin": "mixed",
 "tags": ["deadlock", "coffman", "concurrency", "locks", "os", "java"],
 "sources": [
   {"id": "site:lecture-51.html#20-deadlock-and-safe-lock-ordering", "title": "Lecture 51 · Monitor Locks in Java — §20 Deadlock and Safe Lock Ordering", "url": "https://bijit01012000.github.io/java-full-course-notes/lecture-51.html"},
   {"id": "pdf:LLD-Book#p36-ch6-s3", "title": "LLD Interview Book, Ch 6 Concurrency for LLD, §3 Deadlock (p36)"},
   {"id": "pdf:LLD-Book#p38-Q6.5", "title": "LLD Interview Book, Q6.5 (p38)"},
   {"id": "pdf:Step-3-Core-Java-L3#ExceptionHandling-Q5", "title": "Step-3 Core Java L3, Exception Handling Q5"},
   {"id": "pdf:Step-3-Core-Java-L3#Concurrency-Q9", "title": "Step-3 Core Java L3, Concurrency Q9"}],
 "related": ["java.concurrency.monitor-locks", "java.concurrency.java-locks"],
 "learn": learn, "questions": Q,
 "revise": {
  "mustKnow": [
   "Deadlock = each member of a set waits for a resource held by another member; nobody proceeds.",
   "Single-instance resources: deadlock ⇔ cycle in the wait-for graph.",
   "Coffman: mutual exclusion + hold and wait + no pre-emption + circular wait — all four required.",
   "Prevention = make one condition impossible.",
   "Circular wait → global lock order (lower id first); the best default.",
   "Hold and wait → acquire all at once, or tryLock(timeout) and release on failure, with random back-off.",
   "No pre-emption → timeouts / DB aborts a victim transaction (detection & recovery); code must retry.",
   "Mutual exclusion → only by making data shareable (immutable, atomic, single-writer).",
   "Never call listeners/strategies/remote code while holding a lock; hold fewer locks for less time."
  ],
  "traps": [
   "Locking by argument order: transfer(a,b) + transfer(b,a) = classic deadlock.",
   "identityHashCode ordering needs a tie-breaker lock.",
   "tryLock retries without back-off → livelock (busy, no progress).",
   "A single thread can self-deadlock only on a non-reentrant lock (e.g. StampedLock); synchronized/ReentrantLock are reentrant.",
   "`synchronized` cannot time out — use ReentrantLock for tryLock."
  ],
  "compare": [
   {"title": "Condition → how to break it", "headers": ["Condition", "Break by", "Typical use"], "rows": [
     ["Mutual exclusion", "Shareable data (immutable, atomics)", "Redesign"],
     ["Hold and wait", "All-at-once / tryLock + release", "Dynamic lock sets"],
     ["No pre-emption", "Timeouts, abort victim", "Databases"],
     ["Circular wait", "Global lock order", "Default in app code"]]},
   {"title": "Strategies", "headers": ["", "Prevention", "Avoidance", "Detection"], "rows": [
     ["Idea", "Negate a condition", "Stay in safe state (Banker's)", "Find cycle, abort victim"],
     ["Used by", "Application code", "Rare (needs max demand)", "DBs (InnoDB, PostgreSQL)"]]}
  ],
  "complexity": [],
  "codePatterns": [
   {"lang": "java", "caption": "Global order: lower id first, release in reverse", "code": "Account first = from.id < to.id ? from : to;\nAccount second = first == from ? to : from;\nfirst.lock.lock();\ntry {\n    second.lock.lock();\n    try { /* move money */ } finally { second.lock.unlock(); }\n} finally { first.lock.unlock(); }"},
   {"lang": "java", "caption": "tryLock + release + random back-off", "code": "if (a.lock.tryLock(50, MILLISECONDS)) {\n    try { if (b.lock.tryLock(50, MILLISECONDS)) { try { work(); return true; } finally { b.lock.unlock(); } } }\n    finally { a.lock.unlock(); }\n}\nThread.sleep(ThreadLocalRandom.current().nextLong(1, 20));"}
  ],
  "topQuestions": [
   {"q": "What is deadlock and how do you prevent it?", "a": "Threads each wait for a lock another holds, forever. Prevent with consistent lock order; also fewer locks, tryLock with timeout, no foreign code under a lock.", "followUps": ["Detect in production? → jstack / jcmd Thread.print shows the cycle."]},
   {"q": "Four Coffman conditions?", "a": "Mutual exclusion, hold and wait, no pre-emption, circular wait — break one.", "followUps": ["Which is cheapest to break?"]},
   {"q": "Can one thread deadlock?", "a": "Only by re-acquiring a non-reentrant lock it already holds (self-deadlock).", "followUps": ["Is StampedLock reentrant?"]},
   {"q": "Does tryLock fix deadlock?", "a": "Yes, by breaking hold-and-wait — but add random back-off and a deadline to avoid livelock.", "followUps": ["Livelock vs starvation?"]}
  ],
  "memoryCue": "\"MHNC\" — My House Needs Cleaning: Mutual exclusion, Hold & wait, No pre-emption, Circular wait. Clean one room and the deadlock is gone — usually the Circle (lock order).",
  "sheet": [
   "Deadlock needs all four: mutual exclusion, hold & wait, no pre-emption, circular wait — break one.",
   "Default fix: global lock order (lower id first); fallback: tryLock(timeout) + release + random back-off.",
   "DBs detect cycles and abort a victim — always retry deadlocked transactions.",
   "Diagnose with jstack / jcmd Thread.print: \"Found one Java-level deadlock\"."
  ]
 }
}
json.dump(doc, open(OUT, "w"), ensure_ascii=False, indent=2)
print("blocks", len(learn), "questions", len(Q))
print(lld_code[:300])
