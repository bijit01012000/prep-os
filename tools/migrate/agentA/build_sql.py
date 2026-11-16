import sys, json, copy
sys.path.insert(0, __import__('os').path.dirname(__file__))
from lib import *

IDX = 'site:hld/fundamentals/indexing.html'; QO = 'site:hld/fundamentals/query-optimization.html'
SQL = lambda q: f'pdf:Step-15-SQL#{q}'
ib = site_blocks('hld_fundamentals_indexing'); qb = site_blocks('hld_fundamentals_query-optimization')
anchor = [None]
def rng(blocks, src, a, b):
    out = []
    for i in range(a, b + 1):
        blk = copy.deepcopy(blocks[i])
        if blk['type'] == 'heading': anchor[0] = blk['id']
        blk['sources'] = [f'{src}#{anchor[0]}' if anchor[0] else src]
        out.append(blk)
    return out

learn = []
learn.append(H('Overview', 'overview', origin='authored'))
anchor[0] = None
learn += rng(ib, IDX, 0, 0)  # "In one line" callout
learn.append(md('This demo slice covers how a table\'s rows relate to its indexes (**clustered vs non-clustered**) and how **composite indexes** are ordered and which queries they can serve.', origin='authored'))
# Step-15 Q20 types-of-index content is a Q&A -> questions[] only; learn links to it.
learn.append(H('Clustered vs non-clustered indexes', 'clustered-vs-non-clustered', origin='authored'))
learn.append(md('A **clustered index** decides the physical order of the table\'s rows: its leaf pages *are* the rows, so a table can have only one. A **non-clustered (secondary) index** is a separate sorted structure whose leaf entries hold the indexed key plus a pointer back to the row — a row locator in a heap, or the primary-key value in engines whose table is clustered on the primary key.', origin='authored'))
learn.append({'type': 'compare', 'origin': 'authored', 'items': [
  {'label': 'Clustered', 'md': '- Leaf level = the full rows, stored in key order.\n- One per table.\n- Range scans on the key read neighbouring pages.\n- Random or wide keys cause page splits and bloat every secondary index that stores the key.'},
  {'label': 'Non-clustered (secondary)', 'md': '- Leaf level = key + row pointer (row id or primary key).\n- Many per table.\n- A lookup is *seek the index, then fetch the row* — unless the index covers the query.\n- Every insert/update of an indexed column also updates this structure.'}]})
learn.append({'type': 'table', 'origin': 'authored', 'headers': ['Engine', 'How tables and indexes are organised'], 'rows': [
  ['MySQL InnoDB', 'The table is clustered on the `PRIMARY KEY` (else the first `NOT NULL UNIQUE` index, else a hidden row id). Secondary indexes store the primary-key value, so a secondary lookup descends two B-trees.'],
  ['SQL Server', 'At most one `CLUSTERED` index per table (a primary key is clustered by default); any number of `NONCLUSTERED` indexes. A table without one is a heap.'],
  ['PostgreSQL', 'Tables are heaps; every index is secondary and points to a row location. `CLUSTER` reorders a table once but the order is not maintained.']]})
learn.append({'type': 'code', 'lang': 'sql', 'origin': 'authored', 'caption': 'SQL Server syntax; in InnoDB the PRIMARY KEY is clustered automatically', 'code':
'''CREATE TABLE orders (
  id          BIGINT    NOT NULL,
  customer_id BIGINT    NOT NULL,
  created_at  DATETIME2 NOT NULL,
  total       DECIMAL(10, 2),
  CONSTRAINT pk_orders PRIMARY KEY CLUSTERED (id)
);

CREATE NONCLUSTERED INDEX ix_orders_customer_created
  ON orders (customer_id, created_at DESC);
-- InnoDB equivalent: each secondary entry is (customer_id, created_at, id)'''})
learn += rng(ib, IDX, 47, 50)  # primary keys and unique indexes
learn += rng(ib, IDX, 20, 28)  # composite indexes + leftmost prefix rule
learn.append({'type': 'interactive', 'component': 'IndexScanVisual', 'props': {}, 'origin': 'authored',
              'caption': 'Compare a full table scan with a B-tree seek, then try a composite index (country, city, created_at) with filters that do and do not match its leftmost prefix.'})
