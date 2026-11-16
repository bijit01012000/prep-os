from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('cs-fundamentals', 'dbms', 'transactions-isolation', 'DBMS: Transactions, Isolation Levels & Anomalies, Locking vs MVCC',
  'ACID in one line each, every read/write anomaly (dirty read → write skew), what each isolation level really prevents in PostgreSQL vs MySQL, two-phase locking vs MVCC, and how to fix lost updates in Spring/JPA.',
  'DBMS', 7, ['dbms', 'transactions', 'isolation', 'mvcc', 'locking', 'acid', 'jpa'],
  [src('site:hld/fundamentals/acid-transactions.html', 'HLD Fundamentals · ACID Transactions — §05–08 Isolation, anomalies, levels, how DBs provide isolation', HLD + 'acid-transactions.html'),
   src('site:spring-33.html', 'Spring Lecture 33 · Spring Transactions', SITE + 'spring-33.html'),
   src('site:spring-34.html#12-isolation-and-the-three-read-phenomena', 'Spring Lecture 34 · §12 Isolation and the Three Read Phenomena', SITE + 'spring-34.html'),
   src('pdf:HLD-Book#p21-4-isolation-levels-and-anomalies', 'HLD Interview Book, Databases I §4 Isolation levels and anomalies (p21)'),
   src('pdf:Step-15-SQL#Q11', 'Step-15 SQL, Q11 What is a Database transaction?'),
   src('pdf:Step-16-JPA-L1#Q45', 'Step-16 JPA L1, Q20 What is optimistic locking in Hibernate?')],
  ['cs-fundamentals.dbms.normalization', 'cs-fundamentals.os.deadlock', 'cs-fundamentals.os.synchronization'], 'advanced', 25)

