import { useEffect, useMemo, useState } from 'preact/hooks';
import './GcGenerations.css';

/* ------------------------------------------------------------------ *
 * Generational heap (HotSpot terms): Eden + S0/S1 (young), Old.       *
 * Every action is turned into a list of frames; the player walks them *
 * (play / pause / step / skip) and narrates each one via aria-live.   *
 * ------------------------------------------------------------------ */

type Space = 'eden' | 's0' | 's1' | 'old' | 'oldTo';
type Algo = 'sweep' | 'compact' | 'copy';

type Obj = {
  id: number;
  size: number; // cells
  space: Space;
  pos: number; // first cell inside its space
  age: number; // minor GCs survived
  live: boolean; // still referenced from a GC root?
  mark: boolean; // marked reachable during the current GC
};
type World = {
  objs: Obj[];
  next: number;
  from: 's0' | 's1'; // survivor space that currently holds survivors
  minor: number;
  full: number;
  pauseMs: number;
  lastPause: number | null;
  promoted: number;
  oom: boolean;
};
type Frame = {
  w: World;
  text: string;
  stw: boolean;
  stages?: string[];
  stage?: number;
  hl: number[];
};

const EDEN = 8;
const SURV = 4;
const OLD = 12;
const BIG = 4;
const CAP: Record<Space, number> = { eden: EDEN, s0: SURV, s1: SURV, old: OLD, oldTo: OLD };

const ALGOS: Record<Algo, { name: string; how: string; strength: string; weakness: string }> = {
  sweep: {
    name: 'Mark-and-Sweep',
    how: 'Mark all reachable objects, then sweep (free) the unreachable ones in place.',
    strength: 'Simple; no object copying.',
    weakness: 'Free space becomes fragmented; pause scales with the live set.',
  },
  compact: {
    name: 'Mark-Sweep-Compact',
    how: 'Mark, sweep, then slide the live objects together.',
    strength: 'No fragmentation; fast bump allocation afterwards.',
    weakness: 'Extra moving cost; longer pauses.',
  },
  copy: {
    name: 'Copying',
    how: 'Split the space into from and to; copy live objects into the empty half, then swap.',
    strength: 'Very cheap when few objects survive; no fragmentation.',
    weakness: 'Wastes half the space; costly if many objects survive.',
  },
};

const initialWorld = (): World => ({
  objs: [], next: 1, from: 's0', minor: 0, full: 0, pauseMs: 0, lastPause: null, promoted: 0, oom: false,
});
const cw = (w: World): World => ({ ...w, objs: w.objs.map((o) => ({ ...o })) });
const inSp = (w: World, sp: Space) => w.objs.filter((o) => o.space === sp).sort((a, b) => a.pos - b.pos);
const used = (w: World, sp: Space) => inSp(w, sp).reduce((n, o) => n + o.size, 0);
const spName = (sp: Space) => ({ eden: 'Eden', s0: 'S0', s1: 'S1', old: 'Old', oldTo: 'Old to-space' }[sp]);

/** first-fit search for `size` contiguous free cells */
function findRun(w: World, sp: Space, size: number): number {
  const occ = Array(CAP[sp]).fill(false);
  for (const o of inSp(w, sp)) for (let k = 0; k < o.size; k++) occ[o.pos + k] = true;
  let run = 0;
  for (let i = 0; i < occ.length; i++) {
    run = occ[i] ? 0 : run + 1;
    if (run >= size) return i - size + 1;
  }
  return -1;
}
function freeInfo(w: World, sp: Space) {
  const occ = Array(CAP[sp]).fill(false);
  for (const o of inSp(w, sp)) for (let k = 0; k < o.size; k++) occ[o.pos + k] = true;
  let best = 0, run = 0, free = 0;
  for (const x of occ) { if (x) run = 0; else { run++; free++; best = Math.max(best, run); } }
  return { free, best };
}
const repack = (w: World, sp: Space) => { let p = 0; for (const o of inSp(w, sp)) { o.pos = p; p += o.size; } };

