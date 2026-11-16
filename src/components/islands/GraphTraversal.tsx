import { useEffect, useMemo, useState } from 'preact/hooks';
import './GraphTraversal.css';

type Algo = 'bfs' | 'dfs';
type Tool = 'start' | 'edge';
type Pt = { x: number; y: number };
type Edge = [number, number];
type Preset = { id: string; label: string; nodes: Pt[]; edges: Edge[]; start: number; note: string };

const W = 360, H = 230, R = 17;

const PRESETS: Preset[] = [
  {
    id: 'page', label: 'Lecture example (square)', start: 0,
    nodes: [{ x: 90, y: 55 }, { x: 270, y: 55 }, { x: 90, y: 175 }, { x: 270, y: 175 }],
    edges: [[0, 1], [0, 2], [1, 3], [2, 3]],
    note: 'adj = [[1,2],[0,3],[0,3],[1,2]], start = 0: BFS gives [0,1,2,3], DFS gives [0,1,3,2].',
  },
  {
    id: 'ring', label: 'Representation example (ring)', start: 0,
    nodes: [{ x: 90, y: 55 }, { x: 270, y: 55 }, { x: 270, y: 175 }, { x: 90, y: 175 }],
    edges: [[0, 1], [1, 2], [2, 3], [0, 3]],
    note: 'V = 4, edges = [[0,1],[1,2],[2,3],[0,3]] gives adj = [[1,3],[0,2],[1,3],[2,0]].',
  },
  {
    id: 'tree', label: 'Binary tree (7 nodes)', start: 0,
    nodes: [{ x: 180, y: 28 }, { x: 95, y: 98 }, { x: 265, y: 98 }, { x: 52, y: 195 }, { x: 138, y: 195 }, { x: 222, y: 195 }, { x: 308, y: 195 }],
    edges: [[0, 1], [0, 2], [1, 3], [1, 4], [2, 5], [2, 6]],
    note: 'A tree: BFS goes level by level, DFS dives down the left side first.',
  },
  {
    id: 'cycle', label: 'Cycle + tail (7 nodes)', start: 0,
    nodes: [{ x: 60, y: 60 }, { x: 150, y: 28 }, { x: 150, y: 120 }, { x: 60, y: 140 }, { x: 240, y: 75 }, { x: 310, y: 135 }, { x: 250, y: 195 }],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 5], [5, 6]],
    note: 'Contains a cycle, so "visited" is what stops the traversal from looping forever.',
  },
  {
    id: 'two', label: 'Two components', start: 0,
    nodes: [{ x: 50, y: 70 }, { x: 140, y: 30 }, { x: 140, y: 150 }, { x: 240, y: 60 }, { x: 310, y: 120 }, { x: 250, y: 190 }],
    edges: [[0, 1], [1, 2], [0, 2], [3, 4], [4, 5]],
    note: 'Disconnected: one traversal only reaches its own component. Tick "all components" for the driver loop.',
  },
  {
    id: 'grid', label: 'Grid 3 x 3', start: 0,
    nodes: [
      { x: 80, y: 40 }, { x: 180, y: 40 }, { x: 280, y: 40 },
      { x: 80, y: 115 }, { x: 180, y: 115 }, { x: 280, y: 115 },
      { x: 80, y: 190 }, { x: 180, y: 190 }, { x: 280, y: 190 },
    ],
    edges: [[0, 1], [1, 2], [3, 4], [4, 5], [6, 7], [7, 8], [0, 3], [3, 6], [1, 4], [4, 7], [2, 5], [5, 8]],
    note: 'In an unweighted graph the BFS level equals the fewest edges from the start.',
  },
];

type Frame = {
  visited: boolean[]; done: boolean[]; parent: number[]; level: number[];
  order: number[]; store: number[]; tree: Edge[];
  cur: number; nb: number; line: number; text: string; examined: number;
};

function buildAdj(n: number, edges: Edge[], directed: boolean): number[][] {
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (const [u, v] of edges) {
    adj[u].push(v);
    if (!directed) adj[v].push(u);
  }
  return adj;
}

