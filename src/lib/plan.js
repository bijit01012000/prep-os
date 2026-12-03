// Prep OS daily plan — pure functions (no DOM, no storage). Used by the /plan/ page and the dashboard card;
// unit-tested by tools/qa/test_plan.mjs.
//
// Input topic (compact):  { id, subject, slug, ord, title, diff (0 core,1 intermediate,2 advanced), learn, revise, q }
//   `ord` = global sort index (subject → group → subgroup → order) — source order inside a subject is preserved.
//
// Algorithm (buildPlan):
//  1. Pending topics = in-scope (weight > 0) and not Done. Topics finished TODAY stay on today's list (checked) and use up
//     today's budget, so ticking a block never makes the day "refill" and the list stays stable.
//  2. Subjects are lanes. Stride scheduling: each lane has a `pass`; the lane with the smallest pass supplies the next topic and
//     pass += minutes / (initialRemainingMinutes × weight × boost). So every lane advances the same FRACTION of its work per unit
//     of pass → all subjects finish around the same time, a day mixes 3–5 subjects, and interview-critical lanes (Q&A, behavioural,
//     Tixolve, projects, salary) get a boost and finish earlier.
//  3. A day = warm-up (recall) + learn blocks (sum ≈ learn budget) + question drill + end-of-day quick revision.
//     Caps: ≤ 4 subjects per day (5 at ≥ 8 h), ≤ 55 % of the learn budget per subject, ≤ 1 advanced topic per day (look-ahead 3 in the lane).
//  4. After the learn days, ~10 % extra days (min 2) form the revision week: revise-rounds (difficult first, subjects interleaved) + drills.
//  5. The plan is always regenerated from today on the *remaining* topics, so missed days compress automatically (no stale days).

import { PRIVATE_BOOST, PRIVATE_PRESET_WEIGHTS } from './personal.js'; // personal subjects (empty in the guest build)

export const BOOST = { 'interview-qa': 1.8, ...PRIVATE_BOOST };

export const PRESETS = {
  backend: { label: 'Backend SDE', weights: { java: 1.3, spring: 1.3, dsa: 1.3, hld: 1.3, lld: 1.3, 'interview-qa': 1.2, ...PRIVATE_PRESET_WEIGHTS.backend, ai: 0.4, 'cs-fundamentals': 0.6, 'docker-k8s': 0.6 } },
  ai: { label: 'AI-heavy', weights: { ai: 2, hld: 1.2, lld: 0.8, java: 0.8, spring: 0.8, dsa: 0.7, 'interview-qa': 1, ...PRIVATE_PRESET_WEIGHTS.ai, 'cs-fundamentals': 0.6, 'docker-k8s': 0.8 } },
  balanced: { label: 'Balanced', weights: { hld: 0.8, ai: 0.8 } },
  everything: { label: 'Everything', weights: {} },
};

export const DEFAULT_UNIT_MIN = 15;
export const THEORY_UNIT_MIN = 8;
export const DEFAULT_CFG = { unitMin: DEFAULT_UNIT_MIN, hours: 5, mode: 'hours', targetDate: '', startDate: '', daysOff: [0], weights: {}, preset: 'everything', baseDone: undefined };

// ---------- dates (local, YYYY-MM-DD) ----------
const pad = (n) => String(n).padStart(2, '0');
export const fmtDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseDate(s); d.setDate(d.getDate() + n); return fmtDate(d); };
export const weekday = (s) => parseDate(s).getDay();
export const diffDays = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
export const isWorkday = (s, daysOff) => !(daysOff || []).includes(weekday(s));
/** Working days in [from, to] inclusive. */
export function workdaysBetween(from, to, daysOff) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkday(d, daysOff)) n++;
  return n;
}

export const cfgWith = (cfg) => ({ ...DEFAULT_CFG, ...(cfg || {}) });

/** Effective weight per subject: preset weights, overridden by explicit per-subject weights. */
export function weightOf(cfg, subject) {
  const c = cfgWith(cfg);
  if (c.weights && subject in c.weights) return c.weights[subject];
  const preset = PRESETS[c.preset];
  if (preset && subject in preset.weights) return preset.weights[subject];
  return 1;
}

