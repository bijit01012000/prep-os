import { useEffect, useMemo, useState } from 'preact/hooks';
import './HashMapVisualizer.css';

/* ------------------------------------------------------------------ *
 * Java HashMap (JDK 8+) simulation with real 32-bit int arithmetic.  *
 * ------------------------------------------------------------------ */

type Entry = { key: string; value: number; hash: number };
type Snap = { cap: number; buckets: Entry[][]; tree: boolean[]; size: number };
type Phase =
  | 'hash' | 'spread' | 'index' | 'walk' | 'insert' | 'replace'
  | 'treeify' | 'resize' | 'found' | 'miss' | 'done';
type Frame = {
  snap: Snap;
  phase: Phase;
  idx?: number;
  node?: number;
  /** while splitting during resize: old capacity and last processed old bucket */
  split?: { oldCap: number; upTo: number; lo?: number; hi?: number };
  text: string;
};
type Calc = { op: 'put' | 'get'; key: string; h: number; hs: number; n: number; idx: number };

const LOAD_FACTOR = 0.75;
const TREEIFY_THRESHOLD = 8;
const UNTREEIFY_THRESHOLD = 6;
const MIN_TREEIFY_CAPACITY = 64;
const MAX_KEYS = 200;

/** java.lang.String#hashCode: s[0]*31^(n-1) + ... + s[n-1], int overflow wraps. */
export function javaStringHash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
  return h;
}
/** HashMap.hash(): (h = key.hashCode()) ^ (h >>> 16) */
const spread = (h: number) => h ^ (h >>> 16);
const bin32 = (x: number) => (x >>> 0).toString(2).padStart(32, '0');
const log2 = (n: number) => Math.round(Math.log2(n));

const emptySnap = (cap = 16): Snap => ({
  cap,
  buckets: Array.from({ length: cap }, () => []),
  tree: Array.from({ length: cap }, () => false),
  size: 0,
});
const clone = (s: Snap): Snap => ({
  cap: s.cap,
  buckets: s.buckets.map((b) => b.slice()),
  tree: s.tree.slice(),
  size: s.size,
});

/** All 2^k strings built from the colliding blocks "Aa" / "BB" share one hashCode. */
function collidingKeys(blocks: number): string[] {
  let out = [''];
  for (let i = 0; i < blocks; i++) out = out.flatMap((p) => [p + 'Aa', p + 'BB']);
  return out;
}
const STORM = collidingKeys(4); // 16 keys, all hashCode == "AaAaAaAa".hashCode()

function resizeFrames(s: Snap, frames: Frame[], why: string): Snap {
  const oldCap = s.cap;
  const newCap = oldCap * 2;
  frames.push({
    snap: clone(s),
    phase: 'resize',
    text: `${why} → resize(): new table[${newCap}], threshold ${newCap * LOAD_FACTOR}. Each bin splits by (hash & ${oldCap}): 0 → stays at j ("lo"), 1 → moves to j + ${oldCap} ("hi"). No hashCode() is recomputed.`,
  });
  const next: Snap = {
    cap: newCap,
    buckets: Array.from({ length: newCap }, (_, i) => (i < oldCap ? s.buckets[i].slice() : [])),
    tree: Array.from({ length: newCap }, (_, i) => (i < oldCap ? s.tree[i] : false)),
    size: s.size,
  };
  for (let j = 0; j < oldCap; j++) {
    const bin = s.buckets[j];
    if (!bin.length) continue;
    const lo = bin.filter((e) => (e.hash & oldCap) === 0);
    const hi = bin.filter((e) => (e.hash & oldCap) !== 0);
    next.buckets[j] = lo;
    next.buckets[j + oldCap] = hi;
    if (s.tree[j]) {
      next.tree[j] = lo.length > UNTREEIFY_THRESHOLD;
      next.tree[j + oldCap] = hi.length > UNTREEIFY_THRESHOLD;
    } else {
      next.tree[j] = false;
      next.tree[j + oldCap] = false;
    }
    const parts = bin
      .map((e) => `"${e.key}" (hash & ${oldCap} = ${e.hash & oldCap} → ${(e.hash & oldCap) === 0 ? j : j + oldCap})`)
      .slice(0, 4)
      .join(', ');
    const more = bin.length > 4 ? ` … +${bin.length - 4} more` : '';
    let treeNote = '';
    if (s.tree[j]) {
      treeNote = ` Tree bin split: halves with ≤ ${UNTREEIFY_THRESHOLD} nodes untreeify back to a list.`;
    }
    frames.push({
      snap: clone(next),
      phase: 'resize',
      idx: j,
      split: { oldCap, upTo: j, lo: j, hi: j + oldCap },
      text: `Split old bin [${j}]: ${parts}${more}. Relative order is preserved.${treeNote}`,
    });
  }
  return next;
}

