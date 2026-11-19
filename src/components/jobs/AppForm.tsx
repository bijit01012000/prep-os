// Application create/edit form (shared by Add and Detail).
import { useState } from 'preact/hooks';
import { STATUSES, PRIORITIES, WORK_MODES, CURRENCIES, payUnit } from '../../lib/jobs/constants.js';
import { PayBadge, sourceOptions } from './ui';

export interface AppDraft { [k: string]: any }
const NUM = ['pay_min', 'pay_max'];

export function toPayload(d: AppDraft) {
  const out: AppDraft = {};
  for (const [k, v] of Object.entries(d)) {
    if (NUM.includes(k)) out[k] = v === '' || v === null || v === undefined ? null : Number(v);
    else if (k === 'tags') out[k] = Array.isArray(v) ? v : String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (k === 'pay_disclosed') out[k] = v ? 1 : 0;
    else out[k] = v;
  }
  if (out.pay_min == null && out.pay_max == null) out.pay_disclosed = 0;
  return out;
}

export default function AppForm({ initial, settings, onSubmit, submitLabel = 'Save', showStatus = false, busy = false, onCancel }: {
  initial: AppDraft; settings: any; onSubmit: (v: AppDraft) => void; submitLabel?: string; showStatus?: boolean; busy?: boolean; onCancel?: () => void;
}) {
  const [d, setD] = useState<AppDraft>({ currency: settings?.target?.currency || 'INR', pay_basis: 'ctc', priority: 'B', source: 'other', work_mode: '', status: 'wishlist', ...initial, tags: Array.isArray(initial.tags) ? initial.tags.join(', ') : initial.tags || '', pay_disclosed: initial.pay_disclosed ?? (initial.pay_min != null || initial.pay_max != null ? 1 : 0) });
  const set = (k: string) => (e: any) => { const t = e.target as HTMLInputElement; setD((x) => ({ ...x, [k]: t.type === 'checkbox' ? t.checked : t.value })); };
  const notDisclosed = !d.pay_disclosed && (d.pay_min === '' || d.pay_min == null) && (d.pay_max === '' || d.pay_max == null);
  const preview = toPayload(d);
  if (preview.pay_min != null || preview.pay_max != null) preview.pay_disclosed = 1;
  const unit = payUnit(d.currency);
  return (
    <form class="jx-form" onSubmit={(e) => { e.preventDefault(); const p = toPayload(d); if (p.pay_min != null || p.pay_max != null) p.pay_disclosed = 1; onSubmit(p); }}>
      <fieldset class="jx-fs">
        <legend>Job</legend>
        <div class="jx-grid2">
          <label class="jx-field"><span>Company *</span><input name="company_name" required maxLength={160} value={d.company_name || ''} onInput={set('company_name')} autoComplete="organization" /></label>
          <label class="jx-field"><span>Role *</span><input name="role" required maxLength={200} value={d.role || ''} onInput={set('role')} /></label>
          <label class="jx-field"><span>Job link</span><input name="url" type="url" inputMode="url" maxLength={2048} placeholder="https://…" value={d.url || ''} onInput={set('url')} /></label>
          <label class="jx-field"><span>Apply link <small>(if different)</small></span><input name="apply_url" type="url" inputMode="url" maxLength={2048} placeholder="https://…" value={d.apply_url || ''} onInput={set('apply_url')} /></label>
          <label class="jx-field"><span>Source</span>
            <select name="source" value={d.source} onChange={set('source')}>{sourceOptions(settings).map((s: any) => <option value={s.id}>{s.label}</option>)}</select></label>
          <label class="jx-field"><span>Source detail <small>(who / which post)</small></span><input name="source_detail" maxLength={200} value={d.source_detail || ''} onInput={set('source_detail')} /></label>
          <label class="jx-field"><span>Location</span><input name="location" maxLength={200} value={d.location || ''} onInput={set('location')} placeholder="Bengaluru / Remote" /></label>
          <label class="jx-field"><span>Work mode</span>
            <select name="work_mode" value={d.work_mode} onChange={set('work_mode')}><option value="">—</option>{WORK_MODES.map((w: string) => <option value={w}>{w[0].toUpperCase() + w.slice(1)}</option>)}</select></label>
          <label class="jx-field"><span>Priority</span>
            <select name="priority" value={d.priority} onChange={set('priority')}>{PRIORITIES.map((p: string) => <option value={p}>{p} {p === 'A' ? '(dream)' : p === 'B' ? '(good)' : '(backup)'}</option>)}</select></label>
          {showStatus && <label class="jx-field"><span>Stage</span>
            <select name="status" value={d.status} onChange={set('status')}>{STATUSES.filter((s: any) => s.id !== 'accepted').map((s: any) => <option value={s.id}>{s.label}</option>)}</select></label>}
        </div>
      </fieldset>
      <fieldset class="jx-fs">
        <legend>Pay <PayBadge app={preview} target={settings?.target} /></legend>
        <div class="jx-grid4">
          <label class="jx-field"><span>Min ({unit})</span><input name="pay_min" type="number" inputMode="decimal" min="0" step="0.1" value={d.pay_min ?? ''} onInput={set('pay_min')} /></label>
          <label class="jx-field"><span>Max ({unit})</span><input name="pay_max" type="number" inputMode="decimal" min="0" step="0.1" value={d.pay_max ?? ''} onInput={set('pay_max')} /></label>
          <label class="jx-field"><span>Figure is</span><select name="pay_basis" value={d.pay_basis} onChange={set('pay_basis')}><option value="ctc">Total CTC</option><option value="fixed">Fixed</option></select></label>
          <label class="jx-field"><span>Currency</span><select name="currency" value={d.currency} onChange={set('currency')}>{CURRENCIES.map((c: string) => <option>{c}</option>)}</select></label>
        </div>
        <p class="jx-hint">{notDisclosed ? 'Leave empty if not disclosed — shows as 🟡 until you know.' : 'Pay badge compares this with your Target pay (Settings).'}</p>
      </fieldset>
      <fieldset class="jx-fs">
        <legend>People</legend>
        <div class="jx-grid2">
          <label class="jx-field"><span>Recruiter name</span><input name="recruiter_name" maxLength={120} value={d.recruiter_name || ''} onInput={set('recruiter_name')} /></label>
          <label class="jx-field"><span>Recruiter email</span><input name="recruiter_email" type="email" maxLength={200} value={d.recruiter_email || ''} onInput={set('recruiter_email')} /></label>
          <label class="jx-field"><span>Referral (name)</span><input name="referral_name" maxLength={120} value={d.referral_name || ''} onInput={set('referral_name')} /></label>
          <label class="jx-field"><span>Referral contact</span><input name="referral_contact" maxLength={200} value={d.referral_contact || ''} onInput={set('referral_contact')} placeholder="email / LinkedIn" /></label>
        </div>
      </fieldset>
      <fieldset class="jx-fs">
        <legend>Notes</legend>
        <label class="jx-field"><span>Tags <small>(comma separated)</small></span><input name="tags" maxLength={500} value={d.tags} onInput={set('tags')} placeholder="java, kafka, product" /></label>
        <label class="jx-field"><span>Notes</span><textarea name="notes" rows={3} maxLength={20000} value={d.notes || ''} onInput={set('notes')} /></label>
        <label class="jx-field"><span>JD snapshot <small>(saved text — postings disappear)</small></span><textarea name="jd_text" rows={6} maxLength={60000} value={d.jd_text || ''} onInput={set('jd_text')} /></label>
      </fieldset>
      <div class="btn-row jx-form__actions">
        <button class="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        {onCancel && <button class="btn btn--ghost" type="button" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