/** Minutes of one working day split into blocks. */
export function dayBudget(minutes) {
  const M = Math.max(30, Math.round(minutes));
  const warm = Math.min(15, Math.max(10, Math.round((M * 0.05) / 5) * 5));
  const rev = 10;
  const drill = M >= 90 ? Math.round((M * 0.12) / 5) * 5 : 0;
  return { total: M, warm, rev, drill, learn: Math.max(15, M - warm - rev - drill) };
}

const minutesOf = (t) => Math.max(5, Math.round(t.learn || 0) || 10);

/**
 * @param {{topics:any[], doneIds:Set<string>, doneToday?:Set<string>, difficult?:Set<string>, cfg:any, today:string, maxDays?:number}} o
 */
export function buildPlan(o) {
  const cfg = cfgWith(o.cfg);
  const today = o.today;
  const doneIds = o.doneIds || new Set();
  const doneToday = o.doneToday || new Set();
  const maxDays = o.maxDays || 500;
  const budget = dayBudget(cfg.hours * 60);
  const inScope = o.topics.filter((t) => weightOf(cfg, t.subject) > 0);
  const byId = new Map(o.topics.map((t) => [t.id, t]));
  const pending = inScope.filter((t) => !doneIds.has(t.id)).sort((a, b) => a.ord - b.ord);
  const todayDone = [...doneToday].map((id) => byId.get(id)).filter((t) => t && weightOf(cfg, t.subject) > 0).sort((a, b) => a.ord - b.ord);

  // lanes
  const lanes = new Map();
  for (const t of pending) {
    if (!lanes.has(t.subject)) lanes.set(t.subject, { subject: t.subject, q: [], rem0: 0, pass: 0, rate: 1 });
    const l = lanes.get(t.subject);
    l.q.push(t);
    l.rem0 += minutesOf(t);
  }
  for (const l of lanes.values()) l.rate = Math.max(1e-6, l.rem0 * weightOf(cfg, l.subject) * (BOOST[l.subject] ?? 1));
  const laneList = [...lanes.values()].sort((a, b) => a.subject.localeCompare(b.subject));
  const advance = (l, t) => { l.pass += minutesOf(t) / l.rate; };
  // credit today's finished topics so the lane order stays stable while the user ticks things off
  for (const t of todayDone) {
    const l = lanes.get(t.subject);
    if (l) advance(l, t);
    else {
      // lane already empty (its last topic was just finished)
    }
  }

  // question-drill lane: topics with questions in interview-critical subjects (+ any with questions)
  const drillPool = pending.filter((t) => t.q > 0).sort((a, b) => (BOOST[b.subject] ? 1 : 0) - (BOOST[a.subject] ? 1 : 0) || a.ord - b.ord);
  const picked = new Set();
  const deferred = new Set();

  const days = [];
  let date = today < (cfg.startDate || today) ? cfg.startDate : today;
  const first = date;
  let learnDays = 0;
  let guard = 0;

  // Per day: at most 4 subjects (5 at ≥ 8 h/day) so days feel focused-but-varied, and no subject takes > 55 % of the learn budget.
  const maxSubj = cfg.hours >= 8 ? 5 : 4;
  const takeNext = (day, learnCap, subjMin, hasAdvanced) => {
    const order = laneList.filter((l) => l.q.length).sort((a, b) => a.pass - b.pass || (BOOST[b.subject] ?? 1) - (BOOST[a.subject] ?? 1));
    const tryLane = (l, strict) => {
      if (subjMin.size >= maxSubj && !subjMin.has(l.subject)) return null;
      // look-ahead: avoid a second advanced topic in the same day (an advanced topic is postponed at most once)
      let idx = 0;
      if (hasAdvanced.v && l.q[0].diff === 2 && !deferred.has(l.q[0].id)) {
        const alt = l.q.slice(1, 4).findIndex((t) => t.diff < 2 && t.ord - l.q[0].ord < 60);
        if (alt >= 0) { idx = alt + 1; deferred.add(l.q[0].id); }
      }
      const t = l.q[idx];
      const m = minutesOf(t);
      if (day.learnMin > 0 && day.learnMin + m > learnCap * 1.25) return null;
      if (strict && (subjMin.get(l.subject) || 0) + m > learnCap * 0.55 && (subjMin.get(l.subject) || 0) > 0) return null;
      l.q.splice(idx, 1);
      advance(l, t);
      return t;
    };
    for (const l of order) { const t = tryLane(l, order.length >= 3); if (t) return t; }
    for (const l of order) { const t = tryLane(l, false); if (t) return t; }
    return null;
  };

  while (guard++ < maxDays) {
    const anyLeft = laneList.some((l) => l.q.length);
    const isToday = date === today;
    if (!anyLeft && !(isToday && todayDone.length)) break;
    if (!isWorkday(date, cfg.daysOff)) {
      if (isToday) {
        // day off: show a rest day (plus anything already finished today)
        const blocks = todayDone.map((t) => ({ kind: 'learn', topicId: t.id, subject: t.subject, minutes: minutesOf(t) }));
        days.push({ date, rest: true, kind: 'rest', minutes: 0, blocks, subjects: [...new Set(todayDone.map((t) => t.subject))], learnMin: blocks.reduce((n, x) => n + x.minutes, 0) });
      }
      date = addDays(date, 1);
      continue;
    }
    const day = { date, kind: 'learn', minutes: budget.total, blocks: [], subjects: [], learnMin: 0 };
    const subjMin = new Map();
    const hasAdvanced = { v: false };
    const add = (t) => {
      day.blocks.push({ kind: 'learn', topicId: t.id, subject: t.subject, minutes: minutesOf(t) });
      day.learnMin += minutesOf(t);
      subjMin.set(t.subject, (subjMin.get(t.subject) || 0) + minutesOf(t));
      if (t.diff === 2) hasAdvanced.v = true;
    };
    if (isToday) todayDone.forEach(add);
    while (day.learnMin < budget.learn * 0.92) {
      const t = takeNext(day, budget.learn, subjMin, hasAdvanced);
      if (!t) break;
      add(t);
    }
    if (!day.blocks.length) { date = addDays(date, 1); continue; }
    day.subjects = [...new Set(day.blocks.map((b) => b.subject))];
    learnDays++;
    days.push(day);
    date = addDays(date, 1);
  }

  // ---- decorate learn days with warm-up / drill / revise ----
  let prev = null;
  for (const day of days) {
    if (day.kind !== 'learn') continue;
    const learnIds = day.blocks.map((b) => b.topicId);
    const blocks = [{ kind: 'warmup', minutes: budget.warm, yesterday: prev ? prev.slice(0, 6) : [] }, ...day.blocks];
    if (budget.drill > 0) {
      let items = learnIds.map((id) => byId.get(id)).filter((t) => t && t.q > 0);
      if (!items.length) items = drillPool.filter((t) => !picked.has(t.id)).slice(0, 2);
      items = items.slice(0, 3);
      if (items.length) {
        items.forEach((t) => picked.add(t.id));
        const per = Math.max(3, Math.round(budget.drill / 1.5 / items.length));
        blocks.push({ kind: 'drill', minutes: budget.drill, items: items.map((t) => ({ topicId: t.id, n: Math.min(per, t.q) })) });
      }
    }
    blocks.push({ kind: 'revise', minutes: budget.rev, topicIds: learnIds.slice(0, 8) });
    day.blocks = blocks;
    day.minutes = blocks.reduce((n, b) => n + b.minutes, 0);
    prev = learnIds;
  }

  // ---- revision week ----
  const revDays = learnDays ? Math.max(2, Math.ceil(learnDays * 0.1)) : 0;
  const pool = inScope.slice().sort((a, b) => (o.difficult?.has(b.id) ? 1 : 0) - (o.difficult?.has(a.id) ? 1 : 0));
  const bySub = new Map();
  for (const t of pool) { if (!bySub.has(t.subject)) bySub.set(t.subject, []); bySub.get(t.subject).push(t); }
  const inter = [];
  for (let more = true; more;) { more = false; for (const q of bySub.values()) if (q.length) { inter.push(q.shift()); more = true; } }
  const lastDay = days.length ? days[days.length - 1].date : first;
  let rd = addDays(lastDay, 1);
  const per = revDays ? Math.ceil(inter.length / revDays) : 0;
  for (let i = 0; i < revDays; i++) {
    while (!isWorkday(rd, cfg.daysOff)) rd = addDays(rd, 1);
    const ts = inter.slice(i * per, (i + 1) * per);
    const blocks = [{ kind: 'warmup', minutes: budget.warm, yesterday: [] }];
    if (ts.length) blocks.push({ kind: 'revise', minutes: Math.max(budget.rev, ts.reduce((n, t) => n + Math.max(2, t.revise || 2), 0)), topicIds: ts.map((t) => t.id), round: true });
    const dr = ts.filter((t) => t.q > 0).slice(0, 3);
    if (budget.drill > 0 && dr.length) blocks.push({ kind: 'drill', minutes: budget.drill, items: dr.map((t) => ({ topicId: t.id, n: Math.min(8, t.q) })) });
    days.push({ date: rd, kind: 'revision', minutes: blocks.reduce((n, b) => n + b.minutes, 0), blocks, subjects: [...new Set(ts.map((t) => t.subject))], learnMin: 0 });
    rd = addDays(rd, 1);
  }

  const learnEnd = [...days].reverse().find((d) => d.kind === 'learn')?.date ?? null;
  const finish = days.length ? days[days.length - 1].date : null;
  return {
    days,
    summary: {
      learnDays, revisionDays: revDays, learnEnd, finishDate: finish,
      pendingTopics: pending.length, pendingMinutes: pending.reduce((n, t) => n + minutesOf(t), 0),
      budget,
    },
  };
}

