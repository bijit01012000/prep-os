// Today (jobs dashboard): due reminders, interviews today/tomorrow, what to apply to, stale ones, weekly goal + streak.
import { useState } from 'preact/hooks';
import { weeklyStats, funnel, effectiveDue } from '../../lib/jobs/reminders.js';
import { evaluatePay } from '../../lib/jobs/pay.js';
import { fmtDateTime, fmtTime, relTime, startOfDay, DAY } from '../../lib/jobs/time.js';
import { ACTIVE_STATUSES } from '../../lib/jobs/constants.js';
import { useStore, api, refresh, upsert, type App, type Reminder } from './store';
import { Toasts, Loading, Banner, Empty, PayBadge, StatusPill, Prio, Ico, toast, toastErr, appUrl, jhref, useShowRed, RedToggle } from './ui';
import ApplyKitPanel, { openApply } from './ApplyKit';

const KIND_ICON: Record<string, string> = { follow_up: 'send', thank_you: 'mail', prep: 'book', offer_deadline: 'clock', stale: 'clock', custom: 'bell' };

export function ReminderRow({ r, app, tz, compact = false }: { r: Reminder; app?: App; tz: string; compact?: boolean }) {
  const due = effectiveDue(r);
  const act = async (body: any, msg: string, undoBody: any) => {
    try {
      const { item } = await api(`reminders/${r.id}`, { method: 'PATCH', body });
      upsert('reminders', item);
      toast(msg, { undo: async () => { const u = await api(`reminders/${r.id}`, { method: 'PATCH', body: undoBody }); upsert('reminders', u.item); } });
    } catch (e) { toastErr(e); }
  };
  return (
    <li class={`jx-rem jx-rem--${r.kind} ${due < Date.now() ? 'is-due' : ''}`} data-testid="reminder">
      <span class="jx-rem__ico"><Ico n={KIND_ICON[r.kind] || 'bell'} /></span>
      <div class="jx-rem__main">
        <a class="jx-rem__title" href={r.application_id ? appUrl(r.application_id, r.round_id ? '#rounds' : '') : jhref('')}>{r.title}</a>
        {!compact && r.body && <p class="jx-rem__body">{r.body}</p>}
        <p class="jx-rem__meta">{due < Date.now() ? 'Due ' : ''}{fmtDateTime(due, tz)} · {relTime(due)}{r.snoozed_until ? ' · snoozed' : ''}{app ? '' : ''}</p>
      </div>
      <div class="jx-rem__act">
        <button type="button" class="btn btn--sm" onClick={() => act({ status: 'done' }, 'Marked done', { status: 'pending' })} aria-label={`Done: ${r.title}`}><Ico n="check" />Done</button>
        <details class="jx-menu">
          <summary class="btn btn--sm btn--ghost" aria-label={`Snooze: ${r.title}`}><Ico n="clock" />Snooze</summary>
          <div class="jx-menu__panel">
            {[['3h', '3 hours'], ['1d', 'Tomorrow'], ['3d', '3 days'], ['7d', '1 week']].map(([k, l]) => (
              <button type="button" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; act({ snooze: k }, `Snoozed — ${l.toLowerCase()}`, { snoozed_until: r.snoozed_until, status: 'pending' }); }}>{l}</button>))}
            <button type="button" onClick={(e) => { (e.currentTarget.closest('details') as HTMLDetailsElement).open = false; act({ status: 'dismissed' }, 'Dismissed', { status: 'pending' }); }}>Dismiss</button>
          </div>
        </details>
      </div>
    </li>
  );
}

