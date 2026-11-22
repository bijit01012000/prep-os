/** @jsxImportSource preact */
// Dashboard island: everything derives from localStorage (`prepos:v1`) on the client.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  load, subscribe, getTopic, isDue, streak, questionsDue, revisionPileCount, cardsReviewedToday, reviseUnits, reelsDaily, reelsGoal, todayStr, addDays, exportJson, importJson, resetAll, type Store,
} from '../lib/progress';
import { onSyncStatus, syncNow, type SyncStatus } from '../lib/sync';
import './app-ui.css';

export interface DashTopic { id: string; title: string; subject: string; learnUrl: string; reviseUrl: string; difficulty: string; minutes?: number; questions?: number }
export interface DashSubject { id: string; label: string; glyph: string; hue: number; url: string }
export interface DashGroup { id: string; label: string; subjects: DashSubject[] }
interface Props { topics: DashTopic[]; groups: DashGroup[]; sheetUrl: string; searchUrl: string; shuffleUrl?: string }

const WEEKS = 16;
const fmtTime = (ms?: number) => (ms ? new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '');
const rel = (ms?: number) => {
  if (!ms) return '';
  const d = Math.round((Date.now() - ms) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d}d ago`;
};
const fmtDate = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

function Ring({ pct }: { pct: number }) {
  const r = 56, c = 2 * Math.PI * r;
  return (
    <div class="ring" role="img" aria-label={`${pct}% of topics done`}>
      <svg viewBox="0 0 132 132" aria-hidden="true">
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stop-color="var(--accent)" /><stop offset="1" stop-color="var(--accent-2)" />
          </linearGradient>
        </defs>
        <circle class="ring__track" cx="66" cy="66" r={r} fill="none" stroke-width="12" />
        <circle class="ring__val" cx="66" cy="66" r={r} fill="none" stroke-width="12" stroke-linecap="round"
          stroke-dasharray={c} stroke-dashoffset={c * (1 - pct / 100)} />
      </svg>
      <div class="ring__label"><div><div class="ring__pct">{pct}%</div><div class="ring__sub">done</div></div></div>
    </div>
  );
}

function TopicList({ items, empty, meta }: { items: DashTopic[]; empty: string; meta: (t: DashTopic) => any }) {
  if (!items.length) return <p class="db-empty">{empty}</p>;
  return (
    <ul class="tlist">
      {items.map((t) => (
        <li><a href={t.learnUrl} data-learn={t.learnUrl} data-revise={t.reviseUrl}>
          <span class="tlist__title">{t.title}</span><span class="tlist__meta">{meta(t)}</span>
        </a></li>
      ))}
    </ul>
  );
}

export default function Dashboard({ topics, groups, sheetUrl, shuffleUrl }: Props) {
  const [s, setS] = useState<Store | null>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [sync, setSync] = useState<SyncStatus>({ state: 'idle' });
  useEffect(() => onSyncStatus(setSync), []);
  useEffect(() => { setS(load()); return subscribe(setS); }, []);
  const store: Store = s ?? { version: 1 as const, topics: {}, days: [], recent: [], qa: {}, notes: {}, cards: {}, probs: {}, p0s: {}, reels: { t: {}, d: {}, x: {} }, plan: { cfg: {}, checks: {} } };
  const byId = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const today = todayStr();

  const st = (id: string) => getTopic(id, store);
  const total = topics.length;
  const done = topics.filter((t) => st(t.id).status === 'done').length;
  const learning = topics.filter((t) => st(t.id).status === 'learning').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const due = topics.filter((t) => isDue(st(t.id), today)).sort((a, b) => (st(a.id).nextReview! < st(b.id).nextReview! ? -1 : 1));
  const upcoming = topics
    .filter((t) => st(t.id).nextReview && !isDue(st(t.id), today))
    .sort((a, b) => (st(a.id).nextReview! < st(b.id).nextReview! ? -1 : 1))
    .slice(0, 4);
  const recent = store.recent.map((id) => byId.get(id)).filter(Boolean).slice(0, 6) as DashTopic[];
  const bookmarks = topics.filter((t) => st(t.id).bookmarked);
  const difficult = topics.filter((t) => st(t.id).difficult);
  const sk = streak(store);
  const qDue = questionsDue(store, today).map((x) => ({ ...x, t: byId.get(x.topicId) })).filter((x) => x.t) as { topicId: string; due: number; practiced: number; t: DashTopic }[];
  const qDueTotal = qDue.reduce((n, x) => n + x.due, 0);
  const qaTopics = topics.filter((t) => t.subject === 'interview-qa' && (t.questions ?? 0) > 0);
  const next = recent[0] ?? topics.find((t) => st(t.id).status !== 'done') ?? topics[0];

  // Heat strip: WEEKS columns × 7 rows, ending this week.
  const days = new Set(store.days);
  const now = new Date();
  const start = addDays(today, -(7 * (WEEKS - 1) + now.getDay()));
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));

  const doExport = () => {
    try {
      const blob = new Blob([exportJson()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `prep-os-progress-${today}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      setMsg('Progress exported.');
    } catch { setMsg('Export failed in this browser.'); }
  };
  const doImport = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      let mode: 'merge' | 'replace' | null = null;
      if (confirm('Merge this file into your current progress?\n\nOK = merge (keeps newest changes from both)\nCancel = more options')) mode = 'merge';
      else if (confirm('Replace ALL current progress with this file instead?\n\nOK = replace (also on your other devices after sync)\nCancel = do nothing')) mode = 'replace';
      if (mode) { setS(importJson(text, mode)); setMsg(mode === 'merge' ? 'Progress merged.' : 'Progress replaced.'); void syncNow(); }
    } catch (err: any) { setMsg(`Import failed: ${err?.message ?? 'invalid file'}`); }
    (e.target as HTMLInputElement).value = '';
  };
  const doReset = () => {
    if (confirm('Erase all progress? If sync is on, it is erased on your other devices too. Export first if you want a backup.')) { resetAll(); setMsg('Progress reset.'); }
  };

  return (
    <div class="db">
      <div class="db-hero">
        <section class="card" aria-labelledby="db-overall">
          <h2 id="db-overall" class="sr-only">Overall progress</h2>
          <div class="db-overall">
            <Ring pct={pct} />
            <div class="db-stats">
              <div><div class="stat__num" style="color:var(--success)">{done}</div><div class="stat__label">done of {total}</div></div>
              <div><div class="stat__num" style="color:var(--info)">{learning}</div><div class="stat__label">in progress</div></div>
              <div><div class="stat__num" style="color:var(--warning)">{due.length}</div><div class="stat__label">due today</div></div>
            </div>
          </div>
          <div class="db-actions">
            {next && <a class="btn btn--primary" href={next.learnUrl}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5" /></svg>
              {recent.length ? 'Continue learning' : 'Start learning'}
            </a>}
            {(due[0] ?? next) && <a class="btn" href={(due[0] ?? next).reviseUrl}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>
              {due.length ? `Revise due (${due.length})` : 'Quick revision'}
            </a>}
            <a class="btn btn--ghost" href={sheetUrl}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" /><path d="M14 3v5h5M10 13h6M10 17h6" /></svg>
              Night-Before Sheet
            </a>
          </div>
        </section>

        <section class="card" aria-labelledby="db-streak">
          <div class="card__head"><h2 id="db-streak" class="card__title">Daily streak</h2>
            <span class="count-pill">{sk.studiedToday ? 'studied today' : 'not yet today'}</span></div>
          <div class="streak-head">
            <span class="streak-num">{sk.current}</span><span class="muted">day{sk.current === 1 ? '' : 's'} in a row</span>
            <span class="muted" style="margin-left:auto;font-size:13px">best {sk.longest} · {sk.totalDays} total</span>
          </div>
          <div class="heat-wrap">
            <div class="heat" role="img" aria-label={`Study activity for the last ${WEEKS} weeks: ${sk.totalDays} days studied`}>
              {cells.map((d) => (
                <span class={`heat__cell${days.has(d) ? ' is-on' : ''}${d === today ? ' is-today' : ''}${d > today ? ' is-future' : ''}`} title={fmtDate(d)} />
              ))}
            </div>
          </div>
        </section>
      </div>

      <div class="db-lists">
        <section class="card" aria-labelledby="db-due">
          <div class="card__head"><h2 id="db-due" class="card__title">Due for revision</h2><span class="count-pill">{due.length}</span></div>
          <ul class="tlist">
            {due.map((t) => <li><a href={t.reviseUrl}><span class="tlist__title">{t.title}</span>
              <span class="tlist__meta">{st(t.id).nextReview! < today ? `overdue · ${fmtDate(st(t.id).nextReview!)}` : 'today'}</span></a></li>)}
          </ul>
          {!due.length && <p class="db-empty">{upcoming.length ? 'Nothing due today. Coming up:' : 'Finish a topic or tap “I revised this” to start the 1-3-7-14-30 day schedule.'}</p>}
          {!due.length && upcoming.length > 0 && (
            <ul class="tlist">{upcoming.map((t) => <li><a href={t.reviseUrl}><span class="tlist__title">{t.title}</span><span class="tlist__meta">{fmtDate(st(t.id).nextReview!)}</span></a></li>)}</ul>
          )}
        </section>
        <section class="card" aria-labelledby="db-qdue">
          <div class="card__head"><h2 id="db-qdue" class="card__title">Questions due</h2><span class="count-pill">{qDueTotal}</span></div>
          {qDue.length > 0 ? (
            <ul class="tlist">
              {qDue.map((x) => <li><a href={`${x.t.learnUrl}?practice=1#questions`}><span class="tlist__title">{x.t.title}</span><span class="tlist__meta">{x.due} due</span></a></li>)}
            </ul>
          ) : (
            <>
              <p class="db-empty">Practise a topic's questions (answers hidden, rate yourself) and they come back on a 1-3-7-14-30 day schedule.</p>
              {qaTopics.length > 0 && (
                <ul class="tlist">{qaTopics.slice(0, 3).map((t) => <li><a href={`${t.learnUrl}?practice=1#questions`}><span class="tlist__title">{t.title}</span><span class="tlist__meta">{t.questions} Qs</span></a></li>)}</ul>
              )}
            </>
          )}
        </section>
        {(() => {
          const rv = reviseUnits(store);
          if (!rv.length) return null;
          const groups = new Map<string, typeof rv>();
          rv.forEach((u) => (groups.get(u.topicId) ?? groups.set(u.topicId, []).get(u.topicId)!).push(u));
          return (
            <section class="card" aria-labelledby="db-dsa">
              <div class="card__head"><h2 id="db-dsa" class="card__title">DSA revise list</h2><span class="count-pill">{rv.length}</span></div>
              {[...groups.entries()].map(([tid, us]) => {
                const t = byId.get(tid);
                return (
                  <div style="margin-bottom:var(--space-3)">
                    <div style="font-weight:700;font-size:13.5px;margin-bottom:2px">{t ? <a href={t.learnUrl} style="color:inherit">{t.title}</a> : tid} <span class="muted" style="font-weight:500">· {us.length}</span></div>
                    <ul class="tlist">{us.map((u) => <li><a href={t ? `${t.learnUrl}#${u.unitId}` : '#'}><span class="tlist__title">↻ {u.t || u.unitId}</span><span class="tlist__meta">{u.n && u.n <= today ? 'due' : u.n ? u.n.slice(5) : ''}</span></a></li>)}</ul>
                  </div>
                );
              })}
            </section>
          );
        })()}
        {shuffleUrl && (() => {
          const reelsUrl = shuffleUrl.replace(/shuffle\/$/, 'reels/');
          const c = reelsDaily(store)[today]?.c ?? 0, g = reelsGoal(store);
          return (
            <section class="card" aria-labelledby="db-reels">
              <div class="card__head"><h2 id="db-reels" class="card__title">Reels</h2><span class="count-pill">{c}/{g} today</span></div>
              <div class="bar" aria-hidden="true" style="margin-bottom:var(--space-3)"><span style={`width:${Math.min(100, (c / g) * 100)}%`} /></div>
              <p class="db-empty" style="margin:0 0 var(--space-3)">Scroll questions like a feed — double-tap what you know, ↻ what you don’t.</p>
              <div class="btn-row"><a class="btn btn--primary btn--sm" href={reelsUrl}>Open Reels</a><a class="btn btn--sm" href={`${reelsUrl}stats/`}>Coverage</a></div>
            </section>
          );
        })()}
        {shuffleUrl && (
          <section class="card" aria-labelledby="db-cards">
            <div class="card__head"><h2 id="db-cards" class="card__title">Random cards</h2><span class="count-pill">{cardsReviewedToday(store)} today</span></div>
            <p class="db-empty" style="margin:0 0 var(--space-3)">Revision pile: <b>{revisionPileCount(store)}</b> card{revisionPileCount(store) === 1 ? '' : 's'}{revisionPileCount(store) ? ' waiting' : ' — swipe left on a card you don’t remember'}.</p>
            <div class="btn-row"><a class="btn btn--primary btn--sm" href={shuffleUrl}>Start random cards</a>{revisionPileCount(store) > 0 && <a class="btn btn--sm" href={`${shuffleUrl}?mode=revision&n=10`}>Practise the pile</a>}</div>
          </section>
        )}
        <section class="card" aria-labelledby="db-recent">
          <div class="card__head"><h2 id="db-recent" class="card__title">Recently studied</h2></div>
          <TopicList items={recent} empty="Topics you open will appear here." meta={(t) => rel(st(t.id).lastStudied)} />
        </section>
        <section class="card" aria-labelledby="db-bm">
          <div class="card__head"><h2 id="db-bm" class="card__title">Bookmarks</h2><span class="count-pill">{bookmarks.length}</span></div>
          <TopicList items={bookmarks} empty="Bookmark topics from any lesson to keep them handy." meta={(t) => t.difficulty} />
        </section>
        <section class="card" aria-labelledby="db-diff">
          <div class="card__head"><h2 id="db-diff" class="card__title">Difficult topics</h2><span class="count-pill">{difficult.length}</span></div>
          <TopicList items={difficult} empty="Mark topics as difficult to give them extra revision." meta={(t) => (isDue(st(t.id), today) ? 'due' : st(t.id).status)} />
        </section>
      </div>

      <section aria-labelledby="db-subjects">
        <h2 id="db-subjects" class="section-title" style="margin-top:var(--space-4)">Subjects</h2>
        {groups.map((g) => (
          <div class="db-cat">
            <p class="db-cat__label">{g.label}</p>
            <div class="subj-grid">
              {g.subjects.map((sub) => {
                const ts = topics.filter((t) => t.subject === sub.id);
                const d = ts.filter((t) => st(t.id).status === 'done').length;
                const p = ts.length ? Math.round((d / ts.length) * 100) : 0;
                return (
                  <a class={`subj${ts.length ? '' : ' is-empty'}`} href={sub.url}>
                    <div class="subj__top">
                      <span class="glyph glyph--lg" style={`--h:${sub.hue}`} aria-hidden="true">{sub.glyph}</span>
                      <div style="min-width:0">
                        <div class="subj__name">{sub.label}</div>
                        <div class="subj__count">{ts.length ? `${d}/${ts.length} done · ${p}%` : 'Coming soon'}</div>
                      </div>
                    </div>
                    <div class="bar" aria-hidden="true"><span style={`width:${p}%`} /></div>
                    {ts.length > 0 && (
                      <div class="subj__dots" aria-label={`${d} of ${ts.length} topics done`}>
                        {ts.map((t) => <span class={`dot dot--${st(t.id).status}`} title={`${t.title} — ${st(t.id).status}`} />)}
                      </div>
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </section>

      <section class="card" aria-labelledby="db-io">
        <div class="card__head"><h2 id="db-io" class="card__title">Backup progress</h2></div>
        <p class="muted" style="font-size:14px">
          {sync.state === 'unconfigured'
            ? 'Progress is stored in this browser. Cross-device sync isn’t set up yet (see docs/SYNC.md). Export a JSON file to back it up or move it.'
            : 'Progress is stored in this browser and synced across your signed-in devices. Export a JSON file for a backup.'}
        </p>
        <div class="io">
          <span class={`sync-pill sync-pill--${sync.state}`} role="status" aria-live="polite" title={sync.message ?? ''}>
            {sync.state === 'synced' ? `Synced ${fmtTime(sync.lastSynced)}` : sync.state === 'syncing' ? 'Syncing…' : sync.state === 'offline' ? 'Offline — will retry'
              : sync.state === 'unconfigured' ? 'Sync not set up' : sync.state === 'unauthorized' ? 'Sign in to sync' : sync.lastSynced ? `Last synced ${fmtTime(sync.lastSynced)}` : 'Not synced yet'}
          </span>
          <button type="button" class="btn btn--sm" disabled={sync.state === 'syncing' || sync.state === 'unconfigured'} onClick={() => void syncNow()}>Sync now</button>
          <button type="button" class="btn btn--sm" onClick={doExport}>Export JSON</button>
          <button type="button" class="btn btn--sm" onClick={() => fileRef.current?.click()}>Import JSON</button>
          <input ref={fileRef} type="file" accept="application/json,.json" class="sr-only" tabIndex={-1} aria-hidden="true" onChange={doImport} />
          <button type="button" class="btn btn--sm btn--ghost" onClick={doReset}>Reset</button>
          <span class="io__msg" aria-live="polite">{msg}</span>
        </div>
      </section>
    </div>
  );
}
