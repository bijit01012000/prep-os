/** @jsxImportSource preact */
// Visualize v1.3 — "map" kind: a concept map for Q&A banks and index pages (docs/VISUALIZE.md § v1.3 kinds).
// A hub, 3–7 illustrated cluster platforms, each with its question chips on a spine (one row under the hub, two rows
// for 5–7 clusters, two masonry columns on phones). A point lights its clusters / questions (others dim) and zooms to them; a chip with
// `href` links to the topic that visualizes it (/visualize/<subject>/<slug>/) or to a lesson anchor (#q-…).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SceneProps, VStep } from './types';
import { Glyph, LabelPill, VizDefs, prism, textW, type Pt } from './shapes';
import { useSize, camera, unionBox, type Box } from './camera';
import { r1, appHref } from './kindkit';

export interface MapCluster { id: string; label: string; icon?: string; tier?: string }
export interface MapQuestion { id: string; cluster: string; label: string; n?: string; q?: string; href?: string }
export interface MapStep extends VStep { clusters?: string[]; questions?: string[] }
export interface MapSceneT {
  id: string; title: string; kind: 'map'; source?: string;
  center?: { label: string; icon?: string };
  clusters: MapCluster[]; questions: MapQuestion[]; steps: MapStep[];
}

const CH = 38, GAP = 34, PL = 146;
const chipW = (q: MapQuestion) => Math.max(textW(q.label, 13.6) + (q.n ? textW(q.n, 10.5, true) + 18 : 0) + (q.href ? 22 : 0) + 26, 90);
const hexBase = (r: number): Pt[] => Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 3 + Math.PI / 6), r * Math.sin((i * Math.PI) / 3 + Math.PI / 6)] as Pt);
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Groups = a cluster platform + its question chips hanging off a spine (file-tree style). Rows of groups around
 *  the hub: ≤ 4 clusters → one row under the hub; more → a row above (chips stacked upward) and a row below.
 *  Phones: two masonry columns under the hub. */
function layout(sc: MapSceneT, narrow: boolean) {
  const qs = new Map<string, MapQuestion[]>(sc.clusters.map((c) => [c.id, []]));
  for (const q of sc.questions) qs.get(q.cluster)?.push(q);
  const gwOf = (c: MapCluster) => Math.max(160, 34 + Math.max(0, ...(qs.get(c.id) ?? []).map(chipW)));
  const ghOf = (c: MapCluster) => PL + (qs.get(c.id)?.length ?? 0) * CH;
  const cl = new Map<string, { x: number; y: number; dir: 1 | -1; spineX: number; box: Box; spine: [number, number] }>();
  const chip = new Map<string, { x: number; y: number; w: number }>();
  const put = (c: MapCluster, gx0: number, edge: number, dir: 1 | -1) => {
    const gw = gwOf(c), gh = ghOf(c), items = qs.get(c.id) ?? [];
    const py = dir > 0 ? edge + 44 : edge - 76;            // platform centre
    const spineX = gx0 + 14, x0 = gx0 + 32;
    const ys = items.map((_, i) => (dir > 0 ? edge + PL + i * CH : edge - PL - (items.length - 1 - i) * CH));
    items.forEach((q, i) => chip.set(q.id, { x: x0, y: ys[i], w: chipW(q) }));
    const box: Box = dir > 0 ? [gx0 - 14, edge - 4, gx0 + gw + 6, edge + gh] : [gx0 - 14, edge - gh, gx0 + gw + 6, edge + 4];
    const far = ys.length ? (dir > 0 ? Math.max(...ys) : Math.min(...ys)) : py;
    cl.set(c.id, { x: gx0 + 56, y: py, dir, spineX, box, spine: [py + dir * 26, far] });
  };
  const row = (list: MapCluster[], edge: number, dir: 1 | -1) => {
    const ws = list.map(gwOf); const total = ws.reduce((a, b) => a + b, 0) + GAP * Math.max(0, list.length - 1);
    let x = -total / 2;
    list.forEach((c, i) => { put(c, x, edge, dir); x += ws[i] + GAP; });
  };
  if (narrow) {
    const cols: { h: number; list: MapCluster[] }[] = [{ h: 0, list: [] }, { h: 0, list: [] }];
    for (const c of sc.clusters) { const col = cols[0].h <= cols[1].h ? cols[0] : cols[1]; col.list.push(c); col.h += ghOf(c) + GAP; }
    const w0 = Math.max(0, ...cols[0].list.map(gwOf)), w1 = Math.max(0, ...cols[1].list.map(gwOf));
    const xs = [-(w0 + w1 + GAP) / 2, -(w0 + w1 + GAP) / 2 + w0 + GAP];
    cols.forEach((col, ci) => { let y = 104; for (const c of col.list) { put(c, xs[ci], y, 1); y += ghOf(c) + GAP; } });
  } else if (sc.clusters.length <= 4) {
    row(sc.clusters, 104, 1);
  } else {
    const half = Math.floor(sc.clusters.length / 2);
    row(sc.clusters.slice(0, half), -78, -1);
    row(sc.clusters.slice(half), 104, 1);
  }
  return { cl, chip, qs };
}

