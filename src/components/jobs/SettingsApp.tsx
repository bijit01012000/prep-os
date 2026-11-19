// Settings: Target pay (instant re-evaluation), salary playbook numbers, reminder rules, weekly goal, quiet hours,
// notifications (Web Push), sources, profile, export.
import { useEffect, useState } from 'preact/hooks';
import { CURRENCIES, SOURCES, payUnit } from '../../lib/jobs/constants.js';
import { payCounts, expectedCtc, PAY_EMOJI } from '../../lib/jobs/pay.js';
import { useStore, api, setState, apiUrl } from './store';
import { Toasts, Loading, Ico, toast, toastErr } from './ui';

const n = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));
const b64ToBytes = (s: string) => { const p = s.replace(/-/g, '+').replace(/_/g, '/'); const b = atob(p + '='.repeat((4 - (p.length % 4)) % 4)); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };

async function saveSettings(patch: any, msg = 'Saved') {
  try { const { settings } = await api('settings', { method: 'PUT', body: patch }); setState({ settings }); toast(msg); return true; }
  catch (e) { toastErr(e); return false; }
}

function Section({ id, title, icon, children }: any) {
  return <section id={id} class="jx-panel"><h2 class="jx-h2"><Ico n={icon} />{title}</h2>{children}</section>;
}

function TargetPay({ s }: { s: any }) {
  const t = s.settings.target || {};
  const [d, setD] = useState({ minFixed: t.minFixed ?? '', minCtc: t.minCtc ?? '', currency: t.currency || 'INR', stretch: t.stretch ?? '' });
  const live = { minFixed: n(d.minFixed), minCtc: n(d.minCtc), currency: d.currency, stretch: n(d.stretch) };
  const c = payCounts(s.applications, live);
  const ex = expectedCtc({ ...s.settings, target: live });
  const unit = payUnit(d.currency);
  const set = (k: string) => (e: any) => setD({ ...d, [k]: e.target.value });
  return (
    <form class="jx-form" data-testid="target-form" onSubmit={(e) => { e.preventDefault(); void saveSettings({ target: live }, 'Target pay saved — every job re-evaluated'); }}>
      <div class="jx-grid4">
        <label class="jx-field"><span>Min fixed ({unit})</span><input name="minFixed" type="number" inputMode="decimal" min="0" step="0.5" value={d.minFixed} onInput={set('minFixed')} /></label>
        <label class="jx-field"><span>Min total CTC ({unit})</span><input name="minCtc" type="number" inputMode="decimal" min="0" step="0.5" value={d.minCtc} onInput={set('minCtc')} /></label>
        <label class="jx-field"><span>Currency</span><select name="currency" value={d.currency} onChange={set('currency')}>{CURRENCIES.map((x: string) => <option>{x}</option>)}</select></label>
        <label class="jx-field"><span>Stretch target <small>(optional)</small></span><input name="stretch" type="number" inputMode="decimal" min="0" step="0.5" value={d.stretch} onInput={set('stretch')} /></label>
      </div>
      <p class="jx-preview" aria-live="polite" data-testid="pay-preview">With this target: {PAY_EMOJI.green} <b>{c.green}</b> meet · {PAY_EMOJI.yellow} <b>{c.yellow}</b> near/unknown · {PAY_EMOJI.red} <b>{c.red}</b> below{ex ? <> · expected-CTC answer: <b>{ex.short}</b></> : null}</p>
      <p class="jx-hint">A job’s <i>fixed</i> figure is compared with min fixed, a <i>total CTC</i> figure with min CTC. 🟡 = within 10% below or not disclosed. 🔴 jobs are hidden by default (toggle on Board/List/Today).</p>
      <button class="btn btn--primary" type="submit" data-testid="save-target">Save target pay</button>
    </form>
  );
}

