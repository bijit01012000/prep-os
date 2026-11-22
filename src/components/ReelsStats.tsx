/** @jsxImportSource preact */
// /reels/stats/ — coverage dashboard: KPIs, P0 ring + gaps, calendar heatmap, topic heatmap by tier, weak spots.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { loadManifest, loadP0List, type RManifest } from '../lib/cards-client';
import { load, subscribe, reelsDaily, reelsGoal, streak, todayStr, addDays, type Store } from '../lib/progress';
import { topicTier, TIERS } from '../lib/reels.js';
import { RULES } from '../lib/p0.js';
import { href } from '../lib/url';
import './reels-stats.css';

export default function ReelsStats() {
  const [man, setMan] = useState<RManifest | null>(null);
  const [p0, setP0] = useState<Map<string, number> | null>(null);
  const [st, setSt] = useState<Store | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    setSt(load());
    Promise.all([loadManifest(), loadP0List()]).then(([m, l]) => { setMan(m); setP0(new Map(l)); }).catch(() => setErr(true));
    return subscribe(setSt);
  }, []);

  const data = useMemo(() => {
    if (!man || !p0 || !st) return null;
    const now = Date.now();
    const per = new Map<string, { known: number; acted: number; rem: number; p0Known: number; starP0: number; starKnown: number }>();
    const get = (t: string) => { let e = per.get(t); if (!e) per.set(t, (e = { known: 0, acted: 0, rem: 0, p0Known: 0, starP0: 0, starKnown: 0 })); return e; };
    for (const [id, c] of Object.entries(st.cards ?? {})) {
      const t = id.slice(0, id.indexOf('#')); const e = get(t);
      e.acted++; if (c.s === 'k') e.known++; if (c.s === 'r') e.rem++;
      if (c.s === 'k' && p0.has(id)) e.p0Known++;
    }
    for (const [id, s] of Object.entries(st.p0s ?? {})) {
      if (!s.v || p0.has(id)) continue;
      const e = get(id.slice(0, id.indexOf('#'))); e.starP0++; if (st.cards?.[id]?.s === 'k') e.starKnown++;
    }
    const topics = man.topics.map(([id, subject, n, np0, title, group, subgroup]) => {
      const e = per.get(id) ?? { known: 0, acted: 0, rem: 0, p0Known: 0, starP0: 0, starKnown: 0 };
      const log = st.reels?.t?.[id];
      const p0Total = np0 + e.starP0, p0Known = e.p0Known + e.starKnown;
      const tier = topicTier({ total: n, known: e.known, acted: e.acted, seen: log?.s ?? 0, p0Total, p0Known });
      return { id, subject, n, title, group, subgroup, tier, known: e.known, rem: e.rem, p0Total, p0Known, seen: log?.s ?? 0, covered: log?.c ?? 0, reminded: log?.r ?? 0 };
    });
    const tiers = [0, 0, 0, 0]; topics.forEach((t) => tiers[t.tier]++);
    const p0Total = topics.reduce((n, t) => n + t.p0Total, 0), p0Known = topics.reduce((n, t) => n + t.p0Known, 0);
    const bySub = man.subjects.map(([id, label, hue]) => {
      const ts = topics.filter((t) => t.subject === id);
      return { id, label, hue, ts, p0Total: ts.reduce((n, t) => n + t.p0Total, 0), p0Known: ts.reduce((n, t) => n + t.p0Known, 0), cards: ts.reduce((n, t) => n + t.n, 0), known: ts.reduce((n, t) => n + t.known, 0) };
    });
    const daily = reelsDaily(st);
    const today = todayStr();
    const week = Array.from({ length: 7 }, (_, i) => daily[addDays(today, -i)]?.c ?? 0).reduce((a, b) => a + b, 0);
    const pile = Object.values(st.cards ?? {}).filter((c) => c.s === 'r').length;
    const due = Object.values(st.cards ?? {}).filter((c) => c.s === 'r' && c.n <= now).length;
    const weak = [...topics].filter((t) => t.reminded > 0 || t.rem > 0).sort((a, b) => (b.reminded + b.rem) - (a.reminded + a.rem)).slice(0, 8);
    const gaps = [...topics].filter((t) => t.p0Total > t.p0Known).sort((a, b) => (b.p0Total - b.p0Known) - (a.p0Total - a.p0Known)).slice(0, 10);
    const saved = Object.values(st.p0s ?? {}).filter((x) => x.v).length;
    return { topics, tiers, p0Total, p0Known, bySub, daily, today, week, pile, due, weak, gaps, saved };
  }, [man, p0, st]);

  if (err) return <p class="muted">Could not load coverage data (offline and not cached yet).</p>;
  if (!data || !st) return <p class="muted" role="status">Loading coverage…</p>;
  const sk = streak(st);
  const goal = reelsGoal(st);
  const todayC = data.daily[data.today]?.c ?? 0;
  const pct = data.p0Total ? Math.round((data.p0Known / data.p0Total) * 100) : 0;
  const weeks = 26;
  const start = (() => { const d = new Date(); d.setDate(d.getDate() - d.getDay() - (weeks - 1) * 7); return todayStr(d); })();
  const cells = Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
  const lvl = (c: number) => (c === 0 ? 0 : c < 10 ? 1 : c < 25 ? 2 : c < 50 ? 3 : 4);

  return (
    <div class="rs">
      <section class="rs-kpis" aria-label="Key numbers">
        <div class="rs-kpi"><b>{todayC}<small>/{goal}</small></b><span>covered today</span></div>
        <div class="rs-kpi"><b>{data.week}</b><span>this week</span></div>
        <div class="rs-kpi"><b>🔥 {sk.current}</b><span>day streak</span></div>
        <div class="rs-kpi"><b>{data.pile}</b><span>in remind pile{data.due ? ` · ${data.due} due` : ''}</span></div>
      </section>

      <div class="rs-grid">
        <section class="card rs-p0" aria-labelledby="rs-p0-t">
          <h2 id="rs-p0-t" class="card__title">P0 coverage</h2>
          <div class="rs-p0__top">
            <div class="rs-ring" style={`--p:${pct}`} role="img" aria-label={`${data.p0Known} of ${data.p0Total} P0 cards covered`}><b>{pct}%</b><small>{data.p0Known} / {data.p0Total}</small></div>
            <div style="flex:1;min-width:0">
              {data.bySub.filter((s) => s.p0Total > 0).map((s) => (
                <div class="rs-bar"><span>{s.label.replace(/ — .*/, '')}</span><div class="bar"><span style={`width:${(s.p0Known / s.p0Total) * 100}%`} /></div><small>{s.p0Known}/{s.p0Total}</small></div>
              ))}
            </div>
          </div>
          <a class="btn btn--primary btn--sm" href={href('/reels/?p0=1')}>Start P0 reels</a>
        </section>
        <section class="card" aria-labelledby="rs-gap-t">
          <h2 id="rs-gap-t" class="card__title">P0 gaps</h2>
          {data.gaps.length ? <ul class="rs-list">{data.gaps.map((t) => <li><a href={href(`/reels/?topic=${encodeURIComponent(t.id)}`)}>{t.title}</a><small>{t.p0Total - t.p0Known} P0 left</small></li>)}</ul> : <p class="muted">Every P0 card is covered. 🎉</p>}
        </section>
      </div>

      <section class="card" aria-labelledby="rs-cal-t">
        <div class="card__head"><h2 id="rs-cal-t" class="card__title">Reels covered per day</h2><span class="count-pill">last {weeks} weeks</span></div>
        <div class="rs-cal-wrap"><div class="rs-cal" role="img" aria-label="Calendar heatmap of reels covered per day">
          {cells.map((d) => { const c = data.daily[d]?.c ?? 0; return <i class={`l${lvl(c)}${d === data.today ? ' t' : ''}${d > data.today ? ' f' : ''}`} title={`${d}: ${c} covered`} />; })}
        </div></div>
      </section>

      <section class="card" aria-labelledby="rs-top-t">
        <div class="card__head"><h2 id="rs-top-t" class="card__title">Topic coverage</h2></div>
        <div class="rs-legend">{TIERS.map((t, i) => <span><i class={`tier${i}`} />{t} <b>{data.tiers[i]}</b></span>)}</div>
        <p class="muted" style="font-size:13.5px;margin:6px 0 12px">Covered {data.tiers[2] + data.tiers[3]} / {data.topics.length} topics · mastered = every card covered + all its P0.</p>
        {data.bySub.map((s) => {
          const groups = new Map<string, typeof s.ts>();
          s.ts.forEach((t) => { const g = [t.group, t.subgroup].filter(Boolean).join(' › ') || '—'; (groups.get(g) ?? groups.set(g, []).get(g)!).push(t); });
          return (
            <details class="rs-sub" open={s.ts.length <= 60}>
              <summary><span class="rs-sub__n" style={`--h:${s.hue}`}>{s.label}</span><small>{s.known}/{s.cards} cards covered</small></summary>
              {[...groups.entries()].map(([g, ts]) => (
                <div class="rs-grp">{groups.size > 1 && <div class="rs-grp__n">{g}</div>}
                  <div class="rs-tiles">{ts.map((t) => <a class={`rs-tile tier${t.tier}`} href={href(`/reels/?topic=${encodeURIComponent(t.id)}`)} title={`${t.title}\n${TIERS[t.tier]} · ${t.known}/${t.n} cards covered · P0 ${t.p0Known}/${t.p0Total}\nseen ${t.seen} · covered ${t.covered} · reminded ${t.reminded}`} aria-label={`${t.title}: ${TIERS[t.tier]}`} />)}</div>
                </div>
              ))}
            </details>
          );
        })}
      </section>

      <div class="rs-grid">
        <section class="card" aria-labelledby="rs-weak-t">
          <h2 id="rs-weak-t" class="card__title">Weak spots</h2>
          {data.weak.length ? <ul class="rs-list">{data.weak.map((t) => <li><a href={href(`/reels/?topic=${encodeURIComponent(t.id)}`)}>{t.title}</a><small>↻ {t.reminded} reminded · {t.rem} in pile</small></li>)}</ul> : <p class="muted">Nothing flagged yet — tap ↻ on a reel you don’t know.</p>}
          {data.pile > 0 && <a class="btn btn--sm" href={href('/reels/?mode=remind')}>Reels from the remind pile ({data.pile})</a>}
        </section>
        <section class="card" aria-labelledby="rs-rules-t">
          <h2 id="rs-rules-t" class="card__title">What counts as P0</h2>
          <ul class="rs-rules">
            <li><b>Source-marked:</b> AI Q-bank questions tagged P0 · HLD “P0 · Most Asked Questions” · LLD topics tagged P0</li>
            {RULES.map((r) => <li>{r}</li>)}
            <li>Anything you save with ★ ({data.saved} saved) — <a href={href('/reels/?view=saved')}>play saved</a></li>
          </ul>
        </section>
      </div>
    </div>
  );
}
