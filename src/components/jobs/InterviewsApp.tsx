// Interviews: upcoming rounds grouped by day (IST), past rounds, calendar export (.ics / Google Calendar).
import { useState } from 'preact/hooks';
import { ROUND_KINDS } from '../../lib/jobs/constants.js';
import { googleCalendarUrl, roundEvent } from '../../lib/jobs/ics.js';
import { fmtDay, fmtTime, dayKey, relTime, fmtDate } from '../../lib/jobs/time.js';
import { useStore, apiUrl } from './store';
import { Toasts, Loading, Empty, Ico, appUrl, jhref, StatusPill } from './ui';

const kindLabel = (k: string) => ROUND_KINDS.find((r: any) => r.id === k)?.label ?? k;

export default function InterviewsApp() {
  const s = useStore();
  const [past, setPast] = useState(false);
  if (!s.ready) return <Loading s={s} />;
  const tz = s.settings?.timezone || 'Asia/Kolkata';
  const byId = new Map(s.applications.map((a) => [a.id, a]));
  const now = Date.now();
  const rounds = s.rounds.filter((r) => byId.has(r.application_id) && r.status !== 'cancelled');
  const upcoming = rounds.filter((r) => r.scheduled_at && r.scheduled_at >= now - 3 * 3600e3 && r.status === 'scheduled').sort((a, b) => a.scheduled_at! - b.scheduled_at!);
  const unscheduled = rounds.filter((r) => !r.scheduled_at && r.status === 'scheduled');
  const done = rounds.filter((r) => r.scheduled_at && (r.scheduled_at < now - 3 * 3600e3 || r.status === 'done')).sort((a, b) => b.scheduled_at! - a.scheduled_at!);
  const groups = new Map<string, typeof upcoming>();
  for (const r of upcoming) { const k = dayKey(r.scheduled_at!, tz); groups.set(k, [...(groups.get(k) || []), r]); }
  if (!rounds.length) return <><Toasts /><Empty title="No interviews yet" actions={<a class="btn" href={jhref('board/')}>Open the board</a>}>Open an application and use <b>Add round</b> when an interview is scheduled. You’ll get a prep list from Prep OS, a nudge 3 days before, a thank-you reminder after, and an “Add to calendar” file.</Empty></>;
  return (
    <div class="jx-interviews">
      <Toasts />
      <div class="jx-toolbar">
        <a class="btn btn--sm" href={apiUrl('calendar.ics')} download><Ico n="cal" />All upcoming (.ics)</a>
        <label class="jx-toggle"><input type="checkbox" checked={past} onChange={(e) => setPast((e.target as HTMLInputElement).checked)} /><span>Show past rounds ({done.length})</span></label>
      </div>
      {!upcoming.length && <p class="jx-none">No upcoming interviews.</p>}
      {[...groups.entries()].map(([k, list]) => (
        <section class="jx-panel" aria-label={fmtDay(list[0].scheduled_at!, tz)}>
          <h2 class="jx-h2">{fmtDay(list[0].scheduled_at!, tz)} <small class="muted">{relTime(list[0].scheduled_at!)}</small></h2>
          <ul class="jx-list">{list.map((r) => { const a = byId.get(r.application_id)!; return (
            <li class="jx-li jx-li--round" data-testid="interview">
              <span class="jx-time">{fmtTime(r.scheduled_at!, tz)}</span>
              <a class="jx-li__t" href={appUrl(a.id, '#rounds')}><strong>{a.company_name}</strong> — {r.title || kindLabel(r.kind)} <small class="muted">{kindLabel(r.kind)} · {r.duration_min} min{r.interviewer ? ` · ${r.interviewer}` : ''}</small></a>
              <span class="btn-row">
                {r.link && /^https?:/.test(r.link) && <a class="btn btn--sm" href={r.link} target="_blank" rel="noopener noreferrer"><Ico n="ext" />Join</a>}
                <a class="btn btn--sm" href={apiUrl(`rounds/${r.id}/ics`)} download><Ico n="cal" />.ics</a>
                <a class="btn btn--sm btn--ghost" href={googleCalendarUrl(roundEvent(r, a, location.origin))} target="_blank" rel="noopener noreferrer">Google</a>
                <a class="btn btn--sm btn--ghost" href={appUrl(a.id, '#rounds')}><Ico n="book" />Prep</a>
              </span>
            </li>); })}</ul>
        </section>
      ))}
      {unscheduled.length > 0 && <section class="jx-panel"><h2 class="jx-h2">Date not set</h2><ul class="jx-list">{unscheduled.map((r) => { const a = byId.get(r.application_id)!; return <li class="jx-li"><a class="jx-li__t" href={appUrl(a.id, '#rounds')}>{a.company_name} — {r.title || kindLabel(r.kind)}</a></li>; })}</ul></section>}
      {past && <section class="jx-panel"><h2 class="jx-h2">Past rounds</h2><ul class="jx-list">{done.map((r) => { const a = byId.get(r.application_id)!; return (
        <li class="jx-li"><span class="jx-time">{fmtDate(r.scheduled_at!, tz)}</span><a class="jx-li__t" href={appUrl(a.id, '#rounds')}>{a.company_name} — {r.title || kindLabel(r.kind)}</a>
          {r.outcome !== 'pending' ? <span class={`chip ${r.outcome === 'passed' ? 'chip--done' : 'chip--advanced'}`}>{r.outcome}</span> : <StatusPill s={a.status} />}</li>); })}</ul></section>}
    </div>
  );
}