learn.append(H('Common mistakes & interview insights', 'mistakes-insights', origin='authored'))
learn.append({'type': 'callout', 'variant': 'mistake', 'title': 'Common mistakes', 'origin': 'authored', 'md':
'- Saying "a table can have many clustered indexes" — it has at most one; the rest are non-clustered.\n'
'- Using a random UUID (v4) as an InnoDB primary key on a write-heavy table — inserts land on random pages (splits) and every secondary index carries the 16-byte key.\n'
'- Creating `(a)` and `(a, b)` side by side — the composite already serves filters on `a`.\n'
'- Ordering composite columns by "importance" instead of by how queries filter and sort.'})
learn.append({'type': 'callout', 'variant': 'realworld', 'title': 'Scenario: "my orders" page', 'origin': 'authored', 'md':
'`SELECT id, total FROM orders WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20` is the hottest query. With only the clustered primary key on `id`, the engine scans and sorts. A non-clustered `(customer_id, created_at DESC)` index turns it into one seek plus 20 row fetches; adding `total` to that index (or `INCLUDE (total)` in SQL Server / PostgreSQL) makes it covering and removes the fetches too.'})

# ---------- Questions ----------
qa_i = next(b for b in ib if b['type'] == '_qa')['items']; qa_q = next(b for b in qb if b['type'] == '_qa')['items']
def site_q(items, n):
    it = items[n - 1]
    q = re.sub(r'^\d+\.\s*', '', it['q'])
    a = '\n\n'.join(b['md'] for b in it['answerBlocks'] if b['type'] == 'markdown')
    return q, a
questions = []
def Q(id, q, a, sources, follow=None, diff='core', origin='source', code=None, **kw):
    d = {'id': id, 'q': q, 'a': a, 'difficulty': diff, 'sources': list(dict.fromkeys(sources)), 'origin': origin}
    if code: d['code'] = code
    if follow: d['followUps'] = follow; d['followUpsOrigin'] = 'authored'
    d.update(kw); questions.append(d)

q1, a1 = site_q(qa_i, 1)
s15 = lines('Step-15')
a20 = para('Step-15', 592, 597) + '\n\n**Types of Indexes:**\n\n- ' + para('Step-15', 601, 601) + '\n- ' + para('Step-15', 605, 605) + '\n- ' + para('Step-15', 609, 609) + '\n\n' + para('Step-15', 613, 614)
Q('q-what-is-index', 'What are indexes in SQL? What is a database index, and what types are there?', a1 + '\n\n' + a20, [IDX + '#questions', SQL('Q20')],
  code=[{'lang': 'sql', 'code': '\n'.join(l.strip() for l in (s15[602], s15[606], s15[610]))}],
  follow=['Why does an index make writes slower?', 'Is a hash index useful for range queries?', 'What is the difference between a unique index and a primary key?'])
Q('q-clustered-vs-nonclustered', 'What is the difference between a clustered and a non-clustered index?',
  'A clustered index stores the table rows themselves in index-key order, so there is only one per table and range scans on that key read neighbouring pages. A non-clustered (secondary) index is a separate sorted structure holding the key plus a pointer to the row (a row id, or the primary key in InnoDB), so a lookup is seek-then-fetch unless the index covers the query. A table can have many non-clustered indexes; each one adds write cost.',
  [], ['Why is a secondary-index lookup in InnoDB two B-tree descents?', 'Why is a random UUID a poor clustered key?', 'Does PostgreSQL have clustered indexes?'], origin='authored')
