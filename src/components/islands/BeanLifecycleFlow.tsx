import { useEffect, useMemo, useState } from 'preact/hooks';
import './BeanLifecycleFlow.css';

type Stage = 'create' | 'aware' | 'init' | 'ready' | 'destroy';
type Step = {
  id: string;
  stage: Stage;
  title: string;
  who: string;
  code: string;
  log?: string;
  explain: string;
};

const BASE_STEPS = (aop: boolean): Step[] => [
  {
    id: 'instantiate', stage: 'create', title: 'Instantiate', who: 'Container',
    code: `// constructor (or factory method) via reflection\npublic OrderService(PaymentClient client) {\n  log("1. constructor");\n}`,
    log: '1. constructor',
    explain: 'The container reads the BeanDefinition and creates the raw object — constructor injection happens here. The object exists but is not yet usable.',
  },
  {
    id: 'populate', stage: 'create', title: 'Populate properties (DI)', who: 'Container',
    code: `@Autowired\nvoid setRepo(OrderRepository repo) {\n  log("2. setter / field injection");\n}`,
    log: '2. setter / field injection',
    explain: 'Setter and field injection (@Autowired, @Value, @Resource) are applied by AutowiredAnnotationBeanPostProcessor. Circular setter dependencies are resolved here via early references.',
  },
  {
    id: 'aware-name', stage: 'aware', title: 'BeanNameAware.setBeanName()', who: 'Bean',
    code: `@Override\npublic void setBeanName(String name) {\n  log("3. setBeanName " + name);\n}`,
    log: '3. setBeanName orderService',
    explain: 'Aware callbacks hand the bean infrastructure it asked for. First the bean learns its own id in the container.',
  },
  {
    id: 'aware-factory', stage: 'aware', title: 'BeanFactoryAware.setBeanFactory()', who: 'Bean',
    code: `@Override\npublic void setBeanFactory(BeanFactory bf) {\n  log("4. setBeanFactory");\n}`,
    log: '4. setBeanFactory',
    explain: 'The owning BeanFactory is injected (rarely needed — prefer DI over looking beans up).',
  },
  {
    id: 'aware-ctx', stage: 'aware', title: 'ApplicationContextAware.setApplicationContext()', who: 'ApplicationContextAwareProcessor',
    code: `@Override\npublic void setApplicationContext(ApplicationContext ctx) {\n  log("5. setApplicationContext");\n}`,
    log: '5. setApplicationContext',
    explain: 'ApplicationContext-level Aware interfaces (EnvironmentAware, ResourceLoaderAware, ApplicationEventPublisherAware, ApplicationContextAware) are invoked by a built-in BeanPostProcessor — i.e. as part of the "before init" phase.',
  },
  {
    id: 'bpp-before', stage: 'init', title: 'BeanPostProcessor.postProcessBeforeInitialization()', who: 'All BeanPostProcessors',
    code: `public Object postProcessBeforeInitialization(\n    Object bean, String name) {\n  log("6. BPP before-init");\n  return bean; // may wrap or replace\n}`,
    log: '6. BPP before-init',
    explain: 'Every registered BeanPostProcessor sees the bean before its init callbacks. CommonAnnotationBeanPostProcessor uses this hook to run @PostConstruct.',
  },
  {
    id: 'postconstruct', stage: 'init', title: '@PostConstruct', who: 'Bean (via CommonAnnotationBPP)',
    code: `@PostConstruct\nvoid warmUp() {\n  log("7. @PostConstruct");\n}`,
    log: '7. @PostConstruct',
    explain: 'All dependencies are now injected, so this is the right place for validation or cache warm-up. Runs before the interface/XML init methods.',
  },
  {
    id: 'afterprops', stage: 'init', title: 'InitializingBean.afterPropertiesSet()', who: 'Bean',
    code: `@Override\npublic void afterPropertiesSet() {\n  log("8. afterPropertiesSet");\n}`,
    log: '8. afterPropertiesSet',
    explain: 'Interface-based init. Works, but couples your class to Spring — @PostConstruct or initMethod are preferred.',
  },
  {
    id: 'initmethod', stage: 'init', title: 'Custom init-method', who: 'Bean',
    code: `@Bean(initMethod = "init")\nOrderService orderService() { ... }\n\nvoid init() { log("9. init-method"); }`,
    log: '9. init-method',
    explain: 'The init method declared in @Bean(initMethod=…) or XML init-method. Order to remember: @PostConstruct → afterPropertiesSet → init-method.',
  },
  {
    id: 'bpp-after', stage: 'init', title: 'BeanPostProcessor.postProcessAfterInitialization()', who: 'All BeanPostProcessors (AOP auto-proxy creator)',
    code: aop
      ? `// AbstractAutoProxyCreator\npublic Object postProcessAfterInitialization(\n    Object bean, String name) {\n  // @Transactional matches → wrap\n  return createProxy(bean); // JDK or CGLIB\n}`
      : `public Object postProcessAfterInitialization(\n    Object bean, String name) {\n  log("10. BPP after-init");\n  return bean; // no advice matches\n}`,
    log: aop ? '10. BPP after-init → proxy OrderService$$SpringCGLIB' : '10. BPP after-init',
    explain: aop
      ? 'AOP happens HERE: the auto-proxy creator sees @Transactional, so it returns a proxy wrapping the bean. Other beans get the proxy injected, not the raw object — that is why self-invocation (this.method()) skips the advice.'
      : 'Last hook before the bean is published. No aspect matches this bean, so the raw object is returned. (Toggle "Has @Transactional" to see the proxy.)',
  },
  {
    id: 'ready', stage: 'ready', title: 'Bean ready (in use)', who: 'Application',
    code: aop
      ? `OrderService s = ctx.getBean(OrderService.class);\ns.getClass(); // OrderService$$SpringCGLIB$$0\ns.placeOrder(o); // proxy → tx begin → target`
      : `OrderService s = ctx.getBean(OrderService.class);\ns.placeOrder(o);`,
    explain: 'Singleton: cached in the singleton registry and shared. Prototype: handed to the caller and forgotten by the container.',
  },
  {
    id: 'predestroy', stage: 'destroy', title: '@PreDestroy', who: 'Bean (on context.close())',
    code: `@PreDestroy\nvoid flush() {\n  log("11. @PreDestroy");\n}`,
    log: '11. @PreDestroy',
    explain: 'On ctx.close() (or JVM shutdown hook) the container destroys singletons in reverse dependency order. Annotation callback runs first.',
  },
  {
    id: 'destroy', stage: 'destroy', title: 'DisposableBean.destroy()', who: 'Bean',
    code: `@Override\npublic void destroy() {\n  log("12. DisposableBean.destroy");\n}`,
    log: '12. DisposableBean.destroy',
    explain: 'Interface-based destroy callback.',
  },
  {
    id: 'destroymethod', stage: 'destroy', title: 'Custom destroy-method', who: 'Bean',
    code: `@Bean(destroyMethod = "close")\n// inferred by default for public close()/shutdown()\nvoid close() { log("13. destroy-method"); }`,
    log: '13. destroy-method',
    explain: 'Declared destroy method (Spring also infers public close()/shutdown() on @Bean methods). Order: @PreDestroy → destroy() → destroy-method.',
  },
];

