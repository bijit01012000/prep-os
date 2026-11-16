/** @jsxImportSource preact */
import { useEffect, useMemo, useState } from 'preact/hooks';
import './DeadlockSim.css';

type Op = { k: 'lock' | 'try'; r: string } | { k: 'all'; rs: string[] } | { k: 'work' } | { k: 'unlock' };
interface Th { name: string; pc: number; held: string[]; want: string[]; status: 'ready' | 'blocked' | 'done' | 'backoff'; waited: number; backoff: number }
interface Frame { th: Th[]; holders: Record<string, string[]>; narr: string; turn: number; cycle: string[]; deadlock: boolean; done: boolean }

const CONDS = [
  { id: 'me', name: 'Mutual exclusion', off: 'Shareable resource (e.g. read lock / immutable data): many threads may hold it.' },
  { id: 'hw', name: 'Hold and wait', off: 'Acquire all locks at once (all-or-nothing) — never hold one while waiting for another.' },
  { id: 'np', name: 'No preemption', off: 'tryLock(timeout): on failure release what you hold, back off, retry.' },
  { id: 'cw', name: 'Circular wait', off: 'Global lock ordering: everyone locks R1 before R2 before R3.' },
] as const;
type CondId = (typeof CONDS)[number]['id'];

function programs(n: number, c: Record<CondId, boolean>): Op[][] {
  const base = n === 2 ? [['R1', 'R2'], ['R2', 'R1']] : [['R1', 'R2'], ['R2', 'R3'], ['R3', 'R1']];
  return base.map((order) => {
    const o = c.cw ? order : [...order].sort();
    const ops: Op[] = c.hw ? o.map((r) => ({ k: c.np ? 'lock' : 'try', r }) as Op) : [{ k: 'all', rs: o }];
    return [...ops, { k: 'work' }, { k: 'unlock' }];
  });
}
function opText(op: Op, shared: boolean): string {
  const lk = (r: string) => (shared ? `${r}.readLock().lock();` : `${r}.lock();`);
  if (op.k === 'lock') return lk(op.r);
  if (op.k === 'try') return `if (!${op.r}.tryLock(50, MILLISECONDS)) { releaseAll(); backoff(); retry; }`;
  if (op.k === 'all') return `acquireAll(${op.rs.join(', ')}); // atomic: all or none`;
  if (op.k === 'work') return 'doWork();';
  return 'unlock all held;';
}

function findCycle(th: Th[], holders: Record<string, string[]>): string[] {
  // edges T -> T' if T wants r held by T'
  const adj: Record<string, string[]> = {};
  for (const t of th) adj[t.name] = t.want.flatMap((r) => (holders[r] || []).filter((h) => h !== t.name));
  const path: string[] = [];
  const seen = new Set<string>();
  const dfs = (u: string): string[] | null => {
    const at = path.indexOf(u);
    if (at >= 0) return path.slice(at);
    if (seen.has(u)) return null;
    seen.add(u);
    path.push(u);
    for (const v of adj[u]) { const c = dfs(v); if (c) return c; }
    path.pop();
    return null;
  };
  for (const t of th) { path.length = 0; const c = dfs(t.name); if (c) return c; }
  return [];
}