q, a = site_q(qa_i, 4)
Q('q-composite-index', q, a, [IDX + '#questions'], ['Is `(a, b)` the same index as `(b, a)`?', 'Can `(a, b)` replace an index on `(a)`?'])
q, a = site_q(qa_i, 5)
Q('q-leftmost-prefix', q, a, [IDX + '#questions'], ['What is a skip scan and why can you not rely on it?', 'Which of `WHERE city = ?` and `WHERE country = ? AND city = ?` uses the index?'], diff='intermediate')
q, a = site_q(qa_i, 11)
Q('q-composite-order', q, a, [IDX + '#questions'], ['Where does a range column go relative to an `ORDER BY` column?'], diff='intermediate')
q, a = site_q(qa_q, 9)
Q('q-composite-vs-two-single', q, a, [QO + '#questions'], ['What is an index merge / bitmap AND?'], diff='intermediate')
q, a = site_q(qa_i, 14)
Q('q-customer-date', q, a, [IDX + '#questions'], ['How would you make it a covering index?', 'Does the index direction (`DESC`) matter?'], diff='intermediate')

revise = {
 'mustKnow': [
  'An index is a separate sorted structure plus row references; it trades write cost, storage and memory for faster reads.',
  'Clustered index = the rows themselves in key order → one per table; non-clustered = key + row pointer → many per table.',
  'InnoDB clusters on the primary key and secondary entries carry the PK; SQL Server allows one CLUSTERED index; PostgreSQL tables are heaps.',
  'Primary keys and unique constraints are implemented as (unique) indexes — don\'t add a redundant one.',
  'Composite index is sorted by the first column, then the next within each group; column order is part of the definition.',
  'Leftmost prefix rule: it serves filters on a prefix of its columns; skipping the leading column usually loses it.',
  'Column order rule of thumb: equality first, range next, ordering last — verify with the plan.',
  '`(customer_id, created_at)` serves `WHERE customer_id = ? ORDER BY created_at` with no sort.'],
 'traps': [
  '`(a, b)` ≠ `(b, a)`; a query on only `b` may not use `(a, b)`.',
  'A composite index is not two independent access paths.',
  'Each extra index column widens every entry and every write.',
  'A duplicate insert on a unique index fails — the application must handle that error.'],
 'compare': [
  {'title': 'Clustered vs non-clustered', 'headers': ['', 'Clustered', 'Non-clustered'],
   'rows': [['Leaf holds', 'Full rows', 'Key + row pointer / PK'], ['Per table', 'One', 'Many'], ['Lookup', 'Seek → row', 'Seek → fetch row (unless covering)']]},
  {'title': 'Index (country, city, created_at) — leftmost prefix', 'headers': ['Filter on', 'Uses index well?'],
   'rows': [['country', 'Yes'], ['country, city', 'Yes'], ['country, city, created_at', 'Yes'], ['city only', 'Usually not'], ['created_at only', 'No']]}],
 'complexity': [
  {'op': 'B-tree index seek', 'value': 'O(log n)', 'note': 'a few page reads'},
  {'op': 'Full table scan', 'value': 'O(n)'}],
 'codePatterns': [
  {'lang': 'sql', 'caption': 'Composite index matching filter + sort', 'code': 'CREATE INDEX idx_orders_customer_created\n  ON orders (customer_id, created_at DESC);\n\nSELECT id, total\nFROM orders\nWHERE customer_id = 123\nORDER BY created_at DESC\nLIMIT 20;'}],
 'topQuestions': [
  {'q': 'Clustered vs non-clustered index?', 'a': 'Clustered stores the rows in key order (one per table); non-clustered is a separate structure of key + row pointer (many per table).', 'followUps': ['What does an InnoDB secondary index store?']},
  {'q': 'What is the leftmost prefix rule?', 'a': 'A composite index serves filters on a left prefix of its columns; skipping the leading column loses the ordering.', 'followUps': ['What is a skip scan?']},
  {'q': 'Column order in a composite index?', 'a': 'Equality first, then range, then ordering columns; lead with what queries filter on most; verify with the plan.', 'followUps': ['Where does the ORDER BY column go?']},
  {'q': 'Composite vs two single-column indexes?', 'a': 'One composite seek satisfies equality + ordering; two single indexes need a row-set intersection and still sort.', 'followUps': []}],
 'memoryCue': 'Clustered = the phone book itself (one order); non-clustered = the index at the back pointing to pages. Composite = sort by surname, then first name — you can\'t look up by first name alone.',
 'sheet': [
  'Clustered index = rows in key order, one per table; non-clustered = key + pointer, many.',
  'Composite index: leftmost prefix rule; equality → range → order-by.',
  '(customer_id, created_at) serves filter-by-customer + sort-by-date with no sort step.',
  'PK/unique constraints are already indexes — don\'t duplicate them.'],
}

