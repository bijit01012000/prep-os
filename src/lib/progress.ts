// Typed localStorage progress store (key `prepos:v1`). Every access is guarded: private mode,
// quota errors or SSR simply degrade to an in-memory store.
// Spaced repetition: after the n-th "I revised this", next review = today + [1,3,7,14,30][n-1] days (30 after that).

export type Status = 'new' | 'learning' | 'done';

export interface TopicProgress {
  status: Status;
  lastStudied?: number; // epoch ms
  bookmarked?: boolean;
  difficult?: boolean;
  revisions: number[]; // epoch ms of each "I revised this"
  nextReview?: string; // YYYY-MM-DD (local)
  /** Per-field updatedAt (epoch ms) used by cross-device sync (src/lib/merge.js). */
  t?: { status?: number; bookmarked?: number; difficult?: number; nextReview?: number };
}

export interface Store {
  version: 1;
  topics: Record<string, TopicProgress>;
  days: string[]; // YYYY-MM-DD local dates with any study activity (sorted, unique)
  recent: string[]; // topic ids, most recent first (max 20) — derived from lastStudied
  /** User notes + edited answers (never touches source content). Keys: see src/lib/merge.js. */
  notes: Record<string, NoteEntry>;
  plan: PlanState;
  /** Random-flashcard state, only for cards the user acted on (src/lib/cards.js). */
  cards: Record<string, CardState>;
  /** Per-problem (unit) progress for unit-tracked subjects, key `${topicId}#${unitId}`. */
  probs: Record<string, ProbState>;
  /** User P0 stars (cards). */
  p0s: Record<string, { v: boolean; u: number }>;
  /** Reels activity log (per-topic totals + per-device daily counts), hidden cards, daily goal. */
  reels: ReelsLog;
  resetAt?: number; // set by Reset / replace-import (sync: older entries are dropped)
  daysFrom?: string; // set by Reset (sync: earlier streak days are dropped)
  /** Practice-mode recall state: qa[topicId][questionId]. */
  qa: Record<string, Record<string, QaState>>;
}

export interface ReelsLog {
  t: Record<string, { s: number; c: number; r: number; l: number; u: number }>;
  d: Record<string, Record<string, { s: number; c: number; r: number; u: number }>>;
  x: Record<string, { v: boolean; u: number }>;
  g?: { v: number; u: number };
}

export interface ProbState { d: boolean; r: boolean; n: string; c: number; t: string; u: number }

export interface CardState { s: 'n' | 'r' | 'k'; b: number; n: number; z: number; r: number; w: number; k: number; l: number; u: number }

export interface PlanState {
  cfg: Record<string, { v: any; t: number }>;
  checks: Record<string, { v: boolean; t: number }>; // 'YYYY-MM-DD:warmup|drill|revise' (learn blocks derive from topic status)
}

export interface NoteEntry { md: string; use: boolean; updatedAt: number }

export interface QaState {
  last: number; // epoch ms of last rating
  streak: number; // consecutive "Got it" ratings (0 after "Again")
  due: string; // YYYY-MM-DD next practice date
  seen: number; // total ratings
  updatedAt: number; // epoch ms (sync: last-write-wins)
}

export const STORAGE_KEY = 'prepos:v1';
export const CHANGE_EVENT = 'prepos:change';
const MIGRATED_KEY = 'prepos:v1:migrated2';
import { mergeStores, normalize } from './merge.js';
import { rate as rateCardState, markKnown as markCardKnown } from './cards.js';

export const INTERVALS = [1, 3, 7, 14, 30];

const empty = (): Store => ({ version: 1, topics: {}, days: [], recent: [], qa: {}, notes: {}, cards: {}, probs: {}, p0s: {}, reels: { t: {}, d: {}, x: {} }, plan: { cfg: {}, checks: {} } });
let memory: Store = empty();

const hasWindow = () => typeof window !== 'undefined';

export function todayStr(d = new Date()): string {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addDays(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return todayStr(new Date(y, m - 1, d + n));
}

const sanitize = (raw: any): Store => normalize(raw) as Store;

export function load(): Store {
  if (!hasWindow()) return memory;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      memory = sanitize(parsed);
      // One-time, non-destructive migration to the synced format: keep a dated backup of the original.
      if (!window.localStorage.getItem(MIGRATED_KEY)) {
        try {
          window.localStorage.setItem(`${STORAGE_KEY}:backup-${todayStr()}`, raw);
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
          window.localStorage.setItem(MIGRATED_KEY, new Date().toISOString());
        } catch { /* quota — keep going */ }
      }
    }
  } catch {
    /* blocked storage / bad JSON → keep memory copy */
  }
  return memory;
}