/* ------------------------------ Minor GC ------------------------------ */
/** Returns false (and aborts) when a survivor cannot be promoted: no contiguous run in Old. */
function minorInto(w: World, th: number, out: Frame[]): boolean {
  const from = w.from;
  const to: Space = from === 's0' ? 's1' : 's0';
  const stages = ['Mark', 'Copy survivors', 'Swap & clear'];
  const F = (text: string, stage: number, stw = true, hl: number[] = []) =>
    out.push({ w: cw(w), text, stw, stages, stage, hl });
  const young = w.objs
    .filter((o) => o.space === 'eden' || o.space === from)
    .sort((a, b) => (a.space === b.space ? a.pos - b.pos : a.space === 'eden' ? -1 : 1));
  young.forEach((o) => { o.mark = o.live; });
  const live = young.filter((o) => o.live);
  const dead = young.length - live.length;
  F(`Minor GC. All application threads stop (stop-the-world). Mark: tracing from the GC roots finds ${live.length} live and ${dead} garbage object(s) in the young generation. Garbage is never visited.`, 0, true, live.map((o) => o.id));

  let copiedCells = 0, promoted = 0;
  for (const o of live) {
    const src = spName(o.space);
    const age = o.age + 1;
    let dest: 'to' | 'old';
    let why = '';
    if (age >= th) { dest = 'old'; why = `age ${age} reached the tenuring threshold (${th})`; }
    else if (used(w, to) + o.size <= SURV) { dest = 'to'; }
    else { dest = 'old'; why = `${spName(to)} has no room (survivor overflow), so it is promoted early`; }
    if (dest === 'to') {
      const pos = used(w, to);
      o.space = to; o.pos = pos; o.age = age; o.mark = false;
      copiedCells += o.size;
      F(`Copy o${o.id} from ${src} to ${spName(to)}. Its age counter goes ${age - 1} to ${age}.`, 1, true, [o.id]);
    } else {
      const i = findRun(w, 'old', o.size);
      if (i < 0) return false;
      o.space = 'old'; o.pos = i; o.age = age; o.mark = false;
      copiedCells += o.size; promoted++;
      F(`Promote o${o.id} from ${src} to the Old generation: ${why}.`, 1, true, [o.id]);
    }
  }
  w.objs = w.objs.filter((o) => !(o.space === 'eden' || o.space === from));
  w.from = to;
  F(`Eden and ${spName(from)} are now empty in one step (the ${dead} dead object(s) cost nothing to free). S0 and S1 swap roles: ${spName(to)} is the "from" space for the next cycle.`, 2);
  const ms = 1 + 2 * copiedCells;
  w.minor++; w.promoted += promoted; w.pauseMs += ms; w.lastPause = ms;
  F(`Minor GC #${w.minor} done. Pause about ${ms} ms (illustrative: cost follows the ${copiedCells} copied cell(s), not the garbage). Threads resume.`, 2, false);
  return true;
}