export default function TodayApp() {
  const s = useStore();
  const [showRed, setShowRed] = useShowRed();
  const [kitApp, setKitApp] = useState<App | null>(null);
  if (!s.ready) return <Loading s={s} />;
  const tz = s.settings?.timezone || 'Asia/Kolkata';
  const now = Date.now();
  const target = s.settings?.target;
  const apps = s.applications;
  const byId = new Map(apps.map((a) => [a.id, a]));
  const sod: number = startOfDay(now, tz) ?? now;
  const pending = s.reminders.filter((r) => r.status === 'pending' && (!r.application_id || byId.has(r.application_id)));
  const dueNow = pending.filter((r) => effectiveDue(r) <= sod + DAY).sort((a, b) => effectiveDue(a) - effectiveDue(b));
  const upcoming = pending.filter((r) => effectiveDue(r) > sod + DAY && effectiveDue(r) <= now + 7 * DAY).sort((a, b) => effectiveDue(a) - effectiveDue(b));
  const interviews = s.rounds.filter((r) => r.scheduled_at && r.status === 'scheduled' && r.scheduled_at >= now - 2 * 3600e3 && r.scheduled_at < sod + 2 * DAY && byId.has(r.application_id)).sort((a, b) => a.scheduled_at! - b.scheduled_at!);
  const wishAll = apps.filter((a) => a.status === 'wishlist');
  const wishVis = (showRed ? wishAll : wishAll.filter((a) => evaluatePay(a, target).level !== 'red'))
    .sort((a, b) => a.priority.localeCompare(b.priority) || b.created_at - a.created_at);
  const hiddenRed = wishAll.length - wishVis.length;
  const staleIds = new Set(pending.filter((r) => r.kind === 'stale').map((r) => r.application_id));
  const week = weeklyStats(apps, s.settings?.weeklyGoal ?? 15, now, tz);
  const f = funnel(apps);
  const active = apps.filter((a) => ACTIVE_STATUSES.includes(a.status)).length;

  if (!apps.length) {
    return (
      <div class="jx-today">
        <Toasts />
        <Empty title="Your job hunt starts here" actions={<>
          <a class="btn btn--primary" href={jhref('add/')}><Ico n="plus" />Add your first job</a>
          <a class="btn" href={jhref('settings/#target')}><Ico n="target" />Set target pay</a>
          <a class="btn btn--ghost" href={jhref('kit/')}><Ico n="kit" />Fill the Apply Kit</a></>}>
          <ol class="jx-steps">
            <li><strong>Set your target pay</strong> — every job gets a 🟢/🟡/🔴 badge; 🔴 below-target jobs are hidden by default.</li>
            <li><strong>Capture jobs in seconds</strong> — paste a link (LinkedIn, Naukri, careers pages…) or the JD text.</li>
            <li><strong>Apply with the Apply Kit</strong> — résumé, copy-ready answers, templates; tap “I applied” and the follow-up is scheduled.</li>
            <li><strong>Turn on notifications</strong> in Settings to get nudged on your phone.</li>
          </ol>
        </Empty>
      </div>
    );
  }

  return (
    <div class="jx-today">
      <Toasts />
      <Banner s={s} />
      <section class="jx-stats" aria-label="This week">
        <div class="jx-stat jx-stat--goal">
          <p class="jx-stat__k">Applications this week</p>
          <p class="jx-stat__v"><span data-testid="week-count">{week.thisWeek}</span><small>/ {week.goal}</small></p>
          <div class="bar" role="progressbar" aria-valuenow={week.thisWeek} aria-valuemin={0} aria-valuemax={week.goal} aria-label="Weekly goal"><span style={`width:${week.pct}%`} /></div>
          <p class="jx-stat__s">{week.remaining ? `${week.remaining} to go` : 'Goal met 🎉'}</p>
        </div>
        <div class="jx-stat"><p class="jx-stat__k">Streak</p><p class="jx-stat__v"><Ico n="flame" />{week.streak}<small>wk</small></p><p class="jx-stat__s">weeks hitting the goal</p></div>
        <div class="jx-stat jx-stat--funnel"><p class="jx-stat__k">Funnel</p>
          <p class="jx-funnel"><span><b>{f.applied}</b> applied</span><span><b>{f.responded}</b> replied</span><span><b>{f.interviews}</b> interviews</span><span><b>{f.offers}</b> offers</span></p>
          <p class="jx-stat__s">{active} active</p></div>
      </section>

      <div class="jx-cols">
        <section class="jx-panel" aria-labelledby="h-due">
          <h2 id="h-due" class="jx-h2"><Ico n="bell" />Due today <span class="jx-count">{dueNow.length}</span></h2>
          {dueNow.length ? <ul class="jx-rems">{dueNow.map((r) => <ReminderRow r={r} app={byId.get(r.application_id || '')} tz={tz} />)}</ul>
            : <p class="jx-none">Nothing due. Follow-ups, thank-you notes and prep nudges appear here automatically.</p>}
        </section>

        <section class="jx-panel" aria-labelledby="h-int">
          <h2 id="h-int" class="jx-h2"><Ico n="cal" />Interviews today & tomorrow <span class="jx-count">{interviews.length}</span></h2>
          {interviews.length ? <ul class="jx-list">{interviews.map((r) => { const a = byId.get(r.application_id)!; return (
            <li class="jx-li"><a href={appUrl(a.id, '#rounds')}><strong>{fmtTime(r.scheduled_at!, tz)}</strong> {r.scheduled_at! < sod + DAY ? 'today' : 'tomorrow'} — {r.title || r.kind} · {a.company_name}</a>
              {r.link && <a class="btn btn--sm" href={r.link} target="_blank" rel="noopener noreferrer"><Ico n="ext" />Join</a>}</li>); })}</ul>
            : <p class="jx-none">No interviews in the next two days. <a href={jhref('interviews/')}>All interviews →</a></p>}
        </section>
      </div>

      <section class="jx-panel" aria-labelledby="h-apply">
        <div class="jx-panel__head">
          <h2 id="h-apply" class="jx-h2"><Ico n="send" />To apply <span class="jx-count">{wishVis.length}</span></h2>
          <RedToggle show={showRed} set={setShowRed} hidden={hiddenRed} />
        </div>
        {wishVis.length ? <ul class="jx-list">{wishVis.slice(0, 8).map((a) => (
          <li class="jx-li" data-testid="to-apply">
            <PayBadge app={a} target={target} /><Prio p={a.priority} />
            <a class="jx-li__t" href={appUrl(a.id)}><strong>{a.company_name}</strong> — {a.role}</a>
            <button type="button" class="btn btn--sm btn--primary" onClick={() => { openApply(a); setKitApp(a); }}><Ico n="ext" />Apply</button>
          </li>))}</ul>
          : <p class="jx-none">{hiddenRed ? `${hiddenRed} wishlist job(s) are below your target pay and hidden.` : 'Wishlist is empty.'} <a href={jhref('add/')}>Add a job →</a></p>}
      </section>

      {staleIds.size > 0 && (
        <section class="jx-panel" aria-labelledby="h-stale">
          <h2 id="h-stale" class="jx-h2"><Ico n="clock" />No reply in {s.settings?.rules?.staleDays ?? 14}+ days</h2>
          <ul class="jx-list">{[...staleIds].map((id) => byId.get(id!)).filter(Boolean).map((a) => (
            <li class="jx-li"><StatusPill s={a!.status} /><a class="jx-li__t" href={appUrl(a!.id)}>{a!.company_name} — {a!.role}</a>
              <button type="button" class="btn btn--sm" onClick={async () => {
                const prev = a!.status;
                try { await api(`applications/${a!.id}/status`, { body: { status: 'ghosted', note: 'No reply' } }); await refresh();
                  toast(`${a!.company_name} marked Ghosted`, { undo: async () => { await api(`applications/${a!.id}/status`, { body: { status: prev, note: 'Undo ghosted' } }); await refresh(); } }); } catch (e) { toastErr(e); }
              }}>Mark ghosted</button></li>))}</ul>
        </section>
      )}

      <section class="jx-panel" aria-labelledby="h-next">
        <h2 id="h-next" class="jx-h2"><Ico n="clock" />Next 7 days <span class="jx-count">{upcoming.length}</span></h2>
        {upcoming.length ? <ul class="jx-rems">{upcoming.map((r) => <ReminderRow r={r} tz={tz} compact />)}</ul> : <p class="jx-none">Nothing scheduled this week.</p>}
      </section>
      <ApplyKitPanel app={kitApp} s={s} open={!!kitApp} onClose={() => setKitApp(null)} />
    </div>
  );
}
