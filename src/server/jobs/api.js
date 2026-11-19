// Job Hunt OS — Worker API under /api/jobs/* (the caller has already checked the login cookie).
// Single user. D1 (JOBS_DB) for records, R2 (FILES) for résumés / offer letters. Every write: same-origin check,
// JSON size limit, field validation (src/lib/jobs/schema.js).
import { ENTITIES, validate, validateSettings, deepMerge, ID_RE } from '../../lib/jobs/schema.js';
import { DEFAULT_SETTINGS, STATUS_IDS, statusLabel, sourceLabel } from '../../lib/jobs/constants.js';
import { transition } from '../../lib/jobs/status.js';
import { followUpReminder, roundReminders, offerReminder, snoozeUntil } from '../../lib/jobs/reminders.js';
import { defaultTemplates, defaultAnswers } from '../../lib/jobs/templates.js';
import { checkUrl, parseJobHtml, parseJobText, looksLoginWalled, sourceFromUrl } from '../../lib/jobs/capture.js';
import { evaluatePay, payText } from '../../lib/jobs/pay.js';
import { toCSV } from '../../lib/jobs/csv.js';
import { buildICS, roundEvent } from '../../lib/jobs/ics.js';
import { fmtDate, fmtDateTime } from '../../lib/jobs/time.js';
import { sendPush } from '../../lib/jobs/webpush.js';
import { newId, all, first, run, insertStmt, updateStmt, shapeApp, shapeEvent, loadSettings, saveSettings, syncReminders, closeReminders, eventStmt } from './db.js';

const JSON_MAX = 256 * 1024;
const FILE_MAX = 10 * 1024 * 1024;
const HDR = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...HDR, ...extra } });
const bad = (error, status = 400, extra = {}) => json({ error, ...extra }, status);

class HttpError extends Error { constructor(status, code, extra) { super(code); this.status = status; this.code = code; this.extra = extra; } }

/** Same-origin check for writes (CSRF): Origin must match when sent; Sec-Fetch-Site must be same-origin/none. */
function checkWrite(request, url) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) throw new HttpError(403, 'bad-origin');
  const sfs = request.headers.get('sec-fetch-site');
  if (sfs && sfs !== 'same-origin' && sfs !== 'none') throw new HttpError(403, 'bad-origin');
}
async function readJson(request) {
  const ct = request.headers.get('content-type') || '';
  if (!ct.includes('application/json')) throw new HttpError(415, 'json-required');
  if (Number(request.headers.get('content-length') || 0) > JSON_MAX) throw new HttpError(413, 'too-large');
  const text = await request.text();
  if (text.length > JSON_MAX) throw new HttpError(413, 'too-large');
  try { const v = JSON.parse(text || '{}'); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; return v; }
  catch { throw new HttpError(400, 'invalid-json'); }
}
const must = (r) => { if (!r.ok) throw new HttpError(422, 'invalid', { details: r.errors }); return r.value; };

// ------------------------------------------------------------------------------------------------ seed (first run)
async function seedIfNeeded(env, db, origin) {
  const { exists } = await loadSettings(db);
  if (exists) return false;
  let seed = {};
  try {
    if (env.ASSETS) {
      const r = await env.ASSETS.fetch(new Request(`${origin}/jobs/seed.json`));
      if (r.ok) seed = await r.json();
    }
  } catch { /* defaults */ }
  const settings = deepMerge(DEFAULT_SETTINGS, seed.settings || {});
  settings.seededFrom = seed.from || null;
  settings.seededAt = Date.now();
  const now = Date.now();
  const stmts = [db.prepare("INSERT OR IGNORE INTO settings (k, v, updated_at) VALUES ('app', ?, ?)").bind(JSON.stringify(settings), now)];
  if (!(await first(db, 'SELECT id FROM templates LIMIT 1'))) for (const t of defaultTemplates(seed)) stmts.push(insertStmt(db, 'templates', { id: newId(), ...t, created_at: now, updated_at: now }));
  if (!(await first(db, 'SELECT id FROM profile_answers LIMIT 1'))) for (const a of defaultAnswers(seed)) stmts.push(insertStmt(db, 'profile_answers', { id: newId(), ...a, created_at: now, updated_at: now }));
  await db.batch(stmts);
  return true;
}

// ------------------------------------------------------------------------------------------------ applications
async function getApp(db, id, { withDeleted = false } = {}) {
  const r = await first(db, `SELECT * FROM applications WHERE id = ?${withDeleted ? '' : ' AND deleted_at IS NULL'}`, id);
  if (!r) throw new HttpError(404, 'not-found');
  return r;
}
async function appDetail(db, id) {
  const app = shapeApp(await getApp(db, id));
  const [events, rounds, reminders, files, contacts] = await Promise.all([
    all(db, 'SELECT * FROM events WHERE application_id = ? ORDER BY at DESC, created_at DESC LIMIT 500', id),
    all(db, 'SELECT * FROM rounds WHERE application_id = ? ORDER BY COALESCE(scheduled_at, created_at)', id),
    all(db, 'SELECT * FROM reminders WHERE application_id = ? ORDER BY due_at', id),
    all(db, 'SELECT id, application_id, kind, name, file_name, mime, size, created_at FROM attachments WHERE application_id = ? AND deleted_at IS NULL ORDER BY created_at DESC', id),
    all(db, 'SELECT * FROM contacts WHERE application_id = ? ORDER BY created_at', id),
  ]);
  return { application: app, events: events.map(shapeEvent), rounds, reminders, files, contacts };
}

