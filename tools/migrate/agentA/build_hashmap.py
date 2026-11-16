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
# ---------- Overview ----------
learn.append(H('Overview', 'overview'))
cur_anchor[0] = None
learn.append(site(1))  # intro paragraph (block 0 = site provenance note, dropped)
# ---------- Core concepts ----------
learn += site_range(2, 45)  # sections 1-7: Set, impls, HashSet, Map, internals, constants, collisions
learn.append({'type': 'interactive', 'component': 'HashMapVisualizer', 'props': {},
              'caption': 'Put keys into a 16-bucket table: watch hash → spread → (n-1) & hash, collisions chaining, a resize at 12 entries and a bin treeifying at 8 nodes.',
              'origin': 'authored'})
learn += site_range(46, 51)  # section 8 equals/hashCode
# LLD book: distinct points (identity default, record, entity vs value rule)
learn.append(md('The LLD book shows the same contract from the modelling side — a class with no `equals`, a hand-written pair, and a `record` that generates both — and what each returns from a `HashMap` lookup:', sources=[LLD('p27')], origin='source'))
learn.append({'type': 'code', 'lang': 'java', 'caption': 'EqualityDemo.java (lld.model)', 'sources': [LLD('p27')], 'code':
'''import java.util.HashMap;
import java.util.Map;
import java.util.Objects;

class PointNoEquals {                                               // default equals: identity only
    final int x, y;
    PointNoEquals(int x, int y) { this.x = x; this.y = y; }
}

final class Point {
    private final int x, y;
    Point(int x, int y) { this.x = x; this.y = y; }

    @Override
    public boolean equals(Object other) {                                   // (1)
        if (this == other) return true;
        if (!(other instanceof Point p)) return false;
        return x == p.x && y == p.y;
    }

    @Override
    public int hashCode() { return Objects.hash(x, y); }                    // (2) built from the SAME fields
}

record PointRecord(int x, int y) {}                                          // (3) generates both for you

class EqualityDemo {
    public static void main(String[] args) {
        Map<Object, String> map = new HashMap<>();
        map.put(new PointNoEquals(1, 2), "treasure");
        map.put(new Point(1, 2), "treasure");
        map.put(new PointRecord(1, 2), "treasure");

        System.out.println("no equals : " + map.get(new PointNoEquals(1, 2)));
        System.out.println("hand-made : " + map.get(new Point(1, 2)));
        System.out.println("record    : " + map.get(new PointRecord(1, 2)));
    }
}'''})
learn.append({'type': 'code', 'lang': 'text', 'caption': 'Output', 'sources': [LLD('p27')], 'code': 'no equals : null\nhand-made : treasure\nrecord    : treasure'})
learn.append({'type': 'callout', 'variant': 'tip', 'title': 'The rule', 'sources': [LLD('p27')], 'md': fix_lld(para('LLD-Interview', 1893, 1894))})
learn += site_range(52, 63)  # TreeMap, null rules, comparison
# ---------- Deep dives ----------
learn.append(H('Deep dives', 'deep-dives', origin='authored'))
learn.append({'type': 'expandable', 'title': 'Deep dive: how ConcurrentHashMap differs from HashMap internally (JDK 7 vs JDK 8+)', 'origin': 'authored', 'blocks': [
    md('Several interview answers below describe `ConcurrentHashMap` as "divided into segments". That is the **JDK 7** design; JDK 8 replaced it. Know both, and say which one you are describing.', origin='authored'),
    {'type': 'compare', 'origin': 'authored', 'items': [
        {'label': 'JDK 7 — segments', 'md': '- A fixed array of `Segment` objects (default 16, set by `concurrencyLevel`).\n- Each segment is a small hash table guarded by its own `ReentrantLock`.\n- Writers to different segments never block each other; at most `concurrencyLevel` writers run in parallel.\n- Reads mostly avoid locking because entries are published through `volatile` fields.'},
        {'label': 'JDK 8+ — one table, per-bin locking', 'md': '- One `Node[]` table, laid out like `HashMap` (power-of-two size, spread hash, tree bins).\n- Inserting into an **empty** bin uses a lock-free CAS.\n- Updating a **non-empty** bin locks only that bin (`synchronized` on its first node).\n- Reads take no lock; resize is shared — threads that hit a moving bin help transfer it.\n- Size is tracked with striped counter cells, so `size()` is an estimate under concurrent writes.'},
    ]},
    md('Common to both: no `null` keys or values (a `null` from `get` must unambiguously mean "absent"), weakly consistent iterators that never throw `ConcurrentModificationException`, and atomic compound operations — `putIfAbsent`, `computeIfAbsent`, `compute`, `merge` — that replace check-then-act code.', origin='authored'),
    {'type': 'code', 'lang': 'java', 'origin': 'authored', 'caption': 'Atomic per-key update instead of get-then-put', 'code':
'''Map<String, Integer> hits = new ConcurrentHashMap<>();

// Racy: two threads can read the same old value and both write old + 1
// Integer old = hits.get(page); hits.put(page, old == null ? 1 : old + 1);

hits.merge(page, 1, Integer::sum);          // atomic for this key
hits.computeIfAbsent(user, u -> loadProfile(u)); // value computed at most once per key'''},
]})
# ---------- Common mistakes / interview insights ----------
learn.append(H('Common mistakes & interview insights', 'mistakes-insights', origin='authored'))
learn += site_range(64, 70)  # pitfalls, myth vs reality, trap questions (site)
learn.append({'type': 'callout', 'variant': 'mistake', 'title': 'More mistakes seen in real code', 'origin': 'authored', 'md':
'- **Check-then-act on a concurrent map.** `if (!map.containsKey(k)) map.put(k, v);` is two operations; another thread can insert in between. Use `putIfAbsent` / `computeIfAbsent`.\n'
'- **Arrays as keys.** Arrays inherit identity `equals`/`hashCode`, so `map.get(new int[]{1, 2})` never finds an entry stored with another array of the same contents. Use a `List`, a `record`, or a string key.\n'
'- **Iterating a `Collections.synchronizedMap` without holding its lock.** Each call is synchronized, but iteration is many calls; wrap the loop in `synchronized (map) { ... }` or use `ConcurrentHashMap`.\n'
'- **`hashCode` built from fields that `equals` ignores** (or vice versa). Equal objects can then land in different buckets — derive both from exactly the same fields.'})
learn.append({'type': 'callout', 'variant': 'realworld', 'title': 'Scenario: loading 1 million product ids into a map', 'origin': 'authored', 'md':
'A batch job builds `Map<Long, Product>` with about 1,000,000 entries. `new HashMap<>(1_000_000)` rounds up to 1,048,576 buckets, whose threshold is 786,432 — so the map still resizes once, copying every node. Size for the threshold instead: `new HashMap<>((int) (1_000_000 / 0.75f) + 1)`, or on Java 19+ `HashMap.newHashMap(1_000_000)`, which does that arithmetic for you. If several threads fill the map, switch to `ConcurrentHashMap` rather than adding locks around a `HashMap`.'})
learn.append({'type': 'callout', 'variant': 'interview', 'title': 'Answering "explain HashMap internals" in about a minute', 'origin': 'authored', 'md':
'1. **Structure** — a lazily created `Node[]` table, default 16 buckets, load factor 0.75.\n'
'2. **Index** — `hashCode()` → spread `h ^ (h >>> 16)` → `(n - 1) & hash`.\n'
'3. **Collisions** — chain in the bin, compare `hash` then `equals`; treeify at 8 nodes once capacity ≥ 64, back to a list below 6.\n'
'4. **Resize** — when size > capacity × 0.75 the table doubles; each node stays or moves by `oldCap`.\n'
'5. **Contract** — `equals`/`hashCode` from the same fields, immutable keys.\n'
'6. **Concurrency** — not thread-safe; use `ConcurrentHashMap`.\n\n'
'Then stop and let the interviewer pick the follow-up (treeify, resize cost, null keys, `ConcurrentHashMap`).'})
# ---------- Summary (site) ----------
learn += site_range(71, 72)  # points to remember
learn += site_range(75, 79)  # final summary
learn.append(md('The site\'s **Likely Interview Questions** table (section 16) is merged into the Interview questions list below, together with the PDF question banks.', origin='authored'))