function simulate(n: number, c: Record<CondId, boolean>): Frame[] {
  const progs = programs(n, c);
  const shared = !c.me;
  const th: Th[] = progs.map((_, k) => ({ name: `T${k + 1}`, pc: 0, held: [], want: [], status: 'ready', waited: 0, backoff: 0 }));
  const holders: Record<string, string[]> = { R1: [], R2: [], R3: [] };
  const frames: Frame[] = [];
  const snap = (narr: string, turn: number, cycle: string[] = [], deadlock = false, done = false) =>
    frames.push({ th: th.map((t) => ({ ...t, held: [...t.held], want: [...t.want] })), holders: { R1: [...holders.R1], R2: [...holders.R2], R3: [...holders.R3] }, narr, turn, cycle, deadlock, done });
  const free = (r: string, me: string) => shared || holders[r].every((h) => h === me);
  const release = (t: Th) => { for (const r of t.held) holders[r] = holders[r].filter((h) => h !== t.name); t.held = []; };
  snap(`${n} threads start. ${c.me && c.hw && c.np && c.cw ? 'All four Coffman conditions hold — deadlock is possible.' : 'At least one Coffman condition is broken — deadlock is impossible.'}`, -1);
  let k = 0;
  for (let step = 0; step < 80; step++) {
    if (th.every((t) => t.status === 'done')) { snap('All threads finished. No deadlock.', -1, [], false, true); break; }
    const t = th[k % th.length];
    const turn = k % th.length;
    k++;
    if (t.status === 'done') continue;
    if (t.status === 'backoff') {
      t.backoff--;
      if (t.backoff <= 0) t.status = 'ready';
      snap(`${t.name} is backing off (random sleep) before retrying${t.backoff <= 0 ? ' — retrying now' : ''}.`, turn);
      continue;
    }
    const op = progs[turn][t.pc];
    let narr = '';
    if (op.k === 'lock' || op.k === 'try') {
      if (free(op.r, t.name)) {
        holders[op.r].push(t.name); t.held.push(op.r); t.want = []; t.pc++; t.status = 'ready'; t.waited = 0;
        narr = `${t.name} acquires ${op.r}${shared ? ' (shared — others may hold it too)' : ''}.`;
      } else if (op.k === 'try' && t.waited >= 1) {
        const had = t.held.join(', ') || 'nothing';
        release(t); t.want = []; t.pc = 0; t.waited = 0; t.status = 'backoff'; t.backoff = turn + 1;
        narr = `${t.name}: tryLock(${op.r}) timed out → releases ${had} (self-preemption) and backs off. The other thread can now proceed.`;
      } else {
        t.want = [op.r]; t.status = 'blocked'; t.waited++;
        narr = `${t.name} wants ${op.r}, held by ${holders[op.r].join(', ')} → ${op.k === 'try' ? 'tryLock waiting (with timeout)' : 'BLOCKED'}${t.held.length ? ` while holding ${t.held.join(', ')}` : ''}.`;
      }
    } else if (op.k === 'all') {
      if (op.rs.every((r) => free(r, t.name))) {
        for (const r of op.rs) { holders[r].push(t.name); t.held.push(r); }
        t.want = []; t.pc++; t.status = 'ready';
        narr = `${t.name} atomically acquires ${op.rs.join(' + ')}.`;
      } else {
        t.want = op.rs.filter((r) => !free(r, t.name)); t.status = 'blocked';
        narr = `${t.name} needs ${op.rs.join(' + ')} together; ${t.want.join(', ')} busy → waits holding NOTHING.`;
      }
    } else if (op.k === 'work') {
      t.pc++; narr = `${t.name} holds ${t.held.join(' + ')} and does its critical-section work.`;
    } else {
      const had = t.held.join(', ');
      release(t); t.pc++; t.status = 'done';
      narr = `${t.name} releases ${had} and finishes.`;
      for (const o of th) if (o.status === 'blocked') o.status = 'ready';
    }
    const cyc = findCycle(th, holders);
    const live = th.filter((x) => x.status !== 'done');
    const stuck = cyc.length > 0 && cyc.every((nm) => { const x = th.find((y) => y.name === nm)!; const op2 = progs[th.indexOf(x)][x.pc]; return x.status === 'blocked' && op2 && op2.k !== 'try'; });
    if (stuck) {
      snap(`${narr} DEADLOCK: wait-for cycle ${[...cyc, cyc[0]].join(' → ')}. Every thread in the cycle holds a lock and waits forever.`, turn, cyc, true);
      break;
    }
    snap(narr, turn, cyc);
    if (!live.length) { snap('All threads finished. No deadlock.', -1, [], false, true); break; }
  }
  return frames;
}

