// PrepOS Bot — Worker API under /api/bot/* (docs/BOT.md, contract in docs/PREPOS_BOT_PLAN.md §7).
//   botHeartbeat  POST /api/bot/heartbeat  — shared-secret auth (x-bot-secret), called by the bridge on the Mac.
//   botApi        everything else          — the caller (worker.js) has already checked the login cookie.
// Privacy: the user's messages + page context go ONLY to their own bridge (→ `claude -p` on their Mac → Anthropic)
// and into their own D1 (thread history). Nothing is logged: errors log a short code, never message content.
import { sseEncode, createSseParser } from './sse.js';
import { ID_RE, LIMITS, DEFAULT_TTL_MS, checkSecret, bridgeState, validateBridgeUrl, validateChat, topicFromPath } from './util.js';
import { CHIP_IDS, buildSystem, buildMessages, displayText, threadTitle } from './prompt.js';
import { tokenize, rank, sourceTitle, selectBlocks, subjectDocs, globalDocs, topicTitles } from './retrieve.js';
import { lessonBlocks } from './lesson.js';

const HDR = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: HDR });
const BRIDGE_TIMEOUT_MS = 130_000;          // the bridge itself stops `claude` at 120 s
const MAX_REPLY_CHARS = 40_000;
const LESSON_BUDGET = 14_000;
const HISTORY_ROWS = 16;

class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }

const dbOf = (env) => env.BOT_DB || env.JOBS_DB || null;
const ttlOf = (env) => Number(env.BOT_TTL_MS) || DEFAULT_TTL_MS;
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join('');
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
const first = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).first()) ?? null;

/** Same-origin check for cookie-authenticated writes (CSRF), as in the jobs API. */
function checkWrite(request, url) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) throw new HttpError(403, 'bad-origin');
  const sfs = request.headers.get('sec-fetch-site');
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') throw new HttpError(403, 'bad-origin');
}
async function readJson(request, max) {
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new HttpError(415, 'json-required');
  if (Number(request.headers.get('content-length') || 0) > max) throw new HttpError(413, 'too-large');
  const text = await request.text();
  if (text.length > max) throw new HttpError(413, 'too-large');
  try { const v = JSON.parse(text || '{}'); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; }
  catch { throw new HttpError(400, 'invalid-json'); }
}
function fail(e, where) {
  if (e instanceof HttpError) return json({ error: e.code, ...(e.extra || {}) }, e.status);
  const msg = String(e?.message || e);
  if (/no such table/i.test(msg)) return json({ error: 'db-not-migrated', hint: 'Apply migrations/jobs/0002_bot.sql with wrangler d1 execute' }, 503);
  console.error(`bot ${where} error`, msg.slice(0, 120).replace(/[^\w .:-]/g, ''));   // never message content
  return json({ error: 'server-error' }, 500);
}

const getBridge = (db) => first(db, "SELECT url, ts FROM bot_bridge WHERE k = 'bridge'");

// ------------------------------------------------------------------------------------------------ heartbeat
export async function botHeartbeat(request, env) {
  try {
    if (request.method !== 'POST') throw new HttpError(405, 'method-not-allowed');
    const db = dbOf(env);
    if (!db || !env.BOT_SHARED_SECRET) throw new HttpError(501, 'bot-not-configured');
    if (!checkSecret(request.headers.get('x-bot-secret'), env.BOT_SHARED_SECRET)) throw new HttpError(401, 'unauthorized');
    const body = await readJson(request, 2048);
    if (body.stopping === true) {
      await db.prepare("DELETE FROM bot_bridge WHERE k = 'bridge'").run();
      return json({ ok: true, online: false });
    }
    const url = validateBridgeUrl(body.url, env);
    if (!url) throw new HttpError(422, 'bad-url');
    const info = JSON.stringify({ version: String(body.version || '').slice(0, 40) });
    const now = Date.now();
    await db.prepare("INSERT INTO bot_bridge (k, url, ts, info) VALUES ('bridge', ?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET url = ?1, ts = ?2, info = ?3")
      .bind(url, now, info).run();
    return json({ ok: true, ttlMs: ttlOf(env), serverTime: now });
  } catch (e) { return fail(e, 'heartbeat'); }
}

// ------------------------------------------------------------------------------------------------ context
async function buildContext(env, origin, ctx, message, chip) {
  const topic = topicFromPath(ctx.path);
  const subject = ctx.subject || topic?.subject || '';
  const terms = tokenize([message, ctx.question, ctx.selection.slice(0, 1500), ctx.title].join(' '));
  let lesson = null;
  if (topic) {
    try {
      const blocks = await lessonBlocks(env, origin, topic.learnPath);
      if (blocks.length) lesson = { url: topic.learnPath, blocks: selectBlocks(blocks, terms, LESSON_BUDGET) };
    } catch { /* page text is optional */ }
  }
  let docs = [];
  try { docs = subject ? await subjectDocs(env, origin, subject) : await globalDocs(env, origin); } catch { /* optional */ }
  const passages = rank(docs, terms, 6, { skipUrlPrefix: lesson ? lesson.url : '' });
  let due = [];
  const ids = Array.isArray(ctx.progress?.dueTopicIds) ? ctx.progress.dueTopicIds.filter((x) => typeof x === 'string' && /^[\w.:-]{1,120}$/.test(x)).slice(0, 12) : [];
  if (chip === 'study-today' && ids.length) { try { due = await topicTitles(env, origin, ids); } catch { /* optional */ } }
  const sources = [];
  if (lesson) sources.push({ title: ctx.title || 'This page', url: lesson.url });
  for (const p of passages) sources.push({ title: sourceTitle(p), url: p.url });
  for (const d of due) sources.push({ title: d.title, url: d.url });
  return { system: buildSystem({ ctx, lesson, passages, due }), sources };
}