function Playbook({ s }: { s: any }) {
  const p = s.settings.playbook || {};
  const keys: [string, string][] = [['open', 'Open (anchor)'], ['closeLow', 'Close — low'], ['closeHigh', 'Close — high'], ['counter', 'Counter ask'], ['floor', 'Floor (private, never shown in answers)'], ['currentFixed', 'Current fixed'], ['currentVariablePct', 'Current variable %'], ['currentRecurring', 'Current recurring']];
  const [d, setD] = useState<any>(Object.fromEntries(keys.map(([k]) => [k, p[k] ?? ''])));
  return (
    <form class="jx-form" onSubmit={(e) => { e.preventDefault(); void saveSettings({ playbook: Object.fromEntries(keys.map(([k]) => [k, n(d[k])])) }); }}>
      <p class="jx-hint">Seeded from your Salary Negotiation Playbook topic{s.settings.seededFrom ? '' : ' (not found in this build)'}. Used for Apply-Kit expected-CTC answers and the negotiation template.</p>
      <div class="jx-grid4">{keys.map(([k, l]) => <label class="jx-field"><span>{l}</span><input type="number" step="0.1" min="0" value={d[k]} onInput={(e) => setD({ ...d, [k]: (e.target as HTMLInputElement).value })} /></label>)}</div>
      <div class="btn-row">
        <button class="btn btn--primary" type="submit">Save numbers</button>
        <button class="btn btn--ghost" type="button" onClick={async () => { try { const { settings } = await api('settings/reseed', { body: {} }); setState({ settings }); setD(Object.fromEntries(keys.map(([k]) => [k, settings.playbook[k] ?? '']))); toast('Reloaded from the playbook topic'); } catch (e) { toastErr(e); } }}>Reload from playbook</button>
      </div>
    </form>
  );
}