function planPut(start: Snap, key: string, value: number): { frames: Frame[]; calc: Calc; final: Snap } {
  const frames: Frame[] = [];
  let s = clone(start);
  const h = javaStringHash(key);
  const hs = spread(h);
  const n = s.cap;
  const idx = (n - 1) & hs;
  const calc: Calc = { op: 'put', key, h, hs, n, idx };
  frames.push({ snap: clone(s), phase: 'hash', text: `put("${key}", ${value}): "${key}".hashCode() = ${h} (h = 31·h + char, wrapping at 32 bits).` });
  frames.push({ snap: clone(s), phase: 'spread', text: `hash() spreads high bits into low bits: ${h} ^ (${h} >>> 16) = ${hs}. Without this, keys differing only in high bits would always collide in a small table.` });
  frames.push({ snap: clone(s), phase: 'index', idx, text: `Index = (n − 1) & hash = ${n - 1} & ${hs} = ${idx}. Works because n is a power of two — it keeps the low ${log2(n)} bits (a fast modulo).` });

  const bin = s.buckets[idx];
  if (bin.length === 0) {
    s.buckets[idx] = [{ key, value, hash: hs }];
    frames.push({ snap: clone(s), phase: 'insert', idx, node: 0, text: `table[${idx}] is empty → new Node stored directly in the bucket. No equals() call needed.` });
  } else if (s.tree[idx]) {
    const at = bin.findIndex((e) => e.hash === hs && e.key === key);
    if (at >= 0) {
      bin[at] = { ...bin[at], value };
      frames.push({ snap: clone(s), phase: 'replace', idx, node: at, text: `Tree bin: putTreeVal() descends the red-black tree (compare hash, then compareTo) in O(log n) and finds "${key}" → value replaced. Size unchanged.` });
      frames.push({ snap: clone(s), phase: 'done', idx, node: at, text: `Done. Replacing a value never triggers a resize.` });
      return { frames, calc, final: s };
    }
    bin.push({ key, value, hash: hs });
    frames.push({ snap: clone(s), phase: 'insert', idx, node: bin.length - 1, text: `Tree bin: putTreeVal() walks O(log n) levels (hash, then compareTo/tieBreakOrder) and inserts a TreeNode, rebalancing the red-black tree.` });
  } else {
    for (let i = 0; i < bin.length; i++) {
      const e = bin[i];
      const sameHash = e.hash === hs;
      if (sameHash && e.key === key) {
        bin[i] = { ...e, value };
        frames.push({ snap: clone(s), phase: 'replace', idx, node: i, text: `Node ${i}: hash equal (${hs}) and "${e.key}".equals("${key}") → same key. Old value ${e.value} is returned and replaced by ${value}. Size unchanged.` });
        frames.push({ snap: clone(s), phase: 'done', idx, node: i, text: `Done. Replacing a value never triggers a resize.` });
        return { frames, calc, final: s };
      }
      frames.push({
        snap: clone(s),
        phase: 'walk',
        idx,
        node: i,
        text: sameHash
          ? `Node ${i} "${e.key}": hash equal (${hs}) — a real collision — so equals() is called: "${e.key}".equals("${key}") = false → next.`
          : `Node ${i} "${e.key}": stored hash ${e.hash} ≠ ${hs} → skip without calling equals() (cheap int compare first).`,
      });
    }
    const before = bin.length;
    bin.push({ key, value, hash: hs });
    frames.push({ snap: clone(s), phase: 'insert', idx, node: before, text: `Reached tail → append new Node (Java 8+ inserts at the tail; Java 7 inserted at the head). Bin [${idx}] now has ${before + 1} nodes.` });
    if (before >= TREEIFY_THRESHOLD) {
      if (s.cap < MIN_TREEIFY_CAPACITY) {
        frames.push({ snap: clone(s), phase: 'treeify', idx, text: `Bin had ${before} nodes (≥ TREEIFY_THRESHOLD ${TREEIFY_THRESHOLD}) → treeifyBin(). But table length ${s.cap} < MIN_TREEIFY_CAPACITY ${MIN_TREEIFY_CAPACITY}, so HashMap resizes instead of building a tree.` });
        s.size++;
        s = resizeFrames(s, frames, `treeifyBin with small table`);
        s.size--; // size increment is applied below, like putVal()
      } else {
        s.tree[idx] = true;
        frames.push({ snap: clone(s), phase: 'treeify', idx, text: `Bin had ${before} nodes (≥ ${TREEIFY_THRESHOLD}) and table length ${s.cap} ≥ ${MIN_TREEIFY_CAPACITY} → treeifyBin() converts the list to a red-black tree of TreeNodes. Worst-case lookup in this bin: O(n) → O(log n).` });
      }
    }
  }
  s.size++;
  const thr = s.cap * LOAD_FACTOR;
  if (s.size > thr) {
    s = resizeFrames(s, frames, `++size = ${s.size} > threshold ${thr} (capacity ${s.cap} × load factor ${LOAD_FACTOR})`);
  }
  frames.push({ snap: clone(s), phase: 'done', text: `Done. size = ${s.size}, capacity = ${s.cap}, next resize when size > ${s.cap * LOAD_FACTOR}.` });
  return { frames, calc, final: s };
}

