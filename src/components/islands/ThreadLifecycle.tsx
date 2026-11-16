import { useEffect, useRef, useState } from 'preact/hooks';
import './ThreadLifecycle.css';

/* ------------------------------------------------------------------ *
 * java.lang.Thread.State model. One thread of interest "t", plus an   *
 * "other" thread that can hold the monitor `lock`. Only legal         *
 * transitions are enabled; illegal ones explain why they cannot run.  *
 * ------------------------------------------------------------------ */

type St = 'NEW' | 'RUNNABLE' | 'BLOCKED' | 'WAITING' | 'TIMED_WAITING' | 'TERMINATED';
type Wk = null | 'sleep' | 'wait' | 'twait' | 'join' | 'tjoin' | 'monitor';
type S = { st: St; tLock: boolean; oLock: boolean; intr: boolean; wk: Wk };
type Res =
  | { ok: true; next: S; call: string; why: string; exc?: string }
  | { ok: false; reason: string };
type Ev = {
  id: string;
  label: string;
  group: 'own' | 'env';
  call: string;
  run: (s: S) => Res;
};
type Entry = { n: number; call: string; from: St; to: St; exc?: string; edge: string };

const INIT: S = { st: 'NEW', tLock: false, oLock: false, intr: false, wk: null };

const notRunning = (s: S, what: string) =>
  s.st === 'NEW'
    ? `t has not been started, so no code is running in it and it cannot ${what}.`
    : s.st === 'TERMINATED'
      ? `t is TERMINATED: run() has finished, so it cannot ${what}.`
      : `t is ${s.st}: it is not executing code, so it cannot ${what}.`;

/** Wake-up from wait()/timed wait(): the thread must re-acquire the monitor first. */
const reacquire = (s: S, extra: Partial<S> = {}): S =>
  s.oLock
    ? { ...s, ...extra, st: 'BLOCKED', wk: 'monitor', tLock: false }
    : { ...s, ...extra, st: 'RUNNABLE', wk: null, tLock: true };
const runnable = (s: S, extra: Partial<S> = {}): S => ({ ...s, ...extra, st: 'RUNNABLE', wk: null });

const interrupted = (s: S, call: string, what: string): Res => ({
  ok: true, next: { ...s, intr: false }, call, exc: 'InterruptedException',
  why: `The interrupt flag was already set, so ${what} throws InterruptedException immediately and clears the flag. t stays RUNNABLE.`,
});

