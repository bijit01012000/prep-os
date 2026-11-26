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

const GAP = 34;
const chipW = (q: MapQuestion) => Math.max(textW(q.label, 14.2) + (q.n ? textW(q.n, 11.5, true) + 18 : 0) + (q.href ? 22 : 0) + 26, 90);
const hexBase = (r: number): Pt[] => Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 3 + Math.PI / 6), r * Math.sin((i * Math.PI) / 3 + Math.PI / 6)] as Pt);
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Groups = a cluster platform + its question chips hanging off a spine (file-tree style). Rows of groups around
 *  the hub: ≤ 4 clusters → one row under the hub; more → a row above (chips stacked upward) and a row below.
 *  `ks` scales chips (and the room they take) so they stay ≥ 11 px on screen once the camera fits the map. */
function layout(sc: MapSceneT, ks: number, twoRows = sc.clusters.length > 4) {
  const CH = 38 * ks, PL = 104 + 42 * ks;
  const qs = new Map<string, MapQuestion[]>(sc.clusters.map((c) => [c.id, []]));
  for (const q of sc.questions) qs.get(q.cluster)?.push(q);
  const gwOf = (c: MapCluster) => Math.max(160 * ks, 34 + Math.max(0, ...(qs.get(c.id) ?? []).map((q) => chipW(q) * ks)));
  const ghOf = (c: MapCluster) => PL + (qs.get(c.id)?.length ?? 0) * CH;
  const cl = new Map<string, { x: number; y: number; dir: 1 | -1; spineX: number; box: Box; spine: [number, number] }>();
  const chip = new Map<string, { x: number; y: number; w: number }>();
  const put = (c: MapCluster, gx0: number, edge: number, dir: 1 | -1) => {
    const gw = gwOf(c), gh = ghOf(c), items = qs.get(c.id) ?? [];
    const py = dir > 0 ? edge + 44 : edge - 76;            // platform centre
    const spineX = gx0 + 14, x0 = gx0 + 32;
    const ys = items.map((_, i) => (dir > 0 ? edge + PL + i * CH : edge - PL - (items.length - 1 - i) * CH));
    items.forEach((q, i) => chip.set(q.id, { x: x0, y: ys[i], w: chipW(q) }));
    const pillHalf = ((textW(c.label, 13) + 22) / 2) * ks;   // the platform's label pill is scaled by ks around x = gx0 + 56
    const left = Math.min(gx0 - 14, gx0 + 56 - pillHalf - 6);
    const box: Box = dir > 0 ? [left, edge - 4, gx0 + gw + 6, edge + gh] : [left, edge - gh, gx0 + gw + 6, edge + 4];
    const far = ys.length ? (dir > 0 ? Math.max(...ys) : Math.min(...ys)) : py;
    cl.set(c.id, { x: gx0 + 56, y: py, dir, spineX, box, spine: [py + dir * 26, far] });
  };
  const row = (list: MapCluster[], edge: number, dir: 1 | -1) => {
    const ws = list.map(gwOf); const total = ws.reduce((a, b) => a + b, 0) + GAP * Math.max(0, list.length - 1);
    let x = -total / 2;
    list.forEach((c, i) => { put(c, x, edge, dir); x += ws[i] + GAP; });
  };
  if (!twoRows || sc.clusters.length < 2) row(sc.clusters, 104, 1);
  else {
    const half = Math.floor(sc.clusters.length / 2);
    row(sc.clusters.slice(0, half), -78, -1);
    row(sc.clusters.slice(half), 104, 1);
  }
  const all = unionBox([...[...cl.values()].map((c) => c.box), [-100, -70, 100, 70] as Box])!;
  return { cl, chip, qs, all, ks };
}

