// Job capture (pure): URL checks + HTML → { title, company, location, workMode, jdText, pay… } from JSON-LD JobPosting,
// OpenGraph and <title>. No DOM needed (runs in the Worker and in Node tests).
import { SOURCES } from './constants.js';

export const MAX_JD = 60_000;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…', bull: '•' };
export function decodeEntities(s) {
  return String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
    return ENT[e.toLowerCase()] ?? m;
  });
}
/** HTML fragment → readable plain text (keeps paragraphs / bullets). */
export function htmlToText(html) {
  let s = String(html || '');
  if (/&lt;\/?(p|li|ul|br|div|strong)/i.test(s) && !/<\/?(p|li|ul|br|div)/i.test(s)) s = decodeEntities(s); // double-encoded descriptions
  s = s.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n').replace(/<li[^>]*>/gi, '\n• ').replace(/<\/(p|div|h[1-6]|ul|ol|li|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s).replace(/[ \t ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return s.slice(0, MAX_JD);
}

const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|169\.254\.\d+\.\d+|\[?::1\]?|\[?f[cd][0-9a-f:]*\]?|metadata\.google\.internal)$/i;
/** Validate a capture URL. @returns {{ ok: true, url: URL } | { ok: false, reason: string }} */
export function checkUrl(raw, { allowPrivate = false } = {}) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { return { ok: false, reason: 'Not a valid URL' }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, reason: 'Only http(s) links can be captured' };
  if (u.username || u.password) return { ok: false, reason: 'Links with credentials are not allowed' };
  if (!allowPrivate && PRIVATE_HOST.test(u.hostname)) return { ok: false, reason: 'Private/internal addresses are not fetched' };
  if (String(raw).length > 2048) return { ok: false, reason: 'URL too long' };
  return { ok: true, url: u };
}

/** Infer a source id from the URL host. */
export function sourceFromUrl(raw) {
  let host = '';
  try { host = new URL(raw).hostname.toLowerCase(); } catch { return 'other'; }
  const hit = (m) => m.endsWith('.') ? host.startsWith(m) || host.includes('.' + m)
    : m.includes('.') ? host === m || host.endsWith('.' + m) : host.includes(m);
  for (const s of SOURCES) if (s.id !== 'careers' && s.match.some(hit)) return s.id;
  if (SOURCES.find((s) => s.id === 'careers').match.some(hit)) return 'careers';
  return 'careers';
}

/** Pages that are login walls — we never try to get past them. */
export function looksLoginWalled(finalUrl, html) {
  if (/\/(authwall|login|signin|sign-in|uas\/login|checkpoint)\b/i.test(finalUrl || '')) return true;
  const t = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html || '')?.[1] || '').toLowerCase();
  return /^(sign in|log ?in|login)\b|sign in to|log in to/.test(t.trim());
}

const meta = (html, key) => {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i');
  const tag = re.exec(html)?.[0];
  if (!tag) return '';
  return decodeEntities(/content=["']([^"']*)["']/i.exec(tag)?.[1] || '').trim();
};

function* walk(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const n of node) yield* walk(n); return; }
  yield node;
  if (node['@graph']) yield* walk(node['@graph']);
  if (node.mainEntity) yield* walk(node.mainEntity);
}
const isType = (n, t) => [].concat(n['@type'] || []).some((x) => String(x).toLowerCase() === t.toLowerCase());

export function findJobPosting(html) {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    let data;
    const raw = m[1].trim().replace(/^<!--|-->$/g, '');
    try { data = JSON.parse(raw); } catch { try { data = JSON.parse(raw.replace(/[\u0000-\u001f]+/g, ' ')); } catch { continue; } }
    for (const n of walk(data)) if (isType(n, 'JobPosting')) return n;
  }
  return null;
}

const str = (v) => (typeof v === 'string' ? v : v && typeof v === 'object' ? v.name || v['@value'] || '' : v == null ? '' : String(v));

function locationOf(jp) {
  const locs = [].concat(jp.jobLocation || []);
  const parts = locs.map((l) => {
    const a = l?.address || l;
    if (typeof a === 'string') return a;
    return [a?.addressLocality, a?.addressRegion, str(a?.addressCountry)].filter(Boolean).join(', ');
  }).filter(Boolean);
  return [...new Set(parts)].slice(0, 3).join(' · ');
}

/** baseSalary → { min, max, currency, basis } in display units (INR → LPA, others → thousands / yr). */
export function salaryOf(jp) {
  const bs = jp?.baseSalary || jp?.estimatedSalary;
  if (!bs) return null;
  const b = Array.isArray(bs) ? bs[0] : bs;
  const cur = String(b.currency || b.salaryCurrency || jp.salaryCurrency || 'INR').toUpperCase();
  const v = b.value ?? b;
  let lo = Number(v.minValue ?? v.value ?? (typeof v === 'number' ? v : NaN));
  let hi = Number(v.maxValue ?? v.value ?? (typeof v === 'number' ? v : NaN));
  const unit = String(v.unitText || b.unitText || 'YEAR').toUpperCase();
  const mult = { HOUR: 2080, DAY: 260, WEEK: 52, MONTH: 12, YEAR: 1 }[unit] ?? 1;
  if (!Number.isFinite(lo) && !Number.isFinite(hi)) return null;
  const conv = (x) => (Number.isFinite(x) ? Math.round(((x * mult) / (cur === 'INR' ? 1e5 : 1e3)) * 10) / 10 : null);
  lo = conv(lo); hi = conv(hi);
  return { min: lo ?? hi, max: hi ?? lo, currency: cur, basis: 'ctc' };
}

