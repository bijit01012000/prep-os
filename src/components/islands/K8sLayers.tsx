/** @jsxImportSource preact */
import { useEffect, useMemo, useState } from 'preact/hooks';
import './K8sLayers.css';

/* ------------------------------------------------------------------ shared */
function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (m) setR(m.matches); }, []);
  return r;
}
function usePlayer(n: number, resetKey: unknown, ms = 1300) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  useEffect(() => { setI(0); setPlaying(false); }, [resetKey]);
  useEffect(() => {
    if (!playing) return;
    if (i >= n - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, n - 1)), (reduced ? ms * 0.6 : ms) / speed);
    return () => clearTimeout(t);
  }, [playing, i, n, speed, reduced]);
  return { i: Math.min(i, n - 1), setI, playing, setPlaying, speed, setSpeed, n };
}
function Ctl(p: { i: number; n?: number; playing: boolean; speed: number; onBack: () => void; onFwd: () => void; onPlay: () => void; onReset: () => void; onSpeed: (s: number) => void; label: string; backDisabled: boolean; fwdDisabled?: boolean }) {
  return (
    <div class="k8s-layers-ctrl">
      <button type="button" aria-label="Step back" disabled={p.backDisabled} onClick={p.onBack}>◀</button>
      <button type="button" class="primary" onClick={p.onPlay}>{p.playing ? '❚❚ Pause' : '▶ Play'}</button>
      <button type="button" aria-label="Step forward" disabled={p.fwdDisabled} onClick={p.onFwd}>▶</button>
      <button type="button" onClick={p.onReset}>↺ Reset</button>
      <select aria-label="Speed" value={p.speed} onChange={(e) => p.onSpeed(Number((e.target as HTMLSelectElement).value))}>
        <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
      </select>
      <span class="count">{p.label}</span>
    </div>
  );
}

/* --------------------------------------------------------- cluster anatomy */
const COMPONENTS: Record<string, { name: string; where: string; what: string }> = {
  api: { name: 'kube-apiserver', where: 'control plane', what: 'The front door. Every kubectl command, controller and kubelet talks only to the API server; it validates, authenticates and persists objects to etcd.' },
  etcd: { name: 'etcd', where: 'control plane', what: 'Consistent key-value store (Raft) holding the whole cluster state — the desired state you applied and the observed state. Back it up.' },
  sched: { name: 'kube-scheduler', where: 'control plane', what: 'Watches for Pods with no node and binds each to a node, filtering by resources/taints/affinity, then scoring.' },
  cm: { name: 'kube-controller-manager', where: 'control plane', what: 'Runs reconcile loops (Deployment, ReplicaSet, Node, Endpoints…): observe → compare with desired → act. Self-healing lives here.' },
  kubelet: { name: 'kubelet', where: 'every worker', what: 'Node agent. Watches Pods bound to its node, asks the container runtime to start them, runs liveness/readiness probes, reports status.' },
  proxy: { name: 'kube-proxy', where: 'every worker', what: 'Programs iptables/IPVS rules so a Service\'s virtual IP load-balances to its ready Pod endpoints.' },
  cri: { name: 'container runtime', where: 'every worker', what: 'containerd / CRI-O: pulls images and runs containers via the CRI. (Docker-built images run fine — they are OCI images.)' },
};
const APPLY_FLOW: { c: string[]; narr: string }[] = [
  { c: [], narr: 'kubectl apply -f deployment.yaml (replicas: 3). Press Play or Step ▶ to follow the request through the cluster.' },
  { c: ['api'], narr: 'API server authenticates, validates and admits the Deployment object.' },
  { c: ['api', 'etcd'], narr: 'The desired state is persisted in etcd. Nothing is running yet.' },
  { c: ['cm'], narr: 'Deployment controller sees a new Deployment → creates a ReplicaSet. ReplicaSet controller sees 0/3 → creates 3 Pod objects (no node yet).' },
  { c: ['sched'], narr: 'Scheduler finds unbound Pods, scores the nodes and binds each Pod to a node (writes nodeName via the API server).' },
  { c: ['kubelet', 'cri'], narr: 'Each node\'s kubelet sees Pods bound to it and asks the container runtime to pull the image and start the containers.' },
  { c: ['kubelet'], narr: 'kubelet runs the readiness probe; once it passes the Pod is marked Ready and reported back to the API server.' },
  { c: ['cm', 'proxy'], narr: 'Endpoints controller adds the Ready Pod IPs to the Service; kube-proxy updates iptables/IPVS so the Service IP routes to them.' },
];