/* ------------------------------ Full GC ------------------------------ */
function fullInto(w: World, alg: Algo, out: Frame[]) {
  const stages =
    alg === 'sweep' ? ['Mark', 'Sweep'] : alg === 'compact' ? ['Mark', 'Sweep', 'Compact'] : ['Mark', 'Copy to to-space', 'Swap'];
  const F = (text: string, stage: number, stw = true, hl: number[] = []) =>
    out.push({ w: cw(w), text, stw, stages, stage, hl });
  w.objs.forEach((o) => { o.mark = o.live; });
  const live = w.objs.filter((o) => o.live);
  const dead = w.objs.filter((o) => !o.live);
  F(`Full GC: the whole heap is collected (Eden, survivors and Old). Stop-the-world. Mark: from the GC roots ${live.length} object(s) are reachable, ${dead.length} are garbage.`, 0, true, live.map((o) => o.id));

  let moved = 0;
  const youngSp: Space[] = ['eden', 's0', 's1'];
  const dropYoungDead = () => {
    w.objs = w.objs.filter((o) => o.live || !youngSp.includes(o.space));
    youngSp.forEach((s) => repack(w, s));
  };
  if (alg === 'copy') {
    dropYoungDead();
    F('Young garbage is freed and the young spaces are re-packed. Now the live Old objects are copied into the empty to-space. Dead Old objects are simply not copied.', 1);
    let p = 0;
    for (const o of inSp(w, 'old').filter((x) => x.live)) {
      o.space = 'oldTo'; o.pos = p; p += o.size; moved += o.size;
      F(`Copy o${o.id} into the to-space, packed with no gaps.`, 1, true, [o.id]);
    }
    w.objs = w.objs.filter((o) => o.space !== 'old');
    w.objs.forEach((o) => { if (o.space === 'oldTo') o.space = 'old'; });
    F('Swap: the to-space becomes Old and the whole old from-space is wiped at once. Cost: half of the Old area had to stay reserved.', 2);
  } else {
    const cells = dead.reduce((n, o) => n + o.size, 0);
    w.objs = w.objs.filter((o) => o.live);
    youngSp.forEach((s) => repack(w, s));
    const fi = freeInfo(w, 'old');
    F(`Sweep: ${dead.length} garbage object(s), ${cells} cell(s), reclaimed. Old now has ${fi.free} free cell(s); the largest contiguous run is ${fi.best}.${alg === 'sweep' ? ' Nothing was moved, so the free space stays fragmented.' : ''}`, 1);
    if (alg === 'compact') {
      let p = 0;
      for (const o of inSp(w, 'old')) {
        if (o.pos !== p) { o.pos = p; moved += o.size; F(`Compact: slide o${o.id} down to cell ${p}.`, 2, true, [o.id]); }
        p += o.size;
      }
      if (!moved) F('Compact: the live objects were already contiguous, nothing to move.', 2);
    }
  }
  w.objs.forEach((o) => { o.mark = false; });
  const liveCells = w.objs.reduce((n, o) => n + o.size, 0);
  const ms = 6 + 2 * liveCells + 3 * moved;
  w.full++; w.pauseMs += ms; w.lastPause = ms;
  const fi = freeInfo(w, 'old');
  F(`Full GC #${w.full} done. Pause about ${ms} ms (illustrative). Old free: ${fi.free} cell(s), largest contiguous run ${fi.best}. Threads resume.`, stages.length - 1, false);
}

/* --------------------------- orchestration --------------------------- */
function doMinor(w: World, th: number, alg: Algo, out: Frame[]) {
  const tmp: Frame[] = [];
  const t = cw(w);
  if (minorInto(t, th, tmp)) { out.push(...tmp); Object.assign(w, t); return; }
  out.push({ w: cw(w), stw: true, hl: [], text: 'A survivor must be promoted but Old has no contiguous run big enough (promotion failure). The JVM escalates to a Full GC.' });
  fullInto(w, alg, out);
  const tmp2: Frame[] = [];
  const t2 = cw(w);
  if (minorInto(t2, th, tmp2)) { out.push(...tmp2); Object.assign(w, t2); return; }
  w.oom = true;
  out.push({ w: cw(w), stw: false, hl: [], text: 'Still no room to promote: java.lang.OutOfMemoryError: Java heap space. Drop more references (click objects) or reset.' });
}