async function upsertCompany(db, name) {
  const n = String(name || '').trim();
  if (!n) return null;
  const ex = await first(db, 'SELECT id FROM companies WHERE name = ? COLLATE NOCASE', n);
  if (ex) return ex.id;
  const id = newId(), now = Date.now();
  await run(db, 'INSERT OR IGNORE INTO companies (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', id, n, now, now);
  return (await first(db, 'SELECT id FROM companies WHERE name = ? COLLATE NOCASE', n))?.id ?? id;
}

async function createApp(db, body, settings) {
  const v = must(validate('applications', body));
  const now = Date.now();
  const id = body.id && ID_RE.test(String(body.id)) ? String(body.id) : newId();
  if (await first(db, 'SELECT id FROM applications WHERE id = ?', id)) throw new HttpError(409, 'exists');
  const row = { ...ENTITIES.applications.defaults, ...v, id, created_at: now, updated_at: now, last_activity_at: now };
  if (row.pay_min != null || row.pay_max != null) { if (body.pay_disclosed === undefined) row.pay_disclosed = 1; }
  row.company_id = row.company_id || (await upsertCompany(db, row.company_name));
  if (row.status !== 'wishlist' && !row.applied_at && row.status !== 'withdrawn') row.applied_at = now;
  row.max_stage = Math.max(0, STATUS_IDS.indexOf(row.status) <= 5 ? STATUS_IDS.indexOf(row.status) : 0);
  const stmts = [insertStmt(db, 'applications', row), eventStmt(db, id, { kind: 'created', title: `Added (${sourceLabel(row.source, settings.sources?.custom)})`, body: body.capture_via ? `Captured via ${body.capture_via}` : '', at: now })];
  await db.batch(stmts);
  if (row.applied_at && row.status === 'applied') await syncReminders(db, [followUpReminder(row, settings)], null);
  if (row.offer_deadline) await syncReminders(db, [offerReminder(row, settings)], null);
  return shapeApp(await getApp(db, id));
}

async function changeStatus(db, app, to, settings, extra = {}) {
  const t = transition(app, to, Date.now(), { force: !!extra.force });
  if (!t.ok) throw new HttpError(409, 'bad-transition', { reason: t.reason });
  const patch = { ...t.patch };
  if (extra.offer_deadline !== undefined) patch.offer_deadline = extra.offer_deadline;
  const ev = { ...t.event, body: extra.note || '' };
  await db.batch([updateStmt(db, 'applications', app.id, patch), eventStmt(db, app.id, ev)]);
  await closeReminders(db, app.id, t.closeReminders);
  const next = { ...app, ...patch };
  if (to === 'applied' && next.applied_at) await syncReminders(db, [followUpReminder(next, settings)], null);
  if (to === 'offer' && next.offer_deadline) await syncReminders(db, [offerReminder(next, settings)], { application_id: app.id, kinds: ['offer_deadline'] });
  return next;
}

async function patchApp(db, id, body, settings) {
  const app = await getApp(db, id);
  const { status, ...rest } = body;
  const v = must(validate('applications', rest, { partial: true }));
  const now = Date.now();
  if (Object.keys(v).length) {
    if (v.company_name && v.company_name !== app.company_name) v.company_id = await upsertCompany(db, v.company_name);
    if (('pay_min' in v || 'pay_max' in v) && !('pay_disclosed' in v)) v.pay_disclosed = (v.pay_min ?? app.pay_min) != null || (v.pay_max ?? app.pay_max) != null ? 1 : 0;
    await run(db, 'UPDATE applications SET ' + Object.keys(v).map((k) => `${k} = ?`).join(', ') + ', updated_at = ? WHERE id = ?', ...Object.values(v), now, id);
  }
  let cur = { ...app, ...v };
  if (status && status !== app.status) cur = await changeStatus(db, cur, status, settings, { note: body.status_note });
  if ('applied_at' in v && cur.applied_at && cur.status === 'applied') await syncReminders(db, [followUpReminder(cur, settings)], { application_id: id, kinds: ['follow_up'] });
  if ('offer_deadline' in v) await syncReminders(db, [cur.offer_deadline && !['accepted', 'rejected', 'withdrawn', 'ghosted'].includes(cur.status) ? offerReminder(cur, settings) : null], { application_id: id, kinds: ['offer_deadline'] });
  return shapeApp(await getApp(db, id));
}

