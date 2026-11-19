// Web Push with WebCrypto only (Workers + Node ≥ 20 + browsers): RFC 8291 (aes128gcm message encryption, RFC 8188)
// and RFC 8292 (VAPID, ES256 JWT). No Node-only libraries.
const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

export function b64u(buf) {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(str) {
  const s = String(str).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function concat(...parts) {
  const len = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(len); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function hmac(key, data) {
  const k = await subtle().importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle().sign('HMAC', k, data));
}
/** HKDF (RFC 5869) with SHA-256; length ≤ 32. */
export async function hkdf(salt, ikm, info, length) {
  const prk = await hmac(salt, ikm);
  const t = await hmac(prk, concat(info, new Uint8Array([1])));
  return t.slice(0, length);
}

/** Import a P-256 key pair from raw public point (65 B, uncompressed) + private scalar d (32 B). */
export async function importEcKeyPair(pubRaw, dRaw, usage = 'ecdh') {
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pubRaw.slice(1, 33)), y: b64u(pubRaw.slice(33, 65)), d: b64u(dRaw), ext: true };
  const alg = usage === 'ecdh' ? { name: 'ECDH', namedCurve: 'P-256' } : { name: 'ECDSA', namedCurve: 'P-256' };
  const privateKey = await subtle().importKey('jwk', jwk, alg, false, usage === 'ecdh' ? ['deriveBits'] : ['sign']);
  return { privateKey, publicRaw: pubRaw };
}

/**
 * RFC 8291 §3 + RFC 8188 single-record aes128gcm encryption.
 * @param {Uint8Array} plaintext
 * @param {{ p256dh: string, auth: string }} sub  base64url keys from PushSubscription.toJSON().keys
 * @param {{ salt?: Uint8Array, asKeys?: { privateKey: CryptoKey, publicRaw: Uint8Array }, rs?: number }} [opts]  (deterministic tests)
 * @returns {Promise<Uint8Array>} body = header(salt|rs|idlen|keyid) || ciphertext
 */
export async function encryptPayload(plaintext, sub, opts = {}) {
  const uaPublic = unb64u(sub.p256dh), authSecret = unb64u(sub.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('bad p256dh');
  if (authSecret.length !== 16) throw new Error('bad auth secret');
  let as = opts.asKeys;
  if (!as) {
    const kp = await subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    as = { privateKey: kp.privateKey, publicRaw: new Uint8Array(await subtle().exportKey('raw', kp.publicKey)) };
  }
  const salt = opts.salt || globalThis.crypto.getRandomValues(new Uint8Array(16));
  const rs = opts.rs || 4096;
  const uaKey = await subtle().importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, as.publicRaw);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  if (plaintext.length + 1 + 16 > rs) throw new Error('payload too large for one record');
  const padded = concat(plaintext, new Uint8Array([2])); // last-record delimiter, no padding
  const key = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ct = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, padded));
  const header = new Uint8Array(21 + as.publicRaw.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, rs);
  header[20] = as.publicRaw.length;
  header.set(as.publicRaw, 21);
  return concat(header, ct);
}

/** Receiver side (tests / mock push service): decrypt an aes128gcm body with the UA private key. */
export async function decryptPayload(body, uaPublicB64, uaPrivateB64, authB64) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPublic = body.slice(21, 21 + idlen);
  const ct = body.slice(21 + idlen);
  const uaPublic = unb64u(uaPublicB64);
  const ua = await importEcKeyPair(uaPublic, unb64u(uaPrivateB64), 'ecdh');
  const asKey = await subtle().importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(await subtle().deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const ikm = await hkdf(unb64u(authB64), ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await subtle().importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const pt = new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, key, ct));
  let end = pt.length - 1;
  while (end >= 0 && pt[end] === 0) end--;
  if (pt[end] !== 2) throw new Error('bad padding delimiter');
  return pt.slice(0, end);
}

/** RFC 8292 VAPID: ES256 JWT for the push service origin. Keys are base64url (public = 65-byte point, private = 32-byte d). */
export async function vapidAuth(endpoint, { publicKey, privateKey, subject }, now = Date.now()) {
  const aud = new URL(endpoint).origin;
  const header = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject || 'mailto:noreply@example.com' })));
  const { privateKey: key } = await importEcKeyPair(unb64u(publicKey), unb64u(privateKey), 'ecdsa');
  const sig = new Uint8Array(await subtle().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${claims}`))); // raw r||s (JWS format)
  const jwt = `${header}.${claims}.${b64u(sig)}`;
  return { authorization: `vapid t=${jwt}, k=${publicKey}`, jwt };
}

/** Verify a VAPID JWT (tests / mock service). */
export async function verifyVapidJwt(jwt, publicKeyB64) {
  const [h, c, s] = jwt.split('.');
  const pub = unb64u(publicKeyB64);
  const key = await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await subtle().verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64u(s), enc.encode(`${h}.${c}`));
  return ok ? JSON.parse(new TextDecoder().decode(unb64u(c))) : null;
}

/**
 * Send one push message. Returns { ok, status, gone } — gone = subscription expired (404/410) → delete it.
 * @param {{ endpoint: string, p256dh: string, auth: string }} sub
 */
export async function sendPush(sub, payload, vapid, { ttl = 86400, urgency = 'normal', topic, fetchImpl = fetch } = {}) {
  const body = await encryptPayload(enc.encode(typeof payload === 'string' ? payload : JSON.stringify(payload)), sub);
  const { authorization } = await vapidAuth(sub.endpoint, vapid);
  const headers = { authorization, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency };
  if (topic) headers.topic = String(topic).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  const res = await fetchImpl(sub.endpoint, { method: 'POST', headers, body });
  return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
}
