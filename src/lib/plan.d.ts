export interface PlanTopic { id: string; subject: string; slug: string; ord: number; title: string; diff: number; learn: number; revise: number; q: number }
export interface PlanCfg { unitMin?: number; hours: number; mode: 'hours' | 'date'; targetDate: string; startDate: string; daysOff: number[]; weights: Record<string, number>; preset: string; baseDone?: number }
export type PlanBlock =
  | { kind: 'warmup'; minutes: number; yesterday: string[] }
  | { kind: 'learn'; topicId: string; subject: string; minutes: number }
  | { kind: 'drill'; minutes: number; items: { topicId: string; n: number }[] }
  | { kind: 'revise'; minutes: number; topicIds: string[]; round?: boolean };
export interface PlanDay { date: string; kind: 'learn' | 'revision' | 'rest'; rest?: boolean; minutes: number; blocks: PlanBlock[]; subjects: string[]; learnMin: number }
export interface PlanResult { days: PlanDay[]; summary: { learnDays: number; revisionDays: number; learnEnd: string | null; finishDate: string | null; pendingTopics: number; pendingMinutes: number; budget: { total: number; warm: number; rev: number; drill: number; learn: number } } }
export const BOOST: Record<string, number>;
export const PRESETS: Record<string, { label: string; weights: Record<string, number> }>;
export const DEFAULT_CFG: PlanCfg;
export const fmtDate: (d: Date) => string;
export const parseDate: (s: string) => Date;
export const addDays: (s: string, n: number) => string;
export const weekday: (s: string) => number;
export const diffDays: (a: string, b: string) => number;
export const isWorkday: (s: string, daysOff: number[]) => boolean;
export function workdaysBetween(from: string, to: string, daysOff: number[]): number;
export const cfgWith: (cfg?: Partial<PlanCfg>) => PlanCfg;
export function weightOf(cfg: Partial<PlanCfg>, subject: string): number;
export function dayBudget(minutes: number): { total: number; warm: number; rev: number; drill: number; learn: number };
export function buildPlan(o: { topics: PlanTopic[]; doneIds: Set<string>; doneToday?: Set<string>; difficult?: Set<string>; cfg: Partial<PlanCfg>; today: string; maxDays?: number }): PlanResult;
export function scopeTotals(topics: PlanTopic[], doneIds: Set<string>, cfg: Partial<PlanCfg>): { total: number; done: number };
export function requiredHoursForDate(o: { topics: PlanTopic[]; doneIds: Set<string>; doneToday?: Set<string>; difficult?: Set<string>; cfg: Partial<PlanCfg>; today: string }): number | null;
export function paceStatus(o: { topics: PlanTopic[]; doneIds: Set<string>; doneTodayMin?: number; cfg: Partial<PlanCfg>; today: string }): { state: 'on' | 'ahead' | 'behind'; backlogMin: number; aheadMin: number; extraPerDay: number; origFinish: string; projected: string | null; remainingMin: number; totalMin: number; doneMin: number; dailyLearn: number };
export const DEFAULT_UNIT_MIN: number;
export const THEORY_UNIT_MIN: number;
export function expandUnits(topics: any[], probs: Record<string, any>, cfg: Partial<PlanCfg>, today: string, topicDone: Set<string>, topicDoneToday: Set<string>): { items: any[]; doneIds: Set<string>; doneToday: Set<string>; unitStats: { problems: number; theory: number; minutes: number; topicMinutes: number; done: number } };
