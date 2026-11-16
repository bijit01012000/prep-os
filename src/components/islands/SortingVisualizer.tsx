import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './SortingVisualizer.css';

type Algo = 'selection' | 'bubble' | 'insertion' | 'merge' | 'quick';
type Preset = 'random' | 'sorted' | 'reversed' | 'few' | 'nearly';

// An element is encoded as value * 64 + originalIndex, so equal values stay distinguishable (stability demo).
const enc = (v: number, id: number) => v * 64 + id;
const val = (e: number) => e >> 6;
const idOf = (e: number) => e & 63;

type Frame = {
  a: number[];
  done: boolean[];
  c: number; s: number; w: number;
  line: number;
  text: string;
  cmp?: [number, number];
  swp?: [number, number];
  wr?: number;
  pivot?: number;
  lo?: number; hi?: number;
  hole?: number;
  key?: number;
  buf?: number[];
  marks?: [number, string][];
};

const CODE: Record<Algo, string[]> = {
  selection: [
    'public void selectionSort(int[] nums) {',
    '    int n = nums.length;',
    '    for (int i = 0; i < n - 1; i++) {',
    '        int minIdx = i;',
    '        for (int j = i + 1; j < n; j++) {',
    '            if (nums[j] < nums[minIdx]) minIdx = j;',
    '        }',
    '        int tmp = nums[i]; nums[i] = nums[minIdx]; nums[minIdx] = tmp;',
    '    }',
    '}',
  ],
  bubble: [
    'public void bubbleSort(int[] nums) {',
    '    int n = nums.length;',
    '    for (int i = 0; i < n - 1; i++) {',
    '        boolean swapped = false;',
    '        for (int j = 0; j < n - 1 - i; j++) {',
    '            if (nums[j] > nums[j + 1]) {',
    '                int tmp = nums[j]; nums[j] = nums[j + 1]; nums[j + 1] = tmp;',
    '                swapped = true;',
    '            }',
    '        }',
    '        if (!swapped) break;',
    '    }',
    '}',
  ],
  insertion: [
    'public void insertionSort(int[] nums) {',
    '    int n = nums.length;',
    '    for (int i = 1; i < n; i++) {',
    '        int key = nums[i];',
    '        int j = i - 1;',
    '        while (j >= 0 && nums[j] > key) {',
    '            nums[j + 1] = nums[j];',
    '            j--;',
    '        }',
    '        nums[j + 1] = key;',
    '    }',
    '}',
  ],
  merge: [
    'void merge(int[] nums, int lo, int mid, int hi) {',
    '    int[] tmp = new int[hi - lo + 1];',
    '    int i = lo, j = mid + 1, k = 0;',
    '    while (i <= mid && j <= hi) {',
    '        if (nums[i] <= nums[j]) tmp[k++] = nums[i++];',
    '        else tmp[k++] = nums[j++];',
    '    }',
    '    while (i <= mid) tmp[k++] = nums[i++];',
    '    while (j <= hi) tmp[k++] = nums[j++];',
    '    System.arraycopy(tmp, 0, nums, lo, tmp.length);',
    '}',
    '',
    'public void mergeSort(int[] nums, int lo, int hi) {',
    '    if (lo >= hi) return;',
    '    int mid = (lo + hi) / 2;',
    '    mergeSort(nums, lo, mid);',
    '    mergeSort(nums, mid + 1, hi);',
    '    merge(nums, lo, mid, hi);',
    '}',
  ],
  quick: [
    'int partition(int[] nums, int lo, int hi) {',
    '    int pivot = nums[hi];',
    '    int i = lo - 1;',
    '    for (int j = lo; j < hi; j++) {',
    '        if (nums[j] < pivot) {',
    '            i++;',
    '            int tmp = nums[i]; nums[i] = nums[j]; nums[j] = tmp;',
    '        }',
    '    }',
    '    int tmp = nums[i + 1]; nums[i + 1] = nums[hi]; nums[hi] = tmp;',
    '    return i + 1;',
    '}',
    '',
    'public void quickSort(int[] nums, int lo, int hi) {',
    '    if (lo >= hi) return;',
    '    int p = partition(nums, lo, hi);',
    '    quickSort(nums, lo, p - 1);',
    '    quickSort(nums, p + 1, hi);',
    '}',
  ],
};

