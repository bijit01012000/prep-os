import sys, json, copy
sys.path.insert(0, __import__('os').path.dirname(__file__))
from lib import *

SITE = 'site:lecture-33.html'
S2 = lambda l: f'pdf:Step-2-Core-Java-L2#p{page("Step-2", l)}'
S3 = lambda q: f'pdf:Step-3-Core-Java-L3#{q}'
S4 = lambda q: f'pdf:Step-4-Core-Java-L4#{q}'
LLD = lambda loc: f'pdf:LLD-Book#{loc}'

sb = site_blocks('lecture-33')
def site(i):
    b = copy.deepcopy(sb[i]); b['sources'] = [SITE + ('#' + cur_anchor[0] if cur_anchor[0] else '')]; return b
cur_anchor = [None]
def site_range(a, b):
    out = []
    for i in range(a, b + 1):
        blk = sb[i]
        if blk['type'] == 'heading': cur_anchor[0] = blk['id']
        out.append(site(i))
    return out

learn = []
learn.append(H('Overview', 'overview', origin='authored'))
learn.append(md('This demo slice covers what happens inside a `HashMap` on `put` and `get`: the bucket array, how a key becomes a bucket index, the tuning constants, and how collisions are chained, treeified and resized away.', origin='authored'))
learn += site_range(27, 45)  # sections 5-7: bucket array & hashing, constants, collisions/treeify/resize
learn.append({'type': 'interactive', 'component': 'HashMapVisualizer', 'props': {},
              'caption': 'Put keys into a 16-bucket table: watch hash → spread → (n-1) & hash, collisions chaining, a resize at 12 entries and a bin treeifying at 8 nodes.',
              'origin': 'authored'})
learn.append(H('Common mistakes & interview insights', 'mistakes-insights', origin='authored'))
learn.append({'type': 'callout', 'variant': 'mistake', 'title': 'Mistakes seen in answers and code', 'origin': 'authored', 'md':
'- Saying a bin "becomes a tree at 8" without the **capacity ≥ 64** condition — below 64 the table resizes instead.\n'
'- Assuming `new HashMap<>(n)` holds `n` entries without resizing — the threshold is `capacity × 0.75`.\n'
'- Claiming the Java 8 tail-insertion change made `HashMap` thread-safe — it only removed the resize loop.'})
learn.append({'type': 'callout', 'variant': 'realworld', 'title': 'Scenario: loading 1 million product ids into a map', 'origin': 'authored', 'md':
'A batch job builds `Map<Long, Product>` with about 1,000,000 entries. `new HashMap<>(1_000_000)` rounds up to 1,048,576 buckets, whose threshold is 786,432 — so the map still resizes once, copying every node. Size for the threshold instead: `new HashMap<>((int) (1_000_000 / 0.75f) + 1)`, or on Java 19+ `HashMap.newHashMap(1_000_000)`, which does that arithmetic for you.'})
learn.append({'type': 'callout', 'variant': 'interview', 'title': 'Answering "explain HashMap put/get" in about a minute', 'origin': 'authored', 'md':
'1. **Structure** — a lazily created `Node[]` table, default 16 buckets, load factor 0.75.\n'
'2. **Index** — `hashCode()` → spread `h ^ (h >>> 16)` → `(n - 1) & hash`.\n'
'3. **Lookup** — walk the bin comparing `hash` first, then `equals`.\n'
'4. **Collisions** — chain in the bin; treeify at 8 nodes once capacity ≥ 64, back to a list below 6.\n'
'5. **Resize** — when size > capacity × 0.75 the table doubles; each node stays or moves by `oldCap`.\n\n'
'Then stop and let the interviewer pick the follow-up.'})

