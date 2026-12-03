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
//   notes: { [key]: { md, use, updatedAt } },        // user notes / edited answers, key = 'n:<topic>[#q:<qid>]' | 'e:<topic>#q:<qid>' | 'e:<topic>#b<idx>[:part]' (edited answers / code) | 'r:<topic>#q:<qid>' | 'r:<topic>#u:<unitId>' (one-line reminders) → last-write-wins on updatedAt
//   plan: { cfg: { [field]: { v, t } }, checks: { ['YYYY-MM-DD:kind']: { v: boolean, t } } },  // daily-plan settings + non-topic block checks → last-write-wins per entry
//   cards: { [cardId]: { s:'n'|'r'|'k', b:0-5, n, z, r, w, k, l, u } },  // random-flashcard state (only cards the user acted on) → last-write-wins on u
//   probs: { ['<topicId>#<unitId>']: { d, r, n, c, t, u } },  // per-problem progress (done / revise flag, next review date, revisions, title) → last-write-wins on u
//   p0s: { [cardId]: { v, u } }   // user P0 stars → last-write-wins on u
//   reels: { t: { [topicId]: { s, c, r, l, u } },          // per-topic seen/covered/remind totals → last-write-wins on u
//            d: { [deviceId]: { 'YYYY-MM-DD': { s, c, r, u } } },  // per-DEVICE daily counts (each device only writes its own) → newest-wins per device-day; summed for display; 400 days kept
//            x: { [cardId]: { v, u } },  g?: { v, u } }       // hidden cards, daily goal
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
const MAX_MD = 50000, MAX_NOTES = 10000, MAX_CARDS = 30000;

function cleanField(f, v) {
  if (f === 'status') return v === 'learning' || v === 'done' ? v : 'new';
  if (f === 'nextReview') return typeof v === 'string' && DATE.test(v) ? v : undefined;
  return !!v;
}

