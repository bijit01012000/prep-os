import sys, json, copy
sys.path.insert(0, __import__('os').path.dirname(__file__))
from lib import *

PAGE = 'spring-40'; SITE = 'site:spring-40.html'
T = lambda q: f'pdf:Step-23-JUnit-Mockito#Mockito-{q}'
S7 = lambda q: f'pdf:Step-7-Spring-L2#{q}'
S8 = lambda q: f'pdf:Step-8-Spring-Boot-L1#{q}'
sb = site_blocks(PAGE)
anchor = [None]
def site_range(a, b):
    out = []
    for i in range(a, b + 1):
        blk = copy.deepcopy(sb[i])
        if blk['type'] == 'heading': anchor[0] = blk['id']
        blk['sources'] = [f'{SITE}#{anchor[0]}' if anchor[0] else SITE]
        out.append(blk)
    return out

learn = []
learn.append(H('Overview', 'overview', origin='authored'))
learn.append(md('This demo slice covers the two everyday Mockito skills: replacing a dependency with a **mock** (or a **spy**) and **stubbing** what it returns — then checking the result and, when it matters, the interaction.', origin='authored'))
learn += site_range(59, 75)  # sections 9-10
learn.append(H('Mocks vs spies', 'mocks-vs-spies', origin='authored'))
learn.append(md('A **mock** is a fully simulated object: every method does nothing and returns a default (`null`, `0`, `false`, an empty collection or `Optional`) until you stub it. A **spy** wraps a real object: every method runs the real code unless you stub that one method. Use a spy only when you need most of the real behaviour and want to override or observe one part of it.', origin='authored'))
learn.append({'type': 'code', 'lang': 'java', 'origin': 'authored', 'caption': 'Same calls, mock vs spy', 'code':
'''List<String> mock = Mockito.mock(List.class);
mock.add("one");                          // does nothing
assertEquals(0, mock.size());             // default value

List<String> spy = Mockito.spy(new ArrayList<String>());
spy.add("one");                           // real add() runs
assertEquals(1, spy.size());              // real size()

when(spy.size()).thenReturn(100);         // override one method
assertEquals(100, spy.size());

// when(spy.get(5)) would CALL the real get(5) and throw IndexOutOfBoundsException.
doReturn("stubbed").when(spy).get(5);     // do...when() never calls the real method
assertEquals("stubbed", spy.get(5));'''})
learn.append({'type': 'code', 'lang': 'java', 'origin': 'authored', 'caption': 'Stubbing void methods and exceptions', 'code':
'''doNothing().when(mailSender).send(any(Message.class));                  // explicit no-op
doThrow(new RuntimeException("SMTP down")).when(mailSender).send(any(Message.class));
when(paymentClient.charge(anyLong())).thenThrow(new IllegalStateException("gateway timeout"));'''})
learn.append({'type': 'interactive', 'component': 'MockSpyToggle', 'props': {}, 'origin': 'authored',
              'caption': 'Toggle the same test between mock() and spy(): see which calls run real code, which return defaults, and what a stub changes.'})
learn.append(H('Common mistakes & interview insights', 'mistakes-insights', origin='authored'))
learn.append({'type': 'callout', 'variant': 'mistake', 'title': 'Common mistakes', 'origin': 'authored', 'md':
'- `when(spy.method())` on a spy — the real method runs while stubbing; use `doReturn(...).when(spy).method()`.\n'
'- Stubbing a method the code never calls — with `MockitoExtension` (strict stubs) the test fails with `UnnecessaryStubbingException`.\n'
'- Mixing a matcher and a raw value in one call (`eq("a"), true`) — use matchers for every argument.\n'
'- Verifying every call "to be safe" — it couples the test to implementation details; verify only interactions that are the behaviour.'})
learn.append({'type': 'callout', 'variant': 'realworld', 'title': 'Scenario: the payment gateway is down', 'origin': 'authored', 'md':
'An `OrderService` must mark the order `PAYMENT_FAILED` and not ship when the gateway throws. Mock the gateway with `when(gateway.charge(...)).thenThrow(...)`, assert the order status, and `verify(shippingClient, never()).ship(any())` — the absence of the call is the business rule, exactly like the duplicate-product test above.'})

