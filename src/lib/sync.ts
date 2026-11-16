// Cross-device progress sync (offline-first). Local writes always succeed; this module pushes/pulls in the
// background against the Worker's /api/progress (KV-backed, merge on the server). Never blocks the UI.
//  - pull+merge once per session on load (a PUT of the local doc returns the merged doc)
//  - debounced push (~3 s) after local changes, push on tab hide, re-sync on `online` and when the tab becomes visible
//  - 401 → silent ("signed out"), 404/501 → "not set up" (not retried this session), network errors → retry with backoff
import { CHANGE_EVENT, load, mergeInto } from './progress';
import { href } from './url';

export type SyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'unconfigured' | 'unauthorized';
export interface SyncStatus { state: SyncState; lastSynced?: number; message?: string }

const DEBOUNCE_MS = 3000;
const MIN_PULL_GAP_MS = 60_000;
const SS_UNCONF = 'prepos:sync:unconfigured';
const LS_LAST = 'prepos:sync:last';

let status: SyncStatus = { state: 'idle' };
const listeners = new Set<(s: SyncStatus) => void>();
let timer: ReturnType<typeof setTimeout> | undefined;
let retry = 0;
let inflight: Promise<void> | null = null;
let dirty = false;
let started = false;

const store = {
  get(k: string, ss = false) { try { return (ss ? sessionStorage : localStorage).getItem(k); } catch { return null; } },
  set(k: string, v: string, ss = false) { try { (ss ? sessionStorage : localStorage).setItem(k, v); } catch { /* ignore */ } },
};

function set(s: Partial<SyncStatus>) {
  status = { ...status, ...s };
  listeners.forEach((fn) => fn(status));
}
export const getSyncStatus = () => status;
export function onSyncStatus(fn: (s: SyncStatus) => void) {
  listeners.add(fn);
  fn(status);
  return () => { listeners.delete(fn); };
}

async function syncOnce(keepalive = false): Promise<void> {
  if (store.get(SS_UNCONF, true)) { set({ state: 'unconfigured' }); return; }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { set({ state: 'offline' }); return; }
  set({ state: 'syncing' });
  dirty = false;
  try {
    const res = await fetch(href('/api/progress'), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(load()),
      keepalive,
    });
    if (res.status === 401) { set({ state: 'unauthorized' }); return; }
    if (res.status === 501 || res.status === 404) {
      store.set(SS_UNCONF, '1', true);
      set({ state: 'unconfigured' });
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data?.doc) mergeInto(data.doc, true); // merge again with whatever changed while the request was in flight
    retry = 0;
    const now = Date.now();
    store.set(LS_LAST, String(now));
    set({ state: 'synced', lastSynced: now, message: undefined });
  } catch (e: any) {
    dirty = true;
    set({ state: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'offline', message: String(e?.message ?? e) });
    schedule(Math.min(60_000, 5000 * 2 ** retry++)); // backoff
  }
}

/** Run a sync now (de-duplicated). Returns when finished; never throws. */
export function syncNow(keepalive = false): Promise<void> {
  if (timer) { clearTimeout(timer); timer = undefined; }
  if (inflight) { dirty = true; return inflight; }
  inflight = syncOnce(keepalive).finally(() => {
    inflight = null;
    if (dirty && status.state === 'synced') schedule(DEBOUNCE_MS);
  });
  return inflight;
}

function schedule(ms = DEBOUNCE_MS) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = undefined; void syncNow(); }, ms);
}

/** Call once per page (Base layout). Safe to call repeatedly. */
export function initSync() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const last = Number(store.get(LS_LAST));
  if (last) status = { state: 'idle', lastSynced: last };
  if (store.get(SS_UNCONF, true)) set({ state: 'unconfigured' });

  window.addEventListener(CHANGE_EVENT, (e) => {
    if ((e as CustomEvent).detail?.fromSync) return;
    dirty = true;
    schedule();
  });
  window.addEventListener('online', () => { retry = 0; void syncNow(); });
  window.addEventListener('offline', () => set({ state: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (dirty || timer) void syncNow(true); }
    else if (Date.now() - (status.lastSynced ?? 0) > MIN_PULL_GAP_MS) void syncNow();
  });
  // pull+merge on load, at most once a minute (one request; page-to-page navigation doesn't re-sync)
  if (!last || Date.now() - last > MIN_PULL_GAP_MS) void syncNow();
}
