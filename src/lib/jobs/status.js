// Status pipeline: Wishlist → Applied → Screening/OA → Interviews → Offer → Accepted · Rejected · Ghosted · Withdrawn.
import { STATUS_IDS, TERMINAL_STATUSES, statusLabel } from './constants.js';

const ORDER = Object.fromEntries(STATUS_IDS.map((s, i) => [s, i]));
export const isTerminal = (s) => TERMINAL_STATUSES.includes(s);
export const stageIndex = (s) => ORDER[s] ?? 0;

/**
 * Can an application move from → to?  Skipping stages is fine (recruiters often jump straight to interviews);
 * "Accepted" needs an offer first; Wishlist can only exit by applying/withdrawing (or jump to a later stage when a
 * recruiter reached out). Re-opening a closed application is allowed (e.g. a "ghosted" company replies).
 * @returns {{ ok: boolean, reason?: string }}
 */
export function canTransition(from, to) {
  if (!STATUS_IDS.includes(to)) return { ok: false, reason: `Unknown status "${to}"` };
  if (from === to) return { ok: false, reason: 'Already in this stage' };
  if (to === 'accepted' && from !== 'offer') return { ok: false, reason: 'Only an offer can be accepted — move it to Offer first' };
  if (to === 'wishlist' && from !== 'wishlist' && !isTerminal(from) && from !== 'applied') return { ok: false, reason: 'An active process cannot go back to Wishlist' };
  return { ok: true };
}

/**
 * Side effects of a status change (pure). Returns the patch to apply, the timeline event, and which pending
 * reminder kinds to close.
 */
export function transition(app, to, now = Date.now(), { force = false } = {}) {
  const from = app.status;
  const chk = canTransition(from, to);
  // `force` = undo of the previous move (still must be a known, different status)
  if (!chk.ok && !(force && STATUS_IDS.includes(to) && from !== to)) return { ok: false, reason: chk.reason };
  const patch = { status: to, last_activity_at: now, updated_at: now };
  if (to !== 'wishlist' && !app.applied_at && to !== 'withdrawn') patch.applied_at = now;
  // Highest pipeline stage ever reached (funnel analytics); closed states don't count as a stage (except Accepted).
  if (!isTerminal(to) || to === 'accepted') patch.max_stage = Math.max(Number(app.max_stage) || 0, stageIndex(to));
  if (force) { // undo: roll the funnel stage back too
    if (!isTerminal(to)) patch.max_stage = stageIndex(to);
    if (to === 'wishlist') patch.applied_at = null;
  }
  const closeReminders = [];
  // Any response (screening or later, or a rejection) means the "follow up if no response" nudge is no longer needed.
  if (stageIndex(to) > stageIndex('applied') || to === 'wishlist') closeReminders.push('follow_up', 'stale');
  if (isTerminal(to)) closeReminders.push('follow_up', 'stale', 'prep', 'thank_you', 'offer_deadline');
  if (to !== 'offer' && from === 'offer') closeReminders.push('offer_deadline');
  const event = { kind: 'status', title: `${statusLabel(from)} → ${statusLabel(to)}`, at: now, meta: { from, to } };
  return { ok: true, patch, event, closeReminders: [...new Set(closeReminders)] };
}

export const nextStage = (s) => ({ wishlist: 'applied', applied: 'screening', screening: 'interviews', interviews: 'offer', offer: 'accepted' })[s] ?? null;
export const prevStage = (s) => ({ applied: 'wishlist', screening: 'applied', interviews: 'screening', offer: 'interviews' })[s] ?? null;
