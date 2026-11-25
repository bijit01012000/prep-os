/** @jsxImportSource preact */
// Visualize v1.3 — "cells" kind: DSA techniques and data-structure internals as chunky isometric cells
// (docs/VISUALIZE.md § v1.3 kinds). Structures: array · grid (DP tables) · list · tree · graph · buckets.
// Every point is a SNAPSHOT (values, highlighted / discarded / found / rejected cells, pointer pins, a window band,
// variables, a note). Tapping a point animates to its snapshot; the overview shows the most telling snapshot.
import { useMemo, useRef } from 'preact/hooks';
import type { SceneProps, VStep } from './types';
import { VizDefs, prism, iso, poly, textW, type Pt } from './shapes';
import { useSize, camera, type Box } from './camera';
import { Chip, XBadge, OkBadge, r1 } from './kindkit';

export type Ref = number | [number, number];
export interface CellsPointer { id: string; label: string; color?: 'accent' | 'accent-2' | 'info' | 'warning' | 'success' | 'danger' }
export interface CellsVar { id: string; label: string }
export interface CellsStep extends VStep {
  at?: Record<string, Ref | null>; values?: Record<string, string>; cells?: string[];
  hl?: Ref[]; dim?: Ref[]; ok?: Ref[]; bad?: Ref[];
  range?: { from: Ref; to: Ref; label?: string }; edges?: [number, number][]; links?: Record<string, number | null>;
  vars?: Record<string, string>; note?: string;
}
export interface CellsSceneT {
  id: string; title: string; kind: 'cells'; source?: string;
  structure: 'array' | 'grid' | 'list' | 'tree' | 'graph' | 'buckets';
  cells?: string[];                                     // array · list
  rows?: string[][]; rowLabels?: string[]; colLabels?: string[];   // grid
  nodes?: { v: string; parent?: number; side?: 'L' | 'R'; x?: number; y?: number }[]; // tree (parent/side) · graph (x,y)
  edges?: { from: number; to: number; label?: string; directed?: boolean }[];         // graph
  buckets?: string[][]; bucketLabels?: string[];        // buckets: chain values per bucket
  pointers?: CellsPointer[]; vars?: CellsVar[];
  complexity?: { label: string; value: string }[];
  overview?: number;                                    // point index whose snapshot is the overview (default: last)
  showIndex?: boolean;                                  // array/list index labels (default true)
  steps: CellsStep[];
}

const U = 54, H = 20;
const key = (r: Ref) => (Array.isArray(r) ? `${r[0]},${r[1]}` : String(r));
type Cell = { k: string; x: number; y: number; v: string; kind: 'cube' | 'disc' | 'slot'; idx?: string };

/** Disc (coin) node for trees and graphs, centred at the origin. */
function Disc({ r = 23, h = 12 }: { r?: number; h?: number }) {
  const ry = r * 0.5;
  return (
    <g>
      <ellipse class="vz-shadow" cx="4" cy={ry + 4} rx={r + 12} ry={ry + 6} />
      <path class="vz-f vz-f-f" d={`M${-r} 0V${h}A${r} ${ry} 0 0 0 ${r} ${h}V0Z`} />
      <path class="vz-gloss" d={`M${-r} 0V${h}A${r} ${ry} 0 0 0 ${r} ${h}V0Z`} />
      <ellipse class="vz-f vz-f-t" cx="0" cy="0" rx={r} ry={ry} />
    </g>
  );
}

