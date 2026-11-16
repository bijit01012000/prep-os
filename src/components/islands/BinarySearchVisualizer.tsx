import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './BinarySearchVisualizer.css';

type Mode = 'exact' | 'lower' | 'upper';
type Frame = { lo: number; hi: number; mid?: number; line: number; text: string; result?: number | null };

const CODE: Record<Mode, string[]> = {
  exact: [
    'int lo = 0, hi = a.length - 1;',
    'while (lo <= hi) {',
    '  int mid = lo + (hi - lo) / 2;',
    '  if (a[mid] == target) return mid;',
    '  else if (a[mid] < target) lo = mid + 1;',
    '  else hi = mid - 1;',
    '}',
    'return -1;',
  ],
  lower: [
    'int lo = 0, hi = a.length;      // [lo, hi)',
    'while (lo < hi) {',
    '  int mid = lo + (hi - lo) / 2;',
    '  if (a[mid] < target) lo = mid + 1;',
    '  else hi = mid;                // a[mid] >= target',
    '}',
    'return lo;   // first index with a[i] >= target',
  ],
  upper: [
    'int lo = 0, hi = a.length;      // [lo, hi)',
    'while (lo < hi) {',
    '  int mid = lo + (hi - lo) / 2;',
    '  if (a[mid] <= target) lo = mid + 1;',
    '  else hi = mid;                // a[mid] > target',
    '}',
    'return lo;   // first index with a[i] > target',
  ],
};

const MODE_LABEL: Record<Mode, string> = {
  exact: 'Exact match',
  lower: 'Lower bound (first ≥ target)',
  upper: 'Upper bound (first > target)',
};

function plan(a: number[], t: number, mode: Mode): Frame[] {
  const f: Frame[] = [];
  const n = a.length;
  if (mode === 'exact') {
    let lo = 0, hi = n - 1;
    f.push({ lo, hi, line: 0, text: `Search space is the closed range [lo, hi] = [0, ${hi}] — all ${n} elements.` });
    while (lo <= hi) {
      const mid = lo + Math.floor((hi - lo) / 2);
      const v = a[mid];
      if (v === t) {
        f.push({ lo, hi, mid, line: 3, result: mid, text: `mid = ${lo} + (${hi} − ${lo}) / 2 = ${mid}. a[${mid}] = ${v} == ${t} → found at index ${mid}.` });
        return f;
      }
      if (v < t) {
        f.push({ lo, hi, mid, line: 4, text: `mid = ${mid}. a[${mid}] = ${v} < ${t} → target can only be right of mid. Discard [${lo}..${mid}], lo = ${mid + 1}.` });
        lo = mid + 1;
      } else {
        f.push({ lo, hi, mid, line: 5, text: `mid = ${mid}. a[${mid}] = ${v} > ${t} → target can only be left of mid. Discard [${mid}..${hi}], hi = ${mid - 1}.` });
        hi = mid - 1;
      }
    }
    f.push({ lo, hi, line: 7, result: null, text: `lo (${lo}) > hi (${hi}) — the range is empty, so ${t} is not present → return -1. (lo = ${lo} is where it would be inserted.)` });
    return f;
  }
  const strict = mode === 'lower';
  let lo = 0, hi = n;
  f.push({ lo, hi, line: 0, text: `Half-open range [lo, hi) = [0, ${n}). hi = n is a valid answer meaning "no such element".` });
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    const v = a[mid];
    const goRight = strict ? v < t : v <= t;
    if (goRight) {
      f.push({ lo, hi, mid, line: 3, text: `mid = ${mid}. a[${mid}] = ${v} ${strict ? '<' : '≤'} ${t} → mid is NOT the answer, answer is right of it: lo = ${mid + 1}.` });
      lo = mid + 1;
    } else {
      f.push({ lo, hi, mid, line: 4, text: `mid = ${mid}. a[${mid}] = ${v} ${strict ? '≥' : '>'} ${t} → mid MIGHT be the answer; keep it: hi = ${mid}.` });
      hi = mid;
    }
  }
  f.push({
    lo, hi, line: 6, result: lo,
    text: lo === n
      ? `lo == hi == ${lo} == n → every element is ${strict ? '< ' : '≤ '}${t}; return ${n} (insertion point at the end).`
      : `lo == hi == ${lo} → a[${lo}] = ${a[lo]} is the first element ${strict ? '≥' : '>'} ${t}. ${mode === 'lower' ? `Count of elements < ${t} = ${lo}.` : `Count of elements ≤ ${t} = ${lo}.`}`,
  });
  return f;
}

