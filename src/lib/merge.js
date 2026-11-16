// Prep OS progress merge — shared by the Cloudflare Worker (worker.js) and the client (src/lib/progress.ts).
// Plain JS, no imports. Pure functions; `mergeStores` is commutative, associative and idempotent.
//
// Document shape (same as localStorage `prepos:v1`):
// {
//   version: 1,
//   topics: { [topicId]: { status, bookmarked, difficult, nextReview, lastStudied, revisions: number[],
//                          t: { status, bookmarked, difficult, nextReview } } },   // t = per-field updatedAt (epoch ms)
//   days: string[],                                   // YYYY-MM-DD study days  → union
//   recent: string[],                                 // derived: topic ids by lastStudied desc (max 20)
//   qa: { [topicId]: { [qid]: { last, streak, due, seen, updatedAt } } },  // practice state → last-write-wins by updatedAt
//   notes: { [key]: { md, use, updatedAt } },        // user notes / edited answers, key = 'n:<topic>[#q:<qid>]' | 'e:<topic>#q:<qid>' | 'e:<topic>#b<idx>[:part]' → last-write-wins on updatedAt
//   resetAt?: number, daysFrom?: string               // set by "Reset": older entries are dropped everywhere
// }
// Rules:
//  - scalar topic fields (status, bookmarked, difficult, nextReview): last-write-wins on t[field]; ties → larger JSON string.
//    (bookmarks/difficult are therefore "maps of {v,t}" — removal = v:false with a newer t, so removals propagate)
//  - lastStudied: max.   revisions: set union.   days: union.   qa entry: last-write-wins on updatedAt.
//  - reset: resetAt = max of both; anything with timestamp <= resetAt is dropped; days before daysFrom dropped.

const FIELDS = ['status', 'bookmarked', 'difficult', 'nextReview'];
const DEFAULTS = { status: 'new', bookmarked: false, difficult: false, nextReview: undefined };
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const MAX_RECENT = 20;
const MAX_MD = 50000, MAX_NOTES = 10000;

function cleanField(f, v) {
  if (f === 'status') return v === 'learning' || v === 'done' ? v : 'new';
  if (f === 'nextReview') return typeof v === 'string' && DATE.test(v) ? v : undefined;
  return !!v;
}

/** Canonicalise any (possibly legacy / untrusted) doc. Legacy entries without `t` are stamped with lastStudied (or 1). */
export function normalize(raw) {
  const out = { version: 1, topics: {}, days: [], recent: [], qa: {}, notes: {} };
  if (!isObj(raw)) return out;
  if (isNum(raw.resetAt)) out.resetAt = raw.resetAt;
  if (typeof raw.daysFrom === 'string' && DATE.test(raw.daysFrom)) out.daysFrom = raw.daysFrom;
  if (isObj(raw.topics)) {
    for (const [id, t] of Object.entries(raw.topics)) {
      if (!isObj(t)) continue;
      const lastStudied = isNum(t.lastStudied) ? t.lastStudied : undefined;
      const o = { status: 'new', bookmarked: false, difficult: false, revisions: [], t: {} };
      for (const f of FIELDS) {
        const v = cleanField(f, t[f]);
        o[f] = v;
        const ts = isObj(t.t) && isNum(t.t[f]) ? t.t[f] : undefined;
        if (ts !== undefined) o.t[f] = ts;
        else if (v !== DEFAULTS[f]) o.t[f] = lastStudied ?? 1; // legacy, non-default → stamp once
      }
      if (lastStudied !== undefined) o.lastStudied = lastStudied;
      if (Array.isArray(t.revisions)) o.revisions = [...new Set(t.revisions.filter(isNum))].sort((a, b) => a - b);
      out.topics[id] = o;
    }
  }
  if (Array.isArray(raw.days)) out.days = [...new Set(raw.days.filter((d) => typeof d === 'string' && DATE.test(d)))].sort();
  if (isObj(raw.qa)) {
    for (const [tid, qs] of Object.entries(raw.qa)) {
      if (!isObj(qs)) continue;
      const m = {};
      for (const [qid, q] of Object.entries(qs)) {
        if (!isObj(q) || typeof q.due !== 'string' || !DATE.test(q.due)) continue;
        const last = isNum(q.last) ? q.last : 0;
        m[qid] = { last, streak: isNum(q.streak) ? q.streak : 0, due: q.due, seen: isNum(q.seen) ? q.seen : 0, updatedAt: isNum(q.updatedAt) ? q.updatedAt : last };
      }
      if (Object.keys(m).length) out.qa[tid] = m;
    }
  }
  if (isObj(raw.notes)) {
    let n = 0;
    for (const [k, e] of Object.entries(raw.notes)) {
      if (n >= MAX_NOTES) break;
      if (!isObj(e) || typeof e.md !== 'string' || !isNum(e.updatedAt) || k.length > 300) continue;
      out.notes[k] = { md: e.md.slice(0, MAX_MD), use: e.use !== false, updatedAt: e.updatedAt };
      n++;
    }
  }
  return clean(applyReset(derive(out)));
}