const EVENTS: Ev[] = [
  {
    id: 'start', label: 't.start()', group: 'own', call: 't.start()',
    run: (s) => s.st === 'NEW'
      ? { ok: true, call: 't.start()', next: runnable(s), why: 'start() creates a new thread of execution, which then calls run(). t is RUNNABLE: ready to receive CPU time or already executing. Java has no separate RUNNING state.' }
      : { ok: false, reason: 'A Thread object can be started only once. A second start() throws IllegalThreadStateException, even after the thread has terminated.' },
  },
  {
    id: 'sleep', label: 'Thread.sleep(500)', group: 'own', call: 'Thread.sleep(500)',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'call sleep()') };
      if (s.intr) return interrupted(s, 'Thread.sleep(500)', 'sleep()');
      return { ok: true, call: 'Thread.sleep(500)', next: { ...s, st: 'TIMED_WAITING', wk: 'sleep' },
        why: `sleep(ms) pauses the current thread for a bounded interval: TIMED_WAITING.${s.tLock ? ' It does NOT release the monitor, so t still holds the lock.' : ' It does not release any monitors it holds.'}` };
    },
  },
  {
    id: 'wait', label: 'lock.wait()', group: 'own', call: 'lock.wait()',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'call wait()') };
      if (!s.tLock) return { ok: false, reason: 'wait() must be called while holding the object\'s monitor, i.e. inside synchronized (lock). Otherwise it throws IllegalMonitorStateException. Enter synchronized first.' };
      if (s.intr) return interrupted(s, 'lock.wait()', 'wait()');
      return { ok: true, call: 'lock.wait()', next: { ...s, st: 'WAITING', wk: 'wait', tLock: false },
        why: 'wait() releases the monitor and waits indefinitely for another thread\'s action (notify): WAITING.' };
    },
  },
  {
    id: 'wait-ms', label: 'lock.wait(500)', group: 'own', call: 'lock.wait(500)',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'call wait(ms)') };
      if (!s.tLock) return { ok: false, reason: 'wait(ms) needs the monitor too: call it inside synchronized (lock), else IllegalMonitorStateException.' };
      if (s.intr) return interrupted(s, 'lock.wait(500)', 'wait(ms)');
      return { ok: true, call: 'lock.wait(500)', next: { ...s, st: 'TIMED_WAITING', wk: 'twait', tLock: false },
        why: 'A timed wait releases the monitor and waits with a time limit: TIMED_WAITING.' };
    },
  },
  {
    id: 'join', label: 'other.join()', group: 'own', call: 'other.join()',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'call join()') };
      if (s.intr) return interrupted(s, 'other.join()', 'join()');
      return { ok: true, call: 'other.join()', next: { ...s, st: 'WAITING', wk: 'join' },
        why: 'join() makes the calling thread wait until the target thread terminates: WAITING. Monitors t holds are not released.' };
    },
  },
  {
    id: 'join-ms', label: 'other.join(500)', group: 'own', call: 'other.join(500)',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'call join(ms)') };
      if (s.intr) return interrupted(s, 'other.join(500)', 'join(ms)');
      return { ok: true, call: 'other.join(500)', next: { ...s, st: 'TIMED_WAITING', wk: 'tjoin' },
        why: 'A timed join waits for the target to end or for the timeout, whichever comes first: TIMED_WAITING.' };
    },
  },
  {
    id: 'enter', label: 'synchronized (lock) {', group: 'own', call: 'synchronized (lock) {',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'enter a synchronized block') };
      if (s.tLock) return { ok: false, reason: 't already holds the lock (this model shows a single level; a real monitor is reentrant).' };
      if (s.oLock) return { ok: true, call: 'synchronized (lock) {', next: { ...s, st: 'BLOCKED', wk: 'monitor' },
        why: 'The monitor is held by another thread. Waiting to acquire an intrinsic monitor is exactly BLOCKED. (Contrast with WAITING, which is waiting for another thread\'s action.)' };
      return { ok: true, call: 'synchronized (lock) {', next: { ...s, tLock: true },
        why: 'The monitor was free, so t acquires it and carries on. State stays RUNNABLE.' };
    },
  },
  {
    id: 'exit', label: '} end synchronized', group: 'own', call: '} // end synchronized',
    run: (s) => {
      if (s.st !== 'RUNNABLE') return { ok: false, reason: notRunning(s, 'leave a synchronized block') };
      if (!s.tLock) return { ok: false, reason: 't does not hold the lock right now, so there is nothing to release.' };
      return { ok: true, call: '} // end synchronized', next: { ...s, tLock: false }, why: 'The monitor is released. State stays RUNNABLE.' };
    },
  },
  {
    id: 'end', label: 'run() ends', group: 'own', call: 'run() returns',
    run: (s) => s.st === 'RUNNABLE'
      ? { ok: true, call: 'run() returns', next: { ...s, st: 'TERMINATED', wk: null, tLock: false }, why: 'run() finished normally: TERMINATED. This is the terminal state; the Thread object cannot be started again.' }
      : { ok: false, reason: notRunning(s, 'finish run()') },
  },
  {
    id: 'throw', label: 'run() throws', group: 'own', call: 'run() throws RuntimeException',
    run: (s) => s.st === 'RUNNABLE'
      ? { ok: true, call: 'run() throws RuntimeException', next: { ...s, st: 'TERMINATED', wk: null, tLock: false }, exc: 'RuntimeException (uncaught)', why: 'run() exited abruptly with an uncaught exception. The thread still ends up TERMINATED.' }
      : { ok: false, reason: notRunning(s, 'throw out of run()') },
  },
  {
    id: 'o-enter', label: 'other: enters synchronized', group: 'env', call: 'other: synchronized (lock) {',
    run: (s) => {
      if (s.oLock) return { ok: false, reason: 'The other thread already holds the lock.' };
      if (s.tLock) return { ok: false, reason: 't holds the lock, so the other thread would itself be BLOCKED (not modelled). Release it first.' };
      return { ok: true, call: 'other: synchronized (lock) {', next: { ...s, oLock: true }, why: 'The other thread now owns the monitor of lock. t\'s state is unchanged for now.' };
    },
  },
  {
    id: 'o-exit', label: 'other: lock released', group: 'env', call: 'other: } // lock released',
    run: (s) => {
      if (!s.oLock) return { ok: false, reason: 'The other thread does not hold the lock, so nothing is released.' };
      if (s.st === 'BLOCKED') return { ok: true, call: 'other: } // lock released', next: { ...s, oLock: false, st: 'RUNNABLE', wk: null, tLock: true },
        why: 'The monitor was released, so the blocked thread acquires it and moves back to RUNNABLE.' };
      return { ok: true, call: 'other: } // lock released', next: { ...s, oLock: false }, why: 'The other thread leaves synchronized and releases the monitor.' };
    },
  },
  {
    id: 'notify', label: 'other: lock.notify()', group: 'env', call: 'lock.notify()',
    run: (s) => {
      if (s.wk !== 'wait' && s.wk !== 'twait') return { ok: false, reason: `Nothing is waiting on this monitor (t is ${s.st}). notify() only wakes a thread inside wait(); it does nothing for sleep(), join() or BLOCKED.` };
      if (!s.oLock) return { ok: false, reason: 'notify() must be called while holding the monitor, otherwise IllegalMonitorStateException. Let the other thread enter synchronized first.' };
      return { ok: true, call: 'lock.notify()', next: reacquire(s),
        why: 'The waiting thread is woken, but wait() cannot return until it owns the monitor again. The notifier still holds it, so t goes WAITING to BLOCKED. It becomes RUNNABLE once the lock is released.' };
    },
  },
  {
    id: 'elapse', label: 'time elapses (timeout)', group: 'env', call: 'timeout expires',
    run: (s) => {
      if (s.st !== 'TIMED_WAITING') return { ok: false, reason: `Only a TIMED_WAITING thread has a timeout running (t is ${s.st}).` };
      if (s.wk === 'twait') return { ok: true, call: 'timeout expires', next: reacquire(s), why: s.oLock ? 'The wait timed out, but t must re-acquire the monitor first and the other thread holds it: BLOCKED.' : 'The wait timed out and the monitor was free: back to RUNNABLE.' };
      return { ok: true, call: 'timeout expires', next: runnable(s), why: 'The time limit passed, so t is eligible for CPU time again: RUNNABLE.' };
    },
  },
  {
    id: 'target-ends', label: 'other thread terminates', group: 'env', call: 'other thread terminates',
    run: (s) => (s.wk === 'join' || s.wk === 'tjoin')
      ? { ok: true, call: 'other thread terminates', next: runnable(s), why: 'The thread being joined has terminated, so join() returns and t is RUNNABLE again.' }
      : { ok: false, reason: `No join() is in progress (t is ${s.st}).` },
  },
  {
    id: 'interrupt', label: 't.interrupt()', group: 'env', call: 't.interrupt()',
    run: (s) => {
      if (s.st === 'NEW' || s.st === 'TERMINATED') return { ok: false, reason: `t is ${s.st}, not alive: interrupting it has no effect.` };
      if (s.st === 'RUNNABLE') return { ok: true, call: 't.interrupt()', next: { ...s, intr: true }, why: 'interrupt() only sets the interrupt flag. A running thread must check it (or hit a blocking call that throws InterruptedException). State stays RUNNABLE.' };
      if (s.st === 'BLOCKED') return { ok: true, call: 't.interrupt()', next: { ...s, intr: true }, why: 'Waiting for a monitor is not interruptible: the flag is set but t stays BLOCKED.' };
      const next = s.wk === 'wait' || s.wk === 'twait' ? reacquire(s, { intr: false }) : runnable(s, { intr: false });
      return { ok: true, call: 't.interrupt()', next, exc: 'InterruptedException',
        why: `The blocking call throws InterruptedException and the flag is cleared.${next.st === 'BLOCKED' ? ' t must re-acquire the monitor first, which the other thread holds: BLOCKED.' : ' t is RUNNABLE again.'}` };
    },
  },
];
const EV: Record<string, Ev> = Object.fromEntries(EVENTS.map((e) => [e.id, e]));

