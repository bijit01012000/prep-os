import { useEffect, useMemo, useState } from 'preact/hooks';
import './DispatcherServletFlow.css';

type Mode = 'rest' | 'mvc';
type NodeId = 'client' | 'tomcat' | 'filters' | 'ds' | 'hm' | 'ha' | 'ar' | 'inter' | 'ctrl' | 'svc' | 'repo' | 'conv' | 'vr' | 'view';
type Phase = 'req' | 'res';

type Step = {
  at: NodeId;
  from?: NodeId;
  phase: Phase;
  title: string;
  text: string;
  flight: string;
  extra?: boolean;
};

type NodeInfo = { label: string; sub: string; job: string; lecture: string; extra?: boolean };

const NODES: Record<NodeId, NodeInfo> = {
  client: { label: 'Client', sub: 'browser / Postman / app', job: 'Sends the HTTP request and finally receives the response (JSON or an HTML page).', lecture: 'Start and end of the path: "Client sends HTTP request" ... "Client receives response".' },
  tomcat: { label: 'Tomcat', sub: 'servlet container', job: 'Receives the raw HTTP request, parses it into servlet request/response objects (including query parameters) and calls the servlet registered for that URL.', lecture: '"DispatcherServlet is not magic. It is still a servlet. Tomcat knows how to call servlets, so when a request comes, Tomcat sends the request to DispatcherServlet."' },
  filters: { label: 'Filters', sub: 'servlet Filter chain', job: 'Servlet-level hooks (logging, encoding, security) that wrap the whole request before it reaches DispatcherServlet and again after it returns. They belong to the Servlet API, not to Spring MVC.', lecture: 'Not covered in this lecture - shown only as extra context.', extra: true },
  ds: { label: 'DispatcherServlet', sub: 'front controller', job: 'The single entry point for all URLs. It coordinates: asks HandlerMapping who handles the request, uses HandlerAdapter to call it, then lets a converter or ViewResolver finish the response.', lecture: '"DispatcherServlet coordinates, HandlerMapping finds, HandlerAdapter invokes, argument resolvers fill parameters, and message converters translate."' },
  hm: { label: 'HandlerMapping', sub: 'finds the method', job: 'Maps the HTTP request (URL path + HTTP method + annotations) to the correct controller method using a table built at startup. It only finds - it never executes.', lecture: '"HandlerMapping only finds the correct method; it does not execute it." The table is built from @RequestMapping / @GetMapping / @PostMapping after @ComponentScan.' },
  ha: { label: 'HandlerAdapter', sub: 'invokes the method', job: 'Actually calls the chosen controller method: prepares the arguments (via argument resolvers), invokes the method and takes the return value.', lecture: '"HandlerMapping answers which method?, HandlerAdapter answers call it now." Confusing the two is the most common interview slip.' },
  ar: { label: 'Argument resolvers', sub: 'HandlerMethodArgumentResolver', job: 'Fill the controller method parameters from the request: @PathVariable from the URL, @RequestParam from the query string, @RequestBody from the JSON body.', lecture: 'Three places request data comes from: path variable, query parameter, request body.' },
  inter: { label: 'Interceptors', sub: 'HandlerInterceptor', job: 'Spring MVC hooks around the handler: preHandle (before the controller, can stop the request), postHandle (after the handler, before the view is rendered) and afterCompletion (after everything, even on error).', lecture: 'Not covered in this lecture - shown only as extra context.', extra: true },
  ctrl: { label: 'Controller', sub: '@RestController / @Controller', job: 'The method we write: receives the resolved arguments, calls the service layer and returns either data (@RestController) or a logical view name (@Controller).', lecture: '"@RestController is basically a shortcut for @Controller + @ResponseBody." @Controller returns views/pages; @RestController returns data/JSON.' },
  svc: { label: 'Service', sub: '@Service', job: 'Business logic layer. The controller calls it; it calls the repository.', lecture: 'Layering: Controller -> Service -> Repository. The service gets the repository through constructor injection.' },
  repo: { label: 'Repository', sub: '@Repository', job: 'Data layer. In the lecture it is an in-memory Map<Integer, Student>; in a real project it would use JDBC / JPA / Spring Data.', lecture: '"Conceptually this is the database layer. Here we are not using MySQL; we use Map<Integer, Student> as an in-memory database."' },
  conv: { label: 'HttpMessageConverter', sub: '+ Jackson', job: 'Translates between the HTTP body and Java objects: JSON -> Java for @RequestBody, Java -> JSON for the response of a @RestController. HttpMessageConverter is the contract; Jackson is the library behind it.', lecture: '"Spring does not parse JSON by itself." The no-argument constructor on the model matters because Jackson needs it.' },
  vr: { label: 'ViewResolver', sub: 'logical name -> file', job: 'Maps a logical view name such as "home" to a real view file such as /WEB-INF/views/home.jsp (using a prefix and suffix). It does not generate any HTML.', lecture: '"ViewResolver maps logical view names to actual view files." Trap: ViewResolver does NOT generate the HTML page - the JSP renders it.' },
  view: { label: 'View (JSP)', sub: 'home.jsp', job: 'The "V" of MVC: the page that receives the Model data and renders the final HTML.', lecture: 'JSP flow: Controller -> Model -> ViewResolver -> JSP Page.' },
};