function allocate(w: World, big: boolean, th: number, alg: Algo, pretenure: boolean, out: Frame[]) {
  const size = big ? BIG : 1;
  const newObj = (space: Space, pos: number): Obj => ({ id: w.next++, size, space, pos, age: 0, live: true, mark: false });
  const push = (text: string, id?: number) => out.push({ w: cw(w), text, stw: false, hl: id ? [id] : [] });
  const oom = (where: string) => {
    w.oom = true;
    out.push({ w: cw(w), stw: false, hl: [], text: `${where}: java.lang.OutOfMemoryError: Java heap space. Allocation failed after GC. Drop references and run a GC, or reset.` });
  };
  if (big && pretenure) {
    let i = findRun(w, 'old', size);
    if (i < 0) {
      const fi = freeInfo(w, 'old');
      out.push({ w: cw(w), stw: true, hl: [], text: `Big object (${size} cells) goes straight to Old, but there is no contiguous run of ${size} (free ${fi.free}, largest run ${fi.best}). Allocation failure triggers a Full GC.` });
      fullInto(w, alg, out);
      i = findRun(w, 'old', size);
      if (i < 0) return oom('Old generation');
    }
    const o = newObj('old', i); w.objs.push(o);
    return push(`New big object o${o.id} allocated directly in Old (above the pretenure threshold), so it never bounces between survivor spaces.`, o.id);
  }
  if (EDEN - used(w, 'eden') < size) {
    out.push({ w: cw(w), stw: true, hl: [], text: `Eden has ${EDEN - used(w, 'eden')} free cell(s) but the new object needs ${size}. Allocation failure triggers a Minor GC.` });
    doMinor(w, th, alg, out);
    if (w.oom) return;
    if (EDEN - used(w, 'eden') < size) return oom('Eden');
  }
  const o = newObj('eden', used(w, 'eden')); w.objs.push(o);
  push(`new object o${o.id} placed in Eden by a pointer bump (normally inside a thread-private TLAB). Age 0.`, o.id);
}

/* ------------------------------- UI ------------------------------- */
const prefersReduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const START: Frame = {
  w: initialWorld(), stw: false, hl: [],
  text: 'Empty heap. Allocate some objects, click an object to drop its reference, then run a Minor or Full GC.',
};

