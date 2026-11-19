// Entity field specs + validation (pure). The Worker validates every write with these; the UI uses the same limits.
import { STATUS_IDS, PRIORITIES, WORK_MODES, PAY_BASIS, CURRENCIES, ROUND_KIND_IDS, ROUND_STATUS, ROUND_OUTCOME, EVENT_KINDS, REMINDER_KINDS, REMINDER_STATUS, CONTACT_KINDS, FILE_KINDS } from './constants.js';

const S = (max, extra = {}) => ({ t: 'str', max, ...extra });
const T = (max = 20000, extra = {}) => ({ t: 'text', max, ...extra });
const E = (values, extra = {}) => ({ t: 'enum', values, ...extra });
const TS = (extra = {}) => ({ t: 'ts', ...extra });
const N = (min, max, extra = {}) => ({ t: 'num', min, max, ...extra });
const I = (min, max, extra = {}) => ({ t: 'int', min, max, ...extra });
const U = (extra = {}) => ({ t: 'url', max: 2048, ...extra });
const B = (extra = {}) => ({ t: 'bool', ...extra });
const ID = (extra = {}) => ({ t: 'id', ...extra });

export const SLUG = /^[a-z0-9][a-z0-9_-]{0,39}$/;
export const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;

export const ENTITIES = {
  applications: {
    table: 'applications',
    fields: {
      company_name: S(160, { req: true }), role: S(200, { req: true }), url: U(), apply_url: U(),
      source: { t: 'slug' }, source_detail: S(200), location: S(200), work_mode: E(['', ...WORK_MODES]),
      status: E(STATUS_IDS), priority: E(PRIORITIES), pay_min: N(0, 100000), pay_max: N(0, 100000),
      pay_basis: E(PAY_BASIS), currency: E(CURRENCIES), pay_disclosed: B(), jd_text: T(60000), resume_id: ID(),
      referral_name: S(120), referral_contact: S(200), recruiter_name: S(120), recruiter_email: S(200),
      tags: { t: 'tags' }, notes: T(20000), applied_at: TS(), offer_deadline: TS(), company_id: ID(),
    },
    defaults: { status: 'wishlist', priority: 'B', currency: 'INR', pay_basis: 'ctc', pay_disclosed: 0, source: 'other', tags: '[]', work_mode: '', max_stage: 0 },
  },
  rounds: {
    table: 'rounds',
    fields: {
      application_id: ID({ req: true, immutable: true }), kind: E(ROUND_KIND_IDS), title: S(120), scheduled_at: TS(), duration_min: I(5, 600),
      interviewer: S(160), link: S(500), location: S(200), status: E(ROUND_STATUS), outcome: E(ROUND_OUTCOME),
      feedback: T(10000), notes: T(10000), seq: I(0, 100),
    },
    defaults: { kind: 'tech', status: 'scheduled', outcome: 'pending', duration_min: 60, seq: 0 },
  },
  events: {
    table: 'events',
    fields: { application_id: ID({ req: true, immutable: true }), kind: E(EVENT_KINDS), title: S(200, { req: true }), body: T(10000), at: TS() },
    defaults: { kind: 'note' },
  },
  reminders: {
    table: 'reminders',
    fields: {
      application_id: ID(), round_id: ID(), kind: E(REMINDER_KINDS), title: S(200, { req: true }), body: T(2000),
      due_at: TS({ req: true }), status: E(REMINDER_STATUS), snoozed_until: TS(),
    },
    defaults: { kind: 'custom', status: 'pending' },
  },
  contacts: {
    table: 'contacts',
    fields: { application_id: ID(), company_id: ID(), name: S(120, { req: true }), kind: E(CONTACT_KINDS), role: S(120), email: S(200), phone: S(40), linkedin: U(), notes: T(5000) },
    defaults: { kind: 'recruiter' },
  },
  companies: {
    table: 'companies',
    fields: { name: S(160, { req: true }), website: U(), careers_url: U(), notes: T(5000) },
    defaults: {},
  },
  templates: {
    table: 'templates',
    fields: { key: { t: 'slug' }, name: S(120, { req: true }), kind: E(['email', 'message', 'note']), subject: S(300), body: T(20000, { req: true }), sort: I(0, 1000) },
    defaults: { kind: 'email', sort: 100 },
  },
  answers: {
    table: 'profile_answers',
    fields: { label: S(120, { req: true }), value: T(10000), sort: I(0, 1000) },
    defaults: { sort: 100 },
  },
  resumes: {
    table: 'resume_versions',
    fields: { name: S(120, { req: true }), notes: S(1000), is_default: B() },
    defaults: { is_default: 0 },
  },
  files: {
    table: 'attachments',
    fields: { application_id: ID(), kind: E(FILE_KINDS), name: S(200) },
    defaults: { kind: 'other' },
  },
};