function Anatomy() {
  const [sel, setSel] = useState('api');
  const p = usePlayer(APPLY_FLOW.length, 'flow', 1700);
  const step = APPLY_FLOW[p.i];
  const cls = (id: string) => `comp${step.c.includes(id) ? ' hot' : ''}${sel === id ? ' sel' : ''}`;
  const Comp = ({ id }: { id: string }) => (
    <button type="button" class={cls(id)} aria-pressed={sel === id} onClick={() => setSel(id)}>{COMPONENTS[id].name}</button>
  );
  const c = COMPONENTS[sel];
  return (
    <div class="k8s-layers-anatomy">
      <div class="cluster">
        <span class="tag">Cluster</span>
        <div class="node cp">
          <span class="tag">Control plane node</span>
          <div class="comps"><Comp id="api" /><Comp id="etcd" /><Comp id="sched" /><Comp id="cm" /></div>
        </div>
        <div class="workers">
          {[1, 2].map((n) => (
            <div key={n} class="node">
              <span class="tag">Worker node {n}</span>
              <div class="comps"><Comp id="kubelet" /><Comp id="proxy" /><Comp id="cri" /></div>
              <div class="pods-mini">{p.i >= 5 ? (n === 1 ? ['pod', 'pod'] : ['pod']).map((x, k) => <span key={k} class={p.i >= 6 ? 'ready' : ''}>{x}</span>) : <span class="none">no pods</span>}</div>
            </div>
          ))}
        </div>
      </div>
      <Ctl i={p.i} playing={p.playing} speed={p.speed} label={`${p.i + 1}/${p.n}`} backDisabled={p.i === 0} fwdDisabled={p.i >= p.n - 1}
        onBack={() => { p.setPlaying(false); p.setI(p.i - 1); }} onFwd={() => { p.setPlaying(false); p.setI(p.i + 1); }}
        onPlay={() => { if (p.i >= p.n - 1) p.setI(0); p.setPlaying(!p.playing); }} onReset={() => { p.setPlaying(false); p.setI(0); }} onSpeed={p.setSpeed} />
      <p class="k8s-layers-narr" aria-live="polite">{step.narr}</p>
      <div class="k8s-layers-info"><b>{c.name}</b> <small>({c.where})</small><p>{c.what}</p></div>
    </div>
  );
}

/* ------------------------------------------------------------ live workload */
type Ver = 'v1' | 'v2';
type Phase = 'Pending' | 'Creating' | 'Running' | 'Terminating';
interface Pod { name: string; rs: Ver; node: number; phase: Phase; ready: boolean; failReady: boolean; restarts: number }
interface W {
  t: number; desired: number; template: Ver; spec: Record<Ver, number>; pods: Pod[];
  maxSurge: number; maxUnavailable: number; seq: number; rr: number; narr: string; lastReq: string;
}
const NODES = 2;
const suffix = (n: number) => ((Math.imul(n + 7, 2654435761) >>> 0).toString(36) + 'xxxx').slice(0, 5);
function wInit(): W {
  const w: W = { t: 0, desired: 3, template: 'v1', spec: { v1: 3, v2: 0 }, pods: [], maxSurge: 1, maxUnavailable: 0, seq: 0, rr: 0, narr: 'Deployment web (3 replicas, image web:v1) is running. Scale, kill a pod, fail a probe or roll out v2 — then Play / Step ▶ to watch the controllers reconcile.', lastReq: '' };
  for (let k = 0; k < 3; k++) w.pods.push({ name: `web-v1-${suffix(w.seq++)}`, rs: 'v1', node: k % NODES, phase: 'Running', ready: true, failReady: false, restarts: 0 });
  return w;
}
const wClone = (w: W): W => JSON.parse(JSON.stringify(w));
const live = (w: W, rs?: Ver) => w.pods.filter((p) => p.phase !== 'Terminating' && (!rs || p.rs === rs));
const endpoints = (w: W) => w.pods.filter((p) => p.phase === 'Running' && p.ready);

