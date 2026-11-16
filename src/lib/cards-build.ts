// Build-time card generation (Astro side). Cards live in lazy per-subject JSON; a tiny manifest holds counts + topic→subject.
import { getTopics } from './content';
import { subjects } from './subjects';
import { topicCards } from './cards.js';

const real = async () => (await getTopics()).filter((t) => !/fixture/i.test(t.id));

export async function subjectCards(subject: string) {
  const topics = (await real()).filter((t) => t.subject === subject);
  const meta: Record<string, [string, string, string]> = {};
  const cards: unknown[] = [];
  for (const t of topics) {
    const cs = topicCards({ id: t.id, subject: t.subject, title: t.title, questions: t.questions as any[], revise: t.revise });
    if (!cs.length) continue;
    meta[t.id] = [t.title, t.slug, t.group ?? ''];
    cards.push(...cs);
  }
  return { s: subject, t: meta, c: cards };
}

export async function manifest() {
  const topics = await real();
  const counts: Record<string, Record<string, number>> = {};
  const tmap: [string, number][] = [];
  const sIdx = new Map(subjects.map((s, i) => [s.id, i]));
  for (const t of topics) {
    const cs = topicCards({ id: t.id, subject: t.subject, title: t.title, questions: t.questions as any[], revise: t.revise });
    if (!cs.length) continue;
    tmap.push([t.id, sIdx.get(t.subject) ?? 0]);
    const c = (counts[t.subject] ??= { q: 0, rq: 0, x: 0, d: 0 });
    for (const x of cs) c[x[1]]++;
  }
  return {
    subjects: subjects.filter((s) => counts[s.id]).map((s) => [s.id, s.label, s.hue, s.glyph, counts[s.id]]),
    topics: tmap.map(([id, i]) => [id, subjects[i].id]),
  };
}