/**
 * Validate input for an entity. `partial` = PATCH (only given keys, required not enforced).
 * @returns {{ ok: true, value: object } | { ok: false, errors: string[] }}
 */
export function validate(entity, input, { partial = false } = {}) {
  const spec = ENTITIES[entity];
  if (!spec) return { ok: false, errors: [`unknown entity ${entity}`] };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['body must be an object'] };
  const out = {}, errors = [];
  for (const [k, f] of Object.entries(spec.fields)) {
    const has = Object.prototype.hasOwnProperty.call(input, k);
    if (!has) { if (!partial && f.req) errors.push(`${k} is required`); continue; }
    if (partial && f.immutable) continue;
    let v = input[k];
    if (v === undefined) continue;
    if (v === null || v === '') {
      if (f.req) { errors.push(`${k} is required`); continue; }
      out[k] = f.t === 'tags' ? '[]' : f.t === 'bool' ? 0 : (f.t === 'str' || f.t === 'text' || f.t === 'url' || (f.t === 'enum' && f.values.includes(''))) ? '' : null;
      continue;
    }
    switch (f.t) {
      case 'str': case 'text':
        if (typeof v !== 'string' && typeof v !== 'number') { errors.push(`${k} must be text`); break; }
        v = String(v); if (f.t === 'str') v = v.replace(/[\r\n\t]+/g, ' ').trim();
        if (v.length > f.max) { errors.push(`${k} is too long (max ${f.max})`); break; }
        out[k] = v; break;
      case 'url': {
        v = String(v).trim();
        if (v.length > f.max) { errors.push(`${k} is too long`); break; }
        if (!/^https?:\/\/[^\s]+$/i.test(v)) { errors.push(`${k} must be an http(s) link`); break; }
        out[k] = v; break;
      }
      case 'enum': if (!f.values.includes(v)) errors.push(`${k} must be one of ${f.values.filter(Boolean).join(', ')}`); else out[k] = v; break;
      case 'slug': v = String(v).toLowerCase().trim(); if (!SLUG.test(v)) errors.push(`${k} must be a short id`); else out[k] = v; break;
      case 'id': v = String(v); if (!ID_RE.test(v)) errors.push(`${k} is not a valid id`); else out[k] = v; break;
      case 'ts': { const n = Number(v); if (!Number.isFinite(n) || n < 0 || n > 4102444800000) errors.push(`${k} must be a timestamp`); else out[k] = Math.round(n); break; }
      case 'num': { const n = Number(v); if (!Number.isFinite(n) || n < f.min || n > f.max) errors.push(`${k} must be a number ${f.min}–${f.max}`); else out[k] = n; break; }
      case 'int': { const n = Number(v); if (!Number.isInteger(n) || n < f.min || n > f.max) errors.push(`${k} must be a whole number ${f.min}–${f.max}`); else out[k] = n; break; }
      case 'bool': out[k] = v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0; break;
      case 'tags': {
        const arr = Array.isArray(v) ? v : String(v).split(',');
        const tags = [...new Set(arr.map((x) => String(x).trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);
        out[k] = JSON.stringify(tags); break;
      }
    }
  }
  if (entity === 'applications' && out.pay_min != null && out.pay_max != null && out.pay_min > out.pay_max) errors.push('pay_min must be ≤ pay_max');
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/** Validate + normalise the settings document (deep-merged over defaults by the caller). */
export function validateSettings(input) {
  const errors = [], out = {};
  const n = (v, min, max) => (v === null || v === '' || v === undefined ? null : Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : NaN);
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(input)) return { ok: false, errors: ['settings must be an object'] };
  if (input.target !== undefined) {
    if (!obj(input.target)) errors.push('target must be an object');
    else {
      const t = input.target, o = {};
      for (const k of ['minFixed', 'minCtc', 'stretch']) if (k in t) { const v = n(t[k], 0, 100000); if (Number.isNaN(v)) errors.push(`target.${k} must be a number`); else o[k] = v; }
      if ('currency' in t) { if (!CURRENCIES.includes(t.currency)) errors.push('target.currency invalid'); else o.currency = t.currency; }
      out.target = o;
    }
  }
  if (input.playbook !== undefined && obj(input.playbook)) {
    const o = {};
    for (const k of ['open', 'closeLow', 'closeHigh', 'floor', 'counter', 'currentFixed', 'currentVariablePct', 'currentRecurring']) if (k in input.playbook) { const v = n(input.playbook[k], 0, 100000); if (Number.isNaN(v)) errors.push(`playbook.${k} must be a number`); else o[k] = v; }
    out.playbook = o;
  }
  if (input.rules !== undefined && obj(input.rules)) {
    const lim = { followUpDays: [1, 60], thankYouHours: [0, 72], prepDays: [0, 30], offerDeadlineHours: [1, 336], staleDays: [3, 120] }, o = {};
    for (const [k, [a, b]] of Object.entries(lim)) if (k in input.rules) { const v = n(input.rules[k], a, b); if (v === null || Number.isNaN(v)) errors.push(`rules.${k} must be ${a}–${b}`); else o[k] = v; }
    out.rules = o;
  }
  if ('weeklyGoal' in input) { const v = n(input.weeklyGoal, 1, 200); if (v === null || Number.isNaN(v)) errors.push('weeklyGoal must be 1–200'); else out.weeklyGoal = Math.round(v); }
  if (input.quiet !== undefined && obj(input.quiet)) {
    const q = input.quiet, o = {}, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
    if ('enabled' in q) o.enabled = !!q.enabled;
    for (const k of ['start', 'end']) if (k in q) { if (!HM.test(String(q[k]))) errors.push(`quiet.${k} must be HH:MM`); else o[k] = q[k]; }
    out.quiet = o;
  }
  if ('timezone' in input) { try { new Intl.DateTimeFormat('en', { timeZone: String(input.timezone) }); out.timezone = String(input.timezone); } catch { errors.push('timezone invalid'); } }
  if (input.sources !== undefined && obj(input.sources)) {
    const o = {};
    if (Array.isArray(input.sources.hidden)) o.hidden = input.sources.hidden.map(String).filter((s) => SLUG.test(s)).slice(0, 50);
    if (Array.isArray(input.sources.custom)) o.custom = input.sources.custom.filter((c) => obj(c) && SLUG.test(String(c.id)) && typeof c.label === 'string').map((c) => ({ id: String(c.id), label: c.label.slice(0, 60) })).slice(0, 30);
    out.sources = o;
  }
  if (input.profile !== undefined && obj(input.profile)) {
    const p = input.profile, o = {};
    for (const k of ['name', 'email', 'phone']) if (k in p) { if (typeof p[k] !== 'string' || p[k].length > 200) errors.push(`profile.${k} invalid`); else o[k] = p[k].trim(); }
    if ('noticeDays' in p) { const v = n(p.noticeDays, 0, 365); if (Number.isNaN(v)) errors.push('profile.noticeDays invalid'); else o.noticeDays = v; }
    out.profile = o;
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/** Deep merge (plain objects only) used for settings. */
export function deepMerge(base, patch) {
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k]) ? deepMerge(out[k], v) : v;
  }
  return out;
}
