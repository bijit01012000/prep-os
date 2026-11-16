// Prep OS random flashcards — pure functions (no DOM/storage). Used by build-time card generation (src/pages/cards/*),
// the /shuffle/ UI and tools/qa/test_cards.mjs.
//
// Card (compact JSON): [id, type, topicId, front, back, followUps|0, cueHook|0, cueKeywords|0]
//   type: 'q' QA question · 'rq' quick-recall (revise.topQuestions) · 'x' explain-it (topic) · 'd' idea+complexity bullet
// Acted state (stored in prepos:v1 `cards[id]`, compact keys):
//   { s: 'n'|'r'|'k', b: box 0–5, n: next due (epoch ms), z: seen, r: rights, w: wrongs, k: consecutive rights, l: last (ms), u: updatedAt (ms) }
//   s = n new · r revision · k known.

export const DAY = 86400000;
export const BOX_DAYS = [0, 3, 7, 14, 30, 60]; // days until due after reaching box 1..5
export const TYPES = { q: 'Question', rq: 'Quick recall', x: 'Explain it', d: 'Idea + complexity' };

/** Small stable string hash → 8 base-36 chars (FNV-1a 32-bit). */
export function hashStr(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36).padStart(7, '0');
}
export const normText = (s) => String(s ?? '').toLowerCase().replace(/[`*_~#>]/g, '').replace(/\s+/g, ' ').trim();

const BOLD_BULLET = /^\*\*(.+?)\*\*\s*(?:—|–|-|:)\s*([\s\S]+)$/;

/**
 * Cards for one topic.
 * @param {{id:string, subject:string, title:string, questions?:any[], revise?:any}} t
 */
export function topicCards(t) {
  const out = [];
  const used = new Set();
  const push = (id, type, front, back, fu, cue) => {
    front = String(front ?? '').trim(); back = String(back ?? '').trim();
    if (!front || !back) return;
    let uid = id, n = 2;
    while (used.has(uid)) uid = `${id}~${n++}`;
    used.add(uid);
    out.push([uid, type, t.id, front, back, fu && fu.length ? fu : 0, cue?.hook ?? 0, cue?.keywords?.length ? cue.keywords : 0]);
  };
  const qNorm = new Set();
  (t.questions ?? []).forEach((q, i) => {
    const qid = q.id ? String(q.id).replace(/^q-/, '') : String(i + 1);
    let back = String(q.a ?? '').trim();
    for (const c of q.code ?? []) back += `\n\n\`\`\`${c.lang ?? ''}\n${String(c.code ?? '').replace(/\n+$/, '')}\n\`\`\``;
    qNorm.add(normText(q.q));
    push(`${t.id}#q:${qid}`, 'q', q.q, back, q.followUps, q.cue);
  });
  const r = t.revise ?? {};
  for (const q of r.topQuestions ?? []) {
    if (qNorm.has(normText(q.q))) continue; // same question already present as a QA card
    push(`${t.id}#rq:${hashStr(normText(q.q))}`, 'rq', q.q, q.a, q.followUps);
  }
  if (t.subject !== 'interview-qa') {
    const bullets = (r.mustKnow ?? []).map((b) => String(b));
    if (bullets.length || r.memoryCue) {
      const back = bullets.map((b) => `- ${b}`).join('\n') + (r.memoryCue ? `${bullets.length ? '\n\n' : ''}**Memory cue:** ${r.memoryCue}` : '');
      push(`${t.id}#x`, 'x', `Explain: ${t.title}`, back);
    }
    for (const b of bullets) {
      const m = BOLD_BULLET.exec(b.trim());
      if (m) push(`${t.id}#d:${hashStr(normText(m[1]))}`, 'd', `Idea + complexity: ${m[1].trim()}`, m[2]);
    }
  }
  return out;
}

// ---------------------------------------------------------------- scheduling
const fresh = () => ({ s: 'n', b: 0, n: 0, z: 0, r: 0, w: 0, k: 0, l: 0, u: 0 });