# ---------- Questions ----------
rows = sb[74]['rows']
def srow(i): return rows[i][0], rows[i][1]
SQ = SITE + '#16-likely-interview-questions'
questions = []
def Q(id, q, a, sources, follow=None, diff='core', code=None, origin='source', **kw):
    d = {'id': id, 'q': q, 'a': a, 'difficulty': diff, 'sources': list(dict.fromkeys(sources)), 'origin': origin}
    if code: d['code'] = code
    if follow: d['followUps'] = follow; d['followUpsOrigin'] = 'authored'
    d.update(kw); questions.append(d)

q, a = srow(0); Q('q-set-vs-list', q, a, [SQ], ['Why does `HashSet.add` return a boolean?', 'Can a `Set` contain `null`?'])
q, a = srow(1)
Q('q-hashset-internal', 'How is `HashSet` implemented internally, and how does it ensure there are no duplicates?',
  a + '\n\n' + para('Step-2', 807, 809), [SQ, S2(805)],
  ['What is the `PRESENT` object and why is it shared?', 'What does `TreeSet` use internally?', 'Why is `HashSet` iteration order unpredictable?'])
q, a = srow(2)
Q('q-set-impls', 'HashSet vs LinkedHashSet vs TreeSet — when does each win? (How do you preserve insertion order, or keep elements sorted?)',
  a + '\n\n' + para('Step-4', 327, 331) + '\n\n- **Preserve insertion order:** ' + para('Step-2', 788, 788) + '\n- **Keep elements sorted:** ' + para('Step-2', 791, 792),
  [SQ, S4('Q38'), S2(787)], ['What extra memory does `LinkedHashSet` pay for its order?', 'Which of the three rejects `null`, and why?'])
q, a = QA('Step-2', 822, 822, 825)
Q('q-treeset-example', q, a, [S2(822)])
q, a = srow(3); Q('q-map-not-collection', q, a, [SQ], ['Which `Map` views are `Collection`s, and are they live?'])
q, a = QA('Step-2', 832, 832, 838)
Q('q-hashmap-internal-working', q, a + '\n\n' + fix_lld(para('LLD-Interview', 2053, 2056)), [S2(832), LLD('Q5.2')],
  ['Why is the table size always a power of two?', 'Why spread the hash with `h ^ (h >>> 16)`?', 'What does `put` return when the key already exists?', 'Is a lookup still O(1) when a bin is treeified?'], diff='core')
q, a = srow(4); Q('q-default-capacity', q, a, [SQ], ['What is the 13th insert into a default map going to trigger?'])
q, a = srow(5); Q('q-load-factor', q, a, [SQ], ['What happens if you set the load factor to 0.5? To 1.0?'])
q, a = srow(6); Q('q-bucket-index', q, a, [SQ], ['Where does a `null` key go?'], diff='intermediate')
q, a = srow(7)
Q('q-collision', 'What happens on a collision — when two keys have the same hash code? How does HashMap handle it?',
  a + '\n\n' + para('Step-2', 841, 844) + '\n\n' + para('Step-2', 847, 850), [SQ, S2(839), S2(846)],
  ['Why does treeify need capacity ≥ 64?', 'Why untreeify at 6 instead of 8?', 'How do keys that are not `Comparable` get ordered inside a tree bin?'])
q, a = QA('Step-2', 852, 853, 856)
Q('q-java8-changes', q, a, [S2(852)], ['What JDK 7 bug did tail insertion remove?', 'Does the Java 8 change make `HashMap` thread-safe?'])
q, a = srow(8); Q('q-resize', q, a, [SQ], ['Why can a node only stay at `index` or move to `index + oldCap`?', 'How do you avoid repeated resizes when loading a large map?'], diff='intermediate')
q, a = srow(9)
Q('q-equals-hashcode-together', 'How do `hashCode()` and `equals()` work together in a collection — why do they matter for map keys?',
  a + '\n\n' + para('Step-2', 812, 814), [SQ, S2(811)], ['Can two unequal objects have the same hash code?', 'Can two equal objects have different hash codes?'])
