/** @jsxImportSource preact */
// Dashboard card: today's plan at a glance (lazy island; loads the compact topic list on demand).
import { usePlan } from './usePlan';
import { Ring, blockHref, hm } from './planUi';
import { isPlanChecked } from '../lib/progress';
import { href } from '../lib/url';
import './plan.css';

export default function PlanToday() {
  const P = usePlan();
  const planUrl = href('/plan/');
  if (!P.ready) return <section class="card pl-card" aria-label="Today's plan"><h2 class="card__title">Today</h2><p class="db-empty">{P.failed ? 'Plan data unavailable offline.' : 'Loading your plan…'}</p></section>;
  if (!P.configured) {
    return (
      <section class="card pl-card" aria-labelledby="pl-t">
        <h2 id="pl-t" class="card__title">Daily plan</h2>
        <p class="muted" style="margin:0;font-size:14.5px">A mixed-subject daily plan that gets you through all {P.data.topics.length} topics as fast as you choose — {P.cfg.hours}h/day by default.</p>
        <div><a class="btn btn--primary" href={planUrl}>Set up my plan</a></div>
      </section>
    );
  }
  const day = P.plan.days[0]?.date === P.today ? P.plan.days[0] : undefined;
  const items = (day?.blocks ?? []).map((b) => {
    const done = b.kind === 'learn' ? P.doneIds.has(b.topicId) : isPlanChecked(P.today, b.kind, P.store);
    return { b, done };
  });
  const planned = items.reduce((n, x) => n + x.b.minutes, 0);
  const doneMin = items.filter((x) => x.done).reduce((n, x) => n + x.b.minutes, 0);
  const next = items.find((x) => !x.done);
  const pace = P.pace;
  return (
    <section class="card pl-card" aria-labelledby="pl-t">
      <div class="card__head"><h2 id="pl-t" class="card__title">Today’s plan</h2><a href={planUrl} style="font-size:13.5px">Open plan →</a></div>
      {day ? (
        <div class="pl-mini">
          <Ring pct={planned ? doneMin / planned : 0} label={`${planned ? Math.round((doneMin / planned) * 100) : 0}%`} sub={`${hm(doneMin)}/${hm(planned)}`} />
          <div style="flex:1;min-width:200px;display:grid;gap:6px">
            <div style="font-size:14.5px">{items.filter((x) => x.done && x.b.kind === 'learn').length}/{items.filter((x) => x.b.kind === 'learn').length} topics · {day.subjects.length} subjects</div>
            <div class={`pl-pace pl-pace--${pace.state}`} style="padding:8px 10px;font-size:13.5px">
              {pace.state === 'behind' ? <span>Behind by <b>{hm(pace.backlogMin)}</b>{pace.extraPerDay ? <> — add {pace.extraPerDay} min/day</> : null}</span> : pace.state === 'ahead' ? <span>Ahead by <b>{hm(pace.aheadMin)}</b></span> : <span>On track</span>}
            </div>
            {next ? <a class="btn btn--primary btn--sm" style="justify-self:start" href={blockHref(next.b, P as any) ?? planUrl}>Start next</a> : <span class="chip chip--done">Day complete ✓</span>}
          </div>
        </div>
      ) : (
        <p class="db-empty" style="text-align:left">{P.plan.days[0]?.kind === 'rest' ? 'Rest day — enjoy it. ' : 'Nothing planned for today. '}<a href={planUrl}>See the plan</a></p>
      )}
    </section>
  );
}
