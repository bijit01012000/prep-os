/** @jsxImportSource preact */
// Visualize — "flow" scene (v1.2): the COMPLETE diagram is drawn up front; selecting a point highlights its
// nodes/edges (others dim) and plays its packets. Portrait phones transpose the grid so flows run top → bottom.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FlowScene as FlowSceneT, VFlow, SceneProps } from './types';
import { NodeArt, LabelPill, VizDefs, artFor, ART_TOP, textW, type Art } from './shapes';
import { useSize, camera, unionBox, type Box } from './camera';

export const FLOW_MS = 1150;
type P = { x: number; y: number };
interface Geo { p0: P; c1: P; c2: P; p3: P; d: string }
const bez = (g: Geo, t: number): P => {
  const u = 1 - t;
  return {
    x: u * u * u * g.p0.x + 3 * u * u * t * g.c1.x + 3 * u * t * t * g.c2.x + t * t * t * g.p3.x,
    y: u * u * u * g.p0.y + 3 * u * u * t * g.c1.y + 3 * u * t * t * g.c2.y + t * t * t * g.p3.y,
  };
};
const r1 = (n: number) => Math.round(n * 10) / 10;
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

function edgeGeo(a: P, b: P, artA: Art, artB: Art, off: number): Geo {
  const ay = a.y - ART_TOP[artA] * 0.42, by = b.y - ART_TOP[artB] * 0.42;
  const dx = b.x - a.x, dy = b.y - a.y;
  let p0: P, p3: P, c1: P, c2: P;
  if (Math.abs(dx) >= Math.abs(dy) * 0.8) {
    const sx = Math.sign(dx) || 1;
    p0 = { x: a.x + sx * 60, y: ay + off }; p3 = { x: b.x - sx * 62, y: by + off };
    const m = (p3.x - p0.x) * 0.5;
    c1 = { x: p0.x + m, y: p0.y }; c2 = { x: p3.x - m, y: p3.y };
  } else {
    const sy = Math.sign(dy) || 1;
    p0 = sy > 0 ? { x: a.x + off, y: a.y + 88 } : { x: a.x + off, y: a.y - ART_TOP[artA] - 10 };
    p3 = sy > 0 ? { x: b.x + off, y: b.y - ART_TOP[artB] - 12 } : { x: b.x + off, y: b.y + 90 };
    const m = (p3.y - p0.y) * 0.5;
    c1 = { x: p0.x, y: p0.y + m }; c2 = { x: p3.x, y: p3.y - m };
  }
  const d = `M${r1(p0.x)} ${r1(p0.y)}C${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(p3.x)} ${r1(p3.y)}`;
  return { p0, c1, c2, p3, d };
}

function Chip({ x, y, text, cls = '', k = 1 }: { x: number; y: number; text: string; cls?: string; k?: number }) {
  const w = textW(text, 13, true) + 16; // 13 world px → ≥ 11 px on screen with the label scale k
  return (
    <g class={`vz-chip ${cls}`} transform={`translate(${r1(x)} ${r1(y)}) scale(${k})`}>
      <rect x={r1(-w / 2)} y="-12" width={r1(w)} height="24" rx="12" />
      <text x="0" y="4.5" text-anchor="middle">{text}</text>
    </g>
  );
}