function layout(sc: CellsSceneT) {
  const cells: Cell[] = [];
  const lines: { a: string; b: string; label?: string; directed?: boolean; key: string }[] = [];
  const marks: { x: number; y: number; text: string; cls?: string }[] = [];
  const S = (x: number, y: number, z = 0) => { const [sx, sy] = iso(x, y, z); return { x: sx, y: sy }; };
  switch (sc.structure) {
    case 'array': case 'list': {
      const step = sc.structure === 'list' ? U * 2 : U;
      (sc.cells ?? []).forEach((v, i) => { const p = S(i * step, 0); cells.push({ k: String(i), x: p.x, y: p.y, v, kind: 'cube', idx: sc.showIndex === false ? undefined : String(i) }); });
      break;
    }
    case 'grid': {
      (sc.rows ?? []).forEach((row, r) => row.forEach((v, c) => { const p = S(c * U, r * U); cells.push({ k: `${r},${c}`, x: p.x, y: p.y, v, kind: 'cube' }); }));
      (sc.rowLabels ?? []).forEach((t, r) => { const p = S(-U * 0.95, r * U); marks.push({ x: p.x, y: p.y + 4, text: t }); });
      (sc.colLabels ?? []).forEach((t, c) => { const p = S(c * U, -U * 0.95); marks.push({ x: p.x, y: p.y + 4, text: t }); });
      break;
    }
    case 'buckets': {
      (sc.buckets ?? []).forEach((chain, b) => {
        const p = S(0, b * U * 1.05);
        cells.push({ k: `b${b}`, x: p.x, y: p.y, v: sc.bucketLabels?.[b] ?? String(b), kind: 'slot' });
        chain.forEach((v, j) => { const q = S((j + 1) * U * 1.75, b * U * 1.05); cells.push({ k: `${b},${j}`, x: q.x, y: q.y, v, kind: 'cube' }); lines.push({ a: j ? `${b},${j - 1}` : `b${b}`, b: `${b},${j}`, directed: true, key: `${b}:${j}` }); });
      });
      break;
    }
    case 'tree': {
      const ns = sc.nodes ?? [];
      const kids = ns.map(() => ({ L: -1, R: -1, c: [] as number[] }));
      let root = 0;
      ns.forEach((n, i) => { if (n.parent === undefined || n.parent < 0) root = i; else { const k = kids[n.parent]; if (!k) return; if (n.side === 'L') k.L = i; else if (n.side === 'R') k.R = i; else k.c.push(i); } });
      let order = 0; const pos: { x: number; d: number }[] = ns.map(() => ({ x: 0, d: 0 }));
      const walk = (i: number, d: number) => {
        const k = kids[i]; const rest = k.c;
        const left = k.L >= 0 ? [k.L] : rest.slice(0, Math.floor(rest.length / 2));
        const right = k.R >= 0 ? [k.R] : rest.slice(Math.floor(rest.length / 2));
        if (k.L >= 0 && k.R < 0 && rest.length) right.push(...rest);
        left.forEach((c) => walk(c, d + 1));
        pos[i] = { x: order++, d };
        right.forEach((c) => walk(c, d + 1));
      };
      if (ns.length) walk(root, 0);
      ns.forEach((n, i) => { cells.push({ k: String(i), x: pos[i].x * 66, y: pos[i].d * 92, v: n.v, kind: 'disc' }); if (n.parent !== undefined && n.parent >= 0) lines.push({ a: String(n.parent), b: String(i), key: `${n.parent}-${i}` }); });
      break;
    }
    case 'graph': {
      (sc.nodes ?? []).forEach((n, i) => cells.push({ k: String(i), x: (n.x ?? i) * 132, y: (n.y ?? 0) * 106, v: n.v, kind: 'disc' }));
      (sc.edges ?? []).forEach((e) => lines.push({ a: String(e.from), b: String(e.to), label: e.label, directed: e.directed, key: `${e.from}-${e.to}` }));
      break;
    }
  }
  return { cells, lines, marks, byK: new Map(cells.map((c) => [c.k, c])) };
}

