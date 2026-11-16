/** @jsxImportSource preact */
import { useEffect, useMemo, useState } from 'preact/hooks';
import './IndexScanVisual.css';

interface Row { id: number; name: string; email: string; age: number; country: string; status: string }
const NAMES = ['Aarav', 'Bea', 'Chen', 'Dara', 'Eli', 'Fatima', 'Gus', 'Hana', 'Ivan', 'Jaya', 'Kai', 'Lena', 'Maya', 'Noah', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tara', 'Uma', 'Vik', 'Wren', 'Xia', 'Yusuf', 'Zoe', 'Arjun', 'Bruno', 'Cleo', 'Dev', 'Emma', 'Finn', 'Gita', 'Hugo', 'Isla', 'Jon', 'Kira', 'Leo', 'Mina', 'Nina'];
const COUNTRIES = ['IN', 'US', 'DE', 'UK'];
const ROWS: Row[] = NAMES.map((n, k) => {
  const id = k + 1;
  return { id, name: n, email: `${n.toLowerCase()}@mail.io`, age: 22 + ((id * 17) % 39), country: COUNTRIES[(id * 7) % 4], status: id % 10 === 3 ? 'banned' : 'active' };
});
const pad = (n: number) => String(n).padStart(2, '0');

interface Preset {
  id: string;
  label: string;
  sql: string;
  coverSql?: string;
  index: string;
  key: (r: Row) => string;
  show: (r: Row) => string;
  col: string;
  match: (r: Row) => boolean;
  lo: string | null;
  hi: string | null;
  limit?: number;
  usable: boolean;
  why: string;
  sortNeeded?: boolean;
}
const PRESETS: Preset[] = [
  {
    id: 'eq', label: 'Point lookup', sql: "SELECT * FROM users WHERE email = 'maya@mail.io'", coverSql: "SELECT email FROM users WHERE email = 'maya@mail.io'",
    index: 'idx_email (email)', key: (r) => r.email, show: (r) => r.name.toLowerCase(), col: 'email', match: (r) => r.email === 'maya@mail.io', lo: 'maya@mail.io', hi: 'maya@mail.io', usable: true,
    why: 'Equality on the indexed column: descend root → internal → leaf, follow one row pointer.',
  },
  {
    id: 'range', label: 'Range', sql: 'SELECT * FROM users WHERE age BETWEEN 30 AND 34', coverSql: 'SELECT age FROM users WHERE age BETWEEN 30 AND 34',
    index: 'idx_age (age)', key: (r) => pad(r.age), show: (r) => String(r.age), col: 'age', match: (r) => r.age >= 30 && r.age <= 34, lo: '30', hi: '34', usable: true,
    why: 'Seek to the first key ≥ 30, then walk the leaf chain sideways until a key > 34.',
  },
  {
    id: 'order', label: 'ORDER BY … LIMIT', sql: 'SELECT * FROM users ORDER BY age LIMIT 5',
    index: 'idx_age (age)', key: (r) => pad(r.age), show: (r) => String(r.age), col: 'age', match: () => true, lo: null, hi: null, limit: 5, usable: true, sortNeeded: true,
    why: 'Leaves are already sorted: read the first 5 entries from the leftmost leaf — no sort step.',
  },
  {
    id: 'comp', label: 'Composite (a, b)', sql: "SELECT * FROM users WHERE country = 'IN' AND age >= 40", coverSql: "SELECT country, age FROM users WHERE country = 'IN' AND age >= 40",
    index: 'idx_country_age (country, age)', key: (r) => `${r.country}|${pad(r.age)}`, show: (r) => `${r.country}·${r.age}`, col: 'country, age', match: (r) => r.country === 'IN' && r.age >= 40, lo: 'IN|40', hi: 'IN|99', usable: true,
    why: 'Leading column fixed (country = IN), so the (IN, 40…) entries are contiguous in the index — one seek + short range.',
  },
  {
    id: 'prefix', label: 'Leftmost-prefix ✕', sql: 'SELECT * FROM users WHERE age = 31   -- only idx_country_age exists',
    index: 'idx_country_age (country, age)', key: (r) => `${r.country}|${pad(r.age)}`, show: (r) => `${r.country}·${r.age}`, col: 'country, age', match: (r) => r.age === 31, lo: null, hi: null, usable: false,
    why: 'The index is sorted by country first; age = 31 entries are scattered under DE, IN, UK, US. No contiguous range → no seek. Fix: an index that starts with age, or add the country predicate.',
  },
  {
    id: 'func', label: 'Function on column ✕', sql: "SELECT * FROM users WHERE LOWER(email) = 'maya@mail.io'",
    index: 'idx_email (email)', key: (r) => r.email, show: (r) => r.name.toLowerCase(), col: 'email', match: (r) => r.email === 'maya@mail.io', lo: null, hi: null, usable: false,
    why: 'The index stores email, not LOWER(email). Wrapping the column hides it from the optimizer → full scan. Fix: compare the raw column, store a normalised column, or create a functional/expression index.',
  },
  {
    id: 'lowsel', label: 'Low selectivity', sql: "SELECT * FROM users WHERE status = 'active'",
    index: 'idx_status (status)', key: (r) => r.status, show: (r) => r.status, col: 'status', match: (r) => r.status === 'active', lo: 'active', hi: 'active', usable: true,
    why: '36 of 40 rows match. Each match costs a random table lookup, so the index path is MORE expensive — the optimizer picks a full scan. Indexes pay off for selective predicates.',
  },
];

/* ---------- B+-tree (leaf size 5, fan-out 4) ---------- */
interface Entry { key: string; rowId: number }
interface Tree { leaves: Entry[][]; internal: { sep: string[]; children: number[] }[]; rootSep: string }
function buildTree(p: Preset): Tree {
  const entries = ROWS.map((r) => ({ key: p.key(r), rowId: r.id })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.rowId - b.rowId));
  const leaves: Entry[][] = [];
  for (let k = 0; k < entries.length; k += 5) leaves.push(entries.slice(k, k + 5));
  const internal = [0, 1].map((g) => {
    const children = [0, 1, 2, 3].map((c) => g * 4 + c).filter((c) => c < leaves.length);
    return { children, sep: children.slice(1).map((c) => leaves[c][0].key) };
  });
  return { leaves, internal, rootSep: leaves[internal[1].children[0]][0].key };
}

