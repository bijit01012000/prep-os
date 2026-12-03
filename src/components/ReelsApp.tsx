/** @jsxImportSource preact */
// /reels/ — vertical, full-bleed question feed (Instagram mental model). Double-tap = covered, ↻ = remind me again.
// Shares card ids + state with Random cards (prepos:v1.cards). Feed rules: src/lib/reels.js (unit-tested).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { loadManifest, loadSubject, type RCard, type RManifest } from '../lib/cards-client';
import { nextReel, remindGap, SUMMARY_EVERY } from '../lib/reels.js';
import {
  load, subscribe, getCard, rateCard, restoreCard, logReel, reelsDaily, reelsGoal, setReelsGoal, isStarred, setStar,
  setHidden, getEntry, editKey, streak, todayStr, type Store, type CardState,
} from '../lib/progress';
import { renderUserMd, highlightKw } from '../lib/md-client';
import { href, learnUrl } from '../lib/url';
import { TYPES } from '../lib/cards.js';
import { reminderOf, cardRemKey } from '../lib/reminders.js';
import './reels.css';

type Item = { k: 'card'; id: string; boss?: boolean } | { k: 'summary'; n: number } | { k: 'healthy' };
interface Filters { subject: string; p0: boolean; remind: boolean; fresh: boolean; saved: boolean; topic: string }
const NOF: Filters = { subject: '', p0: false, remind: false, fresh: false, saved: false, topic: '' };
const LS_LAST = 'prepos:reels:last', SS_SESS = 'prepos:reels:sess', LS_F = 'prepos:reels:filters';
const ls = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* */ } } };
const ss = { get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* */ } } };
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const levelOf = (xp: number) => 1 + Math.floor(Math.sqrt(xp / 100));

let audio: AudioContext | undefined;
function pop() {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(660, audio.currentTime); o.frequency.exponentialRampToValueAtTime(990, audio.currentTime + 0.08);
    g.gain.setValueAtTime(0.08, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.15);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.16);
  } catch { /* no audio */ }
}

function sourceUrl(c: RCard) {
  const base = learnUrl(c.subject, c.slug);
  if (c.type === 'q') return `${base}#q-${c.id.split('#q:')[1]}`;
  if (c.type === 'd' && c.anchor) return `${base}#${c.anchor}`;
  if (c.ex?.[1]) return `${base}#${c.ex[1]}`; // quick-recall / explain cards → the matching lesson section
  return base;
}

