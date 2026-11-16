from lib import *
HLD = SITE + 'hld/fundamentals/'
T = base('cs-fundamentals', 'dbms', 'normalization', 'DBMS: Normalization (1NF → BCNF) & Denormalization',
  'Anomalies, functional dependencies and keys, 1NF/2NF/3NF/BCNF with one table normalised step by step, lossless vs dependency-preserving decomposition, and when and how to denormalise safely.',
  'DBMS', 6, ['dbms', 'normalization', 'bcnf', 'functional-dependency', 'denormalization', 'sql'],
  [src('site:hld/fundamentals/relational-databases.html#05-normalization', 'HLD Fundamentals · Relational Databases — §05 Normalization, §11 Denormalization', HLD + 'relational-databases.html'),
   src('site:hld/fundamentals/denormalization.html', 'HLD Fundamentals · Denormalization', HLD + 'denormalization.html'),
   src('pdf:Step-15-SQL#Q6', 'Step-15 SQL, Q6 What is Normalization?')],
  ['cs-fundamentals.dbms.transactions-isolation'], 'intermediate', 22)

T['learn'] = [
 H('Overview', 'overview'),
 M('''**Normalisation** organises tables so that **each fact is stored once**. Redundant storage causes three **anomalies**:
- **Update anomaly** — a customer's city is repeated on 50 order rows; change one, miss another → inconsistent.
- **Insert anomaly** — you can't record a new product until someone orders it (no order key yet).
- **Delete anomaly** — deleting the last order of a customer deletes the only record of that customer.

The normal forms are a ladder of rules, each built on **functional dependencies**. Most OLTP schemas aim for **3NF/BCNF**; read-heavy paths then **denormalise** deliberately.'''),
 H('Vocabulary you need', 'vocabulary'),
 TB(['Term', 'Meaning'],
    [['**Functional dependency (FD)** X → Y', 'Rows that agree on X always agree on Y (`customer_id → customer_city`).'],
     ['**Superkey**', 'A set of columns that uniquely identifies a row.'],
     ['**Candidate key**', 'A *minimal* superkey (remove any column and it stops being unique). One is chosen as the **primary key**.'],
     ['**Prime attribute**', 'A column that is part of *some* candidate key.'],
     ['**Partial dependency**', 'A non-prime column depends on **part** of a composite candidate key.'],
     ['**Transitive dependency**', 'Non-prime → non-prime: key → A → B.'],
     ['**Attribute closure** X⁺', 'All columns derivable from X using the FDs; X is a superkey iff X⁺ = all columns.']]),
 H('The normal forms', 'normal-forms'),
 TB(['Form', 'Rule', 'Removes'],
    [['**1NF**', 'Every column holds **atomic** values; no repeating groups or lists (`phones = "98…, 99…"`); rows identifiable by a key.', 'Multi-valued cells'],
     ['**2NF**', '1NF + **no partial dependency**: every non-prime column depends on the *whole* of every candidate key.', 'Redundancy from composite keys'],
     ['**3NF**', '2NF + **no transitive dependency**. Formally: for every FD X → A, X is a superkey **or** A is prime.', 'Non-key facts about non-key columns'],
     ['**BCNF**', 'For **every** non-trivial FD X → A, **X is a superkey**. (3NF without the "or A is prime" escape.)', 'Anomalies where a non-key determines part of a key'],
     ['4NF / 5NF', 'No non-trivial multi-valued dependencies / join dependencies.', 'Independent many-to-many facts in one table (rare in interviews)']]),
 CO('tip', 'One-line memory', '"The key (1NF), the whole key (2NF), and nothing but the key (3NF) — so help me Codd." BCNF: **every determinant is a candidate key.**'),
 H('Worked example: normalising an orders sheet', 'worked-example'),
 C('text', '''order_lines(order_id, product_id, order_date, customer_id, customer_name, customer_city,
            product_name, list_price, qty)
key = (order_id, product_id)
FDs: order_id    -> order_date, customer_id
     customer_id -> customer_name, customer_city
     product_id  -> product_name, list_price
     (order_id, product_id) -> qty''', 'Start: one wide table (already 1NF — atomic cells)'),
 ST([('2NF — remove partial dependencies', '`order_date, customer_*` depend only on `order_id`; `product_name, list_price` only on `product_id` → split out **orders(order_id, order_date, customer_id, customer_name, customer_city)** and **products(product_id, product_name, list_price)**; keep **order_items(order_id, product_id, qty)**.'),
     ('3NF — remove transitive dependencies', 'In `orders`: `order_id → customer_id → customer_name, customer_city` → move to **customers(customer_id, name, city)**; `orders` keeps the FK `customer_id`.'),
     ('BCNF check', 'Every determinant (`order_id`, `customer_id`, `product_id`, `(order_id, product_id)`) is now the key of its table → BCNF.')]),
 C('sql', '''CREATE TABLE customers (customer_id BIGINT PRIMARY KEY, name TEXT NOT NULL, city TEXT);
CREATE TABLE products  (product_id  BIGINT PRIMARY KEY, name TEXT NOT NULL, list_price NUMERIC(12,2) NOT NULL);
CREATE TABLE orders    (order_id    BIGINT PRIMARY KEY, order_date DATE NOT NULL,
                        customer_id BIGINT NOT NULL REFERENCES customers);
CREATE TABLE order_items (
  order_id   BIGINT REFERENCES orders,
  product_id BIGINT REFERENCES products,
  qty        INT NOT NULL CHECK (qty > 0),
  unit_price NUMERIC(12,2) NOT NULL,      -- price AT ORDER TIME: a different fact, not redundancy
  PRIMARY KEY (order_id, product_id));''', 'Result in 3NF/BCNF'),
 CO('interview', 'The unit_price subtlety', '`order_items.unit_price` is **not** a copy of `products.list_price`: it records the price *when the order was placed*, which is a separate fact with its own key. Spotting this shows you normalise by meaning (FDs), not mechanically.'),
 H('3NF vs BCNF — the classic counter-example', 'three-nf-vs-bcnf'),
 M('''`teaching(student, course, instructor)` with FDs **{student, course} → instructor** and **instructor → course** (each instructor teaches one course). Candidate keys: `{student, course}` and `{student, instructor}` — so `course` is **prime**.
- **3NF:** `instructor → course` is allowed because the right side (`course`) is prime. ✔
- **BCNF:** `instructor` is not a superkey. ✘ (Update anomaly: change an instructor's course in one row but not another.)
- **Decompose** into `(instructor, course)` and `(student, instructor)` — **lossless**, but the FD `{student, course} → instructor` can no longer be checked within one table (**not dependency-preserving**).'''),
 CMP([('Lossless join', 'Joining the decomposed tables gives back exactly the original rows — no spurious tuples. Guaranteed when the common columns are a key of at least one side. **Mandatory.**'),
      ('Dependency preservation', 'Every FD can be enforced inside a single table (with a key/unique constraint) without joins. **Desirable.** 3NF can always keep both; BCNF sometimes has to give this up.')]),
 H('Denormalisation', 'denormalization'),
 M('''**Denormalisation** = deliberately storing redundant or pre-computed data to make **reads** cheaper, accepting more expensive and riskier **writes**. Do it only after a measured read problem, on a normalised base, and with a plan for keeping copies in sync.'''),
 TB(['Technique', 'Example', 'Keep in sync by'],
    [['Duplicate a column', '`orders.customer_name` to avoid a join on a hot list page', 'Same transaction, or async event; accept staleness'],
     ['Pre-computed aggregate', '`posts.comment_count`, account balance', '`UPDATE … SET count = count + 1` in the same transaction'],
     ['Summary / reporting table', 'daily_sales per store', 'Batch job, CDC stream'],
     ['Materialised view', '`CREATE MATERIALIZED VIEW` top_products', '`REFRESH MATERIALIZED VIEW CONCURRENTLY` on a schedule'],
     ['Embedded document / JSON column', 'Order with its line items as JSONB', 'Write the whole aggregate together'],
     ['Read model (CQRS)', 'Elasticsearch / Redis projection of orders', 'Outbox + Kafka/CDC consumers, idempotent']]),
 CO('warn', 'Costs of denormalising', '- **Write amplification** — one logical change updates many places.\n- **Inconsistency windows** and bugs when one copy is missed.\n- More storage, harder schema changes.\n- OLTP: normalise (≈3NF) and index; OLAP/warehouses: denormalise (star schema: wide fact table + dimension tables).'),
 C('java', '''@Transactional
public void addComment(long postId, CommentDto dto) {
    commentRepository.save(new Comment(postId, dto.text()));
    postRepository.incrementCommentCount(postId);   // @Modifying @Query("update Post p set p.commentCount = p.commentCount + 1 where p.id = :id")
}   // both writes commit or roll back together -> the counter can't drift''', 'Spring Data: keep a denormalised counter consistent in one transaction'),
 CO('mistake', 'Common mistakes', '''- Calling a table 2NF/3NF without stating its **candidate keys and FDs** first.
- Thinking 2NF matters for single-column keys — with a single-column key there is no "part of the key", so 1NF ⇒ 2NF.
- Treating historical values (price at order time, address on an invoice) as redundancy.
- Denormalising "for performance" without an index or query-plan check first.'''),
 SEE('**HLD Fundamentals — [Relational Databases §05 Normalization / §11 Denormalization](' + HLD + 'relational-databases.html)** and **[Denormalization](' + HLD + 'denormalization.html)**; **Step-15 SQL Q6** in Interview Q&A.'),
]

