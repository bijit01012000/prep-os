export const MIX: Record<string, number>;
export const SUMMARY_EVERY: number;
export const TIERS: string[];
export function remindGap(rng?: () => number): number;
export function bucketOf(card: any, st: any, now: number, isP0: boolean): string | null;
export function nextReel<T extends { id: string; subject: string; topic: string; type: string; p0: number }>(o: { cards: T[]; states: Record<string, any>; stars?: Record<string, { v: boolean }>; hidden?: Record<string, { v: boolean }>; now?: number; rng?: () => number; recent?: { topic: string; subject: string; type: string }[]; exclude?: Set<string>; filters?: { subjects?: string[]; p0Only?: boolean; remindOnly?: boolean; newOnly?: boolean; topic?: string } }): (T & { bucket: string }) | null;
export function topicTier(o: { total: number; known: number; acted: number; seen: number; p0Total: number; p0Known: number }): number;
