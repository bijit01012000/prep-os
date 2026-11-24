import { useEffect, useState } from 'preact/hooks';
import type { RefObject } from 'preact';

/** Live pixel size of an element (ResizeObserver); SSR default keeps a sane first paint. */
export function useSize(ref: RefObject<HTMLElement>, init = { w: 760, h: 460 }) {
  const [size, setSize] = useState(init);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setSize((s) => (Math.abs(s.w - r.width) < 1 && Math.abs(s.h - r.height) < 1 ? s : { w: r.width, h: r.height })); };
    read();
    if (typeof ResizeObserver === 'undefined') { addEventListener('resize', read); return () => removeEventListener('resize', read); }
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return size;
}

export type Box = [number, number, number, number]; // x0 y0 x1 y1
export const unionBox = (bs: Box[]): Box | null => bs.length ? [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))] : null;

/** Camera that fits `view` into w×h; if that needs a scale below `minS`, keeps `minS` and centres on `focus` (clamped to `view`). */
export function camera(w: number, h: number, view: Box, focus: Box | null, minS: number, maxS: number) {
  const bw = view[2] - view[0], bh = view[3] - view[1];
  let s = Math.min(w / bw, h / bh, maxS);
  let cx = (view[0] + view[2]) / 2, cy = (view[1] + view[3]) / 2;
  if (s < minS) {
    s = minS;
    const f = focus ?? view;
    cx = (f[0] + f[2]) / 2; cy = (f[1] + f[3]) / 2;
    const hw = w / s / 2, hh = h / s / 2;
    // clamp so we don't show empty floor beyond the content when avoidable
    cx = bw > hw * 2 ? Math.min(Math.max(cx, view[0] + hw), view[2] - hw) : (view[0] + view[2]) / 2;
    cy = bh > hh * 2 ? Math.min(Math.max(cy, view[1] + hh), view[3] - hh) : (view[1] + view[3]) / 2;
  }
  return { s, tx: w / 2 - cx * s, ty: h / 2 - cy * s };
}
