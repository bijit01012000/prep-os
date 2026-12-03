/** @jsxImportSource preact */
// /shuffle/ — random flashcards. Swipe LEFT = don't remember (→ revision pile), RIGHT = remembered, UP = skip.
// Scheduling + drawing live in src/lib/cards.js (unit-tested); state is the synced `cards` map in prepos:v1.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { load, subscribe, getCard, rateCard, restoreCard, markCardKnownManually, getEntry, editKey, cardsReviewedToday, type CardState } from '../lib/progress';
import { drawCard, requeueGap, TYPES } from '../lib/cards.js';
import { renderUserMd, highlightKw } from '../lib/md-client';
import { reminderOf, cardRemKey } from '../lib/reminders.js';
import { href, learnUrl } from '../lib/url';
import './shuffle.css';

// ---------------------------------------------------------------- data
interface Card { id: string; type: string; topic: string; anchor?: string; subject: string; front: string; back: string; fu: string[]; hook: string; kw: string[]; title: string; slug: string; group: string; ex: [string, string, string] | null }
interface Manifest { subjects: [string, string, number, string, Record<string, number>][]; topics: [string, string][] }
interface Filters { subjects: string[]; types: string[]; revisionOnly: boolean; includeMastered: boolean; n: number }
const ALL_TYPES = ['q', 'rq', 'x', 'd'];
const DEFAULTS: Filters = { subjects: [], types: ALL_TYPES, revisionOnly: false, includeMastered: false, n: 10 };
const FKEY = 'prepos:shuffle:filters';

async function fetchJson(url: string): Promise<any> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    try { const c = await caches.open('prepos-cards-v1'); void c.put(url, r.clone()); } catch { /* no Cache API */ }
    return await r.json();
  } catch (e) {
    try { const m = await caches.match(url); if (m) return await m.json(); } catch { /* ignore */ }
    throw e;
  }
}
let manifestP: Promise<Manifest> | undefined;
const loadManifest = () => (manifestP ??= fetchJson(href('/cards/manifest.json')));
const subjP = new Map<string, Promise<Card[]>>();
function loadSubject(id: string): Promise<Card[]> {
  if (!subjP.has(id)) {
    subjP.set(id, fetchJson(href(`/cards/${id}.json`)).then((d) =>
      d.c.map((c: any[]) => {
        const m = d.t[c[2]] ?? ['', '', ''];
        return { id: c[0], type: c[1], topic: c[2], subject: id, front: c[3], back: c[4], fu: c[5] || [], hook: c[6] || '', kw: c[7] || [], ex: c[10] || null, anchor: c[9] || '', title: m[0], slug: m[1], group: m[2] } as Card;
      })).catch((e) => { subjP.delete(id); throw e; }));
  }
  return subjP.get(id)!;
}

const readFilters = (): Filters => {
  let f = { ...DEFAULTS };
  try { f = { ...f, ...JSON.parse(localStorage.getItem(FKEY) || '{}') }; } catch { /* ignore */ }
  return f;
};

/** URL overrides: ?subjects=a,b&mode=revision&n=10&types=q,x&mastered=1  (&view=pile). `deep` = start immediately. */
function fromUrl(base: Filters): { f: Filters; deep: boolean; view: string } {
  const p = new URLSearchParams(location.search);
  const f = { ...base };
  let deep = false;
  if (p.get('subjects')) { f.subjects = p.get('subjects')!.split(',').filter(Boolean); deep = true; }
  if (p.get('types')) { f.types = p.get('types')!.split(',').filter((t) => ALL_TYPES.includes(t)); deep = true; }
  if (p.get('mode') === 'revision') { f.revisionOnly = true; deep = true; }
  if (p.get('mastered') === '1') f.includeMastered = true;
  if (p.get('n')) { f.n = Math.max(0, Number(p.get('n')) || 0); deep = true; }
  return { f, deep, view: p.get('view') || '' };
}

// ---------------------------------------------------------------- session
interface Entry { card: Card; prev: CardState | undefined; action: 'left' | 'right' | 'up'; queue: { id: string; at: number }[]; pos: number; last?: string; nextId?: string; stats: Stats }
interface Stats { right: number; wrong: number; skip: number; newRev: string[]; wrongIds: string[] }
interface Session { pool: Card[]; byId: Map<string, Card>; queue: { id: string; at: number }[]; seen: Set<string>; pos: number; limit: number; last?: string; current: Card | null; stats: Stats; history: Entry[]; f: Filters; ids?: string[] }