/** Phones (< 640 px), or any canvas too small for ≥ 11 px chips: the map as real HTML — cluster cards with their question chips as lists (legible, scrollable). */
function MapList({ sc, st, onC, qLit, qDim, cDim, hrefOf }: { sc: MapSceneT; st?: MapStep; onC: Set<string>; qLit: (q: MapQuestion) => boolean; qDim: (q: MapQuestion) => boolean; cDim: (id: string) => boolean; hrefOf: (h: string) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const first = st ? el.querySelector<HTMLElement>('.vk-mapl-cl.is-on') : null;
    const top = first ? Math.max(0, el.scrollTop + first.getBoundingClientRect().top - el.getBoundingClientRect().top - 8) : 0;
    try { el.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch { el.scrollTop = top; }
  }, [st]);
  return (
    <div class="vk-mapl" ref={ref}>
      {sc.center?.label && (
        <p class="vk-mapl-hub">
          <svg viewBox="-16 -16 32 32" width="30" height="30" aria-hidden="true" focusable="false"><Glyph name={sc.center.icon ?? 'book'} size={26} sticker cls="vk-hub-ic" /></svg>
          <b>{sc.center.label}</b>
        </p>
      )}
      {sc.clusters.map((c) => (
        <section key={c.id} class={`vk-mapl-cl vz-tier-${c.tier ?? 'app'}${onC.has(c.id) ? ' is-on' : ''}${cDim(c.id) ? ' is-dim' : ''}`} aria-label={c.label}>
          <h3 class="vk-mapl-h">
            <svg viewBox="-16 -16 32 32" width="28" height="28" aria-hidden="true" focusable="false"><Glyph name={c.icon ?? 'puzzle'} size={24} sticker cls="vk-cl-ic" /></svg>
            {c.label}
          </h3>
          <ul class="vk-mapl-qs">
            {sc.questions.filter((q) => q.cluster === c.id).map((q) => {
              const inner = <>{q.n && <span class="vk-mapl-n">{q.n}</span>}<span class="vk-mapl-t">{q.label}</span>{q.href && <span class="vk-mapl-go" aria-hidden="true">↗</span>}</>;
              const cls = `vk-mapl-q${qLit(q) ? ' is-on' : ''}${qDim(q) ? ' is-dim' : ''}`;
              return (
                <li key={q.id}>
                  {q.href ? <a class={cls} href={hrefOf(q.href)} title={q.q ?? q.label}>{inner}</a> : <span class={cls} title={q.q ?? q.label}>{inner}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

export default function MapScene({ scene: raw, active, replay, label }: SceneProps<any>) {
  const sc = raw as MapSceneT;
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrapRef);
  const narrow = w < 640;
  // legibility floor: re-lay the map until chips land at ≥ 11 px (12.5 px design size × chip scale × camera)
  const L = useMemo(() => {
    // effective chip px = 11.5 (smallest chip text, the Q badge) × chip scale × camera scale; it rises monotonically with
    // the chip scale, so binary-search the smallest scale that reaches 11 px. If even the cap can't, use the HTML list.
    const eff = (lay: ReturnType<typeof layout>) => 11.5 * lay.ks * camera(w, h, lay.all, null, 0, 1.1).s;
    // try one row and two rows (above + below the hub); keep the arrangement that needs the smallest chip scale
    const fit = (two: boolean) => {
      const one = layout(sc, 1, two);
      if (eff(one) >= 11.05) return one;
      if (eff(layout(sc, 2.6, two)) < 10.95) return null;
      let lo = 1, hi = 2.6;
      for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (eff(layout(sc, mid, two)) >= 11.05) hi = mid; else lo = mid; }
      return layout(sc, Math.ceil(hi * 100) / 100, two);
    };
    const pref = sc.clusters.length > 4;
    const cands = [fit(pref), sc.clusters.length >= 3 ? fit(!pref) : null].filter((x): x is ReturnType<typeof layout> => !!x);
    if (!cands.length) return { ...layout(sc, 2.6, pref), tooSmall: true };
    const best = cands.reduce((a, b) => (b.ks < a.ks - 0.05 ? b : a));
    return { ...best, tooSmall: false };
  }, [sc, w, h]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []); // "#anchor" hrefs need the lesson URL from the page, known after hydration
  const hrefOf = (hr: string) => (hr.startsWith('#') && !mounted ? hr : appHref(hr)); // app paths are base-prefixed from the first render

  const st = active >= 0 ? (sc.steps[active] as MapStep | undefined) : undefined;
  const onC = new Set(st?.clusters ?? []), onQ = new Set(st?.questions ?? []);
  for (const id of onQ) { const q = sc.questions.find((x) => x.id === id); if (q) onC.add(q.cluster); }
  const qLit = (q: MapQuestion) => (st ? (onQ.size ? onQ.has(q.id) : onC.has(q.cluster)) : false);
  const qDim = (q: MapQuestion) => !!st && !qLit(q);
  const cDim = (id: string) => !!st && !onC.has(id);

  if (narrow || L.tooSmall) {
    return (
      <div class={`vz-canvas-svg vk-map vk-map--list${st ? ' has-focus' : ''}`} ref={wrapRef} role="group" aria-label={label}>
        <MapList sc={sc} st={st} onC={onC} qLit={qLit} qDim={qDim} cDim={cDim} hrefOf={hrefOf} />
      </div>
    );
  }

  const hub = { x: 0, y: 0 };
  const all = L.all;
  const maxS = 1.1;
  const overview = camera(w, h, all, null, 0, maxS);
  let cam = overview;
  if (st && onC.size) {
    const sel = unionBox([...onC].map((id) => L.cl.get(id)?.box).filter((b): b is Box => !!b));
    if (sel) cam = camera(w, h, sel, null, 0, Math.min(maxS, overview.s * 1.3));
  }
  const ks = L.ks;
  const scaleAt = (x: number, y: number, s: number) => (s !== 1 ? `translate(${r1(x)} ${r1(y)}) scale(${s}) translate(${r1(-x)} ${r1(-y)})` : undefined);

  const trunk = (c: { x: number; y: number }) => `M0 0C0 ${r1(c.y * 0.55)} ${c.x} ${r1(c.y * 0.45)} ${c.x} ${c.y}`;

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
            {sc.center?.label && <g transform={scaleAt(0, 30, ks)}><LabelPill text={sc.center.label} y={30} /></g>}
          </g>

          {/* cluster platforms */}
          {sc.clusters.map((c, i) => {
            const p = L.cl.get(c.id)!; const on = onC.has(c.id);
            return (
              <g key={`${sc.id}-${c.id}`} transform={`translate(${p.x} ${p.y})`} class={`vz-node vk-cluster vz-tier-${c.tier ?? 'app'}${on ? ' is-focus' : ''}${cDim(c.id) ? ' is-dim' : ''}`}>
                {on && <ellipse key={`ring-${active}-${replay}`} class="vz-ring" cx="0" cy="8" rx="64" ry="28" />}
                <g class="vz-node-in is-enter" style={{ animationDelay: `${Math.min(i * 80, 560)}ms` }}>
                  <g class="vz-lift">
                    <ellipse class="vz-shadow" cx="5" cy="14" rx="60" ry="24" />
                    {prism(rect(-34, 34, -34, 34), 0, 16, '', 'cp')}
                    <Glyph name={c.icon ?? 'puzzle'} x={0} y={-30} size={38} sticker cls="vk-cl-ic" />
                  </g>
                  <g transform={scaleAt(0, 42, ks)}><LabelPill text={c.label} y={42} cls={on ? 'is-focus' : ''} /></g>
                </g>
              </g>
            );
          })}

          {/* question chips */}
          {sc.questions.map((q) => {
            const p = L.chip.get(q.id); if (!p) return null;
            const x0 = p.x;
            const tier = sc.clusters.find((x) => x.id === q.cluster)?.tier ?? 'app';
            const nW = q.n ? textW(q.n, 11.5, true) + 12 : 0;
            const body = (
              <g transform={scaleAt(x0, p.y, ks)}><g class="vk-qchip-in">
                <rect class="vk-qchip-sh" x={x0} y={p.y - 13} width={p.w} height="28" rx="14" />
                <rect class="vk-qchip-bg" x={x0} y={p.y - 15} width={p.w} height="28" rx="14" />
                {q.n && <><rect class="vk-qn" x={x0 + 5} y={p.y - 10} width={nW} height="18" rx="9" /><text class="vk-qn-t" x={x0 + 5 + nW / 2} y={p.y + 3} text-anchor="middle">{q.n}</text></>}
                <text class="vk-q-t" x={x0 + 12 + (q.n ? nW + 2 : 0)} y={p.y + 3.5}>{q.label}</text>
                {q.href && <g class="vk-q-go" transform={`translate(${x0 + p.w - 16} ${p.y - 1})`}><circle r="8" /><path d="M-3 3L3 -3M-1.5 -3H3V1.5" /></g>}
              </g></g>
            );
            const cls = `vk-qchip vz-tier-${tier}${qLit(q) ? ' is-on' : ''}${qDim(q) ? ' is-dim' : ''}${q.href ? ' is-link' : ''}`;
            const title = q.q ?? q.label;
            return q.href ? (
              <a key={q.id} class={cls} href={hrefOf(q.href)} aria-label={`${title} — ${q.href.startsWith('/visualize/') ? 'open its visual' : 'open in lesson'}`}>
                <title>{title}</title>{body}
              </a>
            ) : <g key={q.id} class={cls}><title>{title}</title>{body}</g>;
          })}
        </g>
      </svg>
    </div>
  );
}
