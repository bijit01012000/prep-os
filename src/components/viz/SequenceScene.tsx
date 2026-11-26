/** @jsxImportSource preact */
// Visualize v1.3 — "sequence" kind: who calls whom over time (docs/VISUALIZE.md § v1.3 kinds).
// Illustrated actor heads on plinths, lifelines, 3-D activation bars, message arrows with label chips, UML frames
// (loop / alt / opt), a rejected/trap message drawn red with ✗. Overview = the whole exchange; a point lights its
// span of messages (others dim), lifts its actors and plays packets along its messages in order.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { SceneProps, VStep, PacketKind } from './types';
import { NodeArt, VizDefs, artFor, ART_TOP, textW, wrap, Glyph, type Art } from './shapes';
import { useSize, camera, type Box } from './camera';
import { Chip, XBadge, r1, ease, useClock, along, monoW, type P } from './kindkit';

export interface SeqActor { id: string; label: string; icon?: string; shape?: string; tier?: string }
export interface SeqMessage { id: string; from: string; to: string; label: string; kind?: PacketKind; reply?: boolean; async?: boolean; rejected?: boolean }
export interface SeqFrame { from: string; to: string; label?: string; kind?: 'loop' | 'alt' | 'opt' | 'par'; else?: string; elseLabel?: string }
export interface SeqStep extends Omit<VStep, 'annotations'> { msgs?: string[]; annotations?: { node?: string; msg?: string; text: string }[] }
export interface SequenceSceneT {
  id: string; title: string; kind: 'sequence'; source?: string;
  actors: SeqActor[]; messages: SeqMessage[]; frames?: SeqFrame[];
  activations?: { actor: string; from: string; to: string }[];
  steps: SeqStep[];
}

export const SEQ_MS = 1050;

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

