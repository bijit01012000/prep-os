META = dict(slug='distributed-systems', title='Distributed Systems Theory for Seniors', order=60, subgroup='Distributed Systems',
  summary='CAP and PACELC done precisely, consistency models, Raft, quorums, clocks, fencing tokens, replication, CRDTs and multi-region trade-offs.',
  tags=['distributed-systems', 'consistency', 'consensus'],
  intro='This is the theory that separates senior from staff answers in design rounds. Interviewers check whether you can name the exact consistency guarantee a feature needs, explain how consensus elects a leader and replicates a log, and reason about clocks, partial failure and split brain. Vague phrases like "strongly consistent" get probed: strong in what sense, under which failure?')
Q = [
dict(q='What does the CAP theorem actually say, and why is PACELC a more useful framing?', p=0, d='intermediate', i='compare',
 a='''CAP: when a **network partition** happens, a replicated system must choose between **consistency** (linearizable reads and writes) and **availability** (every non-failed node answers). It says nothing about normal operation, and "pick 2 of 3" is misleading because partitions are not optional.

**PACELC** adds the everyday trade-off: if Partitioned, choose A or C; **Else** (normal operation), choose **Latency** or Consistency, since synchronous replication across replicas costs time.

Examples:
- Cassandra and DynamoDB (default settings): PA/EL — stay available and fast, accept stale reads.
- Spanner, CockroachDB, etcd: PC/EC — consensus on every write, higher latency.
- MongoDB with majority read/write concerns behaves closer to PC/EC.

In interviews, decide per feature: a like counter can be AP; a balance or inventory decrement needs C.''',
 f=['Is a single-node PostgreSQL CA?', 'Which parts of a ride-hailing app need C, and which can be A?'],
 k=['network partition', 'PACELC', 'Latency'], h='Partition: A or C; else: latency or consistency'),
dict(q='Explain the consistency models from linearizable to eventual, and give a user-facing example of each.', p=0, d='advanced', i='list',
 a='''- **Linearizable**: every operation appears to happen at one instant between its start and end; everyone sees the latest write. Needed for locks, leader election, unique usernames, balances.
- **Sequential**: all nodes see the same order of operations, but not necessarily real-time order.
- **Causal**: operations that are causally related are seen in order (a reply never appears before the comment it answers); concurrent ones may differ.
- Session guarantees: **read-your-writes** (I see my own profile edit), **monotonic reads** (I never see time go backwards between refreshes), monotonic writes, writes-follow-reads.
- **Eventual**: if writes stop, replicas converge; no ordering promises meanwhile. Fine for view counts or recommendations.

Stronger models cost latency and availability. Senior answers name the weakest model that keeps the feature correct.''',
 f=['Is serializability the same as linearizability?', 'How would you provide read-your-writes on top of async replicas?'],
 k=['Linearizable', 'Causal', 'read-your-writes'], h='Linear, sequential, causal, session, eventual: pick the weakest that works'),
dict(q='How does Raft elect a leader and replicate the log, and why does it need a majority?', p=0, d='advanced', i='flow',
 a='''Nodes are followers, candidates or a leader, and time is divided into numbered **terms**.
1. **Election**: a follower that hears no heartbeat within a randomised timeout becomes a candidate, increments the term and requests votes. A node votes once per term, and only for a candidate whose log is at least as up to date as its own. A **majority** of votes makes it leader.
2. **Replication**: clients send writes to the leader, which appends them to its log and sends `AppendEntries` to followers. An entry is **committed** once stored on a majority; then it is applied to the state machine and acknowledged.
3. Followers with conflicting entries are overwritten by the leader's log.

A majority is required because any two majorities overlap in at least one node, so a new leader always has every committed entry and two leaders cannot both commit in the same term. With 5 nodes, 2 failures are tolerated.''',
 f=['Why are election timeouts randomised?', 'Why do clusters use odd numbers of nodes?'],
 k=['terms', 'majority', 'committed'], h='Timeout, vote by term, commit on majority; majorities overlap'),
dict(q='In a leaderless store with N replicas, what do R + W > N quorums guarantee and what do they not?', p=1, d='advanced', i='warn',
 a='''With N replicas, writing to W nodes and reading from R nodes where **R + W > N** (for example N=3, W=2, R=2) means every read set overlaps every successful write set, so a read normally sees the latest acknowledged value (choose by version or timestamp).

What it does **not** guarantee:
- **Linearizability**: concurrent reads during a write can see the new value on one read and the old one on the next.
- A write that failed on most nodes may still be present on some and appear later.
- With **sloppy quorums** and hinted handoff (writing to substitute nodes during failures), the overlap property is lost.
- Concurrent writes need conflict resolution; last-write-wins silently drops data when clocks disagree.

Tuning: W=N, R=1 for fast reads; W=1 for fast, risky writes. Read repair and anti-entropy (Merkle trees) fix divergence.''',
 f=['What is hinted handoff?', 'How do Merkle trees speed up anti-entropy?'],
 k=['R + W > N', 'Linearizability', 'sloppy quorums'], h='Overlap gives freshness, not linearizability'),
dict(q='Why can you not order events with wall-clock timestamps, and what do Lamport clocks, vector clocks and hybrid logical clocks solve?', p=1, d='advanced', i='compare',
 a='''Server clocks drift and get stepped by NTP, so a later event can carry an earlier timestamp; **last-write-wins** by wall time then loses data.

- **Lamport clock**: a counter incremented on each event and set to max(local, received) + 1 on message receipt. If A happened-before B, then L(A) < L(B), but the reverse does not hold, so it cannot detect concurrency. Gives a total order.
- **Vector clock**: one counter per node. Comparing vectors tells you whether A happened before B, B before A, or they are **concurrent** (a conflict to resolve). Size grows with the number of nodes.
- **Hybrid logical clock**: combines physical time with a logical counter, so timestamps stay close to wall time but respect causality. Used by CockroachDB and others.
- Google's **TrueTime** exposes clock uncertainty and waits it out to give globally ordered commit timestamps.''',
 f=['Why does last-write-wins lose data?', 'How do vector clocks help a shopping cart merge?'],
 k=['last-write-wins', 'Lamport clock', 'concurrent'], h='Wall clocks lie; Lamport orders, vectors detect concurrency'),
dict(q='Why is a distributed lock with a lease unsafe on its own, and how do fencing tokens fix it?', p=0, d='advanced', i='warn',
 a='''A lease lock (Redis `SET key value NX PX 30000`, or a ZooKeeper/etcd lease) expires automatically so a crashed holder does not block forever. The problem: the holder can **pause** (a long GC, VM freeze, network delay) past the lease. The lock expires, client B acquires it, then A wakes up still believing it holds the lock, and both write — corrupting data.

**Fencing token**: the lock service returns a monotonically increasing number with each grant (33, then 34). Every write to the protected resource carries the token, and the resource **rejects** writes with a token lower than the highest it has seen. A's late write with 33 is refused after B wrote with 34.

This requires the storage to check tokens (a conditional update `WHERE token < :t`). For correctness-critical locks use a consensus-backed store (etcd, ZooKeeper); Redis locks are fine for efficiency-only purposes (avoiding duplicate work).''',
 f=['Is Redlock safe for correctness?', 'Can a database row with a version number act as a fencing token?'],
 k=['pause', 'Fencing token', 'rejects'], h='Leases expire during pauses; storage must check the token'),
dict(q='How do distributed systems detect failures, and why can you not tell a slow node from a dead one?', p=1, d='intermediate', i='flow',
 a='''Nodes send **heartbeats**; if none arrive within a timeout, the peer is suspected dead. In an asynchronous network a message can be delayed arbitrarily, so a missing heartbeat might mean a crash, a GC pause, a full network queue or a partition — you **cannot distinguish slow from dead** with certainty.

Consequences and practice:
- Timeouts trade fast failover against false positives. Too short causes flapping and needless leader elections; too long means slow recovery.
- **Phi accrual** detectors (Cassandra, Akka) output a suspicion level based on the observed heartbeat distribution instead of a fixed timeout.
- Because suspicion may be wrong, the system must stay safe if the "dead" node comes back: use terms or epochs, fencing tokens and quorum decisions, never just "I did not hear from the leader so I am leader".''',
 f=['How do you pick an election timeout for Raft?', 'What is a gray failure?'],
 k=['heartbeats', 'cannot distinguish slow from dead', 'Phi accrual'], h='Missing heartbeat is suspicion, not proof'),
dict(q='What do the Two Generals problem and the FLP impossibility result mean in practice?', p=2, d='advanced', i='list',
 a='''- **Two Generals**: two parties communicating over an unreliable channel can never be certain they agree, because the last acknowledgement could always be lost. Practical meaning: you cannot get exactly-once delivery from the network alone. Systems use **retries plus idempotency** (at-least-once delivery, effectively-once processing).
- **FLP**: in a fully asynchronous system where even one process may crash, no deterministic algorithm can guarantee consensus terminates. Practical meaning: real protocols (Raft, Paxos) are always **safe** (never decide two different values) but rely on timeouts and partial synchrony to make progress; during bad network periods they may stall rather than be wrong.

Interview takeaway: design for safety first, accept that liveness depends on timing, and never promise exactly-once without idempotent processing.''',
 f=['How does TCP relate to the Two Generals problem?', 'What is partial synchrony?'],
 k=['Two Generals', 'retries plus idempotency', 'safe'], h='Never certain over lossy links; consensus is safe, not always live'),
dict(q='Single-leader, multi-leader or leaderless replication: when would you use each?', p=0, d='intermediate', i='compare',
 a='''- **Single-leader** (PostgreSQL, MySQL, Kafka partitions): all writes go to one node; followers replicate. Simple and consistent writes; reads can scale on replicas with lag. Failover must avoid split brain.
- **Multi-leader** (multi-region active-active, offline-first apps): each region accepts writes and replicates to the others asynchronously. Low local write latency and region independence, but **write conflicts** must be resolved: last-write-wins, application merge rules or CRDTs. Avoid it for data with invariants (uniqueness, balances) unless writes for a key are routed to one home region.
- **Leaderless** (Cassandra, DynamoDB-style): clients write to several replicas with quorums. High availability and no failover, but weaker consistency and read repair.

Choose by write location, conflict tolerance and the invariants you must protect.''',
 f=['How would you guarantee unique usernames with multi-leader replication?', 'What is replication lag and how do you monitor it?'],
 k=['Single-leader', 'write conflicts', 'Leaderless'], h='One writer, many writers with conflicts, or quorums'),
dict(q='What are CRDTs, and where do they make sense?', p=2, d='advanced', i='list',
 a='''A **CRDT** (conflict-free replicated data type) is a data structure designed so replicas can be updated independently and **merged deterministically**: the merge is commutative, associative and idempotent, so every replica converges to the same value regardless of order or duplicates.

Examples:
- **G-Counter**: one count per replica, value = sum, merge = element-wise max. A PN-Counter adds decrements.
- **OR-Set**: adds and removes tagged with unique ids so concurrent add/remove resolves predictably.
- LWW-register, sequence CRDTs for collaborative text.

Good fits: collaborative editing, offline-first mobile apps, multi-region counters and presence, shopping carts.

Limits: they cannot enforce global invariants such as "stock never below zero" or uniqueness; metadata can grow (tombstones); and the merged result may be surprising to users, so the semantics need product agreement.''',
 f=['Why is merge idempotence important with at-least-once delivery?', 'How would you implement a distributed like counter as a CRDT?'],
 k=['CRDT', 'merged deterministically', 'G-Counter'], h='Merge in any order, always converge; no global invariants'),
dict(q='A user updates their profile, refreshes, and sees the old value. What is happening and how do you fix it?', p=1, d='intermediate', i='flow',
 a='''Classic **replication lag**: the write went to the primary, the refresh read from an asynchronous replica that had not applied it yet. It violates **read-your-writes**.

Fixes, from simple to sophisticated:
- Read the user's **own data from the primary** (or for a short window, for example 10 s, after they write).
- Track the write's position (PostgreSQL LSN, MySQL GTID) in the session or a cookie, and read from a replica only once it has caught up to that position, else fall back to the primary.
- Sticky routing: pin a user's session to one replica for monotonic reads.
- Update the UI optimistically from the write response instead of re-reading.
- If caches are involved, update or invalidate the cache in the write path so the stale copy is not served.

Also monitor replica lag and remove lagging replicas from the read pool.''',
 f=['How does this change with a cache in front of the database?', 'What is a monotonic reads violation?'],
 k=['replication lag', 'read-your-writes', 'own data from the primary'], h='Lagging replica; read own writes from primary or wait for LSN'),
dict(q='How do distributed SQL databases like Spanner or CockroachDB give serializable transactions across nodes?', p=2, d='advanced', i='flow',
 a='''- Data is split into **ranges** (shards); each range is replicated with its own **Raft** (or Paxos) group, so each range has a leader and a consistent log.
- A transaction touching several ranges uses a **two-phase commit** coordinated over these replicated groups. Because every participant is itself a fault-tolerant Raft group, the classic 2PC weakness of a crashed participant or coordinator blocking forever is largely removed.
- Ordering uses timestamps: Spanner's TrueTime with commit-wait, CockroachDB's hybrid logical clocks with uncertainty intervals and transaction restarts.
- MVCC lets reads at a timestamp proceed without blocking writers.

Trade-offs: higher write latency (consensus round trips, worse across regions), retries on contention, and data placement (regional tables, follower reads) matters for performance. Use them when you need SQL and strong consistency at a scale beyond one primary.''',
 f=['Why is cross-region write latency unavoidable here?', 'What are follower reads?'],
 k=['ranges', 'Raft', 'two-phase commit'], h='Raft per range, 2PC across ranges, timestamps for order'),
dict(q='What is a gossip protocol and where is it used?', p=2, d='intermediate', i='flow',
 a='''In **gossip**, each node periodically picks a few random peers and exchanges state (membership, heartbeats, versions). Information spreads like an epidemic: it reaches all N nodes in about **O(log N)** rounds, with no central coordinator and tolerance of node failures.

Uses:
- Cluster **membership and failure detection** (Cassandra, Consul via SWIM, Redis Cluster's bus).
- Spreading metadata such as schema versions or ring ownership.
- Anti-entropy between replicas.

Trade-offs: eventually consistent views (nodes briefly disagree on membership), background network traffic that grows with cluster size and gossip frequency, and harder debugging. It is great for "who is alive" but not for decisions that need agreement, such as electing a single leader, where you use consensus.''',
 f=['How does SWIM reduce false failure detections?', 'Why not use gossip for leader election?'],
 k=['gossip', 'O(log N)', 'membership and failure detection'], h='Tell a few random peers; everyone knows in log N rounds'),
dict(q='Why is the append-only log such a central idea in databases, Kafka and consensus?', p=1, d='intermediate', i='list',
 a='''A log is an **append-only, ordered** sequence of records with offsets. That simple structure gives:
- **Durability and crash recovery**: databases write changes to a write-ahead log (WAL) before data pages, and replay it after a crash.
- **Replication**: followers apply the leader's log in order (PostgreSQL streaming replication, MySQL binlog, Raft).
- **Ordering**: a single order of events per log or partition, so every consumer derives the same state.
- **Decoupling and replay**: Kafka lets many consumers read the same log at their own pace and rewind to reprocess or rebuild a view.
- **Change data capture**: tools like Debezium turn a database log into an event stream.

Sequential appends are also fast on disk. The trade-off is retention and compaction: logs grow, so they are truncated after snapshots or compacted by key.''',
 f=['What is log compaction in Kafka?', 'How does a database use the WAL for point-in-time recovery?'],
 k=['append-only, ordered', 'write-ahead log', 'Change data capture'], h='Append, order, replay: one idea under DBs, Kafka, Raft'),
dict(q='What are the main challenges of running an active-active multi-region backend?', p=1, d='advanced', i='list',
 a='''- **Data consistency**: cross-region synchronous replication adds 50–200 ms per write; asynchronous replication creates conflicts and lag. Common approach: give each record a **home region** (by user or tenant) that owns writes, and replicate asynchronously elsewhere.
- **Conflict resolution** for data written in several regions: LWW, merges or CRDTs.
- **Global uniqueness** (usernames, idempotency keys) needs one owner region or a consensus-backed store.
- **Routing and failover**: GeoDNS or anycast; decide how traffic moves during a regional outage and test it regularly.
- **Capacity**: each region must absorb a failed region's traffic, so plan for N+1 headroom.
- Data residency rules (for example keeping Indian users' payment data in India), cost of cross-region traffic, and operational complexity of deploying to many regions.

Often active-passive with fast failover gives most of the value at much lower complexity.''',
 f=['How do you test a regional failover?', 'Active-active vs active-passive: how do you decide?'],
 k=['home region', 'Conflict resolution', 'Data residency'], h='Home region per record; conflicts, routing, headroom'),
]