# ---------- Questions ----------
rows = sb[115]['rows']; SQ = SITE + '#18-likely-interview-questions'
questions = []
def Q(id, q, a, sources, follow=None, diff='core', origin='source', **kw):
    d = {'id': id, 'q': q, 'a': a, 'difficulty': diff, 'sources': list(dict.fromkeys(sources)), 'origin': origin}
    if follow: d['followUps'] = follow; d['followUpsOrigin'] = 'authored'
    d.update(kw); questions.append(d)

_, a2 = QA('Step-23', 138, 138, 144); _, a3 = QA('Step-23', 146, 146, 152); _, a8 = QA('Step-8', 286, 286, 290)
Q('q-mock-injectmocks', 'How do you mock an object in Mockito? What is the purpose of `@Mock` and `@InjectMocks`?',
  a2 + '\n\n' + rows[6][1] + '\n\n' + a3 + '\n\n' + a8, [T('Q2'), SQ, T('Q3'), S8('Q39')],
  ['Which injection strategies does `@InjectMocks` try, and in what order?', 'What does `@ExtendWith(MockitoExtension.class)` do?', 'Is `@InjectMocks` Spring dependency injection?'])
q, a = QA('Step-23', 154, 154, 160)
Q('q-when-thenreturn', q, a, [T('Q4')], ['What does an unstubbed method on a mock return?', 'How do you return different values on consecutive calls?'])
q, a = QA('Step-23', 201, 201, 207)
Q('q-mock-exception', q, a, [T('Q9')], ['How do you make a void method throw?'])
_, a5 = QA('Step-23', 162, 162, 168); _, a15 = QA('Step-7', 121, 121, 128)
Q('q-mock-vs-spy', 'What is the difference between `mock()` and `spy()` (`@Mock` vs `@Spy`) in Mockito?', a5 + '\n\n' + a15, [T('Q5'), S7('Q15')],
  ['Why does `when(spy.get(0))` throw on an empty list?', 'When is a spy a design smell?', 'Does `Mockito.spy(obj)` modify `obj`?'])
q, a = QA('Step-23', 170, 170, 177)
Q('q-void-method', q, a, [T('Q6')], ['Why can\'t you use `when(...)` with a void method?', 'What does a void method on a mock do if you do not stub it?'])
q, a = QA('Step-23', 179, 179, 191)
Q('q-doreturn-dothrow-doanswer', q, a, [T('Q7')], ['When must you use `doReturn` instead of `thenReturn`?', 'Give a `doAnswer` example that echoes an argument back.'], diff='intermediate')
q, a = QA('Step-23', 261, 261, 269)
Q('q-stub-vs-mock', q, a, [T('Q16'), SITE + '#9-unit-testing-the-service-layer-with-mockito'], ['What are a dummy and a fake?'])
_, a8v = QA('Step-23', 193, 193, 199)
Q('q-stubbing-vs-verification', 'Stubbing vs verification — how do you verify the behaviour of a mock object in Mockito?', rows[7][1] + '\n\n' + a8v, [SQ, T('Q8')],
  ['What does `verify(repo, never()).save(any())` prove?', 'Should you verify every stubbed call?', 'How do you check the argument a mock received? (ArgumentCaptor)'])
KEEP_ROWS = {6, 7}

