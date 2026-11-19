// Apply Kit (manage): profile answers, résumé versions (R2), templates, expected-CTC answers derived from Target pay.
import { useState } from 'preact/hooks';
import { expectedCtc } from '../../lib/jobs/pay.js';
import { placeholders } from '../../lib/jobs/templates.js';
import { fmtDate } from '../../lib/jobs/time.js';
import { useStore, api, refresh, apiUrl, type Answer, type Template } from './store';
import { Toasts, Loading, Ico, toast, toastErr, CopyBtn, fmtSize, jhref, Empty } from './ui';
import { Upload } from './DetailApp';

function AnswerRow({ a }: { a: Answer }) {
  const [label, setLabel] = useState(a.label);
  const [value, setValue] = useState(a.value);
  const dirty = label !== a.label || value !== a.value;
  return (
    <li class="jx-ans" data-testid="answer">
      <input class="jx-ans__label" aria-label="Question" value={label} maxLength={120} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} />
      <textarea class="jx-ans__value" aria-label={`Answer: ${a.label}`} rows={value.length > 90 ? 4 : 1} value={value} maxLength={10000} onInput={(e) => setValue((e.target as HTMLTextAreaElement).value)} placeholder="Your answer" />
      <div class="btn-row">
        {dirty && <button type="button" class="btn btn--sm btn--primary" onClick={async () => { try { await api(`answers/${a.id}`, { method: 'PATCH', body: { label, value } }); await refresh(); toast('Saved'); } catch (e) { toastErr(e); } }}>Save</button>}
        <CopyBtn text={value} what={a.label} />
        <button type="button" class="jx-icon-btn" aria-label={`Delete ${a.label}`} onClick={async () => {
          try { await api(`answers/${a.id}`, { method: 'DELETE' }); await refresh(); toast('Answer deleted', { undo: async () => { await api('answers', { body: { id: a.id, label: a.label, value: a.value, sort: a.sort } }); await refresh(); } }); } catch (e) { toastErr(e); } }}><Ico n="trash" /></button>
      </div>
    </li>
  );
}

function TemplateEditor({ t, onClose }: { t: Partial<Template>; onClose: () => void }) {
  const [d, setD] = useState({ name: t.name || '', subject: t.subject || '', body: t.body || '', kind: t.kind || 'email' });
  return (
    <form class="jx-form" onSubmit={async (e) => {
      e.preventDefault();
      try { if (t.id) await api(`templates/${t.id}`, { method: 'PATCH', body: d }); else await api('templates', { body: d }); await refresh(); toast('Template saved'); onClose(); } catch (er) { toastErr(er); }
    }}>
      <div class="jx-grid2">
        <label class="jx-field"><span>Name *</span><input required maxLength={120} value={d.name} onInput={(e) => setD({ ...d, name: (e.target as HTMLInputElement).value })} /></label>
        <label class="jx-field"><span>Kind</span><select value={d.kind} onChange={(e) => setD({ ...d, kind: (e.target as HTMLSelectElement).value })}><option value="email">Email</option><option value="message">Message (LinkedIn/WhatsApp)</option><option value="note">Note</option></select></label>
      </div>
      <label class="jx-field"><span>Subject</span><input maxLength={300} value={d.subject} onInput={(e) => setD({ ...d, subject: (e.target as HTMLInputElement).value })} /></label>
      <label class="jx-field"><span>Body *</span><textarea required rows={10} maxLength={20000} value={d.body} onInput={(e) => setD({ ...d, body: (e.target as HTMLTextAreaElement).value })} /></label>
      <p class="jx-hint">Placeholders: {'{{company}} {{role}} {{recruiter}} {{referrer}} {{interviewer}} {{round}} {{my_name}} {{job_link}} {{expected_ctc}} {{counter_ctc}} {{current_ctc}} {{applied_date}} {{proof}} {{deadline}}'}</p>
      <div class="btn-row"><button class="btn btn--primary" type="submit">Save template</button><button class="btn btn--ghost" type="button" onClick={onClose}>Cancel</button></div>
    </form>
  );
}