topic = {
 'id': 'sql.performance.indexes', 'subject': 'sql', 'slug': 'indexes-query-optimization',
 'title': 'SQL Indexes: Clustered, Non-clustered & Composite',
 'summary': 'How clustered and non-clustered indexes store rows and pointers, and how composite indexes are ordered and matched by the leftmost prefix rule.',
 'difficulty': 'intermediate', 'estMinutes': {'learn': 12, 'revise': 2}, 'origin': 'mixed',
 'tags': ['sql', 'indexes', 'clustered-index', 'composite-index', 'query-optimization'],
 'sources': [
  {'id': IDX, 'title': 'HLD Fundamentals · Indexing (one-liner, sections 05, 06, 11, Qs 1, 4, 5, 11, 14)', 'url': 'https://bijit01012000.github.io/java-full-course-notes/hld/fundamentals/indexing.html'},
  {'id': QO, 'title': 'HLD Fundamentals · Query Optimization (Q9)', 'url': 'https://bijit01012000.github.io/java-full-course-notes/hld/fundamentals/query-optimization.html'},
  {'id': SQL('Q20'), 'title': 'Step-15 SQL — Q20 What are indexes in SQL?'}],
 'related': ['hld.fundamentals.indexing', 'hld.fundamentals.query-optimization', 'sql.performance.explain', 'sql.basics.keys-constraints'],
 'learn': strip_internal(learn), 'questions': questions, 'revise': revise,
}