T['questions'] = [
 Q('q-norm-why', 'What is normalisation and which anomalies does it prevent?',
   'Normalisation structures tables so that **each fact is stored once**, by decomposing them according to functional dependencies. It prevents the **update anomaly** (a repeated fact changed in one row but not others), the **insert anomaly** (can\'t store a fact without an unrelated one, e.g. a product with no order) and the **delete anomaly** (deleting a row loses an unrelated fact, e.g. the last order deletes the customer).',
   ['each fact is stored once', 'update anomaly', 'insert anomaly', 'delete anomaly'], 'One fact, one place → no U/I/D anomalies', 'list',
   ['Is a fully normalised schema always faster?']),
 Q('q-nf-ladder', 'Explain 1NF, 2NF and 3NF.',
   '**1NF**: atomic values, no repeating groups or lists in a cell. **2NF**: 1NF and **no partial dependency** — every non-prime column depends on the whole candidate key (only relevant for composite keys). **3NF**: 2NF and **no transitive dependency** — non-key columns don\'t depend on other non-key columns; formally, for every FD X → A, X is a superkey or A is prime. "The key, the whole key, and nothing but the key."',
   ['1NF', 'no partial dependency', '3NF', 'no transitive dependency', 'The key, the whole key, and nothing but the key'], 'The key, the whole key, nothing but the key', 'list',
   ['Why is a table with a single-column key automatically in 2NF?']),
 Q('q-bcnf', 'What is BCNF and how does it differ from 3NF? Give an example.',
   '**BCNF: every determinant is a superkey** — for each non-trivial FD X → A, X must be a superkey. 3NF additionally allows X → A when **A is a prime attribute**. Example: teaching(student, course, instructor) with {student, course} → instructor and instructor → course. Keys are {student, course} and {student, instructor}, so course is prime → 3NF holds, but instructor isn\'t a superkey → not BCNF. Decomposing into (instructor, course) and (student, instructor) is lossless but **loses dependency preservation**.',
   ['every determinant is a superkey', 'A is a prime attribute', 'loses dependency preservation'], 'BCNF = 3NF minus the prime escape hatch', 'compare',
   ['Can you always reach BCNF losslessly?'], 'advanced'),
 Q('q-fd-keys', 'What are functional dependencies and candidate keys? How do you find a candidate key?',
   'A functional dependency X → Y means rows that share X always share Y. A **superkey** uniquely identifies rows; a **candidate key** is a **minimal** superkey. To find one, compute the **attribute closure** X⁺ with the FDs: X is a superkey iff X⁺ contains every column; then check no proper subset also works. Columns that never appear on the right side of any FD must be in every candidate key.',
   ['candidate key', 'minimal', 'attribute closure', 'never appear on the right side'], 'Closure covers all + minimal = candidate key', 'flow',
   ['R(A,B,C,D) with A→B, B→C, C→D — what is the key?'], 'intermediate'),
 Q('q-normalise-orders', 'Normalise order_lines(order_id, product_id, order_date, customer_id, customer_name, customer_city, product_name, list_price, qty).',
   'Key = (order_id, product_id). **2NF**: remove partial dependencies — order_id → order_date, customer_id, customer_* go to **orders**; product_id → product_name, list_price go to **products**; **order_items(order_id, product_id, qty)** remains. **3NF**: in orders, customer_id → name, city is transitive → **customers(customer_id, name, city)** with orders keeping the FK. Every determinant is now a key → BCNF. Add unit_price to order_items as the price at order time — a separate fact.',
   ['2NF', 'orders', 'products', 'order_items(order_id, product_id, qty)', '3NF', 'customers(customer_id, name, city)'], 'Split by what each column depends on', 'flow',
   ['Which indexes would you add?'], 'intermediate'),
 Q('q-lossless', 'What are lossless-join and dependency-preserving decompositions?',
   'A decomposition is **lossless** if joining the parts reproduces exactly the original relation — no spurious rows; it holds when the shared columns form a **key of at least one** of the parts. It is **dependency-preserving** if every FD can still be enforced within a single table. Lossless is mandatory; dependency preservation is desirable. **3NF can always achieve both; BCNF may sacrifice dependency preservation.**',
   ['lossless', 'key of at least one', 'dependency-preserving', '3NF can always achieve both; BCNF may sacrifice dependency preservation.'], 'Lossless = must; preserve FDs = nice', 'compare',
   [], 'advanced'),
 Q('q-when-denormalise', 'When would you denormalise, and what does it cost?',
   'When a **measured read path** is too slow or too expensive even with proper indexes — hot list pages that join many tables, dashboards with aggregates, high-fan-out reads, or a read store for a different access pattern (search, cache). Techniques: duplicated columns, counters, summary tables, materialised views, JSON documents, CQRS read models. Costs: **write amplification**, risk of **inconsistent copies**, more storage, harder migrations. OLTP stays mostly normalised; OLAP uses denormalised star schemas.',
   ['measured read path', 'write amplification', 'inconsistent copies', 'star schemas'], 'Denormalise reads you measured, pay on writes', 'compare',
   ['Materialised view vs summary table?']),
 Q('q-sync-denorm', 'How do you keep denormalised data consistent?',
   'Same database: update the copy **in the same transaction** as the source (e.g. `comment_count + 1` with the insert) or use a trigger / materialised view refresh. Across stores (Elasticsearch, Redis, another service): publish changes via the **transactional outbox or CDC** (Debezium → Kafka) and apply them with **idempotent consumers**, accepting **eventual consistency**; run periodic reconciliation jobs to repair drift.',
   ['in the same transaction', 'transactional outbox or CDC', 'idempotent consumers', 'eventual consistency'], 'Same DB → same tx; other store → outbox/CDC', 'flow',
   ['Why not dual-write from the application?'], 'intermediate'),
 Q('q-price-at-order', 'Is storing unit_price in order_items denormalisation?',
   'No. `products.list_price` is the **current** price; `order_items.unit_price` is the **price at the time of the order**, a historical fact determined by (order_id, product_id). They are different facts, so storing both is correct normalisation — copying the live price instead would make old invoices change when the catalogue does. Same for shipping addresses on orders.',
   ['current', 'price at the time of the order', 'historical fact'], 'Current price ≠ price paid', 'warn',
   []),
]