T['learn'] = [
 H('Overview', 'overview'),
 M('''A **transaction** is a group of reads and writes that the database treats as one unit. **ACID**:
- **Atomicity** — all or nothing (undo/rollback log).
- **Consistency** — constraints (FKs, CHECKs, uniqueness) hold before and after; partly the application's job.
- **Isolation** — concurrent transactions don't see each other's partial work *to the degree the isolation level promises*.
- **Durability** — once committed, it survives a crash (write-ahead log fsynced on commit).

Isolation is the expensive one, so databases offer **levels** that trade correctness for concurrency. Interviews test whether you know **which anomaly each level allows** and **how your database actually implements it**.'''),
 H('The anomalies', 'anomalies'),
 TB(['Anomaly', 'What happens', 'Example'],
    [['**Dirty write**', 'T2 overwrites T1\'s uncommitted write', 'Prevented by every real DB (row write locks)'],
     ['**Dirty read**', 'T2 reads data T1 wrote but hasn\'t committed (and may roll back)', 'Report shows a transfer that was rolled back'],
     ['**Non-repeatable read**', 'T1 reads a row twice and gets different values because T2 committed an update in between', 'Balance check then debit sees different balances'],
     ['**Phantom read**', 'T1 re-runs a **range** query and sees new/removed rows inserted by T2', '`COUNT(*) WHERE room=5 AND day=…` changes'],
     ['**Read skew**', 'T1 sees parts of the database at different points in time', 'Sum of two accounts mid-transfer looks wrong'],
     ['**Lost update**', 'T1 and T2 both read x, both write x+1 → one increment lost', 'Two stock decrements, stock drops by 1'],
     ['**Write skew**', 'Both read an overlapping set, each writes a **different** row based on what it read; together they break an invariant', 'Two on-call doctors both go off-call because each saw the other on call']]),
 H('Isolation levels', 'isolation-levels'),
 TB(['Level', 'Dirty read', 'Non-repeatable', 'Phantom', 'Lost update / write skew', 'Typical implementation'],
    [['**Read Uncommitted**', 'possible', 'possible', 'possible', 'possible', 'Rarely used (PostgreSQL treats it as RC)'],
     ['**Read Committed**', '✔ prevented', 'possible', 'possible', 'possible', 'New snapshot per **statement** (MVCC)'],
     ['**Repeatable Read**', '✔', '✔', 'SQL std: possible; **PG: prevented**; **MySQL: prevented for snapshot reads**', 'PG: lost update aborts, write skew possible; MySQL: both possible', 'One snapshot per **transaction** (snapshot isolation)'],
     ['**Serializable**', '✔', '✔', '✔', '✔', 'PG: **SSI** (abort on dangerous pattern); MySQL: RR + shared locks on reads; classic: strict 2PL']]),
 CMP([('PostgreSQL', 'Default **Read Committed**. RR = true snapshot isolation; concurrent update of the same row → `ERROR: could not serialize access due to concurrent update` (retry). Serializable = SSI, no blocking reads, retry on `40001`.'),
      ('MySQL InnoDB', 'Default **Repeatable Read**. Plain `SELECT` reads the transaction snapshot; **locking reads** (`FOR UPDATE`, `UPDATE`) read the *latest* committed row and take **next-key (record + gap) locks** that block inserts into the range. Lost updates are **not** detected — use atomic updates or `FOR UPDATE`.'),
      ('Oracle / SQL Server', 'Oracle: default Read Committed (MVCC); its "Serializable" is snapshot isolation. SQL Server: default Read Committed with **locks**; enable `READ_COMMITTED_SNAPSHOT` for MVCC-style reads.')]),
 H('How databases isolate: locking vs MVCC', 'locking-vs-mvcc'),
 CMP([('Two-phase locking (2PL)', '**Shared (S)** lock to read, **exclusive (X)** to write; S is compatible with S only. *Growing phase* acquires, *shrinking phase* releases; **strict 2PL** holds X locks until commit → serializable (with range/predicate locks for phantoms). Readers block writers and vice versa → lower concurrency, **deadlocks** handled by detection + victim abort.'),
      ('MVCC (multi-version concurrency control)', 'Each write creates a **new row version** tagged with the writing transaction; a reader sees the versions committed as of its **snapshot**. **Readers never block writers, writers never block readers**; writers still lock the rows they change. Cost: old versions must be cleaned up — PostgreSQL **VACUUM** (versions in the table), InnoDB **purge** of the undo log.')]),
 CO('warn', 'Long transactions hurt MVCC', 'An open transaction (or an idle-in-transaction connection) pins its snapshot, so old row versions can\'t be cleaned → table/undo **bloat**, slower scans, and in PostgreSQL eventually transaction-ID wraparound pressure. Keep transactions short; never do remote HTTP calls inside `@Transactional`.'),
 H('Fixing lost updates and write skew', 'fixes'),
 ST([('Atomic update in SQL (best when possible)', '`UPDATE stock SET qty = qty - 1 WHERE id = ? AND qty > 0` — the DB does read-modify-write under a row lock; check the affected row count.'),
     ('Pessimistic lock', '`SELECT … FOR UPDATE` locks the rows you read until commit; others wait. JPA `@Lock(LockModeType.PESSIMISTIC_WRITE)`. Good for high contention, short transactions.'),
     ('Optimistic lock (version column)', '`UPDATE … SET qty = ?, version = version + 1 WHERE id = ? AND version = ?`; 0 rows → someone else won → retry or report a conflict. JPA `@Version`. Good for low contention and long user think-time.'),
     ('Serializable + retry', 'Let the DB detect conflicts (PG SSI) and retry the whole transaction on serialization failure.'),
     ('Write skew specifically', 'Lock the rows the decision depends on (`FOR UPDATE` on the doctors on call), **materialise the conflict** (a row per slot with a unique constraint), or use Serializable.')]),
 C('java', '''@Entity
class Product {
    @Id Long id;
    int stock;
    @Version long version;               // optimistic: UPDATE ... WHERE id=? AND version=?
}

interface ProductRepository extends JpaRepository<Product, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)  // SELECT ... FOR UPDATE
    @Query("select p from Product p where p.id = :id")
    Optional<Product> findForUpdate(@Param("id") Long id);

    @Modifying
    @Query("update Product p set p.stock = p.stock - :n where p.id = :id and p.stock >= :n")
    int decrement(@Param("id") Long id, @Param("n") int n);   // atomic: returns 0 if not enough stock
}

@Transactional(isolation = Isolation.READ_COMMITTED)     // explicit; default = the DB's default
public void reserve(long id, int n) {
    if (repo.decrement(id, n) == 0) throw new OutOfStockException(id);
}
// Optimistic conflicts surface as ObjectOptimisticLockingFailureException -> retry (e.g. Spring Retry @Retryable).''', 'The three lost-update fixes in Spring Data JPA'),
 CMP([('Optimistic', 'No locks held; detect conflict at write time via version. ✔ High read concurrency, no deadlocks, works across a user\'s edit session. ✘ Retries under contention.'),
      ('Pessimistic', 'Lock on read (`FOR UPDATE`). ✔ No wasted work under heavy contention. ✘ Blocking, deadlock risk, must keep transactions short.')], 'Optimistic vs pessimistic'),
 CO('mistake', 'Common mistakes', '''- Assuming `@Transactional` alone prevents lost updates — at Read Committed it doesn't.
- Saying "Repeatable Read allows phantoms" without naming the DB — PostgreSQL and MySQL snapshot reads don't show them.
- Read-then-write in Java (`p.setStock(p.getStock() - 1)`) without `@Version` or a lock.
- Not retrying deadlock / serialization failures — they are normal under Serializable and locking.
- `@Transactional` on a private method or a self-call — the proxy is bypassed, no transaction.'''),
 CO('interview', 'Interview insight', 'Structure: anomaly → level that prevents it → **how my DB implements it** → the concrete fix. *"On PostgreSQL at Read Committed, two concurrent stock decrements via read-modify-write can lose an update; I use an atomic conditional UPDATE, or `@Version` with retry where the read and write are far apart."*'),
 SEE('**HLD Fundamentals — [ACID Transactions §05–08](' + HLD + 'acid-transactions.html)**; **Spring notes — [Lecture 33](' + SITE + 'spring-33.html)** and **[Lecture 34 §12](' + SITE + 'spring-34.html)**; **HLD Interview Book — Databases I §4 Isolation levels and anomalies**; **Step-15 SQL Q11** and **Step-16 JPA Q20 (optimistic locking)** in Interview Q&A.'),
]

