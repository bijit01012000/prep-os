// Shared hook for the daily planner (/plan/ page + dashboard card): lazy-loads the compact topic list, reads progress,
// and (re)generates the plan from today on every change — so missed days compress automatically.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { load, subscribe, getPlanCfg, todayStr, questionsDue, reviseUnits, type Store } from '../lib/progress';
import { buildPlan, paceStatus, cfgWith, requiredHoursForDate, expandUnits, type PlanTopic } from '../lib/plan.js';
import { href } from '../lib/url';

export interface PlanSubject { id: string; label: string; hue: number; glyph: string }
export interface PlanData { subjects: PlanSubject[]; topics: (PlanTopic & { title: string })[] }

let cache: Promise<PlanData> | undefined;
export function loadPlanData(): Promise<PlanData> {
  cache ??= fetch(href('/plan-data.json'))
    .then((r) => r.json())
    .then((d) => ({
      subjects: d.s.map(([id, label, hue, glyph]: any) => ({ id, label, hue, glyph })),
      topics: d.t.map(([id, subject, slug, ord, title, diff, learn, revise, q, units]: any) => ({ id, subject, slug, ord, title, diff, learn, revise, q, units: units || undefined })),
    }));
  return cache;
}

const dayOf = (ms?: number) => { if (!ms) return ''; const d = new Date(ms); return todayStr(d); };

export function usePlan() {
  const [store, setStore] = useState<Store | null>(null);
  const [data, setData] = useState<PlanData | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setStore(load());
    loadPlanData().then(setData).catch(() => setFailed(true));
    const off = subscribe(setStore);
    // refresh at midnight / when the tab regains focus (the plan is date-driven)
    const onVis = () => { if (document.visibilityState === 'visible') setTick((n) => n + 1); };
    document.addEventListener('visibilitychange', onVis);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return useMemo(() => {
    if (!store || !data) return { ready: false as const, failed };
    const today = todayStr();
    const rawCfg = getPlanCfg(store);
    const configured = !!rawCfg.startDate;
    let cfg = cfgWith({ ...rawCfg, startDate: rawCfg.startDate || '' });
    const topicDone = new Set<string>();
    const topicDoneToday = new Set<string>();
    const difficult = new Set<string>();
    for (const [id, t] of Object.entries(store.topics)) {
      if (t.status === 'done') { topicDone.add(id); if (dayOf(t.t?.status) === today) topicDoneToday.add(id); }
      if (t.difficult) difficult.add(id);
    }
    // unit-tracked subjects (DSA) are planned per problem chunk; everything else per topic
    const ex = expandUnits(data.topics, store.probs ?? {}, cfg, today, topicDone, topicDoneToday);
    const items = ex.items as (PlanTopic & { title: string })[];
    const doneIds = ex.doneIds, doneToday = ex.doneToday;
    const byId = new Map<string, any>([...data.topics.map((t) => [t.id, t] as const), ...items.map((t) => [t.id, t] as const)]);
    const doneTodayMin = [...doneToday].reduce((n, id) => n + Math.max(5, byId.get(id)?.learn ?? 0), 0);
    // "target date" mode: hours/day is derived (clamped 1–14 h) and shrinks as topics get done
    let requiredHours: number | null = null;
    if (configured && cfg.mode === 'date' && cfg.targetDate) {
      requiredHours = requiredHoursForDate({ topics: items, doneIds, doneToday, difficult, cfg, today });
      cfg = { ...cfg, hours: requiredHours ?? 14 };
    }
    const plan = buildPlan({ topics: items, doneIds, doneToday, difficult, cfg, today });
    const pace = paceStatus({ topics: items, doneIds, doneTodayMin, cfg, today });
    const qDue = questionsDue(store, today);
    const dueQuestions = qDue.reduce((n, x) => n + x.due, 0);
    const dueTopics = Object.entries(store.topics).filter(([, t]) => t.nextReview && t.nextReview <= today).map(([id]) => id);
    const dueUnits = reviseUnits(store, true);
    return { ready: true as const, items, unitStats: ex.unitStats, dueUnits, failed, store, data, today, cfg, rawCfg, configured, requiredHours, doneIds, doneToday, doneTodayMin, difficult, byId, plan, pace, qDue, dueQuestions, dueTopics, tick };
  }, [store, data, failed, tick]);
}
