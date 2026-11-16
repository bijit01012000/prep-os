from lib import *
T = base('cs-fundamentals', 'os', 'cpu-scheduling', 'CPU Scheduling Algorithms',
  'Scheduling metrics, FCFS / SJF / SRTF / Priority / Round Robin / MLFQ with one worked example, starvation and aging, and how Linux (CFS → EEVDF) and container CPU limits schedule your JVM.',
  'Operating Systems', 2, ['os', 'scheduling', 'round-robin', 'sjf', 'cfs', 'starvation'],
  [], ['cs-fundamentals.os.processes-threads', 'docker-k8s.k8s.scaling-resources-hpa'], 'core', 18)

T['learn'] = [
 H('Overview', 'overview'),
 M('''The **short-term (CPU) scheduler** decides which *ready* thread runs next on each core. It runs on every timer tick, block, wake-up and exit. A scheduler is **non-pre-emptive** if a task keeps the CPU until it blocks or finishes, **pre-emptive** if the OS can take the CPU away (time slice over, higher-priority task ready). All modern general-purpose OSes are pre-emptive.'''),
 TB(['Metric', 'Formula', 'Who cares'],
    [['CPU utilisation', 'busy time / total time', 'Operators'],
     ['Throughput', 'jobs completed / time', 'Batch systems'],
     ['**Turnaround time (TAT)**', 'completion − arrival', 'Batch jobs'],
     ['**Waiting time (WT)**', 'TAT − burst (time spent in the ready queue)', 'The usual exam metric'],
     ['**Response time**', 'first run − arrival', 'Interactive users']]),
 H('The algorithms', 'algorithms'),
 TB(['Algorithm', 'Rule', 'Pre-emptive?', 'Good', 'Bad'],
    [['**FCFS**', 'Run in arrival order (FIFO queue)', 'No', 'Simple, fair in order', '**Convoy effect**: short jobs wait behind a long one'],
     ['**SJF**', 'Run the shortest next CPU burst', 'No', '**Optimal average waiting time** (non-pre-emptive)', 'Needs burst estimates; long jobs can starve'],
     ['**SRTF**', 'Shortest *remaining* time; pre-empt when a shorter job arrives', 'Yes', 'Optimal average waiting time overall', 'Starvation, more switches'],
     ['**Priority**', 'Highest priority first', 'Either', 'Expresses importance', 'Starvation → fix with **aging**'],
     ['**Round Robin (RR)**', 'FIFO + fixed time quantum q; pre-empt at q', 'Yes', 'Good response time, no starvation', 'Higher avg TAT; q choice matters'],
     ['**Multilevel queue**', 'Separate queues (system / interactive / batch), each with its own algorithm', 'Yes', 'Class separation', 'Rigid; lower queues starve'],
     ['**MLFQ**', 'Tasks move between queues based on behaviour', 'Yes', 'Learns: interactive stays high, CPU hogs sink', 'Tuning; gaming without periodic boost']]),
 H('One worked example (memorise the method)', 'worked-example'),
 M('''Four processes — **P1 (arrival 0, burst 8), P2 (1, 4), P3 (2, 9), P4 (3, 5)**. Draw the Gantt chart, read the completion times, then **TAT = completion − arrival** and **WT = TAT − burst**.'''),
 C('text', '''FCFS        | P1 0-8 | P2 8-12 | P3 12-21 | P4 21-26 |
            WT: P1 0, P2 7, P3 10, P4 18            -> avg 8.75

SJF (non-p) | P1 0-8 | P2 8-12 | P4 12-17 | P3 17-26 |
            WT: P1 0, P2 7, P4 9, P3 15             -> avg 7.75

SRTF        | P1 0-1 | P2 1-5 | P4 5-10 | P1 10-17 | P3 17-26 |
            WT: P1 9, P2 0, P3 15, P4 2             -> avg 6.50  (best)

RR, q = 4   | P1 0-4 | P2 4-8 | P3 8-12 | P4 12-16 | P1 16-20 | P3 20-24 | P4 24-25 | P3 25-26 |
            WT: P1 12, P2 3, P3 15, P4 17           -> avg 11.75
            Response: P1 0, P2 3, P3 6, P4 9        -> avg 4.5  (RR wins on response)''', 'Same workload, four algorithms'),
 CO('tip', 'What the example shows', '- **SRTF ≤ SJF ≤ FCFS** on average waiting time.\n- **RR** has the worst waiting time here but the **best response time** — that is the trade it makes for interactivity.\n- At SRTF t = 1: P2 (4) < P1\'s remaining 7, so P2 pre-empts P1.'),
 H('Starvation, aging, convoy and quantum size', 'pitfalls'),
 CMP([('Starvation → aging', 'Under priority or SJF scheduling a low-priority / long job may never run. **Aging** raises a waiting task\'s priority over time so it eventually wins.'),
      ('Convoy effect (FCFS)', 'One CPU-bound job holds the CPU while many short I/O-bound jobs queue behind it; devices sit idle. Fix: pre-emption / RR.'),
      ('Choosing the RR quantum', 'Too **small** → context-switch overhead dominates. Too **large** → RR degenerates into FCFS. Rule of thumb: most CPU bursts (≈ 80%) should finish within one quantum; real systems use ~1–100 ms.')]),
 M('''**SJF needs future knowledge.** Real schedulers *predict* the next burst with an **exponential average**: `τ(n+1) = α·t(n) + (1 − α)·τ(n)` (t = last actual burst, α ≈ 0.5). MLFQ achieves a similar effect without explicit prediction.'''),
 H('MLFQ rules', 'mlfq'),
 ST([('New job enters the top (highest-priority, shortest-quantum) queue', ''),
     ('Uses its full quantum → demoted one level', 'CPU-bound work sinks.'),
     ('Gives up the CPU before the quantum ends (I/O) → stays', 'Interactive work stays responsive.'),
     ('Periodic priority boost: move everyone back to the top', 'Prevents starvation and lets a job that turned interactive recover.'),
     ('Account total CPU used at a level, not per slice', 'Stops a job gaming the scheduler by yielding just before the quantum ends.')]),
 H('What Linux and containers actually do', 'linux'),
 M('''- **CFS** (Linux 2.6.23 → 6.5): each task accumulates **virtual runtime** (weighted by its `nice` value); the task with the smallest vruntime (leftmost in a red-black tree) runs next — "completely fair" proportional sharing, no fixed quantum.
- **EEVDF** (default since **Linux 6.6**): still fair-share by weight, but picks the eligible task with the **earliest virtual deadline**, giving latency-sensitive tasks better response.
- **Real-time classes** `SCHED_FIFO` / `SCHED_RR` always beat normal tasks (used for audio, trading; rarely for JVMs).
- **Java thread priorities** are only hints to the OS; never rely on them for correctness.
- **Containers:** a CPU **limit** is enforced with the CFS bandwidth controller — `quota` per `period` (100 ms). Use it up early and the container is **throttled** until the next period → latency spikes even at low average CPU. CPU **requests** become `cpu.weight` (shares) under contention.'''),
 C('bash', '''nice -n 10 java -jar batch.jar          # lower priority (higher nice) for a batch job
chrt -p <pid>                            # show scheduling policy
cat /sys/fs/cgroup/cpu.max               # cgroup v2 inside a container: "200000 100000" = 2 CPUs
cat /sys/fs/cgroup/cpu.stat              # nr_throttled / throttled_usec -> are we being throttled?''', 'Inspecting scheduling'),
 CO('mistake', 'Common mistakes', '''- Mixing up **TAT** (completion − arrival) and **WT** (TAT − burst).
- Saying RR is "best" — it is best for response time, not waiting/turnaround time.
- Forgetting arrival times in SJF: only jobs that have **arrived** can be picked.
- Assuming low average CPU means no throttling — CFS quota throttles bursts within a 100 ms period.'''),
 CO('interview', 'Interview insight', 'After the textbook answer, connect it to production: *"Linux uses fair-share scheduling (CFS, now EEVDF). In Kubernetes, CPU limits become CFS quota, so a bursty Spring Boot app — JIT and GC threads at startup — can get throttled; we set requests realistically and often drop CPU limits for latency-sensitive services."*'),
]