export default function KitApp() {
  const s = useStore();
  const [newQ, setNewQ] = useState('');
  const [editing, setEditing] = useState<Partial<Template> | null>(null);
  if (!s.ready) return <Loading s={s} />;
  const ex = expectedCtc(s.settings);
  const tz = s.settings?.timezone;
  return (
    <div class="jx-kitpage">
      <Toasts />
      <section id="expected" class="jx-panel">
        <h2 class="jx-h2"><Ico n="target" />Expected CTC answers</h2>
        {ex ? (
          <>
            <div class="jx-answers" data-testid="expected-ctc">
              <div class="jx-copyrow"><span class="jx-copyrow__k">Form field (text)</span><span class="jx-copyrow__v">{ex.short}</span><CopyBtn text={ex.short} what="expected CTC" /></div>
              <div class="jx-copyrow"><span class="jx-copyrow__k">Form field (number)</span><span class="jx-copyrow__v">{ex.numeric}</span><CopyBtn text={ex.numeric} what="expected CTC number" /></div>
              <div class="jx-copyrow"><span class="jx-copyrow__k">If they insist on a range</span><span class="jx-copyrow__v">{ex.range}</span><CopyBtn text={ex.range} what="range" /></div>
              <div class="jx-copyrow"><span class="jx-copyrow__k">Recruiter call script</span><span class="jx-copyrow__v">{ex.script}</span><CopyBtn text={ex.script} what="script" /></div>
              {ex.current && <div class="jx-copyrow"><span class="jx-copyrow__k">Current CTC</span><span class="jx-copyrow__v">{ex.current}</span><CopyBtn text={ex.current} what="current CTC" /></div>}
            </div>
            <p class="jx-hint">Derived from your <a href={jhref('settings/#target')}>Target pay</a> and salary playbook numbers (anchor {ex.anchor}, counter {ex.counter}). Your private floor is never put in any answer. Change the target and these update instantly.</p>
          </>
        ) : <Empty title="Set your target pay first" actions={<a class="btn btn--primary" href={jhref('settings/#target')}>Set target pay</a>}>Expected-CTC answers are derived from it and your salary playbook.</Empty>}
      </section>

      <section id="resumes" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="file" />Résumé versions</h2><Upload target="resume" label="Upload résumé" onDone={refresh} /></div>
        {s.resumes.length ? <ul class="jx-list" data-testid="resume-list">{s.resumes.map((r) => (
          <li class="jx-li"><Ico n="file" />
            <span class="jx-li__t"><b>{r.name}</b>{r.is_default ? <span class="chip chip--done">default</span> : null} <small class="muted">{r.file_name} · {fmtSize(r.size)} · {fmtDate(r.created_at, tz)}</small></span>
            <a class="btn btn--sm" href={apiUrl(`resumes/${r.id}/file`)} download={r.file_name} data-testid="resume-download"><Ico n="down" />Download</a>
            {!r.is_default && <button type="button" class="btn btn--sm btn--ghost" onClick={async () => { try { await api(`resumes/${r.id}`, { method: 'PATCH', body: { is_default: 1 } }); await refresh(); } catch (e) { toastErr(e); } }}>Make default</button>}
            <button type="button" class="jx-icon-btn" aria-label={`Delete ${r.name}`} onClick={async () => { try { await api(`resumes/${r.id}`, { method: 'DELETE' }); await refresh(); toast('Résumé deleted', { undo: async () => { await api(`resumes/${r.id}/restore`, { method: 'POST', body: {} }); await refresh(); } }); } catch (e) { toastErr(e); } }}><Ico n="trash" /></button>
          </li>))}</ul>
          : <p class="jx-none">Upload each résumé variant (e.g. “Backend”, “Backend + AI”) as PDF or DOCX (≤ 10 MB). When you log “I applied” you pick which one went where.</p>}
      </section>

      <section id="answers" class="jx-panel">
        <h2 class="jx-h2"><Ico n="copy" />Profile answers</h2>
        <p class="jx-hint">Fill once; copy into any application form. {'{{company}}'} / {'{{role}}'} are filled in the Apply panel.</p>
        <ul class="jx-anslist">{s.answers.map((a) => <AnswerRow key={a.id + a.value} a={a} />)}</ul>
        <form class="jx-capture" onSubmit={async (e) => { e.preventDefault(); if (!newQ.trim()) return; try { await api('answers', { body: { label: newQ.trim(), value: '', sort: (s.answers.at(-1)?.sort ?? 0) + 1 } }); setNewQ(''); await refresh(); } catch (er) { toastErr(er); } }}>
          <label class="jx-field jx-field--grow"><span>Add a question</span><input value={newQ} maxLength={120} onInput={(e) => setNewQ((e.target as HTMLInputElement).value)} placeholder="e.g. Years of Java experience" /></label>
          <button class="btn" type="submit"><Ico n="plus" />Add</button>
        </form>
      </section>

      <section id="templates" class="jx-panel">
        <div class="jx-panel__head"><h2 class="jx-h2"><Ico n="mail" />Templates</h2><button type="button" class="btn btn--sm" onClick={() => setEditing({})}><Ico n="plus" />New template</button></div>
        {editing && !editing.id && <TemplateEditor t={editing} onClose={() => setEditing(null)} />}
        <ul class="jx-tpls">{s.templates.map((t) => editing?.id === t.id ? <li><TemplateEditor t={t} onClose={() => setEditing(null)} /></li> : (
          <li class="jx-tplrow">
            <div><b>{t.name}</b><p class="muted jx-clamp">{t.subject || t.body.slice(0, 120)}</p><p class="jx-hint">{placeholders(t.subject + ' ' + t.body).map((p) => `{{${p}}}`).join(' ')}</p></div>
            <div class="btn-row">
              <button type="button" class="btn btn--sm" onClick={() => setEditing(t)}><Ico n="edit" />Edit</button>
              <button type="button" class="jx-icon-btn" aria-label={`Delete ${t.name}`} onClick={async () => { try { await api(`templates/${t.id}`, { method: 'DELETE' }); await refresh(); toast('Template deleted', { undo: async () => { await api('templates', { body: { id: t.id, key: t.key || undefined, name: t.name, kind: t.kind, subject: t.subject, body: t.body, sort: t.sort } }); await refresh(); } }); } catch (e) { toastErr(e); } }}><Ico n="trash" /></button>
            </div>
          </li>))}</ul>
      </section>
    </div>
  );
}