revise = {
 'mustKnow': [
  'Unit-test the service with its dependency replaced by a test double, so failures come from the service, not the database.',
  'Doubles: dummy (unused), stub (canned answers), fake (simple working impl), mock (returns, throws, records, verifiable).',
  '`@ExtendWith(MockitoExtension.class)` initialises `@Mock` / `@InjectMocks` fields — JUnit does not by itself.',
  '`@Mock` = Mockito-created object, not a Spring bean; `@InjectMocks` constructs the class under test with the mocks (not Spring DI).',
  'Stubbing (`when(...).thenReturn(...)`) controls the dependency; assertions check the result; `verify(...)` checks the interaction.',
  '`verify(repo, never()).save(any())` makes the absence of a call part of the tested behaviour.',
  'Matchers (`any()`, `eq()`): if one argument uses a matcher, all must.',
  '`mock()` = fully simulated, methods do nothing until stubbed; `spy()` = wraps a real object, real methods run unless overridden.',
  'Void methods / spies: use `doNothing()`, `doThrow()`, `doReturn()`, `doAnswer()` with `.when(mock).method()`.'],
 'traps': [
  'A mock\'s return value proves nothing about the real database.',
  '`when(spy.x())` calls the real `x()` while stubbing — use `doReturn().when(spy).x()`.',
  'Verify only when the interaction is the behaviour, not for every mocked method.',
  'Strict stubs fail a test whose stub is never used.'],
 'compare': [
  {'title': 'mock() vs spy()', 'headers': ['', 'mock()', 'spy()'],
   'rows': [['Wraps', 'Nothing — fully simulated', 'A real instance'], ['Unstubbed call', 'Does nothing / returns default', 'Runs real code'], ['Stub with', '`when(...).thenReturn(...)`', 'prefer `doReturn(...).when(spy)...`'], ['Use for', 'Isolating dependencies', 'Overriding/observing part of a real object']]},
  {'title': 'Stubbing vs verification', 'headers': ['', 'Stubbing', 'Verification'],
   'rows': [['Says', '"When asked, answer this"', '"Did you get asked?"'], ['Runs', 'Before Act', 'After Act'], ['Fails when', 'Stub unused (strict stubs)', 'Call missing or wrong count']]}],
 'complexity': [],
 'codePatterns': [
  {'lang': 'java', 'caption': 'Arrange / Act / Assert / Verify', 'code': 'when(productRepository.findById(1L)).thenReturn(Optional.of(product));\nProduct result = productService.getProductById(1L);\nassertEquals("Laptop", result.getName());\nverify(productRepository).findById(1L);'},
  {'lang': 'java', 'caption': 'Spy-safe stubbing and void methods', 'code': 'doReturn("stubbed").when(spy).get(5);\ndoThrow(new RuntimeException("SMTP down")).when(mailSender).send(any(Message.class));'}],
 'topQuestions': [
  {'q': 'mock() vs spy()?', 'a': 'mock is fully simulated (methods do nothing until stubbed); spy wraps a real object and runs real methods unless stubbed.', 'followUps': ['Why doReturn for spies?']},
  {'q': '@Mock vs @InjectMocks?', 'a': '@Mock creates the double; @InjectMocks builds the class under test and injects the mocks — Mockito, not Spring DI.', 'followUps': ['What enables these annotations in JUnit 5?']},
  {'q': 'Stubbing vs verification?', 'a': 'Stubbing controls what a dependency returns; verification checks that an interaction happened (or never happened).', 'followUps': ['When is never() the key assertion?']},
  {'q': 'How do you stub a void method?', 'a': 'doNothing()/doThrow()/doAnswer() followed by .when(mock).method(args).', 'followUps': ['What does an unstubbed void method do?']}],
 'memoryCue': 'when() controls · assert() checks the result · verify() checks the interaction. Mock = puppet, spy = real actor with a few lines rewritten.',
 'sheet': [
  'mock() = fully fake; spy() = real object, override selectively (stub spies with doReturn).',
  '@Mock creates, @InjectMocks wires (Mockito, not Spring); @ExtendWith(MockitoExtension.class) enables them.',
  'when→thenReturn/thenThrow controls; assert checks result; verify / never() checks interaction.',
  'Void methods: doNothing / doThrow / doAnswer + .when(mock).method().'],
}

