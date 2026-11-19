// Application record: header + actions, interview rounds (calendar, prep list), timeline, reminders, files, JD snapshot.
import { useEffect, useState } from 'preact/hooks';
import { STATUSES, ROUND_KINDS, ROUND_STATUS, ROUND_OUTCOME, statusLabel, FILE_KINDS } from '../../lib/jobs/constants.js';
import { canTransition } from '../../lib/jobs/status.js';
import { prepTopics } from '../../lib/jobs/prep.js';
import { googleCalendarUrl, roundEvent } from '../../lib/jobs/ics.js';
import { fmtDateTime, fmtDate, toLocalInput, fromLocalInput, relTime } from '../../lib/jobs/time.js';
import { useStore, api, refresh, apiUrl, loadTopics, type App, type Round } from './store';
import { Toasts, Loading, Empty, PayBadge, StatusPill, Prio, Ico, Modal, toast, toastErr, jhref, srcLabel, fmtSize, qs, CopyBtn } from './ui';
import ApplyKitPanel, { openApply, TemplateBox } from './ApplyKit';
import AppForm from './AppForm';
import { ReminderRow } from './TodayApp';
import { href } from '../../lib/url';

const kindLabel = (k: string) => ROUND_KINDS.find((r: any) => r.id === k)?.label ?? k;
const EV_ICON: Record<string, string> = { created: 'plus', status: 'chev', applied: 'send', note: 'edit', email: 'mail', call: 'bell', message: 'mail', round: 'cal', offer: 'target', file: 'file', reminder: 'check', other: 'edit' };

function PrepList({ round, app }: { round: Round; app: App }) {
  const [topics, setTopics] = useState<any[] | null>(null);
  useEffect(() => { void loadTopics().then(setTopics); }, []);
  if (!topics) return <p class="muted">Loading Prep OS topics…</p>;
  const list = prepTopics(round, app, topics, 8);
  if (!list.length) return <p class="muted">No matching Prep OS topics — add tags or paste the JD to get suggestions.</p>;
  return <ul class="jx-prep" data-testid="prep-list">{list.map((t: any) => <li><a href={t.url}>{t.title}</a> <small class="muted">{t.why.join(', ')}</small></li>)}</ul>;
}

function RoundForm({ app, round, tz, onDone }: { app: App; round?: Round; tz: string; onDone: () => void }) {
  const [d, setD] = useState<any>(round ? { ...round, when: toLocalInput(round.scheduled_at, tz) } : { kind: 'tech', title: '', when: '', duration_min: 60, interviewer: '', link: '', status: 'scheduled', outcome: 'pending', feedback: '' });
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setD({ ...d, [k]: e.target.value });
  return (
    <form class="jx-form" data-testid="round-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const body = { kind: d.kind, title: d.title || kindLabel(d.kind), scheduled_at: d.when ? fromLocalInput(d.when, tz) : null, duration_min: Number(d.duration_min) || 60, interviewer: d.interviewer, link: d.link, status: d.status, outcome: d.outcome, feedback: d.feedback };
      try {
        if (round) await api(`rounds/${round.id}`, { method: 'PATCH', body });
        else await api('rounds', { body: { ...body, application_id: app.id } });
        await refresh(); toast(round ? 'Round updated' : 'Round added — prep & thank-you reminders scheduled'); onDone();
      } catch (err) { toastErr(err); } finally { setBusy(false); }
    }}>
      <div class="jx-grid2">
        <label class="jx-field"><span>Type</span><select value={d.kind} onChange={set('kind')} name="kind">{ROUND_KINDS.map((k: any) => <option value={k.id}>{k.label}</option>)}</select></label>
        <label class="jx-field"><span>Title</span><input value={d.title} onInput={set('title')} maxLength={120} placeholder="e.g. Round 2 — System design" name="title" /></label>
        <label class="jx-field"><span>Date & time (IST)</span><input type="datetime-local" value={d.when} onInput={set('when')} name="when" /></label>
        <label class="jx-field"><span>Duration (min)</span><input type="number" min="5" max="600" value={d.duration_min} onInput={set('duration_min')} /></label>
        <label class="jx-field"><span>Interviewer</span><input value={d.interviewer} onInput={set('interviewer')} maxLength={160} /></label>
        <label class="jx-field"><span>Meeting link / place</span><input value={d.link} onInput={set('link')} maxLength={500} placeholder="https://meet…" /></label>
        {round && <label class="jx-field"><span>Status</span><select value={d.status} onChange={set('status')}>{ROUND_STATUS.map((x: string) => <option>{x}</option>)}</select></label>}
        {round && <label class="jx-field"><span>Outcome</span><select value={d.outcome} onChange={set('outcome')}>{ROUND_OUTCOME.map((x: string) => <option>{x}</option>)}</select></label>}
      </div>
      {round && <label class="jx-field"><span>Feedback / reflection</span><textarea rows={3} value={d.feedback} onInput={set('feedback')} maxLength={10000} /></label>}
      <div class="btn-row"><button class="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : round ? 'Save round' : 'Add round'}</button><button class="btn btn--ghost" type="button" onClick={onDone}>Cancel</button></div>
    </form>
  );
}

