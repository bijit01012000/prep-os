// D1 helpers for Job Hunt OS (Worker only).
import { DEFAULT_SETTINGS } from '../../lib/jobs/constants.js';
import { deepMerge } from '../../lib/jobs/schema.js';
import { b64u } from '../../lib/jobs/webpush.js';

export const newId = () => b64u(crypto.getRandomValues(new Uint8Array(12))); // 16 chars, URL-safe

export async function all(db, sql, ...args) { return (await db.prepare(sql).bind(...args).all()).results || []; }
export async function first(db, sql, ...args) { return (await db.prepare(sql).bind(...args).first()) ?? null; }
export async function run(db, sql, ...args) { return db.prepare(sql).bind(...args).run(); }

/** INSERT a row object. */
export function insertStmt(db, table, row, { orIgnore = false } = {}) {
  const keys = Object.keys(row);
  return db.prepare(`INSERT ${orIgnore ? 'OR IGNORE ' : ''}INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).bind(...keys.map((k) => row[k]));
}
export function updateStmt(db, table, id, patch) {
  const keys = Object.keys(patch);
  return db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map((k) => patch[k]), id);
}

/** Parse JSON columns for the client. */
export function shapeApp(r) {
  if (!r) return r;
  let tags = [];
  try { tags = JSON.parse(r.tags || '[]'); } catch { /* ignore */ }
  return { ...r, tags };
}
export function shapeEvent(r) {
  let meta = {};
  try { meta = JSON.parse(r.meta || '{}'); } catch { /* ignore */ }
  return { ...r, meta };
}

export async function loadSettings(db) {
  const row = await first(db, "SELECT v FROM settings WHERE k = 'app'");
  let v = {};
  if (row) { try { v = JSON.parse(row.v); } catch { /* ignore */ } }
  return { settings: deepMerge(DEFAULT_SETTINGS, v), exists: !!row };
}
export async function saveSettings(db, settings) {
  await run(db, "INSERT INTO settings (k, v, updated_at) VALUES ('app', ?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?1, updated_at = ?2", JSON.stringify(settings), Date.now());
}

/**
 * Insert reminder drafts (dedupe on dedupe_key) and, for a scope (application or round + kinds), remove pending
 * reminders whose key is no longer produced (e.g. interview rescheduled).
 */
export async function syncReminders(db, drafts, scope) {
  const now = Date.now();
  const list = drafts.filter(Boolean);
  const stmts = [];
  if (scope) {
    const keys = list.map((d) => d.dedupe_key);
    const where = scope.round_id ? 'round_id = ?' : 'application_id = ?';
    const kinds = scope.kinds.map(() => '?').join(', ');
    stmts.push(db.prepare(`DELETE FROM reminders WHERE ${where} AND status = 'pending' AND kind IN (${kinds})${keys.length ? ` AND dedupe_key NOT IN (${keys.map(() => '?').join(', ')})` : ''}`)
      .bind(scope.round_id || scope.application_id, ...scope.kinds, ...keys));
  }
  for (const d of list) {
    stmts.push(insertStmt(db, 'reminders', {
      id: newId(), application_id: d.application_id ?? null, round_id: d.round_id ?? null, kind: d.kind, title: d.title.slice(0, 200), body: (d.body || '').slice(0, 2000),
      due_at: Math.round(d.due_at), status: 'pending', snoozed_until: null, sent_at: null, dedupe_key: d.dedupe_key, created_at: now, updated_at: now,
    }, { orIgnore: true }));
  }
  if (stmts.length) await db.batch(stmts);
}

export async function closeReminders(db, applicationId, kinds) {
  if (!kinds?.length) return;
  await run(db, `UPDATE reminders SET status = 'done', updated_at = ? WHERE application_id = ? AND status = 'pending' AND kind IN (${kinds.map(() => '?').join(', ')})`, Date.now(), applicationId, ...kinds);
}

export function eventStmt(db, applicationId, ev) {
  const now = Date.now();
  return insertStmt(db, 'events', { id: newId(), application_id: applicationId, kind: ev.kind || 'note', title: String(ev.title || '').slice(0, 200), body: String(ev.body || '').slice(0, 10000), meta: JSON.stringify(ev.meta || {}), at: ev.at || now, created_at: now });
}
