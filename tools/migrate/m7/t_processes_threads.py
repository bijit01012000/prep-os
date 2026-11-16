from lib import *
T = base('cs-fundamentals', 'os', 'processes-threads', 'Processes vs Threads & Context Switching',
  'What a process and a thread really own, the process life-cycle and PCB, what a context switch costs and why thread switches are cheaper, threading models (incl. Java virtual threads), fork/COW and IPC.',
  'Operating Systems', 1, ['os', 'process', 'thread', 'context-switch', 'virtual-threads', 'ipc'],
  [src('site:lecture-47.html', 'Lecture 47 · Introduction to Multithreading — §3–6 Process vs Thread, §10 Shared heap, private stack', SITE + 'lecture-47.html'),
   src('site:lecture-48.html', 'Lecture 48 · Thread Creation & Lifecycle', SITE + 'lecture-48.html'),
   src('site:lecture-57.html', 'Lecture 57 · §18–20 Platform vs Virtual Threads', SITE + 'lecture-57.html')],
  ['cs-fundamentals.os.cpu-scheduling', 'cs-fundamentals.os.synchronization', 'cs-fundamentals.os.memory-management'], 'core', 18)

T['learn'] = [
 H('Overview', 'overview'),
 M('''A **program** is a file on disk. A **process** is a program in execution: the OS gives it its own **virtual address space**, open file descriptors, credentials and at least one thread. A **thread** is the unit the CPU scheduler actually runs: a program counter, registers and a stack, executing inside a process and **sharing** that process's memory with its sibling threads.

One sentence to remember: **processes isolate, threads share.** Isolation buys safety (one crash doesn't take down the other) at the cost of expensive creation, switching and communication; sharing buys speed at the cost of races.'''),
 CMP([('Process', 'Own address space, page tables, file table, PID. Created with `fork()`/`exec()` (Unix) or `CreateProcess`. Crash is contained. Talks to others via **IPC** (pipes, sockets, shared memory). Heavy: MBs of kernel state, slow to create and switch.'),
      ('Thread (platform)', 'Shares heap, code, globals and open files with its process; owns **stack, registers, PC, thread-local storage**. Cheap to create (but ~1 MB default stack in Java). A bug (or `System.exit`, OOM) in one thread affects all. Java platform thread = 1 kernel thread.'),
      ('Virtual thread (Java 21+)', 'A JVM-managed thread **mounted** on a small pool of carrier (platform) threads. Blocking I/O **unmounts** it instead of blocking the OS thread, so you can run millions. Great for I/O-bound request handling; no gain for CPU-bound work.')]),
 H('What is shared and what is private', 'shared-vs-private'),
 TB(['Resource', 'Per process (shared by its threads)', 'Per thread'],
    [['Memory', 'Code (text), heap, globals/static, memory-mapped files', '**Stack** (locals, call frames)'],
     ['CPU state', '—', '**PC, registers, stack pointer**'],
     ['OS resources', 'File descriptors, sockets, signal handlers, current dir, PID, user id', 'Thread id, signal mask, scheduling priority'],
     ['Java view', 'Heap, Metaspace, static fields', 'JVM stack, PC register, native stack, `ThreadLocal` values']]),
 H('Process life-cycle and the PCB', 'lifecycle-pcb'),
 ST([('New', 'Being created (PCB allocated, address space set up).'),
     ('Ready', 'Runnable, waiting in the run queue for a CPU.'),
     ('Running', 'On a CPU. Leaves on time-slice expiry/pre-emption (→ Ready), blocking I/O or lock wait (→ Waiting), or exit.'),
     ('Waiting / Blocked', 'Waiting for an event (disk, network, lock, sleep). Event fires → Ready (not straight to Running).'),
     ('Terminated', 'Exited; becomes a **zombie** until the parent reads the exit status with `wait()`.')], 'Five-state model'),
 M('''The kernel tracks each process in a **Process Control Block (PCB)** (`task_struct` in Linux): PID and parent, state, saved registers and PC, scheduling info (priority, run-queue links), memory info (page-table pointer), open files, accounting. Each thread has its own smaller control block (in Linux every thread is a `task_struct` that shares the mm/file tables).'''),
 H('Context switching', 'context-switch'),
 ST([('Trigger', 'Timer interrupt (time slice used up), a blocking system call, a higher-priority task becoming ready, or `yield`.'),
     ('Enter kernel and save state', 'Save the running thread\'s registers, PC and stack pointer into its control block.'),
     ('Scheduler picks the next task', 'From the run queue according to the scheduling policy (Linux: EEVDF since 6.6, CFS before).'),
     ('Switch address space — only if the new task is in a different process', 'Load its page-table base register (CR3 on x86); the TLB is flushed or tagged (PCID/ASID).'),
     ('Restore and resume', 'Load the new task\'s registers and PC, return to user mode.')], 'What happens'),
 CO('note', 'Direct vs indirect cost', '''- **Direct:** saving/restoring registers and running the scheduler — on the order of **a microsecond or a few**.
- **Indirect (usually bigger):** cold CPU caches and TLB misses afterwards, because the new task's working set isn't cached.
- **Thread switch inside one process** skips the address-space switch and keeps the TLB/caches warm → cheaper than a process switch.
- A **mode switch** (user → kernel for a syscall) is *not* a context switch: the same thread keeps running in kernel mode.'''),
 C('bash', '''vmstat 1                      # "cs" column = context switches per second, "r" = run-queue length
pidstat -w -p <pid> 1         # cswch/s = voluntary (blocked on I/O/lock), nvcswch/s = involuntary (pre-empted)
top -H -p <pid>               # per-thread CPU of a JVM
ps -eLf | grep java | wc -l   # number of threads (LWPs)
jcmd <pid> Thread.print       # Java thread dump: who is RUNNABLE / BLOCKED / WAITING''', 'Seeing processes, threads and context switches on Linux'),
 CO('tip', 'Reading the numbers', 'High **involuntary** switches + run queue > cores → too many runnable threads for the CPUs (shrink CPU-bound pools). High **voluntary** switches → threads keep blocking on I/O or locks (look at lock contention, connection-pool waits).'),
 H('Threading models', 'threading-models'),
 TB(['Model', 'Mapping', 'Example', 'Trade-off'],
    [['1:1', 'Each user thread = one kernel thread', 'Java platform threads, Linux NPTL, Windows', 'True parallelism, blocking is simple; kernel threads are costly → bounded pools'],
     ['N:1', 'Many user threads on one kernel thread', 'Old "green threads"', 'Cheap, but one blocking call blocks all; no multi-core'],
     ['M:N', 'Many user threads on fewer kernel threads', '**Java virtual threads**, Go goroutines', 'Millions of threads, parallel; runtime must make blocking calls yield']]),
 M('''Java virtual threads: a blocking call on a virtual thread (socket read, `Thread.sleep`, `BlockingQueue.take`, JDBC) **unmounts** it from its carrier and parks it; the carrier runs another virtual thread. Pitfall up to JDK 23: blocking **inside `synchronized`** *pinned* the carrier — fixed in **JDK 24 (JEP 491)**; native frames still pin. Pooling virtual threads is pointless — create one per task.'''),
 C('java', '''// Process: separate JVM/OS process, isolated memory, talk via stdin/stdout
Process p = new ProcessBuilder("git", "rev-parse", "HEAD").redirectErrorStream(true).start();
String sha = new String(p.getInputStream().readAllBytes()).trim();
int code = p.waitFor();

// Platform thread: 1 kernel thread, shares this JVM's heap
Thread t = Thread.ofPlatform().name("worker-1").start(() -> work());

// Virtual threads: one per task, ideal for blocking I/O
try (var exec = Executors.newVirtualThreadPerTaskExecutor()) {
    ids.forEach(id -> exec.submit(() -> callRemoteService(id)));
}   // close() waits for all tasks''', 'Process vs platform thread vs virtual thread in Java 21'),
 C('yaml', '''# Spring Boot 3.2+: run Tomcat request handling, @Async and schedulers on virtual threads
spring:
  threads:
    virtual:
      enabled: true''', 'Spring Boot switch for virtual threads'),
 H('fork, exec and copy-on-write', 'fork-exec'),
 M('''`fork()` clones the calling process; the child gets a copy of the address space, but pages are **copy-on-write (COW)** — shared read-only until either side writes, then that page is copied. `exec()` replaces the process image with a new program (the shell does fork + exec). A **zombie** is a dead child whose parent hasn't called `wait()`; an **orphan** is a live child whose parent died — it is re-parented to `init`/`systemd` (PID 1), which reaps it. In containers, your app is PID 1, so it must reap children or use an init such as `tini` (`docker run --init`).'''),
 H('Inter-process communication (IPC)', 'ipc'),
 TB(['Mechanism', 'Use', 'Note'],
    [['Pipe / named pipe (FIFO)', 'Stream between related / unrelated processes', '`ps | grep`; unidirectional byte stream'],
     ['Shared memory (+ semaphore)', 'Fastest bulk data exchange', 'No kernel copy, but you must synchronise'],
     ['Message queue', 'Discrete messages, decoupled', 'POSIX/SysV queues (in-host); Kafka/RabbitMQ across hosts'],
     ['Socket', 'Local (Unix domain) or network', 'What microservices use (HTTP/gRPC over TCP)'],
     ['Signal', 'Asynchronous notification', '`SIGTERM` → graceful shutdown; `SIGKILL` can\'t be caught'],
     ['Memory-mapped file', 'Share a file\'s pages', 'Kafka/DBs use mmap and the page cache']]),
 CO('mistake', 'Common mistakes', '''- Saying threads have their own heap — they share the heap; only the stack (and registers/PC) is private.
- Calling a syscall a context switch — that is a mode switch.
- Sizing a CPU-bound pool at hundreds of threads — it only adds context switches; use ≈ number of cores.
- Pooling virtual threads or using them for CPU-heavy work.
- Ignoring `SIGTERM` in a container: Kubernetes sends it, waits the grace period (30 s default), then `SIGKILL`.'''),
 CO('interview', 'Interview insight', 'Frame it as a trade-off: *"Processes give isolation and fault containment — that is why we run each microservice in its own container. Inside a service, threads give cheap shared-memory concurrency; I size CPU-bound pools near the core count and use virtual threads (Boot 3.2+) for blocking I/O so we stop paying one kernel thread per request."*'),
 SEE('**Java notes — [Lecture 47 §3–6](' + SITE + 'lecture-47.html)** (program vs process vs thread), **[Lecture 48](' + SITE + 'lecture-48.html)** (thread life-cycle) and **[Lecture 57 §18–20](' + SITE + 'lecture-57.html)** (virtual threads).'),
]

