# Per-PDF config for build2.py (M3). key = dump basename in the workdir.
import re

# --- Step-15: split the "Most asked Queries in SQL Asked By" coding queries that the
# generic parser absorbed into the previous question's answer (only inventory-matched
# bold query titles became questions; the rest are plain "N . Title" bold rows).
COMPANY15 = {'TCS', 'EY', 'Cognizant', 'Capgemini', 'EPAM', 'Innova Solutions', "Fresher's",
             'interview question', 'Commonly', 'Newgen', 'i-exceed'}
QRE15 = re.compile(r'^\d+ ?\. ')
NOTQ15 = {'1. Using EXPLAIN or EXPLAIN PLAN', '2. Using ANALYZE with EXPLAIN', '1. SQL Server (Indexed Views)'}

def _fix_step15(items):
    def split(it):
        rows = it['rows']
        mk = next((k for k, r in enumerate(rows) if re.match(r'^(SQL Queries Mostly|Most asked Queries)', r['t'].strip())), None)
        if mk is None and it.get('section') != 'Most asked Queries in SQL Asked By':
            return [it]
        sec = 'Most asked Queries in SQL Asked By'
        res = [{'q': it['q'], 'rows': (rows[:mk] + [rows[mk]]) if mk is not None else [], 'section': it.get('section'), 'page': it.get('page')}]
        parts = []
        k = (mk + 1) if mk is not None else 0
        while k < len(rows):
            r = rows[k]; t = r['t'].strip()
            if r['b'] and not r.get('m') and QRE15.match(t) and t not in NOTQ15:
                j = k + 1; qp = [t]; buf = []
                while j < len(rows) and rows[j]['b'] and not rows[j].get('m') and not QRE15.match(rows[j]['t'].strip()):
                    if rows[j]['t'].strip() in COMPANY15: buf.append(rows[j]); j += 1; continue
                    if abs(rows[j]['sz'] - r['sz']) < 0.5: qp.append(rows[j]['t'].strip()); j += 1; continue
                    break
                lbl = ''
                m = re.search(r'\s+(Commonly|TCS|EY|Cognizant|Capgemini|EPAM|Innova Solutions|Newgen|i-exceed)$', qp[-1])
                if m: lbl = m.group(1); qp[-1] = qp[-1][:m.start()]
                ni = {'q': re.sub(r'\s+', ' ', ' '.join(qp)).strip(), 'rows': buf, 'section': sec, 'page': r['p']}
                if lbl: ni['rows'].insert(0, {'t': lbl, 'b': True, 'm': False, 'sz': r['sz'], 'p': r['p'], 'y': r['y'], 'x0': 0, 'x1': 0, 'y1': 0, 'font': r.get('font', ''), 'bold': True})
                parts.append(ni); k = j; continue
            (parts[-1] if parts else res[-1])['rows'].append(r); k += 1
        return res + parts
    out = []
    for it in items: out.extend(split(it))
    return out

# --- Common Stream API PDFs: fold the "Problem: …" statement into the question text,
# leaving "Solution:" + code + "Explanation:" as the answer.
def _fix_stream(items):
    for it in items:
        rows = it['rows']; i = 0; prob = []
        while i < len(rows):
            t = rows[i]['t'].strip()
            if t.startswith('Problem:') or (prob and not rows[i]['b'] and not rows[i].get('m')
                                            and not re.match(r'^(Solution|Explanation)\s*:', t)):
                prob.append(rows[i]); i += 1
            else: break
        if prob:
            it['q'] = re.sub(r'\s+', ' ', it['q']).strip() + ' — ' + re.sub(r'\s+', ' ', ' '.join(r['t'].strip() for r in prob)).strip()
            it['rows'] = rows[i:]
    return items

# --- Common Stream API Level II: code is set in Calibri (not mono) and wraps mid-comment;
# merge incomplete-comment continuations back into the code row and classify code rows heuristically.
def _code_l2(r):
    t = r['t'].strip()
    if not t: return False
    if re.match(r'^(Output|Input)\b', t): return True
    return bool(re.search(r'[(){}\[\];]|//|/\*|\*/|->|::|^\.', t))