const BFS_CODE = [
  'public List<Integer> bfs(int start, List<List<Integer>> adj, int V) {',
  '    List<Integer> order = new ArrayList<>();',
  '    boolean[] visited = new boolean[V];',
  '    Queue<Integer> q = new LinkedList<>();',
  '    q.add(start);',
  '    visited[start] = true;',
  '    while (!q.isEmpty()) {',
  '        int node = q.poll();',
  '        order.add(node);',
  '        for (int next : adj.get(node)) {',
  '            if (!visited[next]) {',
  '                visited[next] = true;',
  '                q.add(next);',
  '            }',
  '        }',
  '    }',
  '    return order;',
  '}',
];
const DFS_CODE = [
  'private void dfs(int node, List<List<Integer>> adj, boolean[] visited, List<Integer> order) {',
  '    visited[node] = true;',
  '    order.add(node);',
  '    for (int next : adj.get(node)) {',
  '        if (!visited[next]) dfs(next, adj, visited, order);',
  '    }',
  '}',
  '',
  'public List<Integer> dfsTraversal(int start, List<List<Integer>> adj, int V) {',
  '    List<Integer> order = new ArrayList<>();',
  '    boolean[] visited = new boolean[V];',
  '    dfs(start, adj, visited, order);',
  '    return order;',
  '}',
];

function plan(algo: Algo, n: number, adj: number[][], start: number, cover: boolean): Frame[] {
  const visited: boolean[] = Array(n).fill(false);
  const done: boolean[] = Array(n).fill(false);
  const parent: number[] = Array(n).fill(-2);
  const level: number[] = Array(n).fill(-1);
  const order: number[] = [];
  const tree: Edge[] = [];
  let store: number[] = [];
  let examined = 0;
  const frames: Frame[] = [];
  const push = (line: number, text: string, cur = -1, nb = -1) =>
    frames.push({ visited: visited.slice(), done: done.slice(), parent: parent.slice(), level: level.slice(), order: order.slice(), store: store.slice(), tree: tree.slice(), cur, nb, line, text, examined });
  const q = () => '[' + store.join(', ') + ']';

  const bfsFrom = (s: number) => {
    visited[s] = true; parent[s] = -1; level[s] = 0; store = [s];
    push(5, `Mark ${s} visited and enqueue it: queue = ${q()}. Level 0.`, -1);
    while (store.length) {
      const node = store.shift() as number;
      order.push(node);
      push(8, `Dequeue ${node} (front of the queue) and append it to the visit order. Now look at its neighbors: ${adj[node].length ? '[' + adj[node].join(', ') + ']' : 'none'}.`, node);
      for (const nx of adj[node]) {
        examined++;
        if (!visited[nx]) {
          visited[nx] = true; parent[nx] = node; level[nx] = level[node] + 1; store.push(nx); tree.push([node, nx]);
          push(12, `Neighbor ${nx} is unvisited: mark it visited NOW (at enqueue time), set parent = ${node}, level = ${level[nx]}, enqueue. queue = ${q()}.`, node, nx);
        } else {
          push(10, `Neighbor ${nx} is already visited (marked when it was enqueued) → skip. Marking at enqueue is what prevents duplicates in the queue.`, node, nx);
        }
      }
      done[node] = true;
      push(14, `All neighbors of ${node} handled. ${store.length ? `Next to dequeue: ${store[0]}.` : 'The queue is empty.'}`, node);
    }
  };

  const dfsFrom = (s: number) => {
    const rec = (node: number, depth: number, par: number) => {
      visited[node] = true; parent[node] = par; level[node] = depth; order.push(node); store.push(node);
      push(2, `dfs(${node}) is called: mark ${node} visited, add it to the order. Call-stack depth is now ${store.length}. Neighbors to try: ${adj[node].length ? '[' + adj[node].join(', ') + ']' : 'none'}.`, node);
      for (const nx of adj[node]) {
        examined++;
        if (!visited[nx]) {
          tree.push([node, nx]);
          push(4, `Neighbor ${nx} is unvisited → recurse: dfs(${nx}). We dive deeper before looking at ${node}'s other neighbors.`, node, nx);
          rec(nx, depth + 1, node);
        } else {
          push(4, `Neighbor ${nx} is already visited → skip (this is how DFS avoids cycling on cyclic graphs).`, node, nx);
        }
      }
      done[node] = true; store.pop();
      const back = store.length ? store[store.length - 1] : -1;
      push(5, `${node} has no unvisited neighbors left: dfs(${node}) returns. ${back >= 0 ? `Backtrack to dfs(${back}) and continue with its next neighbor.` : 'The call stack is empty.'}`, back);
    };
    rec(s, 0, -1);
  };

  const run = algo === 'bfs' ? bfsFrom : dfsFrom;
  push(algo === 'bfs' ? 0 : 8, `Start ${algo.toUpperCase()} from vertex ${start}. Adjacency lists were built from the edge list in insertion order, so neighbors are tried in that order.`, -1);
  run(start);
  if (cover) {
    for (let v = 0; v < n; v++) {
      if (!visited[v]) {
        push(algo === 'bfs' ? 6 : 11, `Driver loop: vertex ${v} is still unvisited → it lies in another component. Start a new ${algo.toUpperCase()} from ${v}.`, -1);
        run(v);
      }
    }
  }
  const unreached = visited.map((x, k) => (x ? -1 : k)).filter((k) => k >= 0);
  push(algo === 'bfs' ? 16 : 12, `Finished. Order = [${order.join(', ')}].${unreached.length ? ` Not reached from the start: [${unreached.join(', ')}] (different component or unreachable by direction) - a driver loop over all vertices would cover them.` : ''}`, -1);
  return frames;
}