q, a = QA('Step-3', 173, 174, 180)
Q('q-override-only-equals', 'What happens if you override only `equals()` and not `hashCode()` in a custom key class? Why must you override both?',
  para('Step-2', 818, 820) + '\n\n' + a + '\n\n' + fix_lld(para('LLD-Interview', 2039, 2041)) + '\n\n**Follow-up:** ' + fix_lld(para('LLD-Interview', 2043, 2043).replace('F O L LOW- U P', '').strip()),
  [S2(816), S3('Core-Q21'), LLD('Q5.1')], ['What does `Object.hashCode()` return by default?', 'How does a `record` solve this?'])
q, a = QA('Step-3', 165, 165, 171)
Q('q-mutable-keys', q, a + '\n\n**Why must keys be immutable?** ' + fix_lld(para('LLD-Interview', 2058, 2059).split('→', 1)[1].strip()),
  [S3('Core-Q20'), LLD('Q5.2')], ['Is a `String` safe as a key? Why?', 'If you must use a mutable key, what is the safe update sequence?'])
q1, a1 = QA('Step-3', 371, 372, 376); q2, a2 = QA('Step-4', 115, 116, 122); q3, a3 = QA('Step-4', 211, 211, 217)
Q('q-custom-equals', 'How would you override `equals()` to compare the content of two custom objects (e.g. user profiles by their unique id)?',
  a1 + '\n\n' + a2 + '\n\n' + a3, [S3('Core-Q44'), S4('Q14'), S4('Q25')],
  ['Should an entity compare all fields or only its id?', 'Why use `Objects.equals` inside `equals`?', '`instanceof` vs `getClass()` in `equals` — what changes with subclasses?'], diff='intermediate')
q, a = QA('Step-2', 858, 858, 861)
Q('q-class-as-key', q,
  '> **Source answer (appears mis-pasted in the PDF — it answers a functional-interface question):** ' + a +
  '\n\n**Correct answer (authored):** Yes. Any object can be a `HashMap` key, including instances of your own class (and even `Class` objects). For correct behaviour the class must override `equals()` and `hashCode()` from the same fields and should be immutable — otherwise lookups miss or the entry becomes unreachable (see the questions above).',
  [S2(858)], origin='mixed')
q, a = QA('Step-3', 182, 183, 190)
Q('q-identityhashmap', q, a, [S3('Core-Q22')], ['Name a real use of `IdentityHashMap`.'], diff='intermediate')
q, a = srow(10)
Q('q-internal-structures', 'What do HashMap, TreeMap, HashSet and TreeSet use internally? How is `TreeMap` implemented?',
  a + '\n\n' + para('Step-2', 896, 898) + '\n\n' + para('Step-2', 900, 902), [SQ, S2(894)])
q, a = srow(11); Q('q-null-keys', q, a, [SQ], ['Why does `ConcurrentHashMap` reject `null` values?'])
Q('q-complexity-hash', 'What are the time complexities of insertion, deletion and retrieval for HashSet and HashMap?',
  '- **Insertion:** Average: O(1); Worst case: O(n) when rehashing occurs\n- **Deletion:** Average: O(1); Worst case: O(n) when rehashing occurs\n- **Retrieval:** Average: O(1); Worst case: O(n) when rehashing occurs (due to hash collisions)\n\nNOTE: HashSet and HashMap are not internally sorted',
  [S2(874)], ['Since Java 8, what is the worst case for a single crowded bin?'], note='PDF list was flattened 1–9 by extraction; regrouped into three operations.')
Q('q-complexity-tree', 'What are the time complexities of insertion, deletion and retrieval for TreeSet and TreeMap?',
  para('Step-2', 891, 891), [S2(889)])
q, a = QA('Step-2', 934, 934, 937); q2, a2 = QA('Step-2', 939, 939, 942)
Q('q-hashmap-vs-treemap', 'Difference between HashMap and TreeMap — and when would you prefer a TreeMap?', a + '\n\n' + a2, [S2(934), S2(939)],
  ['Which `NavigableMap` methods would you use to find the nearest price?', 'Can `TreeMap` hold a `null` key?'])