async function markApplied(db, id, body, settings) {
  const app = await getApp(db, id);
  const at = body.at != null && Number.isFinite(Number(body.at)) ? Math.round(Number(body.at)) : Date.now();
  const patch = {};
  if (body.resume_id) { if (!ID_RE.test(String(body.resume_id))) throw new HttpError(422, 'invalid', { details: ['resume_id invalid'] }); patch.resume_id = String(body.resume_id); }
  if (body.source) { const s = must(validate('applications', { source: body.source }, { partial: true })); patch.source = s.source; }
  patch.applied_at = at;
  const resume = patch.resume_id ? await first(db, 'SELECT name FROM resume_versions WHERE id = ?', patch.resume_id) : null;
  let cur = { ...app, ...patch };
  await run(db, 'UPDATE applications SET ' + Object.keys(patch).map((k) => `${k} = ?`).join(', ') + ', last_activity_at = ?, updated_at = ? WHERE id = ?', ...Object.values(patch), Date.now(), Date.now(), id);
  if (app.status === 'wishlist') cur = await changeStatus(db, cur, 'applied', settings);
  const parts = [`Source: ${sourceLabel(cur.source, settings.sources?.custom)}`, resume ? `Résumé: ${resume.name}` : null, body.note ? String(body.note).slice(0, 2000) : null].filter(Boolean);
  await db.batch([eventStmt(db, id, { kind: 'applied', title: `Applied on ${fmtDate(at, settings.timezone)}`, body: parts.join('\n'), at, meta: { resume_id: patch.resume_id || null, source: cur.source } })]);
  await syncReminders(db, [followUpReminder(cur, settings, at)], { application_id: id, kinds: ['follow_up'] });
  return appDetail(db, id);
}

// ------------------------------------------------------------------------------------------------ rounds hooks
async function afterRoundWrite(db, round, settings, { created = false } = {}) {
  const app = await getApp(db, round.application_id);
  const drafts = roundReminders(round, app, settings, Date.now());
  await syncReminders(db, drafts, { round_id: round.id, kinds: ['prep', 'thank_you'] });
  const now = Date.now();
  const stmts = [db.prepare('UPDATE applications SET last_activity_at = ?, updated_at = ? WHERE id = ?').bind(now, now, app.id)];
  if (created) stmts.push(eventStmt(db, app.id, { kind: 'round', title: `Round added: ${round.title || round.kind}`, body: round.scheduled_at ? fmtDateTime(round.scheduled_at, settings.timezone) : '', meta: { round_id: round.id } }));
  else if (round.status === 'done' || round.outcome !== 'pending') stmts.push(eventStmt(db, app.id, { kind: 'round', title: `Round ${round.outcome !== 'pending' ? round.outcome : round.status}: ${round.title || round.kind}`, body: round.feedback || '', meta: { round_id: round.id } }));
  await db.batch(stmts);
  if (round.status === 'cancelled') await run(db, "DELETE FROM reminders WHERE round_id = ? AND status = 'pending'", round.id);
  // Scheduling a round moves the application forward automatically (OA → Screening, others → Interviews).
  const target = round.kind === 'oa' ? 'screening' : 'interviews';
  if (created && ['wishlist', 'applied', 'screening'].includes(app.status) && app.status !== target && STATUS_IDS.indexOf(target) > STATUS_IDS.indexOf(app.status)) {
    await changeStatus(db, app, target, settings, { note: 'Auto: a round was scheduled' });
  }
}

// ------------------------------------------------------------------------------------------------ generic CRUD
const GENERIC = { rounds: 'rounds', events: 'events', reminders: 'reminders', contacts: 'contacts', companies: 'companies', templates: 'templates', answers: 'answers', resumes: 'resumes', files: 'files' };
const SOFT = new Set(['resumes', 'files']);
const LIST_SQL = {
  rounds: 'SELECT * FROM rounds ORDER BY COALESCE(scheduled_at, created_at)',
  events: 'SELECT * FROM events ORDER BY at DESC LIMIT 1000',
  reminders: "SELECT * FROM reminders WHERE status = 'pending' OR updated_at > ? ORDER BY due_at",
  contacts: 'SELECT * FROM contacts ORDER BY name',
  companies: 'SELECT * FROM companies ORDER BY name',
  templates: 'SELECT * FROM templates ORDER BY sort, name',
  answers: 'SELECT * FROM profile_answers ORDER BY sort, label',
  resumes: 'SELECT * FROM resume_versions WHERE deleted_at IS NULL ORDER BY is_default DESC, created_at DESC',
  files: 'SELECT id, application_id, kind, name, file_name, mime, size, created_at FROM attachments WHERE deleted_at IS NULL ORDER BY created_at DESC',
};
const listEntity = (db, ent) => all(db, LIST_SQL[ent], ...(ent === 'reminders' ? [Date.now() - 14 * 86400000] : []));