function derive(s) {
  s.recent = Object.entries(s.topics)
    .filter(([, t]) => t.lastStudied !== undefined)
    .sort((a, b) => b[1].lastStudied - a[1].lastStudied || (a[0] < b[0] ? -1 : 1))
    .slice(0, MAX_RECENT)
    .map(([id]) => id);
  return s;
}

function applyReset(s) {
  const r = s.resetAt;
  if (r !== undefined) {
    for (const [id, t] of Object.entries(s.topics)) {
      for (const f of FIELDS) if (t.t[f] !== undefined && t.t[f] <= r) { t[f] = DEFAULTS[f]; delete t.t[f]; }
      if (t.lastStudied !== undefined && t.lastStudied <= r) delete t.lastStudied;
      t.revisions = t.revisions.filter((x) => x > r);
      if (!t.revisions.length && !t.lastStudied && !Object.keys(t.t).length) delete s.topics[id];
    }
    for (const [tid, qs] of Object.entries(s.qa)) {
      for (const [qid, q] of Object.entries(qs)) if (q.updatedAt <= r) delete qs[qid];
      if (!Object.keys(qs).length) delete s.qa[tid];
    }
  }
  if (r !== undefined) for (const [k, e] of Object.entries(s.notes)) if (e.updatedAt <= r) delete s.notes[k];
  if (s.daysFrom) s.days = s.days.filter((d) => d >= s.daysFrom);
  return derive(s);
}

const ser = (v) => JSON.stringify(v ?? null);
function pick(av, at, bv, bt) {
  if ((at ?? -1) !== (bt ?? -1)) return (at ?? -1) > (bt ?? -1) ? [av, at] : [bv, bt];
  return ser(av) >= ser(bv) ? [av, at] : [bv, bt]; // deterministic tie-break
}

export function mergeStores(a0, b0) {
  const a = normalize(a0), b = normalize(b0);
  const out = { version: 1, topics: {}, days: [], recent: [], qa: {}, notes: {} };
  const ra = a.resetAt, rb = b.resetAt;
  if (ra !== undefined || rb !== undefined) out.resetAt = Math.max(ra ?? -Infinity, rb ?? -Infinity);
  const da = a.daysFrom, db = b.daysFrom;
  if (da || db) out.daysFrom = [da, db].filter(Boolean).sort().pop();

  for (const id of new Set([...Object.keys(a.topics), ...Object.keys(b.topics)])) {
    const x = a.topics[id], y = b.topics[id];
    if (!x || !y) { out.topics[id] = structuredCloneJson(x || y); continue; }
    const o = { revisions: [...new Set([...x.revisions, ...y.revisions])].sort((p, q) => p - q), t: {} };
    for (const f of FIELDS) {
      const [v, t] = pick(x[f], x.t[f], y[f], y.t[f]);
      o[f] = v;
      if (t !== undefined) o.t[f] = t;
    }
    const ls = Math.max(x.lastStudied ?? -1, y.lastStudied ?? -1);
    if (ls >= 0) o.lastStudied = ls;
    out.topics[id] = o;
  }
  out.days = [...new Set([...a.days, ...b.days])].sort();
  for (const tid of new Set([...Object.keys(a.qa), ...Object.keys(b.qa)])) {
    const m = {};
    for (const qid of new Set([...Object.keys(a.qa[tid] ?? {}), ...Object.keys(b.qa[tid] ?? {})])) {
      const x = a.qa[tid]?.[qid], y = b.qa[tid]?.[qid];
      m[qid] = !x ? y : !y ? x : pick(x, x.updatedAt, y, y.updatedAt)[0];
    }
    out.qa[tid] = m;
  }
  for (const k of new Set([...Object.keys(a.notes), ...Object.keys(b.notes)])) {
    const x = a.notes[k], y = b.notes[k];
    out.notes[k] = !x ? y : !y ? x : pick(x, x.updatedAt, y, y.updatedAt)[0];
  }
  return clean(applyReset(derive(out)));
}

const clean = (s) => JSON.parse(JSON.stringify(s)); // drops undefined keys → canonical
function structuredCloneJson(v) { return JSON.parse(JSON.stringify(v)); }