function buildSteps(scope: 'singleton' | 'prototype', aop: boolean): Step[] {
  const steps = BASE_STEPS(aop);
  if (scope === 'singleton') {
    steps[0] = { ...steps[0], explain: 'Singleton (default, non-lazy): created eagerly at context refresh. ' + steps[0].explain };
    return steps;
  }
  const keep = steps.filter((s) => s.stage !== 'destroy');
  keep[0] = { ...keep[0], explain: 'Prototype: nothing happens at startup — a NEW instance is created on every getBean() / injection point. ' + keep[0].explain };
  keep.push({
    id: 'proto-close', stage: 'destroy', title: 'context.close() — no destroy callbacks', who: 'Container',
    code: `ctx.close();\n// prototype: @PreDestroy, destroy(), destroy-method\n// are NOT called. Release resources yourself:\nbean.close();`,
    log: '(nothing logged for prototype on close)',
    explain: 'The container does not track prototype instances after handing them out, so it never calls their destroy callbacks. The client owns cleanup (or use a custom BeanPostProcessor / scoped proxy).',
  });
  return keep;
}

const STAGE_LABEL: Record<Stage, string> = {
  create: 'Create',
  aware: 'Aware',
  init: 'Initialize',
  ready: 'Ready',
  destroy: 'Destroy',
};