/** Split "Senior Backend Engineer at Acme | LinkedIn" style titles. */
export function splitTitle(t, site = '') {
  let s = decodeEntities(String(t || '')).replace(/\s+/g, ' ').trim();
  if (site) s = s.replace(new RegExp(`\\s*[|·–—-]\\s*${site.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '');
  s = s.replace(/\s*[|·]\s*(LinkedIn|Naukri(\.com)?|Indeed|Glassdoor|Instahyre|Wellfound|Cutshort|Careers?|Jobs?)\s*$/i, '');
  let m = /^(.+?)\s+(?:at|@)\s+(.+?)(?:\s*[|·–—-]\s*.*)?$/i.exec(s);
  if (m) return { role: m[1].trim(), company: m[2].trim() };
  m = /^(.+?)\s+[|–—-]\s+(.+?)(?:\s*[|–—-]\s*.*)?$/.exec(s);
  if (m) return { role: m[1].trim(), company: m[2].trim() };
  return { role: s, company: '' };
}

/** HTML of a job page → captured fields. Never throws. */
export function parseJobHtml(html, pageUrl = '') {
  const out = { title: '', company: '', location: '', workMode: '', jdText: '', pay: null, applyUrl: '', datePosted: '', validThrough: '', employmentType: '', via: [] };
  try {
    const jp = findJobPosting(html);
    if (jp) {
      out.via.push('json-ld');
      out.title = decodeEntities(str(jp.title)).trim();
      out.company = decodeEntities(str(jp.hiringOrganization)).trim();
      out.location = locationOf(jp);
      if (/TELECOMMUTE/i.test(String(jp.jobLocationType || '')) || /remote/i.test(out.location)) out.workMode = 'remote';
      out.jdText = htmlToText(jp.description || '');
      out.pay = salaryOf(jp);
      out.applyUrl = typeof jp.url === 'string' ? jp.url : '';
      out.datePosted = str(jp.datePosted); out.validThrough = str(jp.validThrough);
      out.employmentType = [].concat(jp.employmentType || []).join(', ');
    }
    const site = meta(html, 'og:site_name');
    const ogTitle = meta(html, 'og:title') || meta(html, 'twitter:title');
    const docTitle = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '').trim();
    if (!out.title || !out.company) {
      const sp = splitTitle(ogTitle || docTitle, site);
      if (!out.title && sp.role) { out.title = sp.role; out.via.push(ogTitle ? 'og' : 'title'); }
      if (!out.company) out.company = sp.company || (site && !/linkedin|naukri|indeed|glassdoor|instahyre|wellfound|cutshort|hirist|iimjobs|greenhouse|lever|ashby|workday/i.test(site) ? site : '');
    }
    if (!out.jdText) {
      const desc = meta(html, 'og:description') || meta(html, 'description');
      const main = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] || /<article[\s\S]*?<\/article>/i.exec(html)?.[0] || '';
      const mainText = main ? htmlToText(main) : '';
      out.jdText = mainText.length > (desc || '').length ? mainText : desc;
    }
    if (!out.workMode) {
      const hay = `${out.title} ${out.location} ${out.jdText.slice(0, 3000)}`;
      out.workMode = /\bremote\b/i.test(hay) ? (/\bhybrid\b/i.test(hay) ? 'hybrid' : 'remote') : /\bhybrid\b/i.test(hay) ? 'hybrid' : '';
    }
    if (!out.pay && out.jdText) out.pay = payFromText(out.jdText);
    if (!out.applyUrl) out.applyUrl = pageUrl;
  } catch { /* partial result */ }
  out.title = out.title.slice(0, 200); out.company = out.company.slice(0, 160); out.location = out.location.slice(0, 200);
  return out;
}

/** Heuristic: "₹25-35 LPA", "25 - 32 lakhs", "CTC: 30 LPA" in text. */
export function payFromText(text) {
  const m = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:-|–|to)\s*(\d{1,3}(?:\.\d+)?)\s*(?:lpa|lakhs?|l\b|lac)/i.exec(text)
    || /(?:₹|rs\.?|inr|ctc[:\s]*)\s*(\d{1,3}(?:\.\d+)?)\s*(?:lpa|lakhs?|lac)\b/i.exec(text);
  if (!m) return null;
  const lo = Number(m[1]), hi = Number(m[2] ?? m[1]);
  if (!(lo > 0 && hi >= lo && hi < 1000)) return null;
  return { min: lo, max: hi, currency: 'INR', basis: /\bfixed\b/i.test(text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40)) ? 'fixed' : 'ctc' };
}

/** Pasted JD text → best-effort fields (title = first short line, "Company:" lines, pay). */
export function parseJobText(text) {
  const t = String(text || '').replace(/\r/g, '').trim().slice(0, MAX_JD);
  const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
  const field = (re) => { for (const l of lines.slice(0, 40)) { const m = re.exec(l); if (m) return m[1].trim(); } return ''; };
  let title = field(/^(?:job\s*title|title|role|position)\s*[:\-–]\s*(.+)$/i);
  let company = field(/^(?:company|organi[sz]ation|employer|about)\s*[:\-–]\s*(.+)$/i);
  if (!title && lines[0] && lines[0].length <= 100) {
    const sp = splitTitle(lines[0]);
    title = sp.role; company = company || sp.company;
  }
  const location = field(/^(?:location|locations|based in|job location)\s*[:\-–]\s*(.+)$/i);
  const hay = t.slice(0, 4000);
  const workMode = /\bremote\b/i.test(hay) ? (/\bhybrid\b/i.test(hay) ? 'hybrid' : 'remote') : /\bhybrid\b/i.test(hay) ? 'hybrid' : '';
  return { title: title.slice(0, 200), company: company.slice(0, 160), location: location.slice(0, 200), workMode, jdText: t, pay: payFromText(t), via: ['text'] };
}