/** Persist. `fromSync` = result of a sync merge (does not schedule another push). */
function save(s: Store, fromSync = false) {
  memory = s;
  if (!hasWindow()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    window.localStorage.setItem(MIGRATED_KEY, window.localStorage.getItem(MIGRATED_KEY) ?? new Date().toISOString());
  } catch {
    /* quota or blocked — in-memory only */
  }
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { store: s, fromSync } }));
  } catch { /* ignore */ }
}

/** Merge a remote/imported doc into the local store (used by sync + import). */
export function mergeInto(remote: unknown, fromSync = true): Store {
  const merged = mergeStores(load(), remote) as Store;
  save(merged, fromSync);
  return merged;
}

function update(fn: (s: Store) => void): Store {
  const s = sanitize(JSON.parse(JSON.stringify(load())));
  fn(s);
  const out = sanitize(s); // re-canonicalise (derives `recent`, drops stale entries after a reset)
  save(out);
  return out;
}

const blank = (): TopicProgress => ({ status: 'new', revisions: [], t: {} });
/** Stamp a field as changed now (per-field last-write-wins in sync). Strictly increasing so rapid edits order correctly. */
let lastStamp = 0;
const stamp = (t: TopicProgress, ...fields: ('status' | 'bookmarked' | 'difficult' | 'nextReview')[]) => {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  t.t ??= {};
  for (const f of fields) t.t[f] = lastStamp;
};
export const getTopic = (id: string, s: Store = load()): TopicProgress => s.topics[id] ?? blank();

function touch(s: Store, id: string) {
  const t = (s.topics[id] ??= blank());
  t.lastStudied = Date.now();
  s.recent = [id, ...s.recent.filter((x) => x !== id)].slice(0, 20);
  const today = todayStr();
  if (!s.days.includes(today)) s.days = [...s.days, today].sort();
}

/** Call on every Learn/Revise page view: updates recent list, lastStudied and the streak. */
export const recordVisit = (id: string) => update((s) => touch(s, id));

export const setStatus = (id: string, status: Status) =>
  update((s) => {
    const t = (s.topics[id] ??= blank());
    t.status = status;
    stamp(t, 'status');
    // First completion schedules the first review tomorrow.
    if (status === 'done' && !t.nextReview) { t.nextReview = addDays(todayStr(), INTERVALS[0]); stamp(t, 'nextReview'); }
    touch(s, id);
  });

export const toggleBookmark = (id: string) =>
  update((s) => { const t = (s.topics[id] ??= blank()); t.bookmarked = !t.bookmarked; stamp(t, 'bookmarked'); });

export const toggleDifficult = (id: string) =>
  update((s) => { const t = (s.topics[id] ??= blank()); t.difficult = !t.difficult; stamp(t, 'difficult'); });

/** "I revised this": logs a revision and schedules the next one (1-3-7-14-30 days). */
export const markRevised = (id: string) =>
  update((s) => {
    const t = (s.topics[id] ??= blank());
    t.revisions = [...t.revisions, Date.now()];
    const n = t.revisions.length;
    t.nextReview = addDays(todayStr(), INTERVALS[Math.min(n, INTERVALS.length) - 1]);
    stamp(t, 'nextReview');
    if (t.status === 'new') { t.status = 'learning'; stamp(t, 'status'); }
    touch(s, id);
  });

/** Practice rating. "Got it" → next due after 1/3/7/14/30 days (by streak); "Again" → due today, streak reset. */
export const rateQuestion = (topicId: string, qid: string, got: boolean) =>
  update((s) => {
    const m = (s.qa[topicId] ??= {});
    const prev = m[qid] ?? { last: 0, streak: 0, due: todayStr(), seen: 0, updatedAt: 0 };
    const streakN = got ? prev.streak + 1 : 0;
    m[qid] = {
      last: Date.now(),
      streak: streakN,
      seen: prev.seen + 1,
      updatedAt: Math.max(Date.now(), (prev.updatedAt ?? 0) + 1),
      due: got ? addDays(todayStr(), INTERVALS[Math.min(streakN, INTERVALS.length) - 1]) : todayStr(),
    };
    const today = todayStr();
    if (!s.days.includes(today)) s.days = [...s.days, today].sort();
  });

export const getQa = (topicId: string, s: Store = load()) => s.qa[topicId] ?? {};