const T = '︎';

export default function BeanLifecycleFlow() {
  const [scope, setScope] = useState<'singleton' | 'prototype'>('singleton');
  const [aop, setAop] = useState(true);
  const steps = useMemo(() => buildSteps(scope, aop), [scope, aop]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const count = steps.length;

  useEffect(() => { setI((v) => Math.min(v, count - 1)); }, [count]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 2200 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (i >= count - 1) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const cur = steps[Math.min(i, count - 1)];
  const logs = steps.slice(0, i + 1).filter((s) => s.log).map((s) => s.log as string);

  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); prev(); }
  };

  return (
    <div class="bean-lifecycle-flow" onKeyDown={onKey}>
      <div class="bean-lifecycle-flow-toolbar">
        <div class="bean-lifecycle-flow-seg" role="radiogroup" aria-label="Bean scope">
          {(['singleton', 'prototype'] as const).map((s) => (
            <button
              type="button" key={s} role="radio" aria-checked={scope === s}
              class={scope === s ? 'is-on' : ''}
              onClick={() => { setScope(s); setPlaying(false); }}
            >
              @Scope("{s}")
            </button>
          ))}
        </div>
        <label class="bean-lifecycle-flow-check">
          <input type="checkbox" checked={aop} onChange={(e) => setAop((e.currentTarget as HTMLInputElement).checked)} />
          Has @Transactional (AOP proxy)
        </label>
      </div>

      <div class="bean-lifecycle-flow-body">
        <ol class="bean-lifecycle-flow-steps" aria-label="Lifecycle steps">
          {steps.map((s, k) => {
            const firstOfStage = k === 0 || steps[k - 1].stage !== s.stage;
            return (
              <li key={s.id} class={`stage-${s.stage}`}>
                {firstOfStage && <div class="bean-lifecycle-flow-stage">{STAGE_LABEL[s.stage]}</div>}
                <button
                  type="button"
                  class={`bean-lifecycle-flow-step ${k === i ? 'is-current' : k < i ? 'is-done' : ''} ${s.id === 'proto-close' ? 'is-warn' : ''}`}
                  aria-current={k === i ? 'step' : undefined}
                  onClick={() => { setPlaying(false); setI(k); }}
                >
                  <span class="num">{k + 1}</span>
                  <span class="t">{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <div class="bean-lifecycle-flow-detail">
          <div class="bean-lifecycle-flow-head">
            <span class={`bean-lifecycle-flow-pill stage-${cur.stage}`}>{STAGE_LABEL[cur.stage]}</span>
            <h4>{cur.title}</h4>
            <div class="bean-lifecycle-flow-who">Called by: {cur.who}</div>
          </div>
          <pre class="bean-lifecycle-flow-code"><code>{cur.code}</code></pre>
          <div class="bean-lifecycle-flow-narration" aria-live="polite">
            <b>Step {i + 1}/{count}:</b> {cur.explain}
          </div>
          <div class="bean-lifecycle-flow-console" aria-label="Console output so far">
            <div class="bean-lifecycle-flow-console-h">console ({scope}{aop ? ', proxied' : ''})</div>
            {logs.length ? logs.map((l, k) => <div key={k}>{l}</div>) : <div class="muted">(empty)</div>}
          </div>
        </div>
      </div>

      <div class="bean-lifecycle-flow-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={i === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚ Pause' : `▶${T} Play`}
        </button>
        <button type="button" onClick={next} disabled={i >= count - 1} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="bean-lifecycle-flow-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
          </select>
        </label>
      </div>
    </div>
  );
}
