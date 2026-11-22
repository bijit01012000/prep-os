// Reels feed — pure functions (no DOM/storage). Used by /reels/ and tools/qa/test_reels.mjs.
// A reel = one card (shared with Random cards: same ids, same `prepos:v1.cards` state).
// Mix (weights over NON-empty buckets): due "remind" 30 % · uncovered P0 40 % · new non-P0 25 % · covered-and-due review 5 %.
// When every P0 is covered the P0 share moves to new + review. Interleaving: never the same topic twice in a row,
// ≤ 2 of the same subject in a row, ≤ 2 of the same card type in a row (relaxed only when nothing else is left).

export const MIX = { remind: 0.3, p0: 0.4, fresh: 0.25, review: 0.05 };
export const SUMMARY_EVERY = 20;
export const remindGap = (rng = Math.random) => 8 + Math.floor(rng() * 5); // re-show after 8–12 other reels

/** Which bucket a card is in (null = not eligible right now). */
export function bucketOf(card, st, now, isP0) {
  if (st?.s === 'r') return st.n <= now ? 'remind' : null;
  if (st?.s === 'k') return st.n <= now ? 'review' : null;
  return isP0 ? 'p0' : 'fresh';
}

const pickWeighted = (entries, rng) => {
  const tot = entries.reduce((n, e) => n + e[1], 0);
  let x = rng() * tot;
  for (const e of entries) { x -= e[1]; if (x <= 0) return e[0]; }
  return entries[entries.length - 1][0];
};

/** Hierarchical pick subject → topic → card (sqrt-weighted so huge subjects don't drown small ones). */
function pickCard(cands, rng) {
  const bySub = new Map();
  for (const c of cands) { let t = bySub.get(c.subject); if (!t) bySub.set(c.subject, (t = new Map())); let a = t.get(c.topic); if (!a) t.set(c.topic, (a = [])); a.push(c); }
  const sub = pickWeighted([...bySub.entries()].map(([k, t]) => [k, Math.sqrt([...t.values()].reduce((n, a) => n + a.length, 0))]), rng);
  const top = pickWeighted([...bySub.get(sub).entries()].map(([k, a]) => [k, Math.sqrt(a.length)]), rng);
  const arr = bySub.get(sub).get(top);
  return arr[Math.floor(rng() * arr.length)];
}

/**
 * Next reel.
 * @param {{ cards: {id:string,subject:string,topic:string,type:string,p0:number}[], states: Record<string,any>, stars?: Record<string,{v:boolean}>,
 *   hidden?: Record<string,{v:boolean}>, now?: number, rng?: ()=>number, recent?: {topic:string,subject:string,type:string}[],
 *   exclude?: Set<string>, filters?: { subjects?: string[], p0Only?: boolean, remindOnly?: boolean, newOnly?: boolean, topic?: string } }} o
 */
export function nextReel(o) {
  const now = o.now ?? Date.now();
  const rng = o.rng ?? Math.random;
  const f = o.filters ?? {};
  const subj = f.subjects?.length ? new Set(f.subjects) : null;
  const recent = o.recent ?? [];
  const isP0 = (c) => !!c.p0 || !!o.stars?.[c.id]?.v;
  const buckets = { remind: [], p0: [], fresh: [], review: [] };
  const bOf = new Map();
  for (const c of o.cards) {
    if (o.exclude?.has(c.id) || o.hidden?.[c.id]?.v) continue;
    if (subj && !subj.has(c.subject)) continue;
    if (f.topic && c.topic !== f.topic) continue;
    const st = o.states[c.id];
    if (f.remindOnly) { if (st?.s === 'r') { buckets.remind.push(c); bOf.set(c.id, 'remind'); } continue; }
    const p0 = isP0(c);
    if (f.p0Only && !p0) continue;
    if (f.newOnly && st && st.s !== 'n') continue;
    const b = bucketOf(c, st, now, p0);
    if (b) { buckets[b].push(c); bOf.set(c.id, b); }
  }
  const mix = { ...MIX };
  if (!buckets.p0.length) { mix.fresh += mix.p0 * 0.6; mix.review += mix.p0 * 0.4; mix.p0 = 0; }
  const last = recent[recent.length - 1], prev = recent[recent.length - 2];
  const okSoft = (c) => (!last || c.topic !== last.topic)
    && !(last && prev && last.subject === prev.subject && c.subject === last.subject)
    && !(last && prev && last.type === prev.type && c.type === last.type);
  const okHard = (c) => !last || c.topic !== last.topic;
  const order = Object.keys(buckets).filter((b) => buckets[b].length && mix[b] > 0);
  if (!order.length) {
    const rest = Object.values(buckets).flat(); // only zero-weight buckets left (e.g. review when mix is 0)
    if (!rest.length) return null;
    const c = pickCard(rest.filter(okHard).length ? rest.filter(okHard) : rest, rng);
    return { ...c, bucket: bOf.get(c.id) };
  }
  const b = pickWeighted(order.map((k) => [k, mix[k]]), rng);
  for (const pool of [buckets[b].filter(okSoft), Object.values(buckets).flat().filter(okSoft), buckets[b].filter(okHard), buckets[b]]) {
    if (pool.length) { const c = pickCard(pool, rng); return { ...c, bucket: bOf.get(c.id) ?? b }; }
  }
  return null;
}

/** Topic coverage tier: 0 untouched · 1 touched · 2 covered ≥ 50 % · 3 mastered (100 % + all P0). */
export function topicTier({ total, known, acted, seen, p0Total, p0Known }) {
  if (total > 0 && known >= total && p0Known >= p0Total) return 3;
  if (total > 0 && known / total >= 0.5) return 2;
  if (acted > 0 || seen > 0) return 1;
  return 0;
}
export const TIERS = ['Untouched', 'Touched', 'Covered ≥ 50 %', 'Mastered'];
