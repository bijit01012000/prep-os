// All P0 card ids (+ reason 1 source / 2 rule) for the reels coverage dashboard.
import type { APIRoute } from 'astro';
import { p0List } from '../../lib/cards-build';

export const GET: APIRoute = async () =>
  new Response(JSON.stringify(await p0List()), { headers: { 'Content-Type': 'application/json' } });