async function genericCreate(db, ent, body, settings) {
  if (ent === 'resumes' || ent === 'files') throw new HttpError(400, 'use-upload', { hint: 'POST /api/jobs/upload (multipart)' });
  const spec = ENTITIES[ent];
  const v = must(validate(ent, body));
  const now = Date.now();
  const id = body.id && ID_RE.test(String(body.id)) ? String(body.id) : newId();
  const row = { ...spec.defaults, ...v, id, created_at: now };
  if (ent !== 'events') row.updated_at = now;
  if (ent === 'events') { row.at = row.at || now; row.meta = '{}'; }
  if (row.application_id) await getApp(db, row.application_id);
  if (ent === 'reminders') { row.dedupe_key = `custom:${id}`; row.sent_at = null; }
  if (await first(db, `SELECT id FROM ${spec.table} WHERE id = ?`, id)) throw new HttpError(409, 'exists');
  await insertStmt(db, spec.table, row).run();
  if (ent === 'rounds') await afterRoundWrite(db, row, settings, { created: true });
  if (ent === 'events') await run(db, 'UPDATE applications SET last_activity_at = MAX(COALESCE(last_activity_at, 0), ?), updated_at = ? WHERE id = ?', row.at, now, row.application_id);
  return first(db, `SELECT * FROM ${spec.table} WHERE id = ?`, id);
}

async function genericPatch(db, ent, id, body, settings) {
  const spec = ENTITIES[ent];
  const ex = await first(db, `SELECT * FROM ${spec.table} WHERE id = ?`, id);
  if (!ex) throw new HttpError(404, 'not-found');
  const now = Date.now();
  if (ent === 'reminders') {
    const p = {};
    if (body.snooze) { p.snoozed_until = typeof body.snooze === 'number' ? Math.round(body.snooze) : snoozeUntil(String(body.snooze), now); p.sent_at = null; p.status = 'pending'; }
    const v = must(validate('reminders', Object.fromEntries(Object.entries(body).filter(([k]) => k !== 'snooze')), { partial: true }));
    Object.assign(p, v);
    if ('due_at' in v) { p.sent_at = null; p.snoozed_until = null; }
    if (Object.keys(p).length) await updateStmt(db, 'reminders', id, { ...p, updated_at: now }).run();
    const r = await first(db, 'SELECT * FROM reminders WHERE id = ?', id);
    if (r.application_id && (p.status === 'done' || p.status === 'dismissed')) await eventStmt(db, r.application_id, { kind: 'reminder', title: `${p.status === 'done' ? 'Done' : 'Dismissed'}: ${r.title}` }).run();
    return r;
  }
  const v = must(validate(ent, body, { partial: true }));
  if (ent === 'resumes' && v.is_default) await run(db, 'UPDATE resume_versions SET is_default = 0');
  if (Object.keys(v).length) await updateStmt(db, spec.table, id, ent === 'events' ? v : { ...v, updated_at: now }).run();
  const row = await first(db, `SELECT * FROM ${spec.table} WHERE id = ?`, id);
  if (ent === 'rounds') await afterRoundWrite(db, row, settings);
  return row;
}

async function genericDelete(env, db, ent, id) {
  const spec = ENTITIES[ent];
  const ex = await first(db, `SELECT * FROM ${spec.table} WHERE id = ?`, id);
  if (!ex) throw new HttpError(404, 'not-found');
  if (SOFT.has(ent)) { await run(db, `UPDATE ${spec.table} SET deleted_at = ? WHERE id = ?`, Date.now(), id); return { ok: true, soft: true, item: ex }; }
  await run(db, `DELETE FROM ${spec.table} WHERE id = ?`, id);
  return { ok: true, item: ex };
}

// ------------------------------------------------------------------------------------------------ capture
async function readLimited(res, max) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks = []; let n = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); n += value.length;
    if (n > max) { try { await reader.cancel(); } catch { /* ignore */ } break; }
  }
  const buf = new Uint8Array(Math.min(n, max)); let o = 0;
  for (const c of chunks) { const take = Math.min(c.length, buf.length - o); buf.set(c.subarray(0, take), o); o += take; if (o >= buf.length) break; }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