q1, a1 = QA('Step-2', 944, 944, 947); q2, a2 = QA('Step-3', 400, 400, 407); q3, a3 = QA('Step-3', 425, 425, 431)
Q('q-treemap-object-keys', 'Can we add objects as keys in a TreeMap? How does TreeSet sort elements when it stores objects and not wrapper classes?',
  a1 + '\n\n' + a2 + '\n\n' + a3, [S2(944), S3('Core-Q47'), S3('Core-Q50')],
  ['What exception do you get when the key is neither `Comparable` nor given a `Comparator`?', 'What happens when `compareTo` is inconsistent with `equals`?'])
q, a = QA('Step-4', 56, 57, 63)
Q('q-trading-app', q, a, [S4('Q7')], ['How would you get the best bid at or below a price?', 'What would you use if several threads update prices? (hint: `ConcurrentSkipListMap`)'], diff='intermediate')
q, a = QA('Step-3', 378, 379, 387)
Q('q-session-thread-safety', q, a, [S3('Core-Q45')], code=[{'lang': 'java', 'code': 'Map<String, SessionData> sessionMap = new ConcurrentHashMap<>();'}],
  follow=['Why is `Collections.synchronizedMap` slower under contention?', 'How do you update one session atomically?'], diff='intermediate')
qa1, aa1 = QA('Step-2', 863, 863, 866); qa2, aa2 = QA('Step-2', 868, 869, 872); qa3, aa3 = QA('Step-3', 1022, 1022, 1029)
Q('q-concurrenthashmap', 'What is ConcurrentHashMap, how does it work internally, and how does it improve performance in a multi-threaded environment?',
  aa1 + '\n\n' + aa2 + '\n\n' + aa3 + '\n\n> **Note (authored):** the "segments" description is the JDK 7 design. Since JDK 8 there is one table; empty bins are filled with CAS and a non-empty bin is locked on its first node — see the deep dive above.',
  [S2(863), S2(868), S3('Concurrency-Q19')], ['Why are `null` keys and values forbidden?', 'Is `size()` exact under concurrent writes?', 'What does "weakly consistent iterator" mean?'], diff='intermediate', origin='mixed')


KEEP = ['q-hashmap-internal-working', 'q-bucket-index', 'q-default-capacity', 'q-load-factor', 'q-collision', 'q-java8-changes', 'q-resize', 'q-complexity-hash']
allq = {q['id']: q for q in questions}
questions = [allq[k] for k in KEEP]
deferred_q = [{'item': q['id'], 'q': q['q'], 'sources': q['sources'], 'origin': q['origin']} for k, q in allq.items() if k not in KEEP]