/** Next stored state after a rating ('right' | 'wrong'). `prev` may be undefined (never acted on). */
export function rate(prev, outcome, now = Date.now()) {
  const p = { ...fresh(), ...(prev || {}) };
  const out = { ...p, z: p.z + 1, l: now, u: Math.max(now, (p.u || 0) + 1) };
  if (outcome === 'wrong') {
    return { ...out, s: 'r', b: 0, k: 0, w: p.w + 1, n: now + DAY };
  }
  out.r = p.r + 1;
  if (p.s === 'k') { out.b = Math.min(5, Math.max(1, p.b) + 1); out.k = p.k + 1; out.n = now + BOX_DAYS[out.b] * DAY; return out; }
  if (p.s === 'r') {
    out.k = p.k + 1;
    if (out.k >= 2) { out.s = 'k'; out.b = 1; out.n = now + BOX_DAYS[1] * DAY; out.k = 1; }
    else { out.n = now + DAY; } // still revision: one more consecutive right needed
    return out;
  }
  out.s = 'k'; out.b = 1; out.k = 1; out.n = now + BOX_DAYS[1] * DAY; // new → known
  return out;
}

/** Manual "Mark as known" (pile). */
export const markKnown = (prev, now = Date.now()) => ({ ...fresh(), ...(prev || {}), s: 'k', b: 1, k: 1, n: now + BOX_DAYS[1] * DAY, l: now, u: Math.max(now, ((prev && prev.u) || 0) + 1) });

export const isDue = (st, now = Date.now()) => !!st && st.n <= now;

/** Draw weight: revision / due 3 · new 2 · known-not-due 0.3 (0 unless includeMastered). */
export function weightOf(st, now, includeMastered) {
  if (!st || st.s === 'n') return 2;
  if (st.s === 'r') return 3;
  return st.n <= now ? 3 : includeMastered ? 0.3 : 0;
}

/**
 * Weighted random draw: subject → topic → card, each level weighted by sqrt(sum of card weights) so huge pools
 * (Interview Q&A) can't drown small ones. Never returns `lastId` or anything in `exclude` (returns null if nothing is left).
 * @param {{cards:{id:string,subject:string,topic:string,type?:string}[], states:Record<string,any>, now?:number, rng?:()=>number, exclude?:Set<string>, lastId?:string, includeMastered?:boolean, revisionOnly?:boolean}} o
 */
export function drawCard(o) {
  const now = o.now ?? Date.now();
  const rng = o.rng ?? Math.random;
  const tree = new Map();
  for (const c of o.cards) {
    if (c.id === o.lastId || o.exclude?.has(c.id)) continue;
    const st = o.states[c.id];
    if (o.revisionOnly && st?.s !== 'r') continue;
    const w = weightOf(st, now, !!o.includeMastered);
    if (w <= 0) continue;
    let subj = tree.get(c.subject); if (!subj) tree.set(c.subject, (subj = new Map()));
    let top = subj.get(c.topic); if (!top) subj.set(c.topic, (top = { sum: 0, items: [] }));
    top.items.push([c, w]); top.sum += w;
  }
  const pick = (entries) => { // entries: [key, weight][]
    const tot = entries.reduce((n, e) => n + e[1], 0);
    let x = rng() * tot;
    for (const e of entries) { x -= e[1]; if (x <= 0) return e[0]; }
    return entries[entries.length - 1][0];
  };
  if (!tree.size) return null;
  const subjKey = pick([...tree.entries()].map(([k, m]) => [k, Math.sqrt([...m.values()].reduce((n, t) => n + t.sum, 0))]));
  const topics = tree.get(subjKey);
  const topKey = pick([...topics.entries()].map(([k, t]) => [k, Math.sqrt(t.sum)]));
  const items = topics.get(topKey).items;
  return pick(items.map(([c, w]) => [c, w]));
}

/** In-session re-queue distance after a ✗ (or an unfinished revision ✓): 3–6 other cards. */
export const requeueGap = (rng = Math.random) => 3 + Math.floor(rng() * 4);