interface Frame {
  narr: string;
  node?: string; // 'root' | 'i0' | 'l3'
  visited: string[];
  entry?: [number, number];
  row?: number;
  read: number[];
  matched: number[];
  nodes: number; entries: number; lookups: number; rows: number; sort: number;
  done?: boolean;
}
const COST = { node: 1, lookup: 4, row: 1 };
const costOf = (f: Frame) => f.nodes * COST.node + f.lookups * COST.lookup + f.rows * COST.row + f.sort;

function scanFrames(p: Preset, note?: string): Frame[] {
  const fr: Frame[] = [];
  let f: Frame = { narr: note ? `${note} Starting full table scan…` : 'Full table scan: read every row, test the predicate.', visited: [], read: [], matched: [], nodes: 0, entries: 0, lookups: 0, rows: 0, sort: 0 };
  fr.push(f);
  for (const r of ROWS) {
    const m = p.match(r);
    f = { ...f, row: r.id, read: [...f.read, r.id], matched: m ? [...f.matched, r.id] : f.matched, rows: f.rows + 1, narr: `Row #${r.id}: ${p.col} = ${p.show(r)} → ${m ? 'match ✓' : 'no'}` };
    fr.push(f);
  }
  if (p.limit) {
    const sorted = [...ROWS].sort((a, b) => a.age - b.age || a.id - b.id).slice(0, p.limit).map((r) => r.id);
    f = { ...f, row: undefined, matched: sorted, sort: ROWS.length, narr: `Sort all ${ROWS.length} rows by age (filesort), then keep the first ${p.limit}.` };
    fr.push(f);
  }
  fr.push({ ...f, row: undefined, done: true, narr: `Done: examined all ${f.rows} rows to return ${f.matched.length}. The scan can't stop early — any later row might match.` });
  return fr;
}