frag = {
 'site_hld-indexing_slice.blocks.jsonl': '\n\n'.join(json.dumps(b, ensure_ascii=False) for b in [ib[0]] + ib[20:29] + ib[47:51]),
 'site_hld-indexing_Q1-4-5-11-14.json': json.dumps([qa_i[n - 1] for n in (1, 4, 5, 11, 14)], ensure_ascii=False, indent=1),
 'site_hld-query-optimization_Q9.json': json.dumps(qa_q[8], ensure_ascii=False, indent=1),
 'Step-15-SQL_Q20.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(s15[589:615], 590)),
}
site_in = block_words([ib[0]] + ib[20:29] + ib[47:51]) + block_words([qa_i[n - 1] for n in (1, 4, 5, 11, 14)]) + block_words(qa_q[8])
pdf_in = words('\n'.join(s15[589:615]))
learn_out = block_words(topic['learn']); q_out = block_words(questions)
ledger = {
 'topic': topic['id'],
 'demoSlice': 'Clustered vs non-clustered + composite index basics: HLD indexing page one-liner, sections 05 (single-column and composite), 06 (leftmost prefix rule), 11 (primary keys and unique indexes) verbatim; HLD indexing Qs 1, 4, 5, 11, 14; query-optimization Q9; Step-15 Q20. Clustered vs non-clustered section and Q are AUTHORED — no source covers it (gap).',
 'sourcesRead': [
  {'id': IDX, 'fragments': len(ib), 'words': words(site_text('hld_fundamentals_indexing')), 'sliceFragments': 14},
  {'id': QO, 'fragments': len(qb), 'words': words(site_text('hld_fundamentals_query-optimization')), 'sliceFragments': 1},
  {'id': 'pdf:Step-15-SQL', 'words': words('\n'.join(s15)), 'note': 'index Qs: Q20 (in slice), Q21 EXPLAIN, Q22 index on a view (deferred). No clustered vs non-clustered Q (only "UNIQUE CLUSTERED INDEX" inside Q22 indexed-view example). Q8/Q28 primary vs unique key → linked.'},
  {'id': 'pdf:Step-16-Spring-Data-JPA', 'words': words('\n'.join(lines('Step-16'))), 'note': 'grepped for index/performance: no index Q found'}],
 'wordCounts': {'sliceSourceWordsIn': {'site': site_in, 'pdf': pdf_in}, 'learnWordsOut': learn_out, 'questionWordsOut': q_out, 'authoredLearnWords': block_words([b for b in topic['learn'] if b.get('origin') == 'authored'])},
 'decisions': [
  {'action': 'merged', 'kept': 'q-what-is-index (site:hld/fundamentals/indexing.html#questions Q1)', 'dropped': 'pdf:Step-15-SQL#Q20', 'reason': 'same question; Step-15 adds book analogy and index types (single, composite, unique) with SQL — union kept'},
  {'action': 'kept-both', 'items': ['site:hld/fundamentals/indexing.html#s5 composite bullets', 'site:hld/fundamentals/query-optimization.html#s8 "equality-then-sort" bullets'], 'reason': 'query-optimization s8 has distinct points (covering, partial indexes, low-selectivity in composite) — s8 deferred, not dropped; the equality-then-sort bullet is near-duplicate of s5 rule of thumb → collapse on full migration'},
  {'action': 'kept-both', 'items': ['site indexing Q4 composite index', 'site query-optimization Q9 composite vs two single-column'], 'reason': 'different questions'},
  {'action': 'authored', 'item': 'clustered vs non-clustered section, compare, engine table, SQL example, q-clustered-vs-nonclustered', 'reason': 'requested slice topic; no source text exists for it'},
  {'action': 'placement', 'item': 'Q&A only in questions[]', 'reason': 'site interview-question details and Step-15 Q20 live in questions[] only; learn keeps prose sections'},
  {'action': 'fixed-artefact', 'item': 'q-what-is-index', 'reason': 'Step-15 "Types of Indexes" sub-list reflowed into a bullet list; SQL statements moved to the question code block'},
 ],
 'deferred': {
  'learn': ['site:hld/fundamentals/indexing.html key-terms table, sections 01–04 (what is an index, why faster, B-tree, range queries), 07–10 (covering, indexes not free, selectivity, why ignored), 12–13 (when to add, too many), trade-offs, traps',
            'site:hld/fundamentals/query-optimization.html all sections (problem, how a query runs, cost-based optimizer, statistics, finding queries, reading plans, reducing rows/pages, indexing for query shape, joins, sorting/aggregation/pagination, N+1, fix-verify), trade-offs, traps'],
  'questions': [{'item': f'{IDX}#questions Q{n}', 'q': re.sub(r'^\d+\.\s*', '', qa_i[n - 1]['q'])} for n in range(1, len(qa_i) + 1) if n not in (1, 4, 5, 11, 14)] +
               [{'item': f'{QO}#questions Q{n}', 'q': re.sub(r'^\d+\.\s*', '', qa_q[n - 1]['q'])} for n in range(1, len(qa_q) + 1) if n != 9] +
               [{'item': SQL('Q21'), 'q': 'How can you identify which indexes are being used in a query?', 'to': 'sql.performance.indexes (full) / sql.performance.explain'},
                {'item': SQL('Q22'), 'q': 'Can you have an index on a view? If yes, how?', 'to': 'sql.performance.indexes (full)'}],
  'linked': [{'to': 'sql.basics.keys-constraints', 'items': [SQL('Q8') + ' primary vs unique key', SQL('Q28') + ' PRIMARY KEY vs UNIQUE']}]},
 'verbatimCheck': 'Site blocks copied unchanged from html2blocks.py output; site Q&A answers taken from the converted <details> answer blocks; Step-15 Q20 reflowed from lines 592–614 by lib.para(). Fragments contain exactly the slice used.',
}
save('sql', 'indexes-query-optimization', topic, ledger, frag)
print('learn blocks', len(topic['learn']), 'questions', len(questions), 'learn words', learn_out, 'q words', q_out, 'in', site_in, pdf_in)