export async function capture(env, db, body) {
  if (typeof body.text === 'string' && body.text.trim()) {
    const f = parseJobText(body.text.slice(0, 100000));
    return { ok: true, via: 'text', fields: { ...f, url: '', source: 'other' } };
  }
  const allowPrivate = env.CAPTURE_ALLOW_PRIVATE === '1';
  const chk = checkUrl(body.url, { allowPrivate });
  if (!chk.ok) return { ok: false, reason: chk.reason, fields: { url: String(body.url || '').slice(0, 2048) } };
  const startUrl = chk.url.toString();
  const base = { url: startUrl, source: sourceFromUrl(startUrl) };
  const dup = await first(db, 'SELECT id, company_name, role FROM applications WHERE (url = ? OR apply_url = ?) AND deleted_at IS NULL', startUrl, startUrl);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Number(env.CAPTURE_TIMEOUT_MS) || 8000);
  try {
    let cur = startUrl, res;
    for (let hop = 0; hop < 5; hop++) {
      res = await fetch(cur, { redirect: 'manual', signal: ctrl.signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; PrepOS-JobCapture/1.0; personal job tracker)', accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', 'accept-language': 'en-IN,en;q=0.8' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        const next = new URL(res.headers.get('location'), cur).toString();
        const c2 = checkUrl(next, { allowPrivate });
        if (!c2.ok) return { ok: false, reason: `Redirect blocked: ${c2.reason}`, fields: base, duplicateOf: dup };
        cur = next; continue;
      }
      break;
    }
    if (!res || res.status >= 300) return { ok: false, reason: res && [401, 403, 429, 999].includes(res.status) ? `The site refused automated access (HTTP ${res.status}) — fill the fields manually or paste the JD text.` : `Could not fetch the page (HTTP ${res?.status ?? '?'})`, fields: base, duplicateOf: dup };
    const ct = res.headers.get('content-type') || '';
    if (!/html|xml/i.test(ct)) return { ok: false, reason: 'The link is not a web page (PDF or file?) — fill the fields manually.', fields: base, duplicateOf: dup };
    const html = await readLimited(res, 2 * 1024 * 1024);
    if (looksLoginWalled(cur, html)) return { ok: false, reason: 'This page needs a login — Prep OS never signs in to job sites. Paste the JD text or fill the fields manually.', fields: base, duplicateOf: dup };
    const f = parseJobHtml(html, cur);
    const got = !!(f.title || f.company);
    return { ok: got, via: f.via.join('+') || 'none', reason: got ? undefined : 'No job details found on the page — fill the fields manually.', fields: { ...base, ...f, finalUrl: cur }, duplicateOf: dup };
  } catch (e) {
    return { ok: false, reason: e?.name === 'AbortError' ? 'The site took too long to respond — fill the fields manually.' : 'Could not reach the site — fill the fields manually.', fields: base, duplicateOf: dup };
  } finally { clearTimeout(timer); }
}

// ------------------------------------------------------------------------------------------------ files (R2)
const MIME = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
function sniff(bytes, name) {
  const ext = String(name || '').toLowerCase().split('.').pop();
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return ext === 'pdf' || !['docx'].includes(ext) ? 'pdf' : null; // %PDF
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04 && ext === 'docx') return 'docx'; // ZIP (OOXML)
  return null;
}
const safeName = (n) => String(n || 'file').replace(/[^\w.\- ()]+/g, '_').slice(0, 120) || 'file';

async function upload(request, env, db, settings) {
  if (!env.FILES) throw new HttpError(501, 'files-not-configured');
  const len = Number(request.headers.get('content-length') || 0);
  if (len > FILE_MAX + 64 * 1024) throw new HttpError(413, 'too-large', { max: FILE_MAX });
  let form;
  try { form = await request.formData(); } catch { throw new HttpError(400, 'multipart-required'); }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new HttpError(422, 'invalid', { details: ['file is required'] });
  if (file.size > FILE_MAX) throw new HttpError(413, 'too-large', { max: FILE_MAX });
  if (file.size === 0) throw new HttpError(422, 'invalid', { details: ['file is empty'] });
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniff(buf, file.name);
  if (!type) throw new HttpError(415, 'pdf-or-docx-only');
  const target = String(form.get('target') || 'resume');
  const id = newId(), now = Date.now();
  const key = `${target === 'resume' ? 'resumes' : 'attachments'}/${id}/${safeName(file.name)}`;
  await env.FILES.put(key, buf, { httpMetadata: { contentType: MIME[type] }, customMetadata: { name: safeName(file.name) } });
  if (target === 'resume') {
    const v = must(validate('resumes', { name: String(form.get('name') || file.name.replace(/\.[^.]+$/, '')).slice(0, 120), notes: String(form.get('notes') || '').slice(0, 1000), is_default: form.get('is_default') === '1' }));
    const hasDefault = await first(db, 'SELECT id FROM resume_versions WHERE is_default = 1 AND deleted_at IS NULL');
    if (v.is_default) await run(db, 'UPDATE resume_versions SET is_default = 0');
    await insertStmt(db, 'resume_versions', { id, ...v, is_default: v.is_default || !hasDefault ? 1 : 0, file_key: key, file_name: safeName(file.name), mime: MIME[type], size: buf.length, created_at: now, updated_at: now }).run();
    return first(db, 'SELECT * FROM resume_versions WHERE id = ?', id);
  }
  const v = must(validate('files', { application_id: form.get('application_id') || null, kind: String(form.get('kind') || 'other'), name: String(form.get('name') || file.name).slice(0, 200) }));
  if (v.application_id) await getApp(db, v.application_id);
  await insertStmt(db, 'attachments', { id, application_id: v.application_id ?? null, kind: v.kind || 'other', name: v.name || safeName(file.name), file_key: key, file_name: safeName(file.name), mime: MIME[type], size: buf.length, created_at: now, updated_at: now }).run();
  if (v.application_id) await eventStmt(db, v.application_id, { kind: 'file', title: `File added: ${v.name || file.name}`, meta: { file_id: id } }).run();
  return first(db, 'SELECT id, application_id, kind, name, file_name, mime, size, created_at FROM attachments WHERE id = ?', id);
}

