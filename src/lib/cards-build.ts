// Build-time card generation (Astro side). Cards live in lazy per-subject JSON; a tiny manifest holds counts + topic→subject.
import { getTopics } from './content';
import { subjects } from './subjects';
import { topicCards, attachExcerpts } from './cards.js';
import { annotateP0 } from './p0.js';
import { unitsOf, buildToc } from './content';

const real = async () => (await getTopics()).filter((t) => !/fixture/i.test(t.id));

/** Cards of one topic: base tuple [0..7] + [8] P0 flag (0 | 1 source | 2 rule) + [9] anchor (DSA problem heading id) | 0. */
/** Excerpt length per subject — lowered for a subject whose card file would exceed ~1.5 MB. */
const EXCERPT_WORDS: Record<string, number> = {};
export function cardsOf(t: any, maxWords = EXCERPT_WORDS[t.subject] ?? 160) {
  const anchors = new Map(unitsOf(t).filter((u) => u.cardId).map((u) => [u.cardId!, u.id]));
  const base = topicCards({ id: t.id, subject: t.subject, title: t.title, questions: t.questions as any[], revise: t.revise });
  const withP0 = annotateP0(t, base).map((c) => { c[9] = c[1] === 'd' ? anchors.get(c[0]) ?? 0 : 0; return c; });
  // [10] = verbatim "From the lesson" excerpt [sectionTitle, anchorId, markdown] | 0 (thin answers only)
  return attachExcerpts(t, withP0, maxWords);
}

export async function subjectCards(subject: string) {
  // keep each lazy subject file under ~1.5 MB: shorten the excerpts for big subjects (160 → 110 → 80 words)
  let out: any;
  for (const w of [160, 110, 80]) {
    EXCERPT_WORDS[subject] = w;
    out = await buildSubject(subject, w);
    if (new TextEncoder().encode(JSON.stringify(out)).length <= 1_500_000) break;
  }
  return out;
}

async function buildSubject(subject: string, maxWords: number) {
  const topics = (await real()).filter((t) => t.subject === subject);
  const meta: Record<string, [string, string, string]> = {};
  const cards: unknown[] = [];
  for (const t of topics) {
    buildToc(t);
    const cs = cardsOf(t, maxWords);
    if (!cs.length) continue;
    meta[t.id] = [t.title, t.slug, t.group ?? ''];
    cards.push(...cs);
  }
  return { s: subject, t: meta, c: cards };
}

export async function manifest() {
  const topics = await real();
  const counts: Record<string, Record<string, number>> = {};
  const tops: [string, string, number, number, string, string, string, string][] = [];
  for (const t of topics) {
    const cs = cardsOf(t);
    if (!cs.length) continue;
    const c = (counts[t.subject] ??= { q: 0, rq: 0, x: 0, d: 0, p0: 0 });
    for (const x of cs) { c[x[1]]++; if (x[8]) c.p0++; }
    // [topicId, subjectId, cards, p0 cards, title, group, subgroup, slug] — denominators for the coverage heatmap
    tops.push([t.id, t.subject, cs.length, cs.filter((x: any) => x[8]).length, t.title, t.group ?? '', (t as any).subgroup ?? '', t.slug]);
  }
  return {
    subjects: subjects.filter((s) => counts[s.id]).map((s) => [s.id, s.label, s.hue, s.glyph, counts[s.id]]),
    topics: tops,
  };
}

/** Every P0 card id with its reason (1 source · 2 rule) — loaded by the coverage dashboard. */
export async function p0List() {
  const out: [string, number][] = [];
  for (const t of await real()) for (const c of cardsOf(t)) if (c[8]) out.push([c[0], c[8]]);
  return out;
}
