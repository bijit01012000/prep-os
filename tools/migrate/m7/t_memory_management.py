from lib import *
T = base('cs-fundamentals', 'os', 'memory-management', 'Memory Management: Paging, Segmentation, Virtual Memory & Page Replacement',
  'How logical addresses become physical ones (paging, TLB, segmentation), what virtual memory and a page fault really are, FIFO / LRU / Optimal with worked counts and Belady\'s anomaly, and thrashing — with the JVM/container angle.',
  'Operating Systems', 3, ['os', 'memory', 'paging', 'virtual-memory', 'lru', 'thrashing', 'tlb'],
  [src('site:lecture-45.html', 'Lecture 45 · Java Memory Management (JVM runtime data areas — JVM view, not OS paging)', SITE + 'lecture-45.html')],
  ['cs-fundamentals.os.processes-threads', 'docker-k8s.k8s.scaling-resources-hpa'], 'intermediate', 25)

T['learn'] = [
 H('Overview', 'overview'),
 M('''Every process sees its own **logical (virtual) address space** starting at 0. The **MMU** (memory-management unit) translates each logical address to a **physical** one on every access. That indirection gives three things: **isolation** (a process can't touch another's memory), **relocation** (code runs wherever it is loaded) and **virtual memory** (only the parts in use need to be in RAM).

Early systems allocated each process one **contiguous** block → **external fragmentation** (enough free memory in total, but in holes too small to use). Paging and segmentation are the two ways to break that contiguity.'''),
 CMP([('Internal fragmentation', 'Wasted space **inside** an allocated unit — e.g. a 4 KB page holding 1 KB of data. Caused by **fixed-size** units (paging).'),
      ('External fragmentation', 'Free memory **between** allocations, too scattered to satisfy a request. Caused by **variable-size** units (segmentation, contiguous allocation). Fixed by compaction or paging.')]),
 H('Paging', 'paging'),
 M('''Split logical memory into fixed-size **pages** and physical memory into same-size **frames** (typically **4 KB**). A per-process **page table** maps page → frame. A logical address = **page number | offset**; the offset is copied unchanged.

*Example:* 32-bit addresses, 4 KB pages → offset = 12 bits (2¹² = 4096), page number = 20 bits → up to 2²⁰ ≈ 1 M page-table entries per process. Each entry also carries **valid/present, dirty, referenced (accessed), protection (R/W/X)** bits.'''),
 ST([('Split the address', 'page number p = high bits, offset d = low 12 bits.'),
     ('Check the TLB', 'The **Translation Look-aside Buffer** is a small, fast cache of recent page → frame mappings. Hit → frame in ~1 cycle.'),
     ('TLB miss → walk the page table', 'Extra memory access(es) to read the entry; then cache it in the TLB.'),
     ('Present bit = 0 → page fault', 'The page is not in RAM (see Virtual memory below).'),
     ('Physical address = frame × page size + d', '')], 'Address translation'),
 CO('note', 'Effective access time (EAT)', '''With TLB lookup t, memory access m and TLB hit ratio h (single-level table):
`EAT = h·(t + m) + (1 − h)·(t + 2m)`
e.g. t = 20 ns, m = 100 ns, h = 0.8 → 0.8·120 + 0.2·220 = **140 ns** (vs 200 ns with no TLB). Real TLB hit rates are > 99%, which is why paging is affordable.'''),
 M('''**Page-table size problem:** a flat table for a 64-bit space is impossible, so CPUs use **multi-level (hierarchical) page tables** — x86-64 uses 4 levels (5 with LA57) — where unused regions need no lower-level tables. Alternatives: **inverted page table** (one entry per physical frame, searched by hash). **Huge pages** (2 MB / 1 GB) cover more memory per TLB entry → fewer TLB misses for big heaps (JVM `-XX:+UseLargePages`, or transparent huge pages).'''),
 H('Segmentation', 'segmentation'),
 M('''Divide the program into **variable-size logical segments** — code, data, heap, stack — matching the programmer's view. A logical address is **(segment, offset)**; the **segment table** holds **base and limit** for each; offset ≥ limit → segmentation fault (trap). Segments make sharing and protection natural (share the code segment read-only) but cause **external fragmentation**. Real systems combined both (**segmented paging**: each segment is paged); x86-64 essentially uses a flat model, so modern OSes rely on **paging** — "segmentation fault" today usually means an invalid page access.'''),
 TB(['', 'Paging', 'Segmentation'],
    [['Unit size', 'Fixed (pages/frames)', 'Variable (logical segments)'],
     ['Visible to programmer', 'No', 'Yes (code, data, stack)'],
     ['Fragmentation', 'Internal (last page)', 'External'],
     ['Address', 'page # + offset', 'segment # + offset (base + limit check)'],
     ['Sharing / protection', 'Per page', 'Per logical unit — more natural'],
     ['Used today', 'Yes — everywhere', 'Mostly legacy; combined with paging']]),
 H('Virtual memory and demand paging', 'virtual-memory'),
 M('''**Virtual memory** lets a process's address space be larger than physical RAM: pages are loaded **on demand**, rarely used pages live on disk (swap / the file they were mapped from). Benefits: programs bigger than RAM, more processes in memory (higher multiprogramming), fast `fork` (copy-on-write), memory-mapped files, shared libraries mapped once.'''),
 ST([('Access a page whose present bit is 0', 'MMU raises a **page fault** trap.'),
     ('Kernel checks validity', 'Illegal address → kill the process (SIGSEGV). Legal but not resident → continue.'),
     ('Find a free frame', 'None free → run the **page-replacement** algorithm; if the victim is **dirty**, write it back first.'),
     ('Read the page from disk/swap', 'The process is blocked (context switch) during the I/O.'),
     ('Update the page table (present = 1), restart the instruction', 'The process never notices — except for the latency.')], 'Handling a page fault'),
 CO('tip', 'Minor vs major faults', 'A **minor** fault is satisfied without disk I/O (page already in the page cache, or a fresh zero page). A **major** fault needs disk I/O — milliseconds instead of nanoseconds. That 10⁴–10⁵× gap is why a few major faults per second already hurt latency.'),
 H('Page-replacement algorithms', 'page-replacement'),
 TB(['Algorithm', 'Evict…', 'Notes'],
    [['**FIFO**', 'the page loaded earliest', 'Simple queue; ignores usage; suffers **Belady\'s anomaly**'],
     ['**Optimal (OPT / Belady\'s MIN)**', 'the page not needed for the **longest time in the future**', 'Fewest faults possible; needs the future → only a benchmark'],
     ['**LRU**', 'the page **least recently used**', 'Uses the past to predict the future; close to OPT; exact LRU is costly in hardware'],
     ['**Clock / second chance**', 'first page with reference bit 0 (clear bits as the hand passes)', 'Cheap LRU approximation used by real OSes'],
     ['LFU / MFU', 'least / most frequently used', 'Rarely used alone; old hot pages linger']]),
 C('text', '''Reference string: 7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1     frames = 3
FIFO    -> 15 page faults
LRU     -> 12 page faults
Optimal ->  9 page faults        (OPT <= LRU <= FIFO, typically)

Belady's anomaly (FIFO): 1 2 3 4 1 2 5 1 2 3 4 5
  3 frames -> 9 faults,  4 frames -> 10 faults   (more memory, MORE faults!)
  LRU on the same string: 3 frames -> 10, 4 frames -> 8   (stack algorithm: never worse)''', 'Classic counts — know the method: a fault whenever the page is not in a frame'),
 CO('note', 'Why LRU and OPT never show Belady\'s anomaly', 'They are **stack algorithms**: the set of pages in memory with *n* frames is always a subset of the set with *n + 1* frames, so adding a frame can never add a fault. FIFO doesn\'t have that inclusion property.'),
 C('java', '''// LRU cache in 10 lines: LinkedHashMap in access order + eviction hook
class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int capacity;
    LruCache(int capacity) {
        super(16, 0.75f, true);           // accessOrder = true: get() moves entry to the tail
        this.capacity = capacity;
    }
    @Override protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > capacity;          // evict the head = least recently used
    }
}
// O(1) get/put. Not thread-safe: wrap with Collections.synchronizedMap or use Caffeine in production.''', 'LRU is also the classic interview coding question (HashMap + doubly linked list)'),
 H('Thrashing', 'thrashing'),
 M('''**Thrashing** = the system spends more time paging than executing. Cause: the sum of the processes' **working sets** (pages each actively uses) exceeds physical memory, so every fault evicts a page that is needed again almost immediately. Classic spiral: CPU utilisation drops → the scheduler admits more processes to "use the idle CPU" → even fewer frames each → more faults.

**Fixes:** reduce the degree of multiprogramming (suspend/swap out whole processes), the **working-set model** (only run a process if its working set fits), **page-fault-frequency** control (give frames to processes faulting too often, take from those faulting rarely), better locality in code, or simply more RAM.'''),
 CO('realworld', 'JVM and containers', '''- A JVM heap that is partly **swapped out** turns GC into a disaster: a full GC touches every live page → thousands of major faults → multi-second pauses. Servers running JVMs usually disable swap or keep `vm.swappiness` low.
- Kubernetes historically requires swap off on nodes; a container that exceeds its memory **limit** isn't paged — it is **OOMKilled** (exit code 137).
- Size the heap below the container limit (`-XX:MaxRAMPercentage=75`) to leave room for Metaspace, thread stacks, direct buffers and code cache.'''),
 C('bash', '''free -h                         # RAM, swap used
vmstat 1                        # si/so = swap-in/out per second (should be ~0)
sar -B 1                        # majflt/s = major page faults
grep -E 'VmRSS|VmSwap' /proc/<pid>/status
getconf PAGESIZE                # 4096''', 'Spotting paging problems'),
 CO('mistake', 'Common mistakes', '''- Saying paging causes external fragmentation — it causes only **internal** fragmentation.
- Thinking Optimal is implementable — it needs future references; it is the yardstick.
- Forgetting that a page fault is not an error; a **segfault** (invalid access) is.
- Confusing the JVM heap (managed by GC inside the process) with OS paging (the kernel managing the process's pages).'''),
 SEE('**Java notes — [Lecture 45 · Java Memory Management](' + SITE + 'lecture-45.html)** for the JVM runtime areas (heap, stacks, Metaspace) that sit *on top of* OS virtual memory.'),
]