const INFO: Record<Algo, { name: string; time: string; space: string; stable: string; note: string }> = {
  selection: {
    name: 'Selection', time: 'O(n²) always', space: 'O(1)', stable: 'Not stable (long-distance swap)',
    note: 'O(n²) time regardless of input order, no early exit. At most n swaps (one per pass) - useful when writes are expensive.',
  },
  bubble: {
    name: 'Bubble', time: 'O(n²) worst / O(n) best', space: 'O(1)', stable: 'Stable',
    note: 'O(n²) worst, O(n) best on sorted input thanks to the "swapped" early exit. O(1) space, stable.',
  },
  insertion: {
    name: 'Insertion', time: 'O(n²) worst / O(n) best', space: 'O(1)', stable: 'Stable',
    note: 'O(n) best (already sorted), O(n²) worst (reversed). Stable, in-place; great for small or nearly-sorted arrays (base case of Timsort).',
  },
  merge: {
    name: 'Merge', time: 'O(n log n) always', space: 'O(n)', stable: 'Stable',
    note: 'O(n log n) in every case because the split is always balanced. O(n) merge buffer, stable.',
  },
  quick: {
    name: 'Quick (Lomuto)', time: 'O(n log n) avg / O(n²) worst', space: 'O(log n) stack', stable: 'Not stable',
    note: 'Average O(n log n), in-place partition. Worst case O(n²) on already-sorted input with the last element as pivot. Not stable.',
  },
};
const ALGOS: Algo[] = ['selection', 'bubble', 'insertion', 'merge', 'quick'];