function planGet(start: Snap, key: string): { frames: Frame[]; calc: Calc } {
  const frames: Frame[] = [];
  const s = clone(start);
  const h = javaStringHash(key);
  const hs = spread(h);
  const n = s.cap;
  const idx = (n - 1) & hs;
  const calc: Calc = { op: 'get', key, h, hs, n, idx };
  frames.push({ snap: s, phase: 'hash', text: `get("${key}"): same hashing as put — "${key}".hashCode() = ${h}.` });
  frames.push({ snap: s, phase: 'spread', text: `Spread: ${h} ^ (${h} >>> 16) = ${hs}.` });
  frames.push({ snap: s, phase: 'index', idx, text: `Bucket = ${n - 1} & ${hs} = ${idx}. Only this one bucket is searched.` });
  const bin = s.buckets[idx];
  if (!bin.length) {
    frames.push({ snap: s, phase: 'miss', idx, text: `table[${idx}] is empty → get() returns null in O(1).` });
    return { frames, calc };
  }
  if (s.tree[idx]) {
    const at = bin.findIndex((e) => e.key === key);
    frames.push({
      snap: s,
      phase: at >= 0 ? 'found' : 'miss',
      idx,
      node: at >= 0 ? at : undefined,
      text: at >= 0
        ? `Tree bin: getTreeNode() descends the red-black tree (O(log n)) and finds "${key}" → returns ${bin[at].value}.`
        : `Tree bin: getTreeNode() searched O(log n) levels, no equal key → null.`,
    });
    return { frames, calc };
  }
  for (let i = 0; i < bin.length; i++) {
    const e = bin[i];
    if (e.hash !== hs) {
      frames.push({ snap: s, phase: 'walk', idx, node: i, text: `Node ${i} "${e.key}": hash ${e.hash} ≠ ${hs} → skip (no equals()).` });
      continue;
    }
    if (e.key === key) {
      frames.push({ snap: s, phase: 'found', idx, node: i, text: `Node ${i} "${e.key}": hash equal and (k == key || key.equals(k)) is true → return ${e.value}.` });
      return { frames, calc };
    }
    frames.push({ snap: s, phase: 'walk', idx, node: i, text: `Node ${i} "${e.key}": hash equal but equals() = false (collision) → next.` });
  }
  frames.push({ snap: s, phase: 'miss', idx, text: `End of chain, no equal key → null. A long chain makes this O(n) — that is why bins treeify.` });
  return { frames, calc };
}

/** Insert keys without animation (for presets). */
function bulkPut(start: Snap, keys: string[], counter: number): { snap: Snap; counter: number } {
  let s = start;
  let c = counter;
  for (const k of keys) {
    c++;
    s = planPut(s, k, c).final;
  }
  return { snap: s, counter: c };
}