function wTick(prev: W): W {
  const w = wClone(prev);
  w.t++;
  const ev: string[] = [];
  // 1. kubelet / scheduler progress
  w.pods = w.pods.filter((p) => p.phase !== 'Terminating');
  for (const p of w.pods) {
    if (p.phase === 'Pending') {
      const counts = Array.from({ length: NODES }, (_, n) => w.pods.filter((x) => x.node === n).length);
      p.node = counts.indexOf(Math.min(...counts));
      p.phase = 'Creating';
      ev.push(`scheduler: ${p.name} → node ${p.node + 1}.`);
    } else if (p.phase === 'Creating') {
      p.phase = 'Running';
      p.ready = !p.failReady;
      ev.push(`kubelet: ${p.name} Running${p.ready ? ', readiness OK → Ready' : ', readiness FAILING'}.`);
    } else if (p.phase === 'Running') {
      const was = p.ready;
      p.ready = !p.failReady;
      if (was !== p.ready) ev.push(`readiness: ${p.name} ${p.ready ? 'Ready → added to' : 'NotReady → removed from'} Service endpoints.`);
    }
  }
  // 2. deployment controller
  const cur = w.template;
  const old: Ver = cur === 'v1' ? 'v2' : 'v1';
  if (w.spec[old] > 0 || w.spec[cur] !== w.desired) {
    if (w.spec[old] === 0) {
      w.spec[cur] = w.desired;
    } else {
      const maxTotal = w.desired + w.maxSurge;
      const minAvail = w.desired - w.maxUnavailable;
      const total = w.spec.v1 + w.spec.v2;
      const up = Math.max(0, Math.min(w.desired - w.spec[cur], maxTotal - total));
      if (up) { w.spec[cur] += up; ev.push(`rollout: scale web-${cur} up to ${w.spec[cur]} (≤ ${maxTotal} total with maxSurge ${w.maxSurge}).`); }
      const available = endpoints(w).length;
      const unhealthyOld = live(w, old).filter((p) => !(p.phase === 'Running' && p.ready)).length;
      const down = Math.min(w.spec[old], Math.max(0, available - minAvail) + Math.min(unhealthyOld, w.spec[old]));
      if (down) { w.spec[old] -= down; ev.push(`rollout: scale web-${old} down to ${w.spec[old]} (keep ≥ ${minAvail} available, maxUnavailable ${w.maxUnavailable}).`); }
      if (w.spec[old] === 0 && w.spec[cur] === w.desired) ev.push(`rollout to ${cur} complete.`);
    }
  }
  // 3. replicaset controllers
  for (const rs of ['v1', 'v2'] as Ver[]) {
    const have = live(w, rs);
    if (have.length < w.spec[rs]) {
      for (let k = have.length; k < w.spec[rs]; k++) {
        const name = `web-${rs}-${suffix(w.seq++)}`;
        w.pods.push({ name, rs, node: -1, phase: 'Pending', ready: false, failReady: false, restarts: 0 });
        ev.push(`ReplicaSet web-${rs}: ${have.length}/${w.spec[rs]} → create ${name}.`);
      }
    } else if (have.length > w.spec[rs]) {
      const extra = [...have].sort((a, b) => Number(a.ready) - Number(b.ready)).slice(0, have.length - w.spec[rs]);
      for (const p of extra) { p.phase = 'Terminating'; p.ready = false; ev.push(`ReplicaSet web-${rs}: too many → terminate ${p.name}.`); }
    }
  }
  // 4. traffic through the Service
  const eps = endpoints(w);
  if (eps.length) {
    const target = eps[w.rr % eps.length];
    w.rr++;
    w.lastReq = target.name;
  } else w.lastReq = '';
  w.narr = `t=${w.t}. ${ev.length ? ev.join(' ') : 'Steady state: observed = desired, nothing to do.'}${eps.length ? ` Request → ${w.lastReq} (${target(w)}).` : ' No Ready endpoints → requests fail (503).'}`;
  return w;
}
const target = (w: W) => { const p = w.pods.find((x) => x.name === w.lastReq); return p ? `${p.rs}` : ''; };

const SVC: Record<string, string> = {
  ClusterIP: 'Stable virtual IP reachable only inside the cluster (default). Ingress controllers route to it.',
  NodePort: 'Also opens the same port (30000–32767) on every node: <nodeIP>:<nodePort> → Service.',
  LoadBalancer: 'Also asks the cloud for an external load balancer that forwards to the NodePorts.',
};

