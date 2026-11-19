// Job Hunt OS service worker — scope /jobs/ only (never controls Prep OS pages).
// - Web Push: show notification; click → open/focus the deep link; actions Done / Snooze 1 day.
// - Offline shell: network-first for /jobs/ pages + bootstrap API (last good copy when offline), cache-first for hashed /_astro/ assets.
const VERSION = 'jobs-sw-v1';
const SHELL = ['/jobs/', '/jobs/board/', '/jobs/list/', '/jobs/interviews/', '/jobs/kit/', '/jobs/settings/', '/jobs/add/', '/jobs/app/'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => fetch(u, { credentials: 'same-origin', redirect: 'manual' }).then((r) => (r.ok ? c.put(u, r) : null)).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('jobs-sw-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const sameOrigin = (url) => url.origin === self.location.origin;
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!sameOrigin(url)) return;
  // Hashed build assets: cache-first.
  if (url.pathname.startsWith('/_astro/')) {
    e.respondWith(caches.open(VERSION).then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  const isPage = req.mode === 'navigate' && url.pathname.startsWith('/jobs/');
  const isBoot = url.pathname === '/api/jobs/bootstrap' || url.pathname === '/jobs/topics.json';
  if (!isPage && !isBoot) return;
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    const key = isPage ? url.pathname : url.pathname; // pages: ignore ?id= so the detail shell works offline
    try {
      const r = await fetch(req);
      if (r.ok && !r.redirected && (r.headers.get('content-type') || '').match(/html|json/)) c.put(key, r.clone());
      return r;
    } catch {
      const hit = await c.match(key);
      if (hit) return hit;
      if (isPage) return (await c.match('/jobs/')) || new Response('<h1>Offline</h1><p>Open Job Hunt OS once while online.</p>', { status: 503, headers: { 'content-type': 'text/html' } });
      return new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'content-type': 'application/json' } });
    }
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Job Hunt OS', body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'Job Hunt OS';
  const opts = {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: '/jobs/icons/icon-192.png', badge: '/jobs/icons/badge-96.png',
    data: { url: d.url || '/jobs/', rid: d.rid || null }, timestamp: Date.now(),
    actions: d.rid ? [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'Snooze 1 day' }] : [],
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', (e) => {
  const n = e.notification; n.close();
  const { url = '/jobs/', rid } = n.data || {};
  if ((e.action === 'done' || e.action === 'snooze') && rid) {
    e.waitUntil(fetch(`/api/jobs/reminders/${encodeURIComponent(rid)}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(e.action === 'done' ? { status: 'done' } : { snooze: '1d' }) }).catch(() => null));
    return;
  }
  const target = new URL(url, self.location.origin);
  if (target.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) { if (new URL(w.url).pathname.startsWith('/jobs/') && 'focus' in w) { await w.focus(); return w.navigate ? w.navigate(target.href) : null; } }
    return self.clients.openWindow(target.href);
  })());
});