/** Actor label pill that wraps at ~12 chars (2 lines) so neighbouring columns don't collide. */
const pillW = (text: string, icon?: string) => Math.max(...wrap(text, 12, 2).map((l) => textW(l, 13))) + (icon ? 18 : 0) + 18;
function CompactPill({ text, icon, y, cls = '' }: { text: string; icon?: string; y: number; cls?: string }) {
  const lines = wrap(text, 12, 2);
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
  // phones: fit the WIDTH and scroll vertically (top-aligned) instead of shrinking the whole exchange into the box
  const narrow = w < 640;
  const [scrollY, setScrollY] = useState(0);

  const L = useMemo(() => {
    const HS = narrow ? 0.7 : 1;                         // head (illustration) scale
    const COL = narrow ? 124 : 204, ROW = narrow ? 84 : 58;
    const col = new Map<string, number>(), art = new Map<string, Art>();
    scene.actors.forEach((a, i) => { col.set(a.id, i * COL); art.set(a.id, artFor(a.shape ?? 'box', a.icon)); });
    const headTop = Math.max(...scene.actors.map((a) => ART_TOP[art.get(a.id)!])) * HS + 16;
    const pillY = 54 * HS;
    const idx = new Map(scene.messages.map((m, i) => [m.id, i] as [string, number]));
    return { HS, COL, ROW, col, art, idx, headTop, pillY };
  }, [scene, narrow]);

  // label scale: legibility floor — chips/pills never render below their design px (11 px mono) on screen
  const xs = scene.actors.map((a) => L.col.get(a.id)!);
  const worldW = Math.max(...xs) - Math.min(...xs) + 2 * 84;
  const fitS = narrow ? Math.min(1.1, (w - 8) / worldW) : 1;
  const kOf = (s: number) => Math.round(Math.min(2.2, Math.max(1, 1 / s)) * 100) / 100;
  const kN = kOf(fitS);

  // pills: stagger every other actor when wrapped pills would still touch their neighbours
  // desktop pill scale comes from a rough overview estimate so it stays fixed while points zoom the camera
  const sEst = Math.min(1.08, w / (worldW + 140), h / (scene.messages.length * L.ROW + 320));
  const kPill = narrow ? kN : Math.round(Math.min(2.2, Math.max(1, 11.2 / (13 * sEst))) * 100) / 100;
  const stagger = scene.actors.some((a) => pillW(a.label, narrow ? undefined : a.icon) * kPill > L.COL - 10);
  const pillBottom = L.pillY + (stagger ? 34 * kPill : 0) + 40 * kPill;
  const lifeTop = pillBottom + 8;

  const G = useMemo(() => {
    const ROW0 = lifeTop + (narrow ? 58 : 52);
    const rowY: number[] = []; let y = ROW0;
    scene.messages.forEach((m, i) => { if (i && scene.messages[i - 1].from === scene.messages[i - 1].to) y += 22; rowY.push(y); y += L.ROW; });
    const bottom = y - L.ROW + 46;
    const geo = new Map<string, P[]>();
    scene.messages.forEach((m, i) => {
      const a = L.col.get(m.from) ?? 0, b = L.col.get(m.to) ?? 0, yy = rowY[i];
      if (m.from === m.to) geo.set(m.id, [{ x: a + 8, y: yy - 8 }, { x: a + 56, y: yy - 8 }, { x: a + 56, y: yy + 18 }, { x: a + 10, y: yy + 18 }]);
      else { const s = Math.sign(b - a); geo.set(m.id, [{ x: a + s * 9, y: yy }, { x: b - s * 10, y: yy }]); }
    });
    return { ROW0, rowY, bottom, geo, acts: activations(scene, L.idx) };
  }, [scene, L, lifeTop]);

  const st = active >= 0 ? (scene.steps[active] as SeqStep | undefined) : undefined;
  const span = new Set(st?.msgs ?? []);
  const involved = new Set<string>(st?.focus ?? []);
  for (const id of span) { const m = scene.messages.find((x) => x.id === id); if (m) { involved.add(m.from); involved.add(m.to); } }
  for (const a of st?.annotations ?? []) if (a.node) involved.add(a.node);
  const scoped = !!st;
  const allAnn = scene.steps.flatMap((s: SeqStep) => s.annotations ?? []).filter((a, i, arr) => arr.findIndex((b) => b.text === a.text && b.msg === a.msg && b.node === a.node) === i);
  const hasSelf = scene.messages.some((m) => m.from === m.to);
  const annX = Math.max(...xs) + (hasSelf ? 100 : 76);          // desktop: message notes are parked right of every lifeline
  const kTop = narrow ? kN : kPill;                     // node notes float above ALL heads (not over a neighbour's head)
  const nodeAnnTop = allAnn.some((a) => a.node) ? 26 * kTop + 10 : 0;

  // world box + camera
  const base: Box = [Math.min(...xs) - 84, -L.headTop - nodeAnnTop, Math.max(...xs) + (hasSelf ? 120 : 84), G.bottom + 20];
  let all: Box = base, cam: { s: number; tx: number; ty: number }, k: number;
  if (narrow) {
    cam = { s: fitS, tx: (w - (base[2] - base[0]) * fitS) / 2 - base[0] * fitS, ty: -base[1] * fitS + 6 };
    k = kN;
  } else {
    const maxS = 1.08;
    const kEst = kOf(camera(w, h, base, null, 0, maxS).s);
    const annRight = Math.max(0, ...allAnn.filter((a) => a.msg && G.geo.has(a.msg)).map((a) => annX + (monoW(a.text) + 16) * kEst + 12));
    all = [base[0], base[1], Math.max(base[2], annRight), base[3]];
    const overview = camera(w, h, all, null, 0, maxS);
    cam = overview;
    if (st) {
      const rows = [...span].map((id) => L.idx.get(id)).filter((i): i is number => i !== undefined);
      const cols = [...involved].map((id) => L.col.get(id)).filter((x): x is number => x !== undefined);
      if (cols.length) {
        const y0 = rows.length ? G.rowY[Math.min(...rows)] - 52 : G.ROW0 - 40, y1 = rows.length ? G.rowY[Math.max(...rows)] + 44 : G.ROW0 + 40;
        const right = Math.max(...cols) + 100 + (rows.some((r) => scene.messages[r].from === scene.messages[r].to) ? 40 : 0);
        const rowsBox: Box = [Math.min(...cols) - 100, y0, (st.annotations ?? []).some((a) => a.msg) ? all[2] : right, y1];
        const withHeads: Box = [rowsBox[0], base[1], rowsBox[2], rowsBox[3]];
        const lim = Math.min(maxS, overview.s * 1.7);
        const a = camera(w, h, withHeads, null, 0, lim), b = camera(w, h, rowsBox, null, 0, lim);
        cam = a.s >= b.s * 0.85 ? a : b;
      }
    }
    k = kOf(cam.s);
  }
  const svgH = narrow ? Math.max(h, Math.ceil((base[3] - base[1]) * cam.s + 12)) : h;

  // phones: a point scrolls its first row into view (below the sticky actor names); overview scrolls to the top
  useEffect(() => {
    const el = wrapRef.current; if (!narrow || !el) return;
    const rows = [...span].map((id) => L.idx.get(id)).filter((i): i is number => i !== undefined);
    const top = st && rows.length ? Math.max(0, (G.rowY[Math.min(...rows)] - 34 * k) * cam.s + cam.ty - 44) : 0;
    try { el.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' }); } catch { el.scrollTop = top; }
  }, [active, narrow, scene.id]);
  const headsHidden = narrow ? scrollY > lifeTop * cam.s + cam.ty : cam.ty + 40 * cam.s < 0;

  // packets for the selected point (sequential, looping)
  const flows = (st?.msgs ?? []).map((id) => scene.messages.find((m) => m.id === id)).filter((m): m is SeqMessage => !!m && G.geo.has(m.id));
  const cycle = Math.max(1, flows.length) * SEQ_MS + 1200;
  const t = useClock(!reduced && flows.length > 0, cycle, [active, replay, scene.id]);

  const dimM = (id: string) => scoped && !span.has(id);
  const dimA = (id: string) => scoped && !involved.has(id);
  const annots = st ? (st.annotations ?? []) : allAnn;
  const kindOf = (m: SeqMessage): PacketKind => m.rejected ? 'error' : m.kind ?? (m.reply ? 'response' : m.async ? 'async' : 'request');
  const pathD = (pts: P[]) => 'M' + pts.map((p) => `${r1(p.x)} ${r1(p.y)}`).join('L');
  const chipAt = (m: SeqMessage) => {
    const pts = G.geo.get(m.id)!, text = (m.rejected ? '✗ ' : '') + m.label;
    if (m.from === m.to) return { x: pts[1].x + 10 + (monoW(text) / 2 + 8) * k, y: (pts[1].y + pts[2].y) / 2, text };
    return { x: (pts[0].x + pts[1].x) / 2, y: pts[0].y - 15 * k, text };
  };
  const scaleAt = (x: number, y: number, s: number) => (s !== 1 ? `translate(${r1(x)} ${r1(y)}) scale(${s}) translate(${r1(-x)} ${r1(-y)})` : undefined);
  const frameBox = (f: SeqFrame) => {
    const a = L.idx.get(f.from), b = L.idx.get(f.to);
    if (a === undefined || b === undefined) return null;
    const lo = Math.min(a, b), hi = Math.max(a, b), ms = scene.messages.slice(lo, hi + 1);
    const cx = ms.flatMap((m) => [L.col.get(m.from)!, L.col.get(m.to)!]);
    const self = ms.some((m) => m.from === m.to);
    return { lo, hi, ms, x0: Math.min(...cx) - 62, x1: Math.max(...cx) + (self ? 86 : 62), y0: G.rowY[lo] - 26 - 18 * k, y1: G.rowY[hi] + (self ? 38 : 22), on: scoped && ms.some((m) => span.has(m.id)) };
  };

  return (
    <div class={`vz-canvas-svg vk-seq${narrow ? ' vk-seq--scroll' : ''}${scoped ? ' has-focus' : ''}`} ref={wrapRef} onScroll={narrow ? (e) => setScrollY((e.currentTarget as HTMLElement).scrollTop) : undefined}>
      {narrow && (
        <div class={`vk-seq-sticky${headsHidden ? ' is-on' : ''}`} aria-hidden="true">
          {scene.actors.map((a) => <span key={a.id} class={`vk-seq-name vz-tier-${a.tier ?? 'app'}${dimA(a.id) ? ' is-dim' : ''}`} style={{ left: `${r1(cam.tx + L.col.get(a.id)! * cam.s)}px` }}>{a.label}</span>)}
        </div>
      )}
      <svg viewBox={`0 0 ${Math.round(w)} ${Math.round(svgH)}`} width={narrow ? Math.round(w) : '100%'} height={narrow ? Math.round(svgH) : '100%'} role="img" aria-label={label}>
        <VizDefs id="vz" />
        <defs>
          <marker id="vk-arr-bad" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="vk-arrowhead--bad" d="M0 1L9 5L0 9z" /></marker>
          <marker id="vk-arr-reply" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path class="vk-arrowhead--open" d="M1 1L9 5L1 9" /></marker>
        </defs>
        <g class="vz-world" style={{ transform: `translate(${r1(cam.tx)}px, ${r1(cam.ty)}px) scale(${Math.round(cam.s * 1000) / 1000})` }}>
          <rect class="vz-floor" x={all[0] - 1200} y={all[1] - 900} width={all[2] - all[0] + 2400} height={all[3] - all[1] + 1800} />

          {/* frames (loop / alt / opt / par) behind everything */}
          {(scene.frames ?? []).map((f, i) => {
            const b = frameBox(f); if (!b) return null;
            return <g key={`fr${i}`} class={`vk-frame vk-frame--${f.kind ?? 'loop'}${scoped && !b.on ? ' is-dim' : ''}`}><rect x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} rx="12" /></g>;
          })}

          {/* lifelines + feet */}
          {scene.actors.map((a) => { const x = L.col.get(a.id)!; return <path key={`ll-${a.id}`} class={`vk-life${dimA(a.id) ? ' is-dim' : ''}`} d={`M${x} ${r1(lifeTop)}V${G.bottom}`} />; })}
          {scene.actors.map((a) => { const x = L.col.get(a.id)!; return <rect key={`ft-${a.id}`} class={`vk-foot${dimA(a.id) ? ' is-dim' : ''}`} x={x - 14} y={G.bottom} width="28" height="7" rx="3.5" />; })}

          {/* activation bars: thin 3-D bars in the actor's colour */}
          {G.acts.map((o, i) => {
            const x = L.col.get(o.actor); if (x === undefined) return null;
            const y0 = G.rowY[o.a] - 12, y1 = G.rowY[o.b] + (scene.messages[o.b].from === scene.messages[o.b].to ? 30 : 12);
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

          {/* alt: dashed "else" separators */}
          {(scene.frames ?? []).map((f, i) => {
            if (!f.else) return null;
            const b = frameBox(f), e = L.idx.get(f.else); if (!b || e === undefined || e <= b.lo || e > b.hi) return null;
            const y = G.rowY[e] - 30 * k - 8;
            return (
              <g key={`el${i}`} class={`vk-frame vk-frame-else${scoped && !b.on ? ' is-dim' : ''}`}>
                <path class="vk-else" d={`M${b.x0} ${r1(y)}H${b.x1}`} />
                <text class="vk-frame-cap" x={b.x0 + 10} y={r1(y - 5)} transform={scaleAt(b.x0 + 10, y - 5, k)}>{`[${f.elseLabel ?? 'else'}]`}</text>
              </g>
            );
          })}

          {/* messages */}
          {scene.messages.map((m, i) => {
            const pts = G.geo.get(m.id)!;
            const on = span.has(m.id);
            const cls = `vk-msg vz-k-${kindOf(m)}${m.reply ? ' vk-msg--reply' : ''}${m.async ? ' vk-msg--async' : ''}${m.rejected ? ' vk-msg--bad' : ''}${on ? ' is-on' : ''}${dimM(m.id) ? ' is-dim' : ''}`;
            const marker = m.rejected ? 'url(#vk-arr-bad)' : m.reply || m.async ? 'url(#vk-arr-reply)' : on ? 'url(#vz-arr-on)' : 'url(#vz-arr)';
            const self = m.from === m.to, dir = self ? 1 : pts[1].x > pts[0].x ? 1 : -1;
            const end = pts[pts.length - 1];
            const c = chipAt(m);
            const no = { x: pts[0].x + (self ? -2 : dir * 2), y: pts[0].y };
            return (
              <g key={m.id} class={cls}>
                {on && <path class="vz-edge-glow" d={pathD(pts)} />}
                <path class="vk-msg-line" d={pathD(pts)} marker-end={marker} />
                <g class="vk-seqno" transform={`translate(${r1(no.x)} ${r1(no.y)}) scale(${k})`}><circle r="9.5" /><text y="3.9" text-anchor="middle">{i + 1}</text></g>
                {m.rejected && <XBadge x={end.x + (self ? 0 : dir * 14)} y={end.y - 14} k={k} />}
                {!(on && !reduced && flows.length) && <Chip x={c.x} y={c.y} text={c.text} k={k} cls={`vk-msg-chip${m.rejected ? ' vz-chip--rejected' : ''}${on ? ' is-on' : ''}`} />}
              </g>
            );
          })}

          {/* frame tabs (top-right corner, clear of the centred message chips) + captions under the frame */}
          {(scene.frames ?? []).map((f, i) => {
            const b = frameBox(f); if (!b) return null;
            const tag = f.kind ?? 'loop', tw = monoW(tag) + 22;
            return (
              <g key={`ft${i}`} class={`vk-frame vk-frame--${f.kind ?? 'loop'}${scoped && !b.on ? ' is-dim' : ''}`}>
                <g transform={scaleAt(b.x1, b.y0, k)}>
                  <path class="vk-frame-tab" d={`M${b.x1} ${b.y0 + 12}a12 12 0 0 0 -12 -12H${b.x1 - tw}l0 12l10 10H${b.x1}Z`} />
                  <text class="vk-frame-t" x={b.x1 - tw + 10} y={b.y0 + 15}>{tag}</text>
                </g>
                {f.label && narrow && <title>{`${tag} · ${f.label}`}</title>}
                {f.label && !narrow && <text class="vk-frame-cap" x={b.x1 - 6} y={b.y1 + 13} text-anchor="end" transform={scaleAt(b.x1 - 6, b.y1 + 2, k)}>{f.label}</text>}
              </g>
            );
          })}

          {/* actor heads (drawn last so lifelines start under them) */}
          {scene.actors.map((a, i) => {
            const x = L.col.get(a.id)!, art = L.art.get(a.id)!;
            const isF = scoped && involved.has(a.id);
            const py = L.pillY + (stagger && i % 2 ? 34 * kPill : 0);
            return (
              <g key={`${scene.id}-${a.id}-${narrow ? 'n' : 'w'}`} transform={`translate(${x} 0)`} class={`vz-node vz-tier-${a.tier ?? 'app'}${isF ? ' is-focus' : ''}${dimA(a.id) ? ' is-dim' : ''}`}>
                {stagger && i % 2 ? <path class="vk-life" d={`M0 ${r1(L.pillY + 6)}V${r1(py)}`} /> : null}
                {isF && <ellipse key={`ring-${active}-${replay}`} class="vz-ring" cx="0" cy="4" rx={70 * L.HS} ry={34 * L.HS} />}
                <g class="vz-node-in is-enter" style={{ animationDelay: `${Math.min(i * 70, 500)}ms` }}>
                  <g class="vz-lift"><g transform={L.HS !== 1 ? `scale(${L.HS})` : undefined}><NodeArt art={art} icon={a.icon} label={a.label} plinth={art !== 'note'} /></g></g>
                  <g transform={scaleAt(0, py, kPill)}><CompactPill text={a.label} icon={narrow ? undefined : a.icon} y={py} cls={isF ? 'is-focus' : ''} /></g>
                </g>
              </g>
            );
          })}

          {/* annotation chips: desktop parks message notes right of all lifelines (dashed leader); phones put them under the arrow */}
          {annots.map((a, i) => {
            const dim = scoped && !(a.msg ? span.has(a.msg) : involved.has(a.node!));
            if (a.msg && G.geo.has(a.msg)) {
              const pts = G.geo.get(a.msg)!, y = pts[0].y + (pts.length > 2 ? 5 : 0);
              if (narrow) {
                const cx = (pts[0].x + pts[1].x) / 2 + (pts.length > 2 ? 40 : 0);
                return <g key={`an-${active}-${i}-${replay}`} class={`vz-annot${dim ? ' is-dim' : ''}`}><Chip x={cx} y={y + 19 * k} text={a.text} cls="vz-chip--annot" k={k} /></g>;
              }
              const r = Math.max(...pts.map((p) => p.x));
              return (
                <g key={`an-${active}-${i}-${replay}`} class={`vz-annot${dim ? ' is-dim' : ''}`}>
                  <path class="vz-annot-leader" d={`M${r + 10} ${y}L${annX - 4} ${y}`} />
                  <Chip x={annX + (monoW(a.text) / 2 + 8) * k} y={y} text={a.text} cls="vz-chip--annot" k={k} />
                </g>
              );
            }
            if (a.node && L.col.has(a.node)) {
              const x = L.col.get(a.node)!, y = -L.headTop - 4 - 11 * k;
              return <g key={`an-${active}-${i}-${replay}`} class={`vz-annot${dim ? ' is-dim' : ''}`}><Chip x={x} y={y} text={a.text} cls="vz-chip--annot" k={k} /></g>;
            }
            return null;
          })}

          {/* packets */}
          {flows.length > 0 && (reduced ? flows.map((m, i) => {
            const p = along(G.geo.get(m.id)!, 0.5);
            return <g key={`pk${i}`} class={`vz-packets vz-k-${kindOf(m)}`}><circle class="vz-dot" cx={r1(p.x)} cy={r1(p.y)} r="6.5" /></g>;
          }) : (() => {
            const i = Math.floor(t / SEQ_MS), m = flows[i];
            const chip = (x: SeqMessage, on: boolean) => { const c = chipAt(x); return <Chip key={`${on ? 'dn' : 'rs'}${x.id}`} x={c.x} y={c.y} text={c.text} k={k} cls={`vk-msg-chip${on ? ' is-on' : ''}${x.rejected ? ' vz-chip--rejected' : ''}`} />; };
            const done = flows.slice(0, i).map((x) => chip(x, true)), rest = flows.slice(i + 1).map((x) => chip(x, false));
            if (!m) return <g>{done}</g>;
            const pts = G.geo.get(m.id)!;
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

        {/* desktop: sticky actor names when the camera has zoomed the heads away */}
        {!narrow && headsHidden && scene.actors.map((a) => {
          const x = cam.tx + L.col.get(a.id)! * cam.s;
          if (x < -40 || x > w + 40) return null;
          return <Chip key={`st-${a.id}`} x={x} y={16} text={a.label} cls={`vk-sticky vz-tier-${a.tier ?? 'app'}${dimA(a.id) ? ' is-dim' : ''}`} />;
        })}
      </svg>
    </div>
  );
}