def _fix_l2(items):
    for it in items:
        out = []
        for r in it['rows']:
            t = r['t'].strip()
            if out:
                pt = out[-1]['t'].rstrip()
                m = re.search(r'//\s*[^.!?]*$', pt)
                if m and t and not t.startswith(('Output', '/*')) and not _code_l2(r) and not t.endswith((';', '{', '}', ':')) \
                   and re.search(r'[(){}\[\];]|//|->|::', pt):
                    import os as _os
                    if _os.environ.get('FIXDBG'): print('MERGE', repr(t), '->', repr(pt[-40:]))
                    out[-1]['t'] = pt + ' ' + t
                    continue
            out.append(r)
        it['rows'] = out
    return items

# --- Step-15: prose ending in ":" followed by a fenced SQL block — both parts are in the topic;
# only the fence language token separates them (same artefact class as Step-3's "Example:" note).
def _expl15(s, r='prose ends with ":" and the SQL statement follows as a fenced code block; both parts are verbatim in the topic, the fence language token ("```sql") separates them'):
    return {'sentence': s, 'reason': r}

F = {
 'Step-2': 'Step-2-Core-Java-Level-II-2_copy_260909_013727.pdf', 'Step-3': 'Step-3-Core-Java-Level-III-1_copy_250824_151847.pdf',
 'Step-4': 'Step-4-Core-Java-Level-IV-Advance-Level_copy_250824_025004.pdf', 'Step-5': 'Step-5-Java-Design-Patterns_copy_250822_000340.pdf',
 'Step-7': 'Step-7-Spring-framework-Level-II_copy_250823_135424.pdf', 'Step-8': 'Step-8-Spring-Boot-Level-I_copy_250823_182151.pdf',
 'Step-10': 'Step-10-Spring-Boot-Level-III-Scenario-Based_copy_250824_115742.pdf', 'Step-11': 'Step-11-Spring-Boot-level-IV-Advance_copy_250822_000307.pdf',
 'Step-12': 'Step-12-Spring-Security-Level-I_copy_250824_013302.pdf', 'Step-13': 'Step-13-Spring-Security-Level-II_copy_250822_000355.pdf',
 'Step-14': 'Step-14-Spring-MVC-Level-I-Optional_copy_250824_121912.pdf', 'Step-15': 'Step-15-SQL_copy_250822_000308.pdf',
 'Step-16': 'Step-16-Spring-Data-JPA-and-Other-DB-Level-I_copy_250823_235235.pdf', 'Step-17': 'Step-17-Kafka-Optional_copy_250822_000301.pdf',
 'Step-18': 'Step-18-Microservices-Level-I_copy_250824_120808.pdf', 'Step-19': 'Step-19-Microservices-Level-II_copy_250822_000304.pdf',
 'Step-20': 'Step-20-Microservices-Design-Patterns_copy_250824_134515.pdf', 'Step-21': 'Step-21-Maven-and-Git-Level-I_copy_250824_122301.pdf',
 'Step-22': 'Step-22-Maven-and-Git-Gradle-and-Deployments-Level_250822_000305.pdf', 'Step-23': 'Step-23-Junit-and-Mockito_copy_250824_122409.pdf',
 'Common-Step-Java-Coding-1': 'Common-Step-Java-Coding-1_copy_250823_125555.pdf',
 'Common-Step-Stream-API-Coding-Level-I-1': 'Common-Step-Stream-API-Coding-Level-I-1_copy_250823_125535.pdf',
 'Common-Step-Stream-API-Coding-Level-II-1': 'Common-Step-Stream-API-Coding-Level-II-1_copy (1)_250823_133247.pdf'}
def C(key, short, slug, title, group, order, tags, **kw):
    d = dict(key=key, short=short, file=F[key], slug=slug, title=title, group=group, order=order, tags=tags); d.update(kw)
    d.setdefault('parse', {}).update(PARSE.get(key, {})); return d