const SCENARIOS: { name: string; steps: string[] }[] = [
  { name: 'start, sleep, finish', steps: ['start', 'sleep', 'elapse', 'end'] },
  { name: 'wait / notify (the BLOCKED hop)', steps: ['start', 'enter', 'wait', 'o-enter', 'notify', 'o-exit', 'exit', 'end'] },
  { name: 'lock contention', steps: ['start', 'o-enter', 'enter', 'o-exit', 'exit', 'end'] },
  { name: 'join', steps: ['start', 'join', 'target-ends', 'end'] },
  { name: 'interrupt a sleeping thread', steps: ['start', 'sleep', 'interrupt', 'end'] },
];

/* ----------------------------- diagram ----------------------------- */
const NODES: Record<St, { x: number; y: number; w: number }> = {
  NEW: { x: 10, y: 150, w: 120 },
  RUNNABLE: { x: 245, y: 150, w: 150 },
  TERMINATED: { x: 510, y: 150, w: 120 },
  BLOCKED: { x: 245, y: 8, w: 150 },
  WAITING: { x: 15, y: 282, w: 150 },
  TIMED_WAITING: { x: 475, y: 282, w: 150 },
};
type EdgeDef = { key: string; d: string; lab: { x: number; y: number; anchor: 'start' | 'end' | 'middle'; lines: string[] } };
const EDGES: EdgeDef[] = [
  { key: 'NEW>RUNNABLE', d: 'M130 172 L243 172', lab: { x: 187, y: 164, anchor: 'middle', lines: ['start()'] } },
  { key: 'RUNNABLE>TERMINATED', d: 'M395 172 L508 172', lab: { x: 452, y: 164, anchor: 'middle', lines: ['run() ends'] } },
  { key: 'RUNNABLE>BLOCKED', d: 'M300 150 L300 56', lab: { x: 294, y: 100, anchor: 'end', lines: ['lock held', 'by other'] } },
  { key: 'BLOCKED>RUNNABLE', d: 'M345 56 L345 148', lab: { x: 351, y: 100, anchor: 'start', lines: ['lock', 'acquired'] } },
  { key: 'RUNNABLE>WAITING', d: 'M262 196 L115 280', lab: { x: 150, y: 232, anchor: 'end', lines: ['wait()', 'join()'] } },
  { key: 'WAITING>RUNNABLE', d: 'M150 280 L290 196', lab: { x: 232, y: 252, anchor: 'start', lines: ['notify, join ends,', 'interrupt'] } },
  { key: 'RUNNABLE>TIMED_WAITING', d: 'M378 196 L525 280', lab: { x: 490, y: 232, anchor: 'start', lines: ['sleep(ms)', 'wait(ms), join(ms)'] } },
  { key: 'TIMED_WAITING>RUNNABLE', d: 'M490 280 L350 196', lab: { x: 408, y: 252, anchor: 'end', lines: ['timeout, notify,', 'interrupt'] } },
];

const prefersReduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

type Snap = { s: S; log: Entry[]; text: string; edge: string | null };
const START: Snap = { s: INIT, log: [], edge: null, text: 'A Thread object was just created with new Thread(...). It is NEW: it exists, but start() has not been called.' };

export default function ThreadLifecycle() {
  const [snap, setSnap] = useState<Snap>(START);
  const [past, setPast] = useState<Snap[]>([]);
  const [scn, setScn] = useState(0);
  const [pos, setPos] = useState(0); // next scenario step
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [blocked, setBlocked] = useState<string | null>(null);
  const live = useRef(snap);
  live.current = snap;

  const steps = SCENARIOS[scn].steps;

  const apply = (id: string, fromScenario = false) => {
    const cur = live.current;
    const r = EV[id].run(cur.s);
    if (!r.ok) { setBlocked(`${EV[id].label}: ${r.reason}`); return false; }
    setBlocked(null);
    const n = cur.log.length + 1;
    const from = cur.s.st, to = r.next.st;
    const edge = from !== to ? `${from}>${to}` : '';
    const text = `${r.call}${r.exc ? ` throws ${r.exc}` : ''}: ${from === to ? `state stays ${to}` : `${from} to ${to}`}. ${r.why}`;
    const next: Snap = { s: r.next, edge, text, log: [...cur.log, { n, call: r.call, from, to, exc: r.exc, edge }].slice(-60) };
    setPast((p) => [...p.slice(-60), cur]);
    setSnap(next);
    if (!fromScenario) { setPlaying(false); setPos(0); }
    return true;
  };
  const undo = () => {
    setPast((p) => {
      if (!p.length) return p;
      setSnap(p[p.length - 1]);
      return p.slice(0, -1);
    });
    setPlaying(false); setBlocked(null);
  };
  const reset = () => { setSnap(START); setPast([]); setPos(0); setPlaying(false); setBlocked(null); };

  const stepScn = () => {
    if (pos >= steps.length) return;
    setPlaying(false);
    if (pos === 0 && snap.log.length) { setSnap(START); live.current = START; setPast([]); }
    if (apply(steps[pos], true)) setPos(pos + 1);
  };
  useEffect(() => {
    if (!playing) return;
    if (pos >= steps.length) { setPlaying(false); return; }
    const t = setTimeout(() => {
      if (pos === 0 && live.current.log.length) { live.current = START; setSnap(START); setPast([]); }
      if (apply(steps[pos], true)) setPos(pos + 1); else setPlaying(false);
    }, 1500 / speed);
    return () => clearTimeout(t);
  }, [playing, pos, speed, scn]);
  const playToggle = () => {
    if (playing) { setPlaying(false); return; }
    if (prefersReduced()) {
      // no timed animation: run the whole scenario instantly
      let cur: Snap = START; const past2: Snap[] = [];
      for (const id of steps) {
        const r = EV[id].run(cur.s);
        if (!r.ok) break;
        const from = cur.s.st, to = r.next.st;
        const edge = from !== to ? `${from}>${to}` : '';
        past2.push(cur);
        cur = { s: r.next, edge, text: `${r.call}: ${from} to ${to}. ${r.why}`, log: [...cur.log, { n: cur.log.length + 1, call: r.call, from, to, exc: r.exc, edge }] };
      }
      setSnap(cur); setPast(past2); setPos(steps.length); setBlocked(null);
      return;
    }
    if (pos >= steps.length) setPos(0);
    setPlaying(true);
  };

  const s = snap.s;
  const lockOwner = s.tLock ? 't (this thread)' : s.oLock ? 'the other thread' : 'nobody (free)';

  const evButton = (e: Ev) => {
    const r = e.run(s);
    const ok = r.ok;
    const tip = r.ok ? `Valid: ${s.st} to ${r.next.st}${r.exc ? ` (throws ${r.exc})` : ''}` : r.reason;
    return (
      <button
        type="button" key={e.id}
        class={`thread-lifecycle-ev ${ok ? '' : 'is-off'}`}
        aria-disabled={ok ? undefined : 'true'}
        title={tip}
        aria-label={`${e.label}. ${ok ? tip : `Not allowed now. ${r.reason}`}`}
        onClick={() => apply(e.id)}
      >
        <code>{e.label}</code>
        {ok && <span class="to" aria-hidden="true">{r.next.st === s.st ? 'no state change' : `→ ${r.next.st}`}</span>}
      </button>
    );
  };

  return (
    <div class="thread-lifecycle">
      <div class="thread-lifecycle-top">
        <div class="thread-lifecycle-now">
          <span class={`thread-lifecycle-pill st-${s.st}`}>{s.st}</span>
          <code class="thread-lifecycle-get">t.getState() → Thread.State.{s.st}</code>
        </div>
        <ul class="thread-lifecycle-facts" aria-label="Thread facts">
          <li>Caused by: <code>{snap.log.length ? snap.log[snap.log.length - 1].call : 'new Thread(...)'}</code></li>
          <li>Monitor <code>lock</code>: <b>{lockOwner}</b></li>
          <li>Interrupt flag: <b>{s.intr ? 'set' : 'clear'}</b></li>
        </ul>
      </div>

      <div class="thread-lifecycle-diagram" role="img" aria-label={`Thread.State diagram. Current state ${s.st}.`}>
        <svg viewBox="0 0 640 336" width="100%" preserveAspectRatio="xMidYMid meet" focusable="false">
          <defs>
            <marker id="tl-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" class="tl-arrowhead" />
            </marker>
            <marker id="tl-arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" class="tl-arrowhead is-hot" />
            </marker>
          </defs>
          {EDGES.map((e) => {
            const hot = snap.edge === e.key;
            return (
              <g key={e.key} class={`tl-edge ${hot ? 'is-hot' : ''}`}>
                <path d={e.d} fill="none" marker-end={`url(#${hot ? 'tl-arrow-hot' : 'tl-arrow'})`} />
                <text x={e.lab.x} y={e.lab.y} text-anchor={e.lab.anchor}>
                  {e.lab.lines.map((l, i) => <tspan key={i} x={e.lab.x} dy={i === 0 ? 0 : 13}>{l}</tspan>)}
                </text>
              </g>
            );
          })}
          {(Object.keys(NODES) as St[]).map((k) => {
            const n = NODES[k];
            return (
              <g key={k} class={`tl-node st-${k} ${s.st === k ? 'is-now' : ''}`}>
                <rect x={n.x} y={n.y} width={n.w} height={44} rx={9} />
                <text x={n.x + n.w / 2} y={n.y + 27} text-anchor="middle">{k}</text>
              </g>
            );
          })}
        </svg>
      </div>

      <p class="thread-lifecycle-hop">
        Hidden edge: after notify() or a timeout on wait(), the thread must re-acquire the monitor first: WAITING or TIMED_WAITING, then BLOCKED, then RUNNABLE.
      </p>

      <div class="thread-lifecycle-events">
        <div>
          <h4>t's own calls</h4>
          <div class="thread-lifecycle-evgrid">{EVENTS.filter((e) => e.group === 'own').map(evButton)}</div>
        </div>
        <div>
          <h4>Other thread and the environment</h4>
          <div class="thread-lifecycle-evgrid">{EVENTS.filter((e) => e.group === 'env').map(evButton)}</div>
        </div>
      </div>

      {blocked && <div class="thread-lifecycle-why" role="alert"><b>Not allowed:</b> {blocked}</div>}
      <div class="thread-lifecycle-narration" aria-live="polite">{snap.text}</div>

      <div class="thread-lifecycle-controls" role="group" aria-label="Scenario and history controls">
        <label class="thread-lifecycle-scn">
          Guided scenario
          <select value={String(scn)} onChange={(e) => { setScn(Number((e.currentTarget as HTMLSelectElement).value)); setPos(0); setPlaying(false); }}>
            {SCENARIOS.map((x, i) => <option value={i} key={x.name}>{x.name}</option>)}
          </select>
        </label>
        <button type="button" class="is-primary" onClick={playToggle} aria-label={playing ? 'Pause scenario' : 'Play scenario'}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" onClick={stepScn} disabled={pos >= steps.length} aria-label="Step scenario">Step ▸</button>
        <button type="button" onClick={undo} disabled={!past.length}>◂ Undo</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="thread-lifecycle-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option>
          </select>
        </label>
        <span class="thread-lifecycle-count">scenario step {Math.min(pos, steps.length)}/{steps.length}</span>
      </div>

      <div class="thread-lifecycle-log">
        <h4>History</h4>
        {snap.log.length === 0 ? <p class="muted">No transitions yet.</p> : (
          <ol>
            {snap.log.map((l) => (
              <li key={l.n}>
                <code>{l.call}</code>
                <span class="arrow">{l.from === l.to ? ` stays ${l.to}` : ` ${l.from} → ${l.to}`}</span>
                {l.exc && <em> throws {l.exc}</em>}
              </li>
            ))}
          </ol>
        )}
      </div>
      <p class="thread-lifecycle-note">
        Simplified: one thread t plus one other thread and a single monitor. LockSupport.park() (WAITING) and reentrant locks are not modelled. getState() is only a momentary snapshot.
      </p>
    </div>
  );
}
