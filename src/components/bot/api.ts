// Bot API client (see docs/PREPOS_BOT_PLAN.md §7). Same-origin, cookie-authenticated.
// Dev/QA only: `?botmock=1` (or sessionStorage prepos:botmock = 1|offline) swaps fetch for a local mock (./mock.ts, lazy chunk).
export interface Source { title: string; url: string }
export interface ThreadSummary { id: string; title?: string; updatedAt?: number | string }
export interface ThreadMessage { role: 'user' | 'assistant'; content: string; sources?: Source[] }
export class BotError extends Error { constructor(public kind: 'offline' | 'auth' | 'network' | 'server', msg: string) { super(msg); } }

const MOCK_KEY = 'prepos:botmock';
export function mockMode(): string {
  try {
    const q = new URLSearchParams(location.search).get('botmock');
    if (q) sessionStorage.setItem(MOCK_KEY, q);
    return sessionStorage.getItem(MOCK_KEY) ?? '';
  } catch { return ''; }
}
async function f(input: string, init?: RequestInit): Promise<Response> {
  const m = mockMode();
  if (m) return (await import('./mock')).mockFetch(input, init, m);
  return fetch(input, { credentials: 'same-origin', ...init });
}
const toErr = (r: Response) =>
  r.status === 401 || r.status === 403 ? new BotError('auth', 'Session expired. Reload the page to sign in again.')
  : r.status === 503 ? new BotError('offline', 'Bot offline — start the bridge on your Mac')
  : r.status === 409 ? new BotError('server', 'The bot is still answering your previous message — wait a moment or press Stop.')
  : new BotError('server', `Server error (${r.status})`);

export async function getStatus(signal?: AbortSignal): Promise<{ online: boolean; lastSeen?: number }> {
  try {
    const r = await f('/api/bot/status', { signal });
    if (!r.ok) return { online: false };
    const j = await r.json();
    return { online: !!j.online, lastSeen: j.lastSeen };
  } catch { return { online: false }; }
}

export async function listThreads(topicId: string): Promise<ThreadSummary[]> {
  try {
    const r = await f(`/api/bot/threads?topicId=${encodeURIComponent(topicId)}`);
    if (!r.ok) return [];
    const j = await r.json();
    return (Array.isArray(j) ? j : j.threads ?? []) as ThreadSummary[];
  } catch { return []; }
}
export async function getThread(id: string): Promise<ThreadMessage[] | null> {
  try {
    const r = await f(`/api/bot/threads/${encodeURIComponent(id)}`);
    if (!r.ok) return null;
    const j = await r.json();
    const msgs = (j.messages ?? j.thread?.messages ?? []) as any[];
    return msgs.map((m) => ({ role: m.role, content: String(m.content ?? m.text ?? ''), sources: m.sources }));
  } catch { return null; }
}
export async function deleteThread(id: string): Promise<boolean> {
  try { return (await f(`/api/bot/threads/${encodeURIComponent(id)}`, { method: 'DELETE' })).ok; } catch { return false; }
}

export interface ChatBody { threadId?: string; message: string; model?: string; chip?: string; context: any }
export interface ChatHandlers { onDelta(t: string): void; onDone(d: { threadId?: string; sources?: Source[] }): void }

/** POST /api/bot/chat and parse the SSE stream. Throws BotError; AbortError propagates on abort. */
export async function chat(body: ChatBody, h: ChatHandlers, signal: AbortSignal): Promise<void> {
  let r: Response;
  try {
    r = await f('/api/bot/chat', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'text/event-stream' }, body: JSON.stringify(body), signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw e;
    throw new BotError('network', 'Network error — check your connection and retry.');
  }
  if (!r.ok || !r.body) throw toErr(r);
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let finished = false;
  const dispatch = (block: string) => {
    let ev = 'message'; const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) ev = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) return;
    let j: any; try { j = JSON.parse(data.join('\n')); } catch { return; }
    if (ev === 'delta') h.onDelta(String(j.text ?? ''));
    else if (ev === 'done') { finished = true; h.onDone({ threadId: j.threadId, sources: j.sources }); }
    else if (ev === 'error') throw new BotError(/offline/i.test(j.message ?? '') ? 'offline' : 'server', String(j.message || 'The bot hit an error.'));
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const m = /^\r?\n\r?\n/.exec(buf.slice(i))!;
        dispatch(buf.slice(0, i)); buf = buf.slice(i + m[0].length);
      }
    }
    if (buf.trim()) dispatch(buf);
  } catch (e: any) {
    if (e?.name === 'AbortError' || e instanceof BotError) throw e;
    throw new BotError('network', 'Connection lost while streaming.');
  }
  if (!finished) h.onDone({});
}
