// Client loader for build-time card JSON (shared by /reels/ and /reels/stats/; /shuffle/ uses the same URLs + cache).
// Network first, Cache API fallback → works offline after the first load.
import { href } from './url';

export interface RCard { id: string; type: string; topic: string; subject: string; front: string; back: string; fu: string[]; hook: string; kw: string[]; p0: number; anchor: string; title: string; slug: string; group: string;
  /** Verbatim "From the lesson" excerpt for thin answers: [section title, section anchor id, markdown]. */
  ex: [string, string, string] | null }
export type ManTopic = [id: string, subject: string, cards: number, p0: number, title: string, group: string, subgroup: string, slug: string];
export interface RManifest { subjects: [string, string, number, string, Record<string, number>][]; topics: ManTopic[] }

const CACHE = 'prepos-cards-v1';
export async function fetchJson(url: string): Promise<any> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    try { const c = await caches.open(CACHE); void c.put(url, r.clone()); } catch { /* no Cache API */ }
    return await r.json();
  } catch (e) {
    try { const m = await caches.match(url); if (m) return await m.json(); } catch { /* ignore */ }
    throw e;
  }
}
let man: Promise<RManifest> | undefined;
export const loadManifest = () => (man ??= fetchJson(href('/cards/manifest.json')));
let p0p: Promise<[string, number][]> | undefined;
export const loadP0List = () => (p0p ??= fetchJson(href('/cards/p0.json')));
const subj = new Map<string, Promise<RCard[]>>();
export function loadSubject(id: string): Promise<RCard[]> {
  if (!subj.has(id)) {
    subj.set(id, fetchJson(href(`/cards/${id}.json`)).then((d) =>
      d.c.map((c: any[]) => {
        const m = d.t[c[2]] ?? ['', '', ''];
        return { id: c[0], type: c[1], topic: c[2], subject: id, front: c[3], back: c[4], fu: c[5] || [], hook: c[6] || '', kw: c[7] || [], p0: c[8] || 0, anchor: c[9] || '', ex: c[10] || null, title: m[0], slug: m[1], group: m[2] } as RCard;
      })).catch((e) => { subj.delete(id); throw e; }));
  }
  return subj.get(id)!;
}