const newStats = (): Stats => ({ right: 0, wrong: 0, skip: 0, newRev: [], wrongIds: [] });

function pickNext(S: Session): Card | null {
  if (S.limit > 0 && S.pos >= S.limit) return null;
  const nextPos = S.pos + 1;
  const due = S.queue.filter((e) => e.at <= nextPos).sort((a, b) => a.at - b.at)[0];
  const take = (id: string) => { S.queue = S.queue.filter((e) => e.id !== id); return S.byId.get(id) ?? null; };
  if (due && due.id !== S.last) return take(due.id);
  const states = load().cards;
  const c = drawCard({ cards: S.pool, states, now: Date.now(), exclude: S.seen, lastId: S.last, includeMastered: S.f.includeMastered || !!S.ids, revisionOnly: S.f.revisionOnly && !S.ids });
  if (c) return S.byId.get(c.id) ?? null;
  const left = S.queue.find((e) => e.id !== S.last) ?? S.queue[0]; // pool exhausted: finish outstanding revision cards
  return left ? take(left.id) : null;
}

// ---------------------------------------------------------------- app
export default function ShuffleApp() {
  const [view, setView] = useState<'setup' | 'play' | 'end' | 'pile'>('setup');
  const [man, setMan] = useState<Manifest | null>(null);
  const [err, setErr] = useState('');
  const [f, setF] = useState<Filters>(DEFAULTS);
  const [msg, setMsg] = useState('');
  const [, force] = useState(0);
  const S = useRef<Session | null>(null);
  const [store, setStore] = useState(() => (typeof window === 'undefined' ? null : load()));
  const bump = () => force((n) => n + 1);

  useEffect(() => {
    const base = readFilters();
    const u = fromUrl(base);
    setF(u.f);
    setStore(load());
    loadManifest().then((m) => {
      setMan(m);
      if (u.view === 'pile') setView('pile');
      else if (u.deep) void start(u.f, m);
    }).catch(() => setErr('Could not load cards (offline and not cached yet). Open this page once online.'));
    return subscribe(setStore);
  }, []);

  const saveF = (n: Filters) => { setF(n); try { localStorage.setItem(FKEY, JSON.stringify(n)); } catch { /* ignore */ } };

  async function start(filters: Filters, m: Manifest | null = man, ids?: string[]) {
    if (!m) return;
    setMsg('');
    const subs = ids ? [...new Set(ids.map((id) => m.topics.find((t) => t[0] === id.split('#')[0])?.[1]).filter(Boolean) as string[])]
      : (filters.subjects.length ? filters.subjects : m.subjects.map((s) => s[0])).filter((id) => m.subjects.some((s) => s[0] === id));
    let pool: Card[] = [];
    try { pool = (await Promise.all(subs.map(loadSubject))).flat(); } catch { setErr('Could not load cards (offline?).'); return; }
    if (ids) { const set = new Set(ids); pool = pool.filter((c) => set.has(c.id)); }
    else pool = pool.filter((c) => filters.types.includes(c.type));
    const sess: Session = { pool, byId: new Map(pool.map((c) => [c.id, c])), queue: [], seen: new Set(), pos: 0, limit: ids ? 0 : filters.n, current: null, stats: newStats(), history: [], f: filters, ids };
    const first = pickNext(sess);
    if (!first) {
      S.current = null;
      setMsg(filters.revisionOnly || ids ? 'Your revision pile is empty — nothing to practise right now.' : 'No cards match these filters (or everything is mastered — try “Include mastered”).');
      setView('setup'); return;
    }
    sess.current = first; sess.pos = 1; sess.seen.add(first.id);
    S.current = sess;
    setView('play'); bump();
  }
  const sessionNow = S.current;

  // ---------- views
  if (err) return <p class="sh-msg" role="alert">{err}</p>;
  if (!man) return <p class="sh-msg" role="status">Loading cards…</p>;
  if (view === 'pile') return <Pile man={man} onBack={() => { history.replaceState(null, '', href('/shuffle/')); setView('setup'); }} onPractice={(ids) => void start(f, man, ids)} store={store} />;
  if (view === 'play' && sessionNow?.current) return <Play S={sessionNow} bump={bump} onEnd={() => setView('end')} onSetup={() => setView('setup')} />;
  if (view === 'end' && sessionNow) return <End S={sessionNow} onAgain={() => void start(sessionNow.f, man, sessionNow.ids)} onWrong={() => void start(sessionNow.f, man, sessionNow.stats.wrongIds)} onSetup={() => setView('setup')} />;
  return <Setup man={man} f={f} setF={saveF} msg={msg} store={store} onStart={() => void start(f)} onPile={() => setView('pile')} />;
}

