// Global (small) search index — see src/lib/search.ts for the format.
import type { APIRoute } from 'astro';
import { globalIndex } from '../lib/search';

export const GET: APIRoute = async () =>
  new Response(JSON.stringify(await globalIndex()), { headers: { 'Content-Type': 'application/json' } });