/** Canonicalise any (possibly legacy / untrusted) doc. Legacy entries without `t` are stamped with lastStudied (or 1). */
export function normalize(raw) {
  const out = { version: 1, topics: {}, days: [], recent: [], qa: {}, notes: {}, cards: {}, probs: {}, p0s: {}, reels: { t: {}, d: {}, x: {} }, plan: { cfg: {}, checks: {} } };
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
  out.plan = normalizePlan(raw.plan);
  if (isObj(raw.p0s)) for (const [k, e] of Object.entries(raw.p0s).slice(0, MAX_CARDS)) if (isObj(e) && isNum(e.u) && k.length <= 160) out.p0s[k] = { v: !!e.v, u: e.u };
  out.reels = normalizeReels(raw.reels);
  if (isObj(raw.probs)) {
    let n = 0;
    for (const [k, e] of Object.entries(raw.probs)) {
      if (n >= MAX_CARDS) break;
      if (!isObj(e) || k.length > 200 || !k.includes('#') || !isNum(e.u)) continue;
      out.probs[k] = { d: !!e.d, r: !!e.r, n: typeof e.n === 'string' && DATE.test(e.n) ? e.n : '', c: isNum(e.c) ? Math.max(0, e.c) : 0, t: typeof e.t === 'string' ? e.t.slice(0, 160) : '', u: e.u };
      n++;
    }
  }
  if (isObj(raw.cards)) {
    let n = 0;
    for (const [id, e] of Object.entries(raw.cards)) {
      if (n >= MAX_CARDS) break;
      if (!isObj(e) || id.length > 160 || !isNum(e.u) || !isNum(e.n)) continue;
      const num = (x) => (isNum(x) && x >= 0 ? x : 0);
      out.cards[id] = { s: e.s === 'r' || e.s === 'k' ? e.s : 'n', b: Math.min(5, Math.max(0, Math.round(num(e.b)))), n: e.n, z: num(e.z), r: num(e.r), w: num(e.w), k: num(e.k), l: num(e.l), u: e.u };
      n++;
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

const PLAN_FIELDS = {
  hours: (v) => (isNum(v) ? Math.min(14, Math.max(0.5, v)) : undefined),
  mode: (v) => (v === 'date' ? 'date' : v === 'hours' ? 'hours' : undefined),
  targetDate: (v) => (v === '' || (typeof v === 'string' && DATE.test(v)) ? v : undefined),
  startDate: (v) => (v === '' || (typeof v === 'string' && DATE.test(v)) ? v : undefined),
  daysOff: (v) => (Array.isArray(v) ? [...new Set(v.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : undefined),
  weights: (v) => {
    if (!isObj(v)) return undefined;
    const o = {};
    for (const [k, w] of Object.entries(v).slice(0, 40)) if (isNum(w) && k.length < 40) o[k] = Math.min(3, Math.max(0, w));
    return o;
  },
  preset: (v) => (typeof v === 'string' && v.length <= 24 ? v : undefined),
  baseDone: (v) => (isNum(v) ? Math.max(0, v) : undefined),
  unitMin: (v) => (isNum(v) ? Math.min(90, Math.max(3, v)) : undefined),
};
const PLAN_KEY = /^\d{4}-\d{2}-\d{2}:[a-z]{2,12}$/;

function normalizePlan(raw) {
  const out = { cfg: {}, checks: {} };
  if (!isObj(raw)) return out;
  if (isObj(raw.cfg)) {
    for (const [k, e] of Object.entries(raw.cfg)) {
      if (!PLAN_FIELDS[k] || !isObj(e) || !isNum(e.t)) continue;
      const v = PLAN_FIELDS[k](e.v);
      if (v !== undefined) out.cfg[k] = { v, t: e.t };
    }
  }
  if (isObj(raw.checks)) {
    let n = 0;
    for (const [k, e] of Object.entries(raw.checks)) {
      if (n >= 2000) break;
      if (!PLAN_KEY.test(k) || !isObj(e) || !isNum(e.t)) continue;
      out.checks[k] = { v: !!e.v, t: e.t };
      n++;
    }
  }
  return out;
}

function mergePlan(a, b) {
  const out = { cfg: {}, checks: {} };
  for (const part of ['cfg', 'checks']) {
    for (const k of new Set([...Object.keys(a[part]), ...Object.keys(b[part])])) {
      const x = a[part][k], y = b[part][k];
      out[part][k] = !x ? y : !y ? x : pick(x, x.t, y, y.t)[0];
    }
  }
  return out;
}

const cnt = (x) => (isNum(x) && x >= 0 ? Math.floor(x) : 0);
function normalizeReels(raw) {
  const out = { t: {}, d: {}, x: {} };
  if (!isObj(raw)) return out;
  if (isObj(raw.t)) for (const [k, e] of Object.entries(raw.t).slice(0, 5000)) if (isObj(e) && isNum(e.u) && k.length <= 160) out.t[k] = { s: cnt(e.s), c: cnt(e.c), r: cnt(e.r), l: cnt(e.l), u: e.u };
  if (isObj(raw.d)) {
    for (const [dev, days] of Object.entries(raw.d).slice(0, 20)) {
      if (!isObj(days) || !/^[a-z0-9-]{4,40}$/i.test(dev)) continue;
      const keep = Object.keys(days).filter((d) => DATE.test(d)).sort().slice(-400);
      const o = {};
      for (const d of keep) { const e = days[d]; if (isObj(e) && isNum(e.u)) o[d] = { s: cnt(e.s), c: cnt(e.c), r: cnt(e.r), u: e.u }; }
      out.d[dev] = o;
    }
  }
  if (isObj(raw.x)) for (const [k, e] of Object.entries(raw.x).slice(0, MAX_CARDS)) if (isObj(e) && isNum(e.u)) out.x[k] = { v: !!e.v, u: e.u };
  if (isObj(raw.g) && isNum(raw.g.u) && isNum(raw.g.v)) out.g = { v: Math.min(500, Math.max(1, Math.round(raw.g.v))), u: raw.g.u };
  return out;
}

function mergeReels(a, b) {
  const lww = (x, y) => (!x ? y : !y ? x : pick(x, x.u, y, y.u)[0]);
  const out = { t: {}, d: {}, x: {} };
  for (const k of new Set([...Object.keys(a.t), ...Object.keys(b.t)])) out.t[k] = lww(a.t[k], b.t[k]);
  for (const k of new Set([...Object.keys(a.x), ...Object.keys(b.x)])) out.x[k] = lww(a.x[k], b.x[k]);
  for (const dev of new Set([...Object.keys(a.d), ...Object.keys(b.d)])) {
    const da = a.d[dev] ?? {}, db = b.d[dev] ?? {};
    const o = {};
    for (const d of new Set([...Object.keys(da), ...Object.keys(db)])) o[d] = lww(da[d], db[d]);
    const keep = Object.keys(o).sort().slice(-400);
    out.d[dev] = Object.fromEntries(keep.map((d) => [d, o[d]]));
  }
  const g = lww(a.g, b.g); if (g) out.g = g;
  return out;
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
  if (r !== undefined) {
    for (const [k, e] of Object.entries(s.notes)) if (e.updatedAt <= r) delete s.notes[k];
    for (const part of ['cfg', 'checks']) for (const [k, e] of Object.entries(s.plan[part])) if (e.t <= r) delete s.plan[part][k];
    for (const [k, e] of Object.entries(s.cards)) if (e.u <= r) delete s.cards[k];
    for (const [k, e] of Object.entries(s.probs)) if (e.u <= r) delete s.probs[k];
    for (const [k, e] of Object.entries(s.p0s)) if (e.u <= r) delete s.p0s[k];
    for (const part of ['t', 'x']) for (const [k, e] of Object.entries(s.reels[part])) if (e.u <= r) delete s.reels[part][k];
    for (const days of Object.values(s.reels.d)) for (const [d, e] of Object.entries(days)) if (e.u <= r) delete days[d];
  }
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
  const out = { version: 1, topics: {}, days: [], recent: [], qa: {}, notes: {}, cards: {}, probs: {}, p0s: {}, reels: mergeReels(a.reels, b.reels), plan: mergePlan(a.plan, b.plan) };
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
  for (const k of new Set([...Object.keys(a.p0s), ...Object.keys(b.p0s)])) {
    const x = a.p0s[k], y = b.p0s[k];
    out.p0s[k] = !x ? y : !y ? x : pick(x, x.u, y, y.u)[0];
  }
  for (const k of new Set([...Object.keys(a.probs), ...Object.keys(b.probs)])) {
    const x = a.probs[k], y = b.probs[k];
    out.probs[k] = !x ? y : !y ? x : pick(x, x.u, y, y.u)[0];
  }
  for (const k of new Set([...Object.keys(a.cards), ...Object.keys(b.cards)])) {
    const x = a.cards[k], y = b.cards[k];
    out.cards[k] = !x ? y : !y ? x : pick(x, x.u, y, y.u)[0];
  }
  return clean(applyReset(derive(out)));
}

const clean = (s) => JSON.parse(JSON.stringify(s)); // drops undefined keys → canonical
function structuredCloneJson(v) { return JSON.parse(JSON.stringify(v)); }