/* ----------------------------- player ----------------------------- */
function usePlayer(count: number, baseMs: number) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setI((v) => Math.min(v + 1, count - 1)), baseMs / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed, baseMs]);
  return {
    i, playing, speed, count,
    setI, setPlaying, setSpeed,
    prev: () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); },
    next: () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); },
    toggle: () => {
      if (playing) setPlaying(false);
      else { if (i >= count - 1) setI(0); setPlaying(true); }
    },
    reset: () => { setPlaying(false); setI(0); },
    end: () => { setPlaying(false); setI(count - 1); },
  };
}

const T = '︎'; // text presentation selector (no emoji glyphs)

function Bits({ value, low, label }: { value: number; low?: number; label: string }) {
  const b = bin32(value);
  const cut = low ? 32 - low : 32;
  return (
    <span class="hash-map-visualizer-bits" aria-label={`${label}: ${b}`}>
      {[0, 8, 16, 24].map((o) => (
        <span class="hash-map-visualizer-byte" key={o}>
          {b
            .slice(o, o + 8)
            .split('')
            .map((ch, k) => (
              <span key={k} class={o + k >= cut ? 'is-low' : undefined}>{ch}</span>
            ))}
        </span>
      ))}
    </span>
  );
}

const PRESETS: { label: string; key: string }[] = [
  { label: '"Aa"', key: 'Aa' },
  { label: '"BB" (collides)', key: 'BB' },
  { label: '"apple"', key: 'apple' },
  { label: '"banana"', key: 'banana' },
  { label: '"polygenelubricants"', key: 'polygenelubricants' },
];