# ---------- Questions ----------
rows = sb[74]['rows']
def srow(i): return rows[i][0], rows[i][1]
SQ = SITE + '#16-likely-interview-questions'
questions = []
def Q(id, q, a, sources, follow=None, diff='core', code=None, origin='source', **kw):
    d = {'id': id, 'q': q, 'a': a, 'difficulty': diff, 'sources': sources, 'origin': origin}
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

# ---------- Revise ----------
revise = {
 'mustKnow': [
  '`Set` = unique elements, no index; `Map` = unique keys → values and is **not** a `Collection`.',
  '`HashSet` wraps a `HashMap`: element = key, shared `PRESENT` = value.',
  '`HashMap` = lazily allocated `Node[]` table; default capacity 16, load factor 0.75, threshold 12.',
  'Index: `hashCode()` → `h ^ (h >>> 16)` → `(n - 1) & hash`; `null` key → bucket 0.',
  'Collision: chain in the bin; treeify at 8 nodes **only if** capacity ≥ 64 (else resize); untreeify below 6.',
  'Resize doubles capacity; each node stays at `index` or moves to `index + oldCap`.',
  'JDK 8 inserts at the tail (JDK 7 head insertion could loop under concurrent resize) — still not thread-safe.',
  '`equals` decides *whether*, `hashCode` decides *where*: override both from the same fields; keep keys immutable.',
  '`TreeMap`/`TreeSet` = red-black tree, O(log n), sorted, `NavigableMap` (`floorKey`, `ceilingKey`, `subMap`); duplicates judged by `compareTo`.',
  'Nulls: `HashMap` 1 null key + null values; `TreeMap` no null key; `Hashtable`/`ConcurrentHashMap` no nulls.',
  'Threads: `ConcurrentHashMap` (JDK 7 segments; JDK 8+ CAS + per-bin lock), not `Hashtable`.'],
 'traps': [
  'Bin reaches 8 nodes but capacity < 64 → the map **resizes**, it does not treeify.',
  '13th insert into a default map triggers the resize to 32.',
  'Override `equals` without `hashCode` → "duplicates" in a `HashSet`, misses in `HashMap.get`.',
  'Mutating a key field after `put` strands the entry in the wrong bucket.',
  '`TreeMap` treats `compareTo == 0` as duplicate even when `equals` is false.',
  '`get` returning `null` can mean "absent" or "stored null" — use `containsKey`.',
  'Answers saying `ConcurrentHashMap` uses segments describe JDK 7 only.'],
 'compare': [
  {'title': 'Map implementations', 'headers': ['', 'HashMap', 'LinkedHashMap', 'TreeMap', 'Hashtable', 'ConcurrentHashMap'],
   'rows': [['Order', 'None', 'Insertion/access', 'Sorted', 'None', 'None'], ['Null key', 'One', 'One', 'No', 'No', 'No'],
            ['Null values', 'Yes', 'Yes', 'Yes', 'No', 'No'], ['Thread-safe', 'No', 'No', 'No', 'Yes (every method)', 'Yes (striping)'],
            ['get/put', 'O(1)', 'O(1)', 'O(log n)', 'O(1)', 'O(1)'], ['Iterator', 'Fail-fast', 'Fail-fast', 'Fail-fast', 'Fail-fast', 'Weakly consistent']]},
  {'title': 'Set implementations', 'headers': ['', 'HashSet', 'LinkedHashSet', 'TreeSet'],
   'rows': [['Backed by', 'HashMap', 'Hash table + linked list', 'TreeMap (red-black)'], ['Order', 'None', 'Insertion', 'Sorted'],
            ['Cost', 'O(1)', 'O(1) + list overhead', 'O(log n)'], ['Duplicate rule', 'equals + hashCode', 'equals + hashCode', 'compareTo / Comparator']]}],
 'complexity': [
  {'op': 'HashMap get/put/remove (avg)', 'value': 'O(1)'},
  {'op': 'HashMap worst case per bin', 'value': 'O(log n)', 'note': 'treeified bin; O(n) for a list bin (pre-Java 8 / small table)'},
  {'op': 'Resize', 'value': 'O(n)', 'note': 'doubles table; amortised O(1) per put'},
  {'op': 'TreeMap / TreeSet ops', 'value': 'O(log n)'}],
 'codePatterns': [
  {'lang': 'java', 'caption': 'Bucket index (JDK 8+)', 'code': 'static final int hash(Object key) {\n    int h;\n    return (key == null) ? 0 : (h = key.hashCode()) ^ (h >>> 16);\n}\nint index = (n - 1) & hash;   // n = table length'},
  {'lang': 'java', 'caption': 'equals + hashCode from the same fields (or use a record)', 'code': '@Override public boolean equals(Object o) {\n    if (!(o instanceof Point)) return false;\n    Point p = (Point) o;\n    return x == p.x && y == p.y;\n}\n@Override public int hashCode() { return Objects.hash(x, y); }'},
  {'lang': 'java', 'caption': 'Atomic per-key update on ConcurrentHashMap', 'code': 'hits.merge(page, 1, Integer::sum);'}],
 'topQuestions': [
  {'q': 'How does HashMap work internally?', 'a': 'Bucket array; spread hash and mask to an index; chain collisions, treeify at 8 (cap ≥ 64); double when size > capacity × 0.75. Average O(1).', 'followUps': ['Why power-of-two capacity?', 'Is it thread-safe?']},
  {'q': 'What if you override only equals?', 'a': 'Equal objects get different identity hash codes, land in different buckets: `get` misses and sets hold duplicates.', 'followUps': ['Can unequal objects share a hash code?']},
  {'q': 'How is HashSet implemented?', 'a': 'A wrapped HashMap: element as key, shared PRESENT constant as value.', 'followUps': ['What does TreeSet use?']},
  {'q': 'When does a bin become a tree?', 'a': 'At 8 nodes when capacity ≥ 64; below 64 the table resizes instead; back to a list below 6.', 'followUps': ['Why not always treeify?']},
  {'q': 'HashMap vs TreeMap?', 'a': 'Unordered O(1) vs sorted O(log n) with range queries; TreeMap needs Comparable keys or a Comparator and rejects null keys.', 'followUps': ['Which method finds the greatest key ≤ x?']},
  {'q': 'ConcurrentHashMap vs Hashtable?', 'a': 'Hashtable locks every method (legacy); ConcurrentHashMap locks per segment (JDK 7) or per bin with CAS (JDK 8+); both reject nulls.', 'followUps': ['Why no null values?']}],
 'memoryCue': 'Hash → Spread → Mask → Chain → Tree (8/64) → Double (0.75). "equals decides whether, hashCode decides where."',
 'sheet': [
  'HashMap: 16 buckets, 0.75 load factor, resize at 12, index = (n-1) & (h ^ h>>>16).',
  'Treeify at 8 only if capacity ≥ 64; untreeify below 6.',
  'Override equals AND hashCode from the same fields; immutable keys.',
  'HashSet = HashMap with PRESENT values; TreeSet/TreeMap = red-black tree, O(log n), compareTo decides duplicates.',
  'Nulls: HashMap 1 key; TreeMap none; Hashtable/ConcurrentHashMap none.'],
}