export default function MapScene({ scene: raw, active, replay, label }: SceneProps<any>) {
  const sc = raw as MapSceneT;
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrapRef);
  const narrow = w < 620;
  const L = useMemo(() => layout(sc, narrow), [sc, narrow]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []); // hrefs that depend on the page (lesson URL) resolve after hydration

  const st = active >= 0 ? (sc.steps[active] as MapStep | undefined) : undefined;
  const onC = new Set(st?.clusters ?? []), onQ = new Set(st?.questions ?? []);
  for (const id of onQ) { const q = sc.questions.find((x) => x.id === id); if (q) onC.add(q.cluster); }
  const qLit = (q: MapQuestion) => (st ? (onQ.size ? onQ.has(q.id) : onC.has(q.cluster)) : false);
  const qDim = (q: MapQuestion) => !!st && !qLit(q);
  const cDim = (id: string) => !!st && !onC.has(id);

  const hub = { x: 0, y: 0 };
  const boxes = [...L.cl.values()].map((c) => c.box);
  const all = unionBox([...boxes, [-100, -70, 100, 70] as Box])!;
  const maxS = narrow ? 1 : 1.1;
  const overview = camera(w, h, all, null, 0, maxS);
  let cam = overview;
  if (st && onC.size) {
    const sel = unionBox([...onC].map((id) => L.cl.get(id)?.box).filter((b): b is Box => !!b));
    if (sel) cam = camera(w, h, sel, null, 0, Math.min(maxS, overview.s * (narrow ? 1.8 : 1.3)));
  }
  const k = Math.round(Math.min(1.3, Math.max(1, 0.78 / cam.s)) * 100) / 100;

  // phones stack clusters in columns: route each trunk down the column's left edge so it never crosses chips
  const trunk = (c: { x: number; y: number; box: Box }) => {
    if (!narrow) return `M0 0C0 ${r1(c.y * 0.55)} ${c.x} ${r1(c.y * 0.45)} ${c.x} ${c.y}`;
    const bx = c.box[0] - 4;
    return `M0 0C0 50 ${bx} 40 ${bx} 96V${c.y - 26}Q${bx} ${c.y} ${c.x - 30} ${c.y}`;
  };

  return (
    <div class={`vz-canvas-svg vk-map${st ? ' has-focus' : ''}`} ref={wrapRef}>
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} width="100%" height="100%" role="group" aria-label={label}>
        <VizDefs id="vz" />
        <g class="vz-world" style={{ transform: `translate(${r1(cam.tx)}px, ${r1(cam.ty)}px) scale(${Math.round(cam.s * 1000) / 1000})` }}>
          <rect class="vz-floor" x={all[0] - 1200} y={all[1] - 900} width={all[2] - all[0] + 2400} height={all[3] - all[1] + 1800} />

          {/* hub → cluster trunks */}
          {sc.clusters.map((c) => {
            const p = L.cl.get(c.id)!; const on = onC.has(c.id);
            return (
              <g key={`tr-${c.id}`} class={`vk-trunk vz-tier-${c.tier ?? 'app'}${cDim(c.id) ? ' is-dim' : ''}${on ? ' is-on' : ''}`}>
                <path class="vk-trunk-case" d={trunk(p)} /><path class="vk-trunk-fill" d={trunk(p)} />
                {on && <path class="vz-edge-run vk-run" d={trunk(p)} />}
              </g>
            );
          })}

          {/* cluster → question spines + branches */}
          {sc.clusters.map((c) => {
            const p = L.cl.get(c.id)!;
            const items = L.qs.get(c.id) ?? [];
            if (!items.length) return null;
            return <path key={`sp-${c.id}`} class={`vk-spine vz-tier-${c.tier ?? 'app'}${cDim(c.id) ? ' is-dim' : ''}`} d={`M${p.x - 30} ${r1(p.y + p.dir * 14)}Q${p.spineX} ${r1(p.y + p.dir * 20)} ${p.spineX} ${p.spine[0]}V${r1(p.spine[1] - p.dir * 14)}`} />;
          })}
          {sc.questions.map((q) => {
            const c = L.cl.get(q.cluster), p = L.chip.get(q.id); if (!c || !p) return null;
            const d = `M${c.spineX} ${r1(p.y - c.dir * 14)}Q${c.spineX} ${p.y} ${c.spineX + 14} ${p.y}H${p.x}`;
            const tier = sc.clusters.find((x) => x.id === q.cluster)?.tier ?? 'app';
            return <g key={`br-${q.id}`} class={`vk-branch vz-tier-${tier}${qDim(q) ? ' is-dim' : ''}${qLit(q) ? ' is-on' : ''}`}><path d={d} />{qLit(q) && <path class="vz-edge-run vk-run" d={d} />}</g>;
          })}

          {/* hub */}
          <g class={`vk-hub vz-tier-ext${st ? ' is-dim-soft' : ''}`} transform={`translate(${hub.x} ${hub.y})`}>
            <ellipse class="vz-shadow" cx="6" cy="16" rx="86" ry="34" />
            {prism(hexBase(62), 0, 18, '', 'hb')}
            {prism(hexBase(46), 18, 4, 'vz-f--inset', 'hi')}
            <Glyph name={sc.center?.icon ?? 'book'} x={0} y={-34} size={40} sticker cls="vk-hub-ic" />
            {sc.center?.label && <g transform={k !== 1 ? `translate(0 30) scale(${k}) translate(0 -30)` : undefined}><LabelPill text={sc.center.label} y={30} /></g>}
          </g>

          {/* cluster platforms */}
          {sc.clusters.map((c, i) => {
            const p = L.cl.get(c.id)!; const on = onC.has(c.id);
            return (
              <g key={`${sc.id}-${c.id}-${narrow ? 'n' : 'w'}`} transform={`translate(${p.x} ${p.y})`} class={`vz-node vk-cluster vz-tier-${c.tier ?? 'app'}${on ? ' is-focus' : ''}${cDim(c.id) ? ' is-dim' : ''}`}>
                {on && <ellipse key={`ring-${active}-${replay}`} class="vz-ring" cx="0" cy="8" rx="64" ry="28" />}
                <g class="vz-node-in is-enter" style={{ animationDelay: `${Math.min(i * 80, 560)}ms` }}>
                  <g class="vz-lift">
                    <ellipse class="vz-shadow" cx="5" cy="14" rx="60" ry="24" />
                    {prism(rect(-34, 34, -34, 34), 0, 16, '', 'cp')}
                    <Glyph name={c.icon ?? 'puzzle'} x={0} y={-30} size={38} sticker cls="vk-cl-ic" />
                  </g>
                  <g transform={k !== 1 ? `translate(0 42) scale(${k}) translate(0 -42)` : undefined}><LabelPill text={c.label} y={42} cls={on ? 'is-focus' : ''} /></g>
                </g>
              </g>
            );
          })}

          {/* question chips */}
          {sc.questions.map((q) => {
            const p = L.chip.get(q.id); if (!p) return null;
            const x0 = p.x;
            const tier = sc.clusters.find((x) => x.id === q.cluster)?.tier ?? 'app';
            const nW = q.n ? textW(q.n, 10.5, true) + 12 : 0;
            const body = (
              <g class="vk-qchip-in">
                <rect class="vk-qchip-sh" x={x0} y={p.y - 13} width={p.w} height="28" rx="14" />
                <rect class="vk-qchip-bg" x={x0} y={p.y - 15} width={p.w} height="28" rx="14" />
                {q.n && <><rect class="vk-qn" x={x0 + 5} y={p.y - 10} width={nW} height="18" rx="9" /><text class="vk-qn-t" x={x0 + 5 + nW / 2} y={p.y + 3} text-anchor="middle">{q.n}</text></>}
                <text class="vk-q-t" x={x0 + 12 + (q.n ? nW + 2 : 0)} y={p.y + 3.5}>{q.label}</text>
                {q.href && <g class="vk-q-go" transform={`translate(${x0 + p.w - 16} ${p.y - 1})`}><circle r="8" /><path d="M-3 3L3 -3M-1.5 -3H3V1.5" /></g>}
              </g>
            );
            const cls = `vk-qchip vz-tier-${tier}${qLit(q) ? ' is-on' : ''}${qDim(q) ? ' is-dim' : ''}${q.href ? ' is-link' : ''}`;
            const title = q.q ?? q.label;
            return q.href ? (
              <a key={q.id} class={cls} href={mounted ? appHref(q.href) : q.href} aria-label={`${title} — ${q.href.startsWith('/visualize/') ? 'open its visual' : 'open in lesson'}`}>
                <title>{title}</title>{body}
              </a>
            ) : <g key={q.id} class={cls}><title>{title}</title>{body}</g>;
          })}
        </g>
      </svg>
    </div>
  );
}