export default function ReelsApp() {
  const [man, setMan] = useState<RManifest | null>(null);
  const [pool, setPool] = useState<RCard[]>([]);
  const [store, setStore] = useState<Store | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [cur, setCur] = useState(0);
  const [f, setF] = useState<Filters>(NOF);
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(null);
  const [burst, setBurst] = useState<{ x: number; y: number; k: number } | null>(null);
  const [fx, setFx] = useState<{ confetti?: number; goalDone?: number; level?: string }>({});
  const [sheet, setSheet] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [resume, setResume] = useState<any>(null);
  const [install, setInstall] = useState<'' | 'ios' | 'android'>('');
  const [pull, setPull] = useState(0);
  const [loading, setLoading] = useState(true);
  const feed = useRef<HTMLDivElement>(null);
  const byId = useMemo(() => new Map(pool.map((c) => [c.id, c])), [pool]);
  const S = useRef({ exclude: new Set<string>(), recent: [] as RCard[], queue: [] as { id: string; at: number }[], acted: new Map<string, 'c' | 'r'>(), seen: new Set<string>(),
    combo: 0, cov: 0, rem: 0, xp: 0, sinceBoss: 0, levels: new Map<string, number>(), healthyShown: false, installEvt: null as any });
  const sound = () => ls.get('prepos:reels:sound') === '1';

  // ---------- boot: manifest → smallest subjects first (first reel < 1 s), the rest in the background
  useEffect(() => {
    setStore(load());
    const off = subscribe(setStore);
    const u = new URLSearchParams(location.search);
    let fl: Filters = { ...NOF };
    try { fl = { ...fl, ...JSON.parse(ls.get(LS_F) || '{}') }; } catch { /* */ }
    if (u.get('subject') || u.get('subjects')) fl.subject = (u.get('subject') || u.get('subjects') || '').split(',')[0];
    if (u.get('p0') === '1') fl.p0 = true;
    if (u.get('mode') === 'remind') fl.remind = true;
    if (u.get('topic')) { fl.topic = u.get('topic')!; fl.subject = ''; }
    if (u.get('view') === 'saved') fl.saved = true;
    setF(fl);
    loadManifest().then(async (m: RManifest) => {
      setMan(m);
      const size = (x: RManifest['subjects'][number]) => Object.values(x[4] as Record<string, number>).reduce((n: number, v: number) => n + v, 0);
      const bySize = [...m.subjects].sort((a, b) => size(a) - size(b)).map((x) => x[0]);
      const sess = (() => { try { return JSON.parse(ss.get(SS_SESS) || 'null'); } catch { return null; } })();
      const needed = new Set<string>();
      if (fl.topic) needed.add(m.topics.find((t: any) => t[0] === fl.topic)?.[1] ?? '');
      if (fl.subject) needed.add(fl.subject);
      if (sess?.items) for (const it of sess.items) if (it.k === 'card') needed.add(m.topics.find((t: any) => t[0] === String(it.id).split('#')[0])?.[1] ?? '');
      const first = [...needed].filter(Boolean);
      for (const s of bySize) if (first.length < 3 + needed.size && !first.includes(s) && s !== 'interview-qa') first.push(s);
      const got = (await Promise.all(first.map((s) => loadSubject(s).catch(() => [])))).flat();
      setPool(got); setLoading(false);
      // background: everything else (Interview Q&A last)
      const rest = bySize.filter((s) => !first.includes(s)).sort((a, b) => (a === 'interview-qa' ? 1 : 0) - (b === 'interview-qa' ? 1 : 0));
      for (const s of rest) { const cs = await loadSubject(s).catch(() => [] as RCard[]); setPool((p) => [...p, ...cs]); }
    }).catch(() => setLoading(false));
    // install hint
    const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    if (!standalone && ls.get('prepos:reels:install') !== 'no') {
      if (/iphone|ipad|ipod/i.test(navigator.userAgent)) setInstall('ios');
      addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); S.current.installEvt = e; setInstall('android'); });
    }
    return off;
  }, []);

  // ---------- feed generation
  const filtersFor = (fl: Filters) => ({ subjects: fl.subject ? [fl.subject] : [], p0Only: fl.p0, remindOnly: fl.remind, newOnly: fl.fresh, topic: fl.topic || undefined });
  function generate(list: Item[], n: number, fl: Filters): Item[] {
    const st = load();
    const out = [...list];
    const s = S.current;
    let cards: RCard[] = pool;
    if (fl.saved) cards = pool.filter((c) => st.p0s?.[c.id]?.v);
    for (let i = 0; i < n; i++) {
      const pos = out.length;
      if (pos > 0 && (pos + 1) % (SUMMARY_EVERY + 1) === 0) { out.push({ k: 'summary', n: pos }); continue; }
      const due = s.queue.find((q) => q.at <= pos && byId.get(q.id)?.topic !== s.recent[s.recent.length - 1]?.topic);
      let card: RCard | null = null; let boss = false;
      if (due) { s.queue = s.queue.filter((q) => q !== due); card = byId.get(due.id) ?? null; }
      if (!card && s.sinceBoss >= 7 && !fl.remind && Math.random() < 0.3) {
        const b = nextReel({ cards, states: st.cards, stars: st.p0s, hidden: st.reels?.x, recent: s.recent, exclude: s.exclude, filters: { ...filtersFor(fl), p0Only: true } });
        if (b && b.bucket === 'p0') { card = byId.get(b.id) ?? null; boss = !!card; }
      }
      if (!card) { const c = nextReel({ cards, states: st.cards, stars: st.p0s, hidden: st.reels?.x, recent: s.recent, exclude: s.exclude, filters: filtersFor(fl) }); card = c ? byId.get(c.id) ?? null : null; }
      if (!card) break;
      s.sinceBoss = boss ? 0 : s.sinceBoss + 1;
      s.exclude.add(card.id); s.recent.push(card);
      out.push({ k: 'card', id: card.id, boss });
    }
    return out;
  }
  // keep 6 reels ahead (≥ 3 preloaded + buffer); restore a session when coming back from "Source"
  useEffect(() => {
    if (!pool.length) return;
    if (!items.length) {
      const sess = (() => { try { return JSON.parse(ss.get(SS_SESS) || 'null'); } catch { return null; } })();
      if (sess?.items?.length && sess.items.every((it: Item) => it.k !== 'card' || byId.has(it.id))) {
        sess.items.forEach((it: Item) => { if (it.k === 'card') { S.current.exclude.add(it.id); S.current.recent.push(byId.get(it.id)!); } });
        setItems(sess.items); setCur(sess.cur || 0);
        requestAnimationFrame(() => { const el = feed.current; if (el) el.scrollTop = (sess.cur || 0) * el.clientHeight; });
        return;
      }
      const last = (() => { try { return JSON.parse(ls.get(LS_LAST) || 'null'); } catch { return null; } })();
      if (last?.cur > 2 && Date.now() - last.ts < 3 * 86400000) setResume(last);
      setItems(generate([], 8, f));
      return;
    }
    if (items.length - cur < 6) setItems((it) => generate(it, 6, f));
  }, [pool, cur, items.length]);

  // persist position (back from Source → same reel; "Continue where you left off")
  useEffect(() => {
    if (!items.length) return;
    const data = { items, cur };
    ss.set(SS_SESS, JSON.stringify(data));
    ls.set(LS_LAST, JSON.stringify({ ...data, ts: Date.now() }));
  }, [items, cur]);

  // ---------- scroll tracking
  const onScroll = () => {
    const el = feed.current; if (!el) return;
    const idx = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
    if (idx === cur) return;
    if (idx > cur) for (let i = cur; i < idx; i++) { const it = items[i]; if (it?.k === 'card' && !S.current.acted.has(it.id) && !S.current.seen.has(it.id)) { S.current.seen.add(it.id); const c = byId.get(it.id); if (c) logReel(c.topic, 's'); } }
    setCur(idx);
  };
  const go = (d: number) => { const el = feed.current; if (el) el.scrollTo({ top: Math.max(0, cur + d) * el.clientHeight, behavior: reduced() ? 'auto' : 'smooth' }); };

  // ---------- actions
  const st = store ?? load();
  const daily = reelsDaily(st)[todayStr()] ?? { s: 0, c: 0, r: 0 };
  const goal = reelsGoal(st);
  const xpOf = (subject: string, s: Store) => pool.reduce((n, c) => (c.subject === subject && s.cards[c.id]?.s === 'k' ? n + (c.p0 || s.p0s?.[c.id]?.v ? 20 : 10) : n), 0);
  function covered(id: string, pt?: { x: number; y: number }) {
    const c = byId.get(id); if (!c) return;
    const s = S.current;
    if (pt) setBurst({ ...pt, k: Date.now() });
    if (s.acted.get(id) === 'c') return;
    const prev = getCard(id), beforeLvl = levelOf(xpOf(c.subject, load())), wasCombo = s.combo;
    rateCard(id, 'right'); logReel(c.topic, 'c');
    const it = items.find((x) => x.k === 'card' && x.id === id) as any;
    const gain = (c.p0 || isStarred(id) ? 20 : 10) + (it?.boss ? 30 : 0);
    s.acted.set(id, 'c'); s.combo++; s.cov++; s.xp += gain;
    try { navigator.vibrate?.(15); } catch { /* */ }
    if (sound()) pop();
    const today = (reelsDaily(load())[todayStr()]?.c ?? 0);
    if (today === goal) setFx({ goalDone: Date.now(), confetti: reduced() ? undefined : Date.now() });
    else if (today % 25 === 0) setFx({ confetti: reduced() ? undefined : Date.now() });
    const lvl = levelOf(xpOf(c.subject, load()));
    if (lvl > beforeLvl) setFx((x) => ({ ...x, level: `${man?.subjects.find((x2) => x2[0] === c.subject)?.[1] ?? c.subject} · level ${lvl}` }));
    if (!S.current.healthyShown && today >= 100 && ls.get('prepos:reels:healthy') === '1') {
      S.current.healthyShown = true;
      setItems((list) => [...list.slice(0, cur + 1), { k: 'healthy' }, ...list.slice(cur + 1)]);
    }
    setToast({ msg: `Covered ✓ +${gain} XP`, undo: () => { restoreCard(id, prev); logReel(c.topic, 'c', -1); s.acted.delete(id); s.combo = wasCombo; s.cov--; s.xp -= gain; setToast(null); } });
  }
  function remind(id: string) {
    const c = byId.get(id); if (!c) return;
    const s = S.current;
    if (s.acted.get(id) === 'r') return;
    const prev = getCard(id), wasCombo = s.combo;
    rateCard(id, 'wrong'); logReel(c.topic, 'r');
    s.acted.set(id, 'r'); s.combo = 0; s.rem++;
    const at = items.findIndex((x) => x.k === 'card' && x.id === id) + remindGap() + 1;
    s.queue.push({ id, at });
    setToast({ msg: 'Back in ~10 reels · added to your revision pile', undo: () => { restoreCard(id, prev); logReel(c.topic, 'r', -1); s.acted.delete(id); s.combo = wasCombo; s.rem--; s.queue = s.queue.filter((q) => q.id !== id); setToast(null); } });
  }
  function star(id: string) {
    const on = !isStarred(id);
    setStar(id, on);
    setToast({ msg: on ? 'Saved ★ — counts as P0' : 'Removed from saved', undo: () => { setStar(id, !on); setToast(null); } });
  }
  async function share(c: RCard) {
    const text = `${c.front}\n\n— Prep OS · ${c.title}`;
    try { if ((navigator as any).share) { await (navigator as any).share({ title: c.title, text }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(text); setToast({ msg: 'Question copied' }); } catch { setToast({ msg: 'Copy not available' }); }
  }
  function hide(id: string) { setHidden(id, true); setToast({ msg: 'Hidden from reels', undo: () => { setHidden(id, false); setToast(null); } }); go(1); }
  const applyFilters = (nf: Filters) => {
    setF(nf); ls.set(LS_F, JSON.stringify({ ...nf, topic: '' }));
    const s = S.current;
    const keep = items.slice(0, cur + 1);
    s.queue = []; s.exclude = new Set(keep.filter((x) => x.k === 'card').map((x: any) => x.id));
    setItems(generate(keep, 7, nf));
    if (nf.saved !== f.saved || nf.topic !== f.topic) history.replaceState(null, '', href('/reels/'));
  };
  const reshuffle = () => {
    const s = S.current; s.exclude = new Set(); s.recent = []; s.queue = [];
    setItems(generate([], 8, f)); setCur(0); setExpanded(new Set());
    requestAnimationFrame(() => feed.current?.scrollTo({ top: 0 }));
    setToast({ msg: 'Fresh mix ↻' });
  };

  // ---------- desktop wheel / trackpad: one notch = one reel (unless scrolling inside an expanded answer)
  const wheelLock = useRef(0);
  useEffect(() => {
    const el = feed.current; if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const cap = (e.target as HTMLElement).closest('.rl-cap.is-open') as HTMLElement | null;
      if (cap && cap.scrollHeight > cap.clientHeight && !((e.deltaY > 0 && cap.scrollTop + cap.clientHeight >= cap.scrollHeight - 1) || (e.deltaY < 0 && cap.scrollTop <= 0))) return;
      if (Math.abs(e.deltaY) < 4 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      const now = Date.now();
      if (now - wheelLock.current < 450) return;
      wheelLock.current = now;
      const i = Math.round(el.scrollTop / Math.max(1, el.clientHeight)) + (e.deltaY > 0 ? 1 : -1);
      el.scrollTo({ top: Math.max(0, i) * el.clientHeight, behavior: reduced() ? 'auto' : 'smooth' });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [items.length > 0]);

  // ---------- keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
      const it = items[cur]; const id = it?.k === 'card' ? it.id : '';
      const k = e.key;
      if (k === 'j' || k === 'ArrowDown') { e.preventDefault(); go(1); }
      else if (k === 'k' || k === 'ArrowUp') { e.preventDefault(); go(-1); }
      else if (k === 'd' && id) covered(id);
      else if (k === 'r' && id) remind(id);
      else if (k === 's' && id) { const c = byId.get(id); if (c) location.href = sourceUrl(c); }
      else if (k === 'u' && toast?.undo) toast.undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [items, cur, toast, byId]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (!fx.level) return; const t = setTimeout(() => setFx((x) => ({ ...x, level: undefined })), 2600); return () => clearTimeout(t); }, [fx.level]);

  // ---------- pull to refresh (first reel, drag down)
  const pullRef = useRef({ y0: -1 });
  const onTouchStart = (e: TouchEvent) => { pullRef.current.y0 = feed.current && feed.current.scrollTop <= 0 ? e.touches[0].clientY : -1; };
  const onTouchMove = (e: TouchEvent) => { if (pullRef.current.y0 < 0) return; const d = e.touches[0].clientY - pullRef.current.y0; setPull(Math.max(0, Math.min(110, d))); };
  const onTouchEnd = () => { if (pull > 80) reshuffle(); setPull(0); pullRef.current.y0 = -1; };

  // ---------- stories strip data
  const subjects = man?.subjects ?? [];
  const topicSubject = useMemo(() => new Map((man?.topics ?? []).map((t) => [t[0], t[1]])), [man]);
  const cov = useMemo(() => {
    const m = new Map<string, { known: number; due: number }>();
    for (const [id, c] of Object.entries(st.cards ?? {})) {
      const sub = topicSubject.get(id.slice(0, id.indexOf('#'))); if (!sub) continue;
      const e = m.get(sub) ?? { known: 0, due: 0 };
      if (c.s === 'k') e.known++; if (c.s === 'r' && c.n <= Date.now()) e.due++;
      m.set(sub, e);
    }
    return m;
  }, [st, topicSubject]);

  const curItem = items[cur];
  const resumeNow = () => {
    const r = resume; setResume(null);
    if (!r) return;
    const ok = r.items.filter((it: Item) => it.k !== 'card' || byId.has(it.id));
    S.current.exclude = new Set(ok.filter((x: Item) => x.k === 'card').map((x: any) => x.id));
    setItems(ok); setCur(Math.min(r.cur, ok.length - 1));
    requestAnimationFrame(() => { const el = feed.current; if (el) el.scrollTop = Math.min(r.cur, ok.length - 1) * el.clientHeight; });
  };

  return (
    <div class="rl-shell">
      <div class="rl-col">
        {/* top overlay: stories + goal ring + combo + menu */}
        <div class="rl-top">
          <div class="rl-stories" role="toolbar" aria-label="Filter by subject">
            <button type="button" class={`rl-story${!f.subject ? ' is-on' : ''}`} onClick={() => applyFilters({ ...f, subject: '', topic: '' })} aria-pressed={!f.subject}>
              <span class="rl-story__c" style="--p:100;--h:260"><span>All</span></span><span class="rl-story__l">For you</span>
            </button>
            {subjects.map(([id, label, hue, glyph, counts]) => {
              const total = Object.entries(counts).filter(([k]) => k !== 'p0').reduce((n, [, v]) => n + v, 0);
              const c = cov.get(id); const pct = total ? Math.round(((c?.known ?? 0) / total) * 100) : 0;
              return (
                <button type="button" class={`rl-story${f.subject === id ? ' is-on' : ''}${c?.due ? ' has-due' : ''}`} aria-pressed={f.subject === id} onClick={() => applyFilters({ ...f, subject: f.subject === id ? '' : id, topic: '' })}
                  title={`${label}: ${pct}% covered${c?.due ? ` · ${c.due} to revisit` : ''}`}>
                  <span class="rl-story__c" style={`--p:${pct};--h:${hue}`}><span>{glyph}</span></span>
                  <span class="rl-story__l">{label.replace(/ — .*| & .*/, '')}</span>
                </button>
              );
            })}
          </div>
          <div class="rl-topright">
            <a class="rl-goal" href={href('/reels/stats/')} aria-label={`Daily goal: ${daily.c} of ${goal} covered today. Open coverage stats.`} style={`--g:${Math.min(100, (daily.c / goal) * 100)}`}>
              <span>{daily.c >= goal ? '✓' : daily.c}</span>
            </a>
            <button type="button" class="rl-menu-btn" aria-label="Reels menu" onClick={() => setSheet(true)}>☰</button>
          </div>
        </div>
        {S.current.combo >= 3 && <div class="rl-combo" aria-live="polite">🔥 {S.current.combo} in a row</div>}
        {(f.p0 || f.remind || f.fresh || f.saved || f.topic) && (
          <div class="rl-active">
            {f.topic && <span>Topic: {man?.topics.find((t) => t[0] === f.topic)?.[4] ?? f.topic}</span>}{f.p0 && <span>P0 only</span>}{f.remind && <span>Remind pile</span>}{f.fresh && <span>New only</span>}{f.saved && <span>Saved</span>}
            <button type="button" onClick={() => applyFilters({ ...NOF, subject: f.subject })}>✕ clear</button>
          </div>
        )}
        {resume && <button type="button" class="rl-resume" onClick={resumeNow}>↩ Continue where you left off <small>(reel {resume.cur + 1})</small><span onClick={(e) => { e.stopPropagation(); setResume(null); }} aria-label="Dismiss">✕</span></button>}
        {pull > 0 && <div class="rl-pull" style={`--d:${pull}`}>{pull > 80 ? 'Release to reshuffle ↻' : 'Pull to reshuffle'}</div>}

        <div class="rl-feed" ref={feed} onScroll={onScroll} onTouchStart={onTouchStart as any} onTouchMove={onTouchMove as any} onTouchEnd={onTouchEnd} tabIndex={0} aria-label="Reels feed. j / k or arrow keys to move, d covered, r remind me, s source, u undo.">
          {items.length === 0 && (
            <section class="rl-slot"><div class="rl-reel rl-skel" aria-busy="true"><div class="rl-skel__a" /><div class="rl-skel__q" /><div class="rl-skel__l" /><div class="rl-skel__l" /><div class="rl-skel__l s" />{!loading && <p class="rl-empty">Nothing matches these filters. <button type="button" onClick={() => applyFilters(NOF)}>Show everything</button></p>}</div></section>
          )}
          {items.map((it, i) => (
            <section class="rl-slot" key={i} data-i={i} aria-hidden={i !== cur}>
              {Math.abs(i - cur) <= 3 && (it.k === 'card' ? (
                <Reel c={byId.get(it.id)!} boss={!!it.boss} st={st} active={i === cur} acted={S.current.acted.get(it.id)}
                  expanded={expanded.has(it.id)} onExpand={() => setExpanded((s) => new Set([...s, it.id]))}
                  onCover={covered} onRemind={remind} onStar={star} onShare={share} onHide={hide} subjectHue={subjects.find((x) => x[0] === byId.get(it.id)?.subject)?.[2] ?? 220}
                  glyph={subjects.find((x) => x[0] === byId.get(it.id)?.subject)?.[3] ?? '?'} />
              ) : it.k === 'summary' ? (
                <Summary s={S.current} daily={daily} goal={goal} st={st} onNext={() => go(1)} />
              ) : (
                <div class="rl-reel rl-card-msg"><div><h2>You’ve covered 100 today 🌿</h2><p>That’s a great session. Keep going, or take a break and come back later — your streak is safe.</p>
                  <div class="rl-row"><button type="button" class="rl-cta" onClick={() => go(1)}>Keep going</button><a class="rl-cta ghost" href={href('/')}>Take a break</a></div></div></div>
              ))}
            </section>
          ))}
        </div>

        {burst && <span key={burst.k} class="rl-burst" style={`left:${burst.x}px;top:${burst.y}px`} aria-hidden="true">✓</span>}
        {fx.confetti && <Confetti k={fx.confetti} />}
        {fx.goalDone && Date.now() - fx.goalDone < 4000 && <div class="rl-goaldone" role="status">Daily goal done 🎯 {goal} covered</div>}
        {fx.level && <div class="rl-level" role="status">⬆ {fx.level}</div>}
        {toast && <div class="rl-toast" role="status">{toast.msg}{toast.undo && <button type="button" onClick={toast.undo}>Undo</button>}</div>}
        {install && (
          <div class="rl-install">
            {install === 'ios' ? <span>Install Reels: tap <b>Share</b> → <b>Add to Home Screen</b></span>
              : <span>Install Prep OS Reels on your home screen <button type="button" onClick={async () => { try { await S.current.installEvt?.prompt(); } catch { /* */ } setInstall(''); }}>Install</button></span>}
            <button type="button" aria-label="Dismiss install hint" onClick={() => { ls.set('prepos:reels:install', 'no'); setInstall(''); }}>✕</button>
          </div>
        )}
        {sheet && <Sheet f={f} goal={goal} onClose={() => setSheet(false)} onApply={(nf) => { applyFilters(nf); setSheet(false); }} onShuffle={() => { reshuffle(); setSheet(false); }} />}
        <span class="sr-only" aria-live="polite">{curItem?.k === 'card' ? `Reel ${cur + 1}: ${byId.get(curItem.id)?.front ?? ''}` : ''}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- one reel
function Reel({ c, boss, st, active, acted, expanded, onExpand, onCover, onRemind, onStar, onShare, onHide, subjectHue, glyph }: {
  c: RCard; boss: boolean; st: Store; active: boolean; acted?: 'c' | 'r'; expanded: boolean; onExpand: () => void; onCover: (id: string, pt?: { x: number; y: number }) => void;
  onRemind: (id: string) => void; onStar: (id: string) => void; onShare: (c: RCard) => void; onHide: (id: string) => void; subjectHue: number; glyph: string;
}) {
  const tap = useRef({ t: 0, x: 0, y: 0, down: 0, dx: 0, dy: 0 });
  const capRef = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState(false);
  const [more, setMore] = useState(false);
  const mine = c.type === 'q' ? getEntry(editKey(c.topic, `q:${c.id.split('#q:')[1]}`), st) : undefined;
  const html = useMemo(() => highlightKw(renderUserMd(mine?.md && mine.use ? mine.md : c.back), mine?.md && mine.use ? 0 : c.kw), [c.id, mine?.md]);
  const rem = reminderOf(st.notes, cardRemKey(c));
  const state = st.cards?.[c.id] as CardState | undefined;
  const p0 = !!c.p0 || !!st.p0s?.[c.id]?.v;
  const known = state?.s === 'k', rev = state?.s === 'r';
  useEffect(() => {
    const el = capRef.current; if (!el) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 8);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el); window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [c.id]);

  // double-tap (≤ 300 ms, ≤ 40 px) anywhere on the reel except controls → covered, burst at the tap point
  const down = (e: PointerEvent) => { tap.current.down = Date.now(); tap.current.dx = e.clientX; tap.current.dy = e.clientY; };
  const up = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a, .rl-rail, .rl-more, input, summary')) return;
    if (Date.now() - tap.current.down > 280 || Math.hypot(e.clientX - tap.current.dx, e.clientY - tap.current.dy) > 12) return; // not a tap (scroll / long press)
    const now = Date.now(), t = tap.current;
    if (now - t.t <= 300 && Math.hypot(e.clientX - t.x, e.clientY - t.y) <= 40) { t.t = 0; onCover(c.id, { x: e.clientX, y: e.clientY }); }
    else { t.t = now; t.x = e.clientX; t.y = e.clientY; }
  };
  return (
    <article class={`rl-reel${boss ? ' is-boss' : ''}${acted === 'c' ? ' is-covered' : ''}`} style={`--h:${subjectHue}`} onPointerDown={down} onPointerUp={up} onDblClick={(e) => e.preventDefault()} data-card-id={c.id}>
      <header class="rl-head">
        <span class="rl-ava" aria-hidden="true">{glyph}</span>
        <div class="rl-who">
          <div class="rl-user">{c.title}{p0 && <span class="rl-tick" title={c.p0 === 1 ? 'P0 — marked in the source' : c.p0 === 2 ? 'P0 — must-know rule' : 'P0 — saved by you'}>P0</span>}{boss && <span class="rl-boss">BOSS</span>}</div>
          <div class="rl-sub">{c.group || c.subject} · {(TYPES as any)[c.type]}{known ? ' · covered' : rev ? ' · revisit' : ''}</div>
        </div>
      </header>
      <div class="rl-body">
        <h2 class="rl-q" dangerouslySetInnerHTML={{ __html: renderUserMd(c.front).replace(/^<p>|<\/p>\s*$/g, '') }} />
        {rem && <p class="rem-show rl-rem"><span class="rem-show__k">💡 My reminder:</span>{rem}</p>}
        <div class={`rl-cap${expanded ? ' is-open' : long ? ' is-clamped' : ''}`} ref={capRef}>
          {mine?.md && mine.use && <span class="rl-mine">My version</span>}
          <div class="rl-a" dangerouslySetInnerHTML={{ __html: html }} />
          {c.hook && <p class="rl-hook">💡 {c.hook}</p>}
          {c.fu.length > 0 && <p class="rl-fu">↳ Follow-up: {c.fu[0]}</p>}
          {c.ex && (
            <section class="rl-lesson" aria-label={`From the lesson: ${c.ex[0]}`}>
              <p class="rl-lesson__k">From the lesson · {c.ex[0]}</p>
              <div class="rl-a rl-lesson__a" dangerouslySetInnerHTML={{ __html: renderUserMd(c.ex[2]) }} />
              <a class="rl-lesson__go" href={`${learnUrl(c.subject, c.slug)}#${c.ex[1]}`}>Read the full section →</a>
            </section>
          )}
        </div>
        {long && !expanded && <button type="button" class="rl-more" onClick={onExpand}>… more</button>}
      </div>
      <nav class="rl-rail" aria-label="Reel actions">
        <button type="button" class={`rl-act ok${acted === 'c' || known ? ' on' : ''}`} onClick={() => onCover(c.id)} aria-label="Covered (double-tap)"><span>✓</span><small>{acted === 'c' ? 'Got it' : 'Covered'}</small></button>
        <button type="button" class={`rl-act re${acted === 'r' || rev ? ' on' : ''}`} onClick={() => onRemind(c.id)} aria-label="Remind me again"><span>↻</span><small>Remind</small></button>
        <a class="rl-act" href={sourceUrl(c)} aria-label="Open the source material"><span>📖</span><small>Source</small></a>
        <button type="button" class={`rl-act st${st.p0s?.[c.id]?.v ? ' on' : ''}`} onClick={() => onStar(c.id)} aria-label={st.p0s?.[c.id]?.v ? 'Unsave' : 'Save as P0'}><span>★</span><small>Save</small></button>
        <button type="button" class="rl-act" onClick={() => onShare(c)} aria-label="Share or copy the question"><span>↗</span><small>Share</small></button>
        <button type="button" class="rl-act" onClick={() => setMore(!more)} aria-label="More" aria-expanded={more}><span>⋯</span></button>
        {more && <div class="rl-moremenu"><button type="button" onClick={() => { setMore(false); onHide(c.id); }}>Hide this card</button><a href={href(`/reels/?topic=${encodeURIComponent(c.topic)}`)}>More from this topic</a></div>}
      </nav>
    </article>
  );
}

function Summary({ s, daily, goal, st, onNext }: { s: any; daily: { c: number }; goal: number; st: Store; onNext: () => void }) {
  const sk = streak(st);
  return (
    <div class="rl-reel rl-card-msg rl-summary">
      <div>
        <p class="rl-k">Session check-in</p>
        <h2>{s.cov} covered · {s.rem} to revisit · +{s.xp} XP</h2>
        <div class="rl-ringrow">
          <span class="rl-bigring" style={`--g:${Math.min(100, (daily.c / goal) * 100)}`}><b>{daily.c}</b><small>/ {goal} today</small></span>
          <div>
            <p>{sk.studiedToday ? <>🔥 Streak safe — <b>{sk.current}</b> day{sk.current === 1 ? '' : 's'}</> : <>Cover 1 reel to keep your <b>{sk.current}</b>-day streak</>}</p>
            {daily.c >= goal ? <p>🎯 Today’s goal is done — every extra reel is bonus XP.</p> : <p>{goal - daily.c} more to hit today’s goal.</p>}
            {s.rem > 0 && <p>↻ The cards you flagged come back in a few reels.</p>}
          </div>
        </div>
        <button type="button" class="rl-cta" onClick={onNext}>Keep scrolling ↓</button>
      </div>
    </div>
  );
}

function Confetti({ k }: { k: number }) {
  const bits = useMemo(() => Array.from({ length: 28 }, (_, i) => ({ l: Math.random() * 100, d: Math.random() * 0.4, h: (i * 47) % 360, r: Math.random() * 360 })), [k]);
  return <div class="rl-confetti" aria-hidden="true">{bits.map((b) => <i style={`left:${b.l}%;animation-delay:${b.d}s;background:hsl(${b.h} 85% 60%);transform:rotate(${b.r}deg)`} />)}</div>;
}

function Sheet({ f, goal, onClose, onApply, onShuffle }: { f: Filters; goal: number; onClose: () => void; onApply: (f: Filters) => void; onShuffle: () => void }) {
  const [x, setX] = useState(f);
  const [snd, setSnd] = useState(ls.get('prepos:reels:sound') === '1');
  const [hl, setHl] = useState(ls.get('prepos:reels:healthy') === '1');
  const [g, setG] = useState(goal);
  const chip = (k: keyof Filters, label: string) => <button type="button" class="rl-chip" aria-pressed={!!x[k]} onClick={() => setX({ ...x, [k]: !x[k] } as Filters)}>{label}</button>;
  return (
    <div class="rl-sheet-bg" onClick={onClose}>
      <div class="rl-sheet" role="dialog" aria-label="Reels settings" onClick={(e) => e.stopPropagation()}>
        <div class="rl-sheet__grab" aria-hidden="true" />
        <h3>Show me</h3>
        <div class="rl-row">{chip('p0', 'P0 only')}{chip('remind', 'Remind pile')}{chip('fresh', 'New only')}{chip('saved', 'Saved ★')}</div>
        <h3>Feel</h3>
        <label class="rl-sw"><input type="checkbox" checked={snd} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; setSnd(v); ls.set('prepos:reels:sound', v ? '1' : '0'); }} /> Sound on double-tap</label>
        <label class="rl-sw"><input type="checkbox" checked={hl} onChange={(e) => { const v = (e.target as HTMLInputElement).checked; setHl(v); ls.set('prepos:reels:healthy', v ? '1' : '0'); }} /> Gentle break reminder at 100 a day</label>
        <label class="rl-sw">Daily goal <input type="number" min="5" max="500" value={g} onChange={(e) => { const v = Number((e.target as HTMLInputElement).value) || 30; setG(v); setReelsGoal(v); }} /></label>
        <div class="rl-row" style="margin-top:12px">
          <button type="button" class="rl-cta" onClick={() => onApply(x)}>Apply</button>
          <button type="button" class="rl-cta ghost" onClick={onShuffle}>↻ Reshuffle</button>
        </div>
        <div class="rl-links"><a href={href('/reels/stats/')}>Coverage dashboard →</a><a href={href('/reels/?view=saved')}>Saved ★</a><a href={href('/shuffle/?view=pile')}>Revision pile</a></div>
      </div>
    </div>
  );
}