topic = {
 'id': 'java.collections.hashmap', 'subject': 'java', 'slug': 'hashmap-internals',
 'title': 'HashMap, HashSet & TreeMap Internals',
 'summary': 'How Set and Map work, why HashSet is a HashMap in disguise, how HashMap hashes, collides, treeifies and resizes, the equals/hashCode contract, TreeMap ordering and the thread-safe alternatives.',
 'difficulty': 'core', 'estMinutes': {'learn': 45, 'revise': 2}, 'origin': 'mixed',
 'tags': ['collections', 'hashing', 'hashmap', 'hashset', 'treemap', 'equals-hashcode', 'concurrenthashmap'],
 'sources': [
  {'id': SITE, 'title': 'Lecture 33 · Set & Map Interface in Java | Internal Working of HashMap, HashSet & TreeMap', 'url': 'https://bijit01012000.github.io/java-full-course-notes/lecture-33.html'},
  {'id': 'pdf:Step-2-Core-Java-L2#p18-p21', 'title': 'Step-2 Core Java Level II — Collection Framework (pp. 18–21)'},
  {'id': 'pdf:Step-3-Core-Java-L3#Core-Q20-Q22,Q44-Q47,Q50;Concurrency-Q19', 'title': 'Step-3 Core Java Level III — Intermediate Q20–22, 44–47, 50; Concurrency Q19'},
  {'id': 'pdf:Step-4-Core-Java-L4#Q7,Q14,Q25,Q38', 'title': 'Step-4 Core Java Level IV — Q7, 14, 25, 38'},
  {'id': 'pdf:LLD-Book#p27-p29', 'title': 'LLD Interview Book — Java must-knows for modelling: equals/hashCode, Q5.1–5.2'}],
 'related': ['java.collections.framework', 'java.collections.set-map-methods', 'java.collections.linkedhashmap-lru', 'java.collections.comparable-comparator', 'java.object.equals-hashcode', 'java.concurrency.concurrent-collections'],
 'learn': strip_internal(learn), 'questions': questions, 'revise': revise,
}

