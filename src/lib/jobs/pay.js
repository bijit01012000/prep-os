// Pay-grade evaluation against the user's Target pay (plan §8.3) + Apply-Kit expected-CTC answers.
// Amounts: INR in LPA (lakhs per annum), other currencies in thousands per annum.
import { payUnit } from './constants.js';

export const NEAR_BAND = 0.10; // 🟡 = within 10% below target

const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * @returns {{ level: 'green'|'yellow'|'red'|'none', reason: string, stretch?: boolean, value?: number, threshold?: number }}
 *  green = meets target · yellow = within 10% below OR not disclosed/unknown · red = below · none = no target set
 */
export function evaluatePay(job, target) {
  const t = target || {};
  const minFixed = num(t.minFixed), minCtc = num(t.minCtc), stretch = num(t.stretch);
  if (minFixed === null && minCtc === null) return { level: 'none', reason: 'No target pay set' };
  const lo = num(job?.pay_min), hi = num(job?.pay_max);
  const value = hi ?? lo;
  if (!job || job.pay_disclosed === 0 || job.pay_disclosed === false || value === null) return { level: 'yellow', reason: 'Pay not disclosed' };
  const cur = job.currency || 'INR', tcur = t.currency || 'INR';
  if (cur !== tcur) return { level: 'yellow', reason: `Pay in ${cur}, target in ${tcur}` };
  const basis = job.pay_basis === 'fixed' ? 'fixed' : 'ctc';
  // A fixed figure is compared with the fixed target; a total-CTC figure with the CTC target. Fall back to the other one if unset.
  const threshold = basis === 'fixed' ? (minFixed ?? minCtc) : (minCtc ?? minFixed);
  const unit = payUnit(cur);
  const isStretch = stretch !== null && value >= stretch;
  if (value >= threshold) return { level: 'green', reason: `${fmtPay(value)} ${unit} ${basis} ≥ target ${fmtPay(threshold)}${isStretch ? ' · hits stretch' : ''}`, stretch: isStretch, value, threshold };
  if (value >= threshold * (1 - NEAR_BAND)) return { level: 'yellow', reason: `${fmtPay(value)} ${unit} ${basis} is within 10% below ${fmtPay(threshold)}`, value, threshold };
  return { level: 'red', reason: `${fmtPay(value)} ${unit} ${basis} is below target ${fmtPay(threshold)}`, value, threshold };
}

export const PAY_EMOJI = { green: '🟢', yellow: '🟡', red: '🔴', none: '⚪' };
export const PAY_LABEL = { green: 'Meets target', yellow: 'Near / unknown', red: 'Below target', none: 'No target' };

export function fmtPay(v) {
  const n = num(v);
  if (n === null) return '';
  return Number.isInteger(n) ? String(n) : n.toFixed(n < 10 ? 2 : 1).replace(/\.?0+$/, '');
}
/** "25–32 LPA fixed", "Not disclosed" */
export function payText(job) {
  if (!job || job.pay_disclosed === 0 || (num(job.pay_min) === null && num(job.pay_max) === null)) return 'Not disclosed';
  const lo = num(job.pay_min), hi = num(job.pay_max);
  const range = lo !== null && hi !== null && lo !== hi ? `${fmtPay(lo)}–${fmtPay(hi)}` : fmtPay(hi ?? lo);
  const unit = payUnit(job.currency || 'INR');
  return `${job.currency && job.currency !== 'INR' ? job.currency + ' ' : ''}${range} ${unit} ${job.pay_basis === 'fixed' ? 'fixed' : 'CTC'}`;
}

/** Filters a list by the "hide 🔴" toggle; returns [visible, hiddenCount]. */
export function filterByPay(apps, target, showRed) {
  if (showRed) return [apps, 0];
  const vis = apps.filter((a) => evaluatePay(a, target).level !== 'red');
  return [vis, apps.length - vis.length];
}

/** Counts per level (for the Settings preview). */
export function payCounts(apps, target) {
  const c = { green: 0, yellow: 0, red: 0, none: 0 };
  for (const a of apps) c[evaluatePay(a, target).level]++;
  return c;
}

/**
 * Expected-CTC answers derived from Target pay + the salary playbook (open / close / floor / counter, current pay).
 * Anchor = the highest of (playbook open, stretch target, min fixed target) — you open high and never below your own target.
 * The floor is never part of any copyable answer.
 */
export function expectedCtc(settings) {
  const t = settings?.target || {}, pb = settings?.playbook || {};
  const cur = t.currency || 'INR', unit = payUnit(cur);
  const minFixed = num(t.minFixed), stretch = num(t.stretch), open = num(pb.open);
  const anchorCands = [open, stretch, minFixed].filter((v) => v !== null);
  if (!anchorCands.length) return null;
  const anchor = Math.max(...anchorCands);
  const floor = Math.max(...[num(pb.floor), minFixed].filter((v) => v !== null).concat([0])) || null;
  const closeLow = num(pb.closeLow) ?? (minFixed ?? anchor);
  const counter = Math.max(num(pb.counter) ?? Math.round(((closeLow + anchor) / 2) * 2) / 2, minFixed ?? 0);
  // Range for forms: only give a range whose LOW end you would sign (playbook trap) → low end = counter.
  const rangeLow = Math.max(counter, minFixed ?? 0);
  const rangeHigh = Math.max(anchor + 2, rangeLow + 2);
  const curFixed = num(pb.currentFixed), curVar = num(pb.currentVariablePct), curRec = num(pb.currentRecurring);
  const u = cur === 'INR' ? 'LPA' : `${cur}k`;
  return {
    currency: cur, unit, anchor, counter, floor, rangeLow, rangeHigh,
    numeric: String(cur === 'INR' ? anchor : anchor * 1000),
    numericRupees: cur === 'INR' ? String(Math.round(anchor * 100000)) : null,
    short: `${fmtPay(anchor)} ${u} fixed (negotiable based on level and scope)`,
    range: `${fmtPay(rangeLow)}–${fmtPay(rangeHigh)} ${u} fixed`,
    script: `For a role at this level I'm looking at around ${fmtPay(anchor)} ${u} fixed, depending on scope. Could you share the band for this level?`,
    current: curFixed !== null
      ? `${fmtPay(curFixed)} ${u} fixed${curVar ? ` + ${fmtPay(curVar)}% target variable${curRec ? ` (about ${fmtPay(curRec)} recurring)` : ''}` : ''}`
      : null,
  };
}
