// Job Hunt OS client data layer: one bootstrap fetch (single user, small data), cached for instant paint/offline,
// shared by every island on the page. Mutations go through `api()` and then patch or refresh the store.
import { useEffect, useState } from 'preact/hooks';
import { href } from '../../lib/url';

export interface App {
  id: string; company_name: string; role: string; url: string; apply_url: string; source: string; source_detail: string;
  location: string; work_mode: string; status: string; max_stage: number; priority: string; pay_min: number | null; pay_max: number | null;
  pay_basis: string; currency: string; pay_disclosed: number; jd_text: string; resume_id: string | null; referral_name: string;
  referral_contact: string; recruiter_name: string; recruiter_email: string; tags: string[]; notes?: string; applied_at: number | null;
  offer_deadline: number | null; last_activity_at: number | null; created_at: number; updated_at: number;
}
export interface Round { id: string; application_id: string; kind: string; title: string; scheduled_at: number | null; duration_min: number; interviewer: string; link: string; location: string; status: string; outcome: string; feedback: string; notes: string; created_at: number }
export interface Reminder { id: string; application_id: string | null; round_id: string | null; kind: string; title: string; body: string; due_at: number; status: string; snoozed_until: number | null; sent_at: number | null; updated_at: number }
export interface Template { id: string; key: string | null; name: string; kind: string; subject: string; body: string; sort: number }
export interface Answer { id: string; label: string; value: string; sort: number }
export interface Resume { id: string; name: string; notes: string; is_default: number; file_name: string; mime: string; size: number; created_at: number }
export interface FileRow { id: string; application_id: string | null; kind: string; name: string; file_name: string; mime: string; size: number; created_at: number }
export interface State {
  ready: boolean; error?: string; offline?: boolean; stale?: boolean;
  settings: any; applications: App[]; rounds: Round[]; reminders: Reminder[]; templates: Template[]; answers: Answer[];
  resumes: Resume[]; files: FileRow[]; contacts: any[]; push: { configured: boolean; publicKey: string | null; devices: number };
  serverTime?: number;
}

const CACHE = 'jobs:cache:v1';
const empty: State = { ready: false, settings: null, applications: [], rounds: [], reminders: [], templates: [], answers: [], resumes: [], files: [], contacts: [], push: { configured: false, publicKey: null, devices: 0 } };
let state: State = empty;
const subs = new Set<(s: State) => void>();
let loading: Promise<void> | null = null;
let seq = 0; // only the newest bootstrap response is applied (a slow, older one must not overwrite fresher data)

export class ApiError extends Error { status: number; data: any; constructor(status: number, data: any) { super(data?.reason || data?.error || `HTTP ${status}`); this.status = status; this.data = data; } }

export const apiUrl = (p: string) => href(`/api/jobs/${p.replace(/^\//, '')}`);

export async function api<T = any>(path: string, opts: { method?: string; body?: any; form?: FormData } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method || (opts.body || opts.form ? 'POST' : 'GET'), credentials: 'same-origin', headers: {} };
  if (opts.form) init.body = opts.form;
  else if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); (init.headers as any)['content-type'] = 'application/json'; }
  let res: Response;
  try { res = await fetch(apiUrl(path), init); }
  catch { throw new ApiError(0, { error: 'offline', reason: 'You are offline — nothing was saved.' }); }
  if (res.status === 401) { location.href = href(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); throw new ApiError(401, { error: 'unauthorized' }); }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    const details = Array.isArray(data?.details) ? `: ${data.details.join('; ')}` : '';
    throw new ApiError(res.status, { ...data, reason: (data?.reason || humanError(data?.error, res.status)) + details });
  }
  return data as T;
}
function humanError(code: string, status: number) {
  return ({ 'db-not-migrated': 'Database not set up yet (apply the D1 migration)', 'jobs-not-configured': 'Job tracker storage is not configured', 'bad-transition': 'That move is not allowed', invalid: 'Please check the fields', 'too-large': 'Too large', 'pdf-or-docx-only': 'Only PDF or DOCX files', 'bad-origin': 'Blocked (cross-site request)', 'not-found': 'Not found (maybe deleted)' } as Record<string, string>)[code] || `Something went wrong (${code || status})`;
}

function emit() { subs.forEach((fn) => fn(state)); }
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  emit();
  if (state.ready && !state.offline) { try { localStorage.setItem(CACHE, JSON.stringify({ ...state, error: undefined })); } catch { /* quota / private mode */ } }
}
export const getState = () => state;

export function load(force = false): Promise<void> {
  if (loading && !force) return loading;
  if (!state.ready && typeof localStorage !== 'undefined') {
    try { const c = localStorage.getItem(CACHE); if (c) { state = { ...JSON.parse(c), ready: true, stale: true }; emit(); } } catch { /* ignore */ }
  }
  const my = ++seq;
  loading = api<any>('bootstrap').then((d) => {
    if (my !== seq) return;
    setState({ ...d, ready: true, error: undefined, offline: false, stale: false });
  }).catch((e: ApiError) => {
    if (my !== seq) return;
    if (e.status === 0 && state.ready) setState({ offline: true });
    else setState({ ready: state.ready, error: e.message });
  }).finally(() => { loading = null; });
  return loading;
}
export const refresh = () => load(true);

export function useStore(): State {
  const [s, set] = useState(state);
  useEffect(() => {
    subs.add(set);
    set(state);
    if (!state.ready || state.stale) void load();
    const onVis = () => { if (document.visibilityState === 'visible') void load(true); };
    document.addEventListener('visibilitychange', onVis);
    return () => { subs.delete(set); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  return s;
}

/** Replace/insert an item by id in a list on the store. */
export function upsert<K extends keyof State>(key: K, item: any) {
  setState((s) => {
    const list = (s[key] as any[]) || [];
    const i = list.findIndex((x) => x.id === item.id);
    const next = i >= 0 ? list.map((x) => (x.id === item.id ? { ...x, ...item } : x)) : [item, ...list];
    return { [key]: next } as any;
  });
}
export function removeFrom<K extends keyof State>(key: K, id: string) {
  setState((s) => ({ [key]: ((s[key] as any[]) || []).filter((x) => x.id !== id) }) as any);
}

// Prep OS topics (for "Prep for this interview"), loaded lazily once.
let topicsP: Promise<any[]> | null = null;
export function loadTopics(): Promise<any[]> {
  topicsP ??= fetch(href('/jobs/topics.json'), { credentials: 'same-origin' }).then((r) => (r.ok ? r.json() : [])).catch(() => []);
  return topicsP;
}