# ---------- Ledger ----------
site_txt = site_text('lecture-33')
frag = {
 'site_lecture-33.txt': site_txt,
 'Step-1-Core-Java-L1.txt': '\n'.join(lines('Step-1')),
 'Step-2-Core-Java-L2_L744-L947.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('Step-2')[743:947], 744)),
 'Step-3-Core-Java-L3_excerpts.txt': '\n'.join(f'{i}: {l}' for r in [(160, 200), (364, 442), (936, 960), (1018, 1030)] for i, l in enumerate(lines('Step-3')[r[0]-1:r[1]], r[0])),
 'Step-4-Core-Java-L4_excerpts.txt': '\n'.join(f'{i}: {l}' for r in [(56, 80), (113, 123), (209, 219), (315, 333)] for i, l in enumerate(lines('Step-4')[r[0]-1:r[1]], r[0])),
 'LLD-Book_p26-p29.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('LLD-Interview')[1690:2075], 1691)),
}
pdf_in = 0
for (n, a, b) in [('Step-2', 805, 825), ('Step-2', 832, 902), ('Step-2', 934, 947), ('Step-3', 165, 190), ('Step-3', 371, 390), ('Step-3', 400, 407), ('Step-3', 425, 431), ('Step-3', 1022, 1029),
                  ('Step-4', 56, 63), ('Step-4', 115, 122), ('Step-4', 211, 217), ('Step-4', 325, 331), ('LLD-Interview', 1829, 1894), ('LLD-Interview', 1993, 1995), ('LLD-Interview', 2033, 2059)]:
    pdf_in += words('\n'.join(lines(n)[a-1:b]))
