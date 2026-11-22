// P0 ("must not miss") cards — pure, used at build time (cards-build.ts) and by tools/qa/test_reels.mjs.
// SOURCE P0 (marked in the material):
//   ai  — questions whose `tag` contains "P0"            hld — every card of topics in subgroup "P0 · Most Asked Questions"
//   lld — every card of topics tagged "P0"
// RULE P0 (listed on /reels/stats/ so it's transparent):
//   interview-qa Level-I PDFs (Step 1, 6, 8, 12, 14, 16, 18, 21) — all questions · behavioral Parts I–II · Tixolve overview + s01 + s02
//   projects AutoRCA · each DSA topic's first 3 non-theory problems (`d` cards) · every Java / Spring lecture's "Explain it" (`x`) card
//   trending — questions whose `tag` starts with "P0" (researched most-asked)
// Users can star more (prepos:v1 `p0s`).
import { hashStr, normText } from './cards.js';

export const P0_SOURCE = 1;
export const P0_RULE = 2;
export const RULES = [
  'Interview Q&A Level-I PDFs (Steps 1, 6, 8, 12, 14, 16, 18, 21): every question',
  'Behavioral Parts I–II (motivation, fit, projects, technical judgment)',
  'Tixolve: overview, s01 (elevator pitch), s02 (architecture)',
  'Projects: AutoRCA',
  'DSA: the first 3 non-theory problems of every topic',
  'Java & Spring lectures: the “Explain it” card of every lecture',
  'Researched most-asked (P0): Most-Asked Questions (Senior Backend + AI) questions tagged “P0 · Very common”',
];
const IQA_LEVEL1 = new Set(['01', '06', '08', '12', '14', '16', '18', '21']);
const TIXOLVE = new Set(['tixolve.qa.00-overview', 'tixolve.qa.s01-project-and-elevator-pitch', 'tixolve.qa.s02-architecture-and-microservices']);
const BOLD = /^\*\*(.+?)\*\*\s*(?:—|–|-|:)\s*([\s\S]+)$/;

/** Card ids of a DSA topic's first `n` non-theory problems (H2 order, same theory rule as content.ts unitsOf). */
export function firstProblemCards(t, n = 3) {
  const bullets = new Map();
  for (const b of t.revise?.mustKnow ?? []) { const m = BOLD.exec(String(b).trim()); if (m) bullets.set(normText(m[1]), m[2]); }
  const out = [];
  for (const b of t.learn ?? []) {
    if (out.length >= n) break;
    if (!b || b.type !== 'heading' || (b.level ?? 2) !== 2) continue;
    const title = String(b.text ?? '').replace(/^\s*\d+\.\s*/, '').trim();
    const rest = bullets.get(normText(title));
    if (rest === undefined) continue;
    const theory = /\(theory\)/i.test(title) || /^[^:]{0,80}\(theory\)\s*:/i.test(rest);
    if (!theory) out.push(`${t.id}#d:${hashStr(normText(title))}`);
  }
  return new Set(out);
}

/** P0 reason for each card of a topic: returns cards with tuple[8] = 0 | P0_SOURCE | P0_RULE. */
export function annotateP0(t, cards) {
  const qTag = new Map((t.questions ?? []).map((q, i) => [`${t.id}#q:${q.id ? String(q.id).replace(/^q-/, '') : String(i + 1)}`, String(q.tag ?? '')]));
  const hasTag = (arr) => (arr ?? []).some((x) => /\bP0\b/.test(String(x)));
  const step = /^interview-qa\.step-(\d\d)-/.exec(t.id)?.[1];
  const dsaFirst = t.subject === 'dsa' ? firstProblemCards(t) : null;
  return cards.map((c) => {
    const [id, type] = c;
    let p = 0;
    if (t.subject === 'ai' && type === 'q' && /\bP0\b/.test(qTag.get(id) ?? '')) p = P0_SOURCE;
    else if (t.subject === 'trending' && type === 'q' && /^\s*P0\b/.test(qTag.get(id) ?? '')) p = P0_RULE;
    else if (t.subject === 'hld' && /P0/.test(String(t.subgroup ?? ''))) p = P0_SOURCE;
    else if (t.subject === 'lld' && hasTag(t.tags)) p = P0_SOURCE;
    else if (t.subject === 'interview-qa' && step && IQA_LEVEL1.has(step)) p = P0_RULE;
    else if (t.subject === 'behavioral' && /^Part (I|II) —/.test(String(t.group ?? ''))) p = P0_RULE;
    else if (t.subject === 'tixolve' && TIXOLVE.has(t.id)) p = P0_RULE;
    else if (t.subject === 'projects' && t.id === 'projects.work.autorca') p = P0_RULE;
    else if (dsaFirst && type === 'd' && dsaFirst.has(id)) p = P0_RULE;
    else if ((t.subject === 'java' || t.subject === 'spring') && type === 'x') p = P0_RULE;
    const out = c.slice(0, 8);
    out[8] = p;
    if (c.length > 9) out[9] = c[9];
    return out;
  });
}
