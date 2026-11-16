// Per-subject flashcards (lazy). Format: see src/lib/cards.js.
import type { APIRoute } from 'astro';
import { subjects } from '../../lib/subjects';
import { subjectCards } from '../../lib/cards-build';

export function getStaticPaths() { return subjects.map((s) => ({ params: { subject: s.id } })); }
export const GET: APIRoute = async ({ params }) =>
  new Response(JSON.stringify(await subjectCards(params.subject!)), { headers: { 'Content-Type': 'application/json' } });
