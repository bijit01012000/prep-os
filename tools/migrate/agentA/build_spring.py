import sys, json, copy
sys.path.insert(0, __import__('os').path.dirname(__file__))
from lib import *

PAGE = 'spring-07'; SITE = 'site:spring-07.html'
S7 = lambda q: f'pdf:Step-7-Spring-L2#{q}'
sb = site_blocks(PAGE)
anchor = [None]
def site_range(a, b):
    out = []
    for i in range(a, b + 1):
        blk = copy.deepcopy(sb[i])
        if blk['type'] == 'heading' and blk['level'] == 2 and re.match(r'^\d+\.', blk['text']): anchor[0] = blk['id']
        if blk['type'] == 'heading' and not re.match(r'^\d+\.', blk['text']): blk['level'] = 3  # "Step N:" sub-headings
        blk['sources'] = [f'{SITE}#{anchor[0]}' if anchor[0] else SITE]
        out.append(blk)
    return out

learn = []
learn += site_range(14, 74)  # sections 3-9
learn.append({'type': 'interactive', 'component': 'BeanLifecycleFlow', 'props': {}, 'origin': 'authored',
              'caption': 'Step through R-C-I-A-I-U-D: definition → constructor → injection → Aware → BeanPostProcessor before → @PostConstruct / afterPropertiesSet / initMethod → BeanPostProcessor after → ready → @PreDestroy / destroy / destroyMethod.'})
learn.append(H('Common mistakes & interview insights', 'mistakes-insights', origin='authored'))
learn.append({'type': 'callout', 'variant': 'note', 'title': 'Where BeanPostProcessor fits', 'origin': 'authored', 'md':
'A `BeanPostProcessor` sees every bean: its *before* pass runs ahead of the init callbacks, its *after* pass behind them. `@PostConstruct` is driven by one, and the after pass is where Spring AOP swaps in a proxy.'})
learn.append({'type': 'callout', 'variant': 'mistake', 'title': 'Common mistakes', 'origin': 'authored', 'md':
'- Using field-injected dependencies inside the constructor — they are still `null`; move the logic to `@PostConstruct`.\n'
'- Expecting `@PreDestroy` after `kill -9` or when the context is never closed.\n'
'- Expecting `@Transactional` behaviour inside `@PostConstruct` — the proxy does not exist yet.'})
learn.append({'type': 'callout', 'variant': 'realworld', 'title': 'Scenario: warm a cache, close a pool', 'origin': 'authored', 'md':
'Load reference data in `@PostConstruct` (dependencies are ready; a failure stops startup), and stop schedulers / release connections in `@PreDestroy` so rolling deploys shut down cleanly.'})

# ---------- Questions ----------
rows = sb[127]['rows']; SQ = SITE + '#19-likely-interview-questions'
questions = []
def Q(id, q, a, sources, follow=None, diff='core', origin='source', **kw):
    d = {'id': id, 'q': q, 'a': a, 'difficulty': diff, 'sources': list(dict.fromkeys(sources)), 'origin': origin}
    if follow: d['followUps'] = follow; d['followUpsOrigin'] = 'authored'
    d.update(kw); questions.append(d)
q7, a7 = QA('Step-7', 1, 2, 7)
Q('q-bean-lifecycle', 'What is the Spring bean lifecycle? Explain the process and significance — why is understanding it crucial in a large-scale application?',
  rows[0][1] + '\n\n' + a7, [SQ, S7('Q1')],
  ['Where in the lifecycle does a `BeanPostProcessor` run?', 'At which phase does Spring AOP create a proxy?', 'What changes in the lifecycle for a prototype bean?'])
