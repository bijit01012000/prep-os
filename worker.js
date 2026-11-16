// Prep OS — Cloudflare Worker auth gate.
// Every request must carry a valid session cookie; otherwise the visitor gets a
// simple login page. Credentials + session token are verified server-side, so the
// static content is never served to unauthenticated visitors.
const encoder = new TextEncoder();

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

async function token(env) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(env.AUTH_PASSWORD), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode('prepos-session-v1'));
  return [...new Uint8Array(sig)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const safeEqual = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const expected = await token(env);

    if (url.pathname === '/logout') {
      return html('', 303, { location: '/login', 'set-cookie': 'prepos=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax' });
    }

    if (url.pathname === '/login') {
      if (request.method === 'POST') {
        const form = await request.formData();
        const okUser = safeEqual(String(form.get('user') || ''), env.AUTH_USER);
        const okPass = safeEqual(String(form.get('password') || ''), env.AUTH_PASSWORD);
        if (okUser && okPass) {
          let next = String(form.get('next') || '/');
          if (!next.startsWith('/') || next.startsWith('//')) next = '/';
          return html('', 303, {
            location: next,
            'set-cookie': `prepos=${expected}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`,
          });
        }
        return page(url.searchParams.get('next') || '/', 'Wrong login ID or password.');
      }
      return page(url.searchParams.get('next') || '/');
    }

    const cookie = request.headers.get('cookie') || '';
    const m = cookie.match(/(?:^|;\s*)prepos=([0-9a-f]{64})/);
    if (m && safeEqual(m[1], expected)) {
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
};
