// Cron (every 15 min): create "stale" nudges, send due reminders as Web Push (quiet hours, de-dup), purge old soft-deletes.
import { staleApps, staleReminder } from '../../lib/jobs/reminders.js';
import { inQuietHours } from '../../lib/jobs/time.js';
import { all, run, loadSettings, syncReminders } from './db.js';
import { pushToAll } from './api.js';

const MAX_INDIVIDUAL = 4;
const PURGE_AFTER = 30 * 86400000;

export async function runCron(env, scheduledTime = Date.now()) {
  const db = env.JOBS_DB;
  if (!db) return { skipped: 'no-db' };
  const now = Number(scheduledTime) || Date.now();
  const { settings, exists } = await loadSettings(db);
  if (!exists) return { skipped: 'not-set-up' };
  const out = { stale: 0, due: 0, pushed: 0, quiet: false, purged: 0 };

  // 1) stale applications → a "suggest Ghosted" reminder (dedupe key includes last activity, so one per silence period)
  const apps = await all(db, "SELECT id, company_name, role, status, applied_at, last_activity_at, created_at, deleted_at FROM applications WHERE deleted_at IS NULL AND status IN ('applied','screening','interviews')");
  const stale = staleApps(apps, settings, now);
  if (stale.length) await syncReminders(db, stale.map((a) => staleReminder(a, settings)), null);
  out.stale = stale.length;

  // 2) purge soft-deleted rows (and their R2 files) after 30 days
  const old = now - PURGE_AFTER;
  for (const t of ['resume_versions', 'attachments']) {
    const rows = await all(db, `SELECT id, file_key FROM ${t} WHERE deleted_at IS NOT NULL AND deleted_at < ?`, old);
    for (const r of rows) { try { if (r.file_key && env.FILES) await env.FILES.delete(r.file_key); } catch { /* retry next run */ continue; } await run(db, `DELETE FROM ${t} WHERE id = ?`, r.id); out.purged++; }
  }
  const pa = await run(db, 'DELETE FROM applications WHERE deleted_at IS NOT NULL AND deleted_at < ?', old);
  out.purged += pa?.meta?.changes || 0;

  // 3) due reminders → push (unless quiet hours; they go out at the end of the quiet window)
  if (inQuietHours(now, settings.quiet, settings.timezone)) { out.quiet = true; return out; }
  const due = await all(db, "SELECT r.*, a.deleted_at AS app_deleted FROM reminders r LEFT JOIN applications a ON a.id = r.application_id WHERE r.status = 'pending' AND r.sent_at IS NULL AND COALESCE(r.snoozed_until, r.due_at) <= ? ORDER BY COALESCE(r.snoozed_until, r.due_at) LIMIT 50", now);
  const live = due.filter((r) => !r.app_deleted);
  // claim each reminder first (UPDATE … WHERE sent_at IS NULL) → two overlapping cron runs never double-send
  const claimed = [];
  for (const r of live) {
    const res = await run(db, 'UPDATE reminders SET sent_at = ? WHERE id = ? AND sent_at IS NULL', now, r.id);
    if ((res?.meta?.changes ?? 1) > 0) claimed.push(r);
  }
  out.due = claimed.length;
  if (!claimed.length) return out;
  const link = (r) => (r.application_id ? `/jobs/app/?id=${encodeURIComponent(r.application_id)}${r.round_id ? '#rounds' : ''}` : '/jobs/');
  if (claimed.length <= MAX_INDIVIDUAL) {
    for (const r of claimed) {
      const res = await pushToAll(env, db, { title: r.title, body: r.body || 'Open Job Hunt OS', url: link(r), tag: `rem-${r.id}`, rid: r.id }, { urgency: ['offer_deadline', 'prep'].includes(r.kind) ? 'high' : 'normal', topic: `r${r.id}` });
      out.pushed += res.sent;
    }
  } else {
    const res = await pushToAll(env, db, { title: `${claimed.length} job-hunt reminders due`, body: claimed.slice(0, 3).map((r) => '• ' + r.title).join('\n') + (claimed.length > 3 ? `\n+${claimed.length - 3} more` : ''), url: '/jobs/', tag: 'digest' }, { urgency: 'normal', topic: 'digest' });
    out.pushed += res.sent;
  }
  return out;
}