/** Packets riding the point's flows in sequence (rAF), looping; the riding edge glows. */
function Packets({ flows, geo, labels, replay, reduced, k }: { flows: VFlow[]; geo: Map<string, Geo>; labels: Map<string, string | undefined>; replay: number; reduced: boolean; k: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (reduced || !flows.length) return;
    let raf = 0; const start = performance.now();
    const cycle = flows.length * FLOW_MS + 1300;
    const tick = (now: number) => { setT((now - start) % cycle); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [flows, replay, reduced]);
  if (!flows.length) return null;
  if (reduced) {
    return (
      <g class="vz-packets">
        {flows.map((f, i) => { const g = geo.get(f.edge); if (!g) return null; const m = bez(g, 0.5); const lb = f.label ?? labels.get(f.edge); return (
          <g key={i} class={`vz-k-${f.kind ?? 'request'}`}>
            <path class="vz-edge-glow" d={g.d} />
            <circle class="vz-dot" cx={r1(m.x)} cy={r1(m.y)} r="7" />
            {lb && <Chip x={m.x} y={m.y - 22 * k} text={lb} cls="vz-chip--packet" k={k} />}
          </g>); })}
      </g>
    );
  }
  const i = Math.floor(t / FLOW_MS);
  const f = flows[i];
  const g = f && geo.get(f.edge);
  if (!f || !g) return null;
  const local = (t - i * FLOW_MS) / FLOW_MS;
  const at = (q: number) => bez(g, f.dir === 'back' ? 1 - ease(Math.min(Math.max(q, 0), 1)) : ease(Math.min(Math.max(q, 0), 1)));
  const lead = at(local);
  const label = f.label ?? labels.get(f.edge);
  return (
    <g class={`vz-packets vz-k-${f.kind ?? 'request'}`}>
      <path class="vz-edge-glow" d={g.d} />
      <path class="vz-edge-run" d={g.d} />
      {[0.16, 0.08].map((lag, n) => { const p = at(local - lag); return local - lag > 0 ? <circle key={n} class="vz-dot vz-dot--trail" cx={r1(p.x)} cy={r1(p.y)} r={3 + n} /> : null; })}
      <circle class="vz-dot" cx={r1(lead.x)} cy={r1(lead.y)} r="7" />
      {label && <Chip x={lead.x} y={lead.y - 24 * k} text={label} cls="vz-chip--packet" k={k} />}
    </g>
  );
}

/** Nodes/edges a point is about: focus + show + its flow endpoints + annotated nodes. */
export function pointScope(scene: FlowSceneT, i: number) {
  const st = scene.steps[i];
  const nodes = new Set<string>([...(st?.focus ?? []), ...(st?.show ?? [])]);
  const edges = new Set<string>();
  for (const f of st?.flow ?? []) { const e = scene.edges.find((x) => x.id === f.edge); if (e) { edges.add(e.id); nodes.add(e.from); nodes.add(e.to); } }
  for (const a of st?.annotations ?? []) nodes.add(a.node);
  return { nodes, edges, focus: new Set(st?.focus ?? []) };
}

type Rect = [number, number, number, number];
const hit = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

export default function FlowScene({ scene, active, replay, reduced, label }: SceneProps<FlowSceneT>) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrapRef);
  const xsU = new Set(scene.nodes.map((n) => n.x)).size, ysU = new Set(scene.nodes.map((n) => n.y)).size;
  const portrait = w < 620 && h > w * 0.85 && xsU > ysU;
  const narrow = w < 640;

  const layout = useMemo(() => {
    const xs = [...new Set(scene.nodes.map((n) => n.x))].sort((a, b) => a - b);
    const ys = [...new Set(scene.nodes.map((n) => n.y))].sort((a, b) => a - b);
    const CW = portrait ? 150 : 178, CH = portrait ? 150 : 168;
    const pos = new Map<string, P>(), art = new Map<string, Art>();
    for (const n of scene.nodes) {
      const cx = xs.indexOf(n.x), cy = ys.indexOf(n.y);
      pos.set(n.id, portrait ? { x: cy * CW, y: cx * CH } : { x: cx * CW, y: cy * CH });
      art.set(n.id, artFor(n.shape, n.icon));
    }
    const pairs = new Set(scene.edges.map((e) => `${e.from}>${e.to}`));
    const geo = new Map<string, Geo>();
    for (const e of scene.edges) {
      const a = pos.get(e.from), b = pos.get(e.to);
      if (!a || !b) continue;
      const off = pairs.has(`${e.to}>${e.from}`) ? (e.from < e.to ? -9 : 9) : 0;
      geo.set(e.id, edgeGeo(a, b, art.get(e.from)!, art.get(e.to)!, off));
    }
    return { pos, art, geo, labels: new Map(scene.edges.map((e) => [e.id, e.label])) };
  }, [scene, portrait]);

  // tap a node to zoom on it · pinch to zoom / pan (reset when the point or scene changes)
  const [zoomNode, setZoomNode] = useState<string | null>(null);
  const [user, setUser] = useState({ k: 1, dx: 0, dy: 0 });
  const [gesture, setGesture] = useState(false);
  useEffect(() => { setZoomNode(null); setUser({ k: 1, dx: 0, dy: 0 }); }, [scene, active, portrait]);
  const userRef = useRef(user); userRef.current = user;
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let g: { d0: number; k0: number; q: P } | null = null;
    const mid = (t: TouchList) => { const r = el.getBoundingClientRect(); return { x: (t[0].clientX + t[1].clientX) / 2 - r.left, y: (t[0].clientY + t[1].clientY) / 2 - r.top }; };
    const dist = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const u = userRef.current, m = mid(e.touches);
      g = { d0: dist(e.touches), k0: u.k, q: { x: (m.x - u.dx) / u.k, y: (m.y - u.dy) / u.k } };
      setGesture(true);
    };
    const move = (e: TouchEvent) => {
      if (!g || e.touches.length !== 2) return;
      e.preventDefault();
      const k = Math.min(3.5, Math.max(0.6, (g.k0 * dist(e.touches)) / g.d0)), m = mid(e.touches);
      setUser({ k, dx: m.x - k * g.q.x, dy: m.y - k * g.q.y });
    };
    const end = (e: TouchEvent) => { if (g && e.touches.length < 2) { g = null; setGesture(false); } };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end, { passive: true });
    el.addEventListener('touchcancel', end, { passive: true });
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, []);

  const st = active >= 0 ? scene.steps[active] : undefined;
  const scope = active >= 0 ? pointScope(scene, active) : null;
  const flows = useMemo(() => (st?.flow ?? []).filter((f) => layout.geo.has(f.edge)), [scene, active, layout]);
  const flowEdges = new Set(flows.map((f) => f.edge));

  const boxOf = (id: string): Box => { const p = layout.pos.get(id)!; return [p.x - 92, p.y - ART_TOP[layout.art.get(id)!] - 34, p.x + 96, p.y + 110]; };
  const all = unionBox(scene.nodes.map((n) => boxOf(n.id)))!;
  const maxS = narrow ? 1 : 1.1;
  const overview = camera(w, h, all, null, 0, maxS);
  const sel = scope ? unionBox([...scope.nodes].filter((id) => layout.pos.has(id)).map(boxOf)) : null;
  const fBox = scope && scope.focus.size ? unionBox([...scope.focus].filter((id) => layout.pos.has(id)).map(boxOf)) : null;
  let cam = zoomNode && layout.pos.has(zoomNode)
    ? camera(w, h, boxOf(zoomNode), null, 0, narrow ? 1.25 : 1.35)
    : sel ? camera(w, h, sel, fBox, Math.min(1, Math.max(overview.s, 0.9)), maxS) : overview;
  if (user.k !== 1 || user.dx || user.dy) cam = { s: cam.s * user.k, tx: cam.tx * user.k + user.dx, ty: cam.ty * user.k + user.dy };
  // on-screen label text ≥ 11 px on phones, ≥ 12 px on desktop (pill font is 13 world px)
  const lk = Math.round(Math.min(2.4, Math.max(1, (narrow ? 11 : 12) / (13 * cam.s))) * 100) / 100;
  const dimN = (id: string) => (scope ? !scope.nodes.has(id) : false);
  const dimE = (id: string, from: string, to: string) => (scope ? !(scope.edges.has(id) || (scope.focus.size > 0 && scope.nodes.has(from) && scope.nodes.has(to) && (scope.focus.has(from) || scope.focus.has(to)))) : false);
  // Overview annotations crowd small canvases → on phones (narrow) they appear only with their point.
  const annots = st ? (st.annotations ?? []) : lk > 1.3 || narrow ? [] : scene.steps.flatMap((s) => s.annotations ?? []).filter((a, i, arr) => arr.findIndex((b) => b.node === a.node && b.text === a.text) === i);
  const order = [...scene.nodes].sort((a, b) => layout.pos.get(a.id)!.y - layout.pos.get(b.id)!.y || layout.pos.get(a.id)!.x - layout.pos.get(b.id)!.x);

  // edge-label placement: slide along the edge (and off it) until the chip clears node art, node pills and other chips;
  // in the overview a label that can't be placed is hidden (it shows when its point is selected).
  const chips = useMemo(() => {
    const blocks: Rect[] = [];
    for (const n of scene.nodes) {
      const p = layout.pos.get(n.id)!, art = layout.art.get(n.id)!;
      blocks.push([p.x - 46, p.y - ART_TOP[art] - 6, p.x + 46, p.y + 30]);
      if (art !== 'note') { const pw = (Math.min(n.label.length, 17) * 13 * 0.56 + 42) * lk; blocks.push([p.x - pw / 2, p.y + 50, p.x + pw / 2, p.y + 54 + (n.label.length > 17 ? 42 : 28) * lk]); }
    }
    const placed: { id: string; x: number; y: number; text: string; e: typeof scene.edges[number] }[] = [];
    for (const e of scene.edges) {
      const g = layout.geo.get(e.id);
      if (!g || (!e.label && !e.rejected)) continue;
      const text = (e.rejected ? '✗ ' : '') + (e.label ?? '');
      const cw = (textW(text, 13, true) + 16) * lk, ch = 24 * lk;
      const horiz = Math.abs(g.p3.x - g.p0.x) > Math.abs(g.p3.y - g.p0.y);
      let spot: P | null = null;
      for (const t of [0.5, 0.38, 0.62, 0.28, 0.72]) {
        const m = bez(g, t);
        for (const off of horiz ? [0, 16 * lk, -16 * lk] : [0, 0.62 * cw, -0.62 * cw]) {
          const c = horiz ? { x: m.x, y: m.y + off } : { x: m.x + off, y: m.y };
          const r: Rect = [c.x - cw / 2, c.y - ch / 2, c.x + cw / 2, c.y + ch / 2];
          if (!blocks.some((b) => hit(r, b))) { spot = c; blocks.push(r); break; }
        }
        if (spot) break;
      }
      if (spot) placed.push({ id: e.id, x: spot.x, y: spot.y, text, e });
      else { const m = bez(g, 0.5); placed.push({ id: e.id, x: m.x, y: m.y, text, e: { ...e, label: e.label, id: '!' + e.id } }); }
    }
    return placed;
  }, [layout, lk, scene]);

  const onNode = (id: string) => setZoomNode((z) => (z === id ? null : id));

  return (
    <div class={`vz-canvas-svg${scope ? ' has-focus' : ''}${gesture ? ' is-gesture' : ''}`} ref={wrapRef}>
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} width="100%" height="100%" role="img" aria-label={label} onClick={(e) => { if (!(e.target as Element).closest?.('.vz-node')) setZoomNode(null); }}>
        <VizDefs id="vz" />
        <g class="vz-world" style={{ transform: `translate(${r1(cam.tx)}px, ${r1(cam.ty)}px) scale(${Math.round(cam.s * 1000) / 1000})` }}>
          <rect class="vz-floor" x={all[0] - 1200} y={all[1] - 900} width={all[2] - all[0] + 2400} height={all[3] - all[1] + 1800} />
          {scene.edges.map((e) => {
            const g = layout.geo.get(e.id);
            if (!g) return null;
            const on = flowEdges.has(e.id);
            return <path key={e.id} class={`vz-edge${e.style === 'dashed' ? ' vz-edge--dashed' : ''}${e.rejected ? ' vz-edge--rejected' : ''}${on ? ' is-on' : ''}${dimE(e.id, e.from, e.to) ? ' is-dim' : ''}`} d={g.d} marker-end={on ? 'url(#vz-arr-on)' : 'url(#vz-arr)'} />;
          })}
          {order.map((n, idx) => {
            const p = layout.pos.get(n.id)!, art = layout.art.get(n.id)!;
            const isF = !!scope?.focus.has(n.id) || zoomNode === n.id;
            return (
              <g key={`${scene.id}-${n.id}-${portrait ? 'p' : 'l'}`} transform={`translate(${p.x} ${p.y})`} class={`vz-node vz-tier-${n.tier ?? 'app'}${isF ? ' is-focus' : ''}${dimN(n.id) ? ' is-dim' : ''}${n.rejected ? ' is-rejected' : ''}`} onClick={() => onNode(n.id)}>
                {isF && <ellipse key={`ring-${active}-${replay}`} class="vz-ring" cx="0" cy="4" rx="70" ry="34" />}
                <g class="vz-node-in is-enter" style={{ animationDelay: `${Math.min(idx * 60, 600)}ms` }}>
                  <g class="vz-lift"><g transform={art === 'note' && lk > 1 ? `scale(${Math.min(lk, 1.8)})` : undefined}><NodeArt art={art} icon={n.icon} label={n.label} plinth={art !== 'note'} /></g></g>
                  {art !== 'note' && <g transform={lk !== 1 ? `translate(0 54) scale(${lk}) translate(0 -54)` : undefined}><LabelPill text={n.label} icon={n.icon} y={54} cls={isF ? 'is-focus' : ''} /></g>}
                  {n.rejected && (
                    <g class="vz-x" transform={`translate(36 ${-ART_TOP[art] + 2}) scale(${Math.min(lk, 1.6)})`}>
                      <circle r="14" /><path d="M-5.5 -5.5L5.5 5.5M5.5 -5.5L-5.5 5.5" />
                    </g>
                  )}
                </g>
              </g>
            );
          })}
          {chips.map((c) => {
            if (flowEdges.has(c.e.id.replace(/^!/, ''))) return null; // the packet carries the label
            const blocked = c.e.id.startsWith('!');
            const id = c.e.id.replace(/^!/, '');
            if (blocked && !(scope && scope.edges.has(id))) return null;
            return <Chip key={`l-${id}`} x={c.x} y={c.y} text={c.text} cls={`${c.e.rejected ? 'vz-chip--rejected' : ''}${dimE(id, c.e.from, c.e.to) ? ' is-dim' : ''}`} k={lk} />;
          })}
          {annots.filter((a) => layout.pos.has(a.node)).map((a, i) => {
            const p = layout.pos.get(a.node)!, top = ART_TOP[layout.art.get(a.node)!];
            return (
              <g key={`an-${active}-${i}-${replay}`} class={`vz-annot${dimN(a.node) ? ' is-dim' : ''}`}>
                <path class="vz-annot-leader" d={`M${p.x + 20} ${p.y - top + 4}L${p.x + 40} ${p.y - top - 16}`} />
                <Chip x={p.x + 40 + (textW(a.text, 13, true) / 2 + 8) * lk} y={p.y - top - 22} text={a.text} cls="vz-chip--annot" k={lk} />
              </g>
            );
          })}
          <Packets key={`${scene.id}-${active}`} flows={flows} geo={layout.geo} labels={layout.labels} k={lk} replay={replay} reduced={reduced} />
        </g>
      </svg>
    </div>
  );
}