async function download(env, db, table, id) {
  if (!env.FILES) throw new HttpError(501, 'files-not-configured');
  const row = await first(db, `SELECT * FROM ${table} WHERE id = ? AND deleted_at IS NULL`, id);
  if (!row || !row.file_key) throw new HttpError(404, 'not-found');
  const obj = await env.FILES.get(row.file_key);
  if (!obj) throw new HttpError(404, 'file-missing');
  const name = row.file_name || 'file';
  return new Response(obj.body, { headers: { 'content-type': row.mime || 'application/octet-stream', 'content-disposition': `attachment; filename="${name.replace(/"/g, '')}"`, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow' } });
}

// ------------------------------------------------------------------------------------------------ export
async function exportAll(db) {
  const tables = ['settings', 'companies', 'applications', 'contacts', 'rounds', 'events', 'reminders', 'templates', 'profile_answers', 'resume_versions', 'attachments'];
  const out = {};
  for (const t of tables) out[t] = await all(db, `SELECT * FROM ${t}`);
  out.push_subscriptions = (await all(db, 'SELECT id, created_at, last_ok_at FROM push_subscriptions'));
  return out;
}
async function exportCsv(db, settings) {
  const apps = (await all(db, 'SELECT a.*, r.name AS resume_name FROM applications a LEFT JOIN resume_versions r ON r.id = a.resume_id WHERE a.deleted_at IS NULL ORDER BY a.created_at')).map(shapeApp);
  const tz = settings.timezone;
  const H = ['Company', 'Role', 'Status', 'Priority', 'Source', 'Location', 'Work mode', 'Pay', 'Pay min', 'Pay max', 'Pay basis', 'Currency', 'Pay vs target', 'Applied', 'Last activity', 'Résumé', 'Referral', 'Recruiter', 'Tags', 'Link', 'Notes', 'Id'];
  const rows = apps.map((a) => {
    const ev = evaluatePay(a, settings.target);
    return [a.company_name, a.role, statusLabel(a.status), a.priority, sourceLabel(a.source, settings.sources?.custom), a.location, a.work_mode, payText(a), a.pay_min, a.pay_max, a.pay_basis, a.currency,
      { green: 'meets', yellow: 'near/unknown', red: 'below', none: '' }[ev.level], a.applied_at ? fmtDate(a.applied_at, tz) : '', a.last_activity_at ? fmtDate(a.last_activity_at, tz) : '', a.resume_name || '', a.referral_name, a.recruiter_name, a.tags, a.url, a.notes, a.id];
  });
  return toCSV(H, rows);
}

// ------------------------------------------------------------------------------------------------ push
const vapidOf = (env) => (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'mailto:noreply@example.com' } : null);
export async function pushToAll(env, db, payload, opts = {}) {
  const vapid = vapidOf(env);
  if (!vapid) return { sent: 0, failed: 0, results: [], error: 'push-not-configured' };
  const subs = await all(db, 'SELECT * FROM push_subscriptions');
  const results = [];
  for (const s of subs) {
    try {
      const r = await sendPush(s, payload, vapid, opts);
      results.push({ id: s.id, status: r.status });
      if (r.ok) await run(db, 'UPDATE push_subscriptions SET last_ok_at = ?, fail_count = 0 WHERE id = ?', Date.now(), s.id);
      else if (r.gone) await run(db, 'DELETE FROM push_subscriptions WHERE id = ?', s.id);
      else await run(db, 'UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE id = ?', s.id);
    } catch (e) { results.push({ id: s.id, status: 0, error: String(e?.message || e) }); }
  }
  return { sent: results.filter((r) => r.status >= 200 && r.status < 300).length, failed: results.filter((r) => !(r.status >= 200 && r.status < 300)).length, results };
}

async function subscribe(env, db, body, request) {
  const ep = String(body?.endpoint || ''), keys = body?.keys || {};
  const insecureOk = env.PUSH_ALLOW_INSECURE === '1';
  if (!(ep.startsWith('https://') || (insecureOk && ep.startsWith('http://'))) || ep.length > 1000) throw new HttpError(422, 'invalid', { details: ['endpoint must be https'] });
  if (!/^[A-Za-z0-9_-]{80,100}$/.test(String(keys.p256dh || '')) || !/^[A-Za-z0-9_-]{16,32}$/.test(String(keys.auth || ''))) throw new HttpError(422, 'invalid', { details: ['bad keys'] });
  const count = (await first(db, 'SELECT COUNT(*) AS n FROM push_subscriptions'))?.n || 0;
  if (count >= 20 && !(await first(db, 'SELECT id FROM push_subscriptions WHERE endpoint = ?', ep))) throw new HttpError(429, 'too-many-subscriptions');
  const ua = String(request.headers.get('user-agent') || '').slice(0, 200);
  await run(db, 'INSERT INTO push_subscriptions (id, endpoint, p256dh, auth, ua, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fail_count = 0',
    newId(), ep, keys.p256dh, keys.auth, ua, Date.now());
  return { ok: true, devices: (await first(db, 'SELECT COUNT(*) AS n FROM push_subscriptions'))?.n || 0 };
}

// ------------------------------------------------------------------------------------------------ router
export async function jobsApi(request, env, url) {
  const db = env.JOBS_DB;
  if (!db) return bad('jobs-not-configured', 501);
  const parts = url.pathname.replace(/^\/api\/jobs\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const m = request.method;
  const isWrite = !['GET', 'HEAD'].includes(m);
  try {
    if (isWrite) checkWrite(request, url);
    const [a, b, c] = parts;
    if (b && !ID_RE.test(b) && !['subscribe', 'unsubscribe', 'test', 'status', 'reseed'].includes(b)) throw new HttpError(400, 'bad-id');
    const settings = (await loadSettings(db)).settings;

    if (a === 'bootstrap' && m === 'GET') {
      const seeded = await seedIfNeeded(env, db, url.origin);
      const s = seeded ? (await loadSettings(db)).settings : settings;
      const [apps, rounds, reminders, templates, answers, resumes, files, contacts, subs] = await Promise.all([
        all(db, 'SELECT id, company_id, company_name, role, url, apply_url, source, source_detail, location, work_mode, status, max_stage, priority, pay_min, pay_max, pay_basis, currency, pay_disclosed, resume_id, referral_name, referral_contact, recruiter_name, recruiter_email, tags, applied_at, offer_deadline, last_activity_at, created_at, updated_at, substr(jd_text, 1, 4000) AS jd_text FROM applications WHERE deleted_at IS NULL ORDER BY updated_at DESC'),
        listEntity(db, 'rounds'), listEntity(db, 'reminders'), listEntity(db, 'templates'), listEntity(db, 'answers'), listEntity(db, 'resumes'), listEntity(db, 'files'), listEntity(db, 'contacts'),
        first(db, 'SELECT COUNT(*) AS n FROM push_subscriptions'),
      ]);
      return json({ settings: s, seeded, applications: apps.map(shapeApp), rounds, reminders, templates, answers, resumes, files, contacts, push: { configured: !!vapidOf(env), publicKey: env.VAPID_PUBLIC_KEY || null, devices: subs?.n || 0 }, serverTime: Date.now() });
    }

    if (a === 'settings') {
      if (b === 'reseed' && m === 'POST') {
        let seed = {};
        try { const r = await env.ASSETS.fetch(new Request(`${url.origin}/jobs/seed.json`)); if (r.ok) seed = await r.json(); } catch { /* ignore */ }
        if (!seed.settings?.playbook) throw new HttpError(404, 'no-playbook');
        const next = deepMerge(settings, { playbook: seed.settings.playbook });
        await saveSettings(db, next);
        return json({ settings: next });
      }
      if (m === 'GET') return json({ settings });
      if (m === 'PUT' || m === 'PATCH') {
        const v = must(validateSettings(await readJson(request)));
        const next = deepMerge(settings, v);
        await saveSettings(db, next);
        return json({ settings: next });
      }
    }

    if (a === 'capture' && m === 'POST') return json(await capture(env, db, await readJson(request)));
    if (a === 'upload' && m === 'POST') return json(await upload(request, env, db, settings), 201);
    if (a === 'export.json' && m === 'GET') return new Response(JSON.stringify({ app: 'job-hunt-os', version: 1, exportedAt: Date.now(), data: await exportAll(db) }, null, 2), { headers: { ...HDR, 'content-disposition': 'attachment; filename="job-hunt-export.json"' } });
    if (a === 'export.csv' && m === 'GET') return new Response(await exportCsv(db, settings), { headers: { ...HDR, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="job-applications.csv"' } });

    if (a === 'calendar.ics' && m === 'GET') {
      const rows = await all(db, "SELECT r.*, a.company_name, a.role FROM rounds r JOIN applications a ON a.id = r.application_id WHERE a.deleted_at IS NULL AND r.status != 'cancelled' AND r.scheduled_at > ? ORDER BY r.scheduled_at", Date.now() - 7 * 86400000);
      return new Response(buildICS(rows.map((r) => roundEvent(r, { id: r.application_id, company_name: r.company_name, role: r.role }, url.origin))), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="interviews.ics"', 'cache-control': 'no-store' } });
    }

    if (a === 'push') {
      if (b === 'subscribe' && m === 'POST') return json(await subscribe(env, db, await readJson(request), request));
      if (b === 'unsubscribe' && m === 'POST') { const body = await readJson(request); await run(db, 'DELETE FROM push_subscriptions WHERE endpoint = ?', String(body.endpoint || '')); return json({ ok: true, devices: (await first(db, 'SELECT COUNT(*) AS n FROM push_subscriptions'))?.n || 0 }); }
      if (b === 'test' && m === 'POST') {
        const r = await pushToAll(env, db, { title: 'Job Hunt OS', body: 'Test notification — push is working 🎉', url: '/jobs/settings/#notifications', tag: 'test' }, { urgency: 'high', ttl: 600 });
        if (r.error) throw new HttpError(501, r.error);
        return json(r);
      }
      if (b === 'status' && m === 'GET') return json({ configured: !!vapidOf(env), publicKey: env.VAPID_PUBLIC_KEY || null, devices: (await first(db, 'SELECT COUNT(*) AS n FROM push_subscriptions'))?.n || 0 });
    }

    if (a === 'applications') {
      if (!b) {
        if (m === 'GET') return json({ applications: (await all(db, 'SELECT * FROM applications WHERE deleted_at IS NULL ORDER BY updated_at DESC')).map(shapeApp) });
        if (m === 'POST') return json({ application: await createApp(db, await readJson(request), settings) }, 201);
      } else if (!c) {
        if (m === 'GET') return json(await appDetail(db, b));
        if (m === 'PATCH') return json({ application: await patchApp(db, b, await readJson(request), settings) });
        if (m === 'DELETE') { await getApp(db, b); await run(db, 'UPDATE applications SET deleted_at = ? WHERE id = ?', Date.now(), b); return json({ ok: true, soft: true }); }
      } else {
        if (c === 'restore' && m === 'POST') { await getApp(db, b, { withDeleted: true }); await run(db, 'UPDATE applications SET deleted_at = NULL, updated_at = ? WHERE id = ?', Date.now(), b); return json({ application: shapeApp(await getApp(db, b)) }); }
        if (c === 'status' && m === 'POST') {
          const body = await readJson(request);
          const app = await getApp(db, b);
          const extra = { note: typeof body.note === 'string' ? body.note.slice(0, 2000) : '', force: body.undo === true };
          if (body.offer_deadline != null) { const v = must(validate('applications', { offer_deadline: body.offer_deadline }, { partial: true })); extra.offer_deadline = v.offer_deadline; }
          await changeStatus(db, app, String(body.status || ''), settings, extra);
          return json(await appDetail(db, b));
        }
        if (c === 'applied' && m === 'POST') return json(await markApplied(db, b, await readJson(request), settings));
        if (c === 'events' && m === 'POST') { const body = await readJson(request); return json({ event: shapeEvent(await genericCreate(db, 'events', { ...body, application_id: b }, settings)) }, 201); }
      }
    }

    if (a === 'rounds' && b && c === 'ics' && m === 'GET') {
      const r = await first(db, 'SELECT r.*, a.company_name, a.role FROM rounds r JOIN applications a ON a.id = r.application_id WHERE r.id = ?', b);
      if (!r || !r.scheduled_at) throw new HttpError(404, 'not-found');
      const ics = buildICS([roundEvent(r, { id: r.application_id, company_name: r.company_name, role: r.role }, url.origin)]);
      const fname = `interview-${String(r.company_name || 'round').replace(/[^\w-]+/g, '-').toLowerCase().slice(0, 40)}.ics`;
      return new Response(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${fname}"`, 'cache-control': 'no-store' } });
    }
    if (a === 'resumes' && b && c === 'file' && m === 'GET') return download(env, db, 'resume_versions', b);
    if (a === 'files' && b && c === 'file' && m === 'GET') return download(env, db, 'attachments', b);
    if ((a === 'resumes' || a === 'files') && b && c === 'restore' && m === 'POST') {
      const t = ENTITIES[a].table;
      await run(db, `UPDATE ${t} SET deleted_at = NULL WHERE id = ?`, b);
      return json({ item: await first(db, `SELECT * FROM ${t} WHERE id = ?`, b) });
    }

    if (GENERIC[a]) {
      if (!b) {
        if (m === 'GET') return json({ items: await listEntity(db, a) });
        if (m === 'POST') return json({ item: await genericCreate(db, a, await readJson(request), settings) }, 201);
      } else if (!c) {
        if (m === 'GET') { const r = await first(db, `SELECT * FROM ${ENTITIES[a].table} WHERE id = ?`, b); if (!r) throw new HttpError(404, 'not-found'); return json({ item: r }); }
        if (m === 'PATCH') return json({ item: await genericPatch(db, a, b, await readJson(request), settings) });
        if (m === 'DELETE') return json(await genericDelete(env, db, a, b));
      }
    }
    return bad('not-found', 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code, ...(e.extra || {}) }, e.status);
    const msg = String(e?.message || e);
    if (/no such table/i.test(msg)) return bad('db-not-migrated', 503, { hint: 'Apply migrations/jobs/*.sql with wrangler d1 execute' });
    if (/UNIQUE constraint/i.test(msg)) return bad('conflict', 409);
    if (/FOREIGN KEY/i.test(msg)) return bad('missing-parent', 422);
    console.error('jobs api error', msg);
    return bad('server-error', 500);
  }
}