/** Topics with practiced questions due (due <= today), most due first. */
export function questionsDue(s: Store = load(), today = todayStr()) {
  return Object.entries(s.qa)
    .map(([topicId, qs]) => ({ topicId, due: Object.values(qs).filter((q) => q.due <= today).length, practiced: Object.keys(qs).length }))
    .filter((x) => x.due > 0)
    .sort((a, b) => b.due - a.due);
}

export const isDue = (t: TopicProgress, today = todayStr()) => !!t.nextReview && t.nextReview <= today;
export const revisedToday = (t: TopicProgress) =>
  t.revisions.some((r) => todayStr(new Date(r)) === todayStr());

/** Current streak = consecutive study days ending today (or yesterday, so it isn't "lost" before you study today). */
export function streak(s: Store = load()) {
  const set = new Set(s.days);
  const today = todayStr();
  let cur = set.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (set.has(cur)) { current++; cur = addDays(cur, -1); }
  let longest = 0, run = 0, prev = '';
  for (const d of s.days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }
  return { current, longest, studiedToday: set.has(today), totalDays: s.days.length };
}

export function exportJson(): string {
  return JSON.stringify({ ...load(), exportedAt: new Date().toISOString() }, null, 2);
}

/** Import an exported file. 'merge' (default) combines with current progress; 'replace' overwrites topic/question
 *  progress everywhere (propagates through sync via `resetAt`); streak days are always unioned. Throws on invalid JSON. */
export function importJson(text: string, mode: 'merge' | 'replace' = 'merge'): Store {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.topics) throw new Error('Not a Prep OS progress file');
  if (mode === 'merge') return mergeInto(parsed, false);
  const inc = sanitize(parsed);
  const r = Date.now();
  const at = r + 1;
  inc.resetAt = r;
  for (const t of Object.values(inc.topics)) {
    for (const f of Object.keys(t.t ?? {}) as (keyof NonNullable<TopicProgress['t']>)[]) t.t![f] = at;
    if (t.lastStudied !== undefined) t.lastStudied = at;
    t.revisions = t.revisions.map((_, i) => at + i);
  }
  for (const qs of Object.values(inc.qa)) for (const q of Object.values(qs)) q.updatedAt = at;
  const days = load().days;
  inc.days = [...new Set([...inc.days, ...days])].sort();
  const out = sanitize(inc);
  save(out);
  return out;
}

export function resetAll() {
  const s = empty();
  s.resetAt = Date.now();
  s.daysFrom = todayStr();
  save(s);
}