T['questions'] = [
 Q('q-sched-metrics', 'Define turnaround time, waiting time and response time.',
   '**Turnaround time** = completion − arrival (total time in the system). **Waiting time** = turnaround − burst (time spent ready but not running). **Response time** = first time on the CPU − arrival (what an interactive user feels). Batch systems optimise throughput and turnaround; interactive systems optimise response time.',
   ['Turnaround time', 'Waiting time', 'Response time'], 'TAT = done − arrive; WT = TAT − burst', 'number',
   ['Which metric does Round Robin optimise?']),
 Q('q-preemptive', 'What is the difference between pre-emptive and non-pre-emptive scheduling?',
   'In **non-pre-emptive** scheduling a running task keeps the CPU until it blocks or finishes (FCFS, SJF). In **pre-emptive** scheduling the OS can interrupt it — on time-slice expiry or when a higher-priority / shorter task arrives (RR, SRTF, pre-emptive priority, CFS). Pre-emption gives responsiveness and prevents one task from hogging the CPU, at the cost of more context switches and the need to protect shared data.',
   ['non-pre-emptive', 'pre-emptive', 'more context switches'], 'Can the OS take the CPU away?', 'compare',
   ['Why does pre-emption make synchronisation necessary even on one core?']),
 Q('q-sjf-optimal', 'Which algorithm minimises average waiting time, and why is it hard to implement?',
   '**SJF** is optimal among non-pre-emptive algorithms and **SRTF** (its pre-emptive form) is optimal overall: running short jobs first reduces the waiting of everyone behind them. It is hard because the OS **doesn\'t know the next CPU burst length**; it predicts it with an **exponential average** τ(n+1) = α·t(n) + (1 − α)·τ(n). It can also starve long jobs.',
   ['SJF', 'SRTF', "doesn't know the next CPU burst length", 'exponential average'], 'Shortest first wins — if you can guess the future', 'warn',
   ['How does MLFQ approximate SJF without predictions?'], 'intermediate'),
 Q('q-convoy', 'What is the convoy effect?',
   'In **FCFS**, one long CPU-bound process holds the CPU while many short or I/O-bound processes queue behind it, so average waiting time rises and I/O devices sit idle; when the long job finally blocks, the short ones rush through and the pattern repeats. Pre-emptive scheduling (RR) or SJF breaks the convoy.',
   ['FCFS', 'long CPU-bound process', 'I/O devices sit idle'], 'One truck, many cars behind it', 'warn',
   []),
 Q('q-starvation-aging', 'What is starvation and how does aging fix it?',
   '**Starvation** is when a ready task waits indefinitely because others are always preferred — low priorities under priority scheduling, long jobs under SJF/SRTF. **Aging** gradually increases the priority of tasks the longer they wait, so every task eventually reaches the top and runs. MLFQ\'s periodic priority boost is the same idea.',
   ['Starvation', 'Aging', 'periodic priority boost'], 'Wait longer → priority rises', 'flow',
   ['Starvation vs deadlock?']),
 Q('q-rr-quantum', 'How do you choose the time quantum in Round Robin?',
   'It is a trade-off. **Too small** and context-switch overhead dominates (the CPU spends its time switching). **Too large** and RR degenerates into FCFS with poor response time. A good quantum is much larger than the switch cost and long enough that most CPU bursts (≈ 80%) finish within one quantum — typically tens of milliseconds.',
   ['Too small', 'Too large', 'degenerates into FCFS'], 'Small = overhead; big = FCFS', 'compare',
   ['What is the average waiting time in RR with q → ∞?']),
 Q('q-mlfq', 'How does a Multilevel Feedback Queue work?',
   'Several queues with decreasing priority and increasing quantum. New jobs start at the top; a job that **uses its whole quantum is demoted**, a job that **gives up the CPU early (I/O) keeps its level**, so interactive work stays responsive and CPU hogs sink. A **periodic boost** moves everyone back up to prevent starvation, and CPU time is accounted per level so jobs can\'t game it by yielding just before the quantum ends.',
   ['uses its whole quantum is demoted', 'gives up the CPU early', 'periodic boost'], 'Hog sinks, interactive floats, boost resets', 'flow',
   ['Why does MLFQ approximate SJF?'], 'intermediate'),
 Q('q-linux-cfs', 'How does the Linux scheduler work today?',
   'Normal tasks use fair-share scheduling. **CFS** (until Linux 6.5) tracks each task\'s **virtual runtime**, weighted by its nice value, keeps runnable tasks in a red-black tree and always runs the one with the smallest vruntime. Since **Linux 6.6** the default is **EEVDF**, which keeps weighted fairness but picks the eligible task with the earliest virtual deadline for better latency. Real-time policies `SCHED_FIFO`/`SCHED_RR` always run before normal tasks.',
   ['CFS', 'virtual runtime', 'red-black tree', 'EEVDF'], 'Smallest vruntime runs (CFS) → earliest deadline (EEVDF)', 'flow',
   ['What does the nice value change?'], 'advanced'),
 Q('q-srtf-example', 'P1(0,8), P2(1,4), P3(2,9), P4(3,5) as (arrival, burst). What is the average waiting time under SRTF?',
   'Gantt: P1 0–1, P2 1–5 (P2\'s 4 < P1\'s remaining 7), P4 5–10, P1 10–17, P3 17–26. Waiting = (completion − arrival) − burst: P1 = 17 − 0 − 8 = 9, P2 = 5 − 1 − 4 = 0, P3 = 26 − 2 − 9 = 15, P4 = 10 − 3 − 5 = 2. **Average = 26 / 4 = 6.5** (FCFS gives 8.75, non-pre-emptive SJF 7.75, RR q=4 11.75).',
   ['Gantt', 'Average = 26 / 4 = 6.5'], 'Gantt → completion → TAT → WT', 'number',
   ['What changes with non-pre-emptive SJF?'], 'intermediate'),
 Q('q-cpu-throttling', 'Why can a container with low average CPU still show latency spikes?',
   'A CPU **limit** is enforced by the CFS bandwidth controller as a **quota per 100 ms period**. A multi-threaded JVM (request threads, GC, JIT) can burn the whole quota in the first few milliseconds of a period and is then **throttled** until the next period starts — requests stall even though the average utilisation looks low. Check `nr_throttled` in `cpu.stat`; fix by raising or removing the limit, reducing parallel threads, or setting `-XX:ActiveProcessorCount`.',
   ['quota per 100 ms period', 'throttled', 'nr_throttled'], 'Limit = quota per 100 ms → throttling', 'warn',
   ['CPU request vs CPU limit?'], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'TAT = completion − arrival; WT = TAT − burst; response = first run − arrival.',
  'Non-pre-emptive: FCFS, SJF. Pre-emptive: SRTF, RR, pre-emptive priority, CFS/EEVDF.',
  'FCFS → convoy effect. SJF optimal non-pre-emptive; SRTF optimal overall — but needs burst prediction (exponential average).',
  'Priority & SJF can starve; aging raises priority while waiting.',
  'RR: best response time; q too small = overhead, too large = FCFS.',
  'MLFQ: full quantum → demote; early yield → stay; periodic boost.',
  'Linux: CFS (smallest vruntime, RB-tree) → EEVDF default since 6.6; SCHED_FIFO/RR are real-time.',
  'Container CPU limit = CFS quota per 100 ms → throttling; requests = weight under contention.',
 ],
 'traps': ['Only arrived jobs can be scheduled in SJF.', 'RR is not best for waiting time.', 'Java thread priorities are hints only.'],
 'compare': [{'title': 'Algorithms at a glance', 'headers': ['', 'Pre-empt', 'Strength', 'Weakness'],
   'rows': [['FCFS', 'No', 'Simple', 'Convoy'], ['SJF / SRTF', 'No / Yes', 'Min avg wait', 'Starvation, needs prediction'],
            ['Priority', 'Either', 'Importance', 'Starvation → aging'], ['RR', 'Yes', 'Response time', 'Quantum tuning'], ['MLFQ', 'Yes', 'Adapts', 'Complex']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'text', 'caption': 'Worked example answers', 'code': 'P1(0,8) P2(1,4) P3(2,9) P4(3,5)\nFCFS 8.75 | SJF 7.75 | SRTF 6.5 | RR(q=4) 11.75'}],
 'topQuestions': [
  {'q': 'Which minimises average waiting time?', 'a': 'SJF (non-pre-emptive), SRTF overall — needs burst prediction.', 'followUps': ['How is the burst predicted?']},
  {'q': 'Quantum too small/large?', 'a': 'Small = switching overhead; large = FCFS.', 'followUps': []}],
 'memoryCue': 'Supermarket checkout: FCFS = one queue (stuck behind the full trolley = convoy), SJF = express lane, RR = everyone scans 4 items then rejoins, MLFQ = the store moves big shoppers to slower lanes.',
 'sheet': [
  'WT = TAT − burst; TAT = completion − arrival.',
  'SRTF optimal avg wait, RR best response, FCFS convoy, priority needs aging.',
  'Linux: CFS vruntime → EEVDF (6.6+).',
  'K8s CPU limit = CFS quota → throttling spikes.',
 ],
}

build(T, [
 ('site (313 pages)', 'no OS scheduling page (only DSA "Task Scheduler" / HLD job scheduling — different concept)', 'none'),
 ('pdf:* inventories', 'no CPU-scheduling question found', 'none'),
 ('site:lecture-49.html', 'Thread.yield / priorities as scheduler hints (Java view)', 'not linked — Java-specific'),
])
