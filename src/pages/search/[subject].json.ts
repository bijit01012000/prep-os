// Per-subject full-text search chunk, fetched lazily by SearchApp.
import type { APIRoute } from 'astro';
import { subjects } from '../../lib/subjects';
import { subjectChunk } from '../../lib/search';

export function getStaticPaths() {
  return subjects.map((s) => ({ params: { subject: s.id } }));
}
export const GET: APIRoute = async ({ params }) =>
  new Response(JSON.stringify(await subjectChunk(params.subject!)), { headers: { 'Content-Type': 'application/json' } });