Q('q-bean-definition', rows[1][0], rows[1][1], [SQ], ['Can a `BeanDefinition` exist without an object ever being created?', 'Name three sources Spring reads bean definitions from.'])
Q('q-instantiation-vs-init', rows[2][0], rows[2][1], [SQ], ['Why are injected fields `null` inside a constructor with field injection?'])
Q('q-init-callbacks', rows[3][0], rows[3][1], [SQ], ['Which one would you use for a third-party class you cannot annotate?', 'Why is `InitializingBean` discouraged in application code?'])
Q('q-destroy-callbacks', rows[4][0], rows[4][1], [SQ], ['When is `@PreDestroy` not called?', 'What triggers destruction in a Spring Boot app?'])
Q('q-aware', rows[5][0], rows[5][1], [SQ], ['Name two Aware interfaces and when they are called.'])
Q('q-setbeanname', rows[11][0], rows[11][1], [SQ], ['Does calling `setBeanName()` yourself change the registered name?'], diff='intermediate')
KEEP_ROWS = {0, 1, 2, 3, 4, 5, 11}

revise = {
 'mustKnow': [
  'Lifecycle = definition read → instantiate → inject → Aware → initialize → ready/use → destroy → removed.',
  '`BeanDefinition` is metadata (class, name, scope, lazy, dependencies, init/destroy methods), registered before any object exists.',
  'Instantiation (constructor) ≠ initialization (`@PostConstruct` and friends).',
  'Constructor injection happens during creation; setter and field injection after the object exists.',
  'Aware callbacks (`BeanNameAware`, `ApplicationContextAware`) push container info into the bean; mostly for infrastructure code.',
  'Init order: `@PostConstruct` → `InitializingBean.afterPropertiesSet()` → custom `initMethod`.',
  'Destroy order: `@PreDestroy` → `DisposableBean.destroy()` → custom `destroyMethod`.',
  '`BeanPostProcessor` runs a before-initialization pass after Aware and an after-initialization pass after init callbacks.',
  'Singletons are stored and reused once ready; destruction runs when the container shuts down.'],
 'traps': [
  'Object creation is not initialization.',
  '`BeanDefinition` existing does not mean the bean object exists.',
  '`setBeanName()` is Spring → bean; calling it yourself does not rename the bean.',
  'Destruction callbacks run at container shutdown — and differ by scope.'],
 'compare': [
  {'title': 'Initialization vs destruction callbacks', 'headers': ['', 'Initialization', 'Destruction'],
   'rows': [['When', 'After injection, before use', 'Container shutdown'], ['Annotation', '`@PostConstruct`', '`@PreDestroy`'], ['Spring interface', '`InitializingBean.afterPropertiesSet()`', '`DisposableBean.destroy()`'], ['Custom', '`@Bean(initMethod = ...)`', '`@Bean(destroyMethod = ...)`']]},
  {'title': 'Injection timing', 'headers': ['Type', 'Dependency arrives'], 'rows': [['Constructor', 'While creating the object'], ['Setter', 'After creation, via setter'], ['Field', 'After creation, via reflection']]}],
 'complexity': [],
 'codePatterns': [
  {'lang': 'text', 'caption': 'Order to recite (R-C-I-A-I-U-D)', 'code': 'Read (BeanDefinition)\n-> Create (instantiate)\n-> Inject (dependencies)\n-> Aware (callbacks)\n-> Init (initialization callbacks)\n-> Use (ready/used)\n-> Destroy (destruction callbacks)'},
  {'lang': 'text', 'caption': 'Callback order', 'code': '@PostConstruct -> InitializingBean.afterPropertiesSet() -> custom initMethod\n@PreDestroy    -> DisposableBean.destroy()            -> custom destroyMethod'}],
 'topQuestions': [
  {'q': 'What is the Spring bean lifecycle?', 'a': 'Definition read, instantiation, injection, Aware callbacks, initialization, use, destruction, removal — managed by the container.', 'followUps': ['Where does BeanPostProcessor run?']},
  {'q': 'Instantiation vs initialization?', 'a': 'Instantiation runs the constructor; initialization prepares the object afterwards via @PostConstruct, afterPropertiesSet() or initMethod.', 'followUps': ['Why can injected fields be null in the constructor?']},
  {'q': 'Order of init and destroy callbacks?', 'a': '@PostConstruct → afterPropertiesSet() → initMethod; @PreDestroy → destroy() → destroyMethod.', 'followUps': ['Which keeps the class free of Spring types?']},
  {'q': 'What is a BeanDefinition?', 'a': 'Metadata about a bean (class, name, scope, lazy, dependencies, init/destroy) registered before objects are created.', 'followUps': ['Can it exist without an object?']}],
 'memoryCue': '"Real Coders Inject Aware, Init, Use, Destroy" — R-C-I-A-I-U-D; each callback trio goes annotation → interface → custom method.',
 'sheet': [
  'Bean lifecycle: Read → Create → Inject → Aware → Init → Use → Destroy.',
  'Init: @PostConstruct → afterPropertiesSet() → initMethod; Destroy: @PreDestroy → destroy() → destroyMethod.',
  'BeanDefinition = metadata, not the bean; instantiation ≠ initialization.',
  'BeanPostProcessor wraps the init callbacks (before/after passes).'],
}