topic = {
 'id': 'build-testing.testing.mockito', 'subject': 'build-testing', 'slug': 'mockito-mocks-spies',
 'title': 'Mockito: Mocks, Spies & Stubbing',
 'summary': 'Replace a dependency with a mock or spy, stub its answers, and check results and interactions — the core of unit-testing a Spring service.',
 'difficulty': 'core', 'estMinutes': {'learn': 12, 'revise': 2}, 'origin': 'mixed',
 'tags': ['testing', 'mockito', 'mock', 'spy', 'stubbing', 'unit-test'],
 'sources': [
  {'id': SITE, 'title': 'Spring Lecture 40 · Testing Spring Boot Applications (sections 9–10)', 'url': 'https://bijit01012000.github.io/java-full-course-notes/spring-40.html'},
  {'id': 'pdf:Step-23-JUnit-Mockito#Mockito-Q2-Q9,Q16', 'title': 'Step-23 JUnit & Mockito — Mockito Q2–9, Q16'},
  {'id': S7('Q15'), 'title': 'Step-7 Spring Framework Level II — Q15 (@Spy vs @Mock)'},
  {'id': S8('Q39'), 'title': 'Step-8 Spring Boot Level I — Q39 (@Mock vs @InjectMocks)'}],
 'related': ['build-testing.testing.junit5', 'spring.testing.slices', 'spring.testing.mockmvc'],
 'learn': strip_internal(learn), 'questions': questions, 'revise': revise,
}