function seekFrames(p: Preset, t: Tree, covering: boolean): Frame[] {
  const fr: Frame[] = [];
  let f: Frame = { narr: `Index seek on ${p.index}.`, visited: [], read: [], matched: [], nodes: 0, entries: 0, lookups: 0, rows: 0, sort: 0 };
  fr.push(f);
  const lo = p.lo;
  const goRight = lo !== null && lo > t.rootSep;
  f = { ...f, node: 'root', visited: ['root'], nodes: 1, narr: lo === null ? 'Root: no lower bound → take the leftmost child.' : `Root: "${lo}" ${goRight ? '>' : '≤'} separator "${t.rootSep}" → go ${goRight ? 'right' : 'left'}.` };
  fr.push(f);
  const ii = goRight ? 1 : 0;
  const inn = t.internal[ii];
  let c = 0;
  // strict '>' so duplicates of lo that start in an earlier leaf are not skipped
  if (lo !== null) while (c < inn.sep.length && lo > inn.sep[c]) c++;
  let leaf = inn.children[c];
  f = { ...f, node: `i${ii}`, visited: [...f.visited, `i${ii}`], nodes: 2, narr: `Internal node: separators [${inn.sep.join(', ')}] → child leaf ${leaf + 1}.` };
  fr.push(f);
  f = { ...f, node: `l${leaf}`, visited: [...f.visited, `l${leaf}`], nodes: 3, narr: `Leaf ${leaf + 1}: binary-search for the first key ≥ ${lo ?? '−∞'}.` };
  fr.push(f);
  let pos = lo === null ? 0 : t.leaves[leaf].findIndex((e) => e.key >= lo);
  if (pos < 0) pos = t.leaves[leaf].length;
  let count = 0;
  while (true) {
    if (pos >= t.leaves[leaf].length) {
      if (leaf + 1 >= t.leaves.length) { f = { ...f, entry: undefined, narr: 'End of the leaf chain.' }; fr.push(f); break; }
      leaf++; pos = 0;
      f = { ...f, node: `l${leaf}`, visited: [...f.visited, `l${leaf}`], nodes: f.nodes + 1, narr: `Follow the leaf link → leaf ${leaf + 1} (sequential, no re-descent).` };
      fr.push(f);
      continue;
    }
    const e = t.leaves[leaf][pos];
    if ((p.hi !== null && e.key > p.hi) || (p.limit && count >= p.limit)) {
      f = { ...f, entry: [leaf, pos], entries: f.entries + 1, row: undefined, narr: p.limit ? `Have ${p.limit} rows in index order → stop. No sort needed.` : `Key "${e.key}" > upper bound "${p.hi}" → stop.` };
      fr.push(f);
      break;
    }
    count++;
    if (covering) {
      f = { ...f, entry: [leaf, pos], entries: f.entries + 1, matched: [...f.matched, e.rowId], row: undefined, narr: `Entry "${e.key}" — covering index: the value is in the leaf, no table lookup.` };
      fr.push(f);
    } else {
      f = { ...f, entry: [leaf, pos], entries: f.entries + 1, row: undefined, narr: `Entry "${e.key}" → row pointer #${e.rowId}.` };
      fr.push(f);
      f = { ...f, row: e.rowId, read: [...f.read, e.rowId], matched: [...f.matched, e.rowId], lookups: f.lookups + 1, narr: `Table lookup: fetch row #${e.rowId} (random I/O).` };
      fr.push(f);
    }
    pos++;
  }
  fr.push({ ...f, done: true, row: undefined, narr: `Done: ${f.nodes} index pages, ${f.lookups} table lookups, ${f.matched.length} row(s) returned.` });
  return fr;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (m) setR(m.matches); }, []);
  return r;
}