/** Scope totals (minutes) for pace / burn-down. */
export function scopeTotals(topics, doneIds, cfg) {
  let total = 0, done = 0;
  for (const t of topics) {
    if (weightOf(cfg, t.subject) <= 0) continue;
    total += minutesOf(t);
    if (doneIds.has(t.id)) done += minutesOf(t);
  }
  return { total, done };
}

/** Hours/day needed to finish learning + revision week by `targetDate` (null if impossible within 14 h/day). */
export function requiredHoursForDate(o) {
  const cfg = cfgWith(o.cfg);
  const start = o.today < (cfg.startDate || o.today) ? cfg.startDate : o.today;
  if (!cfg.targetDate || cfg.targetDate < start) return null;
  for (let h = 1; h <= 14; h += 0.25) {
    const p = buildPlan({ ...o, cfg: { ...cfg, hours: h } });
    if (p.summary.finishDate && p.summary.finishDate <= cfg.targetDate) return h;
  }
  return null;
}

/** Pace vs plan. `base` = minutes already done when the plan started (cfg.baseDone). */
export function paceStatus(o) {
  const cfg = cfgWith(o.cfg);
  const { total, done } = scopeTotals(o.topics, o.doneIds, cfg);
  const base = Math.min(done, cfg.baseDone ?? done);
  const start = cfg.startDate || o.today;
  const dailyLearn = dayBudget(cfg.hours * 60).learn;
  const before = start < o.today ? workdaysBetween(start, addDays(o.today, -1), cfg.daysOff) : 0;
  const todayWork = isWorkday(o.today, cfg.daysOff) && start <= o.today ? 1 : 0;
  const doneBeforeToday = done - (o.doneTodayMin || 0);
  const expectedBeforeToday = Math.min(total, base + before * dailyLearn);
  const expectedEndToday = Math.min(total, base + (before + todayWork) * dailyLearn);
  const backlog = Math.max(0, expectedBeforeToday - doneBeforeToday);
  const ahead = Math.max(0, done - expectedEndToday);
  const remaining = Math.max(0, total - done);
  // original finish (learning part) from the start of the plan
  const needDays = Math.ceil(Math.max(0, total - base) / Math.max(1, dailyLearn));
  let origFinish = start;
  for (let n = 0; n < needDays; origFinish = addDays(origFinish, 1)) if (isWorkday(origFinish, cfg.daysOff)) n++;
  const learnDaysLeft = o.today <= origFinish ? workdaysBetween(addDays(o.today, todayWork ? 1 : 0), origFinish, cfg.daysOff) : 0;
  const needPerDay = learnDaysLeft > 0 ? Math.ceil(remaining / learnDaysLeft) : null;
  const extraPerDay = needPerDay != null && backlog > 30 ? Math.max(0, needPerDay - dailyLearn) : 0;
  // projected finish at the pace achieved so far
  const elapsed = Math.max(1, before + (done > doneBeforeToday ? 1 : 0));
  const pace = (done - base) / elapsed;
  let projected = null;
  if (remaining === 0) projected = o.today;
  else if (pace > 5) { const days = Math.ceil(remaining / pace); projected = o.today; for (let n = 0; n < days; projected = addDays(projected, 1)) if (isWorkday(projected, cfg.daysOff)) n++; }
  let state = 'on';
  if (backlog > 30) state = 'behind'; else if (ahead > 30) state = 'ahead';
  return { state, backlogMin: Math.round(backlog), aheadMin: Math.round(ahead), extraPerDay: Math.round(extraPerDay), origFinish, projected, remainingMin: remaining, totalMin: total, doneMin: done, dailyLearn };
}