T['revise'] = {
 'mustKnow': [
  'Normalisation = each fact once; prevents update, insert, delete anomalies.',
  'FD X → Y; candidate key = minimal superkey (closure covers all columns); prime = in some candidate key.',
  '1NF atomic values; 2NF no partial dependency (composite keys); 3NF no transitive dependency.',
  '3NF formal: X → A needs X superkey OR A prime. BCNF: X must be a superkey.',
  'Classic 3NF-not-BCNF: (student, course, instructor), instructor → course.',
  'Decomposition must be lossless (shared columns = key of one side); dependency preservation is nice — 3NF always both, BCNF maybe not.',
  'Denormalise measured read paths: duplicated columns, counters, summary tables, materialised views, read models.',
  'Keep copies consistent: same transaction / trigger; across stores outbox or CDC + idempotent consumers.',
  'Price-at-order-time is a separate fact, not redundancy.',
 ],
 'traps': ['Single-column key ⇒ 1NF implies 2NF.', 'BCNF decomposition can lose FD enforcement.', 'Denormalising before checking indexes/query plans.'],
 'compare': [{'title': 'Normal forms', 'headers': ['Form', 'Rule'],
   'rows': [['1NF', 'Atomic cells'], ['2NF', 'Whole key (no partial)'], ['3NF', 'Nothing but the key (no transitive), or A prime'], ['BCNF', 'Every determinant is a superkey']]}],
 'complexity': [],
 'codePatterns': [{'lang': 'sql', 'caption': 'Counter kept in the same transaction', 'code': 'BEGIN;\nINSERT INTO comments(post_id, text) VALUES (:id, :t);\nUPDATE posts SET comment_count = comment_count + 1 WHERE id = :id;\nCOMMIT;'}],
 'topQuestions': [
  {'q': '3NF vs BCNF?', 'a': 'BCNF: every determinant a superkey; 3NF also allows X → prime attribute.', 'followUps': ['Example?']},
  {'q': 'When denormalise?', 'a': 'Measured slow reads after indexing; pay with write amplification and sync.', 'followUps': []}],
 'memoryCue': '"The key (1NF), the whole key (2NF), nothing but the key (3NF), so help me Codd" — BCNF: no one but a key may give orders (every determinant is a key).',
 'sheet': [
  'Key, whole key, nothing but the key; BCNF = every determinant is a superkey.',
  '3NF-not-BCNF: instructor → course with keys {S,C}, {S,I}.',
  'Lossless is mandatory; BCNF may lose dependency preservation.',
  'Denormalise reads you measured; sync via same tx or outbox/CDC.',
 ],
}

build(T, [
 ('site:hld/fundamentals/relational-databases.html', '§05 Normalization, §11 Denormalization', 'see-also note'),
 ('site:hld/fundamentals/denormalization.html', 'full denormalization page', 'see-also note'),
 ('site:hld/fundamentals/sql-vs-nosql.html', '§05 normalize vs denormalize/embed', 'not linked — NoSQL angle'),
 ('site:hld/fundamentals/data-warehousing.html', '§07 snowflake schema & normalization', 'not linked — mentioned star schema only'),
 ('pdf:Step-15-SQL#Q6', 'What is Normalization?', 'see-also note'),
])