T['questions'] = [
 Q('q-proc-vs-thread', 'What is the difference between a process and a thread?',
   'A process is a program in execution with its **own address space** and OS resources (files, PID); processes are isolated and communicate via IPC. A thread is a unit of execution **inside** a process: it has its own **stack, registers and program counter** but **shares the heap, code and open files** with sibling threads. Threads are cheaper to create and switch and can communicate through memory, but a crash or memory corruption in one affects the whole process.',
   ['own address space', 'stack, registers and program counter', 'shares the heap, code and open files'], 'Processes isolate, threads share', 'compare',
   ['Why does Chrome use a process per tab?', 'What exactly is private to a thread in the JVM?']),
 Q('q-context-switch', 'What happens during a context switch?',
   'A **timer interrupt**, blocking system call or higher-priority wake-up enters the kernel. The kernel **saves** the running thread\'s registers, PC and stack pointer into its control block, the **scheduler** picks the next runnable task, the kernel **switches the address space** (page-table register) if that task belongs to another process, then **restores** its registers and returns to user mode. The real cost is often indirect: cold caches and TLB misses afterwards.',
   ['timer interrupt', 'saves', 'scheduler', 'switches the address space', 'restores'], 'Interrupt → save → pick → (switch memory) → restore', 'flow',
   ['What is in a PCB?', 'How do you measure context switches on Linux?']),
 Q('q-thread-switch-cheaper', 'Why is switching between threads of the same process cheaper than switching processes?',
   'Threads of one process share the same address space, so the kernel **doesn\'t change page tables** and the **TLB and caches stay warm** — only registers, PC and stack pointer change. A process switch also loads a new page-table base, which flushes (or forces tagging of) the TLB, and the new process\'s working set is usually not in cache.',
   ["doesn't change page tables", 'TLB and caches stay warm'], 'Same address space → no TLB flush', 'compare',
   ['What are PCID/ASID?']),
 Q('q-mode-vs-context', 'Is a system call a context switch?',
   'No. A system call is a **mode switch**: the same thread moves from user mode to kernel mode and back. A context switch replaces the running thread with another. A syscall *can lead* to a context switch if it blocks (e.g. `read()` on a socket with no data), because the scheduler then runs someone else — that is a **voluntary** switch; being pre-empted at the end of a time slice is **involuntary**.',
   ['mode switch', 'voluntary', 'involuntary'], 'Syscall = mode switch; blocking makes it a context switch', 'compare',
   ['Why are syscalls still expensive even without a context switch?']),
 Q('q-threading-models', 'Explain user-level vs kernel-level threads and where Java virtual threads fit.',
   'Kernel threads are scheduled by the OS (true parallelism, but each costs kernel memory and a large stack). User-level threads are scheduled by a runtime in user space (cheap, but a blocking syscall can block the carrier). Models: **1:1** (Java platform threads), **N:1** (old green threads), **M:N** (many user threads multiplexed on few kernel threads). **Java virtual threads are M:N**: the JVM mounts them on carrier platform threads and unmounts them when they block on I/O, so millions can exist.',
   ['1:1', 'N:1', 'M:N', 'Java virtual threads are M:N'], '1:1 platform · N:1 green · M:N virtual', 'list',
   ['What is pinning and when does it still happen?', 'When would virtual threads not help?'], 'intermediate'),
 Q('q-pool-size', 'How many threads should a thread pool have?',
   'For **CPU-bound** work, about the **number of cores** (N or N+1) — more threads only add context switches and cache thrash. For **I/O-bound** work, more: **threads ≈ cores × (1 + wait time / compute time)** (Goetz\'s formula), then tune by measuring throughput and latency. With Java 21+, blocking I/O work can use virtual threads instead of a big pool; the real limit then becomes downstream resources (DB connections), which you cap with a semaphore or the connection pool.',
   ['CPU-bound', 'number of cores', 'I/O-bound', 'threads ≈ cores × (1 + wait time / compute time)'], 'CPU = cores; I/O = cores × (1 + W/C)', 'number',
   ['What happens if the pool is much larger than the DB connection pool?'], 'intermediate'),
 Q('q-fork-cow', 'What do fork(), exec() and copy-on-write do? What are zombie and orphan processes?',
   '`fork()` creates a child that is a copy of the parent; memory pages are shared **copy-on-write** and only copied when one side writes, so fork is fast. `exec()` replaces the current process image with a new program. A **zombie** is a terminated child whose exit status the parent hasn\'t collected with `wait()`; an **orphan** is a running child whose parent died, adopted by PID 1 which reaps it. In a container your app is PID 1, so use an init like `tini` (`docker run --init`) if it spawns children.',
   ['copy-on-write', 'zombie', 'orphan', 'PID 1'], 'fork copies lazily; zombie = unreaped; orphan = adopted by PID 1', 'list',
   ['Why does Redis BGSAVE rely on fork + COW?'], 'intermediate'),
 Q('q-ipc', 'What IPC mechanisms do you know, and which is fastest?',
   'Pipes and named pipes (byte streams), **message queues**, **sockets** (Unix-domain or TCP — what services use), **signals** (async notifications like SIGTERM), memory-mapped files and **shared memory**. Shared memory is the **fastest** because data isn\'t copied through the kernel, but the processes must synchronise access themselves (e.g. with a semaphore).',
   ['message queues', 'sockets', 'signals', 'shared memory', 'fastest'], 'Pipe · queue · socket · signal · shared memory (fastest)', 'list',
   ['How does a Spring Boot app react to SIGTERM?']),
 Q('q-diagnose-cs', 'A service has high CPU and poor throughput. How do you check whether context switching is the problem?',
   'Run `vmstat 1` and look at **cs** (switches/s) and **r** (run queue vs cores); `pidstat -w -p <pid>` splits **voluntary** (blocking on I/O/locks) from **involuntary** (pre-emption). Many involuntary switches with a run queue above the core count mean too many runnable threads — shrink CPU-bound pools. Many voluntary switches point to lock contention or I/O waits — take a thread dump (`jcmd <pid> Thread.print`) and look for BLOCKED threads on the same monitor.',
   ['vmstat 1', 'pidstat -w', 'voluntary', 'involuntary', 'jcmd <pid> Thread.print'], 'vmstat cs/r → pidstat -w → thread dump', 'flow',
   ['What does a BLOCKED thread state mean in a dump?'], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'Process = program in execution with its own address space; thread = execution unit inside it.',
  'Threads share heap, code, globals, open files; each owns stack, registers, PC (and ThreadLocals).',
  'States: New → Ready ⇄ Running → Waiting → Ready … → Terminated; PCB holds PID, state, registers, memory and file info.',
  'Context switch: save registers → scheduler picks → switch page tables (only across processes) → restore.',
  'Hidden cost = cold caches + TLB misses; thread switch is cheaper (same address space).',
  'Syscall = mode switch, not a context switch; blocking makes it a voluntary switch.',
  'Models: 1:1 (Java platform threads), N:1 (green), M:N (virtual threads, goroutines).',
  'Pool size: CPU-bound ≈ cores; I/O-bound ≈ cores × (1 + W/C); or virtual threads for blocking I/O.',
  'fork = copy-on-write clone; exec = new image; zombie = unreaped child; orphan → adopted by PID 1.',
  'IPC: pipe, message queue, socket, signal, mmap, shared memory (fastest, needs sync).',
 ],
 'traps': [
  'Threads do not have their own heap.',
  'Virtual threads don\'t speed up CPU-bound code; don\'t pool them.',
  'Blocking in synchronized pinned virtual threads before JDK 24.',
  'Container app is PID 1: handle SIGTERM and reap children.',
 ],
 'compare': [{'title': 'Process vs thread', 'headers': ['', 'Process', 'Thread'],
   'rows': [['Memory', 'Own address space', 'Shares process heap; own stack'], ['Create / switch', 'Expensive', 'Cheap'],
            ['Communication', 'IPC (pipes, sockets, shm)', 'Shared memory (needs sync)'], ['Failure', 'Contained', 'Can kill whole process']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'bash', 'caption': 'Context-switch triage', 'code': 'vmstat 1            # cs, r\npidstat -w -p <pid> 1\njcmd <pid> Thread.print'}],
 'topQuestions': [
  {'q': 'Process vs thread?', 'a': 'Process = own address space, isolated; threads share heap/code, own stack/registers.', 'followUps': ['What is private to a thread?']},
  {'q': 'Why is a thread switch cheaper?', 'a': 'No page-table switch, TLB and caches stay warm.', 'followUps': []}],
 'memoryCue': 'House vs roommates: a process is a house (own walls = address space); threads are roommates sharing the kitchen (heap) but each with their own bed (stack). Moving houses (process switch) costs more than swapping who uses the kitchen.',
 'sheet': [
  'Processes isolate (own address space); threads share heap, own stack/registers/PC.',
  'Context switch = save → schedule → (switch page tables) → restore; real cost is cache/TLB.',
  'CPU pool ≈ cores; I/O pool ≈ cores × (1 + W/C) — or virtual threads (M:N).',
  'Syscall is a mode switch, not a context switch.',
 ],
}

build(T, [
 ('site:lecture-47.html', '§3–6 program/process/thread, §10 shared heap private stack', 'see-also note'),
 ('site:lecture-48.html', 'Java thread life-cycle (Thread.State)', 'see-also note'),
 ('site:lecture-57.html', '§18–20 platform vs virtual threads', 'see-also note'),
 ('site:hld/fundamentals/bulkhead-pattern.html', '§05/§08 thread-pool and process isolation (HLD angle)', 'not linked — different focus'),
 ('pdf:Step-1..4 Core Java', 'no process-vs-thread / context-switch question found in inventories', 'none'),
])
