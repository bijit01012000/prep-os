// Add / Capture: paste a job URL (server fetches title/company/location/JD where the site allows it) or the JD text,
// review the pre-filled form, save. Also the target of the PWA share sheet and the desktop bookmarklet (?url=…).
import { useEffect, useState } from 'preact/hooks';
import { useStore, api, refresh, upsert } from './store';
import { Toasts, Loading, Ico, toast, toastErr, appUrl, jhref } from './ui';
import AppForm from './AppForm';

type Mode = 'url' | 'text' | 'manual';

export default function AddApp() {
  const s = useStore();
  const [mode, setMode] = useState<Mode>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dup, setDup] = useState<any>(null);
  const [draft, setDraft] = useState<any>(null);
  const [formKey, setFormKey] = useState(0);
  const [via, setVia] = useState('');

  const doCapture = async (body: any) => {
    setBusy(true); setMsg(null); setDup(null);
    try {
      const r = await api('capture', { body });
      const f = r.fields || {};
      setDup(r.duplicateOf || null);
      setVia(r.via || '');
      setDraft({
        company_name: f.company || '', role: f.title || '', url: f.url || '', apply_url: f.applyUrl && f.applyUrl !== f.url ? f.applyUrl : '',
        source: f.source || 'other', location: f.location || '', work_mode: f.workMode || '', jd_text: f.jdText || '',
        pay_min: f.pay?.min ?? '', pay_max: f.pay?.max ?? '', pay_basis: f.pay?.basis || 'ctc', currency: f.pay?.currency || s.settings?.target?.currency || 'INR',
      });
      setFormKey((k) => k + 1);
      setMsg(r.ok ? { ok: true, text: `Filled from the page (${r.via}). Check the fields, then save.` } : { ok: false, text: `${r.reason || 'Could not read the page.'} The link is kept — fill the rest below.` });
    } catch (e: any) { toastErr(e); setDraft({ url: body.url || '' }); setFormKey((k) => k + 1); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const shared = p.get('url') || (p.get('text') || '').match(/https?:\/\/\S+/)?.[0] || '';
    if (shared) { setUrl(shared); void doCapture({ url: shared }); }
    else if (p.get('text')) { setMode('text'); setText(p.get('text')!); }
  }, []);

  if (!s.ready) return <Loading s={s} />;
  const bookmarklet = `javascript:location.href='${typeof location !== 'undefined' ? location.origin : ''}${jhref('add/')}?url='+encodeURIComponent(location.href)`;
  const save = async (v: any, again = false) => {
    setSaving(true);
    try {
      const { application } = await api('applications', { body: { ...v, capture_via: via || mode } });
      upsert('applications', application);
      void refresh();
      toast(`Saved ${application.company_name} — ${application.role}`);
      if (again) { setDraft(null); setUrl(''); setText(''); setMsg(null); setDup(null); setFormKey((k) => k + 1); }
      else location.href = appUrl(application.id);
    } catch (e) { toastErr(e); } finally { setSaving(false); }
  };

  return (
    <div class="jx-add">
      <Toasts />
      <div class="jx-tabs" role="tablist" aria-label="How to add">
        {([['url', 'Paste link'], ['text', 'Paste JD text'], ['manual', 'Type it in']] as [Mode, string][]).map(([m, l]) => (
          <button type="button" role="tab" aria-selected={mode === m} class="jx-tab" onClick={() => { setMode(m); if (m === 'manual' && !draft) { setDraft({}); setFormKey((k) => k + 1); } }}>{l}</button>))}
      </div>
      {mode === 'url' && (
        <form class="jx-capture" onSubmit={(e) => { e.preventDefault(); if (url.trim()) void doCapture({ url: url.trim() }); }}>
          <label class="jx-field jx-field--grow"><span>Job link (LinkedIn, Naukri, Instahyre, careers page, any URL)</span>
            <input type="url" inputMode="url" required value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} placeholder="https://…" data-testid="capture-url" /></label>
          <button class="btn btn--primary" type="submit" disabled={busy} data-testid="capture-go"><Ico n="search" />{busy ? 'Reading page…' : 'Fetch details'}</button>
        </form>
      )}
      {mode === 'text' && (
        <form class="jx-capture jx-capture--text" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void doCapture({ text }); }}>
          <label class="jx-field jx-field--grow"><span>Paste the job description (first line = title “Role at Company” works best)</span>
            <textarea rows={7} value={text} maxLength={100000} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} data-testid="capture-text" /></label>
          <button class="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Reading…' : 'Use this text'}</button>
        </form>
      )}
      {msg && <p class={`jx-msg ${msg.ok ? 'jx-msg--ok' : 'jx-msg--warn'}`} role="status" data-testid="capture-msg">{msg.text}</p>}
      {dup && <p class="jx-msg jx-msg--warn" role="alert">Already tracked: <a href={appUrl(dup.id)}>{dup.company_name} — {dup.role}</a></p>}
      {draft && (
        <div class="jx-panel">
          <AppForm key={formKey} initial={draft} settings={s.settings} showStatus busy={saving} submitLabel="Save job" onSubmit={(v) => save(v)} />
        </div>
      )}
      {!draft && mode !== 'manual' && (
        <div class="jx-tips">
          <h2 class="jx-h2">Capture faster</h2>
          <ul>
            <li><b>Phone:</b> install Job Hunt OS (Settings → Notifications explains how), then use <i>Share → Job Hunt OS</i> from LinkedIn/Chrome.</li>
            <li><b>Desktop:</b> drag this to your bookmarks bar, click it on any job page: <a class="jx-bookmarklet" href={bookmarklet} onClick={(e) => { e.preventDefault(); toast('Drag the button to your bookmarks bar'); }}>+ Job Hunt OS</a></li>
            <li>Sites that need a login (some LinkedIn/Naukri pages) can’t be read — Prep OS never signs in for you. Paste the JD text instead; the link is still saved.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