function randomSorted(): number[] {
  const n = 8 + Math.floor(Math.random() * 13);
  const out: number[] = [];
  let v = Math.floor(Math.random() * 5);
  for (let i = 0; i < n; i++) {
    v += Math.random() < 0.2 ? 0 : 1 + Math.floor(Math.random() * 9);
    out.push(v);
  }
  return out;
}

const DEFAULT = [2, 5, 8, 8, 8, 12, 16, 23, 38, 56, 72, 91];
const T = '︎';

export default function BinarySearchVisualizer() {
  const [arr, setArr] = useState<number[]>(DEFAULT);
  const [arrText, setArrText] = useState(DEFAULT.join(', '));
  const [note, setNote] = useState('');
  const [target, setTarget] = useState(8);
  const [mode, setMode] = useState<Mode>('exact');
  const frames = useMemo(() => plan(arr, target, mode), [arr, target, mode]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const count = frames.length;
  const rowRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 1600 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const fr = frames[Math.min(i, count - 1)];
  useEffect(() => {
    const el = rowRef.current?.querySelector('.is-mid') as HTMLElement | null;
    if (el && rowRef.current) {
      const box = rowRef.current;
      const left = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
      box.scrollLeft = Math.max(0, left);
    }
  }, [fr]);

  const applyArray = (txt: string) => {
    const nums = txt.split(/[\s,;]+/).filter(Boolean).map(Number).filter((x) => Number.isFinite(x)).slice(0, 40);
    if (!nums.length) { setNote('Enter at least one number.'); return; }
    const ints = nums.map((x) => Math.trunc(x));
    const sorted = ints.slice().sort((x, y) => x - y);
    const wasSorted = ints.every((x, k) => x === sorted[k]);
    setNote(wasSorted ? '' : 'Input was not sorted — binary search needs sorted input, so it was sorted for you.');
    setArr(sorted);
    setArrText(sorted.join(', '));
  };
  const randomize = () => {
    const r = randomSorted();
    setArr(r);
    setArrText(r.join(', '));
    setNote('');
    setTarget(r[Math.floor(Math.random() * r.length)]);
  };

  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (i >= count - 1) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const n = arr.length;
  const iterations = frames.filter((x) => x.mid !== undefined).slice(0, i + 1).length;
  const iterDoneTotal = frames.filter((x) => x.mid !== undefined).length;
  const bound = Math.ceil(Math.log2(n + 1));
  const halfOpen = mode !== 'exact';
  const inRange = (k: number) => (halfOpen ? k >= fr.lo && k < fr.hi : k >= fr.lo && k <= fr.hi);
  const cells = halfOpen ? n + 1 : n;
  const done = fr.result !== undefined;

  // Overflow demo with 32-bit ints
  const oLo = 1_500_000_000, oHi = 2_000_000_000;
  const bad = (((oLo + oHi) | 0) / 2) | 0;
  const good = oLo + Math.floor((oHi - oLo) / 2);

  return (
    <div class="binary-search-visualizer" onKeyDown={onKey}>
      <div class="binary-search-visualizer-form">
        <label class="wide">
          <span>Sorted array (comma-separated, ≤ 40)</span>
          <input
            value={arrText}
            onInput={(e) => setArrText((e.currentTarget as HTMLInputElement).value)}
            onBlur={() => applyArray(arrText)}
            onKeyDown={(e) => { if (e.key === 'Enter') applyArray(arrText); }}
            inputMode="numeric"
            spellcheck={false}
          />
        </label>
        <label>
          <span>Target</span>
          <input type="number" value={target} onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); if (Number.isFinite(v)) setTarget(Math.trunc(v)); }} />
        </label>
        <label>
          <span>Mode</span>
          <select value={mode} onChange={(e) => setMode((e.currentTarget as HTMLSelectElement).value as Mode)}>
            {(Object.keys(MODE_LABEL) as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
          </select>
        </label>
        <button type="button" onClick={randomize}>Random array</button>
      </div>
      {note && <p class="binary-search-visualizer-note">{note}</p>}

      <div class="binary-search-visualizer-row" ref={rowRef} aria-label="Array">
        {Array.from({ length: cells }, (_, k) => {
          const isEnd = k === n;
          const cls = [
            'binary-search-visualizer-cell',
            isEnd ? 'is-end' : '',
            inRange(k) ? 'in' : 'out',
            fr.mid === k ? 'is-mid' : '',
            done && fr.result === k ? 'is-result' : '',
          ].join(' ');
          const ptrs: string[] = [];
          if (k === fr.lo) ptrs.push('lo');
          if (fr.mid === k) ptrs.push('mid');
          if (k === fr.hi) ptrs.push('hi');
          return (
            <div class={cls} key={k}>
              <div class="v">{isEnd ? 'n' : arr[k]}</div>
              <div class="ix">{k}</div>
              <div class="p">{ptrs.map((x) => <span key={x} class={`ptr ptr-${x}`}>{x}</span>)}</div>
            </div>
          );
        })}
        {!halfOpen && fr.hi < 0 && <div class="binary-search-visualizer-cell is-end out"><div class="v">·</div><div class="ix">-1</div><div class="p"><span class="ptr ptr-hi">hi</span></div></div>}
      </div>

      <div class="binary-search-visualizer-narration" aria-live="polite">
        <b>Step {i + 1}/{count}.</b> {fr.text}
      </div>

      <div class="binary-search-visualizer-grid">
        <pre class="binary-search-visualizer-code" aria-label={`Java code for ${MODE_LABEL[mode]}`}>
          {CODE[mode].map((l, k) => (
            <div key={k} class={k === fr.line ? 'is-line' : ''}>{l}</div>
          ))}
        </pre>
        <div class="binary-search-visualizer-side">
          <dl class="binary-search-visualizer-stats">
            <div><dt>n</dt><dd>{n}</dd></div>
            <div><dt>iterations</dt><dd>{iterations}{done ? '' : '…'}</dd></div>
            <div><dt>worst ⌈log₂(n+1)⌉</dt><dd>{bound}</dd></div>
            <div><dt>linear scan worst</dt><dd>{n}</dd></div>
          </dl>
          <p class="binary-search-visualizer-muted">
            {done
              ? `Finished in ${iterDoneTotal} comparison${iterDoneTotal === 1 ? '' : 's'} — each halves the range, so it never exceeds ${bound}.`
              : 'Each comparison discards half of the remaining range.'}
          </p>
          <details class="binary-search-visualizer-overflow">
            <summary>Why <code>lo + (hi - lo) / 2</code>, not <code>(lo + hi) / 2</code>?</summary>
            <p>
              With Java <code>int</code>s, <code>lo + hi</code> can exceed 2³¹−1 and wrap negative. For lo = {oLo.toLocaleString('en-US')}, hi = {oHi.toLocaleString('en-US')}:
            </p>
            <pre>(lo + hi) / 2      = {bad}   // overflow → negative index{'\n'}lo + (hi - lo) / 2 = {good}{'\n'}(lo + hi) &gt;&gt;&gt; 1    = {((oLo + oHi) | 0) >>> 1}</pre>
            <p>This bug lived in <code>java.util.Arrays.binarySearch</code> for ~9 years (fixed 2006).</p>
          </details>
        </div>
      </div>

      <div class="binary-search-visualizer-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={i === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={i >= count - 1} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="binary-search-visualizer-speed">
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