learn_out = block_words(topic['learn']); q_out = block_words(questions)
authored_out = block_words([b for b in topic['learn'] if b.get('origin') == 'authored'])
ledger = {
 'topic': topic['id'],
 'sourcesRead': [
  {'id': SITE, 'fragments': len(sb), 'words': words(site_txt)},
  {'id': 'pdf:Step-1-Core-Java-L1', 'fragments': 30, 'words': words('\n'.join(lines('Step-1'))), 'note': 'read in full; no HashMap/HashSet/TreeMap/hashCode question (Q21 ==/equals and Q23 Collections Framework are linked)'},
  {'id': 'pdf:Step-2-Core-Java-L2#p18-p21', 'fragments': 21, 'words': words('\n'.join(lines('Step-2')[743:947]))},
  {'id': 'pdf:Step-3-Core-Java-L3', 'fragments': 9, 'words': words('\n'.join(lines('Step-3')))},
  {'id': 'pdf:Step-4-Core-Java-L4', 'fragments': 4, 'words': words('\n'.join(lines('Step-4')))},
  {'id': 'pdf:LLD-Book#p26-p29', 'fragments': 5, 'words': words('\n'.join(lines('LLD-Interview')[1690:2075]))}],
 'wordCounts': {'relevantSourceWordsIn': {'site': words(site_txt), 'pdfQandA': pdf_in}, 'learnWordsOut': learn_out, 'questionWordsOut': q_out, 'authoredLearnWords': authored_out},
 'decisions': [
  {'action': 'dropped', 'item': 'site:lecture-33.html#scope-evidence', 'reason': 'site build/provenance note ("Scope evidence … Repo evidence: code/Demo.java"), not learning content'},
  {'action': 'relocated', 'item': 'site:lecture-33.html#16-likely-interview-questions', 'to': 'questions[] (12 rows → q-set-vs-list, q-hashset-internal, q-set-impls, q-map-not-collection, q-default-capacity, q-load-factor, q-bucket-index, q-collision, q-resize, q-equals-hashcode-together, q-internal-structures, q-null-keys)', 'reason': 'one canonical copy of each Q; merged with PDF duplicates'},
  {'action': 'merged', 'kept': 'q-hashset-internal', 'dropped': 'pdf:Step-2#p18 "How does a HashSet ensure that there are no duplicates?"', 'reason': 'same point (HashSet = HashMap keys); PDF answer text appended'},
  {'action': 'merged', 'kept': 'q-set-impls', 'dropped': ['pdf:Step-4#Q38 LinkedHashSet vs TreeSet', 'pdf:Step-2#p18 preserve insertion order', 'pdf:Step-2#p18 store sorted'], 'reason': 'same comparison; union of distinct points kept'},
  {'action': 'merged', 'kept': 'q-hashmap-internal-working', 'dropped': 'pdf:LLD-Book#Q5.2 How does a HashMap work internally?', 'reason': 'same question; LLD model answer appended (adds 8/64, 0.75, doubling)'},
  {'action': 'merged', 'kept': 'q-collision', 'dropped': ['pdf:Step-2#p19 What happens when two keys have the same hash code?', 'pdf:Step-2#p19 How does a HashMap handle collisions?'], 'reason': 'same question in three phrasings'},
  {'action': 'merged', 'kept': 'q-equals-hashcode-together', 'dropped': 'pdf:Step-2#p18 how hashCode() and equals() work together', 'reason': 'same point as site row'},
  {'action': 'merged', 'kept': 'q-override-only-equals', 'dropped': ['pdf:Step-3#Core-Q21', 'pdf:LLD-Book#Q5.1'], 'reason': 'same question with Step-2 p18; union of answers incl. LLD follow-up'},
  {'action': 'merged', 'kept': 'q-mutable-keys', 'dropped': 'pdf:LLD-Book#Q5.2 follow-up "Why must keys be immutable?"', 'reason': 'same point'},
  {'action': 'merged', 'kept': 'q-custom-equals', 'dropped': ['pdf:Step-4#Q14', 'pdf:Step-4#Q25'], 'reason': 'Step-3 Q44, Step-4 Q14 and Q25 all ask how to override equals for content equality'},
  {'action': 'merged', 'kept': 'q-internal-structures', 'dropped': 'site row "How is TreeMap implemented?"', 'reason': 'Step-2 p21 question covers all four structures; site answer kept inside'},
  {'action': 'merged', 'kept': 'q-hashmap-vs-treemap', 'dropped': 'pdf:Step-2#p21 "In what scenarios would you prefer a TreeMap over a HashMap?"', 'reason': 'adjacent Qs with same comparison'},
  {'action': 'merged', 'kept': 'q-treemap-object-keys', 'dropped': ['pdf:Step-3#Core-Q47', 'pdf:Step-3#Core-Q50'], 'reason': 'Q47 and Q50 are the identical question inside Step-3; same point as Step-2 TreeMap object keys'},
  {'action': 'merged', 'kept': 'q-concurrenthashmap', 'dropped': ['pdf:Step-2#p20 How does it (CHM) improve performance', 'pdf:Step-3#Concurrency-Q19'], 'reason': 'same topic; answers united; authored JDK 8 correction added'},
  {'action': 'merged', 'kept': 'site:lecture-33.html#5..7 (HashMap internals)', 'dropped': 'pdf:LLD-Book#p29 "HashMap internals (asked everywhere)" paragraph', 'reason': 'every point (buckets, spread, equals in chain, 8 → red-black tree, ×2 at 0.75, no order, one null key, not thread-safe) already in site sections 5–7, 10, 11'},
  {'action': 'merged', 'kept': 'site:lecture-33.html#9 Important callout (TreeMap sorts by compareTo)', 'dropped': 'pdf:LLD-Book#p29 "Keep compareTo consistent with equals, or a TreeSet drops duplicates"', 'reason': 'same point; rest of the Comparable vs Comparator note linked'},
  {'action': 'dropped', 'item': 'pdf:Step-2#p20 repeated "NOTE: HashSet and HashMap are not internally sorted" under the TreeSet/TreeMap complexity Q', 'reason': 'copy-paste duplicate of the note in the HashSet/HashMap complexity Q (kept there)'},
  {'action': 'kept-both', 'items': ['site:lecture-33.html#8 Point/HashSet demo', 'pdf:LLD-Book#p27 EqualityDemo'], 'reason': 'different points: LLD adds identity default (no equals → null), record generating both, value-object vs entity rule'},
  {'action': 'kept-with-correction', 'item': 'q-class-as-key (pdf:Step-2#p20)', 'reason': 'PDF answer is mis-pasted (talks about functional interfaces); kept verbatim, labelled, and an authored correct answer added (origin mixed)'},
  {'action': 'fixed-artefact', 'item': 'q-complexity-hash', 'reason': 'PDF nested list flattened into items 1–9 by extraction; regrouped into Insertion/Deletion/Retrieval with the same words'},
  {'action': 'fixed-artefact', 'item': 'pdf:LLD-Book code', 'reason': 'page header/footer inside EqualityDemo removed; layout indentation normalised; spaces before punctuation after inline code removed'},
  {'action': 'linked', 'to': 'java.object.equals-hashcode', 'items': ['pdf:Step-1#Q21 == vs .equals()', 'pdf:Step-2#p9 == vs .equals()'], 'reason': 'identity vs equality belongs to Object-class topic'},
  {'action': 'linked', 'to': 'java.collections.framework', 'items': ['pdf:Step-1#Q23', 'pdf:Step-2#p18 collection framework / main interfaces / Iterator / common methods / concurrency handling / choosing a collection / Java 8 enhancements / Iterator vs ListIterator / sort algorithms', 'pdf:Step-2#p18 use case of ArrayList, LinkedList and HashSet', 'pdf:Step-2#p18 internal implementation of ArrayList and LinkedList', 'pdf:LLD-Book#p28 "Collections: pick by need" table + CollectionsDemo'], 'reason': 'framework-level / List content, canonical home is the Collections framework topic (L29–L32)'},
  {'action': 'linked', 'to': 'java.collections.comparable-comparator', 'items': ['pdf:Step-3#Core-Q23..Q26 Collections.sort', 'pdf:LLD-Book#p29 Comparable vs Comparator note'], 'reason': 'sorting topic'},
  {'action': 'linked', 'to': 'java.concurrency.concurrent-collections', 'items': ['pdf:Step-3#Concurrency-Q10 synchronized vs concurrent collection', 'pdf:Step-4#Q8 ConcurrentModificationException', 'pdf:LLD-Book#p29 CME note'], 'reason': 'concurrency/iteration topic; only the ConcurrentHashMap-specific Qs are merged here'},
  {'action': 'linked', 'to': 'java.collections.linkedhashmap-lru', 'items': ['pdf:Step-4#Q37 LRU cache with LinkedList + HashMap'], 'reason': 'LRU belongs with LinkedHashMap / DSA'},
  {'action': 'linked', 'to': 'java.collections.set-map-methods', 'items': ['site:lecture-34.html (incl. EnumMap)'], 'reason': 'next lecture; method catalogue and EnumMap are a separate topic, not copied'},
 ],
 'verbatimCheck': 'html2blocks.py converted every <p>, list, table, code block and callout of the lecture-33 article; all 80 blocks except the provenance note (block 0) and the section-16 table (relocated to questions, all 12 rows present) are in learn unchanged. PDF answers were reflowed from line ranges by lib.para()/QA() (no retyping); see wordCounts and fragments/hashmap-internals/*.txt with line numbers.',
}
save('java', 'hashmap-internals', topic, ledger, frag)
print('learn blocks', len(topic['learn']), 'questions', len(questions), 'learn words', learn_out, 'q words', q_out, 'site words', words(site_txt), 'pdf words', pdf_in)