frag = {
 'site_spring-40_sections-9-10.blocks.jsonl': '\n\n'.join(json.dumps(b, ensure_ascii=False) for b in sb[59:76]),
 'site_spring-40_section-18-rows.json': json.dumps([rows[i] for i in sorted(KEEP_ROWS)], ensure_ascii=False, indent=1),
 'Step-23-JUnit-Mockito_Mockito-Q2-Q9_Q16.txt': '\n'.join(f'{i}: {l}' for r in [(138, 208), (261, 270)] for i, l in enumerate(lines('Step-23')[r[0]-1:r[1]], r[0])),
 'Step-7-Spring-L2_Q15.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('Step-7')[120:128], 121)),
 'Step-8-Spring-Boot-L1_Q39.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('Step-8')[285:290], 286)),
}
site_in = block_words(sb[59:76]) + sum(words(' '.join(rows[i])) for i in KEEP_ROWS)
pdf_in = sum(words('\n'.join(lines(n)[a-1:b])) for n, a, b in [('Step-23', 138, 207), ('Step-23', 261, 269), ('Step-7', 121, 128), ('Step-8', 286, 290)])
learn_out = block_words(topic['learn']); q_out = block_words(questions)
# deferred Step-23 questions
qlines = [(3,'JUnit-Q1'),(11,'JUnit-Q2'),(19,'JUnit-Q3'),(27,'JUnit-Q4'),(36,'JUnit-Q5'),(44,'JUnit-Q6'),(52,'JUnit-Q7'),(60,'JUnit-Q8'),(68,'JUnit-Q9'),(76,'JUnit-Q10'),(84,'JUnit-Q11'),(93,'JUnit-Q12'),(101,'JUnit-Q13'),(111,'JUnit-Q14'),(120,'JUnit-Q15')]
junit_def = [{'item': f'pdf:Step-23-JUnit-Mockito#{loc}', 'q': re.sub(r'^\d+\)\s*', '', lines('Step-23')[l-1].strip()), 'to': 'build-testing.testing.junit5'} for l, loc in qlines]
mock_def = [{'item': T(f'Q{n}'), 'q': re.sub(r'^\d+\)\s*', '', lines('Step-23')[l-1].strip()), 'to': 'build-testing.testing.mockito (full migration)'} for l, n in [(130,1),(209,10),(217,11),(226,12),(235,13),(244,14),(253,15),(271,17),(280,18),(289,19),(299,20)]]
ledger = {
 'topic': topic['id'],
 'demoSlice': 'Mock vs spy + stubbing: site spring-40 sections 9 (service-layer unit test with Mockito, test doubles, @Mock/@InjectMocks) and 10 (stubbing vs assertion vs verification, matchers) verbatim; site section-18 rows "@Mock vs @InjectMocks" and "Stubbing vs verification"; Step-23 Mockito Q2–Q9 and Q16; Step-7 Q15; Step-8 Q39. Authored spy section (site has no spy content).',
 'sourcesRead': [
  {'id': SITE, 'fragments': len(sb), 'words': words(site_text(PAGE)), 'sliceFragments': 17},
  {'id': 'pdf:Step-23-JUnit-Mockito', 'fragments': 35, 'words': words('\n'.join(lines('Step-23')))},
  {'id': 'pdf:Step-7-Spring-L2', 'note': 'grepped for mockito/@mock/spy/stub: Q15 found'},
  {'id': 'pdf:Step-8-Spring-Boot-L1', 'note': 'Q36 (testing tools), Q37, Q38, Q39 found; Q39 merged'},
  {'id': 'pdf:Step-11-Spring-Boot-L4', 'note': 'Q34 @Mock vs @MockBean and scenario Qs mentioning @MockBean/Mockito found → deferred'}],
 'wordCounts': {'sliceSourceWordsIn': {'site': site_in, 'pdf': pdf_in}, 'learnWordsOut': learn_out, 'questionWordsOut': q_out, 'authoredLearnWords': block_words([b for b in topic['learn'] if b.get('origin') == 'authored'])},
 'decisions': [
  {'action': 'merged', 'kept': 'q-mock-injectmocks', 'dropped': ['pdf:Step-23#Mockito-Q2', 'pdf:Step-23#Mockito-Q3', 'site:spring-40.html#18 row "@Mock vs @InjectMocks"', 'pdf:Step-8#Q39'], 'reason': 'same topic (creating mocks / @Mock / @InjectMocks); union of distinct points'},
  {'action': 'merged', 'kept': 'q-mock-vs-spy', 'dropped': 'pdf:Step-7#Q15 @Spy vs @Mock', 'reason': 'same question as Step-23 Q5'},
  {'action': 'merged', 'kept': 'q-stubbing-vs-verification', 'dropped': ['site:spring-40.html#18 row "Stubbing vs verification?"', 'pdf:Step-23#Mockito-Q8'], 'reason': 'verification points overlap; union kept'},
  {'action': 'kept-both', 'items': ['site:spring-40.html#9 test-double table (dummy/stub/fake/mock)', 'pdf:Step-23#Mockito-Q16 stub vs mock'], 'reason': 'table in learn, Q in questions with both sources; different wording and the Q adds order-of-operations verification'},
 ],
 'deferred': {
  'learn': ['site:spring-40.html sections 1–8 (why testing, manual vs automated, AAA, unit vs integration/pyramid, what deserves a unit test, JUnit fundamentals, first JUnit test, assertions & test lifecycle) → build-testing.testing.junit5',
            'site:spring-40.html sections 11–14 (MockMvc, what happens in a MockMvc call, repository/integration testing with @DataJpaTest, choosing the smallest environment) → spring.testing.slices',
            'site:spring-40.html sections 15–17, 19 (myth vs reality, trap questions — Trap 4 @MockitoBean, Trap 5 mocked repo, Trap 6 verify vs never — points to remember, final summary) → split between this topic (Mockito traps/points 8–9) and the two future topics'],
  'questions': mock_def + junit_def + [
   {'item': f'{SQ} rows 1–6, 9–13', 'q': '; '.join(rows[i][0] for i in range(len(rows)) if i not in KEEP_ROWS), 'to': 'build-testing.testing.junit5 / spring.testing.slices'},
   {'item': 'pdf:Step-11-Spring-Boot-L4#Q34 @Mock vs @MockBean', 'to': 'build-testing.testing.mockito (full) — link spring.testing.slices'},
   {'item': 'pdf:Step-11-Spring-Boot-L4 scenario Qs mentioning @MockBean / Mockito (lines ~418, ~526)', 'to': 'spring.testing.slices'},
   {'item': 'pdf:Step-8-Spring-Boot-L1#Q36-Q38 testing tools / unit testing purpose / JUnit+Mockito', 'to': 'build-testing.testing.junit5'},
   {'item': 'pdf:Step-11-Spring-Boot-L4 @BeforeAll/@AfterEach Q (~line 616)', 'to': 'build-testing.testing.junit5'}]},
 'verbatimCheck': 'Site blocks 59–75 copied unchanged from html2blocks.py output (fragments JSONL); site table answers copied cell-for-cell; PDF answers reflowed from line ranges by lib.QA(). All Step-23 question lines listed by grep are either in questions[] or in deferred.questions (35 total).',
}
save('build-testing', 'mockito-mocks-spies', topic, ledger, frag)
print('learn blocks', len(topic['learn']), 'questions', len(questions), 'learn words', learn_out, 'q words', q_out, 'in', site_in, pdf_in, 'deferred', len(mock_def) + len(junit_def))
