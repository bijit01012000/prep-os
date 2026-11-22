/** @jsxImportSource preact */
// /plan/ — Today (checklist, pace, streak), Overview (upcoming days, burn-down) and Setup (hours/date, days off, focus weights).
import { useMemo, useState } from 'preact/hooks';
import { usePlan } from './usePlan';
import { Ring, CHECK, blockHref, shuffleHref, fmtDay, fmtLong, hm } from './planUi';
import { setPlanCfg, setPlanCheck, isPlanChecked, setStatus, setUnits, streak, todayStr } from '../lib/progress';
import { PRESETS, DEFAULT_CFG, DEFAULT_UNIT_MIN, buildPlan, requiredHoursForDate, weightOf, addDays, parseDate, scopeTotals, expandUnits } from '../lib/plan.js';
import { learnUrl, reviseUrl, href } from '../lib/url';
import './plan.css';

const DOW = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]] as const;
const KIND_LABEL: Record<string, string> = { warmup: 'Warm-up', learn: 'Learn', drill: 'Question drill', revise: 'Quick revision' };

export default function PlanApp() {
  const P = usePlan();
  const [tab, setTab] = useState<'today' | 'overview' | 'setup'>('today');
  const [pending, setPending] = useState<Record<string, any>>({});
  if (!P.ready) return <p class="muted" role="status">{P.failed ? 'Could not load the topic list (offline?). Open this page once online to cache it.' : 'Loading your plan…'}</p>;
  const view = P.configured ? tab : 'setup';
  return (
    <div class="pl">
      {P.configured && (
        <div class="pl-tabs" role="tablist" aria-label="Plan sections">
          {(['today', 'overview', 'setup'] as const).map((t) => (
            <button type="button" role="tab" aria-selected={view === t} onClick={() => setTab(t)}>{t === 'today' ? 'Today' : t === 'overview' ? 'Overview' : 'Setup'}</button>
          ))}
        </div>
      )}
      {view === 'today' && <Today P={P} goOverview={() => setTab('overview')} />}
      {view === 'overview' && <Overview P={P} />}
      {view === 'setup' && <Setup P={P} pending={pending} setPending={setPending} onCreated={() => setTab('today')} />}
    </div>
  );
}