type Scenario = {
  id: string; label: string; line: string; reqExtra?: string;
  mapping: string; method: string;
  argNode: string; argFlight: string;
  call: string; svcCall: string; repoCall: string;
  ret: string; json: string; body?: boolean;
};

const SCENARIOS: Scenario[] = [
  {
    id: 'path', label: 'GET /students/1', line: 'GET /students/1',
    mapping: 'GET /students/{id} -> StudentController.getStudent()', method: 'getStudent(@PathVariable Integer id)',
    argNode: '@PathVariable: Spring compares the URL /students/1 with /students/{id} and assigns id = 1.',
    argFlight: 'id = 1',
    call: 'studentController.getStudent(1)', svcCall: 'studentService.getStudent(1)', repoCall: 'studentRepository.findById(1)  // Map<Integer, Student>',
    ret: 'Student { id=1, name="Rohit", email="rohit@example.com" }', json: '{ "id": 1, "name": "Rohit", "email": "rohit@example.com" }',
  },
  {
    id: 'query', label: 'GET /students?name=Rohit', line: 'GET /students?name=Rohit',
    mapping: 'GET /students -> StudentController.getStudents()', method: 'getStudents(@RequestParam String name)',
    argNode: '@RequestParam: Tomcat already parsed the query string; Spring reads it from the servlet request and assigns name = "Rohit".',
    argFlight: 'name = "Rohit"',
    call: 'studentController.getStudents("Rohit")', svcCall: 'studentService.getStudents("Rohit")', repoCall: 'studentRepository.findAll()  // filtered by name',
    ret: 'List<Student> [ Student { id=1, name="Rohit", ... } ]', json: '[ { "id": 1, "name": "Rohit", "email": "rohit@example.com" } ]',
  },
  {
    id: 'body', label: 'POST /students (JSON body)', line: 'POST /students', reqExtra: 'Content-Type: application/json\n\n{ "name": "Rohit", "email": "rohit@example.com" }',
    mapping: 'POST /students -> StudentController.createStudent()', method: 'createStudent(@RequestBody Student student)',
    argNode: '@RequestBody: the argument resolver hands the JSON body to an HttpMessageConverter (Jackson), which builds the Student object.',
    argFlight: 'student = Student { name="Rohit", email="rohit@example.com" }',
    call: 'studentController.createStudent(student)', svcCall: 'studentService.createStudent(student)', repoCall: 'studentRepository.save(student)  // assigns the next id',
    ret: 'Student { id=1, name="Rohit", email="rohit@example.com" }', json: '{ "id": 1, "name": "Rohit", "email": "rohit@example.com" }', body: true,
  },
];