revise = {
 'mustKnow': [
  '`HashMap` = `Node<K,V>[] table`; each node holds `hash`, `key`, `value`, `next`.',
  'Table is lazily allocated: the first `put` creates 16 buckets.',
  'Index: `hashCode()` → `h ^ (h >>> 16)` → `(n - 1) & hash`; a `null` key hashes to 0 → bucket 0.',
  'Spread exists because the power-of-two mask only reads the low bits.',
  'Defaults: capacity 16, load factor 0.75, threshold = capacity × loadFactor = 12.',
  'Lookup walks the bin comparing `hash` first, then `equals`.',
  'Collision: chain via `next`; treeify at 8 nodes **and** capacity ≥ 64; untreeify below 6.',
  'Resize doubles capacity; a node stays at `index` or moves to `index + oldCap` (one bit test).',
  'JDK 7 head insertion could loop under concurrent resize; JDK 8 inserts at the tail — still not thread-safe.'],
 'traps': [
  'Bin reaches 8 nodes but capacity < 64 → the map resizes, it does not treeify.',
  'The 13th insert into a default map triggers the resize to 32.',
  'Load factor is a time-space trade-off: lower = fewer collisions but more buckets and resizes.',
  '"O(1) always" is wrong: a crowded bin is a list (O(n)) or, once treeified, O(log n).'],
 'compare': [
  {'title': 'Bin shapes', 'headers': ['', 'List bin', 'Tree bin'],
   'rows': [['When', 'default; fewer than 8 nodes, or table < 64', '≥ 8 nodes and capacity ≥ 64'], ['Node type', '`Node` (`next` chain)', '`TreeNode` (red-black)'], ['Lookup in bin', 'O(n) walk', 'O(log n)'], ['Back to list', '—', 'below 6 nodes']]},
  {'title': 'Before vs after Java 8', 'headers': ['', 'Before Java 8', 'Java 8+'],
   'rows': [['Collisions', 'Linked list only', 'List, converted to balanced tree when crowded'], ['Insertion in bin', 'Head', 'Tail'], ['Concurrent resize', 'Could form a cycle (infinite loop)', 'Loop bug removed — still not thread-safe']]}],
 'complexity': [
  {'op': 'put / get / remove (avg)', 'value': 'O(1)'},
  {'op': 'worst case, list bin', 'value': 'O(n)'},
  {'op': 'worst case, treeified bin', 'value': 'O(log n)'},
  {'op': 'resize', 'value': 'O(n)', 'note': 'doubles the table; amortised O(1) per put'}],
 'codePatterns': [
  {'lang': 'java', 'caption': 'Key → bucket index (JDK 8+)', 'code': 'static final int hash(Object key) {\n    int h;\n    return (key == null) ? 0 : (h = key.hashCode()) ^ (h >>> 16);\n}\n\nint index = (n - 1) & hash;   // n = table length'},
  {'lang': 'text', 'caption': 'Resize split', 'code': 'newIndex = (e.hash & oldCap) == 0 ? oldIndex : oldIndex + oldCap'}],
 'topQuestions': [
  {'q': 'How does HashMap work internally?', 'a': 'Bucket array; spread hash and mask to an index; chain colliding keys and compare with equals; treeify crowded bins; double at 0.75 load. Average O(1).', 'followUps': ['Why power-of-two capacity?', 'Why spread with h ^ (h >>> 16)?']},
  {'q': 'What happens on a collision?', 'a': 'Both entries live in the same bin as a linked list, told apart by equals; at 8 nodes (capacity ≥ 64) the bin becomes a red-black tree.', 'followUps': ['Why does treeify need capacity ≥ 64?']},
  {'q': 'When does a HashMap resize?', 'a': 'When size exceeds capacity × loadFactor (12 for a default map); the table doubles and each node stays or moves by oldCap.', 'followUps': ['How do you pre-size for 1M entries?']},
  {'q': 'What changed in Java 8?', 'a': 'Crowded bins become balanced trees, and insertion moved from head to tail, removing the concurrent-resize loop.', 'followUps': ['Is HashMap thread-safe now?']}],
 'memoryCue': 'Hash → Spread → Mask → Chain → Tree (8 & 64) → Double (0.75 → 12 → 32).',
 'sheet': [
  'HashMap index = (n-1) & (h ^ h>>>16); null key → bucket 0.',
  'Defaults 16 / 0.75 → resize after 12 entries, doubling.',
  'Treeify at 8 only if capacity ≥ 64; untreeify below 6.',
  'Java 8: tree bins + tail insertion; still not thread-safe.'],
}