/**
 * Unit-tracked topics (DSA) are scheduled at PROBLEM granularity: their units are split into fixed chunks of 1–3
 * consecutive problems (≤ 45 min) that become plan items `${topicId}@${firstUnitId}`. Chunk boundaries come from the
 * content only (stable while you tick problems off); a chunk's minutes = its NOT-done problems × unitMin (theory 8 min).
 * @param {any[]} topics plan topics; a unit-tracked topic carries `units: [[id, title, theory, cardId]]`
 * @param {Record<string, {d:boolean,u:number}>} probs
 * @returns {{ items: any[], doneIds: Set<string>, doneToday: Set<string>, unitStats: { problems:number, theory:number, minutes:number, topicMinutes:number, done:number } }}
 */
export function expandUnits(topics, probs, cfg, today, topicDone, topicDoneToday) {
  const c = cfgWith(cfg);
  const per = c.unitMin || DEFAULT_UNIT_MIN;
  const items = []; const doneIds = new Set(); const doneToday = new Set();
  const stats = { problems: 0, theory: 0, minutes: 0, topicMinutes: 0, done: 0 };
  const dayOf = (ms) => { if (!ms) return ''; const d = new Date(ms); return fmtDate(d); };
  for (const t of topics) {
    if (!t.units || !t.units.length) {
      items.push(t);
      if (topicDone.has(t.id)) doneIds.add(t.id);
      if (topicDoneToday.has(t.id)) doneToday.add(t.id);
      continue;
    }
    stats.topicMinutes += Math.max(5, t.learn || 10);
    const units = t.units.map(([id, title, theory, cardId]) => ({ id, title, theory: !!theory, cardId: cardId || undefined, min: theory ? THEORY_UNIT_MIN : per }));
    const chunks = [];
    for (const u of units) {
      const last = chunks[chunks.length - 1];
      if (last && last.length < 3 && last.reduce((n, x) => n + x.min, 0) + u.min <= 45) last.push(u); else chunks.push([u]);
    }
    chunks.forEach((ch, i) => {
      const pending = ch.filter((u) => !probs[`${t.id}#${u.id}`]?.d);
      const doneMs = ch.map((u) => probs[`${t.id}#${u.id}`]).filter((p) => p?.d).map((p) => p.u);
      for (const u of ch) { stats.problems++; if (u.theory) stats.theory++; stats.minutes += u.min; if (probs[`${t.id}#${u.id}`]?.d) stats.done++; }
      const first = ch[0], lastU = ch[ch.length - 1];
      const n0 = units.indexOf(first) + 1, n1 = units.indexOf(lastU) + 1;
      const item = {
        id: `${t.id}@${first.id}`, parent: t.id, subject: t.subject, slug: t.slug, ord: t.ord + (i + 1) / 1000, diff: t.diff, q: 0, revise: 1,
        title: `${t.title} · ${n0 === n1 ? `P${n0}` : `P${n0}–${n1}`}: ${ch.map((u) => u.title).join(', ')}`,
        units: ch, anchor: first.id, totalUnits: units.length,
        learn: (pending.length ? pending : ch).reduce((n, u) => n + u.min, 0),
      };
      items.push(item);
      if (!pending.length) { doneIds.add(item.id); if (doneMs.some((ms) => dayOf(ms) === today)) doneToday.add(item.id); }
    });
  }
  return { items, doneIds, doneToday, unitStats: stats };
}