function plan(algo: Algo, init: number[]): Frame[] {
  const a = init.slice();
  const n = a.length;
  const done: boolean[] = Array(n).fill(false);
  let c = 0, s = 0, w = 0;
  const out: Frame[] = [];
  const push = (line: number, text: string, extra: Partial<Frame> = {}) =>
    out.push({ a: a.slice(), done: done.slice(), c, s, w, line, text, ...extra });
  const swap = (x: number, y: number) => { const t = a[x]; a[x] = a[y]; a[y] = t; };
  const V = (k: number) => val(a[k]);

  if (n <= 1) {
    done.fill(true);
    push(0, 'A single element (or none) is already sorted.');
    return out;
  }

  if (algo === 'selection') {
    push(0, `Start. Selection sort: each pass finds the minimum of the unsorted suffix and swaps it to the front.`);
    for (let i = 0; i < n - 1; i++) {
      let min = i;
      push(3, `Pass ${i + 1}: assume the minimum of a[${i}..${n - 1}] is a[${i}] = ${V(i)}.`, { lo: i, hi: n - 1, marks: [[i, 'i'], [min, 'min']] });
      for (let j = i + 1; j < n; j++) {
        c++;
        const less = V(j) < V(min);
        const prevMin = min;
        if (less) min = j;
        push(5, `Compare a[${j}] = ${V(j)} with the current minimum. ${less ? `Smaller → minIdx = ${j}.` : `Not smaller → minimum stays at index ${min} (${V(min)}).`}`, { lo: i, hi: n - 1, cmp: [j, prevMin], marks: [[i, 'i'], [min, 'min'], [j, 'j']] });
      }
      if (min !== i) {
        swap(i, min); s++;
        done[i] = true;
        push(7, `Swap a[${i}] and a[${min}] → ${V(i)} lands at index ${i}. The sorted prefix is now ${i + 1} long.`, { swp: [i, min] });
      } else {
        done[i] = true;
        push(7, `The minimum ${V(i)} is already at index ${i} - the swap does nothing. Sorted prefix is ${i + 1} long.`);
      }
    }
    done[n - 1] = true;
    push(2, 'Last element is automatically in place. Sorted.');
    return out;
  }

  if (algo === 'bubble') {
    push(0, 'Start. Bubble sort: sweep, swapping adjacent out-of-order pairs; the largest unsorted element bubbles to the end.');
    for (let i = 0; i < n - 1; i++) {
      let swapped = false;
      push(3, `Pass ${i + 1}: swapped = false. Scan indices 0..${n - 1 - i} (the last ${i} are already final).`, { lo: 0, hi: n - 1 - i });
      for (let j = 0; j < n - 1 - i; j++) {
        c++;
        const bad = V(j) > V(j + 1);
        if (bad) {
          const x = V(j), y = V(j + 1);
          swap(j, j + 1); s++; swapped = true;
          push(6, `Compare a[${j}] = ${x} > a[${j + 1}] = ${y}: yes → swap them.`, { lo: 0, hi: n - 1 - i, cmp: [j, j + 1], swp: [j, j + 1] });
        } else {
          push(5, `Compare a[${j}] = ${V(j)} > a[${j + 1}] = ${V(j + 1)}: no, already in order.`, { lo: 0, hi: n - 1 - i, cmp: [j, j + 1] });
        }
      }
      done[n - 1 - i] = true;
      if (!swapped) {
        done.fill(true);
        push(10, `Pass ${i + 1} made no swap → the array is sorted, break early. (This is why the best case is O(n).)`);
        return out;
      }
      push(10, `Pass ${i + 1} swapped something, so go again. Index ${n - 1 - i} now holds its final value ${V(n - 1 - i)}.`, { lo: 0, hi: n - 2 - i });
    }
    done.fill(true);
    push(2, 'All passes done. Sorted.');
    return out;
  }

  if (algo === 'insertion') {
    done[0] = true;
    push(0, 'Start. Insertion sort: index 0 is a sorted prefix of length 1; insert each next element into it.');
    for (let i = 1; i < n; i++) {
      const key = a[i];
      let j = i - 1;
      push(3, `i = ${i}: take key = ${val(key)} out of the array; the slot at index ${i} becomes a hole.`, { key, hole: i, lo: 0, hi: i });
      while (true) {
        if (j < 0) {
          push(5, `j = -1: fell off the left edge, so key belongs at index 0.`, { key, hole: j + 1, lo: 0, hi: i });
          break;
        }
        c++;
        const bigger = val(a[j]) > val(key);
        if (!bigger) {
          push(5, `Compare a[${j}] = ${val(a[j])} > key ${val(key)}: no → stop, key goes right after index ${j}.`, { key, hole: j + 1, cmp: [j, j + 1], lo: 0, hi: i });
          break;
        }
        a[j + 1] = a[j]; w++;
        push(6, `Compare a[${j}] = ${val(a[j])} > key ${val(key)}: yes → shift it right to index ${j + 1}.`, { key, hole: j, cmp: [j, j + 1], wr: j + 1, lo: 0, hi: i });
        j--;
      }
      a[j + 1] = key;
      if (j + 1 !== i) w++;
      done[i] = true;
      push(9, j + 1 === i ? `Key ${val(key)} is already in place - nothing was shifted. Sorted prefix is ${i + 1} long.` : `Write key ${val(key)} into index ${j + 1}. Sorted prefix is ${i + 1} long.`, { wr: j + 1 });
    }
    push(2, 'Sorted.');
    return out;
  }

  if (algo === 'merge') {
    push(12, 'Start. Merge sort: split in halves down to single elements, then merge sorted halves with a temporary buffer.');
    const mergeSort = (lo: number, hi: number) => {
      if (lo >= hi) return;
      const mid = (lo + hi) >> 1;
      push(14, `mergeSort[${lo}..${hi}]: mid = ${mid}. Sort [${lo}..${mid}] first, then [${mid + 1}..${hi}], then merge them.`, { lo, hi });
      mergeSort(lo, mid);
      mergeSort(mid + 1, hi);
      // merge
      const tmp: number[] = [];
      let i = lo, j = mid + 1;
      push(2, `merge[${lo}..${hi}]: left run [${lo}..${mid}] and right run [${mid + 1}..${hi}] are each sorted. Buffer tmp is empty.`, { lo, hi, buf: [], marks: [[i, 'i'], [j, 'j']] });
      while (i <= mid && j <= hi) {
        c++;
        const left = val(a[i]) <= val(a[j]);
        const x = val(a[i]), y = val(a[j]);
        const ci = i, cj = j;
        if (left) tmp.push(a[i++]); else tmp.push(a[j++]);
        push(left ? 4 : 5, `Compare a[${ci}] = ${x} <= a[${cj}] = ${y}: ${left ? `yes → copy ${x} from the left run` : `no → copy ${y} from the right run`} into tmp. (<= takes the LEFT one on ties, which keeps it stable.)`, { lo, hi, cmp: [ci, cj], buf: tmp.slice(), marks: [[ci, 'i'], [cj, 'j']] });
      }
      while (i <= mid) { const x = a[i]; tmp.push(a[i++]); push(7, `Right run is exhausted → copy the rest of the left run: ${val(x)}.`, { lo, hi, buf: tmp.slice() }); }
      while (j <= hi) { const x = a[j]; tmp.push(a[j++]); push(8, `Left run is exhausted → copy the rest of the right run: ${val(x)}.`, { lo, hi, buf: tmp.slice() }); }
      for (let k = 0; k < tmp.length; k++) {
        a[lo + k] = tmp[k]; w++;
        push(9, `arraycopy: write tmp[${k}] = ${val(tmp[k])} back to nums[${lo + k}].`, { lo, hi, wr: lo + k, buf: tmp.slice() });
      }
      for (let k = lo; k <= hi; k++) done[k] = true;
      push(9, `[${lo}..${hi}] is now one sorted run.`, { lo, hi });
    };
    mergeSort(0, n - 1);
    push(18, 'Sorted.');
    return out;
  }

  // quick (Lomuto, pivot = last element)
  push(13, 'Start. Quick sort (Lomuto): partition around the last element, then recurse on both sides of the pivot.');
  const quickSort = (lo: number, hi: number) => {
    if (lo > hi) return;
    if (lo === hi) { done[lo] = true; push(14, `quickSort[${lo}..${hi}]: one element → already in its final place.`, { lo, hi }); return; }
    const pv = a[hi];
    let i = lo - 1;
    push(1, `partition[${lo}..${hi}]: pivot = nums[${hi}] = ${val(pv)}. i = ${i} (end of the "< pivot" zone).`, { lo, hi, pivot: hi, marks: [[hi, 'pivot']] });
    for (let j = lo; j < hi; j++) {
      c++;
      const less = val(a[j]) < val(pv);
      if (less) {
        i++;
        const moved = i !== j;
        const x = val(a[j]);
        if (moved) { swap(i, j); s++; }
        push(6, `Compare a[${j}] = ${x} < pivot ${val(pv)}: yes → i = ${i}; ${moved ? `swap a[${i}] and a[${j}] to grow the "< pivot" zone.` : 'i == j so nothing needs to move.'}`, { lo, hi, pivot: hi, cmp: [j, hi], swp: moved ? [i, j] : undefined, marks: [[hi, 'pivot'], [i, 'i'], [j, 'j']] });
      } else {
        push(4, `Compare a[${j}] = ${val(a[j])} < pivot ${val(pv)}: no → leave it in the "≥ pivot" zone.`, { lo, hi, pivot: hi, cmp: [j, hi], marks: [[hi, 'pivot'], ...(i >= lo ? ([[i, 'i']] as [number, string][]) : []), [j, 'j']] });
      }
    }
    const p = i + 1;
    if (p !== hi) { swap(p, hi); s++; }
    done[p] = true;
    push(9, `Place the pivot: swap nums[${p}] with nums[${hi}]${p === hi ? ' (already there)' : ''}. ${val(a[p])} is now in its FINAL position ${p}: everything left is smaller, everything right is ≥.`, { lo, hi, swp: p !== hi ? [p, hi] : undefined, marks: [[p, 'p']] });
    quickSort(lo, p - 1);
    quickSort(p + 1, hi);
  };
  quickSort(0, n - 1);
  done.fill(true);
  push(13, 'Sorted.');
  return out;
}

