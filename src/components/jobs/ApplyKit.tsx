// Apply Kit side panel: open the real apply page + everything needed to fill the form, templates, and "I applied".
// Nothing is ever submitted to a portal automatically.
import { useMemo, useState } from 'preact/hooks';
import { expectedCtc } from '../../lib/jobs/pay.js';
import { fillTemplate, templateVars, gmailComposeUrl, mailtoUrl } from '../../lib/jobs/templates.js';
import { toLocalInput, fromLocalInput, fmtDate } from '../../lib/jobs/time.js';
import { api, refresh, apiUrl, type App, type State } from './store';
import { Modal, CopyBtn, Ico, PayBadge, toast, toastErr, sourceOptions, jhref } from './ui';

export function openApply(app: App) {
  const link = app.apply_url || app.url;
  if (link) window.open(link, '_blank', 'noopener,noreferrer');
  return !!link;
}

const answerOf = (answers: any[], re: RegExp) => answers.find((a) => re.test(a.label))?.value || '';

export function useVars(app: App | null, s: State, extra: Record<string, string> = {}) {
  return useMemo(() => {
    if (!app) return {};
    const settings = s.settings || {};
    const prof = { ...(settings.profile || {}) };
    prof.name ||= answerOf(s.answers, /full name/i); prof.email ||= answerOf(s.answers, /^email/i); prof.phone ||= answerOf(s.answers, /^phone/i);
    return templateVars(app, { ...settings, profile: prof }, { applied_date: app.applied_at ? fmtDate(app.applied_at, settings.timezone) : '', ...extra });
  }, [app, s.settings, s.answers, JSON.stringify(extra)]);
}

export function TemplateBox({ app, s, initialKey, extra = {}, to = '' }: { app: App; s: State; initialKey?: string; extra?: Record<string, string>; to?: string }) {
  const tpls = s.templates;
  const [key, setKey] = useState(() => tpls.find((t) => t.key === initialKey)?.id || tpls[0]?.id || '');
  const tpl = tpls.find((t) => t.id === key);
  const vars = useVars(app, s, extra);
  const subject = tpl ? fillTemplate(tpl.subject, vars) : '';
  const [edited, setEdited] = useState<Record<string, string>>({});
  const body = edited[key] ?? (tpl ? fillTemplate(tpl.body, vars) : '');
  const recipient = to || app.recruiter_email || (/@/.test(app.referral_contact) ? app.referral_contact : '');
  if (!tpls.length) return <p class="muted">No templates yet — add them in the <a href={jhref('kit/#templates')}>Apply Kit</a>.</p>;
  return (
    <div class="jx-tpl">
      <label class="jx-field"><span>Template</span>
        <select value={key} onChange={(e) => setKey((e.target as HTMLSelectElement).value)} data-testid="tpl-select">{tpls.map((t) => <option value={t.id}>{t.name}</option>)}</select></label>
      {tpl?.subject && <div class="jx-copyrow"><span class="jx-copyrow__k">Subject</span><span class="jx-copyrow__v">{subject}</span><CopyBtn text={subject} what="subject" /></div>}
      <label class="jx-field"><span>Message <small>(edit freely — [brackets] still need your words)</small></span>
        <textarea rows={9} value={body} onInput={(e) => setEdited({ ...edited, [key]: (e.target as HTMLTextAreaElement).value })} data-testid="tpl-body" /></label>
      <div class="btn-row">
        <CopyBtn text={body} label="Copy message" />
        <a class="btn btn--sm" href={gmailComposeUrl({ to: recipient, subject, body })} target="_blank" rel="noopener noreferrer" data-testid="gmail-compose"><Ico n="mail" />Compose in Gmail</a>
        <a class="btn btn--sm btn--ghost" href={mailtoUrl({ to: recipient, subject, body })}>Mail app</a>
      </div>
    </div>
  );
}

export function AppliedForm({ app, s, onDone }: { app: App; s: State; onDone?: () => void }) {
  const tz = s.settings?.timezone;
  const def = s.resumes.find((r) => r.is_default)?.id || s.resumes[0]?.id || '';
  const [at, setAt] = useState(toLocalInput(Date.now(), tz));
  const [resume, setResume] = useState(app.resume_id || def);
  const [source, setSource] = useState(app.source || 'other');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const days = s.settings?.rules?.followUpDays ?? 7;
  return (
    <form class="jx-form" data-testid="applied-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try {
        await api(`applications/${app.id}/applied`, { body: { at: fromLocalInput(at, tz) ?? Date.now(), resume_id: resume || null, source, note } });
        await refresh();
        toast(`Logged as applied. Follow-up reminder set for ${days} days from now.`);
        onDone?.();
      } catch (err) { toastErr(err); } finally { setBusy(false); }
    }}>
      <div class="jx-grid2">
        <label class="jx-field"><span>Applied on</span><input type="datetime-local" value={at} onInput={(e) => setAt((e.target as HTMLInputElement).value)} required /></label>
        <label class="jx-field"><span>Résumé used</span>
          <select value={resume} onChange={(e) => setResume((e.target as HTMLSelectElement).value)}><option value="">—</option>{s.resumes.map((r) => <option value={r.id}>{r.name}{r.is_default ? ' (default)' : ''}</option>)}</select></label>
        <label class="jx-field"><span>Source</span>
          <select value={source} onChange={(e) => setSource((e.target as HTMLSelectElement).value)}>{sourceOptions(s.settings).map((o: any) => <option value={o.id}>{o.label}</option>)}</select></label>
        <label class="jx-field"><span>Note <small>(optional)</small></span><input value={note} maxLength={2000} onInput={(e) => setNote((e.target as HTMLInputElement).value)} placeholder="e.g. referral by Priya" /></label>
      </div>
      <button class="btn btn--primary" type="submit" disabled={busy} data-testid="i-applied"><Ico n="check" />{busy ? 'Saving…' : 'I applied'}</button>
      <p class="jx-hint">Logs the date, résumé and source on the timeline and schedules a follow-up in {days} days (closed automatically when they reply).</p>
    </form>
  );
}

