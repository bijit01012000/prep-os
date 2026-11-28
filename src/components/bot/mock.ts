// QA-only mock of the bot API (activated by ?botmock=1 / ?botmock=offline). Never used in normal operation.
const THREADS = 'prepos:botmock:threads';
const rd = (): Record<string, any> => { try { return JSON.parse(localStorage.getItem(THREADS) || '{}'); } catch { return {}; } };
const wr = (v: any) => { try { localStorage.setItem(THREADS, JSON.stringify(v)); } catch { /* ignore */ } };
const json = (o: any, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

const REPLY = (msg: string, chip?: string) =>
  `**Mock reply** (${chip ?? 'free chat'}) to: _${msg.slice(0, 80)}_\n\n` +
  `Here is a short answer with a list:\n\n- Point one about the idea\n- Point two with \`inline code\`\n- Point three\n\n` +
  '```java\nclass Demo {\n  public static void main(String[] args) {\n    System.out.println("hello");\n  }\n}\n```\n\n' +
  `Then a closing paragraph that is long enough to wrap onto several lines on a narrow phone screen so we can check that nothing overflows horizontally at 320px.\n`;

export async function mockFetch(url: string, init: RequestInit | undefined, mode: string): Promise<Response> {
  const u = new URL(url, location.origin);
  const method = (init?.method ?? 'GET').toUpperCase();
  const online = mode !== 'offline';
  if (u.pathname === '/api/bot/status') return json({ online, lastSeen: Date.now() });
  if (u.pathname === '/api/bot/chat' && method === 'POST') {
    if (!online) return json({ error: 'offline' }, 503);
    const b = JSON.parse(String(init?.body ?? '{}'));
    const all = rd();
    const id = b.threadId || 't' + Math.random().toString(36).slice(2, 8);
    const th = (all[id] ??= { id, title: String(b.message).slice(0, 50), topicId: b.context?.topicId ?? '', updatedAt: Date.now(), messages: [] });
    th.messages.push({ role: 'user', content: b.message });
    const text = REPLY(b.message, b.chip) + (b.context?.selection ? `\n> selection: ${String(b.context.selection).slice(0, 60)}\n` : '');
    const enc = new TextEncoder();
    const signal = init?.signal as AbortSignal | undefined;
    const stream = new ReadableStream({
      async start(c) {
        const parts = text.match(/.{1,14}/gs) ?? [];
        let acc = '';
        for (const p of parts) {
          if (signal?.aborted) { c.error(new DOMException('Aborted', 'AbortError')); return; }
          await new Promise((r) => setTimeout(r, 55));
          acc += p;
          c.enqueue(enc.encode(`event: delta\ndata: ${JSON.stringify({ text: p })}\n\n`));
        }
        th.messages.push({ role: 'assistant', content: acc, sources: [{ title: 'Mock source', url: '/' }] });
        th.updatedAt = Date.now(); all[id] = th; wr(all);
        c.enqueue(enc.encode(`event: done\ndata: ${JSON.stringify({ threadId: id, sources: [{ title: 'Mock source', url: '/' }] })}\n\n`));
        c.close();
      },
    });
    signal?.addEventListener('abort', () => { /* stream errors on next tick */ });
    return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  }
  if (u.pathname === '/api/bot/threads' && method === 'GET') {
    const t = u.searchParams.get('topicId') ?? '';
    return json({ threads: Object.values(rd()).filter((x: any) => x.topicId === t).sort((a: any, b: any) => b.updatedAt - a.updatedAt).map((x: any) => ({ id: x.id, title: x.title, updatedAt: x.updatedAt })) });
  }
  const m = /^\/api\/bot\/threads\/([^/]+)$/.exec(u.pathname);
  if (m && method === 'GET') { const t = rd()[m[1]]; return t ? json({ thread: { id: t.id, title: t.title }, messages: t.messages }) : json({ error: 'not found' }, 404); }
  if (m && method === 'DELETE') { const a = rd(); delete a[m[1]]; wr(a); return json({ ok: true }); }
  return json({ error: 'not found' }, 404);
}
