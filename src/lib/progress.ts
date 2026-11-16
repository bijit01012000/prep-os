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
}

export interface Store {
  version: 1;
  topics: Record<string, TopicProgress>;
  days: string[]; // YYYY-MM-DD local dates with any study activity (sorted, unique)
  recent: string[]; // topic ids, most recent first (max 20)
  /** Practice-mode recall state: qa[topicId][questionId]. */
  qa: Record<string, Record<string, QaState>>;
}

export interface QaState {
  last: number; // epoch ms of last rating
  streak: number; // consecutive "Got it" ratings (0 after "Again")
  due: string; // YYYY-MM-DD next practice date
  seen: number; // total ratings
}

export const STORAGE_KEY = 'prepos:v1';
export const CHANGE_EVENT = 'prepos:change';
export const INTERVALS = [1, 3, 7, 14, 30];

const empty = (): Store => ({ version: 1, topics: {}, days: [], recent: [], qa: {} });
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

function sanitize(raw: any): Store {
  const s = empty();
  if (!raw || typeof raw !== 'object') return s;
  if (raw.topics && typeof raw.topics === 'object') {
    for (const [id, t] of Object.entries<any>(raw.topics)) {
      if (!t || typeof t !== 'object') continue;
      s.topics[id] = {
        status: t.status === 'learning' || t.status === 'done' ? t.status : 'new',
        lastStudied: typeof t.lastStudied === 'number' ? t.lastStudied : undefined,
        bookmarked: !!t.bookmarked,
        difficult: !!t.difficult,
        revisions: Array.isArray(t.revisions) ? t.revisions.filter((x: any) => typeof x === 'number') : [],
        nextReview: typeof t.nextReview === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.nextReview) ? t.nextReview : undefined,
      };
    }
  }
  if (Array.isArray(raw.days)) s.days = [...new Set<string>(raw.days.filter((d: any) => typeof d === 'string'))].sort();
  if (raw.qa && typeof raw.qa === 'object') {
    for (const [tid, qs] of Object.entries<any>(raw.qa)) {
      if (!qs || typeof qs !== 'object') continue;
      const out: Record<string, QaState> = {};
      for (const [qid, q] of Object.entries<any>(qs)) {
        if (!q || typeof q !== 'object' || typeof q.due !== 'string') continue;
        out[qid] = { last: Number(q.last) || 0, streak: Number(q.streak) || 0, due: q.due, seen: Number(q.seen) || 0 };
      }
      s.qa[tid] = out;
    }
  }
  if (Array.isArray(raw.recent)) s.recent = raw.recent.filter((x: any) => typeof x === 'string').slice(0, 20);
  return s;
}

export function load(): Store {
  if (!hasWindow()) return memory;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    memory = raw ? sanitize(JSON.parse(raw)) : memory;
  } catch {
    /* blocked storage / bad JSON → keep memory copy */
  }
  return memory;
}

function save(s: Store) {
  memory = s;
  if (!hasWindow()) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* quota or blocked — in-memory only */
  }
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: s }));
  } catch { /* ignore */ }
}

function update(fn: (s: Store) => void): Store {
  const s = sanitize(JSON.parse(JSON.stringify(load())));
  fn(s);
  save(s);
  return s;
}

const blank = (): TopicProgress => ({ status: 'new', revisions: [] });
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
    // First completion schedules the first review tomorrow.
    if (status === 'done' && !t.nextReview) t.nextReview = addDays(todayStr(), INTERVALS[0]);
    touch(s, id);
  });

export const toggleBookmark = (id: string) =>
  update((s) => { const t = (s.topics[id] ??= blank()); t.bookmarked = !t.bookmarked; });

export const toggleDifficult = (id: string) =>
  update((s) => { const t = (s.topics[id] ??= blank()); t.difficult = !t.difficult; });

/** "I revised this": logs a revision and schedules the next one (1-3-7-14-30 days). */
export const markRevised = (id: string) =>
  update((s) => {
    const t = (s.topics[id] ??= blank());
    t.revisions = [...t.revisions, Date.now()];
    const n = t.revisions.length;
    t.nextReview = addDays(todayStr(), INTERVALS[Math.min(n, INTERVALS.length) - 1]);
    if (t.status === 'new') t.status = 'learning';
    touch(s, id);
  });

/** Practice rating. "Got it" → next due after 1/3/7/14/30 days (by streak); "Again" → due today, streak reset. */
export const rateQuestion = (topicId: string, qid: string, got: boolean) =>
  update((s) => {
    const m = (s.qa[topicId] ??= {});
    const prev = m[qid] ?? { last: 0, streak: 0, due: todayStr(), seen: 0 };
    const streakN = got ? prev.streak + 1 : 0;
    m[qid] = {
      last: Date.now(),
      streak: streakN,
      seen: prev.seen + 1,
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

/** Replace the store with an exported file. Throws on invalid JSON. */
export function importJson(text: string): Store {
  const parsed = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || !parsed.topics) throw new Error('Not a Prep OS progress file');
  const s = sanitize(parsed);
  save(s);
  return s;
}

export function resetAll() { save(empty()); }

/** Subscribe to changes from this tab (custom event) and other tabs (storage event). */
export function subscribe(fn: (s: Store) => void): () => void {
  if (!hasWindow()) return () => {};
  const onChange = () => fn(load());
  const onStorage = (e: StorageEvent) => { if (e.key === STORAGE_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}
