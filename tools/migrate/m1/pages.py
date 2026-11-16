# page -> short kebab title (slug = <page-stem>-<short>)
JAVA = {
 1:'introduction-to-java', 2:'first-program-jvm-jdk-jre', 3:'variables-data-types', 4:'negative-floating-point-storage',
 5:'type-conversion-casting', 6:'operators', 7:'conditional-statements', 8:'loops-jump-statements', 9:'arrays-basics',
 10:'how-arrays-work', 11:'functions-recursion-overloading', 12:'oop-classes-objects', 13:'constructors-this',
 14:'objects-deep-dive-copying', 15:'static-final', 16:'encapsulation-inheritance-packages', 17:'abstraction-polymorphism',
 18:'autoboxing-abstract-classes-pojos', 19:'nested-classes', 20:'io-scanner-bufferedreader', 21:'immutable-classes',
 22:'object-class', 23:'enums', 24:'interfaces-deep-dive', 25:'strings-pool-immutability', 26:'string-methods-stringbuilder',
 27:'generics-bounded-types', 28:'generics-wildcards', 29:'collection-framework', 30:'iterable-iterator',
 31:'collection-interface', 32:'list-interface', 33:None, 34:'set-map-methods', 35:'queue-priorityqueue',
 36:'comparable-collections-class', 37:'lambdas-comparator', 38:'functional-interfaces-method-references',
 39:'streams-introduction', 40:'stream-operations', 41:'optional', 42:'parallel-streams-primitive-optionals',
 43:'exception-handling', 44:'exception-hierarchy-custom', 45:'memory-management', 46:'heap-garbage-collection',
 47:'multithreading-intro', 48:'thread-creation-lifecycle', 49:'thread-methods', 50:'multithreading-problems',
 51:'monitor-locks-synchronized', 52:'inter-thread-communication', 53:'locks-reentrant-readwrite-stamped',
 54:'lock-free-atomic-cas', 55:'cas-retry-aba', 56:'executor-framework', 57:'completablefuture-forkjoin-virtual-threads'}
SPRING = {
 1:'introduction', 2:'first-spring-boot-app', 3:'maven', 4:'dependency-injection-ioc', 5:'ioc-container',
 6:'circular-dependency', 7:None, 8:'xml-configuration', 9:'spring-boot-core', 10:'properties-value-runners',
 11:'crud-project', 12:'crud-mysql', 13:'crud-soft-delete', 14:'java-web-apps', 15:'spring-mvc-architecture',
 16:'dtos-validation', 17:'exception-handling', 18:'profiles-yaml', 19:'filters', 20:'filters-modify-request-response',
 21:'interceptors', 22:'aop-cross-cutting-proxies', 23:'aop-advice-types', 24:'aop-pointcuts-proxy-types',
 25:'aop-custom-annotations', 26:'jdbc-from-scratch', 27:'spring-jdbc', 28:'hibernate-fundamentals',
 29:'hibernate-internals', 30:'jpa-relationships', 31:'jpa-cascading-lazy-n-plus-1', 32:'spring-data-jpa',
 33:'transactions', 34:'transactional-propagation-isolation', 35:'spring-security-basics', 36:'security-db-auth-passwords',
 37:'security-authentication-internals', 38:'jwt-authentication', 39:'oauth2-google-login', 40:'testing',
 41:'gatekeeper-api-gateway', 42:'gatekeeper-control-plane'}
EXISTING = {('java',33):'hashmap-internals', ('spring',7):'bean-lifecycle'}
INTERACTIVE = {
 ('java',51): dict(component='DeadlockSim', after='20-deadlock-and-safe-lock-ordering',
   caption='Toggle each Coffman condition on or off and step two threads through acquiring locks A and B — watch the wait-for graph form a cycle, then remove one condition and see the deadlock disappear.'),
 ('spring',40): dict(component='MockSpyToggle', after='10-stubbing-assertion-and-verification',
   caption='Toggle the same test between mock() and spy(): see which calls run real code, which return defaults, and what a stub changes.'),
}
def units():
    for n, s in JAVA.items():
        yield dict(subject='java', n=n, page=f'lecture-{n:02d}.html', short=s, group='Java Full Course',
                   slug=EXISTING.get(('java', n)) or f'lecture-{n:02d}-{s}', id=f'java.course.lecture-{n:02d}', existing=('java', n) in EXISTING)
    for n, s in SPRING.items():
        yield dict(subject='spring', n=n, page=f'spring-{n:02d}.html', short=s, group='Spring Boot Full Course',
                   slug=EXISTING.get(('spring', n)) or f'spring-{n:02d}-{s}', id=f'spring.course.spring-{n:02d}', existing=('spring', n) in EXISTING)
# coverage tool strips "P2"/"page N of M" as PDF furniture on the source side; text is in the topic verbatim
_R = 'coverage.mjs strips PDF furniture (P2 label / "page N of M") from the source line; the full sentence is in learn verbatim'
EXPLAIN = {
 'spring-25-aop-custom-annotations': [
   {'sentence': 'Suppose Spring first creates the target object T100 and then creates a proxy  00.', 'reason': _R + ' ("proxy P200")'},
   {'sentence': 'The relationship is  00: Proxy -> T100: Target.', 'reason': _R + ' ("P200: Proxy -> T100: Target")'},
   {'sentence': 'When another bean asks Spring for StudentService, the container supplies  00, not the raw target reference T100:', 'reason': _R + ' ("supplies P200")'}],
 'spring-32-spring-data-jpa': [
   {'sentence': 'Use Page when the UI needs information such as " ." Use Slice for experiences such as "load more" or infinite scrolling, where the exact total is unnecessary.', 'reason': _R + ' ("page 3 of 25.")'}],
}