function buildSteps(mode: Mode, sc: Scenario, extras: boolean): Step[] {
  const S: Step[] = [];
  const req = mode === 'rest' ? sc.line + (sc.reqExtra ? '\n' + sc.reqExtra : '') : 'GET /home';
  S.push({ at: 'client', phase: 'req', title: 'Client sends the HTTP request', text: 'Everything starts with an HTTP request from the client. We never write doGet() or doPost() ourselves, but a servlet will still receive this request.', flight: req });
  S.push({ at: 'tomcat', from: 'client', phase: 'req', title: 'Tomcat receives the request', text: 'Tomcat is the servlet container. It parses the raw HTTP into servlet request/response objects and sends the request to the servlet registered for this URL: DispatcherServlet. (Manual Spring MVC registers it in WebConfig/App.java; Spring Boot does it automatically.)', flight: 'HttpServletRequest + HttpServletResponse  ->  servlet "dispatcher"' });
  if (extras) S.push({ at: 'filters', from: 'tomcat', phase: 'req', extra: true, title: 'Servlet filters run first', text: 'Before any servlet code runs, the container passes the request through its Filter chain (character encoding, logging, Spring Security ...). Filters are part of the Servlet API, so they sit outside Spring MVC and see every request, even ones no controller handles. This step is not in the lecture.', flight: 'filterChain.doFilter(request, response)  ->  DispatcherServlet.service(...)' });
  S.push({ at: 'ds', from: extras ? 'filters' : 'tomcat', phase: 'req', title: 'DispatcherServlet - the front controller', text: 'All requests first come to DispatcherServlet. It is still just a servlet, but instead of doing the work it coordinates other Spring MVC components. One servlet for all URLs replaces one servlet per URL family.', flight: 'DispatcherServlet.doDispatch(request, response)' });
  S.push({ at: 'hm', from: 'ds', phase: 'req', title: 'Ask HandlerMapping: which method?', text: `DispatcherServlet asks: "Which controller method should handle this request?" HandlerMapping looks it up in the mapping table it built at startup and replies with the match. It only finds the method; it does not run it.`, flight: mode === 'rest' ? sc.mapping : 'GET /home -> HomeController.home()' });
  S.push({ at: 'ha', from: 'ds', phase: 'req', title: 'Ask HandlerAdapter: call it properly', text: 'DispatcherServlet now hands the chosen method to HandlerAdapter: "Please call this method properly." The adapter will prepare the arguments and invoke the method.', flight: mode === 'rest' ? `handler = StudentController.${sc.method}` : 'handler = HomeController.home(Model model)' });
  if (extras) S.push({ at: 'inter', from: 'ds', phase: 'req', extra: true, title: 'Interceptors: preHandle()', text: 'Before the controller runs, DispatcherServlet calls preHandle() on each HandlerInterceptor in order. Returning true continues; returning false stops here and the controller is never called. This step is not in the lecture.', flight: 'interceptor.preHandle(request, response, handler)  ->  true' });
  if (mode === 'rest') {
    S.push({ at: 'ar', from: 'ha', phase: 'req', title: 'Argument resolvers fill the parameters', text: sc.argNode + ' Request data reaches the controller from three places: path variable, query parameter, request body.', flight: sc.argFlight });
    if (sc.body) S.push({ at: 'conv', from: 'ar', phase: 'req', title: 'HttpMessageConverter reads the JSON', text: 'JSON -> Java object. Spring does not parse JSON by itself: HttpMessageConverter is the contract and Jackson is the library behind it. Jackson needs the no-argument constructor on Student.', flight: '{ "name": "Rohit", ... }  ->  Student student' });
  } else {
    S.push({ at: 'ar', from: 'ha', phase: 'req', title: 'Argument resolvers supply the Model', text: 'The controller method asks for a Model parameter; an argument resolver provides it. The Model is the bag of data the page will show.', flight: 'model = {}  (empty Model passed to home())' });
  }
  S.push({ at: 'ctrl', from: mode === 'rest' && sc.body ? 'conv' : 'ar', phase: 'req', title: 'Controller method runs', text: mode === 'rest'
    ? `HandlerAdapter invokes the method: ${sc.method}. The controller has no logic of its own: it calls the service.`
    : 'HandlerAdapter invokes HomeController.home(Model). It puts data in the Model - model.addAttribute("title", "Spring MVC") and model.addAttribute("message", ...) - and returns the String "home".',
  flight: mode === 'rest' ? sc.call : 'model.addAttribute("title", "Spring MVC");\nmodel.addAttribute("message", "Welcome to Spring MVC with JSP");\nreturn "home";' });
  if (mode === 'rest') {
    S.push({ at: 'svc', from: 'ctrl', phase: 'req', title: 'Controller calls Service', text: 'Controller -> Service -> Repository is the layered flow. The service holds business logic (validation, rules, transactions in real projects).', flight: sc.svcCall });
    S.push({ at: 'repo', from: 'svc', phase: 'req', title: 'Service calls Repository', text: 'The repository is the data layer. Here it is just an in-memory Map<Integer, Student>.', flight: sc.repoCall });
    S.push({ at: 'ctrl', from: 'repo', phase: 'res', title: 'Result travels back up to the controller', text: 'The repository returns to the service, the service returns to the controller, and the controller method returns a plain Java object.', flight: 'return ' + sc.ret });
    S.push({ at: 'conv', from: 'ctrl', phase: 'res', title: 'HttpMessageConverter writes the JSON', text: '@RestController = @Controller + @ResponseBody, so the return value is NOT a view name - it goes straight into the response body. Spring converts the Java object into JSON (Jackson via HttpMessageConverter).', flight: sc.json });
    if (extras) S.push({ at: 'inter', from: 'conv', phase: 'res', extra: true, title: 'Interceptors: postHandle()', text: 'After the handler has run, postHandle() is called in reverse order. Caveat: for @ResponseBody / JSON the body has already been written (and may be committed) by the converter, so postHandle can no longer change the response - it is mainly useful with views. Not in the lecture.', flight: 'interceptor.postHandle(request, response, handler, modelAndView = null)' });
  } else {
    S.push({ at: 'ctrl', from: 'ctrl', phase: 'res', title: 'Controller returns a view name, not a body', text: 'return "home" does NOT mean the response body is the text "home". @Controller returns the logical view name (plus the Model) back to DispatcherServlet, which asks ViewResolver to turn it into a real page.', flight: 'view name = "home"\nmodel = { title: "Spring MVC", message: "Welcome to Spring MVC with JSP" }' });
    if (extras) S.push({ at: 'inter', from: 'ctrl', phase: 'res', extra: true, title: 'Interceptors: postHandle()', text: 'With a view-returning controller, postHandle() runs after the handler but before the view is rendered, so it can still add to the Model. Not in the lecture.', flight: 'interceptor.postHandle(request, response, handler, modelAndView)' });
    S.push({ at: 'vr', from: 'ds', phase: 'res', title: 'ViewResolver maps the name to a file', text: 'The ViewResolver bean is configured with prefix /WEB-INF/views/ and suffix .jsp, so the logical name "home" becomes a real path. It only maps the name; it does not generate HTML.', flight: '"home"  ->  /WEB-INF/views/home.jsp' });
    S.push({ at: 'view', from: 'vr', phase: 'res', title: 'The view renders the HTML', text: 'home.jsp receives the Model data and renders the HTML page. This is the "V" in MVC: Controller -> Model -> ViewResolver -> JSP Page.', flight: '<h1>Spring MVC</h1>\n<p>Welcome to Spring MVC with JSP</p>' });
  }
  if (extras) S.push({ at: 'inter', from: mode === 'rest' ? 'inter' : 'view', phase: 'res', extra: true, title: 'Interceptors: afterCompletion()', text: 'Once the response is complete (body written or view rendered), afterCompletion() runs for the interceptors whose preHandle succeeded - even when an exception occurred. Good for cleanup. Not in the lecture.', flight: 'interceptor.afterCompletion(request, response, handler, ex)' });
  if (extras) S.push({ at: 'filters', from: 'inter', phase: 'res', extra: true, title: 'Filters see the response on the way out', text: 'Control returns to the filter chain after DispatcherServlet finishes, so each filter can inspect or wrap the response before it leaves. Not in the lecture.', flight: 'filter code after chain.doFilter(...) returns' });
  S.push({ at: 'tomcat', from: extras ? 'filters' : mode === 'rest' ? 'conv' : 'view', phase: 'res', title: 'Tomcat sends the response', text: mode === 'rest'
    ? 'DispatcherServlet is done; Tomcat writes the HTTP response back over the connection with the JSON in the body.'
    : 'DispatcherServlet is done; Tomcat writes the HTTP response back over the connection with the rendered HTML in the body.',
  flight: mode === 'rest' ? '200 OK\nContent-Type: application/json\n\n' + sc.json : '200 OK\nContent-Type: text/html\n\n<html> ... Spring MVC ... </html>' });
  S.push({ at: 'client', from: 'tomcat', phase: 'res', title: 'Client receives the response', text: mode === 'rest' ? 'The client gets JSON data - this is the REST API flow (HttpMessageConverter + Jackson).' : 'The client gets a finished HTML page - this is the JSP/ViewResolver flow.', flight: mode === 'rest' ? 'JSON data' : 'HTML page' });
  return S;
}