export default function DetailApp() {
  const s = useStore();
  const id = qs('id') || '';
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState(false);
  const [kit, setKit] = useState(false);
  const [compose, setCompose] = useState<{ key: string; extra?: any } | null>(null);
  const [roundForm, setRoundForm] = useState<Round | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => { try { setD(await api(`applications/${encodeURIComponent(id)}`)); setErr(''); } catch (e: any) { setErr(e.status === 404 ? 'not-found' : e.message); } };
  useEffect(() => { if (id) void load(); else setErr('not-found'); }, [id, s.applications, s.reminders, s.rounds, s.files]);
  useEffect(() => { if (d && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, [!!d]);
  if (d?.deleted) return <><Toasts /><Empty title="Application deleted" actions={<a class="btn" href={jhref('board/')}>Back to board</a>}>Use <b>Undo</b> in the message below to restore it (8 s).</Empty></>;
  if (err === 'not-found') return <><Toasts /><Empty title="Application not found" actions={<a class="btn" href={jhref('list/')}>All applications</a>}>It may have been deleted.</Empty></>;
  if (!s.ready || !d) return err ? <p role="alert">{err}</p> : <Loading s={s} />;
  const app: App = d.application;
  const tz = s.settings?.timezone || 'Asia/Kolkata';
  const resume = s.resumes.find((r) => r.id === app.resume_id);

  const move = async (to: string) => {
    const from = app.status;
    let offer_deadline: number | undefined;
    try {
      await api(`applications/${app.id}/status`, { body: { status: to, ...(offer_deadline ? { offer_deadline } : {}) } });
      await refresh();
      toast(`${statusLabel(from)} → ${statusLabel(to)}`, { undo: async () => { await api(`applications/${app.id}/status`, { body: { status: from, undo: true } }); await refresh(); } });
    } catch (e) { toastErr(e); }
  };
  const del = async () => {
    try {
      await api(`applications/${app.id}`, { method: 'DELETE' });
      await refresh();
      let undone = false;
      setD({ ...d, deleted: true });
      toast(`Deleted ${app.company_name} — ${app.role}`, { undo: async () => { undone = true; await api(`applications/${app.id}/restore`, { method: 'POST', body: {} }); await refresh(); setErr(''); await load(); } });
      setTimeout(() => { if (!undone) location.href = jhref('board/'); }, 8200);
    } catch (e) { toastErr(e); }
  };

  return (
    <div class="jx-detail">
      <Toasts />
      <header class="jx-dh">
        <p class="eyebrow"><a href={jhref('board/')}>Board</a> › {statusLabel(app.status)}</p>
        <h1 class="jx-dh__title"><span>{app.company_name}</span> <small>{app.role}</small></h1>
        <div class="jx-dh__meta">
          <StatusPill s={app.status} /><Prio p={app.priority} /><PayBadge app={app} target={s.settings?.target} full />
          <span class="chip">{srcLabel(app.source, s.settings)}{app.source_detail ? ` · ${app.source_detail}` : ''}</span>
          {app.location && <span class="chip">{app.location}{app.work_mode ? ` · ${app.work_mode}` : ''}</span>}
          {app.applied_at && <span class="chip">Applied {fmtDate(app.applied_at, tz)}</span>}
          {resume && <span class="chip"><Ico n="file" />{resume.name}</span>}
        </div>
        <div class="btn-row jx-dh__act">
          {(app.apply_url || app.url) && <button type="button" class="btn btn--primary" data-testid="apply-btn" onClick={() => { openApply(app); setKit(true); }}><Ico n="ext" />Apply</button>}
          <button type="button" class="btn" onClick={() => setKit(true)}><Ico n="kit" />Apply Kit</button>
          <button type="button" class="btn" onClick={() => setCompose({ key: app.status === 'wishlist' ? (app.referral_name ? 'referral_ask' : 'cold_email') : app.status === 'offer' ? 'offer_negotiation' : 'follow_up' })}><Ico n="mail" />Compose email</button>
          <button type="button" class="btn" onClick={() => setEdit(true)}><Ico n="edit" />Edit</button>
          <label class="jx-move jx-move--lg"><span class="sr-only">Move to stage</span>
            <select value="" onChange={(e) => { const v = (e.target as HTMLSelectElement).value; (e.target as HTMLSelectElement).value = ''; if (v) void move(v); }} data-testid="detail-move">
              <option value="">Move to…</option>{STATUSES.filter((x: any) => x.id !== app.status).map((x: any) => <option value={x.id} disabled={!canTransition(app.status, x.id).ok}>{x.label}</option>)}</select></label>
          <button type="button" class="btn btn--ghost jx-danger" onClick={del}><Ico n="trash" />Delete</button>
        </div>
        {app.status === 'offer' && (
          <div class="jx-offer">
            <label class="jx-field"><span>Offer answer deadline (IST)</span>
              <input type="datetime-local" value={toLocalInput(app.offer_deadline, tz)} onChange={async (e) => { try { await api(`applications/${app.id}`, { method: 'PATCH', body: { offer_deadline: fromLocalInput((e.target as HTMLInputElement).value, tz) } }); await refresh(); toast('Deadline saved — you get a reminder 48 h before'); } catch (er) { toastErr(er); } }} data-testid="offer-deadline" /></label>
            <a class="btn btn--sm" href={href('/lab/offer-calculator/')}>Offer calculator</a>
            <a class="btn btn--sm btn--ghost" href={href('/learn/salary/negotiation-playbook/')}>Salary playbook</a>
          </div>
        )}
      </header>

      <nav class="jx-anchors" aria-label="Sections"><a href="#rounds">Rounds</a><a href="#reminders">Reminders</a><a href="#timeline">Timeline</a><a href="#files">Files</a><a href="#jd">JD & notes</a></nav>

      <section id="rounds" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="cal" />Interview rounds <span class="jx-count">{d.rounds.length}</span></h2>
          <button type="button" class="btn btn--sm" onClick={() => setRoundForm('new')} data-testid="add-round"><Ico n="plus" />Add round</button></div>
        {roundForm === 'new' && <RoundForm app={app} tz={tz} onDone={() => setRoundForm(null)} />}
        {!d.rounds.length && roundForm !== 'new' && <p class="jx-none">No rounds yet. Add one when an interview is scheduled — you get a prep list, a prep nudge 3 days before, a thank-you reminder 2 h after, and a calendar file.</p>}
        <ol class="jx-rounds">
          {d.rounds.map((r: Round) => roundForm && roundForm !== 'new' && roundForm.id === r.id ? <li class="jx-round"><RoundForm app={app} round={r} tz={tz} onDone={() => setRoundForm(null)} /></li> : (
            <li class={`jx-round jx-round--${r.status}`} data-testid="round">
              <div class="jx-round__head">
                <strong>{r.title || kindLabel(r.kind)}</strong><span class="chip">{kindLabel(r.kind)}</span>
                {r.status !== 'scheduled' && <span class="chip">{r.status}</span>}{r.outcome !== 'pending' && <span class={`chip ${r.outcome === 'passed' ? 'chip--done' : 'chip--advanced'}`}>{r.outcome}</span>}
              </div>
              <p class="jx-round__when">{r.scheduled_at ? <>{fmtDateTime(r.scheduled_at, tz)} IST · {r.duration_min} min · {relTime(r.scheduled_at)}</> : 'Date not set'}{r.interviewer ? ` · with ${r.interviewer}` : ''}</p>
              {r.feedback && <p class="jx-round__fb">{r.feedback}</p>}
              <div class="btn-row">
                {r.link && /^https?:/.test(r.link) && <a class="btn btn--sm" href={r.link} target="_blank" rel="noopener noreferrer"><Ico n="ext" />Join</a>}
                {r.scheduled_at && <a class="btn btn--sm" href={apiUrl(`rounds/${r.id}/ics`)} download data-testid="ics-download"><Ico n="cal" />.ics</a>}
                {r.scheduled_at && <a class="btn btn--sm" href={googleCalendarUrl(roundEvent(r, app, location.origin))} target="_blank" rel="noopener noreferrer">Google Calendar</a>}
                <button type="button" class="btn btn--sm" onClick={() => setCompose({ key: 'thank_you', extra: { interviewer: (r.interviewer || '').split(/\s+/)[0] || 'there', round: r.title || kindLabel(r.kind) } })}><Ico n="mail" />Thank-you</button>
                <button type="button" class="btn btn--sm btn--ghost" onClick={() => setRoundForm(r)}><Ico n="edit" />Edit</button>
                <button type="button" class="btn btn--sm btn--ghost jx-danger" aria-label={`Delete round ${r.title}`} onClick={async () => {
                  try { await api(`rounds/${r.id}`, { method: 'DELETE' }); await refresh();
                    const { id: rid, application_id, kind, title, scheduled_at, duration_min, interviewer, link, location: loc, status, outcome, feedback, notes } = r as any;
                    toast('Round deleted', { undo: async () => { await api('rounds', { body: { id: rid, application_id, kind, title, scheduled_at, duration_min, interviewer, link, location: loc, status, outcome, feedback, notes } }); await refresh(); } });
                  } catch (e) { toastErr(e); } }}><Ico n="trash" /></button>
              </div>
              {r.status === 'scheduled' && <details class="jx-prepbox" open={!!r.scheduled_at && r.scheduled_at > Date.now() && r.scheduled_at - Date.now() < 4 * 86400e3}><summary><Ico n="book" />Prep for this interview</summary><PrepList round={r} app={app} /></details>}
            </li>))}
        </ol>
      </section>

      <section id="reminders" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="bell" />Reminders</h2><AddReminder app={app} tz={tz} /></div>
        {d.reminders.filter((r: any) => r.status === 'pending').length ? <ul class="jx-rems">{d.reminders.filter((r: any) => r.status === 'pending').map((r: any) => <ReminderRow r={r} tz={tz} />)}</ul> : <p class="jx-none">No pending reminders.</p>}
      </section>

      <section id="timeline" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="clock" />Timeline</h2></div>
        <AddEvent app={app} tz={tz} />
        <ol class="jx-timeline" data-testid="timeline">
          {d.events.map((e: any) => (
            <li class={`jx-ev jx-ev--${e.kind}`}>
              <span class="jx-ev__ico"><Ico n={EV_ICON[e.kind] || 'edit'} /></span>
              <div><p class="jx-ev__t">{e.title}</p>{e.body && <p class="jx-ev__b">{e.body}</p>}<p class="jx-ev__m">{fmtDateTime(e.at, tz)}</p></div>
              {['note', 'email', 'call', 'message', 'other'].includes(e.kind) && <button type="button" class="jx-icon-btn" aria-label="Delete entry" onClick={async () => {
                try { await api(`events/${e.id}`, { method: 'DELETE' }); await load(); toast('Entry deleted', { undo: async () => { await api(`applications/${app.id}/events`, { body: { id: e.id, kind: e.kind, title: e.title, body: e.body, at: e.at } }); await load(); } }); } catch (er) { toastErr(er); } }}><Ico n="trash" /></button>}
            </li>))}
        </ol>
      </section>

      <section id="files" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="file" />Files</h2><Upload app={app} onDone={refresh} /></div>
        {d.files.length ? <ul class="jx-list">{d.files.map((f: any) => (
          <li class="jx-li"><Ico n="file" /><span class="jx-li__t">{f.name} <small class="muted">{f.kind.replace('_', ' ')} · {fmtSize(f.size)}</small></span>
            <a class="btn btn--sm" href={apiUrl(`files/${f.id}/file`)} download={f.file_name}><Ico n="down" />Download</a>
            <button type="button" class="jx-icon-btn" aria-label={`Delete ${f.name}`} onClick={async () => { try { await api(`files/${f.id}`, { method: 'DELETE' }); await refresh(); toast('File deleted', { undo: async () => { await api(`files/${f.id}/restore`, { method: 'POST', body: {} }); await refresh(); } }); } catch (e) { toastErr(e); } }}><Ico n="trash" /></button></li>))}</ul>
          : <p class="jx-none">Attach the offer letter, JD PDF or anything else (PDF/DOCX, ≤ 10 MB).</p>}
      </section>

      <section id="jd" class="jx-panel">
        <h2 class="jx-h2"><Ico n="book" />JD snapshot & notes</h2>
        {app.notes && <div class="jx-notes"><h3>Notes</h3><p>{app.notes}</p></div>}
        {(app.recruiter_name || app.referral_name) && <p>{app.recruiter_name && <>Recruiter: <b>{app.recruiter_name}</b> {app.recruiter_email}{app.recruiter_email && <CopyBtn text={app.recruiter_email} what="recruiter email" />} </>}{app.referral_name && <> · Referral: <b>{app.referral_name}</b> {app.referral_contact}</>}</p>}
        {(app.tags || []).length > 0 && <p class="btn-row">{app.tags.map((t) => <a class="chip" href={jhref(`list/?q=${encodeURIComponent(t)}&stage=all`)}>#{t}</a>)}</p>}
        {app.jd_text ? <details class="jx-jd" open={app.jd_text.length < 1500}><summary>Job description ({Math.round(app.jd_text.length / 100) / 10}k chars)</summary><pre class="jx-jd__text">{app.jd_text}</pre></details> : <p class="jx-none">No JD saved. Paste it with Edit — postings disappear.</p>}
        {app.url && <p><a href={app.url} target="_blank" rel="noopener noreferrer"><Ico n="link" />Original posting</a></p>}
      </section>

      <Modal open={edit} onClose={() => setEdit(false)} title="Edit application" wide>
        <AppForm initial={app} settings={s.settings} busy={busy} onCancel={() => setEdit(false)} onSubmit={async (v) => {
          setBusy(true);
          try { await api(`applications/${app.id}`, { method: 'PATCH', body: v }); await refresh(); setEdit(false); toast('Saved'); } catch (e) { toastErr(e); } finally { setBusy(false); }
        }} />
      </Modal>
      <Modal open={!!compose} onClose={() => setCompose(null)} title="Compose email" wide>
        {compose && <TemplateBox app={app} s={s} initialKey={compose.key} extra={compose.extra} />}
        <p class="jx-hint">Opens a prefilled draft in Gmail or your mail app — nothing is sent automatically. Log what you sent on the timeline.</p>
      </Modal>
      <ApplyKitPanel app={kit ? app : null} s={s} open={kit} onClose={() => setKit(false)} />
    </div>
  );
}

function AddEvent({ app, tz }: { app: App; tz: string }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState({ kind: 'note', title: '', body: '', when: '' });
  if (!open) return <div class="btn-row"><button type="button" class="btn btn--sm" onClick={() => setOpen(true)} data-testid="add-event"><Ico n="plus" />Log an update</button></div>;
  return (
    <form class="jx-form jx-form--inline" onSubmit={async (e) => {
      e.preventDefault();
      try { await api(`applications/${app.id}/events`, { body: { kind: d.kind, title: d.title, body: d.body, at: d.when ? fromLocalInput(d.when, tz) : Date.now() } }); await refresh(); setOpen(false); setD({ kind: 'note', title: '', body: '', when: '' }); toast('Logged'); } catch (er) { toastErr(er); }
    }}>
      <div class="jx-grid4">
        <label class="jx-field"><span>Type</span><select value={d.kind} onChange={(e) => setD({ ...d, kind: (e.target as HTMLSelectElement).value })}><option value="note">Note</option><option value="email">Email</option><option value="call">Call</option><option value="message">Message</option><option value="other">Other</option></select></label>
        <label class="jx-field jx-span3"><span>What happened *</span><input required maxLength={200} value={d.title} onInput={(e) => setD({ ...d, title: (e.target as HTMLInputElement).value })} placeholder="Recruiter called, asked for notice period" /></label>
      </div>
      <label class="jx-field"><span>Details</span><textarea rows={2} maxLength={10000} value={d.body} onInput={(e) => setD({ ...d, body: (e.target as HTMLTextAreaElement).value })} /></label>
      <div class="btn-row"><label class="jx-field"><span>When (default now)</span><input type="datetime-local" value={d.when} onInput={(e) => setD({ ...d, when: (e.target as HTMLInputElement).value })} /></label></div>
      <div class="btn-row"><button class="btn btn--primary btn--sm" type="submit">Add to timeline</button><button class="btn btn--ghost btn--sm" type="button" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

function AddReminder({ app, tz }: { app: App; tz: string }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [when, setWhen] = useState('');
  if (!open) return <button type="button" class="btn btn--sm" onClick={() => setOpen(true)}><Ico n="plus" />Reminder</button>;
  return (
    <form class="jx-form jx-form--inline" onSubmit={async (e) => {
      e.preventDefault();
      try { await api('reminders', { body: { application_id: app.id, kind: 'custom', title: title || `Check ${app.company_name}`, due_at: fromLocalInput(when, tz) } }); await refresh(); setOpen(false); setTitle(''); setWhen(''); toast('Reminder added'); } catch (er) { toastErr(er); }
    }}>
      <label class="jx-field"><span>Remind me to…</span><input maxLength={200} value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} placeholder={`Check ${app.company_name}`} /></label>
      <label class="jx-field"><span>When (IST)</span><input type="datetime-local" required value={when} onInput={(e) => setWhen((e.target as HTMLInputElement).value)} /></label>
      <div class="btn-row"><button class="btn btn--primary btn--sm" type="submit">Add</button><button class="btn btn--ghost btn--sm" type="button" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

export function Upload({ app, target = 'attachment', onDone, label = 'Upload file' }: { app?: App; target?: 'attachment' | 'resume'; onDone: () => void; label?: string }) {
  const [kind, setKind] = useState(target === 'resume' ? 'resume' : 'offer_letter');
  const [busy, setBusy] = useState(false);
  const inputId = `up-${target}-${app?.id || 'kit'}`;
  return (
    <div class="jx-upload">
      {target === 'attachment' && <label class="jx-field jx-field--inline"><span class="sr-only">File type</span><select value={kind} onChange={(e) => setKind((e.target as HTMLSelectElement).value)}>{FILE_KINDS.filter((k: string) => k !== 'resume').map((k: string) => <option value={k}>{k.replace('_', ' ')}</option>)}</select></label>}
      <label class="btn btn--sm" htmlFor={inputId} aria-busy={busy}><Ico n="up" />{busy ? 'Uploading…' : label}</label>
      <input id={inputId} class="sr-only" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-testid={`upload-${target}`}
        onChange={async (e) => {
          const input = e.target as HTMLInputElement; const f = input.files?.[0]; if (!f) return;
          if (f.size > 10 * 1024 * 1024) { toast('Max 10 MB', { kind: 'err' }); input.value = ''; return; }
          const fd = new FormData(); fd.append('file', f); fd.append('target', target);
          if (target === 'attachment') { fd.append('kind', kind); if (app) fd.append('application_id', app.id); }
          setBusy(true);
          try { await api('upload', { form: fd }); toast(`Uploaded ${f.name}`); onDone(); } catch (er) { toastErr(er); } finally { setBusy(false); input.value = ''; }
        }} />
    </div>
  );
}
