// Compact topic list for the daily planner (loaded lazily by /plan/ and the dashboard card).
import type { APIRoute } from 'astro';
import { getTopics, unitsOf } from '../lib/content';
import { subjects } from '../lib/subjects';

export const GET: APIRoute = async () => {
  const topics = await getTopics();
  const body = {
    s: subjects.map((s) => [s.id, s.label, s.hue, s.glyph]),
    t: topics.map((t, i) => [
      t.id, t.subject, t.slug, i, t.title,
      t.difficulty === 'advanced' ? 2 : t.difficulty === 'intermediate' ? 1 : 0,
      t.estMinutes?.learn ?? 10, t.estMinutes?.revise ?? 2, t.questions.length,
      // per-problem units for unit-tracked subjects (DSA): [unitId, title, theory 0/1, cardId|0]
      (() => { const u = unitsOf(t); return u.length ? u.map((x) => [x.id, x.title, x.theory ? 1 : 0, x.cardId ?? 0]) : 0; })(),
    ]),
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
};