PARSE = {'Step-5': {'prerows': True, 'pre_first': True, 'pre_h': r'^\d+\. [A-Z][\w ]+ Pattern$', 'not_q_re': r'^\d+\. [A-Z][\w ]+ Pattern$'},
         'Step-8': {'mono': ['Courier', 'Italic']}, 'Step-13': {'mono': ['Courier', 'Italic']}, 'Step-16': {'mono': ['Courier', 'Italic']},
         'Step-21': {'mono': [], 'code': lambda r: False}}
CFG = [
 C('Step-2', 'Step-2-Core-Java-L2', 'step-02-core-java-level-2', 'Step 2 — Core Java Level II', 'Java', 2, ['java', 'core-java', 'step-2'], parse={'notitle': True, 'extra_q': ['Discuss Java Generics.']},
   countNote='inventory 191 = topic 191: inventory split Q151 "Why is it important to override the hashCode method when you override equals? What would be the consequence if we don’t?" (one question, one answer) into two, and missed the unnumbered 3-word question "Discuss Java Generics." (after Q189 Java Flight Recorder)'),
 C('Step-3', 'Step-3-Core-Java-L3', 'step-03-core-java-level-3', 'Step 3 — Core Java Level III', 'Java', 3, ['java', 'core-java', 'step-3'], parse={'notitle': True},
   notes=['PDF repeats questions; kept as in the source (§0.7): q120/q121 thread dump (exact duplicate answer; PDF sections restart numbering, printed 22)/23) in Concurrency), q27/q48 enum extend, q28/q49 iterate enum, q29/q57 serialize static, q47/q50 TreeSet sorting, q55/q132 unload class, q56/q131 class loading memory, q52/q133 JVM optimizations, q58/q114 ExecutorService — identical answers: q120/q121, q52/q133, q55/q132, q56/q131, q58/q114; the others differ in wording'],
   explained=[{'sentence': 'Example: Map<String, SessionData> sessionMap = new ConcurrentHashMap<>();', 'reason': 'q45: label "Example:" ends the answer text, the line below it is the q45 code block'}]),
 C('Step-4', 'Step-4-Core-Java-L4', 'step-04-core-java-level-4-advanced', 'Step 4 — Core Java Level IV (Advanced)', 'Java', 4, ['java', 'core-java', 'step-4'], difficulty='advanced'),
 C('Step-5', 'Step-5-Design-Patterns', 'step-05-java-design-patterns', 'Step 5 — Java Design Patterns', 'Java', 5, ['java', 'design-patterns', 'step-5'], difficulty='intermediate',
   countNote='inventory 112 items = 80 questions + 32 section items (16 pattern descriptions "N. X Pattern" with Purpose/Common Use Cases/Example Scenario, kept in learn as headings + text before the Q&A; 16 18-pt section headings "N. X Pattern" of the Q&A part, kept as question.section + Index). Topic: 80 questions = inventory questions.'),
 C('Step-7', 'Step-7-Spring-L2', 'step-07-spring-framework-level-2', 'Step 7 — Spring Framework Level II', 'Spring Boot', 7, ['spring', 'spring-framework', 'step-7'], difficulty='intermediate'),
 C('Step-8', 'Step-8-Boot-L1', 'step-08-spring-boot-level-1', 'Step 8 — Spring Boot Level I', 'Spring Boot', 8, ['spring', 'spring-boot', 'step-8']),
 C('Step-10', 'Step-10-Boot-L3-Scenario', 'step-10-spring-boot-level-3-scenario-based', 'Step 10 — Spring Boot Level III (Scenario Based)', 'Spring Boot', 10, ['spring', 'spring-boot', 'scenario', 'step-10'], difficulty='intermediate'),
 C('Step-11', 'Step-11-Boot-L4', 'step-11-spring-boot-level-4-advanced', 'Step 11 — Spring Boot Level IV (Advanced)', 'Spring Boot', 11, ['spring', 'spring-boot', 'step-11'], difficulty='advanced',
   countNote='76 = 76. Inventory #73 title is only "optimize it?" because the first line of printed "75) You have a complex query … How would you optimize it?" carries a non-bold span; topic q73 has the full question. PDF printed numbers skip (printedNo kept).'),
 C('Step-12', 'Step-12-Security-L1', 'step-12-spring-security-level-1', 'Step 12 — Spring Security Level I', 'Spring Boot', 12, ['spring', 'spring-security', 'step-12'], notes=['PDF asks the SpEL question twice (q08, q17) with differently worded answers; both kept']),
 C('Step-13', 'Step-13-Security-L2', 'step-13-spring-security-level-2', 'Step 13 — Spring Security Level II', 'Spring Boot', 13, ['spring', 'spring-security', 'step-13'], difficulty='intermediate'),
 C('Step-14', 'Step-14-MVC-L1', 'step-14-spring-mvc-level-1', 'Step 14 — Spring MVC Level I', 'Spring Boot', 14, ['spring', 'spring-mvc', 'step-14']),
 C('Step-15', 'Step-15-SQL', 'step-15-sql', 'Step 15 — SQL', 'Data & Messaging', 15, ['sql', 'database', 'step-15'], lang='sql',
   parse={'fix': [_fix_step15],
          'not_q': ['Why Use Triggers?', 'What is a Stored Procedure?', 'Why Use Stored Procedures?', 'What is a Cursor?', 'Why Use Cursors?',
                    'Why Use User-Defined Functions?', 'How to Use the User-Defined Function:',
                    '1. Using EXPLAIN or EXPLAIN PLAN', "EXPLAIN SELECT * FROM employees WHERE name = 'John';",
                    '2. Using ANALYZE with EXPLAIN', "EXPLAIN ANALYZE SELECT * FROM employees WHERE name = 'John';",
                    '1. SQL Server (Indexed Views)']},
   explained=[_expl15('If you want to see the names and positions of all employees, you would use: SELECT name, position'),
              _expl15('Example: SELECT * FROM employees e'),
              _expl15('Example: SELECT * FROM employees NATURAL JOIN departments;'),
              _expl15("In MYSQL you can perform a self-join using the following syntax: SELECT A.column1, A.column2, B.column1, B.column2 FROM table_name AS A"),
              _expl15("Here's how you would write the SQL to create this trigger: CREATE TRIGGER log_order_insert"),
              _expl15('Once the function is created, you can use it in your queries: SELECT Product_Name, Price, CalculateSalesTax(Price) AS Sales_Tax FROM products;')],
   countNote='inventory 61 items (48 "questions" + 13 "sections") is mislabelled: the 13 "sections" are bold sub-headings kept inside their parent answers ("Why Use Triggers?", "What is a Stored Procedure?", …), the "10. The difference between NULL and zero…" MCQ IS a numbered question (kept), and 4 real coding queries are marked "section". Topic: 40 numbered/conceptual questions + 23 "Most asked Queries in SQL Asked By" coding queries (company labels → answer text) = 63 questions.',
   notes=['PDF repeats coding query 17 and 18 identically ("Find employees who have worked for more than one department." + same Cognizant answer); both kept verbatim per §0.7']),
 C('Step-16', 'Step-16-JPA-L1', 'step-16-spring-data-jpa-and-other-db-level-1', 'Step 16 — Spring Data JPA & Other DB Level I', 'Data & Messaging', 16, ['spring-data-jpa', 'hibernate', 'step-16']),
 C('Step-17', 'Step-17-Kafka', 'step-17-kafka', 'Step 17 — Kafka', 'Data & Messaging', 17, ['kafka', 'messaging', 'step-17'], difficulty='intermediate'),
 C('Step-18', 'Step-18-Microservices-L1', 'step-18-microservices-level-1', 'Step 18 — Microservices Level I', 'Microservices', 18, ['microservices', 'step-18']),
 C('Step-19', 'Step-19-Microservices-L2', 'step-19-microservices-level-2', 'Step 19 — Microservices Level II', 'Microservices', 19, ['microservices', 'step-19'], difficulty='intermediate',
   countNote='inventory 46 = topic 45: inventory itemized the second bold line of Q42 ("How would you centralize logs and metrics for better observability?") as a separate item; the topic joins the wrapped two-line question (parse2 _joined).'),
 C('Step-20', 'Step-20-Microservices-Patterns', 'step-20-microservices-design-patterns', 'Step 20 — Microservices Design Patterns', 'Microservices', 20, ['microservices', 'design-patterns', 'step-20'], difficulty='intermediate',
   parse={'prerows': True, 'pre_first': True, 'pre_h': r'^\d+\. [A-Z].*Pattern( \([^)]*\))?$', 'not_q_re': r'^\d+\. [A-Z].*Pattern( \([^)]*\))?$'},
   countNote='inventory 60 = topic 40: the 10 "N. X Pattern" descriptions (Purpose / Common Use Cases) are kept in learn before the Q&A part (mirrors Step-5); the 10 "N. X Pattern:" headings of the Q&A part are sections; 40 questions.'),
 C('Step-21', 'Step-21-Maven-Git-L1', 'step-21-maven-and-git-level-1', 'Step 21 — Maven and Git Level I', 'Build, Git & Testing', 21, ['maven', 'git', 'step-21'], lang='bash'),
 C('Step-22', 'Step-22-Maven-Git-Gradle-Deploy', 'step-22-maven-git-gradle-and-deployments', 'Step 22 — Maven, Git, Gradle & Deployments', 'Build, Git & Testing', 22, ['maven', 'git', 'gradle', 'deployment', 'step-22'], difficulty='intermediate',
   parse={'not_q': ['Deployments'],
          'extra_q': ['8) Scenario: You are working on a feature in a new branch and realize you need changes that another team member is working on in a different branch. Describe how you would integrate these changes.']},
   countNote='inventory 78 = topic 79: the inventory missed the PDF question "8) Scenario: You are working on a feature in a new branch…" (matched only via cfg extra_q); PDF section numbering restarts per part, the topic keeps PDF order.'),
 C('Step-23', 'Step-23-JUnit-Mockito', 'step-23-junit-and-mockito', 'Step 23 — JUnit and Mockito', 'Build, Git & Testing', 23, ['junit', 'mockito', 'testing', 'step-23']),
 C('Common-Step-Java-Coding-1', 'Common-Java-Coding', 'common-java-coding', 'Common — Java Coding Questions', 'Coding', 101, ['java', 'coding'],
   body=12.0,
   parse={'bold_if': [('TimesNewRomanPS-Bo', 13.6)], 'qstart': lambda qt: bool(re.match(r'^Q #\d+\)', qt))},
   countNote='inventory 24 = topic 25: the auditor inventory missed PDF question Q #23 ("Given an integer, write a function to determine if it is a power of two") — its header is semibold without bold flags (caught via cfg bold_if); ids sequential in PDF order.'),
 C('Common-Step-Stream-API-Coding-Level-I-1', 'Common-Stream-API-L1', 'common-stream-api-coding-level-1', 'Common — Stream API Coding Level I', 'Coding', 102, ['java', 'stream-api', 'coding'],
   parse={'fix': [_fix_stream]},
   countNote='inventory 20 items split 15 "section" / 5 "question"; every numbered problem (title + Problem: statement) is one question — 20 total; Problem statement folded into the question text, Solution/Explanation stay as the answer.'),
 C('Common-Step-Stream-API-Coding-Level-II-1', 'Common-Stream-API-L2', 'common-stream-api-coding-level-2', 'Common — Stream API Coding Level II', 'Coding', 103, ['java', 'stream-api', 'coding'], difficulty='intermediate',
   parse={'fix': [_fix_l2], 'code': _code_l2, 'no_autosup': True,
          'extra_q': ['14) Java 8 program to perform cube on list elements and filter numbers greater than 50.']},
   countNote='inventory 21 = topic 22: the auditor inventory missed PDF question "14) Java 8 program to perform cube on list elements and filter numbers greater than 50." (added via cfg extra_q); questions renumber q01–q22 in PDF order.')
]