topic = {
 'id': 'java.collections.hashmap', 'subject': 'java', 'slug': 'hashmap-internals',
 'title': 'HashMap Internals: put, get & Collisions',
 'summary': 'What happens inside a HashMap on put and get — bucket array, hash spreading and masking, load factor, collision chains, treeify and resize.',
 'difficulty': 'core', 'estMinutes': {'learn': 12, 'revise': 2}, 'origin': 'mixed',
 'tags': ['collections', 'hashing', 'hashmap', 'collisions'],
 'sources': [
  {'id': SITE, 'title': 'Lecture 33 · Set & Map Interface in Java | Internal Working of HashMap, HashSet & TreeMap (sections 5–7)', 'url': 'https://bijit01012000.github.io/java-full-course-notes/lecture-33.html'},
  {'id': 'pdf:Step-2-Core-Java-L2#p19-p20', 'title': 'Step-2 Core Java Level II — Collection Framework (HashMap Qs, pp. 19–20)'},
  {'id': 'pdf:LLD-Book#Q5.2', 'title': 'LLD Interview Book — Java must-knows, Q5.2'}],
 'related': ['java.collections.hashset-treemap', 'java.object.equals-hashcode', 'java.concurrency.concurrent-collections', 'java.collections.framework'],
 'learn': strip_internal(learn), 'questions': questions, 'revise': revise,
}