/** Subscribe to changes from this tab (custom event) and other tabs (storage event). */
export function subscribe(fn: (s: Store) => void, includeSync = true): () => void {
  if (!hasWindow()) return () => {};
  const onChange = (e?: Event) => { if (!includeSync && (e as CustomEvent)?.detail?.fromSync) return; fn(load()); };
  const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

// ---- User notes & edited answers (per-entry last-write-wins in sync) ----
export const noteKey = (topicId: string, qid?: string) => `n:${topicId}${qid ? `#q:${qid}` : ''}`;
export const editKey = (topicId: string, part: string) => `e:${topicId}#${part}`; // part: 'q:<qid>' | 'b<idx>' | 'b<idx>:situation' …

export const getEntry = (key: string, s: Store = load()): NoteEntry | undefined => s.notes?.[key];

/** Save text for a key. Empty md = removed (kept as a tombstone so the removal syncs). `use` = show "My version". */
export function setEntry(key: string, md: string, use = true): Store {
  return update((s) => {
    s.notes ??= {};
    const prev = s.notes[key]?.updatedAt ?? 0;
    s.notes[key] = { md, use, updatedAt: Math.max(Date.now(), prev + 1) };
  });
}

// ---- Daily plan settings + non-topic block checks (synced; src/lib/merge.js) ----
export const getPlanCfg = (s: Store = load()): Record<string, any> =>
  Object.fromEntries(Object.entries(s.plan?.cfg ?? {}).map(([k, e]) => [k, e.v]));

/** Set several plan settings at once (each stamped; last write wins per field across devices). */
export function setPlanCfg(patch: Record<string, any>): Store {
  return update((s) => {
    s.plan ??= { cfg: {}, checks: {} };
    let t = Date.now();
    for (const [k, v] of Object.entries(patch)) { s.plan.cfg[k] = { v, t: Math.max(t, (s.plan.cfg[k]?.t ?? 0) + 1) }; t++; }
  });
}

export const planCheckKey = (date: string, kind: string) => `${date}:${kind}`;
export const isPlanChecked = (date: string, kind: string, s: Store = load()) => !!s.plan?.checks?.[planCheckKey(date, kind)]?.v;
export function setPlanCheck(date: string, kind: string, v: boolean): Store {
  return update((s) => {
    s.plan ??= { cfg: {}, checks: {} };
    const k = planCheckKey(date, kind);
    s.plan.checks[k] = { v, t: Math.max(Date.now(), (s.plan.checks[k]?.t ?? 0) + 1) };
  });
}

// ---- Random flashcards ----
export const getCard = (id: string, s: Store = load()): CardState | undefined => s.cards?.[id];

/** Rate a card ('right' | 'wrong'); counts as study activity for today's streak. Returns the new state. */
export function rateCard(id: string, outcome: 'right' | 'wrong'): CardState {
  let out!: CardState;
  update((s) => {
    s.cards ??= {};
    out = rateCardState(s.cards[id], outcome, Date.now()) as CardState;
    s.cards[id] = out;
    const today = todayStr();
    if (!s.days.includes(today)) s.days = [...s.days, today].sort();
  });
  return out;
}
/** Put a card back to a previous state (undo) — `prev` undefined removes it. */
export function restoreCard(id: string, prev: CardState | undefined) {
  update((s) => {
    s.cards ??= {};
    const cur = s.cards[id];
    if (!prev) { if (cur) s.cards[id] = { s: 'n', b: 0, n: 0, z: 0, r: 0, w: 0, k: 0, l: 0, u: Math.max(Date.now(), cur.u + 1) }; }
    else s.cards[id] = { ...prev, u: Math.max(Date.now(), (cur?.u ?? 0) + 1) };
  });
}
export function markCardKnownManually(id: string) {
  update((s) => { s.cards ??= {}; s.cards[id] = markCardKnown(s.cards[id], Date.now()) as CardState; });
}
export const cardsReviewedToday = (s: Store = load()) => {
  const t = todayStr();
  return Object.values(s.cards ?? {}).filter((c) => c.l && todayStr(new Date(c.l)) === t).length;
};
export const revisionPileCount = (s: Store = load()) => Object.values(s.cards ?? {}).filter((c) => c.s === 'r').length;

// ---- Per-problem (unit) progress ----
export const unitKey = (topicId: string, unitId: string) => `${topicId}#${unitId}`;
export const getProb = (key: string, s: Store = load()): ProbState | undefined => s.probs?.[key];
export const unitsDone = (topicId: string, s: Store = load()) =>
  Object.entries(s.probs ?? {}).filter(([k, p]) => p.d && k.startsWith(topicId + '#')).length;

export interface UnitRef { id: string; title?: string; cardId?: string }

/**
 * Set done / revise on one or more units of a topic. `total` = number of units in the topic → the topic status
 * auto-derives (Learning when ≥ 1 done, Done when all done; a manual status stays until the counts cross those lines).
 * Revise ON schedules the problem (next review tomorrow, then 1-3-7-14-30) and puts its random card into the revision pile;
 * revise OFF takes it out again.
 */
export function setUnits(topicId: string, units: UnitRef[], patch: { d?: boolean; r?: boolean }, total: number): Store {
  return update((s) => {
    s.probs ??= {}; s.cards ??= {};
    let t = Date.now();
    const today = todayStr();
    const before = Object.entries(s.probs).filter(([k, p]) => p.d && k.startsWith(topicId + '#')).length;
    for (const u of units) {
      const k = unitKey(topicId, u.id);
      const prev = s.probs[k] ?? { d: false, r: false, n: '', c: 0, t: '', u: 0 };
      const next: ProbState = { ...prev, t: u.title ?? prev.t, u: Math.max(t++, prev.u + 1) };
      if (patch.d !== undefined) next.d = patch.d;
      if (patch.r !== undefined && patch.r !== prev.r) {
        next.r = patch.r;
        next.n = patch.r ? addDays(today, INTERVALS[0]) : '';
        next.c = 0;
        if (u.cardId) {
          const c = s.cards[u.cardId];
          if (patch.r) s.cards[u.cardId] = { s: 'r', b: 0, n: Date.now(), z: c?.z ?? 0, r: c?.r ?? 0, w: c?.w ?? 0, k: 0, l: c?.l ?? 0, u: Math.max(Date.now(), (c?.u ?? 0) + 1) };
          else if (c?.s === 'r') s.cards[u.cardId] = { ...c, s: 'n', k: 0, u: Math.max(Date.now(), c.u + 1) };
        }
      }
      s.probs[k] = next;
    }
    const after = Object.entries(s.probs).filter(([k, p]) => p.d && k.startsWith(topicId + '#')).length;
    const tp = (s.topics[topicId] ??= { status: 'new', revisions: [], t: {} });
    const setSt = (st: Status) => { tp.status = st; tp.t = { ...(tp.t ?? {}), status: Math.max(Date.now(), (tp.t?.status ?? 0) + 1) }; };
    if (total > 0 && after >= total && before < total) { setSt('done'); if (!tp.nextReview) { tp.nextReview = addDays(today, INTERVALS[0]); tp.t!.nextReview = Date.now(); } }
    else if (after < total && before >= total && tp.status === 'done') setSt('learning');
    else if (after > 0 && tp.status === 'new') setSt('learning');
    if (after !== before) {
      tp.lastStudied = Date.now();
      if (!s.days.includes(today)) s.days = [...s.days, today].sort();
    }
  });
}

/** "Revised ✓" on a revise-marked problem: log it and push the next review out (1-3-7-14-30). */
export function markUnitRevised(key: string): Store {
  return update((s) => {
    const p = s.probs?.[key]; if (!p) return;
    const c = p.c + 1;
    s.probs[key] = { ...p, c, n: addDays(todayStr(), INTERVALS[Math.min(c, INTERVALS.length - 1)]), u: Math.max(Date.now(), p.u + 1) };
    const today = todayStr();
    if (!s.days.includes(today)) s.days = [...s.days, today].sort();
  });
}

/** Problems marked Revise (optionally only those due), sorted by next review. */
export function reviseUnits(s: Store = load(), dueOnly = false) {
  const today = todayStr();
  return Object.entries(s.probs ?? {})
    .filter(([, p]) => p.r && (!dueOnly || (p.n && p.n <= today)))
    .map(([key, p]) => ({ key, topicId: key.slice(0, key.indexOf('#')), unitId: key.slice(key.indexOf('#') + 1), ...p }))
    .sort((a, b) => (a.n || '').localeCompare(b.n || ''));
}

// ---- Reels ----
/** Stable per-browser device id (NOT synced) — daily reel counts are stored per device so devices never overwrite each other. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem('prepos:device');
    if (!id) { id = `d${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`; localStorage.setItem('prepos:device', id); }
    return id;
  } catch { return 'dmemory'; }
}
export const DEFAULT_REELS_GOAL = 30;
export const reelsGoal = (s: Store = load()) => s.reels?.g?.v ?? DEFAULT_REELS_GOAL;
export function setReelsGoal(n: number) { update((s) => { s.reels.g = { v: Math.min(500, Math.max(1, Math.round(n))), u: Math.max(Date.now(), (s.reels.g?.u ?? 0) + 1) }; }); }

/** Count a reel event for a topic: 's' seen (scrolled past), 'c' covered, 'r' remind. delta -1 = undo. */
export function logReel(topicId: string, kind: 's' | 'c' | 'r', delta = 1) {
  update((s) => {
    const now = Date.now();
    const e = s.reels.t[topicId] ?? { s: 0, c: 0, r: 0, l: 0, u: 0 };
    s.reels.t[topicId] = { ...e, [kind]: Math.max(0, e[kind] + delta), l: delta > 0 ? now : e.l, u: Math.max(now, e.u + 1) };
    const dev = deviceId(), day = todayStr();
    const days = (s.reels.d[dev] ??= {});
    const d = days[day] ?? { s: 0, c: 0, r: 0, u: 0 };
    days[day] = { ...d, [kind]: Math.max(0, d[kind] + delta), u: Math.max(now, d.u + 1) };
    if (delta > 0 && kind !== 's' && !s.days.includes(day)) s.days = [...s.days, day].sort();
  });
}
/** Per-day totals across all devices. */
export function reelsDaily(s: Store = load()): Record<string, { s: number; c: number; r: number }> {
  const out: Record<string, { s: number; c: number; r: number }> = {};
  for (const days of Object.values(s.reels?.d ?? {})) for (const [d, e] of Object.entries(days)) {
    const o = (out[d] ??= { s: 0, c: 0, r: 0 }); o.s += e.s; o.c += e.c; o.r += e.r;
  }
  return out;
}
export const isStarred = (id: string, s: Store = load()) => !!s.p0s?.[id]?.v;
export function setStar(id: string, v: boolean) { update((s) => { s.p0s[id] = { v, u: Math.max(Date.now(), (s.p0s[id]?.u ?? 0) + 1) }; }); }
export const isHidden = (id: string, s: Store = load()) => !!s.reels?.x?.[id]?.v;
export function setHidden(id: string, v: boolean) { update((s) => { s.reels.x[id] = { v, u: Math.max(Date.now(), (s.reels.x[id]?.u ?? 0) + 1) }; }); }