export default function CellsScene({ scene: raw, active, replay, reduced, label }: SceneProps<any>) {
  const sc = raw as CellsSceneT;
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrapRef);
  const L = useMemo(() => layout(sc), [sc]);
  const ptrs = sc.pointers ?? [];
  const lanes = new Map(ptrs.map((p, i) => [p.id, i]));
  const ov = Math.min(Math.max(sc.overview ?? sc.steps.length - 1, 0), sc.steps.length - 1);
  const snap = (active >= 0 ? sc.steps[active] : sc.steps[ov]) ?? ({} as CellsStep);
  const isCube = sc.structure !== 'tree' && sc.structure !== 'graph';
  let lane = 28;                                        // pin lane spacing; grows with the label scale (below)
  const tall = (p: number) => (isCube ? H : 6) + 58 + p * lane;

  // values for this snapshot
  const vals = new Map(L.cells.map((c) => [c.k, c.v]));
  if (snap.cells && (sc.structure === 'array' || sc.structure === 'list')) snap.cells.forEach((v, i) => vals.set(String(i), v));
  for (const [k2, v] of Object.entries(snap.values ?? {})) vals.set(k2.replace(/\s+/g, ''), v);
  const S = (xs?: Ref[]) => new Set((xs ?? []).map(key));
  const hl = S(snap.hl), dim = S(snap.dim), ok = S(snap.ok), bad = S(snap.bad);
  const onEdges = new Set((snap.edges ?? []).flatMap(([a, b]) => [`${a}-${b}`, `${b}-${a}`]));

  // camera: fixed for the whole scene so snapshots compare in place
  const pinTop = ptrs.length ? tall(ptrs.length - 1) + 16 : 26;
  const xs = L.cells.map((c) => c.x), ys = L.cells.map((c) => c.y);
  const all: Box = L.cells.length
    ? [Math.min(...xs) - (isCube ? 92 : 56), Math.min(...ys) - pinTop - 10, Math.max(...xs) + (isCube ? 66 : 56), Math.max(...ys) + (isCube ? 92 : 56)]
    : [0, 0, 100, 100];
  for (const m of L.marks) { all[0] = Math.min(all[0], m.x - 40); all[1] = Math.min(all[1], m.y - 20); }
  const narrow = w < 620;
  // legibility floor: chips, pins and index labels never render below their design size on screen (cap 2.2×)
  const kOf = (sc: number) => Math.round(Math.min(2.2, Math.max(1, 1 / sc)) * 100) / 100;
  const k0 = kOf(camera(w, h, all, null, 0, narrow ? 1.15 : 1.3).s);
  if (ptrs.length > 1 && k0 > 1) { lane = 28 * k0; all[1] -= (lane - 28) * (ptrs.length - 1); }
  const cam = camera(w, h, all, null, 0, narrow ? 1.15 : 1.3);
  const k = kOf(cam.s);

  const base: Pt[] = [[-U / 2 + 3, -U / 2 + 3], [U / 2 - 3, -U / 2 + 3], [U / 2 - 3, U / 2 - 3], [-U / 2 + 3, U / 2 - 3]];
  const listBase: Pt[] = [[-U / 2 + 3, -U / 2 + 6], [U / 2 + 16, -U / 2 + 6], [U / 2 + 16, U / 2 - 6], [-U / 2 + 3, U / 2 - 6]];
  const order = [...L.cells].sort((a, b) => a.y - b.y || a.x - b.x);

  // list links (with per-snapshot overrides)
  const listLinks = sc.structure === 'list' ? (sc.cells ?? []).map((_, i) => {
    const o = snap.links?.[String(i)];
    const to = o === undefined ? (i + 1 < (sc.cells ?? []).length ? i + 1 : null) : o;
    return { from: i, to };
  }) : [];

  const band = (() => {
    if (!snap.range || !(sc.structure === 'array' || sc.structure === 'list' || sc.structure === 'grid')) return null;
    const a = key(snap.range.from).split(',').map(Number), b = key(snap.range.to).split(',').map(Number);
    const st = sc.structure === 'list' ? U * 2 : U;
    let x0: number, x1: number, y0: number, y1: number;
    if (sc.structure === 'grid') { x0 = Math.min(a[1], b[1]) * U - U / 2 - 7; x1 = Math.max(a[1], b[1]) * U + U / 2 + 7; y0 = Math.min(a[0], b[0]) * U - U / 2 - 7; y1 = Math.max(a[0], b[0]) * U + U / 2 + 7; }
    else { x0 = Math.min(a[0], b[0]) * st - U / 2 - 7; x1 = Math.max(a[0], b[0]) * st + U / 2 + 7 + (sc.structure === 'list' ? 18 : 0); y0 = -U / 2 - 7; y1 = U / 2 + 7; }
    const mid = iso((x0 + x1) / 2, y1 + 34);
    return { x0, x1, y0, y1, label: snap.range.label, lx: mid[0], ly: mid[1] };
  })();

  return (
    <div class={`vz-canvas-svg vk-cells vk-s-${sc.structure}${active >= 0 ? ' has-focus' : ''}`} ref={wrapRef}>
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} width="100%" height="100%" role="img" aria-label={label}>
        <VizDefs id="vz" />
        <g class="vz-world" style={{ transform: `translate(${r1(cam.tx)}px, ${r1(cam.ty)}px) scale(${Math.round(cam.s * 1000) / 1000})` }}>
          <rect class="vz-floor" x={all[0] - 1200} y={all[1] - 900} width={all[2] - all[0] + 2400} height={all[3] - all[1] + 1800} />

          {/* tray under arrays / grids */}
          {(sc.structure === 'array' || sc.structure === 'grid') && L.cells.length > 0 && (() => {
            const maxC = sc.structure === 'grid' ? Math.max(...(sc.rows ?? [[]]).map((r) => r.length)) - 1 : (sc.cells ?? []).length - 1;
            const maxR = sc.structure === 'grid' ? (sc.rows ?? []).length - 1 : 0;
            return <g class="vk-tray">{prism([[-U / 2 - 10, -U / 2 - 10], [maxC * U + U / 2 + 10, -U / 2 - 10], [maxC * U + U / 2 + 10, maxR * U + U / 2 + 10], [-U / 2 - 10, maxR * U + U / 2 + 10]], -10, 10, '', 'tray')}</g>;
          })()}

          {/* window / search-space band on the floor */}
          {band && (
            <g class="vk-bandg">
              <g transform={`matrix(0.8660254 0.5 -0.8660254 0.5 0 0)`}>
                <rect class="vk-band" x="0" y="0" width="1" height="1" vector-effect="non-scaling-stroke" style={{ transform: `translate(${r1(band.x0)}px, ${r1(band.y0)}px) scale(${r1(band.x1 - band.x0)}, ${r1(band.y1 - band.y0)})` }} />
              </g>
              {band.label && <Chip x={band.lx} y={band.ly + (isCube ? 30 : 0)} text={band.label} cls="vk-band-chip" k={k} />}
            </g>
          )}

          {/* tree / graph / bucket lines */}
          {L.lines.map((ln) => {
            const a = L.byK.get(ln.a), b = L.byK.get(ln.b);
            if (!a || !b) return null;
            const on = onEdges.has(ln.key) || onEdges.has(`${ln.a}-${ln.b}`);
            const dimmed = dim.has(ln.a) || dim.has(ln.b);
            if (sc.structure === 'buckets') {
              const [sx, sy] = iso(0, 0, H / 2), A = { x: a.x + U * 0.42 * 0.866 + sx, y: a.y + U * 0.42 * 0.5 + sy }, B = { x: b.x - U * 0.48 * 0.866, y: b.y - U * 0.48 * 0.5 - H / 2 };
              return <path key={ln.key} class={`vk-link${on ? ' is-on' : ''}${dimmed ? ' is-dim' : ''}`} d={`M${r1(A.x)} ${r1(A.y)}L${r1(B.x)} ${r1(B.y)}`} marker-end="url(#vz-arr)" />;
            }
            const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
            const A = { x: a.x + ux * 26, y: a.y + 6 + uy * 18 }, B = { x: b.x - ux * (ln.directed ? 32 : 26), y: b.y + 6 - uy * (ln.directed ? 22 : 18) };
            return (
              <g key={ln.key} class={`vk-link${on ? ' is-on' : ''}${dimmed ? ' is-dim' : ''}`}>
                {on && <path class="vk-link-glow" d={`M${r1(A.x)} ${r1(A.y)}L${r1(B.x)} ${r1(B.y)}`} />}
                <path d={`M${r1(A.x)} ${r1(A.y)}L${r1(B.x)} ${r1(B.y)}`} marker-end={ln.directed ? (on ? 'url(#vz-arr-on)' : 'url(#vz-arr)') : undefined} />
                {ln.label && <Chip x={(A.x + B.x) / 2} y={(A.y + B.y) / 2} text={ln.label} k={k} cls={on ? 'is-on' : ''} />}
              </g>
            );
          })}

          {/* list next-arrows */}
          {listLinks.map(({ from, to }) => {
            const a = L.byK.get(String(from)); if (!a) return null;
            const [ox, oy] = iso(U / 2 + 7, 0, H);
            const A = { x: a.x + ox, y: a.y + oy };
            const dimmed = dim.has(String(from));
            if (to === null || to === undefined) {
              const [nx, ny] = iso(U * 1.05, 0, H * 0.5);
              return <g key={`ln${from}`} class={`vk-link vk-null${dimmed ? ' is-dim' : ''}`}><path d={`M${r1(A.x)} ${r1(A.y)}L${r1(a.x + nx)} ${r1(a.y + ny)}`} marker-end="url(#vz-arr)" /><Chip x={a.x + nx + 16} y={a.y + ny + 9} text="null" k={k} /></g>;
            }
            const b = L.byK.get(String(to)); if (!b) return null;
            const [bx, by] = iso(-U / 2 + 2, 0, H * 0.55);
            const B = { x: b.x + bx, y: b.y + by };
            const far = Math.abs(to - from) !== 1;
            const lift = far ? 46 + Math.abs(to - from) * 12 : 0;
            const d = far ? `M${r1(A.x)} ${r1(A.y)}C${r1(A.x)} ${r1(A.y - lift)} ${r1(B.x)} ${r1(B.y - lift)} ${r1(B.x)} ${r1(B.y)}` : `M${r1(A.x)} ${r1(A.y)}L${r1(B.x)} ${r1(B.y)}`;
            const changed = snap.links?.[String(from)] !== undefined;
            return <g key={`ln${from}`} class={`vk-link${changed ? ' is-on' : ''}${dimmed ? ' is-dim' : ''}`}>{changed && <path class="vk-link-glow" d={d} />}<path d={d} marker-end={changed ? 'url(#vz-arr-on)' : 'url(#vz-arr)'} /></g>;
          })}

          {/* cells */}
          {order.map((c) => {
            const v = vals.get(c.k) ?? '';
            const st = `${hl.has(c.k) ? ' is-hl' : ''}${dim.has(c.k) ? ' is-dim' : ''}${ok.has(c.k) ? ' is-ok' : ''}${bad.has(c.k) ? ' is-bad' : ''}`;
            const fs0 = v.length > 4 ? 12 : v.length > 3 ? 14 : 17, fs = Math.round(fs0 * Math.max(1, Math.min(11 / (fs0 * cam.s), 1.6)) * 10) / 10;
            const topY = c.kind === 'disc' ? 0 : -H;
            return (
              <g key={`${sc.id}-${c.k}`} class={`vk-cell vk-cell--${c.kind}${st}`} transform={`translate(${r1(c.x)} ${r1(c.y)})`}>
                <g class="vk-cell-in">
                  {c.kind === 'disc' ? <Disc /> : (
                    <>
                      <ellipse class="vz-shadow" cx="6" cy="6" rx={U * 0.95} ry={U * 0.5} />
                      {prism(sc.structure === 'list' ? listBase : base, 0, c.kind === 'slot' ? H + 8 : H, c.kind === 'slot' ? 'vk-slotf' : '', c.k)}
                      {sc.structure === 'list' && <path class="vk-divider" d={`M${iso(U / 2 - 4, -U / 2 + 6, H).join(' ')}L${iso(U / 2 - 4, U / 2 - 6, H).join(' ')}`} />}
                      {sc.structure === 'list' && <circle class="vk-nextdot" cx={r1(iso(U / 2 + 7, 0, H)[0])} cy={r1(iso(U / 2 + 7, 0, H)[1])} r="3.4" />}
                    </>
                  )}
                  <text key={`v-${v}-${replay}`} class="vk-val" x="0" y={r1(topY + (c.kind === 'slot' ? -8 : 0) + fs * 0.36)} text-anchor="middle" style={{ fontSize: `${fs}px` }}>{v}</text>
                  {ok.has(c.k) && <OkBadge x={c.kind === 'disc' ? 20 : 28} y={c.kind === 'disc' ? -16 : -H - 18} />}
                  {bad.has(c.k) && <XBadge x={c.kind === 'disc' ? 20 : 28} y={c.kind === 'disc' ? -16 : -H - 18} />}
                </g>
                {c.idx !== undefined && (() => { const [ix, iy] = iso(0, U / 2 + 9 + 8 * k); return <text class="vk-idx" x={r1(ix)} y={r1(iy + 4 * k)} text-anchor="middle" style={{ fontSize: `${r1(11.5 * k)}px` }}>{c.idx}</text>; })()}
              </g>
            );
          })}

          {/* axis labels (grid rows/cols) */}
          {L.marks.map((m, i) => <text key={`mk${i}`} class="vk-axis" x={r1(m.x)} y={r1(m.y)} text-anchor="middle">{m.text}</text>)}

          {/* pointer pins (slide between snapshots) */}
          {ptrs.map((p) => {
            const ref = snap.at?.[p.id];
            const c = ref === null || ref === undefined ? undefined : L.byK.get(key(ref));
            const lane = lanes.get(p.id) ?? 0, tl = tall(lane);
            const top = c?.kind === 'disc' ? -12 : c?.kind === 'slot' ? -H - 8 - 17 : -H - 17; // stand on the back half of the top face, behind the value
            const pw = textW(p.label, 12, true) + 18;
            const x = c?.x ?? 0, y = c?.y ?? 0;
            return (
              <g key={`pin-${p.id}`} class={`vk-pin${c ? '' : ' is-off'}`} style={{ '--pc': `var(--${p.color ?? 'accent'})`, transform: `translate(${r1(x)}px, ${r1(y)}px)` } as any}>
                <path class="vk-pin-stem" d={`M0 ${top - 2}V${-tl + 11}`} />
                <path class="vk-pin-foot" d={`M-6 ${top}l6 -4l6 4l-6 4Z`} />
                <g transform={`translate(0 ${-tl}) scale(${k})`}>
                  <rect class="vk-pin-head" x={r1(-pw / 2)} y="-12" width={r1(pw)} height="24" rx="12" />
                  <text class="vk-pin-t" x="0" y="4.5" text-anchor="middle">{p.label}</text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* note (top-left), variables + complexity dock (bottom) */}
      {snap.note && <p key={`note-${active}-${replay}`} class={`vk-note vk-note--${snap.tag ?? 'key'}`}>{snap.note}</p>}
      {((sc.vars?.length ?? 0) > 0 || (sc.complexity?.length ?? 0) > 0) && (
        <div class="vk-dock">
          {(sc.vars ?? []).map((vr) => { const val = snap.vars?.[vr.id]; return <span key={vr.id} class={`vk-var${val === undefined ? ' is-empty' : ''}`}><small>{vr.label}</small><b key={`${val}-${replay}`}>{val ?? '—'}</b></span>; })}
          {(sc.complexity ?? []).map((c, i) => <span key={`cx${i}`} class="vk-cx"><small>{c.label}</small><b>{c.value}</b></span>)}
        </div>
      )}
    </div>
  );
}