function Rules({ s }: { s: any }) {
  const r = s.settings.rules, q = s.settings.quiet;
  const [d, setD] = useState<any>({ ...r, weeklyGoal: s.settings.weeklyGoal, qEnabled: q.enabled, qStart: q.start, qEnd: q.end });
  const set = (k: string) => (e: any) => setD({ ...d, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <form class="jx-form" onSubmit={(e) => { e.preventDefault(); void saveSettings({ rules: { followUpDays: n(d.followUpDays), thankYouHours: n(d.thankYouHours), prepDays: n(d.prepDays), offerDeadlineHours: n(d.offerDeadlineHours), staleDays: n(d.staleDays) }, weeklyGoal: n(d.weeklyGoal), quiet: { enabled: d.qEnabled, start: d.qStart, end: d.qEnd } }); }}>
      <div class="jx-grid3">
        <label class="jx-field"><span>Follow up after (days, if no response)</span><input type="number" min="1" max="60" value={d.followUpDays} onInput={set('followUpDays')} /></label>
        <label class="jx-field"><span>Thank-you note after an interview (hours)</span><input type="number" min="0" max="72" value={d.thankYouHours} onInput={set('thankYouHours')} /></label>
        <label class="jx-field"><span>Prep nudge before an interview (days)</span><input type="number" min="0" max="30" value={d.prepDays} onInput={set('prepDays')} /></label>
        <label class="jx-field"><span>Offer deadline warning (hours before)</span><input type="number" min="1" max="336" value={d.offerDeadlineHours} onInput={set('offerDeadlineHours')} /></label>
        <label class="jx-field"><span>Stale after (days without reply → suggest Ghosted)</span><input type="number" min="3" max="120" value={d.staleDays} onInput={set('staleDays')} /></label>
        <label class="jx-field"><span>Weekly application goal</span><input type="number" min="1" max="200" value={d.weeklyGoal} onInput={set('weeklyGoal')} /></label>
      </div>
      <fieldset class="jx-fs"><legend>Quiet hours (no push notifications)</legend>
        <div class="jx-grid3">
          <label class="jx-toggle"><input type="checkbox" checked={d.qEnabled} onChange={set('qEnabled')} /><span>Enabled</span></label>
          <label class="jx-field"><span>From</span><input type="time" value={d.qStart} onInput={set('qStart')} /></label>
          <label class="jx-field"><span>To</span><input type="time" value={d.qEnd} onInput={set('qEnd')} /></label>
        </div>
        <p class="jx-hint">Times in {s.settings.timezone} (IST). Reminders due during quiet hours are sent when they end.</p>
      </fieldset>
      <button class="btn btn--primary" type="submit">Save rules</button>
    </form>
  );
}

function Notifications({ s }: { s: any }) {
  const [state, setSt] = useState<'checking' | 'unsupported' | 'ios-install' | 'denied' | 'off' | 'on'>('checking');
  const [busy, setBusy] = useState(false);
  const isIOS = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const standalone = typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
  useEffect(() => {
    (async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setSt(isIOS && !standalone ? 'ios-install' : 'unsupported'); return; }
      if (Notification.permission === 'denied') { setSt('denied'); return; }
      const reg = await navigator.serviceWorker.getRegistration('/jobs/');
      const sub = await reg?.pushManager.getSubscription();
      setSt(sub ? 'on' : 'off');
    })().catch(() => setSt('unsupported'));
  }, []);
  const on = async () => {
    setBusy(true);
    try {
      if (!s.push?.publicKey) throw new Error('Push is not configured on the server (VAPID keys missing).');
      const reg = await navigator.serviceWorker.register('/jobs/sw.js', { scope: '/jobs/' });
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { setSt(perm === 'denied' ? 'denied' : 'off'); toast('Notifications not allowed', { kind: 'err' }); return; }
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(s.push.publicKey) });
      const r = await api('push/subscribe', { body: sub.toJSON() });
      setState({ push: { ...s.push, devices: r.devices } });
      setSt('on'); toast('Notifications on for this device');
    } catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  const off = async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration('/jobs/');
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { const r = await api('push/unsubscribe', { body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); setState({ push: { ...s.push, devices: r.devices } }); }
      setSt('off'); toast('Notifications off for this device');
    } catch (e) { toastErr(e); } finally { setBusy(false); }
  };
  return (
    <div class="jx-notif" data-testid="notif" data-state={state}>
      <p>Status on this device: <b data-testid="push-state">{({ checking: 'checking…', unsupported: 'not supported in this browser', 'ios-install': 'install the app first (iPhone/iPad)', denied: 'blocked in browser settings', off: 'off', on: 'on' } as any)[state]}</b> · devices subscribed: <b>{s.push?.devices ?? 0}</b>{!s.push?.configured && ' · server push not configured'}</p>
      <div class="btn-row">
        {state === 'off' && <button type="button" class="btn btn--primary" onClick={on} disabled={busy} data-testid="push-on"><Ico n="bell" />Turn on notifications</button>}
        {state === 'on' && <button type="button" class="btn" onClick={off} disabled={busy}>Turn off on this device</button>}
        {(s.push?.devices ?? 0) > 0 && <button type="button" class="btn btn--ghost" disabled={busy} onClick={async () => { try { const r = await api('push/test', { body: {} }); toast(`Test sent to ${r.sent} device(s)${r.failed ? `, ${r.failed} failed` : ''}`); } catch (e) { toastErr(e); } }}>Send test</button>}
      </div>
      <div class="jx-callout">
        <p><b>iPhone / iPad (iOS 16.4+):</b> push only works from the installed app. In Safari tap <b>Share → Add to Home Screen</b>, open <b>Job Hunt OS</b> from the home screen, sign in, then come back here and tap “Turn on notifications”.</p>
        <p><b>Android (Chrome):</b> menu ⋮ → <b>Install app</b> (or Add to Home screen), then turn on notifications. Works in the browser too.</p>
        <p><b>Laptop:</b> Chrome/Edge/Firefox/Safari — just turn it on; install via the address-bar install icon for a separate window.</p>
        <p class="muted">You get: follow-up due, thank-you notes, prep 3 days before interviews, offer deadlines, stale applications — never during quiet hours. Tapping a notification opens that application.</p>
      </div>
    </div>
  );
}