T['questions'] = [
 Q('q-paging-vs-seg', 'What is the difference between paging and segmentation?',
   'Paging divides memory into **fixed-size** pages/frames that are invisible to the programmer; it eliminates external fragmentation but has **internal fragmentation** in the last page. Segmentation divides a program into **variable-size** logical units (code, data, stack) with base + limit; it matches the programmer\'s view and makes sharing/protection natural, but suffers **external fragmentation**. Modern OSes rely on paging (x86-64 is essentially flat), historically combined as segmented paging.',
   ['fixed-size', 'internal fragmentation', 'variable-size', 'external fragmentation'], 'Paging = fixed, internal waste; segments = variable, external holes', 'compare',
   ['What does "segmentation fault" mean on a paging-only system?']),
 Q('q-address-translation', 'How is a logical address translated, and what does the TLB do?',
   'The address is split into **page number and offset** (4 KB pages → 12-bit offset). The MMU first checks the **TLB**, a small cache of recent page → frame mappings. On a hit the frame is known immediately; on a miss it **walks the page table** in memory, then caches the entry. If the entry\'s present bit is 0 a page fault is raised. Physical address = frame × page size + offset. With TLB 20 ns, memory 100 ns and 80% hits, effective access time = 0.8·120 + 0.2·220 = **140 ns**.',
   ['page number and offset', 'TLB', 'walks the page table', '140 ns'], 'Split → TLB → walk → frame + offset', 'flow',
   ['Why do multi-level page tables save memory?', 'What are huge pages good for?'], 'intermediate'),
 Q('q-virtual-memory', 'What is virtual memory and why is it useful?',
   'Virtual memory gives each process its own large address space that is mapped to physical RAM **page by page, on demand**; pages not in use can stay on disk. Benefits: **isolation** between processes, programs **larger than RAM**, more processes resident at once, cheap `fork` via copy-on-write, memory-mapped files and shared libraries loaded once.',
   ['page by page, on demand', 'isolation', 'larger than RAM'], 'Each process: own big map, loaded on demand', 'list',
   []),
 Q('q-page-fault', 'What happens on a page fault?',
   'The MMU traps to the kernel. The kernel checks the address is **valid** (invalid → SIGSEGV), finds a free frame or **evicts a victim** via the replacement algorithm (writing it back if **dirty**), reads the page from disk or swap while the process is blocked, sets the **present bit** in the page table and **restarts the instruction**. A minor fault needs no disk I/O; a major fault does and costs milliseconds.',
   ['valid', 'evicts a victim', 'dirty', 'present bit', 'restarts the instruction'], 'Trap → validate → frame → load → map → retry', 'flow',
   ['Minor vs major page fault?'], 'intermediate'),
 Q('q-replacement', 'Compare FIFO, LRU and Optimal page replacement.',
   '**FIFO** evicts the oldest-loaded page — simple but ignores usage and can show Belady\'s anomaly. **Optimal** evicts the page used farthest in the future — the minimum possible faults, but needs future knowledge so it is only a benchmark. **LRU** evicts the least recently used page — uses recent past as a predictor and comes close to Optimal; real OSes approximate it with the **Clock (second-chance)** algorithm using reference bits. For 7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1 with 3 frames: FIFO 15, LRU 12, Optimal 9 faults.',
   ['FIFO', 'Optimal', 'LRU', 'Clock (second-chance)', 'FIFO 15, LRU 12, Optimal 9'], 'OPT 9 < LRU 12 < FIFO 15', 'compare',
   ['How does the Clock algorithm work?']),
 Q('q-belady', 'What is Belady\'s anomaly?',
   'With **FIFO**, giving a process **more frames can increase the number of page faults**. Example: 1 2 3 4 1 2 5 1 2 3 4 5 → 9 faults with 3 frames, 10 with 4. LRU and Optimal are **stack algorithms** — pages held with n frames are always a subset of those held with n + 1 — so they never show it.',
   ['FIFO', 'more frames can increase the number of page faults', 'stack algorithms'], 'FIFO: more frames, more faults', 'warn',
   [], 'intermediate'),
 Q('q-lru-cache', 'Implement an LRU cache with O(1) get and put.',
   'Combine a **HashMap** (key → node, O(1) lookup) with a **doubly linked list** ordered by recency: `get` moves the node to the head; `put` inserts at the head and, when over capacity, removes the **tail** (least recently used). In Java the shortcut is `LinkedHashMap` with `accessOrder = true` and `removeEldestEntry` returning `size() > capacity`. For concurrent production use, Caffeine (Window-TinyLFU) beats plain LRU.',
   ['HashMap', 'doubly linked list', 'tail', 'accessOrder = true', 'removeEldestEntry'], 'HashMap + doubly linked list; evict tail', 'list',
   ['How would you make it thread-safe?', 'Why does Caffeine use TinyLFU instead of LRU?'], 'intermediate',
   [('java', '''class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int cap;
    LruCache(int cap) { super(16, 0.75f, true); this.cap = cap; }
    @Override protected boolean removeEldestEntry(Map.Entry<K, V> e) { return size() > cap; }
}''')]),
 Q('q-thrashing', 'What is thrashing, how do you detect it and how do you fix it?',
   'Thrashing is when the system spends most of its time **paging instead of executing**, because the combined **working sets** of running processes exceed physical memory. Signs: CPU utilisation collapses while disk/swap I/O and **major page faults** soar (`vmstat` si/so, `sar -B`). Fixes: **reduce the degree of multiprogramming** (suspend processes), working-set or page-fault-frequency allocation, improve locality, or add RAM. For JVMs: avoid swap and size heap below the container limit.',
   ['paging instead of executing', 'working sets', 'major page faults', 'reduce the degree of multiprogramming'], 'Working sets > RAM → fault storm', 'warn',
   ['Why does adding processes make thrashing worse?'], 'intermediate'),
 Q('q-fragmentation', 'Internal vs external fragmentation — which does paging have?',
   '**Internal** fragmentation is unused space inside an allocated unit (a 4 KB page holding 1 KB). **External** fragmentation is free memory split into holes too small to use between allocations. **Paging has only internal fragmentation** (on average half a page per region), because any free frame can hold any page. Segmentation and contiguous allocation suffer external fragmentation, fixed by compaction.',
   ['Internal', 'External', 'Paging has only internal fragmentation'], 'Inside the box vs between the boxes', 'compare',
   []),
 Q('q-jvm-swap', 'Why are swap and JVMs a bad mix, and what happens in Kubernetes instead?',
   'A garbage collector touches large parts of the heap; if those pages are swapped out, every touch is a **major page fault**, so GC pauses grow from milliseconds to seconds. So JVM servers run with swap off or low `vm.swappiness`. In Kubernetes, a container exceeding its memory limit isn\'t paged out but **OOMKilled** (exit code 137) — set `-XX:MaxRAMPercentage` (e.g. 75) so heap + non-heap fit under the limit.',
   ['major page fault', 'OOMKilled', 'MaxRAMPercentage'], 'GC + swap = fault storm; K8s kills instead', 'warn',
   ['What else besides heap counts towards a container\'s memory?'], 'advanced'),
]

