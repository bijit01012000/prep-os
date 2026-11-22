META = dict(slug='databases', title='Databases: Indexing, Tuning, MVCC & Migrations', order=70, subgroup='Data',
  summary='B-tree and composite indexes, EXPLAIN-driven tuning, LSM vs B-tree, PostgreSQL MVCC and vacuum, zero-downtime migrations, pools and lost updates.',
  tags=['databases', 'sql', 'postgresql'],
  intro='Database questions in senior rounds are practical: why is this query slow, which index would you add and in what column order, how do you stop overselling, and how do you add a column to a billion-row table without downtime. PostgreSQL and MySQL internals (MVCC, vacuum, WAL) come up as follow-ups, and NoSQL questions test whether you model around access patterns.')
Q = [
dict(q='How does a B-tree index work, and how does column order in a composite index affect which queries can use it?', p=0, d='intermediate', i='flow',
 a='''A B-tree index keeps keys **sorted** in a balanced tree of pages; a lookup or range scan costs O(log n) page reads, and leaf pages point to table rows (or, in MySQL InnoDB, secondary indexes store the primary key).

A composite index `(customer_id, status, created_at)` is sorted by customer, then status within customer, then date. It serves:
- `WHERE customer_id = ?` (the **leftmost prefix**)
- `WHERE customer_id = ? AND status = ?`
- `WHERE customer_id = ? AND status = ? ORDER BY created_at DESC` without a sort

It does not help `WHERE status = ?` alone. Rule of thumb: **equality columns first, then the range or sort column**. If the index also contains every selected column (`INCLUDE` in PostgreSQL), it is a **covering index** and the database can do an index-only scan.''',
 f=['Why does a range condition on the second column stop the third column from being used for filtering?', 'What is the cost of adding many indexes?'],
 k=['sorted', 'leftmost prefix', 'covering index'], h='Sorted tree; equality first, range last; cover the select'),
dict(q='A query that used to take 20 ms now takes 4 seconds. How do you diagnose it?', p=0, d='intermediate', i='flow',
 a='''1. Get the actual plan: `EXPLAIN (ANALYZE, BUFFERS)` in PostgreSQL or `EXPLAIN ANALYZE` in MySQL 8.
2. Compare **estimated vs actual rows** at each node. Large gaps mean stale or missing statistics; run `ANALYZE`, or add extended statistics for correlated columns.
3. Look for a **sequential scan** on a big table, a nested loop over many rows, or sorts and hashes spilling to disk (`work_mem`).
4. Ask what changed: data growth or skew (one customer with 10 million rows), a new deploy changing the query or parameters, a dropped index, plan flips caused by generic plans for prepared statements.
5. Check it is not waiting rather than working: lock waits (`pg_stat_activity`, `pg_locks`), I/O saturation, table bloat.
6. Fix the root cause: a better index, a rewritten query (avoid functions on indexed columns, use keyset pagination), or batching.

Use `pg_stat_statements` to find which queries actually consume the most total time.''',
 f=['Why can a prepared statement suddenly pick a bad plan?', 'How do you tell lock waiting from slow execution?'],
 k=['estimated vs actual rows', 'sequential scan', 'pg_stat_statements'], h='EXPLAIN ANALYZE, estimates vs actuals, what changed'),
dict(q='B-tree storage engines vs LSM trees: how do they differ and when would you choose each?', p=1, d='advanced', i='compare',
 a='''- **B-tree** (PostgreSQL, MySQL InnoDB): updates pages in place. Reads are predictable (one path down the tree); writes cause random I/O and page splits. Good for read-heavy OLTP with range queries.
- **LSM tree** (RocksDB, Cassandra, ScyllaDB, many time-series stores): writes go to a memory table plus a log, then flush as immutable sorted files (SSTables) that are **compacted** in the background. Writes are sequential and very fast; reads may check several files (helped by **bloom filters**), and compaction uses CPU and disk bandwidth.

Amplification trade-offs: LSM has lower write amplification but higher read and space amplification until compaction; B-trees the opposite.

Choose LSM for write-heavy workloads (events, metrics, messages, IoT); B-tree for mixed transactional workloads with complex queries.''',
 f=['What is the difference between size-tiered and leveled compaction?', 'Why do LSM stores use bloom filters?'],
 k=['B-tree', 'compacted', 'bloom filters'], h='B-tree updates in place; LSM appends and compacts'),
dict(q='How does MVCC work in PostgreSQL, and why do vacuum and long-running transactions matter?', p=1, d='advanced', i='warn',
 a='''PostgreSQL never updates a row in place. An `UPDATE` writes a **new row version** and marks the old one with the deleting transaction id; every version carries `xmin` (creator) and `xmax` (deleter). Each transaction reads with a **snapshot** and sees only versions committed before it, so readers never block writers.

Old versions that no transaction can see any more are dead tuples. **VACUUM** (usually autovacuum) reclaims them and also freezes old transaction ids to prevent wraparound.

Problems:
- A **long-running transaction** (or an idle-in-transaction session, or a stale replication slot) holds back the oldest visible snapshot, so vacuum cannot clean anything newer and tables and indexes **bloat**.
- Hot, frequently updated tables need tuned autovacuum thresholds.

Monitor `n_dead_tup`, transaction age and long `idle in transaction` sessions; set `idle_in_transaction_session_timeout`.''',
 f=['How does MySQL InnoDB implement MVCC differently (undo logs)?', 'What is transaction id wraparound?'],
 k=['new row version', 'VACUUM', 'long-running transaction'], h='New version per update; vacuum cleans; long transactions block it'),
dict(q='How do you run schema migrations on a large production table with zero downtime?', p=0, d='advanced', i='flow',
 a='''Use **expand and contract** so old and new application versions both work at every step:
1. **Expand**: add the new column as nullable (or with a constant default, which is metadata-only in PostgreSQL 11+ and MySQL 8 instant DDL). Add indexes with `CREATE INDEX CONCURRENTLY` (or online DDL / gh-ost / pt-online-schema-change in MySQL).
2. Deploy code that **writes both** old and new columns.
3. **Backfill** existing rows in small batches (for example 5,000 rows per transaction, with pauses) to avoid long locks and replica lag.
4. Switch reads to the new column; verify.
5. **Contract**: stop writing the old column, then drop it in a later release.

Also: set `lock_timeout` so a migration waiting for a lock does not queue every query behind it, run migrations with Flyway or Liquibase as a separate step, add `NOT NULL` via a validated check constraint first, and never rename a column in one step.''',
 f=['Why can a simple ALTER TABLE block all reads?', 'How do you roll back a migration halfway through?'],
 k=['expand and contract', 'CONCURRENTLY', 'Backfill'], h='Expand, dual write, backfill, switch, contract'),
dict(q='How do you size a database connection pool such as HikariCP, and what does pool exhaustion look like?', p=1, d='intermediate', i='number',
 a='''Bigger is not better: a database with 8 cores can only execute a limited number of queries at once, and extra connections add context switching and lock contention. A common starting point is about **(2 × cores) + effective disks** for the whole database, then divide by the number of application instances. Ten pods with 50 connections each can overwhelm a database that is fastest at 30 active connections.

**Exhaustion** symptoms: requests wait in `getConnection`, `SQLTransientConnectionException: Connection is not available, request timed out`, rising latency with low database CPU, high `hikaricp_connections_pending`.

Causes: slow queries, transactions held open during remote HTTP calls, leaks (connections not closed), sudden concurrency jumps (virtual threads).

Set `connectionTimeout`, `maxLifetime` below the database or proxy timeout, monitor pending/active metrics, and use **PgBouncer** in transaction mode when many services share one PostgreSQL.''',
 f=['Why is calling an external API inside a transaction dangerous?', 'What breaks with PgBouncer transaction pooling (prepared statements, session state)?'],
 k=['(2 × cores) + effective disks', 'Exhaustion', 'PgBouncer'], h='Small pool, total across pods, watch pending'),
dict(q='How do you prevent overselling when many users buy the last units of a product at the same moment?', p=0, d='intermediate', i='compare',
 a='''The bug is a lost update: two transactions read stock = 1, both decrement, both succeed.

Options:
- **Atomic conditional update** (simplest, best for counters):
```sql
UPDATE inventory SET qty = qty - :n
WHERE sku = :sku AND qty >= :n;
```
If zero rows are updated, it is sold out. No read-modify-write race.
- **Pessimistic lock**: `SELECT ... FOR UPDATE` then update in the same transaction; good when several rows or rules must be checked together, but serialises buyers on hot rows.
- **Optimistic lock**: a version column; retry on conflict. Works when conflicts are rare, poorly for flash sales.
- For flash sales at large scale: pre-split stock into buckets, or decrement in Redis with a Lua script as a fast gate and confirm in the database asynchronously, with reconciliation.

Add a `CHECK (qty >= 0)` constraint as a safety net.''',
 f=['How do reservations with expiry work for a checkout flow?', 'How would you handle a sale with 100,000 buyers per second for one SKU?'],
 k=['Atomic conditional update', 'FOR UPDATE', 'CHECK (qty >= 0)'], h='Update where qty >= n; lock or version when rules are complex'),
dict(q='How do database deadlocks occur in application code, and how do you investigate and prevent them?', p=1, d='intermediate', i='flow',
 a='''Typical cause: two transactions lock the same rows in **different orders** (transfer A→B locks A then B, transfer B→A locks B then A). Others: lock escalation from range or gap locks (MySQL `REPEATABLE READ` next-key locks), missing indexes making an update lock many rows, and foreign-key checks taking locks on parent rows.

The database detects the cycle and aborts one transaction with a deadlock error (PostgreSQL `40P01`, MySQL 1213).

Investigate: PostgreSQL logs both statements with `log_lock_waits`; MySQL `SHOW ENGINE INNODB STATUS` shows the latest deadlock with locks held and waited for.

Prevent:
- Lock rows in a **consistent order** (sort ids first).
- Keep transactions short; no network calls inside them.
- Index foreign keys and the columns used in `WHERE` for updates.
- **Retry** deadlock-aborted transactions automatically, a few times — it is an expected, retryable error.''',
 f=['What are gap locks in MySQL?', 'Why do missing indexes increase deadlocks?'],
 k=['different orders', 'consistent order', 'Retry'], h='Same rows, different order; sort, shorten, index, retry'),
dict(q='When would you use table partitioning, and how is it different from sharding?', p=1, d='intermediate', i='compare',
 a='''**Partitioning** splits one logical table into child tables **inside one database server**, typically by range of time (`orders_2026_01`, `orders_2026_02`), by list (region) or by hash.
- **Partition pruning**: a query with `WHERE created_at >= '2026-03-01'` touches only relevant partitions.
- **Retention** becomes cheap: drop or detach an old partition instead of deleting millions of rows (no bloat, no long vacuum).
- Indexes per partition are smaller.
- It does not add CPU, memory or write capacity beyond one server.

**Sharding** splits data **across servers**, each holding a subset of keys, which scales writes and storage but brings cross-shard queries, distributed transactions, resharding and operational complexity (or a distributed database such as Citus, Vitess or CockroachDB).

Use partitioning first for large time-series or log-like tables; shard only when one primary truly cannot handle the write load.''',
 f=['What happens to queries that do not include the partition key?', 'How would you reshard with minimal downtime?'],
 k=['inside one database server', 'Partition pruning', 'across servers'], h='Partition within a server; shard across servers'),
dict(q='How do you model data in DynamoDB using single-table design?', p=2, d='advanced', i='flow',
 a='''Start from **access patterns**, not entities: list every query the application needs ("get order by id", "orders for a customer by date", "open orders by status").

Then design keys so each pattern is one `Query`:
- **Partition key** spreads load and groups related items: `PK = CUSTOMER#123`.
- **Sort key** orders and filters inside the group: `SK = ORDER#2026-03-01#987`, `SK = PROFILE`.
- Different entity types share the table, so one query can fetch a customer and their recent orders together.
- **Global secondary indexes** support other patterns (`GSI1PK = STATUS#OPEN`), possibly sparse (only items with that attribute).

Avoid scans and hot partitions (do not use a date alone as partition key); use write sharding with a random suffix for very hot keys. Trade-off: very fast and predictable at any scale, but rigid — new access patterns may need new indexes or a backfill, and ad hoc analytics belong elsewhere.''',
 f=['How do you handle a many-to-many relationship in DynamoDB?', 'When would you not use single-table design?'],
 k=['access patterns', 'Partition key', 'Global secondary indexes'], h='Queries first; PK groups, SK orders, GSIs for the rest'),
dict(q='When should you use JSONB columns in PostgreSQL, and what are the pitfalls?', p=2, d='intermediate', i='warn',
 a='''Good uses: truly variable attributes (product specifications per category, integration payloads, user settings), storing an external document as-is, or fields you read whole but rarely filter on.

Querying: operators such as `@>` (contains) and `->>` work with a **GIN index** (`jsonb_path_ops` for containment); for one frequently filtered key, an expression index on `(data->>'brand')` is smaller and faster.

Pitfalls:
- No schema enforcement or foreign keys inside the document; validate in the application or with check constraints.
- Planner statistics are weak for JSON fields, so estimates can be poor.
- Updating one key rewrites the whole value (large documents cause write amplification and bloat).
- Core relational fields (status, amount, customer id) hidden in JSON make queries and constraints harder.

Rule: keep fields you filter, join or constrain on as real columns; put the long tail in JSONB.''',
 f=['GIN index vs expression index: when each?', 'Why might a JSONB-heavy table bloat faster?'],
 k=['GIN index', 'expression index', 'real columns'], h='Long tail in JSONB, core fields as columns'),
dict(q='Why might a database not use your index, and when do partial or expression indexes help?', p=0, d='intermediate', i='warn',
 a='''Common reasons an index is ignored:
- A **function or cast on the column**: `WHERE lower(email) = ?` or comparing a varchar to a number.
- Leading wildcard: `LIKE '%gmail.com'`.
- Low selectivity: if a query matches 30% of rows, a sequential scan is cheaper.
- Leading column of a composite index not in the filter.
- `OR` across different columns (sometimes solved with UNION or bitmap scans).
- Stale statistics, or parameter types that do not match the column type.

Helpful specialised indexes:
- **Expression index**: `CREATE INDEX ON users (lower(email))` to match the function in the query.
- **Partial index**: `CREATE INDEX ON orders (created_at) WHERE status = 'PENDING'` — small and fast when queries target a small subset.
- Trigram (`pg_trgm`) GIN indexes for substring search.

Always confirm with `EXPLAIN` after adding an index.''',
 f=['Why can an index make a query slower?', 'How would you index an email lookup that must be case-insensitive?'],
 k=['function or cast on the column', 'Expression index', 'Partial index'], h='Functions, wildcards, low selectivity; match with expression or partial'),
dict(q='How does a relational database guarantee durability after a crash?', p=2, d='advanced', i='flow',
 a='''Through the **write-ahead log**: before a change to a data page is written, a log record describing it is appended to the WAL and flushed with `fsync`. A transaction is durable once its **commit record is on disk**; data pages can be written lazily later.

After a crash, recovery starts at the last **checkpoint** and replays WAL records to bring pages up to date (redo); InnoDB also uses undo logs to roll back uncommitted changes.

Knobs and trade-offs:
- PostgreSQL `synchronous_commit = off` or MySQL `innodb_flush_log_at_trx_commit = 2` acknowledge before the flush: faster, but the last few hundred milliseconds of commits can be lost on a crash.
- Group commit batches many transactions into one flush.
- Durability across machines needs synchronous replication, because a disk can be lost too.
- The same WAL feeds replication, point-in-time recovery and CDC.''',
 f=['What does a checkpoint do?', 'What is the difference between crash recovery and point-in-time recovery?'],
 k=['write-ahead log', 'commit record is on disk', 'checkpoint'], h='Log first, flush commit, replay from checkpoint'),
dict(q='Auto-increment bigint, UUIDv4 or UUIDv7 for primary keys: what are the trade-offs?', p=1, d='intermediate', i='compare',
 a='''- **Bigint auto-increment / sequence**: compact (8 bytes), sequential inserts keep B-tree indexes tight and fast. Downsides: ids are guessable and leak volume, they need a central generator (awkward across shards or offline clients), and merging databases is painful.
- **UUIDv4** (random): generated anywhere without coordination and not guessable, but 16 bytes and **random insert positions** fragment B-tree indexes, causing page splits, cache misses and write amplification on large tables.
- **UUIDv7** (time-ordered, RFC 9562): keeps the decentralised generation of UUIDs while being roughly sequential, so index locality is close to bigint. It does reveal the creation time.
- Alternatives: Snowflake-style 64-bit ids (timestamp + machine + sequence) or ULIDs.

A common choice: bigint internally for joins and a separate public opaque id, or UUIDv7 everywhere for distributed systems.''',
 f=['Why do random keys hurt InnoDB more than PostgreSQL heap tables?', 'How does a Snowflake id avoid collisions?'],
 k=['Bigint', 'random insert positions', 'UUIDv7'], h='Sequential is index-friendly; v7 gives both'),
dict(q='Why should you not run analytics on your OLTP primary, and how do you feed a data warehouse?', p=1, d='core', i='compare',
 a='''**OLTP** databases are optimised for many small, indexed reads and writes with low latency. Analytical queries scan and aggregate millions of rows, consuming I/O, CPU and buffer cache, holding old snapshots (bloat in PostgreSQL) and slowing user-facing traffic.

**OLAP** stores (BigQuery, Snowflake, Redshift, ClickHouse) use columnar storage and massive parallelism, which suits scans and aggregations.

Ways to feed them:
- **CDC**: stream row changes from the WAL or binlog with Debezium into Kafka, then into the warehouse or a lakehouse table format (Iceberg, Delta). Near real time and low impact on the primary.
- Batch exports from a **read replica** at night (simpler, staler).
- Publish domain events and build analytics from those.

For in-app dashboards needing fresh aggregates, maintain pre-aggregated tables or use a real-time OLAP engine rather than querying the primary.''',
 f=['Why does columnar storage speed up aggregation?', 'How do you handle schema changes flowing through CDC?'],
 k=['OLTP', 'OLAP', 'CDC'], h='Rows for transactions, columns for analytics, CDC in between'),
dict(q='How do you delete or archive billions of old rows without hurting production?', p=2, d='intermediate', i='list',
 a='''A single `DELETE FROM events WHERE created_at < ...` creates a huge transaction: long locks, enormous WAL or undo volume, replica lag and, in PostgreSQL, massive bloat that vacuum must then clean up.

Better options:
- If the table is **partitioned by time**, simply detach and drop old partitions — instant and clean. This is the strongest argument for partitioning log-like tables up front.
- Otherwise delete in **small batches** by primary key range (for example 5,000 rows per transaction), with sleeps between batches, during low traffic, monitoring replica lag.
- To archive, copy batches to cheap storage (object storage as Parquet, or a warehouse) before deleting, and verify counts.
- For keeping only a small fraction, create a new table with the rows to keep and swap names.

Then run `VACUUM` / `OPTIMIZE TABLE`, and add a retention job so the backlog never builds up again.''',
 f=['Why does a giant delete cause replica lag?', 'How would you add retention to an unpartitioned 2 TB table?'],
 k=['partitioned by time', 'small batches', 'retention job'], h='Drop partitions, or delete in small batches'),
]
