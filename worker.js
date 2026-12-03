// Prep OS — Cloudflare Worker auth gate.
// Every request must carry a valid session cookie; otherwise the visitor gets a
// simple login page. Credentials + session token are verified server-side, so the
// static content is never served to unauthenticated visitors.
import { mergeStores } from './src/lib/merge.js';
import { getStore } from './src/storage/index.js';
import { jobsApi } from './src/server/jobs/api.js';
import { runCron } from './src/server/jobs/cron.js';
import { botApi, botHeartbeat } from './src/server/bot/api.js';
import { sessionTokens, roleFromCookie, roleFromCredentials, guestAssetPath, guestLocation, guestApi, shouldClearStorage, lastRoleFromCookie,
  GUEST_PROGRESS_KEY, ROLE_COOKIE } from './src/server/guest.js';

// Job Hunt OS PWA files that browsers fetch WITHOUT cookies (manifest, icons) — contain no personal data.
// Install assets only (no content): Jobs app + Prep/Reels app manifests and icons.
const PUBLIC_PWA = /^\/(jobs\/(manifest\.webmanifest|icons\/[\w.-]+\.(png|svg))|pwa\/(manifest\.webmanifest|icons\/[\w.-]+\.png))$/;

const GUEST_MAX_BODY = 512 * 1024;       // guest progress doc cap (shared, guessable account) — override with GUEST_MAX_DOC_BYTES
const DEFAULT_MAX_BODY = 5 * 1024 * 1024; // 5 MB (a doc with ~5,500 acted flashcards + notes is < 1 MB) (override with MAX_DOC_BYTES; KV allows up to 25 MiB per value)

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });

// Progress sync: single-user doc behind a pluggable store (src/storage/index.js: KV today, D1/others later).
// Never overwrites blindly — merges (src/lib/merge.js). Export/import endpoints make backend moves trivial.
// The guest (docs/GUEST.md) gets its own document (key GUEST_PROGRESS_KEY), GET/PUT only, with a smaller size cap.
async function progressApi(request, env, url, role = 'owner') {
  const guest = role === 'guest';
  const store = guest ? getStore(env, GUEST_PROGRESS_KEY) : getStore(env);
  if (!store) return json({ error: 'sync-not-configured' }, 501);
  const maxBody = guest ? (Number(env.GUEST_MAX_DOC_BYTES) || GUEST_MAX_BODY) : (Number(env.MAX_DOC_BYTES) || DEFAULT_MAX_BODY);
  const readBody = async () => {
    const origin = request.headers.get('origin');
    if (origin && origin !== url.origin) return { err: json({ error: 'bad-origin' }, 403) };
    if (Number(request.headers.get('content-length') || 0) > maxBody) return { err: json({ error: 'too-large' }, 413) };
    const text = await request.text();
    if (text.length > maxBody) return { err: json({ error: 'too-large' }, 413) };
    let body;
    try { body = JSON.parse(text); } catch { return { err: json({ error: 'invalid-json' }, 400) }; }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { err: json({ error: 'invalid-doc' }, 400) };
    return { body };
  };
  // Backup / migration helpers (same auth): download the whole document, or load one into the current backend.
  if (url.pathname === '/api/progress/export' && request.method === 'GET') {
    const doc = await store.load();
    return new Response(JSON.stringify({ backend: store.name, exportedAt: Date.now(), doc }, null, 2), {
      headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="prepos-progress-export.json"', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
  }
  if (url.pathname === '/api/progress/import' && request.method === 'POST') {
    const { body, err } = await readBody(); if (err) return err;
    const doc = body.doc && typeof body.doc === 'object' ? body.doc : body;      // accepts the export envelope or a bare doc
    const merged = mergeStores(await store.load(), doc);                         // merge, never clobber
    await store.save(merged);
    return json({ ok: true, backend: store.name });
  }
  if (url.pathname !== '/api/progress') return json({ error: 'not-found' }, 404);
  if (request.method === 'GET') {
    const doc = await store.load();
    return json({ doc: doc ? mergeStores(doc, null) : null, serverTime: Date.now(), backend: store.name });
  }
  if (request.method === 'PUT') {
    const { body, err } = await readBody(); if (err) return err;
    const merged = mergeStores(await store.load(), body);
    await store.save(merged);
    return json({ doc: merged, serverTime: Date.now(), backend: store.name });
  }
  return json({ error: 'method-not-allowed' }, 405);
}

const html = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', ...headers } });

const page = (next, msg = '') => html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Prep OS — Sign in</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
         background: #0f1115; color: #e6e6e6; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  .card { width: min(340px, 92vw); background: #171a21; border: 1px solid #2a2f3a;
          border-radius: 12px; padding: 28px 26px 22px; box-shadow: 0 12px 40px rgba(0,0,0,.45); }
  .logo { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
  .badge { width: 34px; height: 34px; border-radius: 9px; background: #6359ff;
           display: grid; place-items: center; font-weight: 700; font-size: 15px; color: #fff; }
  h1 { font-size: 18px; margin: 0; }
  p.sub { margin: 0 0 18px; color: #9aa3b2; font-size: 13px; }
  label { display: block; font-size: 12px; color: #9aa3b2; margin: 12px 0 4px; }
  input { width: 100%; padding: 10px 12px; border-radius: 8px; border: 1px solid #2a2f3a;
          background: #0f1115; color: #e6e6e6; font-size: 15px; }
  input:focus { outline: 2px solid #6359ff; outline-offset: 1px; }
  button { width: 100%; margin-top: 18px; padding: 11px; border: 0; border-radius: 8px;
           background: #6359ff; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; }
  button:hover { background: #746dff; }
  .err { margin: 10px 0 0; color: #ff8f8f; font-size: 13px; }
</style></head>
<body><main class="card">
  <div class="logo"><span class="badge">P/</span><h1>Prep OS</h1></div>
  <p class="sub">Personal interview preparation — private.</p>
  <form method="post" action="/login">
    <input type="hidden" name="next" value="${next.replace(/"/g, '&quot;')}">
    <label for="u">Login ID</label>
    <input id="u" name="user" autocomplete="username" required autofocus>
    <label for="p">Password</label>
    <input id="p" name="password" type="password" autocomplete="current-password" required>
    <button type="submit">Sign in</button>
    ${msg ? `<p class="err">${msg}</p>` : ''}
  </form>
</main></body></html>`);

// Session tokens (src/server/guest.js): owner = HMAC(AUTH_PASSWORD, 'prepos-session-v1') (unchanged),
// guest = HMAC(GUEST_PASSWORD, 'prepos-guest-v1'). The role is decided by which token the cookie carries.

/** Guest requests: only /api/progress (own key) and assets under ASSETS /__guest/ (the PUBLIC_BUILD site). */
async function guestFetch(request, env, url) {
  const api = guestApi(url.pathname, request.method);
  if (api === 'progress') return progressApi(request, env, url, 'guest');
  if (api === 'method') return json({ error: 'method-not-allowed' }, 405);
  if (api === 'not-found') return json({ error: 'not-found' }, 404);
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method-not-allowed' }, 405);
  const mapped = guestAssetPath(url.pathname);
  if (!mapped) return json({ error: 'bad-path' }, 400);
  const target = new URL(mapped + url.search, url.origin);
  const asset = await env.ASSETS.fetch(new Request(target, { method: request.method, headers: request.headers }));
  const res = new Response(asset.body, asset);
  const loc = res.headers.get('location');
  if (loc) res.headers.set('location', guestLocation(loc));
  res.headers.set('x-robots-tag', 'noindex, nofollow');
  res.headers.set('vary', 'Cookie');
  return res;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // PrepOS Bot bridge heartbeat (docs/BOT.md): authenticated by the shared secret header, NOT the login cookie,
    // so it must run before the cookie gate. Everything else under /api/bot/* needs the cookie (below).
    if (url.pathname === '/api/bot/heartbeat') return botHeartbeat(request, env);
    const tokens = await sessionTokens(env);
    const cookie = request.headers.get('cookie') || '';
    const role = roleFromCookie(cookie, tokens);

    if (url.pathname === '/logout') {
      const h = new Headers({ location: '/login', 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow' });
      h.append('set-cookie', 'prepos=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
      if (role === 'guest') h.set('clear-site-data', '"cache", "storage"'); // leave nothing of the guest session in this browser
      return new Response('', { status: 303, headers: h });
    }

    if (url.pathname === '/login') {
      if (request.method === 'POST') {
        const form = await request.formData();
        const who = roleFromCredentials(form.get('user'), form.get('password'), env); // owner, guest or null (same form)
        if (who) {
          let next = String(form.get('next') || '/');
          if (!next.startsWith('/') || next.startsWith('//')) next = '/';
          const h = new Headers({ location: next, 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow' });
          h.append('set-cookie', `prepos=${tokens[who]}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`);
          // Owner and guest share the origin (localStorage, caches): switching roles in one browser wipes local site data.
          h.append('set-cookie', `${ROLE_COOKIE}=${who}; Path=/; Max-Age=31536000; Secure; SameSite=Lax`);
          if (shouldClearStorage(who, lastRoleFromCookie(cookie))) h.set('clear-site-data', '"cache", "storage"');
          return new Response('', { status: 303, headers: h });
        }
        return page(url.searchParams.get('next') || '/', 'Wrong login ID or password.');
      }
      return page(url.searchParams.get('next') || '/');
    }

    if (role === 'guest') return guestFetch(request, env, url); // guest never reaches the owner's APIs or assets
    const authed = role === 'owner';
    if (url.pathname === '/api/progress' || url.pathname.startsWith('/api/progress/')) return authed ? progressApi(request, env, url) : json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/api/jobs' || url.pathname.startsWith('/api/jobs/')) return authed ? jobsApi(request, env, url) : json({ error: 'unauthorized' }, 401);
    if (url.pathname === '/api/bot' || url.pathname.startsWith('/api/bot/')) return authed ? botApi(request, env, url, ctx) : json({ error: 'unauthorized' }, 401);
    if (PUBLIC_PWA.test(url.pathname) && (request.method === 'GET' || request.method === 'HEAD')) return env.ASSETS.fetch(request);
    if (authed) {
      const asset = await env.ASSETS.fetch(request);
      const res = new Response(asset.body, asset);
      res.headers.set('x-robots-tag', 'noindex, nofollow');
      return res;
    }

    const next = url.pathname + (url.search || '');
    if (request.method === 'GET' || request.method === 'HEAD') {
      return html('', 303, { location: `/login?next=${encodeURIComponent(next)}` });
    }
    return html(page('/', 'Please sign in.'), 401, { 'www-authenticate': 'Form' });
  },

  // Cron trigger (wrangler.jsonc "triggers.crons", every 15 min): Job Hunt OS reminders → Web Push.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runCron(env, event.scheduledTime).then((r) => console.log('jobs cron', JSON.stringify(r))).catch((e) => console.error('jobs cron failed', String(e?.stack || e))));
  },
};