// ---------------------------------------------------------------- Today
function Today({ P, goOverview }: { P: any; goOverview: () => void }) {
  const { today, plan, pace, byId, doneIds, store } = P;
  const first = plan.days[0];
  const rest = !first || first.kind === 'rest';
  const day = first && first.kind !== 'rest' && first.date === today ? first : null;
  const upNext = plan.days.find((d: any) => d.kind !== 'rest' && d.date > today) ?? null;
  const items = (day?.blocks ?? []).map((b: any) => ({ b, done: b.kind === 'learn' ? doneIds.has(b.topicId) : isPlanChecked(today, b.kind, store) }));
  const planned = items.reduce((n: number, x: any) => n + x.b.minutes, 0);
  const doneMin = items.filter((x: any) => x.done).reduce((n: number, x: any) => n + x.b.minutes, 0);
  const learnItems = items.filter((x: any) => x.b.kind === 'learn');
  const next = items.find((x: any) => !x.done);
  const complete = !!day && !next;
  const sk = streak(store);
  const weekStart = (() => { const d = parseDate(today); const k = (d.getDay() + 6) % 7; return addDays(today, -k); })();
  const week = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const cutoff = Date.now() - 7 * 86400000;
  const doneWeek = Object.values(store.topics).filter((t: any) => t.status === 'done' && (t.t?.status ?? 0) >= cutoff).length;
  const left = pace.remainingMin;
  const subjLabel = (id: string) => P.data.subjects.find((s: any) => s.id === id)?.label ?? id;

  const toggle = (x: any) => {
    if (x.b.kind === 'learn') {
      const t = byId.get(x.b.topicId);
      if (t?.units) setUnits(t.parent, t.units, { d: !x.done }, t.totalUnits); // DSA problem chunk → per-problem progress
      else setStatus(x.b.topicId, x.done ? 'learning' : 'done');
    }
    else setPlanCheck(today, x.b.kind, !x.done);
  };
  const detail = (b: any) => {
    if (b.kind === 'learn') {
      const t = byId.get(b.topicId);
      return <div class="pl-item__s"><span class="chip">{subjLabel(b.subject)}</span>{t?.units ? <span>{t.units.length} problem{t.units.length === 1 ? '' : 's'}{t.units.some((u: any) => u.theory) ? ' (incl. theory)' : ''}</span> : null}{t?.q ? <span>{t.q} questions</span> : null}<a href={reviseUrl(t.subject, t.slug)}>Quick revise</a></div>;
    }
    if (b.kind === 'warmup') {
      const ys = (b.yesterday ?? []).slice(0, 3).map((id: string) => byId.get(id)).filter(Boolean);
      return (
        <div class="pl-item__s">
          <span>{P.dueQuestions} practice question{P.dueQuestions === 1 ? '' : 's'} due · {P.dueTopics.length} topic{P.dueTopics.length === 1 ? '' : 's'} due for review{P.dueUnits.length ? ` · ${P.dueUnits.length} DSA problem${P.dueUnits.length === 1 ? '' : 's'} to revise` : ''}</span>
          <span class="pl-links"><a href={href('/reels/')}><b>▶ 10 reels</b></a></span>
          <span class="pl-links">{P.dueUnits.slice(0, 4).map((u: any) => { const t = P.data.topics.find((x: any) => x.id === u.topicId); return t ? <a href={`${learnUrl(t.subject, t.slug)}#${u.unitId}`}>↻ {u.t || u.unitId}</a> : null; })}</span>
          <span class="pl-links">{ys.map((t: any) => <a href={reviseUrl(t.subject, t.slug)}>↺ {t.title}</a>)}</span>
        </div>
      );
    }
    if (b.kind === 'drill') {
      return <div class="pl-item__s pl-links"><a href={shuffleHref(b, byId)}><b>Random cards →</b></a>{b.items.map((it: any) => { const t = byId.get(it.topicId); return t ? <a href={`${learnUrl(t.subject, t.slug)}?practice=1#questions`}>{it.n} Q · {t.title}</a> : null; })}</div>;
    }
    const ts = b.topicIds.map((id: string) => byId.get(id)).filter(Boolean);
    return <div class="pl-item__s pl-links">{ts.slice(0, 6).map((t: any) => <a href={reviseUrl(t.subject, t.slug)}>{t.title}</a>)}{ts.length > 6 ? <span>+{ts.length - 6} more</span> : null}</div>;
  };
  const title = (b: any) => {
    if (b.kind === 'learn') { const t = byId.get(b.topicId); return t ? <a href={`${learnUrl(t.subject, t.slug)}${t.anchor ? `#${t.anchor}` : ''}`}>{t.title}</a> : b.topicId; }
    if (b.kind === 'warmup') return 'Warm-up recall';
    if (b.kind === 'drill') return `Question drill · ${b.items.reduce((n: number, i: any) => n + i.n, 0)} questions`;
    return b.round ? 'Revision round' : 'End-of-day quick revision';
  };

  return (
    <>
      <div class="pl-hero">
        <section class="card" aria-labelledby="pl-today">
          <div class="card__head"><h2 id="pl-today" class="card__title">{day ? 'Today' : rest ? 'Rest day' : 'Today'} · {fmtLong(today)}</h2>{day?.kind === 'revision' && <span class="chip chip--advanced">Revision week</span>}</div>
          {day ? (
            <>
              <div class="pl-top" style="margin-bottom:var(--space-3)">
                <Ring pct={planned ? doneMin / planned : 0} label={`${planned ? Math.round((doneMin / planned) * 100) : 0}%`} sub={`${hm(doneMin)} / ${hm(planned)}`} />
                <div class="pl-stats">
                  <div class="pl-stat"><b>{learnItems.filter((x: any) => x.done).length}/{learnItems.length}</b><span>topics today</span></div>
                  <div class="pl-stat"><b>{day.subjects.length}</b><span>subjects mixed</span></div>
                  <div class="pl-stat"><b>{sk.current}</b><span>day streak</span></div>
                </div>
              </div>
              <ul class="pl-list">
                {items.map((x: any) => (
                  <li class={`pl-item${x.done ? ' is-done' : ''}${next === x ? ' is-next' : ''}`}>
                    <button type="button" class="pl-check" role="checkbox" aria-checked={x.done} aria-label={`${x.done ? 'Unmark' : 'Mark done'}: ${x.b.kind === 'learn' ? byId.get(x.b.topicId)?.title : KIND_LABEL[x.b.kind]}`} onClick={() => toggle(x)}>{CHECK}</button>
                    <div class="pl-item__main"><span class={`pl-kind pl-kind--${x.b.kind}`}>{KIND_LABEL[x.b.kind]}</span><div class="pl-item__t">{title(x.b)}</div>{detail(x.b)}</div>
                    <span class="pl-min">{x.b.minutes} min</span>
                  </li>
                ))}
              </ul>
              <div class="btn-row" style="margin-top:var(--space-4)">
                {next && <a class="btn btn--primary" href={blockHref(next.b, P) ?? '#'}>Start next · {KIND_LABEL[next.b.kind]}</a>}
                <button type="button" class="btn" onClick={goOverview}>Upcoming days</button>
              </div>
            </>
          ) : (
            <div>
              <p class="muted" style="margin:0 0 var(--space-3)">{rest ? 'Scheduled rest day — your plan resumes ' : 'Nothing left to schedule.'}{upNext ? <b>{fmtDay(upNext.date, today)}</b> : null}.</p>
              {upNext && <div class="pl-item__s pl-links">{upNext.blocks.filter((b: any) => b.kind === 'learn').map((b: any) => { const t = byId.get(b.topicId); return t ? <a href={`${learnUrl(t.subject, t.slug)}${t.anchor ? `#${t.anchor}` : ''}`}>{t.title}</a> : null; })}</div>}
              {P.pace.remainingMin === 0 && <p style="font-weight:700;color:var(--success)">Everything in scope is done — use the revision rounds in Overview.</p>}
            </div>
          )}
        </section>

        <section class="card" aria-label="Pace" style="display:grid;gap:var(--space-3);align-content:start">
          <div class={`pl-pace pl-pace--${pace.state}`} role="status">
            {pace.state === 'behind' ? (
              <div><b>Behind by {hm(pace.backlogMin)}</b>{pace.extraPerDay ? <> — add <b>{pace.extraPerDay} min/day</b> to finish by <b>{fmtLong(pace.origFinish)}</b></> : <> — a short catch-up gets you back on plan</>}.</div>
            ) : pace.state === 'ahead' ? <div><b>Ahead by {hm(pace.aheadMin)}</b> — nice. Finishing earlier than {fmtLong(pace.origFinish)}.</div>
              : <div><b>On track</b> for {fmtLong(pace.origFinish)}.</div>}
          </div>
          <dl class="pl-kv" style="margin:0;display:grid;grid-template-columns:auto 1fr;gap:6px 12px;font-size:14px">
            <dt class="muted">Plan finishes</dt><dd style="margin:0;text-align:right;font-weight:650">{fmtLong(plan.summary.finishDate)}</dd>
            <dt class="muted">Projected at current pace</dt><dd style="margin:0;text-align:right;font-weight:650">{pace.projected ? fmtLong(pace.projected) : 'start to see'}</dd>
            <dt class="muted">Left to learn</dt><dd style="margin:0;text-align:right;font-weight:650">{hm(left)}</dd>
            <dt class="muted">Done this week</dt><dd style="margin:0;text-align:right;font-weight:650">{doneWeek} topic{doneWeek === 1 ? '' : 's'}</dd>
          </dl>
          <div>
            <div class="muted" style="font-size:12.5px;margin-bottom:4px">This week</div>
            <div class="pl-week" role="img" aria-label={`${week.filter((d) => store.days.includes(d)).length} of 7 days studied this week`}>
              {week.map((d) => <div class={`${store.days.includes(d) ? 'on' : ''}${d === today ? ' today' : ''}`}>{parseDate(d).toLocaleDateString(undefined, { weekday: 'narrow' })}<i /></div>)}
            </div>
          </div>
        </section>
      </div>

      {complete && (
        <section class="pl-sum" role="status" aria-label="End of day summary">
          <h3>Day complete 🎯</h3>
          <p style="margin:0">{learnItems.length} topic{learnItems.length === 1 ? '' : 's'} · {hm(planned)} planned and done · streak <b>{sk.current}</b> day{sk.current === 1 ? '' : 's'}.{upNext ? <> Tomorrow: <b>{upNext.blocks.filter((b: any) => b.kind === 'learn').length}</b> topics across {upNext.subjects.length} subjects ({fmtDay(upNext.date, today)}).</> : null}</p>
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Overview
function Overview({ P }: { P: any }) {
  const { plan, today, data, doneIds, cfg } = P;
  const items = P.items;
  const [all, setAll] = useState(false);
  const days = all ? plan.days : plan.days.slice(0, 21);
  const per = useMemo(() => {
    const m = new Map<string, { total: number; done: number }>();
    for (const t of items) {
      if (weightOf(cfg, t.subject) <= 0) continue;
      const e = m.get(t.subject) ?? { total: 0, done: 0 };
      const mins = Math.max(5, t.learn || 10);
      e.total += mins; if (doneIds.has(t.id)) e.done += mins;
      m.set(t.subject, e);
    }
    return data.subjects.filter((s: any) => m.has(s.id)).map((s: any) => ({ s, ...m.get(s.id)! }));
  }, [items, doneIds, cfg]);
  const sc = scopeTotals(items, doneIds, cfg);
  const us = P.unitStats;
  const s = plan.summary;
  return (
    <>
      <section class="card">
        <div class="pl-stats" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))">
          <div class="pl-stat"><b>{fmtLong(s.finishDate).replace(/^\w+, /, '')}</b><span>finish (incl. revision)</span></div>
          <div class="pl-stat"><b>{s.learnDays}</b><span>learning days</span></div>
          <div class="pl-stat"><b>{s.revisionDays}</b><span>revision days</span></div>
          <div class="pl-stat"><b>{hm(Math.max(0, sc.total - sc.done))}</b><span>left to learn</span></div>
        </div>
        {us.problems > 0 && <p class="hint" style="margin:var(--space-3) 0 0;font-size:13.5px;color:var(--text-muted)">DSA is planned per problem: {us.done}/{us.problems} problems done · {us.problems - us.theory} × {cfg.unitMin ?? DEFAULT_UNIT_MIN} min + {us.theory} theory × 8 min = <b>{hm(us.minutes)}</b> (the per-topic estimate was {hm(us.topicMinutes)}).</p>}
      </section>
      <section class="card" aria-labelledby="pl-burn">
        <h2 id="pl-burn" class="card__title" style="margin-bottom:var(--space-3)">Progress by subject</h2>
        <div class="pl-burn">
          {per.map(({ s, total, done }: any) => (
            <div class="pl-burn__row">
              <span>{s.label}</span>
              <div class="bar" aria-hidden="true"><span style={`width:${Math.round((done / total) * 100)}%`} /></div>
              <span class="pl-min">{hm(done)} / {hm(total)}</span>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="pl-up">
        <h2 id="pl-up" class="card__title" style="margin-bottom:var(--space-3)">Upcoming days</h2>
        <div class="pl-days">
          {days.map((d: any) => (
            <details class={`pl-day${d.kind === 'revision' ? ' pl-day--rev' : ''}`}>
              <summary>
                <span class="pl-day__d">{fmtDay(d.date, today)}</span>
                {d.kind === 'rest' ? <span class="muted">Rest day</span> : (
                  <><span class="pl-min">{hm(d.minutes)}</span>{d.kind === 'revision' && <span class="chip chip--advanced">revision</span>}
                    <span class="pl-day__chips">{d.subjects.slice(0, 6).map((id: string) => <span class="chip">{data.subjects.find((x: any) => x.id === id)?.glyph ?? id}</span>)}</span></>
                )}
              </summary>
              {d.kind !== 'rest' && (
                <div class="pl-day__body">
                  {d.blocks.map((b: any) => (
                    <div><span class={`pl-kind pl-kind--${b.kind}`} style="min-width:92px">{KIND_LABEL[b.kind]}</span>
                      <span>{b.kind === 'learn' ? (P.byId.get(b.topicId)?.title ?? b.topicId) : b.kind === 'drill' ? `${b.items.reduce((n: number, i: any) => n + i.n, 0)} questions` : b.kind === 'revise' ? `${b.topicIds.length} topics` : 'due questions + yesterday'}</span>
                      <span class="pl-min" style="margin-left:auto">{b.minutes}m</span></div>
                  ))}
                </div>
              )}
            </details>
          ))}
        </div>
        {!all && plan.days.length > days.length && <div style="margin-top:var(--space-3)"><button type="button" class="btn btn--sm" onClick={() => setAll(true)}>Show all {plan.days.length} days</button></div>}
      </section>
    </>
  );
}

// ---------------------------------------------------------------- Setup
function Setup({ P, pending, setPending, onCreated }: { P: any; pending: Record<string, any>; setPending: (p: any) => void; onCreated: () => void }) {
  const { data, store, today, doneIds, difficult } = P;
  const configured = P.configured;
  const base = { ...DEFAULT_CFG, ...(configured ? P.rawCfg : {}), ...pending };
  const cfg = { ...base, startDate: base.startDate || today };
  const patch = (p: Record<string, any>) => { if (configured) setPlanCfg(p); else setPending({ ...pending, ...p }); };
  const ex = useMemo(() => expandUnits(data.topics, store.probs ?? {}, cfg, today, new Set([...doneIds].filter((id: string) => !id.includes('@'))), new Set()), [data, store, cfg.unitMin, doneIds]);
  const effHours = useMemo(() => (cfg.mode === 'date' && cfg.targetDate ? requiredHoursForDate({ topics: ex.items, doneIds: ex.doneIds, difficult, cfg, today }) : cfg.hours), [ex, cfg.mode, cfg.targetDate, cfg.hours, cfg.daysOff, cfg.weights, cfg.preset, cfg.startDate]);
  const preview = useMemo(() => buildPlan({ topics: ex.items, doneIds: ex.doneIds, difficult, cfg: { ...cfg, hours: effHours ?? 14 }, today }), [ex, cfg.hours, cfg.daysOff, cfg.weights, cfg.preset, cfg.startDate, effHours]);
  const w = (id: string) => weightOf(cfg, id);
  const minutesBy = useMemo(() => { const m: Record<string, number> = {}; for (const t of ex.items) m[t.subject] = (m[t.subject] ?? 0) + Math.max(5, t.learn || 10); return m; }, [ex]);
  const setWeight = (id: string, v: number) => patch({ weights: { ...(cfg.weights && Object.keys(cfg.weights).length ? cfg.weights : Object.fromEntries(data.subjects.map((s: any) => [s.id, w(s.id)]))), [id]: v }, preset: 'custom' });
  const toggleDay = (d: number) => { const off = new Set<number>(cfg.daysOff); off.has(d) ? off.delete(d) : off.add(d); patch({ daysOff: [...off].sort() }); };
  const sc = scopeTotals(ex.items, ex.doneIds, cfg);
  const us = ex.unitStats;
  const create = () => {
    setPlanCfg({ ...cfg, hours: cfg.hours, startDate: cfg.startDate || today, baseDone: sc.done });
    setPending({}); onCreated();
  };
  const finish = preview.summary.finishDate;
  const tooTight = cfg.mode === 'date' && cfg.targetDate && effHours == null;
  const workdays = 7 - cfg.daysOff.length;
  return (
    <section class="card pl-form" aria-labelledby="pl-setup">
      <div>
        <h2 id="pl-setup" class="card__title">{configured ? 'Plan settings' : 'Set up your daily plan'}</h2>
        <p class="muted" style="margin:4px 0 0;font-size:14.5px">Each day mixes subjects (e.g. Java/Spring + System Design + DSA/Q&amp;A + interview prep), keeps lessons in source order, and ends with a revision week. Changes re-plan instantly.</p>
      </div>

      <div class="pl-field" role="group" aria-label="How to set the pace">
        <span class="lbl">Pace</span>
        <div class="pl-row">
          <button type="button" class="pl-chipbtn" aria-pressed={cfg.mode === 'hours'} onClick={() => patch({ mode: 'hours' })}>Hours per day</button>
          <button type="button" class="pl-chipbtn" aria-pressed={cfg.mode === 'date'} onClick={() => patch({ mode: 'date', targetDate: cfg.targetDate || addDays(today, 60) })}>Target finish date</button>
        </div>
        {cfg.mode === 'hours' ? (
          <div class="pl-row">
            <label class="sr-only" for="pl-h">Hours per day</label>
            <input id="pl-h" class="pl-input" type="number" min="0.5" max="14" step="0.5" value={cfg.hours} style="width:96px" onChange={(e) => patch({ hours: Math.min(14, Math.max(0.5, Number((e.target as HTMLInputElement).value) || 5)) })} />
            <span>hours / day on study days</span>
          </div>
        ) : (
          <div class="pl-row">
            <label class="sr-only" for="pl-d">Target date</label>
            <input id="pl-d" class="pl-input" type="date" min={addDays(today, 1)} value={cfg.targetDate} onChange={(e) => patch({ targetDate: (e.target as HTMLInputElement).value })} />
            <span>{tooTight ? <b style="color:var(--danger)">Not reachable even at 14 h/day — pick a later date.</b> : effHours != null ? <>needs <b>{effHours.toFixed(2).replace(/\.?0+$/, '')} h/day</b></> : null}</span>
          </div>
        )}
        <span class="hint">{workdays} study day{workdays === 1 ? '' : 's'}/week · plan finishes <b>{fmtLong(finish)}</b> ({preview.summary.learnDays} learning + {preview.summary.revisionDays} revision days)</span>
      </div>

      {us.problems > 0 && (
        <div class="pl-field">
          <label for="pl-um">DSA minutes per problem</label>
          <div class="pl-row">
            <input id="pl-um" class="pl-input" type="number" min="3" max="90" step="1" value={cfg.unitMin ?? DEFAULT_UNIT_MIN} style="width:96px" onChange={(e) => patch({ unitMin: Math.min(90, Math.max(3, Number((e.target as HTMLInputElement).value) || DEFAULT_UNIT_MIN)) })} />
            <span>min (theory sections: 8 min)</span>
          </div>
          <span class="hint">DSA is scheduled problem by problem (1–3 per block): {us.problems} problems ({us.theory} theory) ≈ <b>{hm(us.minutes)}</b> instead of the per-topic estimate of {hm(us.topicMinutes)}.</span>
        </div>
      )}

      <div class="pl-field" role="group" aria-label="Days off">
        <span class="lbl">Days off</span>
        <div class="pl-row">{DOW.map(([n, i]) => <button type="button" class="pl-chipbtn" aria-pressed={cfg.daysOff.includes(i)} onClick={() => toggleDay(i)}>{n}</button>)}</div>
      </div>

      <div class="pl-field">
        <label for="pl-start">Start date</label>
        <input id="pl-start" class="pl-input" type="date" value={cfg.startDate} style="max-width:200px" onChange={(e) => patch({ startDate: (e.target as HTMLInputElement).value || today })} />
      </div>

      <div class="pl-field" role="group" aria-label="Focus">
        <span class="lbl">Focus</span>
        <div class="pl-row">
          {Object.entries(PRESETS).map(([k, p]: any) => <button type="button" class="pl-chipbtn" aria-pressed={cfg.preset === k} onClick={() => patch({ preset: k, weights: {} })}>{p.label}</button>)}
          {cfg.preset === 'custom' && <button type="button" class="pl-chipbtn" aria-pressed="true">Custom</button>}
        </div>
        <div class="pl-weights">
          {data.subjects.map((s: any) => (
            <div class="pl-w">
              <label for={`w-${s.id}`}>{s.label} <span class="muted" style="font-size:12px">({hm(minutesBy[s.id] ?? 0)})</span></label>
              <input id={`w-${s.id}`} type="range" min="0" max="2" step="0.1" value={w(s.id)} onInput={(e) => setWeight(s.id, Number((e.target as HTMLInputElement).value))} aria-valuetext={w(s.id) === 0 ? 'excluded' : `weight ${w(s.id).toFixed(1)}`} />
              <span class={w(s.id) === 0 ? 'ex' : ''}>{w(s.id) === 0 ? 'off' : `×${w(s.id).toFixed(1)}`}</span>
            </div>
          ))}
        </div>
        <span class="hint">Higher weight = that subject is studied faster. 0 excludes it. Interview Q&amp;A, behavioural, Tixolve and projects are automatically pulled earlier.</span>
      </div>

      {!configured && <div class="btn-row"><button type="button" class="btn btn--primary" onClick={create}>Create my plan</button></div>}
    </section>
  );
}
