// Guest role (docs/GUEST.md) — pure helpers used by worker.js, unit-tested by tools/qa/test_guest.mjs.
// Two accounts share one login form: AUTH_USER/AUTH_PASSWORD (owner, full site) and GUEST_USER/GUEST_PASSWORD (guest).
// The role comes ONLY from the session cookie: each role has its own HMAC token. A guest is served the PUBLIC_BUILD site
// that tools/build-guest.mjs puts under ASSETS /__guest/, never any other asset, and its progress lives in its own store key.

const encoder = new TextEncoder();
export const GUEST_PREFIX = '/__guest';
export const GUEST_PROGRESS_KEY = 'progress:guest';
export const ROLE_COOKIE = 'prepos_role'; // non-secret marker of the last role used in this browser (drives the local-data wipe)

async function hmacHex(secret, msg) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const safeEqual = (a, b) => {
  a = String(a); b = String(b);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

/** True when the guest account is configured (both vars non-empty). */
export const guestEnabled = (env) => !!(env.GUEST_USER && env.GUEST_PASSWORD);

/** Session tokens: owner = the existing token (unchanged), guest = HMAC(GUEST_PASSWORD, 'prepos-guest-v1') or null. */
export async function sessionTokens(env) {
  return {
    owner: await hmacHex(env.AUTH_PASSWORD, 'prepos-session-v1'),
    guest: guestEnabled(env) ? await hmacHex(env.GUEST_PASSWORD, 'prepos-guest-v1') : null,
  };
}

/** 'owner' | 'guest' | null from the Cookie header (constant-time compares). */
export function roleFromCookie(cookieHeader, tokens) {
  const m = String(cookieHeader || '').match(/(?:^|;\s*)prepos=([0-9a-f]{64})/);
  if (!m) return null;
  const isOwner = safeEqual(m[1], tokens.owner);
  const isGuest = tokens.guest ? safeEqual(m[1], tokens.guest) : false;
  return isOwner ? 'owner' : isGuest ? 'guest' : null;
}

/** 'owner' | 'guest' | null for submitted credentials. Every comparison runs regardless of the outcome. */
export function roleFromCredentials(user, password, env) {
  user = String(user || ''); password = String(password || '');
  const owner = safeEqual(user, env.AUTH_USER) & safeEqual(password, env.AUTH_PASSWORD);
  const g = guestEnabled(env);
  const guest = safeEqual(user, g ? env.GUEST_USER : '\0no-guest') & safeEqual(password, g ? env.GUEST_PASSWORD : '\0no-guest');
  return owner ? 'owner' : guest && g ? 'guest' : null;
}

/**
 * Map a guest's request path to its ASSETS path under /__guest/. Returns null when the path is not acceptable
 * (bad percent-encoding, double encoding, backslashes, control characters). Dot segments are resolved and clamped at
 * the root and every segment is re-encoded, so the result can never leave the /__guest/ prefix.
 */
export function guestAssetPath(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(String(pathname || '/')); } catch { return null; }
  if (!decoded.startsWith('/')) decoded = '/' + decoded;
  // after one decode nothing encoded, no backslash (some servers treat it as '/'), no control chars
  if (/[%\\\u0000-\u001f\u007f]/.test(decoded)) return null;
  const segs = [];
  for (const s of decoded.split('/')) {
    if (s === '' || s === '.') continue;
    if (s === '..') { segs.pop(); continue; }
    segs.push(s);
  }
  const trailing = segs.length > 0 && /\/\.{0,2}$/.test(decoded);
  return GUEST_PREFIX + '/' + segs.map(encodeURIComponent).join('/') + (trailing ? '/' : '');
}

/** Rewrite a Location header of an ASSETS response back into the guest's URL space (strip /__guest). */
export function guestLocation(loc) {
  if (!loc) return loc;
  try {
    const u = new URL(loc, 'https://x.invalid');
    if (u.pathname === GUEST_PREFIX || u.pathname.startsWith(GUEST_PREFIX + '/')) {
      const p = u.pathname.slice(GUEST_PREFIX.length) || '/';
      return /^[a-z]+:/i.test(loc) ? u.origin + p + u.search + u.hash : p + u.search + u.hash;
    }
  } catch { /* leave as is */ }
  return loc;
}

/** API access for a guest: progress (own key) only; Job Hunt OS + PrepOS Bot + everything else under /api → 404. */
export function guestApi(pathname, method) {
  if (pathname === '/api/progress') return (method === 'GET' || method === 'PUT') ? 'progress' : 'method';
  if (pathname === '/api' || pathname.startsWith('/api/')) return 'not-found';
  return null;
}

/** Should this login response clear the browser's site storage (switching between owner and guest in one browser)? */
export function shouldClearStorage(newRole, lastRole) {
  if (newRole === 'guest') return lastRole !== 'guest';   // unknown/owner browser → never show the owner's local data to a guest
  return lastRole === 'guest';                             // owner after a guest → drop the guest's local data; otherwise keep
}

export const lastRoleFromCookie = (cookieHeader) => {
  const m = String(cookieHeader || '').match(new RegExp(`(?:^|;\\s*)${ROLE_COOKIE}=(owner|guest)\\b`));
  return m ? m[1] : null;
};
