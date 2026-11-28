// PrepOS Bot — small pure helpers shared by the Worker routes (no I/O, unit-tested in tools/qa/test_bot.mjs).

export const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
export const MODELS = ['haiku', 'sonnet', 'opus'];
export const DEFAULT_MODEL = 'sonnet';
export const DEFAULT_TTL_MS = 60_000;          // bridge is "online" iff its last heartbeat is younger than this
export const MIN_SECRET_LEN = 32;

/**
 * Constant-time string compare. Runs over the full length of `expected` regardless of where (or whether) the
 * strings differ, and folds a length mismatch into the result instead of returning early.
 */
export function timingSafeEqualStr(provided, expected) {
  const a = String(provided ?? '');
  const b = String(expected ?? '');
  let d = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) d |= (a.charCodeAt(i) | 0) ^ b.charCodeAt(i);
  return d === 0;
}

/** True iff the request carries the configured shared secret (and a usable secret is configured at all). */
export function checkSecret(provided, expected) {
  if (typeof expected !== 'string' || expected.length < MIN_SECRET_LEN || /CHANGE_ME/.test(expected)) return false;
  return timingSafeEqualStr(provided, expected);
}

/** Heartbeat freshness → online / offline. `row` = { url, ts } or null. */
export function bridgeState(row, now = Date.now(), ttlMs = DEFAULT_TTL_MS) {
  const ts = row && Number(row.ts);
  if (!ts || !row.url) return { online: false, lastSeen: ts || null, url: null };
  const online = now - ts >= 0 && now - ts < ttlMs;
  return { online, lastSeen: ts, url: online ? row.url : null };
}

/**
 * The only bridge URLs the Worker will ever forward chats to (stops a leaked secret from redirecting your chats
 * to an arbitrary host): https://<random>.trycloudflare.com, any extra host in BOT_BRIDGE_HOSTS (comma list,
 * for a named tunnel), and http://127.0.0.1 / localhost only when BOT_ALLOW_LOCAL=1 (local e2e tests).
 */
export function validateBridgeUrl(raw, env = {}) {
  if (typeof raw !== 'string' || raw.length > 300) return null;
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.username || u.password || u.search || u.hash) return null;
  if (u.pathname !== '/' && u.pathname !== '') return null;
  const host = u.hostname.toLowerCase();
  const extra = String(env.BOT_BRIDGE_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const okRemote = u.protocol === 'https:' && !u.port && ((/^[a-z0-9-]+\.trycloudflare\.com$/.test(host) && host !== 'api.trycloudflare.com') || extra.includes(host));
  const okLocal = String(env.BOT_ALLOW_LOCAL || '') === '1' && u.protocol === 'http:' && (host === '127.0.0.1' || host === 'localhost');
  if (!okRemote && !okLocal) return null;
  return `${u.protocol}//${u.host}`;
}

/**
 * Model → the `claude --model` alias the bridge accepts. Takes the alias ('haiku'|'sonnet'|'opus') or a full model id
 * the widget sends ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5', …). Unknown → null.
 */
export function normalizeModel(raw) {
  if (raw == null || raw === '') return DEFAULT_MODEL;
  const s = String(raw).toLowerCase().trim();
  if (MODELS.includes(s)) return s;
  const m = /^claude-(haiku|sonnet|opus)(?:-[a-z0-9.-]{1,24})?$/.exec(s);
  return m ? m[1] : null;
}

const clip = (v, max) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '');

export const LIMITS = {
  body: 64 * 1024, message: 8000, path: 300, title: 200, question: 1200, selection: 4000, myVersion: 8000, progress: 4000,
};

/** Validate + normalize a POST /api/bot/chat body. Returns { ok, value } or { ok:false, error }. */
export function validateChat(body, chipIds = []) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid-body' };
  const out = {};
  if (body.message != null && typeof body.message !== 'string') return { ok: false, error: 'message-not-string' };
  if (typeof body.message === 'string' && body.message.length > LIMITS.message) return { ok: false, error: 'message-too-long' };
  out.message = clip(body.message, LIMITS.message);
  out.chip = null;
  if (body.chip != null && body.chip !== '') {
    if (!chipIds.includes(body.chip)) return { ok: false, error: 'bad-chip' };
    out.chip = body.chip;
  }
  if (!out.message && !out.chip) return { ok: false, error: 'empty-message' };
  out.model = normalizeModel(body.model);
  if (!out.model) return { ok: false, error: 'bad-model' };
  out.threadId = null;
  if (body.threadId != null && body.threadId !== '') {
    if (typeof body.threadId !== 'string' || !ID_RE.test(body.threadId)) return { ok: false, error: 'bad-thread-id' };
    out.threadId = body.threadId;
  }
  const c = body.context && typeof body.context === 'object' && !Array.isArray(body.context) ? body.context : {};
  const ctx = {};
  const path = clip(c.path, LIMITS.path);
  ctx.path = path.startsWith('/') && !path.startsWith('//') ? path : '';
  const subject = clip(c.subject, 40).toLowerCase();
  ctx.subject = /^[a-z0-9-]{1,40}$/.test(subject) ? subject : '';
  const topicId = clip(c.topicId, 120);
  ctx.topicId = /^[\w.:-]{1,120}$/.test(topicId) ? topicId : '';
  ctx.title = clip(c.title, LIMITS.title);
  const qid = clip(c.questionId, 80);
  ctx.questionId = /^[\w.:#-]{1,80}$/.test(qid) ? qid : '';
  ctx.question = clip(c.question, LIMITS.question);
  ctx.selection = clip(c.selection, LIMITS.selection);
  ctx.myVersion = clip(c.myVersion, LIMITS.myVersion);
  ctx.progress = null;
  if (c.progress && typeof c.progress === 'object' && !Array.isArray(c.progress)) {
    try { const s = JSON.stringify(c.progress); if (s.length <= LIMITS.progress) ctx.progress = JSON.parse(s); } catch { /* drop */ }
  }
  out.context = ctx;
  return { ok: true, value: out };
}

/** /learn|revise|visualize/<subject>/<slug>/ → { subject, learnPath } (the lesson page that holds the topic text). */
export function topicFromPath(path) {
  const m = /^\/(?:learn|revise|visualize)\/([a-z0-9-]{1,40})\/([A-Za-z0-9._-]{1,160})\/?(?:[?#].*)?$/.exec(String(path || ''));
  return m ? { subject: m[1], learnPath: `/learn/${m[1]}/${m[2]}/` } : null;
}
