/** @jsxImportSource preact */
// Visualize v1.3 — "sequence" kind: who calls whom over time (docs/VISUALIZE.md § v1.3 kinds).
// Illustrated actor heads on plinths, lifelines, 3-D activation bars, message arrows with label chips, UML frames
// (loop / alt / opt), a rejected/trap message drawn red with ✗. Overview = the whole exchange; a point lights its
// span of messages (others dim), lifts its actors and plays packets along its messages in order.
import { useMemo, useRef } from 'preact/hooks';
import type { SceneProps, VStep, PacketKind } from './types';
import { NodeArt, LabelPill, VizDefs, artFor, ART_TOP, textW, wrap, Glyph, type Art } from './shapes';
import { useSize, camera, unionBox, type Box } from './camera';
import { Chip, XBadge, r1, ease, useClock, along, monoW, type P } from './kindkit';

export interface SeqActor { id: string; label: string; icon?: string; shape?: string; tier?: string }
export interface SeqMessage { id: string; from: string; to: string; label: string; kind?: PacketKind; reply?: boolean; async?: boolean; rejected?: boolean }
export interface SeqFrame { from: string; to: string; label?: string; kind?: 'loop' | 'alt' | 'opt' | 'par' }
export interface SeqStep extends Omit<VStep, 'annotations'> { msgs?: string[]; annotations?: { node?: string; msg?: string; text: string }[] }
export interface SequenceSceneT {
  id: string; title: string; kind: 'sequence'; source?: string;
  actors: SeqActor[]; messages: SeqMessage[]; frames?: SeqFrame[];
  activations?: { actor: string; from: string; to: string }[];
  steps: SeqStep[];
}

export const SEQ_MS = 1050;
const HEAD_TOP = 92, ROW0 = 156;

/** Activation intervals (message indexes) per actor: explicit list, else a call opens a bar on the callee that lasts
 *  while the callee keeps sending/receiving, and closes on its reply. */
function activations(sc: SequenceSceneT, idx: Map<string, number>) {
  const out: { actor: string; a: number; b: number }[] = [];
  if (sc.activations?.length) {
    for (const x of sc.activations) { const a = idx.get(x.from), b = idx.get(x.to); if (a !== undefined && b !== undefined) out.push({ actor: x.actor, a: Math.min(a, b), b: Math.max(a, b) }); }
    return out;
  }
  const ms = sc.messages;
  ms.forEach((m, i) => {
    if (m.reply || m.rejected || m.from === m.to) return;
    let b = i;
    for (let k = i + 1; k < ms.length; k++) {
      const n = ms[k];
      if (n.from !== m.to && n.to !== m.to) break;
      if (n.to === m.to && n.from === m.from && !n.reply) break; // a fresh call from the same caller
      b = k;
      if (n.reply && n.from === m.to) break;
    }
    out.push({ actor: m.to, a: i, b });
  });
  // the very first caller is "active" across its own outgoing chain
  const first = ms[0];
  if (first && !out.some((o) => o.actor === first.from)) {
    let b = 0;
    ms.forEach((n, k) => { if (n.from === first.from || n.to === first.from) b = k; });
    out.push({ actor: first.from, a: 0, b });
  }
  // merge overlaps per actor
  const merged: typeof out = [];
  for (const o of out.sort((p, q) => (p.actor < q.actor ? -1 : p.actor > q.actor ? 1 : p.a - q.a))) {
    const last = merged[merged.length - 1];
    if (last && last.actor === o.actor && o.a <= last.b + 1) last.b = Math.max(last.b, o.b);
    else merged.push({ ...o });
  }
  return merged;
}