function makeArray(preset: Preset, n: number): number[] {
  const r = () => 6 + Math.floor(Math.random() * 94);
  let v: number[];
  if (preset === 'few') {
    const pool = [24, 52, 80];
    v = Array.from({ length: n }, () => pool[Math.floor(Math.random() * pool.length)]);
  } else {
    v = Array.from({ length: n }, r);
    if (preset === 'sorted' || preset === 'nearly') v.sort((x, y) => x - y);
    if (preset === 'reversed') v.sort((x, y) => y - x);
    if (preset === 'nearly') {
      for (let k = 0; k < Math.max(1, Math.floor(n / 8)); k++) {
        const x = Math.floor(Math.random() * n), y = Math.min(n - 1, x + 1 + Math.floor(Math.random() * 2));
        const t = v[x]; v[x] = v[y]; v[y] = t;
      }
    }
  }
  return v;
}

const PRESETS: { id: Preset; label: string }[] = [
  { id: 'random', label: 'Random' },
  { id: 'sorted', label: 'Sorted' },
  { id: 'reversed', label: 'Reversed' },
  { id: 'few', label: 'Few unique' },
  { id: 'nearly', label: 'Nearly sorted' },
];

const T = '︎';

export default function SortingVisualizer() {
  const [algo, setAlgo] = useState<Algo>('quick');
  const [preset, setPreset] = useState<Preset>('random');
  const [size, setSize] = useState(14);
  const [values, setValues] = useState<number[]>([62, 17, 85, 40, 9, 73, 28, 51, 94, 33, 17, 66, 45, 80]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const init = useMemo(() => values.map((v, k) => enc(v, k)), [values]);
  const frames = useMemo(() => plan(algo, init), [algo, init]);
  const totals = useMemo(() => ALGOS.map((al) => { const f = plan(al, init); const l = f[f.length - 1]; return { al, c: l.c, s: l.s, w: l.w }; }), [init]);
  const count = frames.length;
  const fi = Math.min(i, count - 1);
  const fr = frames[fi];
  const n = values.length;
  const maxV = Math.max(...values, 1);
  const atEnd = fi >= count - 1;

  // letters for duplicate values (original left-to-right order)
  const letters = useMemo(() => {
    const total = new Map<number, number>();
    values.forEach((v) => total.set(v, (total.get(v) || 0) + 1));
    const seen = new Map<number, number>();
    const m = new Map<number, string>();
    values.forEach((v, k) => {
      const r = seen.get(v) || 0;
      seen.set(v, r + 1);
      if ((total.get(v) || 0) > 1) m.set(k, String.fromCharCode(97 + (r % 26)));
    });
    return m;
  }, [values]);
  const hasDupes = letters.size > 0;

  useEffect(() => { setI(0); setPlaying(false); }, [algo, values]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 700 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const regenerate = (p: Preset = preset, sz: number = size) => { setValues(makeArray(p, sz)); };
  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (atEnd) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const toEnd = () => { setPlaying(false); setI(count - 1); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const info = INFO[algo];
  const showNums = n <= 16;
  const showMarks = n <= 20;
  const markMap = new Map<number, string[]>();
  (fr.marks || []).forEach(([k, l]) => { const arr = markMap.get(k) || []; arr.push(l); markMap.set(k, arr); });

  // stability verdict on final frame
  let stableVerdict: string | null = null;
  if (atEnd && hasDupes) {
    let ok = true;
    for (let k = 1; k < n; k++) {
      if (val(fr.a[k]) === val(fr.a[k - 1]) && idOf(fr.a[k]) < idOf(fr.a[k - 1])) ok = false;
    }
    stableVerdict = ok
      ? 'Equal values kept their original order (a, b, c…) on this input.'
      : 'Equal values got REORDERED (letters out of order) - this run shows the algorithm is not stable.';
  }

  const barState = (k: number) => {
    const cls: string[] = ['sorting-visualizer-bar'];
    const outOfRange = fr.lo !== undefined && fr.hi !== undefined && (k < fr.lo || k > fr.hi);
    if (fr.done[k]) cls.push('is-done');
    if (outOfRange) cls.push('is-out');
    if (fr.pivot === k) cls.push('is-pivot');
    if (fr.cmp && (fr.cmp[0] === k || fr.cmp[1] === k)) cls.push('is-cmp');
    if (fr.swp && (fr.swp[0] === k || fr.swp[1] === k)) cls.push('is-swap');
    if (fr.wr === k) cls.push('is-write');
    if (fr.hole === k) cls.push('is-hole');
    return cls.join(' ');
  };

  const bufMax = maxV;
  const mergeBuf = algo === 'merge' && fr.buf !== undefined;

  return (
    <div class="sorting-visualizer" onKeyDown={onKey}>
      <div class="sorting-visualizer-seg" role="radiogroup" aria-label="Algorithm">
        {ALGOS.map((al) => (
          <button type="button" key={al} role="radio" aria-checked={algo === al} class={algo === al ? 'is-on' : ''} onClick={() => setAlgo(al)}>
            {INFO[al].name}
          </button>
        ))}
      </div>

      <div class="sorting-visualizer-form">
        <label>
          <span>Input</span>
          <select value={preset} onChange={(e) => { const p = (e.currentTarget as HTMLSelectElement).value as Preset; setPreset(p); regenerate(p, size); }}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
        <label class="grow">
          <span>Size: {size}</span>
          <input
            type="range" min={5} max={40} value={size}
            aria-label="Array size"
            onInput={(e) => { const v = Number((e.currentTarget as HTMLInputElement).value); setSize(v); regenerate(preset, v); }}
          />
        </label>
        <button type="button" onClick={() => regenerate()}>New array</button>
      </div>

      <div class="sorting-visualizer-stage" role="img" aria-label={`Bar chart of ${n} values: ${fr.a.map((e) => val(e)).join(', ')}`}>
        <div class="sorting-visualizer-bars" style={{ '--n': String(n) } as any}>
          {fr.a.map((e, k) => (
            <div class="sorting-visualizer-col" key={k}>
              <div class="sorting-visualizer-barwrap">
                <div class={barState(k)} style={{ height: `${Math.max(4, (val(e) / maxV) * 100)}%` }}>
                  {showNums && <span class="num">{val(e)}</span>}
                </div>
              </div>
              <div class="sorting-visualizer-tag">
                {n <= 24 && letters.has(idOf(e) ) ? <span class="dupe">{letters.get(idOf(e))}</span> : null}
                {showMarks && (markMap.get(k) || []).map((l) => <span key={l} class="mark">{l}</span>)}
              </div>
            </div>
          ))}
        </div>
        {fr.key !== undefined && <div class="sorting-visualizer-key">key = <b>{val(fr.key)}</b> (held aside; the hole is the dashed bar)</div>}
        {mergeBuf && (
          <div class="sorting-visualizer-buf" aria-label="Merge buffer tmp">
            <span class="lbl">tmp</span>
            <div class="bufbars">
              {(fr.buf || []).map((e, k) => (
                <div key={k} class="bbar" style={{ height: `${Math.max(8, (val(e) / bufMax) * 100)}%` }} title={String(val(e))} />
              ))}
              {(fr.buf || []).length === 0 && <span class="empty">empty</span>}
            </div>
          </div>
        )}
        <div class="sorting-visualizer-legend" aria-hidden="true">
          <span><i class="k-cmp" />compare</span>
          <span><i class="k-swap" />swap</span>
          {(algo === 'insertion' || algo === 'merge') && <span><i class="k-write" />write</span>}
          {algo === 'quick' && <span><i class="k-pivot" />pivot</span>}
          <span><i class="k-done" />{algo === 'merge' ? 'sorted run' : 'sorted'}</span>
        </div>
      </div>

      <div class="sorting-visualizer-narration" aria-live={playing && speed > 2 ? 'off' : 'polite'}>
        <b>Step {fi + 1}/{count}.</b> {fr.text}
      </div>

      <dl class="sorting-visualizer-stats">
        <div><dt>comparisons</dt><dd>{fr.c}</dd></div>
        <div><dt>swaps</dt><dd>{fr.s}</dd></div>
        <div><dt>writes (shifts / copies)</dt><dd>{fr.w}</dd></div>
        <div><dt>n</dt><dd>{n}</dd></div>
      </dl>
      {stableVerdict && <p class="sorting-visualizer-verdict">{stableVerdict}</p>}

      <div class="sorting-visualizer-grid">
        <pre class="sorting-visualizer-code" aria-label={`Java code for ${info.name} sort`}>
          {CODE[algo].map((l, k) => <div key={k} class={k === fr.line ? 'is-line' : ''}>{l || ' '}</div>)}
        </pre>
        <div class="sorting-visualizer-side">
          <div class="sorting-visualizer-info">
            <h4>{info.name} sort</h4>
            <ul>
              <li><b>Time:</b> {info.time}</li>
              <li><b>Space:</b> {info.space}</li>
              <li><b>Stability:</b> {info.stable}</li>
            </ul>
            <p>{info.note}</p>
            {hasDupes ? null : <p class="muted">Tip: choose "Few unique" to see letters a, b, c on equal values - they reveal whether the algorithm is stable.</p>}
          </div>
          <table class="sorting-visualizer-table">
            <caption>Same input, every algorithm (full run)</caption>
            <thead><tr><th>Algorithm</th><th>cmp</th><th>swaps</th><th>writes</th></tr></thead>
            <tbody>
              {totals.map((t) => (
                <tr key={t.al} class={t.al === algo ? 'is-cur' : ''}>
                  <th scope="row">{INFO[t.al].name}</th><td>{t.c}</td><td>{t.s}</td><td>{t.w}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="muted">The recursive bubble and insertion variants on the page do the same compares and moves; only the outer loop becomes recursion (O(n) stack).</p>
        </div>
      </div>

      <div class="sorting-visualizer-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={fi === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={atEnd} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={toEnd} disabled={atEnd} aria-label="Jump to the sorted result">⏭{T} End</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="sorting-visualizer-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="5">5×</option>
            <option value="12">12×</option>
          </select>
        </label>
        <input
          class="sorting-visualizer-scrub" type="range" min={0} max={count - 1} value={fi}
          aria-label="Step position"
          onInput={(e) => { setPlaying(false); setI(Number((e.currentTarget as HTMLInputElement).value)); }}
        />
      </div>
    </div>
  );
}
