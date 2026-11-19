// Table / list view: filter (stage, source, priority, pay), search, sort. Rows collapse into cards on phones.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { STATUSES, ACTIVE_STATUSES, TERMINAL_STATUSES, PRIORITIES } from '../../lib/jobs/constants.js';
import { evaluatePay, payText } from '../../lib/jobs/pay.js';
import { fmtDate, relTime } from '../../lib/jobs/time.js';
import { useStore, apiUrl } from './store';
import { Toasts, Loading, Banner, Empty, PayBadge, StatusPill, Prio, Ico, appUrl, jhref, useShowRed, RedToggle, srcLabel, sourceOptions } from './ui';

const SORTS: Record<string, [string, (a: any, b: any) => number]> = {
  updated: ['Recently updated', (a, b) => b.updated_at - a.updated_at],
  applied: ['Applied date', (a, b) => (b.applied_at || 0) - (a.applied_at || 0)],
  company: ['Company A–Z', (a, b) => a.company_name.localeCompare(b.company_name)],
  pay: ['Pay (high → low)', (a, b) => (b.pay_max ?? b.pay_min ?? -1) - (a.pay_max ?? a.pay_min ?? -1)],
  priority: ['Priority', (a, b) => a.priority.localeCompare(b.priority) || b.updated_at - a.updated_at],
  stage: ['Stage', (a, b) => STATUSES.findIndex((s: any) => s.id === a.status) - STATUSES.findIndex((s: any) => s.id === b.status)],
};

export default function ListApp() {
  const s = useStore();
  const [showRed, setShowRed] = useShowRed();
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('open');
  const [source, setSource] = useState('');
  const [prio, setPrio] = useState('');
  const [pay, setPay] = useState('');
  const [sort, setSort] = useState('updated');
  useEffect(() => { const p = new URLSearchParams(location.search); if (p.get('q')) setQ(p.get('q')!); if (p.get('stage')) setStage(p.get('stage')!); }, []);
  const target = s.settings?.target;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.applications.filter((a) => {
      if (stage === 'open' && TERMINAL_STATUSES.includes(a.status)) return false;
      if (stage === 'active' && !ACTIVE_STATUSES.includes(a.status)) return false;
      if (stage === 'closed' && !TERMINAL_STATUSES.includes(a.status)) return false;
      if (!['open', 'active', 'closed', 'all'].includes(stage) && a.status !== stage) return false;
      if (source && a.source !== source) return false;
      if (prio && a.priority !== prio) return false;
      const lvl = evaluatePay(a, target).level;
      if (pay && lvl !== pay) return false;
      if (!showRed && !pay && lvl === 'red') return false;
      if (needle && !`${a.company_name} ${a.role} ${a.location} ${(a.tags || []).join(' ')} ${a.source_detail} ${a.recruiter_name} ${a.referral_name}`.toLowerCase().includes(needle)) return false;
      return true;
    }).sort(SORTS[sort][1]);
  }, [s.applications, q, stage, source, prio, pay, sort, showRed, target]);
  if (!s.ready) return <Loading s={s} />;
  const hiddenRed = s.applications.filter((a) => evaluatePay(a, target).level === 'red').length;
  const tz = s.settings?.timezone;
  return (
    <div class="jx-listview">
      <Toasts />
      <Banner s={s} />
      <div class="jx-filters" role="search">
        <label class="jx-field jx-field--grow"><span>Search</span><input type="search" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} placeholder="Company, role, tag, recruiter…" data-testid="list-search" /></label>
        <label class="jx-field"><span>Stage</span><select value={stage} onChange={(e) => setStage((e.target as HTMLSelectElement).value)}>
          <option value="open">Open (not closed)</option><option value="active">In process</option><option value="closed">Closed</option><option value="all">All</option>
          {STATUSES.map((x: any) => <option value={x.id}>{x.label}</option>)}</select></label>
        <label class="jx-field"><span>Source</span><select value={source} onChange={(e) => setSource((e.target as HTMLSelectElement).value)}><option value="">All</option>{sourceOptions(s.settings).map((o: any) => <option value={o.id}>{o.label}</option>)}</select></label>
        <label class="jx-field"><span>Priority</span><select value={prio} onChange={(e) => setPrio((e.target as HTMLSelectElement).value)}><option value="">All</option>{PRIORITIES.map((p: string) => <option>{p}</option>)}</select></label>
        <label class="jx-field"><span>Pay</span><select value={pay} onChange={(e) => setPay((e.target as HTMLSelectElement).value)}><option value="">Any</option><option value="green">🟢 Meets</option><option value="yellow">🟡 Near / unknown</option><option value="red">🔴 Below</option></select></label>
        <label class="jx-field"><span>Sort</span><select value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value)}>{Object.entries(SORTS).map(([k, [l]]) => <option value={k}>{l}</option>)}</select></label>
      </div>
      <div class="jx-toolbar">
        <RedToggle show={showRed} set={setShowRed} hidden={pay ? 0 : hiddenRed} />
        <span class="jx-toolbar__hint muted" aria-live="polite">{rows.length} shown</span>
        <span class="topbar__spacer" />
        <a class="btn btn--sm" href={apiUrl('export.csv')} download><Ico n="down" />CSV</a>
        <a class="btn btn--sm" href={apiUrl('export.json')} download><Ico n="down" />JSON</a>
      </div>
      {!s.applications.length ? <Empty title="No applications yet" actions={<a class="btn btn--primary" href={jhref('add/')}><Ico n="plus" />Add a job</a>}>Capture a job by URL or pasted JD; it shows up here with filters for stage, source, priority and pay.</Empty>
        : !rows.length ? <Empty title="Nothing matches these filters">Try “All” stages, clear the search, or tick “Show 🔴”.</Empty> : (
        <table class="jx-table" data-testid="jobs-table">
          <thead><tr><th scope="col"><span class="sr-only">Pay</span></th><th scope="col">Company · Role</th><th scope="col">Stage</th><th scope="col">Pay</th><th scope="col">Source</th><th scope="col">Pri</th><th scope="col">Applied</th><th scope="col">Activity</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr data-testid="job-row" data-id={a.id}>
                <td class="jx-td-pay"><PayBadge app={a} target={target} /></td>
                <td class="jx-td-main"><a href={appUrl(a.id)}><strong>{a.company_name}</strong><span>{a.role}</span></a>{a.location && <small class="muted">{a.location}</small>}</td>
                <td data-label="Stage"><StatusPill s={a.status} /></td>
                <td data-label="Pay">{payText(a)}</td>
                <td data-label="Source">{srcLabel(a.source, s.settings)}</td>
                <td data-label="Priority"><Prio p={a.priority} /></td>
                <td data-label="Applied">{a.applied_at ? fmtDate(a.applied_at, tz) : '—'}</td>
                <td data-label="Activity">{a.last_activity_at ? relTime(a.last_activity_at) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