/** Phone-width actor label: wraps at ~10 chars so neighbouring columns don't collide. */
function CompactPill({ text, icon, y, cls = '' }: { text: string; icon?: string; y: number; cls?: string }) {
  const lines = wrap(text, 10, 2);
  const tw = Math.max(...lines.map((l) => textW(l, 13)));
  const w = tw + (icon ? 18 : 0) + 18, h = lines.length > 1 ? 40 : 26, x0 = -w / 2;
  return (
    <g class={`vz-pill ${cls}`}>
      <rect class="vz-pill-bg" x={r1(x0)} y={y} width={r1(w)} height={h} rx="13" />
      {icon && <Glyph name={icon} x={x0 + 15} y={y + h / 2} size={13} cls="vz-pillicon" />}
      <text class="vz-pill-t" x={r1(x0 + 9 + (icon ? 18 : 0) + tw / 2)} y={y + (lines.length > 1 ? 16 : 17.5)} text-anchor="middle">
        {lines.map((l, i) => <tspan key={i} x={r1(x0 + 9 + (icon ? 18 : 0) + tw / 2)} dy={i ? 15 : 0}>{l}</tspan>)}
      </text>
    </g>
  );
}

export default function SequenceScene({ scene: raw, active, replay, reduced, label }: SceneProps<any>) {
  const scene = raw as SequenceSceneT;
  const wrapRef = useRef<HTMLDivElement>(null);
  const { w, h } = useSize(wrapRef);
  const narrow = w < 620;

  const L = useMemo(() => {
    const COL = narrow ? 158 : 204, ROW = narrow ? 54 : 56;
    const col = new Map<string, number>(), art = new Map<string, Art>();
    scene.actors.forEach((a, i) => { col.set(a.id, i * COL); art.set(a.id, artFor(a.shape ?? 'box', a.icon)); });
    const idx = new Map(scene.messages.map((m, i) => [m.id, i] as [string, number]));
    const rowY: number[] = []; let y = ROW0;
    scene.messages.forEach((m, i) => { if (i && scene.messages[i - 1].from === scene.messages[i - 1].to) y += 22; rowY.push(y); y += ROW; });
    const bottom = y + 6;
    const geo = new Map<string, P[]>();
    scene.messages.forEach((m, i) => {
      const a = col.get(m.from) ?? 0, b = col.get(m.to) ?? 0, yy = rowY[i];
      if (m.from === m.to) geo.set(m.id, [{ x: a + 8, y: yy - 8 }, { x: a + 56, y: yy - 8 }, { x: a + 56, y: yy + 18 }, { x: a + 10, y: yy + 18 }]);
      else { const s = Math.sign(b - a); geo.set(m.id, [{ x: a + s * 9, y: yy }, { x: b - s * 10, y: yy }]); }
    });
    const acts = activations(scene, idx);
    return { COL, ROW, col, art, idx, rowY, bottom, geo, acts };
  }, [scene, narrow]);

  const st = active >= 0 ? (scene.steps[active] as SeqStep | undefined) : undefined;
  const span = new Set(st?.msgs ?? []);
  const involved = new Set<string>(st?.focus ?? []);
  for (const id of span) { const m = scene.messages.find((x) => x.id === id); if (m) { involved.add(m.from); involved.add(m.to); } }
  for (const a of st?.annotations ?? []) if (a.node) involved.add(a.node);
  const scoped = !!st;

  // camera: overview = everything; a point zooms to its actors × its rows (heads kept when that costs little zoom)
  const xs = scene.actors.map((a) => L.col.get(a.id)!);
  const annRight = Math.max(0, ...scene.steps.flatMap((s: SeqStep) => s.annotations ?? []).map((a) => {
    if (!a.msg || !L.geo.has(a.msg)) return 0;
    return Math.max(...L.geo.get(a.msg)!.map((p) => p.x)) + 30 + (monoW(a.text) + 20) * (narrow ? 1.45 : 1.15); // chips scale up when zoomed out
  }));
  const all: Box = [Math.min(...xs) - 104, -HEAD_TOP - 10, Math.max(Math.max(...xs) + 104, annRight), L.bottom + 18];
  const maxS = narrow ? 1 : 1.08;
  const overview = camera(w, h, all, null, 0, maxS);
  let cam = overview;
  if (st) {
    const rows = [...span].map((id) => L.idx.get(id)).filter((i): i is number => i !== undefined);
    const cols = [...involved].map((id) => L.col.get(id)).filter((x): x is number => x !== undefined);
    if (cols.length) {
      const y0 = rows.length ? L.rowY[Math.min(...rows)] - 52 : ROW0 - 40, y1 = rows.length ? L.rowY[Math.max(...rows)] + 44 : ROW0 + 40;
      const rowsBox: Box = [Math.min(...cols) - 100, y0, Math.max(...cols) + 100 + (rows.some((r) => scene.messages[r].from === scene.messages[r].to) ? 40 : 0), y1];
      const withHeads: Box = [rowsBox[0], -HEAD_TOP - 6, rowsBox[2], rowsBox[3]];
      const lim = Math.min(maxS, overview.s * 1.7);
      const a = camera(w, h, withHeads, null, 0, lim), b = camera(w, h, rowsBox, null, 0, lim);
      cam = a.s >= b.s * 0.85 ? a : b;
    }
  }
  const k = Math.round(Math.min(1.45, Math.max(1, 0.8 / cam.s)) * 100) / 100;
  const headsHidden = cam.ty + 40 * cam.s < 0;

  // packets for the selected point (sequential, looping)
  const flows = (st?.msgs ?? []).map((id) => scene.messages.find((m) => m.id === id)).filter((m): m is SeqMessage => !!m && L.geo.has(m.id));
  const cycle = Math.max(1, flows.length) * SEQ_MS + 1200;
  const t = useClock(!reduced && flows.length > 0, cycle, [active, replay, scene.id]);

  const dimM = (id: string) => scoped && !span.has(id);
  const dimA = (id: string) => scoped && !involved.has(id);
  const annots = st ? (st.annotations ?? []) : cam.s < 0.5 ? [] : scene.steps.flatMap((s: SeqStep) => s.annotations ?? []).filter((a, i, arr) => arr.findIndex((b) => b.text === a.text && b.msg === a.msg && b.node === a.node) === i);
  const kindOf = (m: SeqMessage): PacketKind => m.rejected ? 'error' : m.kind ?? (m.reply ? 'response' : m.async ? 'async' : 'request');
  const pathD = (pts: P[]) => 'M' + pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L');

  return (
    <div class={`vz-canvas-svg vk-seq${scoped ? ' has-focus' : ''}`} ref={wrapRef}>
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(h)}`} width="100%" height="100%" role="img" aria-label={label}>
        <VizDefs id="vz" />
        <defs>
          <marker id="vk-arr-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="vk-arrowhead--bad" d="M0 1L9 5L0 9z" /></marker>
          <marker id="vk-arr-reply" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="vk-arrowhead--open" d="M1 1L9 5L1 9" /></marker>
        </defs>
        <g class="vz-world" style={{ transform: `translate(${r1(cam.tx)}px, ${r1(cam.ty)}px) scale(${Math.round(cam.s * 1000) / 1000})` }}>
          <rect class="vz-floor" x={all[0] - 1200} y={all[1] - 900} width={all[2] - all[0] + 2400} height={all[3] - all[1] + 1800} />

          {/* frames (loop / alt / opt) behind everything */}
          {(scene.frames ?? []).map((f, i) => {
            const a = L.idx.get(f.from), b = L.idx.get(f.to);
            if (a === undefined || b === undefined) return null;
            const ms = scene.messages.slice(Math.min(a, b), Math.max(a, b) + 1);
            const cx = ms.flatMap((m) => [L.col.get(m.from)!, L.col.get(m.to)!]);
            const self = ms.some((m) => m.from === m.to);
            const x0 = Math.min(...cx) - 62, x1 = Math.max(...cx) + (self ? 86 : 62);
            const y0 = L.rowY[Math.min(a, b)] - 40, y1 = L.rowY[Math.max(a, b)] + (self ? 38 : 22);
                        const on = scoped && ms.some((m) => span.has(m.id));
            return (
              <g key={`fr${i}`} class={`vk-frame vk-frame--${f.kind ?? 'loop'}${scoped && !on ? ' is-dim' : ''}`}>
                <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx="12" />
              </g>
            );
          })}

          {/* lifelines */}
          {scene.actors.map((a) => {
            const x = L.col.get(a.id)!;
            return <path key={`ll-${a.id}`} class={`vk-life${dimA(a.id) ? ' is-dim' : ''}`} d={`M${x} ${HEAD_TOP + 14}V${L.bottom}`} />;
          })}
          {/* lifeline feet */}
          {scene.actors.map((a) => { const x = L.col.get(a.id)!; return <rect key={`ft-${a.id}`} class={`vk-foot${dimA(a.id) ? ' is-dim' : ''}`} x={x - 14} y={L.bottom} width="28" height="7" rx="3.5" />; })}

          {/* activation bars: thin 3-D bars in the actor's colour */}
          {L.acts.map((o, i) => {
            const x = L.col.get(o.actor); if (x === undefined) return null;
            const y0 = L.rowY[o.a] - 12, y1 = L.rowY[o.b] + (scene.messages[o.b].from === scene.messages[o.b].to ? 30 : 12);
            const tier = scene.actors.find((a) => a.id === o.actor)?.tier ?? 'app';
            const on = scoped && involved.has(o.actor) && scene.messages.slice(o.a, o.b + 1).some((m) => span.has(m.id));
            return (
              <g key={`ac${i}`} class={`vk-act vz-tier-${tier}${scoped && !on ? ' is-dim' : ''}${on ? ' is-on' : ''}`}>
                <path class="vz-f vz-f-r" d={`M${x + 7} ${y0}l6 -4V${y1 - 4}l-6 4Z`} />
                <path class="vz-f vz-f-t" d={`M${x - 7} ${y0}l6 -4h14l-6 4Z`} />
                <rect class="vz-f vz-f-f" x={x - 7} y={y0} width="14" height={y1 - y0} />
              </g>
            );
          })}

          {/* messages */}
          {scene.messages.map((m, i) => {
            const pts = L.geo.get(m.id)!;
            const on = span.has(m.id);
            const kd = kindOf(m);
            const cls = `vk-msg vz-k-${kd}${m.reply ? ' vk-msg--reply' : ''}${m.async ? ' vk-msg--async' : ''}${m.rejected ? ' vk-msg--bad' : ''}${on ? ' is-on' : ''}${dimM(m.id) ? ' is-dim' : ''}`;
            const marker = m.rejected ? 'url(#vk-arr-bad)' : m.reply || m.async ? 'url(#vk-arr-reply)' : on ? 'url(#vz-arr-on)' : 'url(#vz-arr)';
            const self = m.from === m.to;
            const mid = self ? { x: pts[1].x + 6, y: (pts[1].y + pts[2].y) / 2 } : { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y };
            const end = pts[pts.length - 1];
            const chipText = (m.rejected ? '✗ ' : '') + m.label;
            const chipX = self ? mid.x + (monoW(chipText) / 2 + 8) * k + 4 : mid.x;
            return (
              <g key={m.id} class={cls}>
                {on && <path class="vz-edge-glow" d={pathD(pts)} />}
                <path class="vk-msg-line" d={pathD(pts)} marker-end={marker} />
                <g class="vk-seqno" transform={`translate(${r1(pts[0].x + (self ? -2 : (pts[1].x > pts[0].x ? 1 : -1) * 2))} ${r1(pts[0].y)})`}><circle r="8.5" /><text y="3.6" text-anchor="middle">{i + 1}</text></g>
                {m.rejected && <XBadge x={end.x + (self ? 0 : (pts[1].x > pts[0].x ? 1 : -1) * 14)} y={end.y - 14} k={k} />}
                {!(on && !reduced && flows.length) && <Chip x={chipX} y={self ? mid.y : mid.y - 15 * k} text={chipText} k={k} cls={`vk-msg-chip${m.rejected ? ' vz-chip--rejected' : ''}${on ? ' is-on' : ''}`} />}
              </g>
            );
          })}

          {/* frame tabs on top of bars and lifelines */}
          {(scene.frames ?? []).map((f, i) => {
            const a = L.idx.get(f.from), b = L.idx.get(f.to);
            if (a === undefined || b === undefined) return null;
            const ms = scene.messages.slice(Math.min(a, b), Math.max(a, b) + 1);
            const cx = ms.flatMap((m) => [L.col.get(m.from)!, L.col.get(m.to)!]);
            const x1 = Math.max(...cx) + (ms.some((m) => m.from === m.to) ? 86 : 62), y0 = L.rowY[Math.min(a, b)] - 40;
            const y1 = L.rowY[Math.max(a, b)] + (ms.some((m) => m.from === m.to) ? 38 : 22);
            const tag = f.kind ?? 'loop';
            const tw = monoW(tag) + 22;
            const on = scoped && ms.some((m) => span.has(m.id));
            // tab sits in the frame's top-RIGHT corner: right of the last lifeline, clear of the centred message chips
            return (
              <g key={`ft${i}`} class={`vk-frame vk-frame--${f.kind ?? 'loop'}${scoped && !on ? ' is-dim' : ''}`} transform={k !== 1 ? `translate(${x1} ${y0}) scale(${k}) translate(${-x1} ${-y0})` : undefined}>
                <path class="vk-frame-tab" d={`M${x1} ${y0 + 12}a12 12 0 0 0 -12 -12H${x1 - tw}l0 12l10 10H${x1}Z`} />
                <text class="vk-frame-t" x={x1 - tw + 10} y={y0 + 15}>{tag}</text>
                {f.label && <text class="vk-frame-cap" x={x1 - 10} y={y1 - 7} text-anchor="end">{f.label}</text>}
              </g>
            );
          })}

          {/* actor heads (drawn last so lifelines start under them) */}
          {scene.actors.map((a, i) => {
            const x = L.col.get(a.id)!, art = L.art.get(a.id)!;
            const isF = scoped && involved.has(a.id);
            return (
              <g key={`${scene.id}-${a.id}-${narrow ? 'n' : 'w'}`} transform={`translate(${x} 0)`} class={`vz-node vz-tier-${a.tier ?? 'app'}${isF ? ' is-focus' : ''}${dimA(a.id) ? ' is-dim' : ''}`}>
                {isF && <ellipse key={`ring-${active}-${replay}`} class="vz-ring" cx="0" cy="4" rx="70" ry="34" />}
                <g class="vz-node-in is-enter" style={{ animationDelay: `${Math.min(i * 70, 500)}ms` }}>
                  <g class="vz-lift"><NodeArt art={art} icon={a.icon} label={a.label} plinth={art !== 'note'} /></g>
                  {narrow ? <g transform={k !== 1 ? `translate(0 54) scale(${Math.min(k, 1.2)}) translate(0 -54)` : undefined}><CompactPill text={a.label} icon={a.icon} y={54} cls={isF ? 'is-focus' : ''} /></g> : <g transform={k !== 1 ? `translate(0 54) scale(${k}) translate(0 -54)` : undefined}><LabelPill text={a.label} icon={a.icon} y={54} cls={isF ? 'is-focus' : ''} /></g>}
                </g>
              </g>
            );
          })}

          {/* annotation chips */}
          {annots.map((a, i) => {
            let x: number, y: number;
            if (a.msg && L.idx.has(a.msg)) {
              const pts = L.geo.get(a.msg)!; const r = pts.reduce((p, q) => (q.x > p.x ? q : p));
              x = r.x + 30; y = pts[0].y + (pts.length > 2 ? 5 : 0);
            } else if (a.node && L.col.has(a.node)) { x = L.col.get(a.node)! + 26; y = -ART_TOP[L.art.get(a.node)!] - 18; }
            else return null;
            const dim = scoped && !(a.msg ? span.has(a.msg) : involved.has(a.node!));
            return (
              <g key={`an-${active}-${i}-${replay}`} class={`vz-annot${dim ? ' is-dim' : ''}`}>
                <path class="vz-annot-leader" d={`M${x - 20} ${y}L${x} ${y}`} />
                <Chip x={x + (monoW(a.text) / 2 + 8) * k} y={y} text={a.text} cls="vz-chip--annot" k={k} />
              </g>
            );
          })}

          {/* packets */}
          {flows.length > 0 && (reduced ? flows.map((m, i) => {
            const pts = L.geo.get(m.id)!; const p = along(pts, 0.5);
            return <g key={`pk${i}`} class={`vz-packets vz-k-${kindOf(m)}`}><circle class="vz-dot" cx={r1(p.x)} cy={r1(p.y)} r="6.5" /></g>;
          }) : (() => {
            const i = Math.floor(t / SEQ_MS), m = flows[i];
            const lit = flows.slice(0, i);
            const done = lit.map((x) => { const pts = L.geo.get(x.id)!; const p = along(pts, 0.5); return <Chip key={`dn${x.id}`} x={x.from === x.to ? pts[1].x + 6 + (monoW(x.label) / 2 + 8) * k + 4 : p.x} y={x.from === x.to ? (pts[1].y + pts[2].y) / 2 : p.y - 15 * k} text={(x.rejected ? '✗ ' : '') + x.label} k={k} cls={`vk-msg-chip is-on${x.rejected ? ' vz-chip--rejected' : ''}`} />; });
            const rest = flows.slice(i + 1).map((x) => { const pts = L.geo.get(x.id)!; const p = along(pts, 0.5); return <Chip key={`rs${x.id}`} x={x.from === x.to ? pts[1].x + 6 + (monoW(x.label) / 2 + 8) * k + 4 : p.x} y={x.from === x.to ? (pts[1].y + pts[2].y) / 2 : p.y - 15 * k} text={(x.rejected ? '✗ ' : '') + x.label} k={k} cls={`vk-msg-chip${x.rejected ? ' vz-chip--rejected' : ''}`} />; });
            if (!m) return <g>{done}</g>;
            const pts = L.geo.get(m.id)!;
            const q = ease(Math.min(1, (t - i * SEQ_MS) / SEQ_MS));
            const lead = along(pts, m.rejected ? Math.min(q, 0.82) : q);
            return (
              <g class={`vz-packets vz-k-${kindOf(m)}`}>
                {done}{rest}
                <path class="vz-edge-run" d={pathD(pts)} />
                {[0.14, 0.07].map((lag, n) => (q - lag > 0 ? <circle key={n} class="vz-dot vz-dot--trail" cx={r1(along(pts, q - lag).x)} cy={r1(along(pts, q - lag).y)} r={3 + n} /> : null))}
                <circle class="vz-dot" cx={r1(lead.x)} cy={r1(lead.y)} r="7" />
                <Chip x={lead.x} y={lead.y - 19 * k} text={(m.rejected ? '✗ ' : '') + m.label} cls="vz-chip--packet" k={k} />
              </g>
            );
          })())}
        </g>

        {/* sticky actor names when the camera has scrolled the heads away */}
        {headsHidden && scene.actors.map((a) => {
          const x = cam.tx + L.col.get(a.id)! * cam.s;
          if (x < -40 || x > w + 40) return null;
          return <Chip key={`st-${a.id}`} x={x} y={16} text={a.label} cls={`vk-sticky vz-tier-${a.tier ?? 'app'}${dimA(a.id) ? ' is-dim' : ''}`} />;
        })}
      </svg>
    </div>
  );
}