topic = {
 'id': 'spring.core.bean-lifecycle', 'subject': 'spring', 'slug': 'bean-lifecycle',
 'title': 'Spring Bean Lifecycle Phases',
 'summary': 'The phases a Spring bean goes through — BeanDefinition, instantiation, injection, Aware callbacks, initialization, use and destruction — and the callback order inside each.',
 'difficulty': 'core', 'estMinutes': {'learn': 12, 'revise': 2}, 'origin': 'mixed',
 'tags': ['spring-core', 'ioc', 'bean-lifecycle', 'postconstruct', 'predestroy'],
 'sources': [
  {'id': SITE, 'title': 'Spring Lecture 07 · Bean Lifecycle Explained (sections 3–9)', 'url': 'https://bijit01012000.github.io/java-full-course-notes/spring-07.html'},
  {'id': S7('Q1'), 'title': 'Step-7 Spring Framework Level II — Q1'}],
 'related': ['spring.core.bean-scopes', 'spring.core.ioc-di', 'spring.core.circular-dependency', 'spring.aop.proxies'],
 'learn': strip_internal(learn), 'questions': questions, 'revise': revise,
}

frag = {
 'site_spring-07_sections-3-9.blocks.jsonl': '\n\n'.join(json.dumps(b, ensure_ascii=False) for b in sb[14:75]),
 'site_spring-07_section-19-rows.json': json.dumps([rows[i] for i in sorted(KEEP_ROWS)], ensure_ascii=False, indent=1),
 'Step-7-Spring-L2_Q1.txt': '\n'.join(f'{i}: {l}' for i, l in enumerate(lines('Step-7')[0:7], 1)),
}
site_in = block_words(sb[14:75]) + sum(words(' '.join(rows[i])) for i in KEEP_ROWS)
pdf_in = words('\n'.join(lines('Step-7')[0:7]))
learn_out = block_words(topic['learn']); q_out = block_words(questions)
deferred_rows = [{'item': f'{SQ} row {i+1}', 'q': rows[i][0]} for i in range(len(rows)) if i not in KEEP_ROWS]
pdf_scan = {n: words('\n'.join(lines(n))) for n in ['Step-6', 'Step-7', 'Step-8', 'Step-10', 'Step-11']}
ledger = {
 'topic': topic['id'],
 'demoSlice': 'Bean lifecycle phases: site spring-07 sections 3–9 verbatim (flow overview, Steps 0–7, init/destroy callbacks and order, full summary + R-C-I-A-I-U-D); site section-19 rows 1–6 and 12; Step-7 Q1.',
 'sourcesRead': [
  {'id': SITE, 'fragments': len(sb), 'words': words(site_text(PAGE)), 'sliceFragments': 61},
  {'id': 'pdf:Step-6-Spring-L1', 'words': pdf_scan['Step-6'], 'note': 'read in full; only scope Qs (bean scopes, singleton vs prototype, default scope, singleton thread-safety, prototype) — no lifecycle-phase Q → deferred to spring.core.bean-scopes'},
  {'id': 'pdf:Step-7-Spring-L2', 'words': pdf_scan['Step-7'], 'note': 'Q1 lifecycle merged; Q4 circular dependency + @Lazy deferred'},
  {'id': 'pdf:Step-8-Spring-Boot-L1', 'words': pdf_scan['Step-8'], 'note': 'Q11 "What is a Spring Bean?" mentions lifecycle only in passing → linked to spring.core.ioc-di'},
  {'id': 'pdf:Step-10-Spring-Boot-L3', 'words': pdf_scan['Step-10'], 'note': 'no lifecycle/init/destroy/BeanPostProcessor/Aware Q found'},
  {'id': 'pdf:Step-11-Spring-Boot-L4', 'words': pdf_scan['Step-11'], 'note': 'no bean-lifecycle Q (only Singleton pattern Q and JUnit @BeforeAll/@AfterEach — test lifecycle, not bean lifecycle)'}],
 'wordCounts': {'sliceSourceWordsIn': {'site': site_in, 'pdf': pdf_in}, 'learnWordsOut': learn_out, 'questionWordsOut': q_out, 'authoredLearnWords': block_words([b for b in topic['learn'] if b.get('origin') == 'authored'])},
 'decisions': [
  {'action': 'merged', 'kept': 'q-bean-lifecycle (site:spring-07.html#19 row 1)', 'dropped': 'pdf:Step-7-Spring-L2#Q1', 'reason': 'same question; PDF answer (significance for large-scale apps) appended'},
  {'action': 'relocated', 'item': 'site:spring-07.html#19 rows 1–6, 12', 'to': 'questions[]', 'reason': 'single canonical Q list'},
  {'action': 'restructured', 'item': 'site "Step N:" sub-headings', 'reason': 'site renders them as h2 under numbered h2 sections; demoted to level 3 to keep heading hierarchy'},
 ],
 'deferred': {
  'learn': ['site:spring-07.html intro + sections 1–2 (what is bean lifecycle, simple definition table)',
            'site:spring-07.html sections 10–15 (singleton lifecycle, prototype lifecycle, prototype destruction not called, singleton depends on prototype, @Lazy, @PostConstruct and circular dependency)',
            'site:spring-07.html sections 16–18, 20 (myth vs reality, 7 trap questions, points to remember, final summary)'],
  'questions': deferred_rows + [
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 82)} \"What are the different bean scopes in Spring?\"', 'to': 'spring.core.bean-scopes'},
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 91)} \"In which scenario will you use Singleton and Prototype scope?\"', 'to': 'spring.core.bean-scopes'},
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 97)} \"What Is the Default Bean Scope in Spring Framework?\"', 'to': 'spring.core.bean-scopes'},
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 102)} \"Are Singleton Beans Thread-Safe?\"', 'to': 'spring.core.bean-scopes'},
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 121)} \"How Does the Scope Prototype Work?\"', 'to': 'spring.core.bean-scopes (mentions lifecycle → "Scopes & lifecycle" section)'},
   {'item': f'pdf:Step-6-Spring-L1#p{page("Step-6", 162)} \"You have a singleton bean that needs to be thread-safe…\"', 'to': 'spring.core.bean-scopes'},
   {'item': 'pdf:Step-7-Spring-L2#Q4 circular dependency (+ @Lazy)', 'to': 'spring.core.circular-dependency'}],
  'linked': [{'to': 'spring.core.ioc-di', 'items': ['pdf:Step-8-Spring-Boot-L1#Q11 What is a Spring Bean?']},
             {'to': 'build-testing.testing.junit5', 'items': ['pdf:Step-11 @BeforeAll/@AfterEach (test lifecycle)']}]},
 'verbatimCheck': 'Site blocks 14–74 copied unchanged from html2blocks.py output (fragments JSONL); site table answers copied cell-for-cell; Step-7 Q1 reflowed from lines 1–7 by lib.QA(). PDFs Step-6/7/8/10/11 grepped for lifecycle|postconstruct|predestroy|initializingbean|disposablebean|beanpostprocessor|aware|init|destroy|scope and read around every hit.',
}
save('spring', 'bean-lifecycle', topic, ledger, frag)
print('learn blocks', len(topic['learn']), 'questions', len(questions), 'learn words', learn_out, 'q words', q_out, 'in', site_in, pdf_in)