/* --------------------------- wait-for / resource-allocation graph --------- */
function Graph({ f, n }: { f: Frame; n: number }) {
  const names = n === 2 ? ['T1', 'R1', 'T2', 'R2'] : ['T1', 'R2', 'T2', 'R3', 'T3', 'R1'];
  const W = 300, H = 210, cx = W / 2, cy = H / 2, rad = n === 2 ? 72 : 80;
  const pos: Record<string, [number, number]> = {};
  names.forEach((nm, k) => { const a = -Math.PI / 2 + (k * 2 * Math.PI) / names.length - (n === 2 ? Math.PI / 4 : 0); pos[nm] = [cx + rad * 1.35 * Math.cos(a), cy + rad * Math.sin(a)]; });
  const edges: { a: string; b: string; kind: 'hold' | 'want'; hot: boolean }[] = [];
  const inCyc = (t: string) => f.cycle.includes(t);
  for (const t of f.th) {
    for (const r of t.held) if (pos[r]) edges.push({ a: r, b: t.name, kind: 'hold', hot: inCyc(t.name) && f.th.some((o) => inCyc(o.name) && o.want.includes(r)) });
    for (const r of t.want) if (pos[r]) edges.push({ a: t.name, b: r, kind: 'want', hot: inCyc(t.name) });
  }
  const shorten = (a: [number, number], b: [number, number], d = 22): [number, number, number, number] => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return [a[0] + (dx / L) * d, a[1] + (dy / L) * d, b[0] - (dx / L) * d, b[1] - (dy / L) * d];
  };
  return (
    <svg class="deadlock-sim-graph" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Resource allocation graph${f.deadlock ? ' with a cycle' : ''}`}>
      <defs>
        <marker id="deadlock-sim-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah" /></marker>
        <marker id="deadlock-sim-arr-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ah hot" /></marker>
      </defs>
      {edges.map((e, k) => {
        const [x1, y1, x2, y2] = shorten(pos[e.a], pos[e.b]);
        return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} class={`e ${e.kind}${e.hot && f.deadlock ? ' hot' : ''}`} marker-end={`url(#deadlock-sim-arr${e.hot && f.deadlock ? '-hot' : ''})`} />;
      })}
      {names.map((nm) => {
        const [x, y] = pos[nm];
        const isT = nm.startsWith('T');
        const t = f.th.find((q) => q.name === nm);
        return (
          <g key={nm} class={`v ${isT ? 'thread' : 'res'}${isT && t ? ` st-${t.status}` : ''}${f.deadlock && f.cycle.includes(nm) ? ' hot' : ''}`}>
            {isT ? <circle cx={x} cy={y} r={19} /> : <rect x={x - 18} y={y - 15} width={36} height={30} rx={5} />}
            <text x={x} y={y + 4} text-anchor="middle">{nm}</text>
          </g>
        );
      })}
    </svg>
  );
}

/* ----------------------------------------------------------- banker's ---- */
const RES = ['A', 'B', 'C'];
const SAFE = { alloc: [[0, 1, 0], [2, 0, 0], [2, 1, 1]], max: [[7, 5, 3], [3, 2, 2], [2, 2, 2]], avail: [3, 3, 2] };
const UNSAFE = { alloc: [[0, 1, 0], [2, 0, 0], [3, 0, 2]], max: [[7, 5, 3], [3, 2, 2], [9, 0, 2]], avail: [3, 3, 2] };
function banker(alloc: number[][], max: number[][], avail: number[]) {
  const need = max.map((row, i) => row.map((m, j) => m - alloc[i][j]));
  if (need.some((r) => r.some((x) => x < 0))) return { need, error: 'Allocation exceeds Max for some process — invalid state.', trace: [] as string[], seq: [] as number[], safe: false };
  const work = [...avail];
  const finish = alloc.map(() => false);
  const seq: number[] = [];
  const trace: string[] = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < alloc.length; i++) {
      if (finish[i]) continue;
      if (need[i].every((x, j) => x <= work[j])) {
        trace.push(`P${i}: Need [${need[i].join(',')}] ≤ Work [${work.join(',')}] → runs, releases [${alloc[i].join(',')}] → Work [${work.map((w, j) => w + alloc[i][j]).join(',')}]`);
        alloc[i].forEach((a, j) => (work[j] += a));
        finish[i] = true; seq.push(i); progress = true;
      }
    }
  }
  const safe = finish.every(Boolean);
  if (!safe) trace.push(`No remaining process has Need ≤ Work [${work.join(',')}] → stuck: ${finish.map((f, i) => (f ? '' : `P${i}`)).filter(Boolean).join(', ')}`);
  return { need, error: '', trace, seq, safe };
}

