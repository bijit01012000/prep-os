/** @jsxImportSource preact */
// Visualize v1.3 — small helpers shared by the sequence / cells / map kinds (ENGINE-2). Reuses shapes.tsx + camera.ts.
import { useEffect, useState } from 'preact/hooks';
import './kinds.css';

export const r1 = (n: number) => Math.round(n * 10) / 10;
export const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
export const clamp = (n: number, a: number, b: number) => Math.min(Math.max(n, a), b);
export type P = { x: number; y: number };

/** Pill chip (mono text) centred at (x, y); `k` keeps it legible when the camera zooms out. */
/** Rendered width of 11px mono chip text (the theme mono font runs wider than shapes.textW assumes). */
export const monoW = (s: string, px = 11) => s.length * px * 0.66;
export function Chip({ x, y, text, cls = '', k = 1, title }: { x: number; y: number; text: string; cls?: string; k?: number; title?: string }) {
  const w = monoW(text) + 16;
  return (
    <g class={`vz-chip ${cls}`} transform={`translate(${r1(x)} ${r1(y)}) scale(${r1(k * 100) / 100})`}>
      {title && <title>{title}</title>}
      <rect x={r1(-w / 2)} y="-11" width={r1(w)} height="22" rx="11" />
      <text x="0" y="4" text-anchor="middle">{text}</text>
    </g>
  );
}

/** Red ✗ badge (same look as flow's rejected marker). */
export const XBadge = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g class="vz-x" transform={`translate(${r1(x)} ${r1(y)}) scale(${k})`} aria-hidden="true">
    <circle r="11" /><path d="M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5" />
  </g>
);
/** Green ✓ badge. */
export const OkBadge = ({ x, y, k = 1 }: { x: number; y: number; k?: number }) => (
  <g class="vk-ok" transform={`translate(${r1(x)} ${r1(y)}) scale(${k})`} aria-hidden="true">
    <circle r="11" /><path d="M-5 0.5L-1.5 4L5 -3.5" />
  </g>
);

/** Looping clock (ms) for packet animations; 0 when reduced motion or nothing to play. */
export function useClock(run: boolean, cycle: number, deps: unknown[]) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!run) { setT(0); return; }
    let raf = 0; const start = performance.now();
    const tick = (now: number) => { setT((now - start) % cycle); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, cycle, ...deps]);
  return t;
}

/** Point on a polyline (array of points) at fraction q (0–1), by length. */
export function along(pts: P[], q: number): P {
  const segs: number[] = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(l); total += l; }
  let d = clamp(q, 0, 1) * total;
  for (let i = 0; i < segs.length; i++) {
    if (d <= segs[i] || i === segs.length - 1) { const f = segs[i] ? d / segs[i] : 0; return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f }; }
    d -= segs[i];
  }
  return pts[pts.length - 1];
}

/** App path → URL with the configured base; "#anchor" → the current topic's lesson (data-learn-url on .vz-page). */
export function appHref(h: string): string {
  if (/^(https?:)?\/\//.test(h)) return h;
  if (h.startsWith('#')) {
    const learn = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('[data-learn-url]')?.dataset.learnUrl : undefined;
    return learn ? learn + h : h;
  }
  let base = '/';
  try { base = (import.meta as any).env?.BASE_URL || '/'; } catch { /* not under Vite */ }
  return base.replace(/\/+$/, '') + (h.startsWith('/') ? h : '/' + h);
}