T['revise'] = {
 'mustKnow': [
  'MMU translates logical → physical on every access; gives isolation, relocation, virtual memory.',
  'Paging: fixed pages ↔ frames; address = page # + offset (4 KB → 12-bit offset); internal fragmentation only.',
  'TLB caches translations; EAT = h(t+m) + (1−h)(t+2m). Multi-level tables & huge pages handle big spaces.',
  'Segmentation: variable logical segments with base+limit; external fragmentation; mostly legacy.',
  'Virtual memory = demand paging; page fault → validate → frame (evict, write if dirty) → load → restart.',
  'FIFO (simple, Belady), OPT (future, benchmark), LRU (past, near-OPT), Clock (real-world LRU approx).',
  '3 frames, classic string: FIFO 15, LRU 12, OPT 9. Belady: FIFO 3→9, 4→10 faults.',
  'LRU cache = HashMap + doubly linked list; Java: LinkedHashMap(accessOrder=true) + removeEldestEntry.',
  'Thrashing: working sets > RAM; fix by lowering multiprogramming, working-set / PFF, more RAM.',
  'JVM: no swap; container over limit → OOMKilled (137); MaxRAMPercentage ~75.',
 ],
 'traps': ['Paging ≠ external fragmentation.', 'Page fault is normal; segfault is the error.', 'Only FIFO shows Belady\'s anomaly (not LRU/OPT).'],
 'compare': [{'title': 'Paging vs segmentation', 'headers': ['', 'Paging', 'Segmentation'],
   'rows': [['Size', 'Fixed', 'Variable'], ['Fragmentation', 'Internal', 'External'], ['Programmer-visible', 'No', 'Yes']]}],
 'complexity': [{'op': 'LRU cache get/put', 'value': 'O(1)', 'note': 'HashMap + doubly linked list'}],
 'codePatterns': [{'lang': 'java', 'caption': 'LRU via LinkedHashMap', 'code': 'new LinkedHashMap<>(16, 0.75f, true) {\n  protected boolean removeEldestEntry(Map.Entry e) { return size() > cap; }\n};'}],
 'topQuestions': [
  {'q': 'Paging vs segmentation?', 'a': 'Fixed invisible pages (internal frag) vs variable logical segments (external frag).', 'followUps': []},
  {'q': 'What is thrashing?', 'a': 'Working sets exceed RAM → more time paging than running.', 'followUps': ['How to fix?']}],
 'memoryCue': 'Library desk: RAM is your desk, disk is the stacks. Paging = same-size folders; LRU = return the folder you haven\'t opened longest; thrashing = desk too small, you spend all day walking to the stacks.',
 'sheet': [
  'Address = page # + offset; TLB hit avoids the page-table walk.',
  'Paging → internal frag; segmentation → external frag.',
  'Faults (3 frames, classic string): OPT 9 < LRU 12 < FIFO 15; Belady only in FIFO.',
  'Thrashing = Σ working sets > RAM; reduce multiprogramming.',
  'LRU cache = HashMap + DLL (LinkedHashMap accessOrder).',
 ],
}

build(T, [
 ('site:lecture-45.html', 'JVM runtime data areas (heap/stack/metaspace) — JVM, not OS paging', 'see-also note'),
 ('site:lecture-46.html', 'Java heap deep dive / GC — JVM-specific', 'not linked — different level'),
 ('pdf:Step-4-Core-Java-L4#Q44', 'reference types & GC — JVM', 'none'),
 ('pdf:* / site', 'no OS paging / page-replacement / thrashing content found', 'none'),
])