const LEFT: NodeId[] = ['client', 'tomcat', 'filters', 'ds', 'inter', 'ctrl', 'svc', 'repo'];
const RIGHT: NodeId[] = ['hm', 'ha', 'ar', 'conv', 'vr', 'view'];
const T = '︎';

export default function DispatcherServletFlow() {
  const [mode, setMode] = useState<Mode>('rest');
  const [scId, setScId] = useState('path');
  const [extras, setExtras] = useState(false);
  const sc = SCENARIOS.find((s) => s.id === scId) || SCENARIOS[0];
  const steps = useMemo(() => buildSteps(mode, sc, extras), [mode, sc, extras]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [picked, setPicked] = useState<NodeId | null>(null);
  const count = steps.length;
  const fi = Math.min(i, count - 1);
  const cur = steps[fi];

  useEffect(() => { setI(0); setPlaying(false); setPicked(null); }, [mode, scId, extras]);
  useEffect(() => { setPicked(null); }, [fi]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 2400 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (fi >= count - 1) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); prev(); }
  };

  const visited = new Set<NodeId>(steps.slice(0, fi + 1).map((s) => s.at));
  const info = NODES[picked || cur.at];
  const infoId = picked || cur.at;

  const unused = (id: NodeId): boolean => {
    if (mode === 'rest') return id === 'vr' || id === 'view';
    return id === 'conv' || id === 'svc' || id === 'repo';
  };
  const hidden = (id: NodeId) => !extras && (id === 'filters' || id === 'inter');

  const nodeBtn = (id: NodeId) => {
    if (hidden(id)) return null;
    const n = NODES[id];
    const cls = [
      'dispatcher-servlet-flow-node',
      cur.at === id ? 'is-active' : '',
      cur.from === id && cur.from !== cur.at ? 'is-from' : '',
      visited.has(id) && cur.at !== id ? 'is-visited' : '',
      unused(id) ? 'is-unused' : '',
      n.extra ? 'is-extra' : '',
      picked === id ? 'is-picked' : '',
      id === 'ds' ? 'is-hub' : '',
    ].join(' ');
    return (
      <li key={id}>
        <button
          type="button" class={cls}
          aria-current={cur.at === id ? 'step' : undefined}
          aria-pressed={picked === id}
          onClick={() => { setPicked(picked === id ? null : id); setPlaying(false); }}
        >
          <span class="nm">{n.label}</span>
          <span class="sb">{n.sub}</span>
          {n.extra && <span class="tag">beyond lecture</span>}
          {unused(id) && <span class="tag">{mode === 'rest' ? 'not used by @RestController' : 'not used by @Controller views'}</span>}
        </button>
      </li>
    );
  };

  return (
    <div class="dispatcher-servlet-flow" onKeyDown={onKey}>
      <div class="dispatcher-servlet-flow-toolbar">
        <div class="dispatcher-servlet-flow-seg" role="radiogroup" aria-label="Controller style">
          {(['rest', 'mvc'] as Mode[]).map((m) => (
            <button type="button" key={m} role="radio" aria-checked={mode === m} class={mode === m ? 'is-on' : ''} onClick={() => setMode(m)}>
              {m === 'rest' ? '@RestController' : '@Controller'}
            </button>
          ))}
        </div>
        <label class="dispatcher-servlet-flow-field">
          <span>Request</span>
          <select value={mode === 'rest' ? scId : 'home'} disabled={mode !== 'rest'} onChange={(e) => setScId((e.currentTarget as HTMLSelectElement).value)} aria-label="Request to trace">
            {mode === 'rest' ? SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>) : <option value="home">GET /home (returns "home")</option>}
          </select>
        </label>
        <label class="dispatcher-servlet-flow-check">
          <input type="checkbox" checked={extras} onChange={(e) => setExtras((e.currentTarget as HTMLInputElement).checked)} />
          Show filters &amp; interceptors <small>(beyond this lecture)</small>
        </label>
      </div>

      <div class="dispatcher-servlet-flow-map">
        <div class="dispatcher-servlet-flow-col">
          <div class="dispatcher-servlet-flow-colh">Request path (top to bottom)</div>
          <ol class="dispatcher-servlet-flow-list">{LEFT.map(nodeBtn)}</ol>
        </div>
        <div class="dispatcher-servlet-flow-col">
          <div class="dispatcher-servlet-flow-colh">DispatcherServlet's helpers</div>
          <ol class="dispatcher-servlet-flow-list">{RIGHT.map(nodeBtn)}</ol>
        </div>
      </div>

      <div class="dispatcher-servlet-flow-head">
        <span class={`dispatcher-servlet-flow-pill phase-${cur.phase}`}>{cur.phase === 'req' ? 'Request' : 'Response'} {cur.phase === 'req' ? '↓' : '↑'}</span>
        {cur.extra && <span class="dispatcher-servlet-flow-pill is-extra">beyond lecture</span>}
        <h4>{cur.title}</h4>
        <div class="dispatcher-servlet-flow-route">
          {cur.from && cur.from !== cur.at ? <>{NODES[cur.from].label} <b aria-hidden="true">→</b><span class="sr-only"> to </span> {NODES[cur.at].label}</> : <>At: {NODES[cur.at].label}</>}
        </div>
      </div>

      <div class="dispatcher-servlet-flow-narration" aria-live="polite">
        <b>Step {fi + 1}/{count}.</b> {cur.text}
      </div>
      <div class="dispatcher-servlet-flow-flight">
        <div class="h">data in flight</div>
        <pre><code>{cur.flight}</code></pre>
      </div>

      <div class="dispatcher-servlet-flow-info" aria-live="off">
        <div class="h">{picked ? 'Selected box' : 'Current box'}: <b>{info.label}</b></div>
        <p><b>Job.</b> {info.job}</p>
        <p><b>In the lecture.</b> {info.lecture}</p>
        {infoId === 'ds' && <p class="mn">Mnemonic from the page: <b>T-D-H-A-C-S-R-R</b> - Tomcat, DispatcherServlet, HandlerMapping, HandlerAdapter, Controller, Service, Repository, Response.</p>}
      </div>

      <div class="dispatcher-servlet-flow-dots" role="group" aria-label="Jump to step">
        {steps.map((s, k) => (
          <button
            type="button" key={k}
            class={`${k === fi ? 'is-cur' : k < fi ? 'is-done' : ''} ${s.extra ? 'is-extra' : ''}`}
            aria-label={`Step ${k + 1}: ${s.title}`} aria-current={k === fi ? 'step' : undefined}
            onClick={() => { setPlaying(false); setI(k); }}
          >{k + 1}</button>
        ))}
      </div>

      <div class="dispatcher-servlet-flow-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={fi === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={fi >= count - 1} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="dispatcher-servlet-flow-speed">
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