function freeSpot(nodes: Pt[]): Pt | null {
  for (let tries = 0; tries < 200; tries++) {
    const p = { x: 36 + Math.round(Math.random() * (W - 72)), y: 30 + Math.round(Math.random() * (H - 60)) };
    if (nodes.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > 52)) return p;
  }
  return null;
}

const T = '︎';

export default function GraphTraversal() {
  const uid = 'g';
  const [presetId, setPresetId] = useState('page');
  const [nodes, setNodes] = useState<Pt[]>(PRESETS[0].nodes);
  const [edges, setEdges] = useState<Edge[]>(PRESETS[0].edges);
  const [directed, setDirected] = useState(false);
  const [start, setStart] = useState(0);
  const [algo, setAlgo] = useState<Algo>('bfs');
  const [cover, setCover] = useState(false);
  const [tool, setTool] = useState<Tool>('start');
  const [pending, setPending] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const n = nodes.length;
  const startV = Math.min(start, n - 1);
  const adj = useMemo(() => buildAdj(n, edges, directed), [n, edges, directed]);
  const frames = useMemo(() => plan(algo, n, adj, startV, cover), [algo, n, adj, startV, cover]);
  const count = frames.length;
  const fi = Math.min(i, count - 1);
  const fr = frames[fi];
  const totalDeg = adj.reduce((s, l) => s + l.length, 0);

  useEffect(() => { setI(0); setPlaying(false); }, [frames]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 1500 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const loadPreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id) || PRESETS[0];
    setPresetId(id); setNodes(p.nodes); setEdges(p.edges); setStart(p.start); setPending(null);
    setCover(id === 'two'); setDirected(false); setStatus(p.note);
  };
  const hasEdge = (u: number, v: number) => edges.some(([a, b]) => (a === u && b === v) || (!directed && a === v && b === u));
  const nodeAction = (k: number) => {
    setPlaying(false);
    if (tool === 'start') { setStart(k); setStatus(`Start vertex = ${k}.`); return; }
    if (pending === null) { setPending(k); setStatus(`Vertex ${k} selected - activate another vertex to add or remove the edge ${k}${directed ? ' → ' : ' - '}?`); return; }
    if (pending === k) { setPending(null); setStatus('Cancelled.'); return; }
    const u = pending;
    if (hasEdge(u, k)) {
      setEdges(edges.filter(([a, b]) => !((a === u && b === k) || (!directed && a === k && b === u))));
      setStatus(`Removed edge ${u}${directed ? ' → ' : ' - '}${k}.`);
    } else {
      setEdges([...edges, [u, k]]);
      setStatus(`Added edge ${u}${directed ? ' → ' : ' - '}${k}.`);
    }
    setPending(null);
    setPresetId('custom');
  };
  const addNode = () => {
    if (n >= 12) { setStatus('Maximum 12 vertices.'); return; }
    const p = freeSpot(nodes);
    if (!p) { setStatus('No free space for another vertex.'); return; }
    setNodes([...nodes, p]); setPresetId('custom'); setStatus(`Added vertex ${n}. Use "Add / remove edge" to connect it.`);
  };
  const removeNode = () => {
    if (n <= 2) { setStatus('Keep at least 2 vertices.'); return; }
    const last = n - 1;
    setNodes(nodes.slice(0, -1));
    setEdges(edges.filter(([a, b]) => a !== last && b !== last));
    if (start >= last) setStart(0);
    setPending(null); setPresetId('custom'); setStatus(`Removed vertex ${last} and its edges.`);
  };
  const clearEdges = () => { setEdges([]); setPending(null); setPresetId('custom'); setStatus('All edges removed.'); };

  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (fi >= count - 1) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const isTree = (u: number, v: number) => fr.tree.some(([a, b]) => (a === u && b === v) || (!directed && a === v && b === u));
  const isLook = (u: number, v: number) => fr.cur >= 0 && fr.nb >= 0 && ((fr.cur === u && fr.nb === v) || (!directed && fr.cur === v && fr.nb === u));

  const edgeGeom = (u: number, v: number) => {
    const a = nodes[u], b = nodes[v];
    const dx = b.x - a.x, dy = b.y - a.y; const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const off = directed ? 4 : 0;
    const px = -uy * off, py = ux * off;
    const x1 = a.x + ux * R + px, y1 = a.y + uy * R + py;
    const x2 = b.x - ux * (R + (directed ? 5 : 0)) + px, y2 = b.y - uy * (R + (directed ? 5 : 0)) + py;
    return { x1, y1, x2, y2 };
  };

  const isQueue = algo === 'bfs';
  const code = isQueue ? BFS_CODE : DFS_CODE;
  const done = fi >= count - 1;
  const rows = Array.from({ length: n }, (_, k) => k);

  return (
    <div class="graph-traversal" onKeyDown={onKey}>
      <div class="graph-traversal-seg" role="radiogroup" aria-label="Traversal">
        {(['bfs', 'dfs'] as Algo[]).map((a) => (
          <button type="button" key={a} role="radio" aria-checked={algo === a} class={algo === a ? 'is-on' : ''} onClick={() => setAlgo(a)}>
            {a === 'bfs' ? 'BFS (queue)' : 'DFS (recursion stack)'}
          </button>
        ))}
      </div>

      <div class="graph-traversal-form">
        <label>
          <span>Graph</span>
          <select value={presetId} onChange={(e) => loadPreset((e.currentTarget as HTMLSelectElement).value)}>
            {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            {presetId === 'custom' && <option value="custom">Custom (edited)</option>}
          </select>
        </label>
        <label>
          <span>Start vertex</span>
          <select value={String(startV)} onChange={(e) => { setStart(Number((e.currentTarget as HTMLSelectElement).value)); setPlaying(false); }}>
            {rows.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        <label class="graph-traversal-check"><input type="checkbox" checked={directed} onChange={(e) => { setDirected((e.currentTarget as HTMLInputElement).checked); setPresetId('custom'); }} /> Directed</label>
        <label class="graph-traversal-check"><input type="checkbox" checked={cover} onChange={(e) => setCover((e.currentTarget as HTMLInputElement).checked)} /> All components (driver loop)</label>
      </div>

      <div class="graph-traversal-edit" role="group" aria-label="Edit graph">
        <div class="graph-traversal-seg small" role="radiogroup" aria-label="Click tool">
          <button type="button" role="radio" aria-checked={tool === 'start'} class={tool === 'start' ? 'is-on' : ''} onClick={() => { setTool('start'); setPending(null); }}>Click = pick start</button>
          <button type="button" role="radio" aria-checked={tool === 'edge'} class={tool === 'edge' ? 'is-on' : ''} onClick={() => setTool('edge')}>Click = add / remove edge</button>
        </div>
        <button type="button" onClick={addNode}>+ Vertex</button>
        <button type="button" onClick={removeNode}>− Last vertex</button>
        <button type="button" onClick={clearEdges}>Clear edges</button>
      </div>
      <p class="graph-traversal-status" aria-live="polite">{status || (tool === 'edge' ? 'Activate two vertices to add (or remove) the edge between them.' : 'Activate a vertex to make it the start.')}</p>

      <div class="graph-traversal-canvas">
        <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Graph with ${n} vertices and ${edges.length} edges`}>
          <defs>
            {['base', 'tree', 'look'].map((k) => (
              <marker key={k} id={`gt-${uid}-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M0 0 L10 5 L0 10 z" class={`arrow-${k}`} />
              </marker>
            ))}
          </defs>
          {edges.map(([u, v], k) => {
            const g = edgeGeom(u, v);
            const kind = isLook(u, v) ? 'look' : isTree(u, v) ? 'tree' : 'base';
            return <line key={k} class={`edge edge-${kind}`} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} marker-end={directed ? `url(#gt-${uid}-${kind})` : undefined} />;
          })}
          {nodes.map((p, k) => {
            const inStore = fr.store.includes(k);
            const cls = [
              'node',
              fr.done[k] ? 'is-done' : '',
              fr.visited[k] && !fr.done[k] ? 'is-disc' : '',
              inStore ? 'is-store' : '',
              fr.cur === k ? 'is-cur' : '',
              fr.nb === k ? 'is-nb' : '',
              k === startV ? 'is-start' : '',
              pending === k ? 'is-pending' : '',
            ].join(' ');
            const oi = fr.order.indexOf(k);
            return (
              <g
                key={k} class={cls} tabIndex={0} role="button"
                aria-label={`Vertex ${k}${k === startV ? ', start' : ''}${fr.visited[k] ? ', visited' : ''}${tool === 'edge' ? ', activate to add or remove an edge' : ', activate to make it the start'}`}
                onClick={() => nodeAction(k)}
                onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); nodeAction(k); } }}
              >
                <circle cx={p.x} cy={p.y} r={R} />
                <text x={p.x} y={p.y + 5} text-anchor="middle" class="lbl">{k}</text>
                {oi >= 0 && (
                  <g class="badge">
                    <circle cx={p.x + R - 2} cy={p.y - R + 2} r="8.5" />
                    <text x={p.x + R - 2} y={p.y - R + 5.5} text-anchor="middle">{oi + 1}</text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
        <div class="graph-traversal-legend" aria-hidden="true">
          <span><i class="k-cur" />current</span>
          <span><i class="k-store" />{isQueue ? 'in queue' : 'on call stack'}</span>
          <span><i class="k-done" />finished</span>
          <span><i class="k-tree" />tree edge</span>
          <span>small badge = visit order</span>
        </div>
      </div>

      <div class="graph-traversal-narration" aria-live="polite">
        <b>Step {fi + 1}/{count}.</b> {fr.text}
      </div>

      <div class="graph-traversal-panels">
        <div class="graph-traversal-panel">
          <h4>{isQueue ? 'Queue (front → back)' : 'Call stack (top first)'}</h4>
          <div class={`graph-traversal-store ${isQueue ? 'is-queue' : 'is-stack'}`} aria-label={isQueue ? 'Queue contents' : 'Call stack contents'}>
            {fr.store.length === 0 && <span class="empty">empty</span>}
            {(isQueue ? fr.store : fr.store.slice().reverse()).map((v, k) => (
              <span key={`${v}-${k}`} class={`cell ${k === 0 ? 'is-front' : ''}`}>{isQueue ? v : `dfs(${v})`}</span>
            ))}
          </div>
          <h4>Visited order</h4>
          <div class="graph-traversal-order">{fr.order.length ? fr.order.map((v, k) => <span key={k} class="cell">{v}</span>) : <span class="empty">-</span>}</div>
          <dl class="graph-traversal-stats">
            <div><dt>visited</dt><dd>{fr.order.length}/{n}</dd></div>
            <div><dt>neighbor checks</dt><dd>{fr.examined}/{totalDeg}</dd></div>
            <div><dt>V + E</dt><dd>{n} + {edges.length}</dd></div>
          </dl>
          {done && <p class="muted">Each vertex is processed once and each adjacency entry is examined once - that is the O(V + E) cost{directed ? '' : ' (an undirected edge appears in two lists)'}.</p>}
        </div>

        <div class="graph-traversal-panel">
          <h4>Adjacency list</h4>
          <ul class="graph-traversal-adj" aria-label="Adjacency list">
            {rows.map((k) => (
              <li key={k} class={fr.cur === k ? 'is-cur' : ''}>
                <b>{k}</b> → [{adj[k].map((v, j) => <span key={j} class={fr.cur === k && fr.nb === v ? 'is-nb' : ''}>{j ? ', ' : ''}{v}</span>)}]
              </li>
            ))}
          </ul>
          <h4>Parent &amp; {isQueue ? 'level' : 'depth'}</h4>
          <table class="graph-traversal-table">
            <thead><tr><th>v</th><th>parent</th><th>{isQueue ? 'level' : 'depth'}</th></tr></thead>
            <tbody>
              {rows.map((k) => (
                <tr key={k} class={fr.cur === k ? 'is-cur' : ''}>
                  <td>{k}</td>
                  <td>{fr.parent[k] === -2 ? '·' : fr.parent[k] === -1 ? 'root' : fr.parent[k]}</td>
                  <td>{fr.level[k] < 0 ? '·' : fr.level[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="muted">{isQueue ? 'BFS level = fewest edges from the start in an unweighted graph - why BFS gives shortest paths.' : 'DFS depth is how deep the recursion went - NOT a shortest distance.'}</p>
        </div>

        <pre class="graph-traversal-code" aria-label={`Java code for ${algo.toUpperCase()}`}>
          {code.map((l, k) => <div key={k} class={k === fr.line ? 'is-line' : ''}>{l || ' '}</div>)}
        </pre>
      </div>

      <div class="graph-traversal-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={fi === 0} aria-label="Previous step">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={fi >= count - 1} aria-label="Next step">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="graph-traversal-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option>
            <option value="1">1×</option>
            <option value="2">2×</option>
            <option value="4">4×</option>
          </select>
        </label>
      </div>
    </div>
  );
}