slice_site = '\n\n'.join(json.dumps(b, ensure_ascii=False) for b in sb[27:46])
frag = {
 'site_lecture-33_sections-5-7.blocks.jsonl': slice_site,
 'Step-2-Core-Java-L2_L832-L887.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('Step-2')[831:887], 832)),
 'LLD-Book_Q5.2_L2047-L2059.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('LLD-Interview')[2046:2059], 2047)),
}
slice_site_words = block_words(sb[27:46]) + sum(words(' '.join(r)) for r in rows[4:9])
pdf_in = sum(words('\n'.join(lines(n)[a-1:b])) for n, a, b in [('Step-2', 832, 856), ('Step-2', 874, 887), ('LLD-Interview', 2053, 2059)])
learn_out = block_words(topic['learn']); q_out = block_words(questions)
authored_out = block_words([b for b in topic['learn'] if b.get('origin') == 'authored'])
ledger = {
 'topic': topic['id'],
 'demoSlice': 'HashMap put/get + collisions: site lecture-33 sections 5 (bucket array & hashing), 6 (internal constants), 7 (collisions, treeify, resize) verbatim; site section-16 rows on capacity, load factor, bucket index, collision, resize; Step-2 pp.19–20 HashMap internal working / collision / Java 8 change / complexity Qs; LLD Q5.2.',
 'sourcesRead': [
  {'id': SITE, 'fragments': len(sb), 'words': words(site_text('lecture-33')), 'sliceFragments': 19},
  {'id': 'pdf:Step-1-Core-Java-L1', 'fragments': 30, 'words': words('\n'.join(lines('Step-1'))), 'note': 'read in full; no HashMap question'},
  {'id': 'pdf:Step-2-Core-Java-L2#p18-p21', 'fragments': 21, 'words': words('\n'.join(lines('Step-2')[743:947]))},
  {'id': 'pdf:Step-3-Core-Java-L3', 'fragments': 9, 'words': words('\n'.join(lines('Step-3'))), 'note': 'relevant Qs all outside slice → deferred'},
  {'id': 'pdf:Step-4-Core-Java-L4', 'fragments': 4, 'words': words('\n'.join(lines('Step-4'))), 'note': 'relevant Qs all outside slice → deferred'},
  {'id': 'pdf:LLD-Book#p26-p29', 'fragments': 5, 'words': words('\n'.join(lines('LLD-Interview')[1690:2075]))}],
 'wordCounts': {'sliceSourceWordsIn': {'site': slice_site_words, 'pdf': pdf_in}, 'learnWordsOut': learn_out, 'questionWordsOut': q_out, 'authoredLearnWords': authored_out},
 'decisions': [
  {'action': 'merged', 'kept': 'q-hashmap-internal-working', 'dropped': 'pdf:LLD-Book#Q5.2', 'reason': 'same question; LLD model answer appended (adds 8/64, 0.75, doubling)'},
  {'action': 'merged', 'kept': 'q-collision (site:lecture-33.html#16 row "What happens on a collision?")', 'dropped': ['pdf:Step-2#p19 "What happens when two keys have the same hash code?"', 'pdf:Step-2#p19 "How does a HashMap handle collisions in Java?"'], 'reason': 'same question in three phrasings; union of distinct points'},
  {'action': 'merged', 'kept': 'site:lecture-33.html#5-7', 'dropped': 'pdf:LLD-Book#p29 "HashMap internals (asked everywhere)" paragraph', 'reason': 'every point already in site sections 5–7'},
  {'action': 'relocated', 'item': 'site:lecture-33.html#16 rows 5–9', 'to': 'questions q-default-capacity, q-load-factor, q-bucket-index, q-collision, q-resize', 'reason': 'single canonical Q list'},
  {'action': 'fixed-artefact', 'item': 'q-complexity-hash', 'reason': 'PDF nested list flattened into items 1–9; regrouped into Insertion/Deletion/Retrieval, same words'},
 ],
 'deferred': {
  'learn': ['site:lecture-33.html intro + sections 1–4 (Set interface, three Set implementations, HashSet backed by HashMap, Map interface)',
            'site:lecture-33.html sections 8–17 (equals/hashCode contract, TreeMap/NavigableMap, null rules, Map comparison table, pitfalls, myth vs reality, 7 trap questions, points to remember, final summary)',
            'site:lecture-33.html#16 rows 1–4, 10–12 (Set vs List, HashSet impl, Set impls, Map not Collection, equals/hashCode, TreeMap impl, null keys)',
            'pdf:LLD-Book#p27 EqualityDemo code + THE RULE (kept-both with site section 8 Point demo when migrated)',
            'authored deep dive: ConcurrentHashMap JDK 7 segments vs JDK 8 CAS/per-bin locking (draft in build script)'],
  'questions': deferred_q,
  'notes': ['q-class-as-key: PDF answer (Step-2 p20) is mis-pasted (functional interface text) — keep verbatim + authored correction when migrated',
            'pdf:Step-3 Q47 and Q50 are the identical question — merge on migration',
            'Step-3 Concurrency-Q19 / Step-2 CHM answers describe JDK 7 segments — add JDK 8 correction'],
  'linked': [
   {'to': 'java.object.equals-hashcode', 'items': ['pdf:Step-1#Q21', 'pdf:Step-2#p9 == vs .equals()']},
   {'to': 'java.collections.framework', 'items': ['pdf:Step-1#Q23', 'pdf:Step-2#p18 framework/interfaces/Iterator/common methods/concurrency/choosing/Java 8/ListIterator/sort algorithms, ArrayList-LinkedList-HashSet use case, ArrayList/LinkedList internals', 'pdf:LLD-Book#p28 Collections pick-by-need table + CollectionsDemo']},
   {'to': 'java.collections.comparable-comparator', 'items': ['pdf:Step-3#Core-Q23..Q26', 'pdf:LLD-Book#p29 Comparable vs Comparator']},
   {'to': 'java.concurrency.concurrent-collections', 'items': ['pdf:Step-3#Concurrency-Q10', 'pdf:Step-4#Q8 CME', 'pdf:LLD-Book#p29 CME note']},
   {'to': 'java.collections.linkedhashmap-lru', 'items': ['pdf:Step-4#Q37']},
   {'to': 'java.collections.set-map-methods', 'items': ['site:lecture-34.html incl. EnumMap']}]},
 'verbatimCheck': 'Site blocks 27–45 (sections 5–7) copied unchanged from html2blocks.py output (stored in fragments as JSONL); site table answers copied cell-for-cell; PDF answers reflowed from line ranges by lib.para()/QA() (no retyping). See wordCounts.',
}
save('java', 'hashmap-internals', topic, ledger, frag)
print('learn blocks', len(topic['learn']), 'questions', len(questions), 'learn words', learn_out, 'q words', q_out, 'in', slice_site_words, pdf_in, 'deferredQ', len(deferred_q))