export default function IndexScanVisual() {
  const [pid, setPid] = useState('eq');
  const [mode, setMode] = useState<'scan' | 'index'>('index');
  const [covering, setCovering] = useState(false);
  const p = PRESETS.find((x) => x.id === pid)!;
  const canCover = !!p.coverSql;
  const cov = covering && canCover;
  const tree = useMemo(() => buildTree(p), [p]);
  const frames = useMemo(() => {
    if (mode === 'scan') return scanFrames(p);
    if (!p.usable) return scanFrames(p, 'Index can\'t be used for a seek.');
    return seekFrames(p, tree, cov);
  }, [p, mode, cov, tree]);
  const scanCost = useMemo(() => costOf(scanFrames(p)[scanFrames(p).length - 1]), [p]);
  const idxCost = useMemo(() => (p.usable ? costOf(seekFrames(p, tree, cov).slice(-1)[0]) : null), [p, tree, cov]);

  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= frames.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, frames.length - 1)), (reduced ? 350 : 700) / speed);
    return () => clearTimeout(t);
  }, [playing, i, frames, speed, reduced]);
  const f = frames[Math.min(i, frames.length - 1)];
  const showTree = mode === 'index' && p.usable;
  const sql = cov ? p.coverSql! : p.sql;

  return (
    <section class="index-scan-visual" aria-label="Full table scan versus B+-tree index seek">
      <div class="index-scan-visual-presets" role="group" aria-label="Query">
        {PRESETS.map((x) => (
          <button type="button" key={x.id} aria-pressed={pid === x.id} class={pid === x.id ? 'on' : ''} onClick={() => setPid(x.id)}>{x.label}</button>
        ))}
      </div>
      <pre class="index-scan-visual-sql"><code>{sql}</code></pre>
      <div class="index-scan-visual-opts">
        <div class="seg" role="group" aria-label="Access path">
          <button type="button" aria-pressed={mode === 'scan'} class={mode === 'scan' ? 'on' : ''} onClick={() => setMode('scan')}>Full table scan</button>
          <button type="button" aria-pressed={mode === 'index'} class={mode === 'index' ? 'on' : ''} onClick={() => setMode('index')}>Index seek</button>
        </div>
        <label class={canCover ? '' : 'dis'}>
          <input type="checkbox" checked={cov} disabled={!canCover} onChange={(e) => setCovering((e.target as HTMLInputElement).checked)} /> Covering index (select only indexed columns)
        </label>
        <span class="idx">Index: <code>{p.index}</code></span>
      </div>
      <p class={`index-scan-visual-why${p.usable ? '' : ' bad'}`}>{p.why}</p>

      <div class="index-scan-visual-stats">
        <div><b>{f.rows + f.lookups}</b><span>table rows read</span></div>
        <div><b>{f.nodes}</b><span>index pages</span></div>
        <div><b>{f.matched.length}</b><span>rows matched</span></div>
        <div><b>{costOf(f)}</b><span>cost so far</span></div>
      </div>
      <div class="index-scan-visual-cmp">
        <span>Final cost (illustrative units): scan <b>{scanCost}</b> · index {idxCost === null ? <b class="bad">n/a</b> : <b class={idxCost < scanCost ? 'good' : 'bad'}>{idxCost}</b>}
          {idxCost !== null && (idxCost < scanCost ? ' → optimizer picks the index' : ' → optimizer picks the full scan')}</span>
        <small>row read = 1 · index page = 1 · random table lookup = 4 · sort = 1/row</small>
      </div>

      {showTree && (
        <div class="index-scan-visual-tree" aria-label="B+-tree">
          <div class="lvl">
            <div class={`node${f.node === 'root' ? ' cur' : ''}${f.visited.includes('root') ? ' vis' : ''}`}><small>root</small><span>{tree.rootSep.replace('@mail.io', '')}</span></div>
          </div>
          <div class="lvl">
            {tree.internal.map((n, k) => (
              <div key={k} class={`node${f.node === `i${k}` ? ' cur' : ''}${f.visited.includes(`i${k}`) ? ' vis' : ''}`}><small>internal</small><span>{n.sep.map((x) => x.replace('@mail.io', '')).join(' | ')}</span></div>
            ))}
          </div>
          <div class="leaves">
            {tree.leaves.map((l, k) => (
              <div key={k} class={`leaf${f.node === `l${k}` ? ' cur' : ''}${f.visited.includes(`l${k}`) ? ' vis' : ''}`}>
                <small>leaf {k + 1} {k < tree.leaves.length - 1 ? '→' : ''}</small>
                {l.map((e, j) => (
                  <span key={j} class={f.entry && f.entry[0] === k && f.entry[1] === j ? 'hit' : ''}>{e.key.replace('@mail.io', '')}<i>#{e.rowId}</i></span>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      <div class="index-scan-visual-table" aria-label="Table users (heap)">
        <small>table <code>users</code> — 40 rows (cell shows {p.col})</small>
        <div class="cells">
          {ROWS.map((r) => (
            <span key={r.id} class={`cell${f.row === r.id ? ' cur' : ''}${f.matched.includes(r.id) ? ' m' : f.read.includes(r.id) ? ' r' : ''}`}>
              <i>#{r.id}</i>{p.show(r)}
            </span>
          ))}
        </div>
      </div>

      <div class="index-scan-visual-ctrl">
        <button type="button" aria-label="Step back" disabled={i === 0} onClick={() => { setPlaying(false); setI(Math.max(0, i - 1)); }}>◀</button>
        <button type="button" class="primary" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying(!playing); }}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" aria-label="Step forward" disabled={i >= frames.length - 1} onClick={() => { setPlaying(false); setI(Math.min(frames.length - 1, i + 1)); }}>▶</button>
        <button type="button" onClick={() => { setPlaying(false); setI(frames.length - 1); }}>⏭ End</button>
        <button type="button" onClick={() => { setPlaying(false); setI(0); }}>↺ Reset</button>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
          <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option>
        </select>
        <span class="count">{i + 1}/{frames.length}</span>
      </div>
      <p class="index-scan-visual-narr" aria-live="polite">{f.narr}</p>
    </section>
  );
}