function Workload() {
  const [hist, setHist] = useState<W[]>(() => [wInit()]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [svc, setSvc] = useState('ClusterIP');
  const reduced = useReducedMotion();
  const w = hist[idx];
  const push = (n: W) => { const h = [...hist.slice(0, idx + 1), n].slice(-200); setHist(h); setIdx(h.length - 1); };
  const forward = () => (idx < hist.length - 1 ? setIdx(idx + 1) : push(wTick(w)));
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(forward, (reduced ? 800 : 1300) / speed);
    return () => clearTimeout(t);
  });
  const act = (fn: (x: W) => void, narr: string) => { const n = wClone(w); fn(n); n.narr = narr; push(n); };
  const rolling = w.spec.v1 > 0 && w.spec.v2 > 0;
  const eps = endpoints(w);
  const invalid = w.maxSurge === 0 && w.maxUnavailable === 0;

  const PodCard = ({ p }: { p: Pod }) => (
    <div class={`pod ${p.rs} ph-${p.phase}${p.ready ? ' ready' : ''}${w.lastReq === p.name ? ' hit' : ''}`}>
      <div class="pt"><span class="dot" aria-hidden="true" /> <b>{p.name}</b></div>
      <small>{p.phase}{p.phase === 'Running' ? (p.ready ? ' · Ready' : ' · NotReady') : ''}{p.restarts ? ` · restarts ${p.restarts}` : ''}</small>
      <div class="ctr"><code>app:{p.rs}</code> <span class="mnt">⧉ ConfigMap</span> <span class="mnt sec">🔒 Secret</span></div>
      {p.phase !== 'Terminating' && (
        <div class="pa">
          <button type="button" onClick={() => act((n) => { const q = n.pods.find((x) => x.name === p.name)!; q.phase = 'Terminating'; q.ready = false; }, `kubectl delete pod ${p.name} — the Pod terminates; its ReplicaSet will notice it is short and create a replacement on the next reconcile.`)} aria-label={`Kill ${p.name}`}>✕ kill</button>
          <button type="button" aria-pressed={p.failReady} onClick={() => act((n) => { const q = n.pods.find((x) => x.name === p.name)!; q.failReady = !q.failReady; }, p.failReady ? `${p.name}: readiness probe passing again.` : `${p.name}: readiness probe now FAILING. The Pod keeps running but will be removed from the Service endpoints — no restart.`)}>{p.failReady ? '✓ fix ready' : '⚠ fail readiness'}</button>
          {p.phase === 'Running' && (
            <button type="button" onClick={() => act((n) => { const q = n.pods.find((x) => x.name === p.name)!; q.restarts++; q.phase = 'Creating'; q.ready = false; }, `${p.name}: liveness probe failed → kubelet restarts the container (restart count +1). Same Pod, same node.`)}>↻ fail liveness</button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div class="k8s-layers-work">
      <div class="k8s-layers-knobs">
        <label>Replicas <b>{w.desired}</b>
          <input type="range" min={1} max={6} value={w.desired} onInput={(e) => { const v = Number((e.target as HTMLInputElement).value); act((n) => { n.desired = v; }, `kubectl scale deployment web --replicas=${v}. Desired state changed; controllers will reconcile.`); }} />
        </label>
        <label>maxSurge
          <select value={w.maxSurge} onChange={(e) => { const v = Number((e.target as HTMLSelectElement).value); act((n) => { n.maxSurge = v; }, `maxSurge = ${v}: at most ${v} pod(s) above the desired count during a rollout.`); }}>
            {[0, 1, 2].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <label>maxUnavailable
          <select value={w.maxUnavailable} onChange={(e) => { const v = Number((e.target as HTMLSelectElement).value); act((n) => { n.maxUnavailable = v; }, `maxUnavailable = ${v}: at most ${v} pod(s) below desired may be unavailable during a rollout.`); }}>
            {[0, 1, 2].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>
        <button type="button" class="roll" disabled={invalid || rolling} onClick={() => { const to: Ver = w.template === 'v1' ? 'v2' : 'v1'; act((n) => { n.template = to; }, `kubectl set image deployment/web app=web:${to}. Pod template changed → new ReplicaSet web-${to}; rolling update begins.`); }}>
          ⇪ Roll out {w.template === 'v1' ? 'v2' : 'v1'}
        </button>
      </div>
      {invalid && <p class="k8s-layers-warn">maxSurge and maxUnavailable can't both be 0 — the rollout could never make progress (the API rejects it).</p>}

      <Ctl i={idx} playing={playing} speed={speed} label={`t=${w.t}`} backDisabled={idx === 0}
        onBack={() => { setPlaying(false); setIdx(idx - 1); }} onFwd={() => { setPlaying(false); forward(); }}
        onPlay={() => setPlaying(!playing)} onReset={() => { setPlaying(false); setHist([wInit()]); setIdx(0); }} onSpeed={setSpeed} />
      <p class="k8s-layers-narr" aria-live="polite">{w.narr}</p>

      <div class="k8s-layers-stack">
        <div class="layer ing"><b>Ingress</b> <code>host: shop.example.com  path: /  → web-svc:80</code></div>
        <div class="layer svc">
          <div class="lh"><b>Service web-svc</b>
            <select aria-label="Service type" value={svc} onChange={(e) => setSvc((e.target as HTMLSelectElement).value)}>
              {Object.keys(SVC).map((k) => <option key={k}>{k}</option>)}
            </select>
            <code>selector: app=web</code>
          </div>
          <small>{SVC[svc]}</small>
          <div class="eps">Endpoints ({eps.length}): {eps.length ? eps.map((p) => <code key={p.name} class={w.lastReq === p.name ? 'hit' : ''}>{p.name}</code>) : <span class="bad">none — 503</span>}</div>
        </div>
        <div class="layer dep">
          <b>Deployment web</b> <small>replicas {w.desired} · image web:{w.template} · RollingUpdate (maxSurge {w.maxSurge}, maxUnavailable {w.maxUnavailable})</small>
          <div class="rss">
            {(['v1', 'v2'] as Ver[]).map((rs) => (
              <div key={rs} class={`rs ${rs}${w.spec[rs] === 0 && live(w, rs).length === 0 ? ' empty' : ''}`}>
                <b>ReplicaSet web-{rs}</b> <small>desired {w.spec[rs]} · current {live(w, rs).length} · ready {endpoints(w).filter((p) => p.rs === rs).length}</small>
              </div>
            ))}
          </div>
        </div>
        <div class="nodes">
          {Array.from({ length: NODES }, (_, n) => (
            <div key={n} class="wnode">
              <span class="tag">Worker node {n + 1} · kubelet · kube-proxy · containerd</span>
              <div class="pods">{w.pods.filter((p) => p.node === n).map((p) => <PodCard key={p.name} p={p} />)}</div>
            </div>
          ))}
          {w.pods.some((p) => p.node < 0) && (
            <div class="wnode pending"><span class="tag">Pending — waiting for the scheduler</span><div class="pods">{w.pods.filter((p) => p.node < 0).map((p) => <PodCard key={p.name} p={p} />)}</div></div>
          )}
        </div>
      </div>
      <p class="k8s-layers-key"><b>Liveness</b> failing → kubelet <em>restarts</em> the container. <b>Readiness</b> failing → Pod stays up but is <em>removed from Service endpoints</em>. Pods are cattle: a ReplicaSet replaces a killed Pod with a new name, so never depend on Pod IPs — use the Service. ConfigMap/Secret are mounted as files or env vars; changing them doesn't restart Pods by itself.</p>
    </div>
  );
}

/* ------------------------------------------------------------- docker layers */
interface DLine { ins: string; layer: boolean; secs: number; dep: 'base' | 'pom' | 'src' | 'none' }
const GOOD: DLine[] = [
  { ins: 'FROM maven:3.9-eclipse-temurin-21', layer: true, secs: 20, dep: 'base' },
  { ins: 'WORKDIR /app', layer: true, secs: 0.1, dep: 'none' },
  { ins: 'COPY pom.xml .', layer: true, secs: 0.1, dep: 'pom' },
  { ins: 'RUN mvn -q dependency:go-offline', layer: true, secs: 90, dep: 'none' },
  { ins: 'COPY src ./src', layer: true, secs: 0.2, dep: 'src' },
  { ins: 'RUN mvn -q package -DskipTests', layer: true, secs: 35, dep: 'none' },
  { ins: 'CMD ["java","-jar","target/app.jar"]', layer: false, secs: 0, dep: 'none' },
];
const BAD: DLine[] = [
  GOOD[0], GOOD[1],
  { ins: 'COPY . .', layer: true, secs: 0.3, dep: 'src' },
  { ins: 'RUN mvn -q package -DskipTests', layer: true, secs: 125, dep: 'none' },
  GOOD[6],
];
type Change = 'none' | 'src' | 'pom' | 'base';

function dockerFrames(lines: DLine[], change: Change) {
  const frames: { k: number; status: ('hit' | 'miss' | 'meta' | 'todo')[]; total: number; narr: string }[] = [];
  const status: ('hit' | 'miss' | 'meta' | 'todo')[] = lines.map(() => 'todo');
  let busted = false;
  let total = 0;
  frames.push({ k: -1, status: [...status], total, narr: `docker build . — ${change === 'none' ? 'nothing changed since last build' : change === 'src' ? 'you edited a .java file under src/' : change === 'pom' ? 'you added a dependency to pom.xml' : 'you bumped the base image tag'}. Each instruction's cache key = parent layer + instruction (+ checksum of copied files).` });
  lines.forEach((l, k) => {
    const touched = l.dep === change || (change === 'pom' && l.ins === 'COPY . .');
    if (!busted && touched) busted = true;
    if (!l.layer) {
      status[k] = 'meta';
      frames.push({ k, status: [...status], total, narr: `${l.ins} — metadata only, no filesystem layer.` });
      return;
    }
    status[k] = busted ? 'miss' : 'hit';
    if (busted) total += l.secs;
    frames.push({
      k, status: [...status], total,
      narr: busted
        ? `${l.ins} → CACHE MISS${touched ? ' (its input changed)' : ' (a parent layer changed, so every later layer rebuilds)'} · ${l.secs}s`
        : `${l.ins} → CACHE HIT (reuse layer, 0s)`,
    });
  });
  frames.push({ k: lines.length, status: [...status], total, narr: `Build finished in ~${Math.round(total)}s (illustrative). ${lines === BAD && change === 'src' ? 'Because COPY . . sits before the build, any source edit also re-downloads every dependency.' : 'Order Dockerfile lines from least- to most-frequently changing so edits only bust the last layers.'}` });
  return frames;
}

function Docker() {
  const [bad, setBad] = useState(false);
  const [change, setChange] = useState<Change>('src');
  const lines = bad ? BAD : GOOD;
  const frames = useMemo(() => dockerFrames(lines, change), [bad, change]);
  const p = usePlayer(frames.length, frames, 900);
  const f = frames[p.i];
  return (
    <div class="k8s-layers-docker">
      <div class="k8s-layers-knobs">
        <label>Change since last build
          <select value={change} onChange={(e) => setChange((e.target as HTMLSelectElement).value as Change)}>
            <option value="none">nothing</option>
            <option value="src">edit src/ (Java code)</option>
            <option value="pom">edit pom.xml (dependency)</option>
            <option value="base">change base image</option>
          </select>
        </label>
        <label class="chk"><input type="checkbox" checked={bad} onChange={(e) => setBad((e.target as HTMLInputElement).checked)} /> Naive order (<code>COPY . .</code> first)</label>
      </div>
      <ol class="k8s-layers-dfile">
        {lines.map((l, k) => (
          <li key={k} class={`${f.status[k]}${f.k === k ? ' cur' : ''}`}>
            <code>{l.ins}</code>
            <span class="badge">{f.status[k] === 'hit' ? 'CACHED' : f.status[k] === 'miss' ? `rebuild ${l.secs}s` : f.status[k] === 'meta' ? 'metadata' : ''}</span>
          </li>
        ))}
      </ol>
      <div class="k8s-layers-dtotal">Rebuild time: <b>{Math.round(f.total)}s</b></div>
      <Ctl i={p.i} playing={p.playing} speed={p.speed} label={`${p.i + 1}/${p.n}`} backDisabled={p.i === 0} fwdDisabled={p.i >= p.n - 1}
        onBack={() => { p.setPlaying(false); p.setI(p.i - 1); }} onFwd={() => { p.setPlaying(false); p.setI(p.i + 1); }}
        onPlay={() => { if (p.i >= p.n - 1) p.setI(0); p.setPlaying(!p.playing); }} onReset={() => { p.setPlaying(false); p.setI(0); }} onSpeed={p.setSpeed} />
      <p class="k8s-layers-narr" aria-live="polite">{f.narr}</p>
    </div>
  );
}

/* --------------------------------------------------------------------- root */
const TABS = [
  { id: 'work', label: 'Workload (live)' },
  { id: 'cluster', label: 'Cluster anatomy' },
  { id: 'docker', label: 'Docker layers' },
] as const;

export default function K8sLayers() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('work');
  return (
    <section class="k8s-layers" aria-label="Kubernetes layers and Docker image layers">
      <div class="k8s-layers-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} class={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'work' && <Workload />}
        {tab === 'cluster' && <Anatomy />}
        {tab === 'docker' && <Docker />}
      </div>
    </section>
  );
}