export default function HashMapVisualizer() {
  const [map, setMap] = useState<Snap>(() => emptySnap());
  const [counter, setCounter] = useState(0);
  const [keyInput, setKeyInput] = useState('Aa');
  const [plan, setPlan] = useState<{ frames: Frame[]; calc: Calc } | null>(null);
  const [stormNext, setStormNext] = useState(0);
  const frames = plan?.frames ?? [];
  const p = usePlayer(Math.max(frames.length, 1), 1500);
  const frame: Frame | undefined = frames[p.i];
  const view: Snap = frame ? frame.snap : map;

  const start = (next: { frames: Frame[]; calc: Calc }, autoplay = true) => {
    setPlan(next);
    p.setI(0);
    p.setPlaying(autoplay);
  };

  const doPut = (raw?: string) => {
    const key = (raw ?? keyInput).slice(0, 40);
    if (!key) return;
    if (map.size >= MAX_KEYS) return;
    const value = counter + 1;
    const res = planPut(map, key, value);
    setCounter(value);
    setMap(res.final);
    start(res);
  };
  const doGet = (raw?: string) => {
    const key = (raw ?? keyInput).slice(0, 40);
    if (!key) return;
    start(planGet(map, key));
  };
  const resetMap = () => {
    setMap(emptySnap());
    setCounter(0);
    setPlan(null);
    setStormNext(0);
    p.reset();
  };
  const fillToResize = () => {
    // 12 distinct keys instantly (size == threshold), then animate the 13th put.
    const base = emptySnap();
    const keys = ['id', 'name', 'email', 'city', 'age', 'role', 'team', 'phone', 'zip', 'state', 'dept', 'title'];
    const pre = bulkPut(base, keys, 0);
    const value = pre.counter + 1;
    const res = planPut(pre.snap, 'salary', value);
    setCounter(value);
    setMap(res.final);
    setStormNext(0);
    setKeyInput('salary');
    start(res);
  };
  const collisionStorm = () => {
    // 8 keys with identical hashCode instantly, then animate the 9th.
    const pre = bulkPut(emptySnap(), STORM.slice(0, 8), 0);
    const value = pre.counter + 1;
    const res = planPut(pre.snap, STORM[8], value);
    setCounter(value);
    setMap(res.final);
    setStormNext(9);
    setKeyInput(STORM[8]);
    start(res);
  };
  const nextColliding = () => {
    const k = STORM[stormNext % STORM.length];
    setStormNext(stormNext + 1);
    setKeyInput(k);
    doPut(k);
  };

  const onRootKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); p.next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); p.prev(); }
  };

  const calc = plan?.calc;
  const phase = frame?.phase;
  const order: Phase[] = ['hash', 'spread', 'index'];
  const phaseDone = (ph: Phase) => !!phase && (order.indexOf(phase) > order.indexOf(ph) || order.indexOf(phase) === -1);
  const lowBits = calc ? log2(calc.n) : 4;
  const thr = view.cap * LOAD_FACTOR;
  const nonEmpty = useMemo(() => {
    const rows: number[] = [];
    view.buckets.forEach((b, i) => {
      const pending = frame?.split && i < frame.split.oldCap && i > frame.split.upTo && b.length;
      if (b.length || i === frame?.idx || pending) rows.push(i);
    });
    return rows;
  }, [view, frame]);

  const longest = Math.max(0, ...view.buckets.map((b) => b.length));

  return (
    <div class="hash-map-visualizer" onKeyDown={onRootKey}>
      <form
        class="hash-map-visualizer-input"
        onSubmit={(e) => { e.preventDefault(); doPut(); }}
      >
        <label class="hash-map-visualizer-keylabel">
          <span>Key (String)</span>
          <input
            value={keyInput}
            maxLength={40}
            spellcheck={false}
            autoComplete="off"
            onInput={(e) => setKeyInput((e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <button type="submit" class="hash-map-visualizer-primary" disabled={!keyInput}>put()</button>
        <button type="button" onClick={() => doGet()} disabled={!keyInput}>get()</button>
      </form>

      <div class="hash-map-visualizer-presets" role="group" aria-label="Preset keys and scenarios">
        {PRESETS.map((pr) => (
          <button type="button" key={pr.key} class="hash-map-visualizer-chip" onClick={() => { setKeyInput(pr.key); doPut(pr.key); }}>
            put {pr.label}
          </button>
        ))}
        <button type="button" class="hash-map-visualizer-chip is-scenario" onClick={fillToResize}>Scenario: 13th key → resize 16→32</button>
        <button type="button" class="hash-map-visualizer-chip is-scenario" onClick={collisionStorm}>Scenario: 9 colliding keys → treeifyBin</button>
        {stormNext > 0 && (
          <button type="button" class="hash-map-visualizer-chip is-scenario" onClick={nextColliding}>
            + next colliding key ({STORM[stormNext % STORM.length]})
          </button>
        )}
        <button type="button" class="hash-map-visualizer-chip is-reset" onClick={resetMap}>Clear map</button>
      </div>

      <div class="hash-map-visualizer-grid">
        <section class="hash-map-visualizer-calc" aria-label="Hash computation">
          <h4>Computation</h4>
          {calc ? (
            <ol>
              <li class={phase === 'hash' ? 'is-active' : phaseDone('hash') ? 'is-done' : ''}>
                <div class="hash-map-visualizer-step">1 · key.hashCode()</div>
                <code>"{calc.key.length > 18 ? calc.key.slice(0, 18) + '…' : calc.key}".hashCode() = <b>{calc.h}</b></code>
                <Bits value={calc.h} label="h" />
              </li>
              <li class={phase === 'spread' ? 'is-active' : phaseDone('spread') ? 'is-done' : ''}>
                <div class="hash-map-visualizer-step">2 · spread: h ^ (h &gt;&gt;&gt; 16)</div>
                <div class="hash-map-visualizer-binrow"><span>h</span><Bits value={calc.h} label="h" /></div>
                <div class="hash-map-visualizer-binrow"><span>h&gt;&gt;&gt;16</span><Bits value={calc.h >>> 16} label="h shifted right 16" /></div>
                <div class="hash-map-visualizer-binrow is-result"><span>hash</span><Bits value={calc.hs} label="hash" /></div>
                <code>= <b>{calc.hs}</b></code>
              </li>
              <li class={phase === 'index' ? 'is-active' : phaseDone('index') ? 'is-done' : ''}>
                <div class="hash-map-visualizer-step">3 · index = (n − 1) &amp; hash</div>
                <div class="hash-map-visualizer-binrow"><span>n−1</span><Bits value={calc.n - 1} low={lowBits} label="n minus 1" /></div>
                <div class="hash-map-visualizer-binrow is-result"><span>hash</span><Bits value={calc.hs} low={lowBits} label="hash" /></div>
                <code>{calc.n - 1} &amp; {calc.hs} = <b>{calc.idx}</b> (low {lowBits} bits)</code>
              </li>
            </ol>
          ) : (
            <p class="hash-map-visualizer-muted">Type a key and press <b>put()</b>, or pick a preset. "Aa" and "BB" both hash to 2112.</p>
          )}
          <dl class="hash-map-visualizer-stats">
            <div><dt>size</dt><dd>{view.size}</dd></div>
            <div><dt>capacity n</dt><dd>{view.cap}</dd></div>
            <div><dt>threshold</dt><dd>{thr}</dd></div>
            <div><dt>longest bin</dt><dd>{longest}</dd></div>
          </dl>
          <div class="hash-map-visualizer-meter" aria-hidden="true">
            <span style={{ width: `${Math.min(100, (view.size / thr) * 100)}%` }} class={view.size > thr ? 'is-over' : ''} />
          </div>
          <p class="hash-map-visualizer-muted hash-map-visualizer-small">
            load = size / threshold ({view.size}/{thr}); resize when ++size &gt; n × 0.75.
          </p>
        </section>

        <section class="hash-map-visualizer-table" aria-label={`Bucket table with ${view.cap} buckets`}>
          <h4>table[{view.cap}]</h4>
          <div class="hash-map-visualizer-cells" style={{ '--cols': Math.min(16, view.cap) } as any}>
            {view.buckets.map((b, i) => {
              const cls = [
                'hash-map-visualizer-cell',
                b.length ? 'has' : '',
                b.length > 1 ? 'multi' : '',
                view.tree[i] ? 'tree' : '',
                frame?.idx === i ? 'is-hl' : '',
                frame?.split && i === frame.split.hi && frame.split.hi !== undefined ? 'is-hl2' : '',
              ].join(' ');
              return (
                <span key={i} class={cls} title={`[${i}] ${b.length} node(s)${view.tree[i] ? ' (tree)' : ''}`}>
                  {b.length || ''}
                </span>
              );
            })}
          </div>
          <div class="hash-map-visualizer-chains">
            {nonEmpty.length === 0 && <p class="hash-map-visualizer-muted">All buckets empty.</p>}
            {nonEmpty.map((i) => {
              const b = view.buckets[i];
              const pending = !!(frame?.split && i < frame.split.oldCap && i > frame.split.upTo);
              const hl = frame?.idx === i || (frame?.split && frame.split.hi === i);
              return (
                <div key={i} class={`hash-map-visualizer-chain ${hl ? 'is-hl' : ''} ${pending ? 'is-pending' : ''}`}>
                  <span class="hash-map-visualizer-idx">[{i}]</span>
                  {view.tree[i] && <span class="hash-map-visualizer-badge">TreeNode bin</span>}
                  {pending && <span class="hash-map-visualizer-badge is-muted">not split yet</span>}
                  <span class="hash-map-visualizer-nodes">
                    {b.length === 0 && <span class="hash-map-visualizer-null">null</span>}
                    {b.map((e, k) => {
                      const st =
                        frame?.idx === i && frame.node === k
                          ? frame.phase === 'found' || frame.phase === 'replace'
                            ? 'is-found'
                            : frame.phase === 'insert'
                              ? 'is-new'
                              : 'is-cmp'
                          : '';
                      return (
                        <span key={e.key} class="hash-map-visualizer-nodewrap">
                          {k > 0 && <span class="hash-map-visualizer-arrow" aria-hidden="true">→</span>}
                          <span class={`hash-map-visualizer-node ${st}`} title={`hash ${e.hash}`}>
                            <span class="k">{e.key}</span>
                            <span class="v">={e.value}</span>
                          </span>
                        </span>
                      );
                    })}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <div class="hash-map-visualizer-narration" aria-live="polite">
        {frame ? frame.text : 'Narration appears here. Use ◀ ▶ (or arrow keys) to step.'}
      </div>

      <div class="hash-map-visualizer-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={p.prev} disabled={!plan || p.i === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="hash-map-visualizer-primary" onClick={p.toggle} disabled={!plan} aria-label={p.playing ? 'Pause' : 'Play'}>
          {p.playing ? '❚❚ Pause' : `▶${T} Play`}
        </button>
        <button type="button" onClick={p.next} disabled={!plan || p.i >= frames.length - 1} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={p.end} disabled={!plan} aria-label="Jump to last step">⏭{T}</button>
        <button type="button" onClick={p.reset} disabled={!plan}>↺ Reset</button>
        <label class="hash-map-visualizer-speed">
          Speed
          <select value={String(p.speed)} onChange={(e) => p.setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="4">4×</option>
          </select>
        </label>
        <span class="hash-map-visualizer-count">{plan ? `Step ${p.i + 1}/${frames.length}` : 'No operation yet'}</span>
      </div>
    </div>
  );
}