/** Sources the reply actually cites first, then the remaining retrieved ones (max 6). */
function orderSources(sources, text) {
  const seen = new Set();
  const uniq = sources.filter((s) => !seen.has(s.url) && seen.add(s.url));
  const cited = uniq.filter((s) => text.includes(s.url.split('#')[0]));
  const rest = uniq.filter((s) => !cited.includes(s));
  return [...cited, ...rest].slice(0, 6);
}

// ------------------------------------------------------------------------------------------------ chat (SSE)
async function chat(request, env, url, ctx, db) {
  const v = validateChat(await readJson(request, LIMITS.body), CHIP_IDS);
  if (!v.ok) throw new HttpError(422, v.error);
  const { message, chip, model, context } = v.value;
  let threadId = v.value.threadId;
  if (!env.BOT_SHARED_SECRET) throw new HttpError(501, 'bot-not-configured');

  const st = bridgeState(await getBridge(db), Date.now(), ttlOf(env));
  if (!st.online) return json({ error: 'offline', lastSeen: st.lastSeen }, 503);

  let history = [];
  let seq = 0;
  const isNew = !threadId;
  if (threadId) {
    if (!(await first(db, 'SELECT id FROM bot_threads WHERE id = ?', threadId))) throw new HttpError(404, 'thread-not-found');
    history = (await all(db, 'SELECT role, content, chip, seq FROM bot_messages WHERE thread_id = ? ORDER BY seq DESC LIMIT ?', threadId, HISTORY_ROWS)).reverse();
    seq = (await first(db, 'SELECT COALESCE(MAX(seq), 0) AS n FROM bot_messages WHERE thread_id = ?', threadId))?.n || 0;
  } else threadId = newId();

  const { system, sources } = await buildContext(env, url.origin, context, message, chip);
  const messages = buildMessages(history, message, chip);

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), BRIDGE_TIMEOUT_MS);
  try { request.signal?.addEventListener?.('abort', () => ac.abort()); } catch { /* not supported */ }   // browser left → stop the model
  let res;
  try {
    res = await fetch(`${st.url}/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream', 'x-bot-secret': env.BOT_SHARED_SECRET },
      body: JSON.stringify({ system, messages, model, threadId }),
      signal: ac.signal,
      redirect: 'manual',   // never follow a redirect with the secret header
    });
  } catch {
    clearTimeout(timer);
    return json({ error: 'offline', reason: 'bridge-unreachable' }, 503);
  }
  if (!res.ok || !res.body) {
    clearTimeout(timer);
    try { await res.body?.cancel(); } catch { /* ignore */ }
    if (res.status === 409) return json({ error: 'busy', hint: 'A reply for this thread is still streaming.' }, 409);
    if (res.status === 401) return json({ error: 'bridge-auth', hint: 'BOT_SHARED_SECRET differs between wrangler.jsonc and the bridge .env' }, 502);
    if ([502, 503, 504, 521, 522, 523, 530].includes(res.status)) return json({ error: 'offline', reason: 'tunnel-down' }, 503);
    if (res.status === 429) return json({ error: 'busy', hint: 'The bridge is handling too many requests — try again in a moment.' }, 409);
    return json({ error: 'bridge-error', status: res.status }, 502);
  }

  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  const pump = (async () => {
    let text = '';
    let finished = false;
    let failed = null;
    let clientGone = false;
    const send = async (ev, data) => {
      if (clientGone) return;
      try { await writer.write(enc.encode(sseEncode(ev, data))); } catch { clientGone = true; ac.abort(); }
    };
    let evs = [];
    const parser = createSseParser((ev, data) => evs.push([ev, data]));
    const handle = async () => {
      const batch = evs; evs = [];
      for (const [ev, data] of batch) {
        if (ev === 'delta' && typeof data?.text === 'string' && data.text) {
          if (text.length >= MAX_REPLY_CHARS) continue;
          text += data.text;
          await send('delta', { text: data.text });
        } else if (ev === 'done') finished = true;
        else if (ev === 'error') failed = String(data?.message || 'The bridge reported an error.').slice(0, 300);
      }
    };
    try {
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(value);
        await handle();
        if (clientGone) { try { await reader.cancel(); } catch { /* ignore */ } break; }
      }
      parser.end();
      await handle();
    } catch {
      if (!clientGone && !finished) failed = failed || (ac.signal.aborted ? 'The reply timed out.' : 'The connection to the bridge was interrupted.');
    }
    clearTimeout(timer);
    const finalSources = orderSources(sources, text);
    if (text) {
      const now = Date.now();
      const stored = finished && !failed ? text : `${text}\n\n_(reply interrupted)_`;
      try {
        const stmts = [];
        if (isNew) stmts.push(db.prepare('INSERT INTO bot_threads (id, topic_id, path, subject, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(threadId, context.topicId, context.path, context.subject, threadTitle(message, chip, context), now, now));
        else stmts.push(db.prepare('UPDATE bot_threads SET updated_at = ? WHERE id = ?').bind(now, threadId));
        stmts.push(db.prepare('INSERT INTO bot_messages (id, thread_id, seq, role, content, chip, model, sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(newId(), threadId, seq + 1, 'user', displayText(message, chip), chip || '', '', '[]', now));
        stmts.push(db.prepare('INSERT INTO bot_messages (id, thread_id, seq, role, content, chip, model, sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(newId(), threadId, seq + 2, 'assistant', stored, '', model, JSON.stringify(finalSources), now + 1));
        await db.batch(stmts);
      } catch (e) { console.error('bot save failed', String(e?.message || e).slice(0, 80).replace(/[^\w .:-]/g, '')); }
    }
    if (!text) await send('error', { message: failed || 'The model returned an empty reply.' });
    else if (failed && !finished) await send('error', { message: failed, threadId });
    else await send('done', { threadId, sources: finalSources });
    try { await writer.close(); } catch { /* client gone */ }
  })();
  if (ctx?.waitUntil) ctx.waitUntil(pump);
  return new Response(readable, { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'x-robots-tag': 'noindex, nofollow' } });
}

// ------------------------------------------------------------------------------------------------ threads
const shapeThread = (r) => ({ id: r.id, title: r.title, topicId: r.topic_id, path: r.path, subject: r.subject, createdAt: r.created_at, updatedAt: r.updated_at, messages: r.n ?? undefined });
const shapeMsg = (r) => {
  let sources = [];
  try { sources = JSON.parse(r.sources || '[]'); } catch { /* ignore */ }
  return { id: r.id, role: r.role, content: r.content, chip: r.chip || undefined, model: r.model || undefined, sources, createdAt: r.created_at };
};

// ------------------------------------------------------------------------------------------------ router
export async function botApi(request, env, url, ctx) {
  const db = dbOf(env);
  const m = request.method;
  const parts = url.pathname.replace(/^\/api\/bot\/?/, '').split('/').filter(Boolean);
  const [a, b, c] = parts;
  try {
    if (!['GET', 'HEAD'].includes(m)) checkWrite(request, url);
    if (a === 'status' && !b && m === 'GET') {
      if (!db) return json({ online: false, lastSeen: null, configured: false });
      const st = bridgeState(await getBridge(db), Date.now(), ttlOf(env));
      return json({ online: st.online, lastSeen: st.lastSeen, configured: !!env.BOT_SHARED_SECRET });
    }
    if (!db) throw new HttpError(501, 'bot-not-configured');
    if (a === 'chat' && !b && m === 'POST') return await chat(request, env, url, ctx, db);
    if (a === 'threads' && !c) {
      if (!b && m === 'GET') {
        const has = url.searchParams.has('topicId');
        const topicId = (url.searchParams.get('topicId') || '').slice(0, 120);
        const sql = `SELECT t.*, (SELECT COUNT(*) FROM bot_messages mm WHERE mm.thread_id = t.id) AS n FROM bot_threads t ${has ? 'WHERE t.topic_id = ?' : ''} ORDER BY t.updated_at DESC LIMIT ?`;
        const rows = has ? await all(db, sql, topicId, 50) : await all(db, sql, 100);
        return json({ threads: rows.map(shapeThread) });
      }
      if (!b && m === 'DELETE') {
        const n = (await first(db, 'SELECT COUNT(*) AS n FROM bot_threads'))?.n || 0;
        await db.batch([db.prepare('DELETE FROM bot_messages'), db.prepare('DELETE FROM bot_threads')]);
        return json({ ok: true, deleted: n });
      }
      if (b) {
        if (!ID_RE.test(b)) throw new HttpError(400, 'bad-id');
        const t = await first(db, 'SELECT * FROM bot_threads WHERE id = ?', b);
        if (!t) throw new HttpError(404, 'not-found');
        if (m === 'GET') {
          const msgs = await all(db, 'SELECT * FROM bot_messages WHERE thread_id = ? ORDER BY seq LIMIT 500', b);
          return json({ thread: shapeThread(t), messages: msgs.map(shapeMsg) });
        }
        if (m === 'DELETE') {
          await db.batch([db.prepare('DELETE FROM bot_messages WHERE thread_id = ?').bind(b), db.prepare('DELETE FROM bot_threads WHERE id = ?').bind(b)]);
          return json({ ok: true });
        }
      }
    }
    if (a === 'heartbeat') throw new HttpError(405, 'method-not-allowed');
    throw new HttpError(404, 'not-found');
  } catch (e) { return fail(e, 'api'); }
}