T['questions'] = [
 Q('q-acid', 'Explain ACID briefly, including how each property is implemented.',
   '**Atomicity**: all or nothing — undo/rollback log. **Consistency**: constraints and invariants hold after commit — constraints plus correct application logic. **Isolation**: concurrent transactions behave as if separated to the degree of the isolation level — locks and/or MVCC. **Durability**: committed data survives crashes — the **write-ahead log** is flushed to disk at commit.',
   ['Atomicity', 'Consistency', 'Isolation', 'Durability', 'write-ahead log'], 'All-or-nothing · rules hold · alone · survives crash', 'list',
   ['Which ACID property is mostly the application\'s responsibility?']),
 Q('q-read-anomalies', 'What are dirty reads, non-repeatable reads and phantom reads?',
   'A **dirty read** sees another transaction\'s **uncommitted** change. A **non-repeatable read** reads the **same row** twice and gets different values because another transaction committed an update in between. A **phantom read** re-runs a **range query** and gets a different **set of rows** because another transaction inserted or deleted matching rows.',
   ['dirty read', 'uncommitted', 'non-repeatable read', 'same row', 'phantom read', 'range query'], 'Uncommitted · same row changed · new rows appear', 'compare',
   ['Which isolation level prevents each one?']),
 Q('q-isolation-levels', 'List the isolation levels, what each prevents, and the defaults in PostgreSQL and MySQL.',
   '**Read Uncommitted** allows dirty reads. **Read Committed** prevents dirty reads (each statement sees a fresh committed snapshot). **Repeatable Read** also prevents non-repeatable reads (one snapshot per transaction); the SQL standard still allows phantoms, but PostgreSQL and MySQL snapshot reads don\'t show them. **Serializable** prevents all anomalies including lost updates and write skew. Defaults: **PostgreSQL Read Committed, MySQL InnoDB Repeatable Read** (Oracle and SQL Server: Read Committed).',
   ['Read Uncommitted', 'Read Committed', 'Repeatable Read', 'Serializable', 'PostgreSQL Read Committed, MySQL InnoDB Repeatable Read'], 'RU → RC → RR → S; PG=RC, MySQL=RR', 'list',
   ['Why don\'t more systems run Serializable by default?'], 'intermediate'),
 Q('q-lost-update', 'What is a lost update and how do you prevent it?',
   'Two transactions read the same value, both modify it in application code and both write it back — the second write **overwrites** the first (stock 10 → both write 9). Fixes: an **atomic update** in SQL (`SET qty = qty - 1 WHERE qty > 0`), a **pessimistic lock** (`SELECT … FOR UPDATE`, JPA `PESSIMISTIC_WRITE`), **optimistic locking** with a version column (JPA `@Version`, retry on conflict), or Serializable isolation with retry. PostgreSQL Repeatable Read detects it and aborts; MySQL Repeatable Read does not.',
   ['overwrites', 'atomic update', 'pessimistic lock', 'optimistic locking', '@Version'], 'Atomic SQL > FOR UPDATE > @Version > serializable', 'flow',
   ['Which fix would you choose for a flash sale?'], 'intermediate'),
 Q('q-write-skew', 'What is write skew? Why doesn\'t snapshot isolation prevent it?',
   'Two transactions read an **overlapping set** of rows, then each updates a **different row** based on what it read, together violating an invariant — e.g. two doctors each see two on call and both go off call, leaving none. Snapshot isolation only detects conflicts when two transactions **write the same row**, so it misses this. Fix with `SELECT … FOR UPDATE` on the rows the decision depends on, **materialising the conflict** (a row or unique constraint per slot), or **Serializable** (PostgreSQL SSI).',
   ['overlapping set', 'different row', 'write the same row', 'materialising the conflict', 'Serializable'], 'Read same, write different → invariant broken', 'warn',
   ['How does the double-booking problem relate?'], 'advanced'),
 Q('q-locking-vs-mvcc', 'Locking (2PL) vs MVCC — how do they differ?',
   'With **two-phase locking** a transaction takes shared locks to read and exclusive locks to write and (strict 2PL) holds them until commit, so readers and writers **block each other** and deadlocks must be detected. With **MVCC** every write creates a **new row version**; readers see a consistent **snapshot** of committed versions, so **readers never block writers and writers never block readers** — writers still lock the rows they modify. MVCC needs garbage collection of old versions (PostgreSQL VACUUM, InnoDB purge).',
   ['two-phase locking', 'block each other', 'new row version', 'snapshot', 'readers never block writers and writers never block readers'], 'Locks block; versions let readers pass', 'compare',
   ['What does a long-running transaction do to an MVCC database?'], 'intermediate'),
 Q('q-2pl', 'What is two-phase locking, and what is strict 2PL?',
   'In 2PL each transaction has a **growing phase** (acquire locks, release none) followed by a **shrinking phase** (release locks, acquire none); this guarantees conflict-serialisable schedules. **Strict 2PL** holds all exclusive locks **until commit or abort**, which also prevents cascading aborts (nobody reads uncommitted data). To stop phantoms it also needs range/predicate locks — InnoDB\'s next-key locks are an example.',
   ['growing phase', 'shrinking phase', 'Strict 2PL', 'until commit or abort', 'next-key locks'], 'Grow, then shrink; strict = hold till commit', 'flow',
   ['Does 2PL prevent deadlocks?'], 'advanced'),
 Q('q-opt-vs-pess', 'Optimistic vs pessimistic locking in JPA — when do you use each?',
   '**Optimistic** (`@Version`): no lock is held; the UPDATE includes `WHERE version = ?` and a conflict raises `ObjectOptimisticLockingFailureException`, which you retry or report. Best for **low contention** and long gaps between read and write (user edit forms). **Pessimistic** (`@Lock(PESSIMISTIC_WRITE)` → `SELECT … FOR UPDATE`): locks rows on read so others wait. Best for **high contention** on hot rows with short transactions, at the cost of blocking and deadlock risk.',
   ['Optimistic', '@Version', 'low contention', 'Pessimistic', 'high contention'], 'Few conflicts → version; hot rows → FOR UPDATE', 'compare',
   ['How do you retry an optimistic failure in Spring?'], 'intermediate'),
 Q('q-snapshot-vs-serializable', 'Is snapshot isolation (Repeatable Read in PostgreSQL) the same as Serializable?',
   'No. **Snapshot isolation** gives each transaction a consistent snapshot and aborts one of two transactions that write the same row, which prevents dirty, non-repeatable and phantom reads and lost updates — but **not write skew**. **Serializable** guarantees the result equals some serial order; PostgreSQL implements it with **Serializable Snapshot Isolation (SSI)**, which tracks read/write dependencies and aborts transactions with `40001` serialization failures that the application must **retry**.',
   ['Snapshot isolation', 'not write skew', 'Serializable Snapshot Isolation (SSI)', 'retry'], 'SI misses write skew; SSI catches it', 'compare',
   [], 'advanced'),
 Q('q-tx-pitfalls', 'What transaction mistakes do you look for in a Spring Boot code review?',
   'Read-modify-write of counters/stock without `@Version`, a lock or an atomic UPDATE (**lost update**); **remote calls or long work inside `@Transactional`** (holds locks and MVCC snapshots, exhausts the connection pool); `@Transactional` on private methods or **self-invocation** (proxy bypassed → no transaction); assuming rollback on checked exceptions (default rolls back only on unchecked); and no **retry** for deadlocks or serialization failures.',
   ['lost update', 'remote calls or long work inside `@Transactional`', 'self-invocation', 'retry'], 'Lost update · long tx · proxy bypass · no retry', 'list',
   ['How would you publish an event after commit safely?'], 'intermediate'),
]