function Banker() {
  const [st, setSt] = useState(() => JSON.parse(JSON.stringify(SAFE)) as typeof SAFE);
  const res = useMemo(() => banker(st.alloc.map((r) => [...r]), st.max, st.avail), [st]);
  const set = (path: 'alloc' | 'max' | 'avail', i: number, j: number, v: string) => {
    const n = Math.max(0, Math.min(20, parseInt(v, 10) || 0));
    const c = JSON.parse(JSON.stringify(st));
    if (path === 'avail') c.avail[j] = n; else c[path][i][j] = n;
    setSt(c);
  };
  const cell = (path: 'alloc' | 'max', i: number, j: number) => (
    <input type="number" min={0} max={20} inputMode="numeric" value={st[path][i][j]} aria-label={`${path === 'alloc' ? 'Allocation' : 'Max'} P${i} ${RES[j]}`} onInput={(e) => set(path, i, j, (e.target as HTMLInputElement).value)} />
  );
  return (
    <div class="deadlock-sim-banker">
      <h4>Banker's algorithm — is this state safe?</h4>
      <div class="presets">
        <button type="button" onClick={() => setSt(JSON.parse(JSON.stringify(SAFE)))}>Load safe example</button>
        <button type="button" onClick={() => setSt(JSON.parse(JSON.stringify(UNSAFE)))}>Load unsafe example</button>
      </div>
      <div class="tblwrap">
        <table>
          <thead>
            <tr><th rowSpan={2}></th><th colSpan={3}>Allocation</th><th colSpan={3}>Max</th><th colSpan={3}>Need = Max − Alloc</th></tr>
            <tr>{[0, 1, 2].map((g) => RES.map((r) => <th key={`${g}${r}`}>{r}</th>))}</tr>
          </thead>
          <tbody>
            {st.alloc.map((_, i) => (
              <tr key={i}>
                <th>P{i}</th>
                {RES.map((_, j) => <td key={`a${j}`}>{cell('alloc', i, j)}</td>)}
                {RES.map((_, j) => <td key={`m${j}`}>{cell('max', i, j)}</td>)}
                {RES.map((_, j) => <td key={`n${j}`} class={res.need[i][j] < 0 ? 'neg' : 'need'}>{res.need[i][j]}</td>)}
              </tr>
            ))}
            <tr class="avail">
              <th>Available</th>
              {RES.map((_, j) => <td key={j}><input type="number" min={0} max={20} inputMode="numeric" value={st.avail[j]} aria-label={`Available ${RES[j]}`} onInput={(e) => set('avail', 0, j, (e.target as HTMLInputElement).value)} /></td>)}
              <td colSpan={6}></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class={`verdict ${res.error ? 'bad' : res.safe ? 'ok' : 'bad'}`} aria-live="polite">
        {res.error ? res.error : res.safe ? `SAFE — safe sequence ⟨${res.seq.map((i) => 'P' + i).join(', ')}⟩` : 'UNSAFE — no order lets every process finish (deadlock possible; the OS would refuse this allocation)'}
      </div>
      <ol class="trace">{res.trace.map((t, k) => <li key={k}>{t}</li>)}</ol>
    </div>
  );
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (m) setR(m.matches); }, []);
  return r;
}

