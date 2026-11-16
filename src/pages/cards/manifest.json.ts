// Tiny manifest: subjects with per-type card counts + topic→subject (for the revision pile).
import type { APIRoute } from 'astro';
import { manifest } from '../../lib/cards-build';

export const GET: APIRoute = async () =>
  new Response(JSON.stringify(await manifest()), { headers: { 'Content-Type': 'application/json' } });