T['revise'] = {
 'mustKnow': [
  'ACID: undo log (A), constraints (C), locks/MVCC (I), WAL fsync on commit (D).',
  'Dirty read = uncommitted; non-repeatable = same row changed; phantom = new rows in a range.',
  'Lost update = concurrent read-modify-write; write skew = read same set, write different rows.',
  'RC: no dirty reads (snapshot per statement). RR: snapshot per transaction. Serializable: all anomalies prevented.',
  'Defaults: PostgreSQL RC, MySQL InnoDB RR, Oracle/SQL Server RC.',
  'PG RR aborts on concurrent update (lost update), allows write skew; MySQL RR allows lost update; locking reads use next-key locks.',
  '2PL: S/X locks, growing then shrinking; strict 2PL holds X till commit; deadlocks → victim + retry.',
  'MVCC: row versions + snapshots; readers and writers don\'t block each other; VACUUM/purge; long transactions bloat.',
  'Lost-update fixes: atomic UPDATE, FOR UPDATE (PESSIMISTIC_WRITE), @Version (optimistic), serializable + retry.',
  'Write-skew fixes: FOR UPDATE on rows read, materialise the conflict, Serializable (SSI).',
 ],
 'traps': ['@Transactional ≠ lost-update protection.', 'RR & phantoms depends on the DB.', 'Snapshot isolation is not serializable (write skew).', 'Self-invocation bypasses @Transactional.'],
 'compare': [{'title': 'Level vs anomaly (SQL standard)', 'headers': ['Level', 'Dirty', 'Non-repeatable', 'Phantom'],
   'rows': [['Read Uncommitted', 'Yes', 'Yes', 'Yes'], ['Read Committed', 'No', 'Yes', 'Yes'], ['Repeatable Read', 'No', 'No', 'Yes*'], ['Serializable', 'No', 'No', 'No']]},
  {'title': 'Optimistic vs pessimistic', 'headers': ['', 'Optimistic', 'Pessimistic'],
   'rows': [['Mechanism', '@Version check on write', 'SELECT … FOR UPDATE'], ['Best for', 'Low contention', 'Hot rows'], ['Failure', 'Retry exception', 'Waiting, deadlocks']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'sql', 'caption': 'Atomic conditional decrement', 'code': 'UPDATE stock SET qty = qty - 1 WHERE id = :id AND qty > 0;  -- 0 rows = sold out'}],
 'topQuestions': [
  {'q': 'Which level prevents which anomaly?', 'a': 'RC → dirty; RR → + non-repeatable (phantoms DB-specific); Serializable → all.', 'followUps': ['Defaults?']},
  {'q': 'Locking vs MVCC?', 'a': 'Locks block readers/writers; MVCC gives snapshots so they don\'t block.', 'followUps': []}],
 'memoryCue': '"Dirty → Repeat → Phantom": each level up closes one more door — RC shuts the dirty door, RR shuts the repeat door, Serializable shuts the phantom (and skew) door. MVCC = everyone reads their own photo of the library while writers add new editions.',
 'sheet': [
  'RC no dirty; RR no non-repeatable; Serializable no phantoms/write skew.',
  'PG default RC, MySQL default RR.',
  'Lost update fix: atomic UPDATE, FOR UPDATE, or @Version + retry.',
  'MVCC: readers don\'t block writers; long tx → bloat.',
  'Snapshot isolation misses write skew; SSI catches it (retry 40001).',
 ],
}

build(T, [
 ('site:hld/fundamentals/acid-transactions.html', '§02 transaction, §05–08 isolation, anomalies, levels, MVCC/locking', 'see-also note'),
 ('site:spring-33.html', 'ACID and @Transactional', 'see-also note'),
 ('site:spring-34.html', '§12 isolation and read phenomena (Spring attribute)', 'see-also note'),
 ('site:spring-29.html', '§5–8 Hibernate transactions', 'not linked — persistence-context focus'),
 ('site:hld/interview-course/patterns/preventing-double-booking.html', 'double booking (write skew in practice)', 'not linked — follow-up only'),
 ('pdf:HLD-Book#p21-4-isolation-levels-and-anomalies', 'isolation levels and anomalies', 'see-also note'),
 ('pdf:Step-15-SQL#Q11', 'database transaction definition', 'see-also note'),
 ('pdf:Step-16-JPA-L1#Q45', 'optimistic locking in Hibernate', 'see-also note'),
])