// ---------------------------------------------------------------- setup
function Setup({ man, f, setF, msg, store, onStart, onPile }: { man: Manifest; f: Filters; setF: (f: Filters) => void; msg: string; store: any; onStart: () => void; onPile: () => void }) {
  const pile = Object.values(store?.cards ?? {}).filter((c: any) => c.s === 'r').length;
  const today = store ? cardsReviewedToday(store) : 0;
  const count = (s: [string, string, number, string, Record<string, number>]) => f.types.reduce((n, t) => n + (s[4][t] ?? 0), 0);
  const total = man.subjects.filter((s) => !f.subjects.length || f.subjects.includes(s[0])).reduce((n, s) => n + count(s), 0);
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div class="sh-setup">
      <section class="sh-hero">
        <h2>Random cards</h2>
        <p>A random question from a random topic. Swipe <b>left</b> if you don’t remember (it goes to your revision pile), <b>right</b> if you do, <b>up</b> to skip.</p>
        <div class="sh-hero__row">
          <button type="button" class="btn btn--primary sh-start" onClick={onStart}>Start · {f.n ? `${f.n} cards` : 'endless'}</button>
          <button type="button" class="btn" onClick={onPile}>Revision pile · {pile}</button>
        </div>
        <p class="sh-sub">{today} card{today === 1 ? '' : 's'} reviewed today · {total.toLocaleString()} cards in this selection</p>
        {msg && <p class="sh-warn" role="status">{msg}</p>}
      </section>

      <section class="sh-sheet" aria-label="Filters">
        <div class="sh-f"><span class="sh-f__l">Length</span>
          <div class="sh-chips" role="group" aria-label="Session length">
            {[10, 25, 0].map((n) => <button type="button" class="pl-chipbtn" aria-pressed={f.n === n} onClick={() => setF({ ...f, n })}>{n ? n : 'Endless'}</button>)}
          </div>
        </div>
        <div class="sh-f"><span class="sh-f__l">Card types</span>
          <div class="sh-chips" role="group" aria-label="Card types">
            {ALL_TYPES.map((t) => <button type="button" class="pl-chipbtn" aria-pressed={f.types.includes(t)} onClick={() => { const n = toggle(f.types, t); setF({ ...f, types: n.length ? n : ALL_TYPES }); }}>{(TYPES as any)[t]}</button>)}
          </div>
        </div>
        <div class="sh-f"><span class="sh-f__l">Mode</span>
          <div class="sh-chips">
            <button type="button" class="pl-chipbtn" aria-pressed={f.revisionOnly} onClick={() => setF({ ...f, revisionOnly: !f.revisionOnly })}>Revision pile only</button>
            <button type="button" class="pl-chipbtn" aria-pressed={f.includeMastered} onClick={() => setF({ ...f, includeMastered: !f.includeMastered })}>Include mastered</button>
          </div>
        </div>
        <div class="sh-f"><span class="sh-f__l">Subjects <button type="button" class="sh-link" onClick={() => setF({ ...f, subjects: [] })}>All</button></span>
          <div class="sh-chips" role="group" aria-label="Subjects">
            {man.subjects.map((s) => (
              <button type="button" class="pl-chipbtn" aria-pressed={f.subjects.includes(s[0])} onClick={() => setF({ ...f, subjects: toggle(f.subjects, s[0]) })}>
                {s[1].replace(/ — .*/, '')} <span class="sh-n">{count(s)}</span>
              </button>
            ))}
          </div>
          <span class="sh-sub">{f.subjects.length ? `${f.subjects.length} selected` : 'None selected = all subjects'}</span>
        </div>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- play
function Play({ S, bump, onEnd, onSetup }: { S: Session; bump: () => void; onEnd: () => void; onSetup: () => void }) {
  const [flipped, setFlipped] = useState(false);
  const [fuShown, setFuShown] = useState(0);
  const [live, setLive] = useState('');
  const api = useRef<{ fling: (d: 'left' | 'right' | 'up') => void } | null>(null);
  const card = S.current!;
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => { setFlipped(false); setFuShown(0); setLive(`Card ${S.pos}${S.limit ? ` of ${S.limit}` : ''}. ${card.front}`); }, [card.id, S.pos]);

  const act = (a: 'left' | 'right' | 'up') => {
    const c = S.current!;
    const prev = getCard(c.id);
    const entry: Entry = { card: c, prev, action: a, queue: S.queue.map((e) => ({ ...e })), pos: S.pos, last: S.last, stats: JSON.parse(JSON.stringify(S.stats)) };
    let said = '';
    if (a === 'up') { S.stats.skip++; said = 'Skipped'; }
    else {
      const ns = rateCard(c.id, a === 'right' ? 'right' : 'wrong');
      if (a === 'left') {
        S.stats.wrong++; if (!S.stats.wrongIds.includes(c.id)) S.stats.wrongIds.push(c.id);
        if (prev?.s !== 'r' && !S.stats.newRev.includes(c.id)) S.stats.newRev.push(c.id);
        S.queue.push({ id: c.id, at: S.pos + requeueGap() + 1 });
        said = 'Moved to revision';
      } else {
        S.stats.right++;
        if (ns.s === 'r') { S.queue.push({ id: c.id, at: S.pos + requeueGap() + 1 }); said = 'Remembered — one more right answer to graduate'; }
        else said = 'Remembered';
      }
    }
    S.last = c.id;
    const next = pickNext(S);
    entry.nextId = next?.id;
    S.history.push(entry);
    setLive(said);
    if (!next) { S.current = null; onEnd(); return; }
    S.pos += 1; S.current = next; S.seen.add(next.id);
    bump();
  };

  const undo = () => {
    const e = S.history.pop();
    if (!e) return;
    if (e.action !== 'up') restoreCard(e.card.id, e.prev);
    if (e.nextId) S.seen.delete(e.nextId);
    S.queue = e.queue; S.pos = e.pos; S.last = e.last; S.stats = e.stats; S.current = e.card;
    setLive('Undone'); bump();
  };

  // keyboard
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      if ((ev.target as HTMLElement).closest('input, textarea, select')) return;
      const k = ev.key;
      if (k === 'ArrowLeft') { ev.preventDefault(); api.current?.fling('left'); }
      else if (k === 'ArrowRight') { ev.preventDefault(); api.current?.fling('right'); }
      else if (k === 'ArrowUp') { ev.preventDefault(); api.current?.fling('up'); }
      else if (k === ' ' && !(ev.target as HTMLElement).closest('button, a')) { ev.preventDefault(); setFlipped((v) => !v); }
      else if (k === 'u' || k === 'U') { ev.preventDefault(); undo(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [card.id]);

  const st = getCard(card.id);
  const mine = card.type === 'q' ? getEntry(editKey(card.topic, `q:${card.id.split('#q:')[1]}`)) : undefined;
  const [showOrig, setShowOrig] = useState(false);
  useEffect(() => setShowOrig(false), [card.id]);
  const useMine = !!mine?.md && mine.use && !showOrig;
  const frontHtml = useMemo(() => renderUserMd(card.front), [card.id]);
  const backHtml = useMemo(() => highlightKw(renderUserMd(useMine ? mine!.md : card.back), useMine ? 0 : card.kw), [card.id, useMine]);
  const rem = reminderOf(load().notes, cardRemKey(card));
  const stateLabel = st?.s === 'r' ? 'Revision' : st?.s === 'k' ? `Known · box ${st.b}` : 'New';

  return (
    <div class="sh-play">
      <div class="sh-bar">
        <button type="button" class="sh-link" onClick={onSetup}>← Filters</button>
        <span class="sh-count" aria-hidden="true">Card {S.pos}{S.limit ? ` / ${S.limit}` : ''}</span>
        <span class="sh-stat" aria-hidden="true"><b class="ok">✓ {S.stats.right}</b> <b class="no">✗ {S.stats.wrong}</b></span>
      </div>
      <div class="sh-progress" aria-hidden="true"><span style={`width:${S.limit ? Math.min(100, ((S.pos - 1) / S.limit) * 100) : 0}%`} /></div>
      <div class="sr-only" role="status" aria-live="polite">{live}</div>

      <SwipeCard key={`${card.id}:${S.pos}`} cardId={card.id} apiRef={api} onDecide={act} onTap={() => setFlipped((v) => !v)} reduce={reduce} flipped={flipped}>
        <div class="sh-meta">
          <span class="chip">{(TYPES as any)[card.type]}</span>
          <span class="chip">{card.title || card.subject}</span>
          <span class={`chip sh-state sh-state--${st?.s ?? 'n'}`}>{stateLabel}</span>
        </div>
        {!flipped ? (
          <div class="sh-face sh-front" data-scroll>
            <div class="sh-q prose" dangerouslySetInnerHTML={{ __html: frontHtml }} />
            <p class="sh-hint">Tap to flip · swipe ← don’t remember · → remembered</p>
          </div>
        ) : (
          <div class="sh-face sh-back" data-scroll>
            <div class="sh-q sh-q--small prose" dangerouslySetInnerHTML={{ __html: frontHtml }} />
            {rem ? <p class="rem-show sh-rem"><span class="rem-show__k">💡 My reminder:</span>{rem}</p> : null}
            {mine?.md ? (
              <div class="sh-mine"><span class="chip chip--added">{useMine ? 'My version' : 'Original'}</span> <button type="button" class="sh-link" data-noswipe onClick={() => setShowOrig((v) => !v)}>{useMine ? 'Show original' : 'Show my version'}</button></div>
            ) : null}
            <div class="prose sh-a" dangerouslySetInnerHTML={{ __html: backHtml }} />
            {card.hook ? <p class="sh-cue">💡 {card.hook}</p> : null}
            {card.ex ? (
              <section class="sh-lesson" aria-label={`From the lesson: ${card.ex[0]}`}>
                <p class="sh-lesson__k">From the lesson · {card.ex[0]}</p>
                <div class="prose sh-a" dangerouslySetInnerHTML={{ __html: renderUserMd(card.ex[2]) }} />
                <a href={`${learnUrl(card.subject, card.slug)}#${card.ex[1]}`} data-noswipe>Read the full section →</a>
              </section>
            ) : null}
            {card.fu.length ? (
              <div class="sh-fu" data-noswipe>
                {card.fu.slice(0, fuShown).map((q) => <p class="sh-fu__q">↳ {q}</p>)}
                {fuShown < card.fu.length && <button type="button" class="btn btn--sm" onClick={() => setFuShown(fuShown + 1)}>Follow-up →{fuShown === 0 && card.fu.length > 1 ? ` (${card.fu.length})` : ''}</button>}
              </div>
            ) : null}
          </div>
        )}
        <div class="sh-ov sh-ov--ok" aria-hidden="true">✓ Remember</div>
        <div class="sh-ov sh-ov--no" aria-hidden="true">✗ Don’t remember</div>
        <div class="sh-ov sh-ov--up" aria-hidden="true">Skip</div>
      </SwipeCard>

      <div class="sh-actions">
        <button type="button" class="sh-btn sh-btn--no" onClick={() => api.current?.fling('left')} aria-label="Don't remember (left arrow)">✗<span>Don’t remember</span></button>
        <button type="button" class="sh-btn sh-btn--skip" onClick={() => api.current?.fling('up')} aria-label="Skip (up arrow)">↷<span>Skip</span></button>
        <button type="button" class="sh-btn sh-btn--ok" onClick={() => api.current?.fling('right')} aria-label="Remember (right arrow)">✓<span>Remember</span></button>
      </div>
      <div class="sh-foot">
        <button type="button" class="btn btn--sm btn--ghost" onClick={() => setFlipped((v) => !v)}>{flipped ? 'Show question' : 'Show answer'} <kbd>Space</kbd></button>
        <button type="button" class="btn btn--sm btn--ghost" onClick={undo} disabled={!S.history.length}>Undo <kbd>U</kbd></button>
        <button type="button" class="btn btn--sm btn--ghost" onClick={() => { S.current = null; onEnd(); }}>End session</button>
      </div>
    </div>
  );
}

function SwipeCard({ children, onDecide, onTap, reduce, flipped, apiRef, cardId }: { cardId: string; children: any; onDecide: (d: 'left' | 'right' | 'up') => void; onTap: () => void; reduce: boolean; flipped: boolean; apiRef: any }) {
  const el = useRef<HTMLDivElement>(null);
  const g = useRef({ id: -1, x0: 0, y0: 0, dx: 0, dy: 0, drag: false, mouse: false, done: false });

  const paint = (dx: number, dy: number, anim: boolean) => {
    const e = el.current; if (!e) return;
    const w = e.offsetWidth || 320;
    e.style.transition = anim && !reduce ? 'transform .22s ease-out' : 'none';
    e.style.transform = `translate(${dx}px, ${dy}px) rotate(${(dx / w) * 18}deg)`;
    const ok = Math.max(0, Math.min(1, dx / (w * 0.3))), no = Math.max(0, Math.min(1, -dx / (w * 0.3)));
    const up = Math.abs(dy) > Math.abs(dx) ? Math.max(0, Math.min(1, -dy / ((e.offsetHeight || 400) * 0.28))) : 0;
    e.style.setProperty('--ok', String(ok)); e.style.setProperty('--no', String(no)); e.style.setProperty('--up', String(up));
  };
  const fling = (d: 'left' | 'right' | 'up') => {
    if (g.current.done) return; g.current.done = true;
    const e = el.current; const w = e?.offsetWidth || 320;
    if (reduce || !e) { onDecide(d); return; }
    paint(d === 'left' ? -w * 1.5 : d === 'right' ? w * 1.5 : 0, d === 'up' ? -(e.offsetHeight || 400) * 1.3 : 20, true);
    setTimeout(() => onDecide(d), 200);
  };
  apiRef.current = { fling };

  useEffect(() => { // vertical scroll vs swipe-up: only let the browser pan when the face actually scrolls.
    // (The face is its own scroll container, so touch-action must be set on it too, not only on the card.)
    const e = el.current; const sc = e?.querySelector<HTMLElement>('[data-scroll]');
    const scrolls = !!sc && sc.scrollHeight > sc.clientHeight + 2;
    if (e) e.style.touchAction = scrolls ? 'pan-y' : 'none';
    if (sc) sc.style.touchAction = scrolls ? 'pan-y' : 'none';
  }, [flipped]);

  const down = (ev: PointerEvent) => {
    if (ev.button !== 0 || g.current.done) return;
    if ((ev.target as HTMLElement).closest('[data-noswipe], a, button, input')) { g.current.id = -1; return; }
    g.current = { id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0, drag: false, mouse: ev.pointerType === 'mouse', done: false };
  };
  const move = (ev: PointerEvent) => {
    const s = g.current; if (s.id !== ev.pointerId || s.done) return;
    s.dx = ev.clientX - s.x0; s.dy = ev.clientY - s.y0;
    if (!s.drag) {
      if (Math.abs(s.dx) < 8 && Math.abs(s.dy) < 8) return;
      const scrolls = el.current?.style.touchAction === 'pan-y';
      if (!s.mouse && scrolls && Math.abs(s.dy) > Math.abs(s.dx)) { s.id = -1; return; } // let it scroll
      s.drag = true; try { el.current?.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
    }
    paint(s.dx, s.dy * 0.7, false);
  };
  const up = (ev: PointerEvent) => {
    const s = g.current; if (s.id !== ev.pointerId || s.done) return;
    s.id = -1;
    const e = el.current; const w = e?.offsetWidth || 320, h = e?.offsetHeight || 400;
    if (!s.drag) { if (Math.abs(s.dx) < 8 && Math.abs(s.dy) < 8) onTap(); return; }
    if (s.dx > w * 0.3) fling('right');
    else if (s.dx < -w * 0.3) fling('left');
    else if (s.dy < -h * 0.28 && Math.abs(s.dy) > Math.abs(s.dx)) fling('up');
    else paint(0, 0, true);
    s.drag = false;
  };
  const cancel = () => { g.current.id = -1; g.current.drag = false; paint(0, 0, true); };

  return (
    <div class="sh-card" ref={el} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} data-flipped={flipped} data-card-id={cardId}
      role="group" aria-label="Flashcard. Space flips. Arrow left: don't remember. Arrow right: remember. Arrow up: skip." tabIndex={0}>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- end
function End({ S, onAgain, onWrong, onSetup }: { S: Session; onAgain: () => void; onWrong: () => void; onSetup: () => void }) {
  const reviewed = S.stats.right + S.stats.wrong;
  const sk = (() => { try { return load().days.length; } catch { return 0; } })();
  return (
    <section class="sh-end" aria-labelledby="sh-end-t">
      <h2 id="sh-end-t">Session complete</h2>
      <div class="sh-endgrid">
        <div><b>{reviewed}</b><span>reviewed</span></div>
        <div class="ok"><b>{S.stats.right}</b><span>✓ remembered</span></div>
        <div class="no"><b>{S.stats.wrong}</b><span>✗ not yet</span></div>
        <div><b>{S.stats.newRev.length}</b><span>new in revision</span></div>
      </div>
      <p class="sh-sub">{S.stats.skip ? `${S.stats.skip} skipped · ` : ''}Today counts toward your study streak ({sk} study days so far).</p>
      <div class="sh-hero__row">
        {S.stats.wrongIds.length > 0 && <button type="button" class="btn btn--primary" onClick={onWrong}>Revise the ✗ ones now ({S.stats.wrongIds.length})</button>}
        <button type="button" class="btn" onClick={onAgain}>Another round</button>
        <button type="button" class="btn btn--ghost" onClick={onSetup}>Filters</button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- pile
function Pile({ man, onBack, onPractice, store }: { man: Manifest; onBack: () => void; onPractice: (ids: string[]) => void; store: any }) {
  const [cards, setCards] = useState<Map<string, Card> | null>(null);
  const ids: string[] = useMemo(() => Object.entries(store?.cards ?? {}).filter(([, c]: any) => c.s === 'r').map(([id]) => id), [store]);
  useEffect(() => {
    const subj = new Set(ids.map((id) => man.topics.find((t) => t[0] === id.split('#')[0])?.[1]).filter(Boolean) as string[]);
    Promise.all([...subj].map(loadSubject)).then((a) => setCards(new Map(a.flat().map((c) => [c.id, c])))).catch(() => setCards(new Map()));
  }, [ids.join('|')]);
  const groups = useMemo(() => {
    const m = new Map<string, Card[]>();
    for (const id of ids) { const c = cards?.get(id); if (!c) continue; (m.get(c.topic) ?? m.set(c.topic, []).get(c.topic)!).push(c); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [cards, ids.join('|')]);
  const shown = groups.reduce((n, g) => n + g[1].length, 0);
  return (
    <section class="sh-pile" aria-labelledby="sh-pile-t">
      <div class="sh-bar"><button type="button" class="sh-link" onClick={onBack}>← Back</button></div>
      <h2 id="sh-pile-t">Revision pile · {ids.length}</h2>
      {!cards ? <p class="sh-msg" role="status">Loading…</p> : ids.length === 0 ? <p class="sh-msg">Nothing here yet. Swipe left on a card you don’t remember and it lands here.</p> : (
        <>
          <div class="sh-hero__row"><button type="button" class="btn btn--primary" onClick={() => onPractice(groups.flatMap((g) => g[1].map((c) => c.id)))}>Practice all {shown}</button></div>
          {groups.map(([topic, cs]) => (
            <details class="sh-grp" open={groups.length <= 3}>
              <summary><span class="sh-grp__t">{cs[0].title}</span><span class="count-pill">{cs.length}</span></summary>
              <div class="sh-hero__row" style="margin:6px 0 8px">
                <button type="button" class="btn btn--sm" onClick={() => onPractice(cs.map((c) => c.id))}>Practice these</button>
                <a class="btn btn--sm" href={learnUrl(cs[0].subject, cs[0].slug)}>Open topic</a>
              </div>
              <ul class="sh-list">
                {cs.map((c) => (
                  <li><span class="sh-list__f" dangerouslySetInnerHTML={{ __html: renderUserMd(c.front).replace(/^<p>|<\/p>\s*$/g, '') }} />
                    <button type="button" class="btn btn--sm btn--ghost" onClick={() => markCardKnownManually(c.id)}>Mark as known</button></li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
