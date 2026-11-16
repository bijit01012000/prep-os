// Search index builders (build time). Split for scale (~500 topics):
//  - /search-index.json  (global, small, loaded first): compact arrays
//      { s: [[subjectId, label]], t: [[title, subjectIdx, group, learnUrl]], q: [[question, topicIdx, anchor]] }
//  - /search/<subject>.json (lazy full text): [[kind, title, context, url]]  kind: section | answer | revise
import { getTopics, type Topic } from './content';
import { subjects } from './subjects';
import { stripMd } from './md';
import { learnUrl, reviseUrl } from './url';

const qAnchor = (q: Topic['questions'][number], i: number) => `q-${q.id ? q.id.replace(/^q-/, '') : i + 1}`;

export async function globalIndex() {
  const topics = await getTopics();
  const sIdx = new Map(subjects.map((s, i) => [s.id, i]));
  return {
    s: subjects.map((s) => [s.id, s.label]),
    t: topics.map((t) => [t.title, sIdx.get(t.subject) ?? 0, [t.group, t.subgroup].filter(Boolean).join(' › '), learnUrl(t.subject, t.slug), t.id]),
    q: topics.flatMap((t, ti) => [
      ...t.questions.map((q, i) => [q.q, ti, qAnchor(q, i)]),
      ...t.revise.topQuestions.filter((rq) => !t.questions.some((q) => q.q === rq.q)).map((rq) => [rq.q, ti, '']),
    ]),
  };
}

export async function subjectChunk(subject: string) {
  const topics = (await getTopics()).filter((t) => t.subject === subject);
  const out: [string, string, string, string][] = [];
  for (const t of topics) {
    const L = learnUrl(t.subject, t.slug), R = reviseUrl(t.subject, t.slug);
    if (t.summary) out.push(['summary', t.title, stripMd(t.summary).slice(0, 160), L]);
    for (const b of t.learn as any[]) if (b.type === 'heading') out.push(['section', String(b.text ?? ''), t.title, `${L}#${b.id ?? ''}`]);
    t.questions.forEach((q, i) => out.push(['answer', q.q, stripMd(q.a).slice(0, 200), `${L}#${qAnchor(q, i)}`]));
    for (const b of [...t.revise.mustKnow, ...t.revise.sheet, ...t.revise.traps]) out.push(['revise', stripMd(b), t.title, R]);
  }
  return out;
}