export default function GcGenerations() {
  const [frames, setFrames] = useState<Frame[]>([START]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [th, setTh] = useState(3);
  const [alg, setAlg] = useState<Algo>('compact');
  const [pretenure, setPretenure] = useState(true);

  const last = frames.length - 1;
  const fr = frames[Math.min(idx, last)];
  const busy = idx < last;
  const w = fr.w;

  useEffect(() => {
    if (!playing) return;
    if (idx >= last) { setPlaying(false); return; }
    const t = setTimeout(() => setIdx((v) => Math.min(v + 1, last)), 950 / speed);
    return () => clearTimeout(t);
  }, [playing, idx, last, speed]);

  const run = (fn: (w: World, out: Frame[]) => void) => {
    const base = frames[last].w;
    const nw = cw(base); nw.oom = false;
    const out: Frame[] = [];
    fn(nw, out);
    if (!out.length) return;
    setFrames(out);
    if (prefersReduced()) { setIdx(out.length - 1); setPlaying(false); }
    else { setIdx(0); setPlaying(true); }
  };
  const drop = (id: number) => {
    if (busy) return;
    const nw = cw(frames[last].w); nw.oom = false;
    const o = nw.objs.find((x) => x.id === id);
    if (!o || !o.live) return;
    o.live = false;
    setFrames([{ w: nw, stw: false, hl: [], text: `o${id}: its last reference was dropped, so no GC root can reach it. It is garbage now, but it still occupies memory until a GC runs.` }]);
    setIdx(0); setPlaying(false);
  };
  const reset = () => { setFrames([START]); setIdx(0); setPlaying(false); };
  const step = () => { setPlaying(false); setIdx((v) => Math.min(v + 1, last)); };
  const skip = () => { setPlaying(false); setIdx(last); };
  const toggle = () => { if (playing) setPlaying(false); else if (busy) setPlaying(true); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(); }
  };

  const liveN = w.objs.filter((o) => o.live).length;
  const garbN = w.objs.length - liveN;
  const algo = ALGOS[alg];
  const fiOld = useMemo(() => freeInfo(w, 'old'), [w]);

  const Region = (sp: Space, label: string, extra = '') => {
    const cap = CAP[sp];
    const objs = inSp(w, sp);
    const isFrom = (sp === 's0' || sp === 's1') && w.from === sp;
    const role = sp === 's0' || sp === 's1' ? (isFrom ? 'from (survivors)' : 'to') : '';
    return (
      <section class={`gc-generations-space is-${sp} ${extra}`} aria-label={`${label} space`}>
        <h5>
          <span>{label}</span>
          {role && <em>{role}</em>}
          <b>{used(w, sp)}/{cap}</b>
        </h5>
        <div class="gc-generations-cells" style={{ '--n': cap }}>
          {Array.from({ length: cap }, (_, i) => <span class="gc-generations-cell" style={{ gridColumn: i + 1 }} key={i} />)}
          {objs.map((o) => {
            const state = o.live ? 'reachable (referenced from a GC root)' : 'garbage (unreachable)';
            const young = o.space !== 'old' && o.space !== 'oldTo';
            const cls = [
              'gc-generations-obj',
              o.live ? 'is-live' : 'is-dead',
              o.mark ? 'is-marked' : '',
              fr.hl.includes(o.id) ? 'is-hl' : '',
              o.size > 1 ? 'is-big' : '',
            ].join(' ');
            return (
              <button
                type="button" key={o.id} class={cls}
                style={{ gridColumn: `${o.pos + 1} / span ${o.size}`, '--age': young ? o.age : 0 }}
                disabled={!o.live || busy}
                onClick={() => drop(o.id)}
                title={`o${o.id}: ${state}${young ? `, age ${o.age}` : ''}${o.live ? '. Click to drop its reference.' : ''}`}
                aria-label={`Object ${o.id} in ${spName(o.space)}, ${o.size > 1 ? 'big, ' : ''}${young ? `age ${o.age}, ` : ''}${state}${o.live && !busy ? '. Activate to drop its reference' : ''}`}
              >
                <span class="id">{o.size > 1 ? `o${o.id}` : o.id}</span>
                {young ? <span class="age">a{o.age}</span> : <span class="age">{o.live ? '●' : '✕'}</span>}
                {o.live && young && <span class="ref" aria-hidden="true">●</span>}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div class="gc-generations" onKeyDown={onKey}>
      <div class="gc-generations-toolbar">
        <div class="gc-generations-actions" role="group" aria-label="Heap actions">
          <button type="button" disabled={busy} onClick={() => run((x, o) => allocate(x, false, th, alg, pretenure, o))}>Allocate object</button>
          <button type="button" disabled={busy} onClick={() => run((x, o) => allocate(x, true, th, alg, pretenure, o))}>Allocate big object</button>
          <button type="button" class="is-minor" disabled={busy} onClick={() => run((x, o) => doMinor(x, th, alg, o))}>Minor GC</button>
          <button type="button" class="is-full" disabled={busy} onClick={() => run((x, o) => fullInto(x, alg, o))}>Full GC</button>
        </div>
        <div class="gc-generations-opts">
          <label>
            <span>-XX:MaxTenuringThreshold</span>
            <select value={String(th)} onChange={(e) => setTh(Number((e.currentTarget as HTMLSelectElement).value))} disabled={busy}>
              {[1, 2, 3, 4, 15].map((n) => <option value={n} key={n}>{n}{n === 15 ? ' (HotSpot default)' : ''}</option>)}
            </select>
          </label>
          <label class="gc-generations-check">
            <input type="checkbox" checked={pretenure} disabled={busy} onChange={(e) => setPretenure((e.currentTarget as HTMLInputElement).checked)} />
            <span>Big objects go straight to Old</span>
          </label>
        </div>
      </div>

      <div class="gc-generations-algo" role="radiogroup" aria-label="Full GC algorithm applied to the Old generation">
        <span class="lbl">Old / Full GC algorithm:</span>
        {(Object.keys(ALGOS) as Algo[]).map((a) => (
          <button type="button" role="radio" aria-checked={alg === a} class={alg === a ? 'is-on' : ''} key={a} disabled={busy} onClick={() => setAlg(a)}>
            {ALGOS[a].name}
          </button>
        ))}
      </div>
      <p class="gc-generations-algotext">
        <b>{algo.name}:</b> {algo.how} <span class="ok">+ {algo.strength}</span> <span class="bad">- {algo.weakness}</span>
        <span class="muted"> The Young generation always uses Copying.</span>
      </p>

      <div class={`gc-generations-stw ${fr.stw ? 'is-on' : ''}`} role="status">
        {fr.stw ? '⏸ STOP-THE-WORLD: application threads are paused' : '▶ Application threads running'}
      </div>
      {fr.stages && (
        <ol class="gc-generations-stages" aria-label="GC phases">
          {fr.stages.map((s, i) => (
            <li key={s} class={i === fr.stage ? 'is-now' : (fr.stage ?? 0) > i ? 'is-done' : ''} aria-current={i === fr.stage ? 'step' : undefined}>{s}</li>
          ))}
        </ol>
      )}

      <div class="gc-generations-heap">
        <div class="gc-generations-young">
          <h4>Young generation</h4>
          <div class="gc-generations-young-row">
            {Region('eden', 'Eden', 'wide')}
            <div class="gc-generations-surv">
              {Region('s0', 'S0')}
              {Region('s1', 'S1')}
            </div>
          </div>
        </div>
        <div class="gc-generations-old">
          <h4>Old (Tenured) generation</h4>
          {Region('old', 'Old')}
          {alg === 'copy' && Region('oldTo', 'Old to-space (reserved)', 'is-reserved')}
        </div>
      </div>

      <div class="gc-generations-legend" aria-hidden="true">
        <span><i class="sw live" /> reachable (● = held by a root)</span>
        <span><i class="sw dead" /> garbage (✕, unreachable)</span>
        <span><i class="sw marked" /> marked live in this GC</span>
        <span>aN = age counter</span>
      </div>

      <dl class="gc-generations-stats">
        <div><dt>Minor GCs</dt><dd>{w.minor}</dd></div>
        <div><dt>Full GCs</dt><dd>{w.full}</dd></div>
        <div><dt>Total STW</dt><dd>{w.pauseMs} ms</dd></div>
        <div><dt>Last pause</dt><dd>{w.lastPause === null ? '-' : `${w.lastPause} ms`}</dd></div>
        <div><dt>Promoted</dt><dd>{w.promoted}</dd></div>
        <div><dt>Reachable / garbage</dt><dd>{liveN} / {garbN}</dd></div>
        <div><dt>Old free (run)</dt><dd>{fiOld.free} ({fiOld.best})</dd></div>
      </dl>

      {w.oom && <div class="gc-generations-oom" role="alert">java.lang.OutOfMemoryError: Java heap space</div>}

      <div class="gc-generations-narration" aria-live="polite">{fr.text}</div>

      <div class="gc-generations-controls" role="group" aria-label="Animation controls">
        <button type="button" class="is-primary" onClick={toggle} disabled={!busy && !playing} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? '❚❚ Pause' : '▶ Play'}
        </button>
        <button type="button" onClick={step} disabled={!busy} aria-label="Step to next frame">Step ▸</button>
        <button type="button" onClick={skip} disabled={!busy} aria-label="Skip to the end of this action">Skip ⏭</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="gc-generations-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="4">4×</option>
          </select>
        </label>
        <span class="gc-generations-count">{busy ? `frame ${idx + 1}/${frames.length}` : 'idle'}</span>
      </div>

      <details class="gc-generations-help">
        <summary>How to explore</summary>
        <ol>
          <li>Press <b>Allocate object</b> a few times: each lands in Eden by a pointer bump.</li>
          <li>Click some objects to drop their reference. They turn into garbage but stay in memory.</li>
          <li>Press <b>Minor GC</b>: only live objects are copied into the survivor space and their age goes up. Repeat until age reaches the threshold and an object is promoted to Old.</li>
          <li>Fill Old, drop references, then run <b>Full GC</b> with Mark-and-Sweep and look at the fragmented Old, then try Mark-Sweep-Compact or Copying.</li>
        </ol>
        <p>Simplified: no object-to-object references (so no cycles or remembered sets), a fixed heap, adaptive tenuring is not modelled, pauses are illustrative milliseconds.</p>
      </details>
    </div>
  );
}
