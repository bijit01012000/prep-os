/** @jsxImportSource preact */
// Visualize — reusable isometric illustration set (SVG). Theme-token colours only (see visualize.css):
// faces use classes .vz-f-t/-l/-f/-r which mix the node colour `--c` with the theme surface.
import type { ComponentChildren } from 'preact';

// ---------- isometric helpers (floor x → screen right-down, floor y → screen left-down, z → up) ----------
const C = 0.8660254, S = 0.5;
export type Pt = [number, number];
export const iso = (x: number, y: number, z = 0): Pt => [(x - y) * C, (x + y) * S - z];
const f1 = (n: number) => Math.round(n * 10) / 10;
export const poly = (pts: Pt[]) => 'M' + pts.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L') + 'Z';
const circ = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const rect = (x0: number, x1: number, y0: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** Extruded floor polygon: visible side faces (shaded by orientation) + top face. */
export function prism(base: Pt[], z0: number, h: number, cls = '', key?: string | number) {
  const n = base.length;
  const cx = base.reduce((a, p) => a + p[0], 0) / n, cy = base.reduce((a, p) => a + p[1], 0) / n;
  const out: preact.JSX.Element[] = [];
  for (let i = 0; i < n; i++) {
    const a = base[i], b = base[(i + 1) % n];
    let nx = b[1] - a[1], ny = -(b[0] - a[0]);
    if (((a[0] + b[0]) / 2 - cx) * nx + ((a[1] + b[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
    if (nx + ny <= 1e-6) continue;
    const len = Math.hypot(nx, ny), sx = ((nx - ny) / len) * C;
    const side = sx > 0.3 ? 'r' : sx < -0.3 ? 'l' : 'f';
    out.push(<path key={`${key}-s${i}`} class={`vz-f vz-f-${side} ${cls}`} d={poly([iso(a[0], a[1], z0 + h), iso(b[0], b[1], z0 + h), iso(b[0], b[1], z0), iso(a[0], a[1], z0)])} />);
  }
  out.push(<path key={`${key}-t`} class={`vz-f vz-f-t ${cls}`} d={poly(base.map((p) => iso(p[0], p[1], z0 + h)))} />);
  return out;
}
const hexBase = (r: number): Pt[] => Array.from({ length: 6 }, (_, i) => [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)] as Pt);
const RX = Math.SQRT2 * C, RY = Math.SQRT2 * S; // floor circle r → screen ellipse (r*RX, r*RY)

function cylinder(r: number, z0: number, h: number, key: string, bands = 0, cls = '') {
  const rx = r * RX, ry = r * RY, yb = -z0, yt = -z0 - h;
  const body = `M${-rx} ${yt}L${-rx} ${yb}A${rx} ${ry} 0 0 0 ${rx} ${yb}L${rx} ${yt}Z`;
  return (
    <g key={key} class={cls}>
      <path class="vz-f vz-f-f" d={body} />
      <path class="vz-gloss" d={body} />
      {Array.from({ length: bands }, (_, i) => { const y = yt + ((i + 1) * h) / (bands + 1); return <path key={i} class="vz-band" d={`M${-rx} ${y}A${rx} ${ry} 0 0 0 ${rx} ${y}`} />; })}
      <ellipse class="vz-f vz-f-t" cx="0" cy={yt} rx={rx} ry={ry} />
    </g>
  );
}

// ---------- glyphs: 24×24, two-tone. f = filled (tone) + outline, f2 = filled (tone 2) + outline, t = thick tone stroke, s = ink stroke ----------
interface Glyph { f?: string[]; f2?: string[]; t?: string[]; s?: string[] }
function gear(cx: number, cy: number, r1: number, r2: number, teeth: number) {
  const pts: string[] = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i * Math.PI) / teeth - Math.PI / teeth / 2.4, a1 = (i * Math.PI) / teeth + Math.PI / teeth / 2.4, r = i % 2 ? r1 : r2;
    pts.push(`${f1(cx + r * Math.cos(a0))} ${f1(cy + r * Math.sin(a0))}`, `${f1(cx + r * Math.cos(a1))} ${f1(cy + r * Math.sin(a1))}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
const DB = 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3z';
const GLOBE: Glyph = { f: [circ(12, 12, 8.5)], s: ['M3.5 12h17', 'M12 3.5c2.6 2.4 2.6 14.6 0 17', 'M12 3.5c-2.6 2.4-2.6 14.6 0 17', 'M5 7.5h14', 'M5 16.5h14'] };
export const GLYPHS: Record<string, Glyph> = {
  user: { f: [circ(12, 8, 4), 'M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z'] },
  browser: { f: ['M3 5h18v14H3z'], f2: ['M3 5h18v4H3z'], s: ['M6 7h.01', 'M8.5 7h.01', 'M7 13h10', 'M7 16h6'] },
  phone: { f: ['M7.5 2h9a1.5 1.5 0 0 1 1.5 1.5v17a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20.5v-17A1.5 1.5 0 0 1 7.5 2z'], f2: ['M8 5h8v12H8z'], s: ['M11 19.5h2'] },
  server: { f: ['M4 3.5h16v7H4z', 'M4 13.5h16v7H4z'], s: ['M7.5 7h.01', 'M7.5 17h.01', 'M11 7h6', 'M11 17h6'] },
  lb: { f: [circ(5, 12, 2.6)], f2: [circ(19, 5, 2.2), circ(19, 12, 2.2), circ(19, 19, 2.2)], s: ['M7.6 12h9.2', 'M7.3 10.8l9.6-5', 'M7.3 13.2l9.6 5'] },
  gateway: { f: ['M4 21V10a8 8 0 0 1 16 0v11z'], f2: ['M9 21v-6a3 3 0 0 1 6 0v6z'] },
  cache: { f: ['M13 2.5L5.5 13h5.5l-1 8.5 7.5-10.5h-5.5z'], s: ['M3 8V5a2 2 0 0 1 2-2h2', 'M21 8V5a2 2 0 0 0-2-2h-2', 'M3 16v3a2 2 0 0 0 2 2h2', 'M21 16v3a2 2 0 0 1-2 2h-2'] },
  db: { f: [DB], s: ['M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'] },
  queue: { f: ['M3 6h18v12H3z'], s: ['M3 6l9 7 9-7'] },
  worker: { f: ['M7 7h10v10H7z'], f2: ['M10 10h4v4h-4z'], s: ['M9.5 3v4', 'M14.5 3v4', 'M9.5 17v4', 'M14.5 17v4', 'M3 9.5h4', 'M3 14.5h4', 'M17 9.5h4', 'M17 14.5h4'] },
  cdn: { ...GLOBE, f2: [circ(20, 4.5, 2), circ(4, 19.5, 2)] },
  dns: { f: ['M4 5h12l3.5 3-3.5 3H4z'], f2: ['M20 13H8l-3.5 3L8 19h12z'], s: ['M11.5 2v3', 'M11.5 11v2', 'M11.5 19v3'] },
  globe: GLOBE,
  key: { f: [circ(7.5, 12, 4.5)], s: ['M12 12h9.5', 'M18.5 12v3.5', 'M21.5 12v2.5', circ(7.5, 12, 1.4)] },
  counter: { f: ['M3 4.5h18v15H3z'], s: ['M8 9.5h8', 'M8 14.5h8', 'M10.5 7l-1.2 10', 'M15 7l-1.2 10'] },
  clock: { f: [circ(12, 12, 9)], s: ['M12 7v5l3.5 2'] },
  chart: { f: ['M4 14h4v6H4z', 'M10 9h4v11h-4z'], f2: ['M16 4.5h4V20h-4z'], s: ['M2.5 20.5h19'] },
  lock: { f: ['M5 11h14v10H5z'], s: ['M8 11V8a4 4 0 0 1 8 0v3', 'M12 15v2.5'] },
  file: { f: ['M6 3h8l5 5v13H6z'], f2: ['M14 3v5h5z'], s: ['M9 13h7', 'M9 17h7'] },
  code: { f: ['M3 4.5h18v15H3z'], s: ['M9 9.5L6 12l3 2.5', 'M15 9.5l3 2.5-3 2.5', 'M13 8.5l-2 7'] },
  cloud: { f: ['M7 19a5 5 0 0 1-.6-9.96A6.5 6.5 0 0 1 18.6 10 4.5 4.5 0 0 1 17.5 19z'] },
  shield: { f: ['M12 2.5l8 3v6.2c0 5-3.4 8.4-8 9.8-4.6-1.4-8-4.8-8-9.8V5.5z'], s: ['M8.5 12l2.5 2.5 4.5-5'] },
  gear: { f: [gear(12, 12, 6.8, 9.5, 8)], f2: [circ(12, 12, 3)] },
  bolt: { f: ['M13 2L4 14h7l-1 8 9-12h-7z'] },
  // story set
  fire: { f: ['M12 2c1 4 6.5 6 6.5 12a6.5 6.5 0 0 1-13 0c0-3.2 2-5.2 3.2-6.3 0 2 .9 3.3 2.2 3.3C11 8 10 5 12 2z'], f2: ['M12 21.5a3.2 3.2 0 0 1-3.2-3.2c0-2 2-3.3 3.2-5.3 1.2 2 3.2 3.3 3.2 5.3a3.2 3.2 0 0 1-3.2 3.2z'] },
  pager: { f: ['M2.5 6.5h19v11h-19z'], f2: ['M5.5 9h9v6h-9z'], s: ['M17.5 10h1.5', 'M17.5 14h1.5', 'M8 3.5l1.5 2', 'M16 3.5l-1.5 2'] },
  'chart-up': { s: ['M3 3v18h18'], t: ['M6.5 16l4-5 3 3 6-7.5', 'M15.5 6.5h4v4'] },
  'chart-down': { s: ['M3 3v18h18'], t: ['M6.5 7l4 5 3-3 6 7.5', 'M15.5 16.5h4v-4'] },
  calendar: { f: ['M3 5h18v16H3z'], f2: ['M3 5h18v4.5H3z'], s: ['M8 2.5v4', 'M16 2.5v4', 'M7 13.5h2', 'M11 13.5h2', 'M15 13.5h2', 'M7 17h2', 'M11 17h2'] },
  people: { f2: [circ(16.5, 8.5, 2.8), 'M14 14.6c.8-.4 1.6-.6 2.5-.6 3 0 5.5 2.4 5.5 6.5h-6.5z'], f: [circ(9, 8, 3.4), 'M2.5 20.5c0-3.9 2.9-6.5 6.5-6.5s6.5 2.6 6.5 6.5z'] },
  handshake: { f: ['M1.5 11l4.5-4.5 4 2 3-1.5 4.5 1 5 4-7 7-2.5-1.5-1.5 1.5-3-2z'], s: ['M10 8.5l-2.5 3 1.5 1.5 3-2.5 4 4', 'M8 15.5l2 1.5', 'M10.5 13.5l2.5 2.2'] },
  chat: { f: ['M3.5 4h17v11.5H9.5L4.5 20v-4.5h-1z'], s: ['M7.5 8h9', 'M7.5 11.5h6'] },
  megaphone: { f: ['M3 9.5h4l10-5v15l-10-5H3z'], f2: ['M7 14.5l1.7 5.5h3l-1.3-5'], s: ['M19.5 9a3.5 3.5 0 0 1 0 6'] },
  lightbulb: { f2: ['M12 2.5a6.5 6.5 0 0 0-3.8 11.8c.7.5 1.1 1.3 1.1 2.2h5.4c0-.9.4-1.7 1.1-2.2A6.5 6.5 0 0 0 12 2.5z'], f: ['M9.3 16.5h5.4v3H9.3z'], s: ['M10.5 21.5h3', 'M12 6v4'] },
  wrench: { f: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z'] },
  magnifier: { f2: [circ(10, 10, 6.5)], t: ['M15 15l6 6'], s: ['M7 8.5a3.5 3.5 0 0 1 3-2.2'] },
  rocket: { f: ['M12 2c4 2.2 6 6.2 6 11l-2.8 3H8.8L6 13c0-4.8 2-8.8 6-11z'], f2: [circ(12, 9.5, 2.2), 'M9.5 17.5h5l-2.5 4.5z'], s: ['M6 13l-2.5 3.5 3 .5', 'M18 13l2.5 3.5-3 .5'] },
  trophy: { f: ['M7 3h10v6.5a5 5 0 0 1-10 0z'], f2: ['M8.5 21h7l-1-3.5h-5z'], s: ['M7 5H4v2a3 3 0 0 0 3 3', 'M17 5h3v2a3 3 0 0 1-3 3', 'M12 14.5v3'] },
  flag: { f: ['M5 3.5h13l-2.5 4.5 2.5 4.5H5z'], s: ['M5 21.5V3'] },
  book: { f: ['M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z'], f2: ['M6 19h13v2.5H6a1.3 1.3 0 0 1 0-2.5z'], s: ['M4 19V5', 'M8.5 7h6.5', 'M8.5 10h4.5'] },
  target: { f: [circ(12, 12, 9.5)], f2: [circ(12, 12, 6)], s: [circ(12, 12, 2.4), 'M12 12l7-7', 'M17 4.5V7h2.5'] },
  warning: { f2: ['M12 2.5l10 18H2z'], s: ['M12 9.5v5', 'M12 17.5h.01'] },
  check: { f: [circ(12, 12, 9.5)], t: ['M7.5 12.5l3 3 6-6.5'] },
  money: { f: ['M2 6.5h20v11H2z'], f2: [circ(12, 12, 2.8)], s: ['M5.5 10v4', 'M18.5 10v4'] },
  map: { f: ['M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z'], f2: ['M9 3l6 3v15l-6-3z'] },
  puzzle: { f: ['M4 8h4.2a2.3 2.3 0 1 1 4.6 0H17v4.2a2.3 2.3 0 1 1 0 4.6V21H4z'] },
  heart: { f: ['M12 20.5S3.5 15.3 3.5 9A4.7 4.7 0 0 1 12 6.2 4.7 4.7 0 0 1 20.5 9c0 6.3-8.5 11.5-8.5 11.5z'] },
  star: { f: ['M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z'] },
};

/** Glyph drawn upright, centred on (x, y), `size` px. `sticker` adds a thick light halo (die-cut sticker look). */
export function Glyph({ name, x = 0, y = 0, size = 24, sticker = false, cls = '' }: { name?: string; x?: number; y?: number; size?: number; sticker?: boolean; cls?: string }) {
  const g = GLYPHS[name ?? ''] ?? GLYPHS.gear;
  const all = [...(g.f ?? []), ...(g.f2 ?? []), ...(g.t ?? []), ...(g.s ?? [])];
  const k = size / 24;
  return (
    <g class={`vz-glyph ${cls}`} transform={`translate(${f1(x - size / 2)} ${f1(y - size / 2)}) scale(${f1(k * 1000) / 1000})`} aria-hidden="true">
      {sticker && all.map((d, i) => <path key={`h${i}`} class="vz-halo" d={d} />)}
      {(g.f ?? []).map((d, i) => <path key={`f${i}`} class="vz-g-f" d={d} />)}
      {(g.f2 ?? []).map((d, i) => <path key={`g${i}`} class="vz-g-f2" d={d} />)}
      {(g.t ?? []).map((d, i) => <path key={`u${i}`} class="vz-g-tu" d={d} />)}
      {(g.t ?? []).map((d, i) => <path key={`t${i}`} class="vz-g-t" d={d} />)}
      {(g.s ?? []).map((d, i) => <path key={`s${i}`} class="vz-g-s" d={d} />)}
    </g>
  );
}

// ---------- node illustrations ----------
export type Art = 'laptop' | 'phone' | 'avatar' | 'server' | 'rack' | 'hex' | 'cylinder' | 'cluster' | 'discs' | 'tray' | 'globe' | 'gearbox' | 'note' | 'block' | 'slabs';
export function artFor(shape = 'box', icon = ''): Art {
  if (shape === 'note') return 'note';
  if (shape === 'actor') return icon === 'phone' ? 'phone' : ['browser', 'code', 'globe', 'file'].includes(icon) ? 'laptop' : 'avatar';
  if (icon === 'cdn') return 'globe';
  if (shape === 'hex') return 'hex';
  if (shape === 'cylinder') return icon === 'cache' ? 'discs' : 'cylinder';
  if (shape === 'stack') return icon === 'cache' ? 'discs' : icon === 'db' ? 'cluster' : icon === 'queue' ? 'tray' : ['server', 'worker', 'gear'].includes(icon) ? 'rack' : 'slabs';
  switch (icon) {
    case 'server': return 'server';
    case 'cache': return 'discs';
    case 'queue': return 'tray';
    case 'db': return 'cylinder';
    case 'worker': case 'gear': return 'gearbox';
    case 'globe': case 'cloud': return 'globe';
    case 'lb': case 'gateway': case 'dns': return 'hex';
    case 'user': return 'avatar';
    case 'browser': return 'laptop';
    case 'phone': return 'phone';
    default: return 'block';
  }
}
/** Height (px above the floor point) of each illustration — used for anchors and focus glow. */
export const ART_TOP: Record<Art, number> = { laptop: 64, phone: 66, avatar: 66, server: 58, rack: 74, hex: 40, cylinder: 70, cluster: 56, discs: 60, tray: 52, globe: 80, gearbox: 52, note: 70, block: 46, slabs: 50 };

function topIcon(name: string | undefined, z: number, size = 26, dy = 0) {
  return <Glyph name={name} x={0} y={-z + dy} size={size} cls="vz-topicon" />;
}

/** The illustrated object at the floor origin (0,0). */
export function NodeArt({ art, icon, label, plinth = false }: { art: Art; icon?: string; label?: string; plinth?: boolean }): preact.JSX.Element {
  const shadow = <ellipse class="vz-shadow" cx="6" cy={plinth ? 22 : 8} rx={art === 'note' ? 64 : plinth ? 74 : 58} ry={art === 'note' ? 14 : plinth ? 30 : 24} />;
  let body: ComponentChildren;
  switch (art) {
    case 'server': case 'rack': {
      const n = art === 'rack' ? 3 : 2;
      body = Array.from({ length: n }, (_, i) => {
        const z = i * 20, zm = z + 7.5;
        return (
          <g key={i}>
            {prism(rect(-30, 30, -22, 22), z, 15, '', i)}
            <path class="vz-slot" d={`M${iso(-22, 22, zm).join(' ')}L${iso(6, 22, zm).join(' ')}`} />
            <circle class="vz-led" cx={iso(14, 22, zm)[0]} cy={iso(14, 22, zm)[1]} r="2.4" />
            <circle class="vz-led vz-led--2" cx={iso(22, 22, zm)[0]} cy={iso(22, 22, zm)[1]} r="2.4" />
            {[-6, 4, 14].map((yy) => <path key={yy} class="vz-slot vz-slot--thin" d={`M${iso(30, yy, z + 4).join(' ')}L${iso(30, yy, z + 11).join(' ')}`} />)}
          </g>
        );
      });
      body = <>{body}{topIcon(icon, n * 20 - 5, 24)}</>;
      break;
    }
    case 'hex':
      body = <>{prism(hexBase(36), 0, 16)}{prism(hexBase(26), 16, 4, 'vz-f--inset')}{topIcon(icon, 20, 26)}</>;
      break;
    case 'block':
      body = <>{prism(rect(-27, 27, -27, 27), 0, 26)}{topIcon(icon, 26, 26)}</>;
      break;
    case 'slabs':
      body = <>{[0, 1, 2].map((i) => prism(rect(-28, 28, -24, 24), i * 14, 10, '', i))}{topIcon(icon, 38, 24)}</>;
      break;
    case 'gearbox':
      body = <>{prism(rect(-27, 27, -27, 27), 0, 28)}<Glyph name="gear" x={0} y={-28} size={34} cls="vz-topicon vz-spin" /></>;
      break;
    case 'cylinder':
      body = <>{cylinder(27, 0, 44, 'c', 2)}{topIcon(icon && icon !== 'db' ? icon : 'db', 44, 22)}</>;
      break;
    case 'cluster':
      body = ([[-16, -16], [18, -8], [-6, 18]] as Pt[]).map(([x, y], i) => { const [sx, sy] = iso(x, y); return <g key={i} transform={`translate(${f1(sx)} ${f1(sy)})`}>{cylinder(16, 0, 34, `c${i}`, 1)}</g>; });
      break;
    case 'discs':
      body = <>{[0, 1, 2].map((i) => cylinder(29, i * 15, 10, `d${i}`))}{topIcon('bolt', 40, 22)}</>;
      break;
    case 'tray':
      body = (
        <>
          {prism(rect(-38, 38, -26, 26), 0, 7)}
          {[-20, -2, 16].map((x, i) => (
            <g key={i} class="vz-paper">
              {prism(rect(x - 3, x + 3, -18, 18), 7, 26, '', `e${i}`)}
              <path class="vz-slot vz-slot--thin" d={`M${iso(x + 3, -18, 33).join(' ')}L${iso(x + 3, 0, 22).join(' ')}L${iso(x + 3, 18, 33).join(' ')}`} />
            </g>
          ))}
        </>
      );
      break;
    case 'globe': {
      const cy = -46;
      body = (
        <>
          {cylinder(16, 0, 6, 'base')}
          <path class="vz-pole" d={`M0 -6L0 ${cy + 26}`} />
          <circle class="vz-f vz-f-t" cx="0" cy={cy} r="30" />
          <ellipse class="vz-meridian" cx="0" cy={cy} rx="12" ry="30" />
          <ellipse class="vz-meridian" cx="0" cy={cy} rx="30" ry="9" />
          <path class="vz-meridian" d={`M-26 ${cy - 15}Q0 ${cy - 8} 26 ${cy - 15}M-26 ${cy + 15}Q0 ${cy + 22} 26 ${cy + 15}`} />
          <circle class="vz-sphere" cx="0" cy={cy} r="30" />
          <circle class="vz-outline" cx="0" cy={cy} r="30" />
        </>
      );
      break;
    }
    case 'avatar': {
      const cy = -38;
      body = (
        <>
          {cylinder(17, 0, 5, 'puck')}
          <circle class="vz-f vz-f-r" cx="4" cy={cy + 3} r="28" />
          <circle class="vz-f vz-f-t" cx="0" cy={cy} r="28" />
          <circle class="vz-sphere" cx="0" cy={cy} r="28" />
          <g class="vz-avatar">
            <path class="vz-f vz-f-l" d={`M-15 ${cy + 21}c0-9 6.5-14 15-14s15 5 15 14a28 28 0 0 1-30 0z`} />
            <circle class="vz-f vz-f-l" cx="0" cy={cy - 6} r="8.5" />
          </g>
        </>
      );
      break;
    }
    case 'laptop': {
      const scr: Pt[] = [iso(-32, -24, 6), iso(32, -24, 6), iso(34, -34, 54), iso(-30, -34, 54)];
      const inner: Pt[] = [iso(-27, -25.5, 11), iso(27, -25.5, 11), iso(29, -33, 49), iso(-25, -33, 49)];
      const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const line = (t: number, w: number) => { const l = lerp(inner[0], inner[3], t), r = lerp(inner[1], inner[2], t); const e = lerp(l, r, w); const s0 = lerp(l, r, 0.12); return `M${f1(s0[0])} ${f1(s0[1])}L${f1(e[0])} ${f1(e[1])}`; };
      body = (
        <>
          <path class="vz-bezel" d={poly(scr)} />
          <path class="vz-screen" d={poly(inner)} />
          <path class="vz-screen-bar" d={line(0.82, 0.88)} />
          <path class="vz-screen-ln" d={line(0.6, 0.7)} />
          <path class="vz-screen-ln" d={line(0.45, 0.55)} />
          <path class="vz-screen-ln" d={line(0.3, 0.75)} />
          {prism(rect(-32, 32, -24, 24), 0, 6)}
          <path class="vz-keys" d={poly([iso(-25, -18, 6), iso(25, -18, 6), iso(25, 4, 6), iso(-25, 4, 6)])} />
          <path class="vz-keys" d={poly([iso(-8, 9, 6), iso(8, 9, 6), iso(8, 19, 6), iso(-8, 19, 6)])} />
        </>
      );
      break;
    }
    case 'phone': {
      const face: Pt[] = [iso(4, -15, 52), iso(4, 15, 52), iso(4, 15, 2), iso(4, -15, 2)];
      const scr: Pt[] = [iso(4, -12, 46), iso(4, 12, 46), iso(4, 12, 9), iso(4, -12, 9)];
      body = (
        <>
          {cylinder(18, 0, 4, 'stand')}
          {prism(rect(-4, 4, -15, 15), 2, 52, 'vz-bezelf')}
          <path class="vz-bezel" d={poly(face)} />
          <path class="vz-screen" d={poly(scr)} />
          <circle class="vz-screen-ln" cx={iso(4, 0, 5)[0]} cy={iso(4, 0, 5)[1]} r="1.2" />
        </>
      );
      break;
    }
    case 'note': {
      const lines = wrap(label ?? '', icon ? 12 : 15, 3);
      const h = 26 + lines.length * 16;
      body = (
        <g transform="rotate(-3)">
          <path class="vz-note" d={`M-62 ${-14 - h}h112l12 12v${h - 12}h-124z`} />
          <path class="vz-note-fold" d={`M50 ${-14 - h}v12h12z`} />
          <circle class="vz-pin" cx="0" cy={-14 - h} r="5" />
          {icon && <Glyph name={icon} x={-44} y={-14 - h + 22} size={18} cls="vz-noteicon" />}
          <text class="vz-note-t" x={icon ? -32 : -52} y={-14 - h + 27}>
            {lines.map((l, i) => <tspan key={i} x={icon && i === 0 ? -32 : -52} dy={i ? 16 : 0}>{l}</tspan>)}
          </text>
        </g>
      );
      break;
    }
  }
  const base = plinth ? <g class="vz-plinth">{prism(rect(-40, 40, -40, 40), -12, 12, '', 'pl')}</g> : null;
  return <g class={`vz-art vz-art--${art}`}>{shadow}{base}{body}</g>;
}

/** Word-wrap for SVG text (approximate, character based). */
export function wrap(s: string, max: number, maxLines = 2): string[] {
  const words = s.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { const head = lines.slice(0, maxLines - 1); head.push(lines.slice(maxLines - 1).join(' ')); return head; }
  return lines;
}
/** Approximate rendered width of text in px. */
export const textW = (s: string, px: number, mono = false) => s.length * px * (mono ? 0.62 : 0.56);

/** Pill label (icon + text, wraps to 2 lines) centred at (0, y). */
export function LabelPill({ text, icon, y = 40, cls = '' }: { text: string; icon?: string; y?: number; cls?: string }) {
  const lines = wrap(text, 17, 2);
  const tw = Math.max(...lines.map((l) => textW(l, 13)));
  const iw = icon ? 20 : 0;
  const w = tw + iw + 22, h = lines.length > 1 ? 40 : 26;
  const x0 = -w / 2;
  return (
    <g class={`vz-pill ${cls}`}>
      <rect class="vz-pill-bg" x={f1(x0)} y={y} width={f1(w)} height={h} rx={h / 2 > 14 ? 13 : h / 2} />
      {icon && <Glyph name={icon} x={x0 + 18} y={y + h / 2} size={14} cls="vz-pillicon" />}
      <text class="vz-pill-t" x={f1(x0 + 11 + iw + tw / 2)} y={y + (lines.length > 1 ? 16 : 17.5)} text-anchor="middle">
        {lines.map((l, i) => <tspan key={i} x={f1(x0 + 11 + iw + tw / 2)} dy={i ? 15 : 0}>{l}</tspan>)}
      </text>
    </g>
  );
}

/** Shared <defs>: gradients, floor grid, arrowheads. One per SVG; ids are prefixed. */
export function VizDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-gloss`} x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" class="vz-hi" stop-opacity="0" />
        <stop offset=".22" class="vz-hi" stop-opacity=".42" />
        <stop offset=".4" class="vz-hi" stop-opacity="0" />
        <stop offset=".72" class="vz-lo" stop-opacity="0" />
        <stop offset="1" class="vz-lo" stop-opacity=".28" />
      </linearGradient>
      <radialGradient id={`${id}-sphere`} cx=".35" cy=".3" r=".75">
        <stop offset="0" class="vz-hi" stop-opacity=".55" />
        <stop offset=".45" class="vz-hi" stop-opacity="0" />
        <stop offset="1" class="vz-lo" stop-opacity=".25" />
      </radialGradient>
      <radialGradient id={`${id}-shadow`}>
        <stop offset="0" class="vz-lo" stop-opacity=".34" />
        <stop offset=".6" class="vz-lo" stop-opacity=".12" />
        <stop offset="1" class="vz-lo" stop-opacity="0" />
      </radialGradient>
      <radialGradient id={`${id}-glow`}>
        <stop offset="0" class="vz-glowstop" stop-opacity=".55" />
        <stop offset="1" class="vz-glowstop" stop-opacity="0" />
      </radialGradient>
      <pattern id={`${id}-grid`} width="45.03" height="26" patternUnits="userSpaceOnUse">
        <path class="vz-gridline" d="M0 0L45.03 26M0 26L45.03 0" />
      </pattern>
      <marker id={`${id}-arr`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path class="vz-arrowhead" d="M0 1L9 5L0 9z" />
      </marker>
      <marker id={`${id}-arr-on`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path class="vz-arrowhead vz-arrowhead--on" d="M0 1L9 5L0 9z" />
      </marker>
    </defs>
  );
}