function Sources({ s }: { s: any }) {
  const src = s.settings.sources || { hidden: [], custom: [] };
  const [label, setLabel] = useState('');
  const hidden = new Set(src.hidden || []);
  const toggle = (id: string) => { const h = new Set(hidden); h.has(id) ? h.delete(id) : h.add(id); void saveSettings({ sources: { hidden: [...h], custom: src.custom || [] } }); };
  return (
    <div>
      <p class="jx-hint">Untick sources you never use to shorten the dropdowns (existing jobs keep theirs). Add your own channels.</p>
      <ul class="jx-srcs">{SOURCES.filter((x: any) => x.id !== 'other').map((x: any) => <li><label class="jx-toggle"><input type="checkbox" checked={!hidden.has(x.id)} onChange={() => toggle(x.id)} /><span>{x.label}</span></label></li>)}
        {(src.custom || []).map((c: any) => <li><span class="chip">{c.label}</span><button type="button" class="jx-icon-btn" aria-label={`Remove ${c.label}`} onClick={() => saveSettings({ sources: { hidden: src.hidden || [], custom: src.custom.filter((x: any) => x.id !== c.id) } })}><Ico n="x" /></button></li>)}</ul>
      <form class="jx-capture" onSubmit={(e) => { e.preventDefault(); const l = label.trim(); if (!l) return; const id = l.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'custom'; void saveSettings({ sources: { hidden: src.hidden || [], custom: [...(src.custom || []).filter((x: any) => x.id !== id), { id, label: l }] } }).then(() => setLabel('')); }}>
        <label class="jx-field jx-field--grow"><span>Add a source</span><input value={label} maxLength={60} onInput={(e) => setLabel((e.target as HTMLInputElement).value)} placeholder="e.g. Topmate, ex-colleague group" /></label>
        <button class="btn" type="submit"><Ico n="plus" />Add</button>
      </form>
    </div>
  );
}

function Profile({ s }: { s: any }) {
  const p = s.settings.profile || {};
  const [d, setD] = useState({ name: p.name || '', email: p.email || '', phone: p.phone || '', noticeDays: p.noticeDays ?? '' });
  return (
    <form class="jx-form" onSubmit={(e) => { e.preventDefault(); void saveSettings({ profile: { ...d, noticeDays: n(d.noticeDays) } }); }}>
      <div class="jx-grid4">
        <label class="jx-field"><span>Name (signs templates)</span><input value={d.name} maxLength={200} onInput={(e) => setD({ ...d, name: (e.target as HTMLInputElement).value })} autoComplete="name" /></label>
        <label class="jx-field"><span>Email</span><input type="email" value={d.email} maxLength={200} onInput={(e) => setD({ ...d, email: (e.target as HTMLInputElement).value })} autoComplete="email" /></label>
        <label class="jx-field"><span>Phone</span><input value={d.phone} maxLength={40} onInput={(e) => setD({ ...d, phone: (e.target as HTMLInputElement).value })} autoComplete="tel" /></label>
        <label class="jx-field"><span>Notice period (days)</span><input type="number" min="0" max="365" value={d.noticeDays} onInput={(e) => setD({ ...d, noticeDays: (e.target as HTMLInputElement).value })} /></label>
      </div>
      <button class="btn btn--primary" type="submit">Save profile</button>
    </form>
  );
}

export default function SettingsApp() {
  const s = useStore();
  if (!s.ready || !s.settings) return <Loading s={s} />;
  return (
    <div class="jx-settings">
      <Toasts />
      <nav class="jx-anchors" aria-label="Settings sections"><a href="#target">Target pay</a><a href="#playbook">Salary numbers</a><a href="#rules">Reminders</a><a href="#notifications">Notifications</a><a href="#sources">Sources</a><a href="#profile">Profile</a><a href="#data">Data</a></nav>
      <Section id="target" title="Target pay" icon="target"><TargetPay s={s} /></Section>
      <Section id="playbook" title="Salary playbook numbers" icon="book"><Playbook s={s} /></Section>
      <Section id="rules" title="Reminder rules & weekly goal" icon="clock"><Rules s={s} /></Section>
      <Section id="notifications" title="Notifications (push)" icon="bell"><Notifications s={s} /></Section>
      <Section id="sources" title="Sources" icon="link"><Sources s={s} /></Section>
      <Section id="profile" title="Profile (for templates)" icon="edit"><Profile s={s} /></Section>
      <Section id="data" title="Your data" icon="down">
        <p class="jx-hint">Everything lives in your Cloudflare D1 database + R2 bucket behind your login. Download a copy any time.</p>
        <div class="btn-row">
          <a class="btn" href={apiUrl('export.csv')} download data-testid="export-csv"><Ico n="down" />Applications (CSV)</a>
          <a class="btn" href={apiUrl('export.json')} download data-testid="export-json"><Ico n="down" />Everything (JSON)</a>
          <a class="btn btn--ghost" href={apiUrl('calendar.ics')} download><Ico n="cal" />Upcoming interviews (.ics)</a>
        </div>
      </Section>
    </div>
  );
}