export default function ApplyKitPanel({ app, s, open, onClose }: { app: App | null; s: State; open: boolean; onClose: () => void }) {
  const ex = expectedCtc(s.settings);
  const vars = useVars(app, s);
  if (!app) return null;
  const resume = s.resumes.find((r) => r.id === app.resume_id) || s.resumes.find((r) => r.is_default) || s.resumes[0];
  const link = app.apply_url || app.url;
  return (
    <Modal open={open} onClose={onClose} title={`Apply Kit — ${app.company_name}`} side>
      <div class="jx-kit" data-testid="apply-kit">
        <p class="jx-kit__role"><strong>{app.role}</strong><PayBadge app={app} target={s.settings?.target} full /></p>
        <section class="jx-kit__sec">
          <h3><span class="jx-step">1</span>Open the application</h3>
          {link ? <a class="btn btn--primary" href={link} target="_blank" rel="noopener noreferrer"><Ico n="ext" />Open apply page</a> : <p class="muted">No link saved — add one with Edit.</p>}
          <p class="jx-hint">It opens in a new tab; keep this panel to copy answers. Nothing is submitted for you.</p>
        </section>
        <section class="jx-kit__sec">
          <h3><span class="jx-step">2</span>Résumé to upload</h3>
          {resume ? (
            <div class="jx-copyrow"><span class="jx-copyrow__k"><Ico n="file" /></span><span class="jx-copyrow__v">{resume.name} <small class="muted">({resume.file_name})</small></span>
              <a class="btn btn--sm" href={apiUrl(`resumes/${resume.id}/file`)} download={resume.file_name}><Ico n="down" />Download</a></div>
          ) : <p class="muted">No résumé uploaded yet — <a href={jhref('kit/#resumes')}>upload one in the Apply Kit</a>.</p>}
        </section>
        <section class="jx-kit__sec">
          <h3><span class="jx-step">3</span>Form answers</h3>
          {ex && (
            <div class="jx-answers">
              <div class="jx-copyrow"><span class="jx-copyrow__k">Expected CTC</span><span class="jx-copyrow__v">{ex.short}</span><CopyBtn text={ex.short} what="expected CTC" /></div>
              <div class="jx-copyrow"><span class="jx-copyrow__k">Expected (number)</span><span class="jx-copyrow__v">{ex.numeric}{ex.numericRupees ? ` (₹${Number(ex.numericRupees).toLocaleString('en-IN')})` : ''}</span><CopyBtn text={ex.numeric} what="expected CTC number" /></div>
              {ex.current && !s.answers.some((a) => /current ctc/i.test(a.label) && a.value) && <div class="jx-copyrow"><span class="jx-copyrow__k">Current CTC</span><span class="jx-copyrow__v">{ex.current}</span><CopyBtn text={ex.current} what="current CTC" /></div>}
            </div>
          )}
          <div class="jx-answers">
            {s.answers.filter((a) => a.value).map((a) => { const v = fillTemplate(a.value, vars); return (
              <div class="jx-copyrow"><span class="jx-copyrow__k">{a.label}</span><span class="jx-copyrow__v jx-clamp">{v}</span><CopyBtn text={v} what={a.label} /></div>); })}
            {!s.answers.some((a) => a.value) && <p class="muted">Fill your profile answers once in the <a href={jhref('kit/#answers')}>Apply Kit</a> — they appear here with copy buttons.</p>}
          </div>
        </section>
        <section class="jx-kit__sec">
          <h3><span class="jx-step">4</span>Message (referral / recruiter / cover note)</h3>
          <TemplateBox app={app} s={s} initialKey={app.referral_name ? 'referral_ask' : 'cold_email'} />
        </section>
        <section class="jx-kit__sec">
          <h3><span class="jx-step">5</span>Done? Log it</h3>
          {app.applied_at && app.status !== 'wishlist'
            ? <p class="muted">Applied on {fmtDate(app.applied_at, s.settings?.timezone)}. Log again to update the date/résumé.</p> : null}
          <AppliedForm app={app} s={s} onDone={onClose} />
        </section>
      </div>
    </Modal>
  );
}
