// Time helpers — all stored times are epoch ms (UTC); display + input is in the user's timezone (default Asia/Kolkata).
import { DEFAULT_TZ } from './constants.js';

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

/** Offset (minutes east of UTC) of `tz` at instant `ms`. Uses Intl; IST = +330. */
export function tzOffset(ms, tz = DEFAULT_TZ) {
  if (tz === 'Asia/Kolkata') return 330; // fixed, no DST (fast path)
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(new Date(ms));
    const g = (t) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
    return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / MIN);
  } catch { return 330; }
}

/** Wall-clock parts of `ms` in `tz`. */
export function wall(ms, tz = DEFAULT_TZ) {
  const d = new Date(ms + tzOffset(ms, tz) * MIN);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), min: d.getUTCMinutes(), dow: d.getUTCDay() };
}
const p2 = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of `ms` in tz. */
export const dayKey = (ms, tz = DEFAULT_TZ) => { const w = wall(ms, tz); return `${w.y}-${p2(w.m)}-${p2(w.d)}`; };

/** Value for <input type="datetime-local"> showing `ms` in tz. */
export function toLocalInput(ms, tz = DEFAULT_TZ) {
  if (ms == null || !Number.isFinite(Number(ms))) return '';
  const w = wall(Number(ms), tz);
  return `${w.y}-${p2(w.m)}-${p2(w.d)}T${p2(w.h)}:${p2(w.min)}`;
}
/** Parse 'YYYY-MM-DDTHH:mm' (or 'YYYY-MM-DD') as wall time in tz → epoch ms, or null. */
export function fromLocalInput(str, tz = DEFAULT_TZ) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(String(str || '').trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 9), +(m[5] ?? 0));
  let ms = guess - tzOffset(guess, tz) * MIN;
  ms = guess - tzOffset(ms, tz) * MIN; // second pass for DST edges
  return ms;
}

/** Start of the day (00:00 in tz) containing ms. */
export function startOfDay(ms, tz = DEFAULT_TZ) { return fromLocalInput(dayKey(ms, tz) + 'T00:00', tz); }
/** Start of the ISO week (Monday 00:00 in tz) containing ms. */
export function startOfWeek(ms, tz = DEFAULT_TZ) {
  const sod = startOfDay(ms, tz);
  const dow = wall(ms, tz).dow; // 0 = Sunday
  return sod - ((dow + 6) % 7) * DAY;
}

/** Minutes since local midnight for 'HH:mm'. */
export const hm = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };

/** Is `ms` inside the quiet window (e.g. 23:00–08:00, may wrap midnight)? */
export function inQuietHours(ms, quiet, tz = DEFAULT_TZ) {
  if (!quiet || !quiet.enabled) return false;
  const s = hm(quiet.start), e = hm(quiet.end);
  if (s === e) return false;
  const w = wall(ms, tz), cur = w.h * 60 + w.min;
  return s < e ? cur >= s && cur < e : cur >= s || cur < e;
}
/** Earliest instant ≥ ms outside quiet hours. */
export function nextAllowed(ms, quiet, tz = DEFAULT_TZ) {
  if (!inQuietHours(ms, quiet, tz)) return ms;
  const e = hm(quiet.end);
  const sod = startOfDay(ms, tz);
  let cand = sod + e * MIN;
  if (cand <= ms) cand += DAY;
  return cand;
}

const fmtCache = new Map();
function fmt(opts, tz) {
  const k = tz + JSON.stringify(opts);
  if (!fmtCache.has(k)) fmtCache.set(k, new Intl.DateTimeFormat('en-IN', { timeZone: tz, ...opts }));
  return fmtCache.get(k);
}
export const fmtDate = (ms, tz = DEFAULT_TZ) => (ms ? fmt({ day: 'numeric', month: 'short', year: 'numeric' }, tz).format(ms) : '—');
export const fmtDateTime = (ms, tz = DEFAULT_TZ) => (ms ? fmt({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }, tz).format(ms) : '—');
export const fmtTime = (ms, tz = DEFAULT_TZ) => (ms ? fmt({ hour: 'numeric', minute: '2-digit', hour12: true }, tz).format(ms) : '');
export const fmtDay = (ms, tz = DEFAULT_TZ) => (ms ? fmt({ weekday: 'short', day: 'numeric', month: 'short' }, tz).format(ms) : '');

/** "in 3 d", "2 h ago" … */
export function relTime(ms, now = Date.now()) {
  if (!ms) return '';
  const d = ms - now, a = Math.abs(d);
  const v = a < HOUR ? `${Math.max(1, Math.round(a / MIN))} min` : a < DAY ? `${Math.round(a / HOUR)} h` : `${Math.round(a / DAY)} d`;
  return d >= 0 ? `in ${v}` : `${v} ago`;
}
