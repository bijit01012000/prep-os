// Job Hunt OS: compact topic list for "Prep for this interview" matching — [title, tags[], subject, learnUrl, group].
import type { APIRoute } from 'astro';
import { getTopics } from '../../lib/content';
import { learnUrl } from '../../lib/url';

export const GET: APIRoute = async () => {
  const topics = await getTopics();
  const rows = topics.map((t) => [t.title, (t.tags ?? []).slice(0, 12), t.subject, learnUrl(t.subject, t.slug), [t.group, t.subgroup].filter(Boolean).join(' › ')]);
  return new Response(JSON.stringify(rows), { headers: { 'Content-Type': 'application/json' } });
};