export default function DeadlockSim() {
  const [n, setN] = useState(2);
  const [cond, setCond] = useState<Record<CondId, boolean>>({ me: true, hw: true, np: true, cw: true });
  const frames = useMemo(() => simulate(n, cond), [n, cond]);
  const progs = useMemo(() => programs(n, cond), [n, cond]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= frames.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, frames.length - 1)), (reduced ? 700 : 1200) / speed);
    return () => clearTimeout(t);
  }, [playing, i, frames, speed, reduced]);
  const f = frames[Math.min(i, frames.length - 1)];
  const last = frames[frames.length - 1];
  const broken = CONDS.filter((c) => !cond[c.id]);

  return (
    <section class="deadlock-sim" aria-label="Deadlock simulator">
      <div class="deadlock-sim-top">
        <div class="seg" role="group" aria-label="Threads">
          {[2, 3].map((k) => <button type="button" key={k} aria-pressed={n === k} class={n === k ? 'on' : ''} onClick={() => setN(k)}>{k} threads</button>)}
        </div>
        <span class={`outcome ${last.deadlock ? 'bad' : 'ok'}`}>Outcome of this run: {last.deadlock ? 'DEADLOCK' : 'completes'}</span>
      </div>
      <fieldset class="deadlock-sim-conds">
        <legend>Coffman conditions (all four needed for deadlock) — untick one to break it</legend>
        {CONDS.map((c) => (
          <label key={c.id} class={cond[c.id] ? '' : 'off'}>
            <input type="checkbox" checked={cond[c.id]} onChange={(e) => setCond({ ...cond, [c.id]: (e.target as HTMLInputElement).checked })} />
            <span><b>{c.name}</b>{!cond[c.id] && <small> — broken: {c.off}</small>}</span>
          </label>
        ))}
      </fieldset>
      {broken.length === 0 && <p class="deadlock-sim-hint">Classic bug: T1 locks R1 then R2, T2 locks R2 then R1. Play to watch them deadlock.</p>}

      <div class="deadlock-sim-main">
        <div class="deadlock-sim-threads">
          {progs.map((ops, k) => {
            const t = f.th[k];
            return (
              <div key={k} class={`thr st-${t.status}${f.turn === k ? ' turn' : ''}${f.deadlock && f.cycle.includes(t.name) ? ' hot' : ''}`}>
                <div class="th"><b>{t.name}</b> <small>{t.status}{t.held.length ? ` · holds ${t.held.join(',')}` : ''}{t.want.length ? ` · wants ${t.want.join(',')}` : ''}</small></div>
                <ol>{ops.map((op, j) => <li key={j} class={j === t.pc && t.status !== 'done' ? 'pc' : j < t.pc ? 'past' : ''}><code>{opText(op, !cond.me)}</code></li>)}</ol>
              </div>
            );
          })}
        </div>
        <div class="deadlock-sim-gwrap">
          <Graph f={f} n={n} />
          <p class="legend"><span class="l hold" /> resource → thread: holds &nbsp; <span class="l want" /> thread → resource: waits for</p>
        </div>
      </div>

      <div class="deadlock-sim-ctrl">
        <button type="button" aria-label="Step back" disabled={i === 0} onClick={() => { setPlaying(false); setI(Math.max(0, i - 1)); }}>◀</button>
        <button type="button" class="primary" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying(!playing); }}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" aria-label="Step forward" disabled={i >= frames.length - 1} onClick={() => { setPlaying(false); setI(Math.min(frames.length - 1, i + 1)); }}>▶</button>
        <button type="button" onClick={() => { setPlaying(false); setI(0); }}>↺ Reset</button>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
          <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select>
        <span class="count">{i + 1}/{frames.length}</span>
      </div>
      <p class={`deadlock-sim-narr${f.deadlock ? ' bad' : f.done ? ' ok' : ''}`} aria-live="polite">{f.narr}</p>

      <Banker />
    </section>
  );
}
