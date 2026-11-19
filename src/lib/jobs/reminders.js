// Reminder rules (pure). Each rule returns reminder drafts with a stable `dedupe_key`, so re-running a rule never
// creates duplicates and rescheduling an interview replaces the old nudge.
import { DEFAULT_SETTINGS, ACTIVE_STATUSES } from './constants.js';
import { DAY, HOUR, MIN, startOfWeek, fmtDateTime } from './time.js';

const rules = (s) => ({ ...DEFAULT_SETTINGS.rules, ...(s?.rules || {}) });
const who = (app) => `${app.role || 'Role'} @ ${app.company_name || 'company'}`;

/** "Follow up N days after applying if no response". */
export function followUpReminder(app, settings, appliedAt = app.applied_at) {
  if (!appliedAt) return null;
  const r = rules(settings);
  return {
    kind: 'follow_up', application_id: app.id, round_id: null,
    title: `Follow up: ${who(app)}`,
    body: `No response ${r.followUpDays} days after applying — send the follow-up template.`,
    due_at: appliedAt + r.followUpDays * DAY,
    dedupe_key: `fu:${app.id}:${appliedAt}`,
  };
}

/** For a scheduled round: "prep" N days before (or immediately if closer) and "thank-you" 2 h after it ends. */
export function roundReminders(round, app, settings, now = Date.now()) {
  if (!round?.scheduled_at || round.status === 'cancelled') return [];
  const r = rules(settings), at = Number(round.scheduled_at), dur = Number(round.duration_min || 60) * MIN;
  const out = [];
  const tz = settings?.timezone;
  const prepAt = Math.max(at - r.prepDays * DAY, Math.min(now, at - HOUR));
  if (at > now && round.status !== 'done') out.push({
    kind: 'prep', application_id: app.id, round_id: round.id,
    title: `Prep: ${round.title || round.kind || 'interview'} — ${who(app)}`,
    body: `Interview on ${fmtDateTime(at, tz)}. Open the prep list for this round.`,
    due_at: prepAt, dedupe_key: `prep:${round.id}:${at}`,
  });
  out.push({
    kind: 'thank_you', application_id: app.id, round_id: round.id,
    title: `Send thank-you: ${who(app)}`,
    body: `Thank ${round.interviewer || 'the interviewer'} for the ${round.title || 'interview'} (template ready in the Apply Kit).`,
    due_at: at + dur + r.thankYouHours * HOUR, dedupe_key: `ty:${round.id}:${at}`,
  });
  return out;
}

/** Offer deadline: nudge 48 h before (or now if already closer). */
export function offerReminder(app, settings, now = Date.now()) {
  if (!app?.offer_deadline) return null;
  const r = rules(settings), dl = Number(app.offer_deadline);
  return {
    kind: 'offer_deadline', application_id: app.id, round_id: null,
    title: `Offer deadline: ${who(app)}`,
    body: `Offer answer due ${fmtDateTime(dl, settings?.timezone)} — review the checklist and counter once, with reasons.`,
    due_at: Math.max(dl - r.offerDeadlineHours * HOUR, Math.min(now, dl)), dedupe_key: `offer:${app.id}:${dl}`,
  };
}

/** Active applications with no activity for > staleDays → suggest "Ghosted". */
export function staleApps(apps, settings, now = Date.now()) {
  const r = rules(settings);
  return apps.filter((a) => !a.deleted_at && ACTIVE_STATUSES.includes(a.status) && a.status !== 'offer'
    && (a.last_activity_at || a.applied_at || a.created_at) < now - r.staleDays * DAY);
}
export function staleReminder(app, settings) {
  const r = rules(settings), last = app.last_activity_at || app.applied_at || app.created_at;
  return {
    kind: 'stale', application_id: app.id, round_id: null,
    title: `No reply in ${r.staleDays}+ days: ${who(app)}`,
    body: 'Send one last follow-up or mark it Ghosted.',
    due_at: last + r.staleDays * DAY, dedupe_key: `stale:${app.id}:${last}`,
  };
}

/** Effective due time (snooze aware). */
export const effectiveDue = (rem) => Number(rem.snoozed_until || rem.due_at);

/** Reminders that should be pushed now: pending, due, never sent for this due time. */
export function dueForPush(reminders, now = Date.now()) {
  return reminders.filter((r) => r.status === 'pending' && effectiveDue(r) <= now && !r.sent_at);
}

/** Snooze presets → new snoozed_until. */
export function snoozeUntil(preset, now = Date.now()) {
  const m = /^(\d+)([hd])$/.exec(preset || '');
  if (!m) return now + DAY;
  return now + Number(m[1]) * (m[2] === 'h' ? HOUR : DAY);
}

/**
 * Weekly application goal + streak (weeks, Monday-start in tz, meeting the goal consecutively).
 * The current week counts toward the streak once the goal is met; otherwise the streak runs up to last week.
 */
export function weeklyStats(apps, goal, now = Date.now(), tz) {
  const g = Math.max(1, Number(goal) || 1);
  const weekStart = startOfWeek(now, tz);
  const counts = new Map();
  for (const a of apps) {
    if (!a.applied_at || a.deleted_at) continue;
    const ws = startOfWeek(Number(a.applied_at), tz);
    counts.set(ws, (counts.get(ws) || 0) + 1);
  }
  const thisWeek = counts.get(weekStart) || 0;
  let streak = 0;
  let w = thisWeek >= g ? weekStart : weekStart - 7 * DAY;
  while ((counts.get(w) || 0) >= g) { streak++; w -= 7 * DAY; }
  const days = Math.max(1, Math.ceil((now - weekStart) / DAY));
  return { goal: g, thisWeek, remaining: Math.max(0, g - thisWeek), streak, pct: Math.min(100, Math.round((thisWeek / g) * 100)), daysIntoWeek: days };
}

/** Funnel counts: applied → responded (screening+) → interviews → offers. */
export function funnel(apps) {
  const live = apps.filter((a) => !a.deleted_at);
  const reached = (a, s) => (a.max_stage ?? 0) >= s;
  const idx = { applied: 1, screening: 2, interviews: 3, offer: 4 };
  return {
    applied: live.filter((a) => a.applied_at).length,
    responded: live.filter((a) => reached(a, idx.screening) || a.status === 'rejected').length,
    interviews: live.filter((a) => reached(a, idx.interviews)).length,
    offers: live.filter((a) => reached(a, idx.offer)).length,
  };
}
