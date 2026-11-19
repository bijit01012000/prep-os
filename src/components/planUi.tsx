/** @jsxImportSource preact */
// Small shared bits for the daily plan UI.
import { learnUrl, reviseUrl, href } from '../lib/url';
import { addDays, parseDate } from '../lib/plan.js';
import type { PlanBlock } from '../lib/plan.js';

export const CHECK = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
export const fmtDay = (s: string, today: string) => {
  if (s === today) return 'Today';
  if (s === addDays(today, 1)) return 'Tomorrow';
  return parseDate(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};
export const fmtLong = (s?: string | null) => (s ? parseDate(s).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const hm = (min: number) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? ` ${min % 60}m` : ''}` : `${Math.round(min)}m`);

export function Ring({ pct, label, sub }: { pct: number; label: string; sub: string }) {
  const r = 44, c = 2 * Math.PI * r;
  return (
    <div class="pl-ring" role="img" aria-label={`${label} ${sub}`}>
      <svg viewBox="0 0 104 104" aria-hidden="true"><circle class="t" cx="52" cy="52" r={r} fill="none" stroke-width="9" /><circle class="v" cx="52" cy="52" r={r} fill="none" stroke-width="9" stroke-linecap="round" stroke-dasharray={c} stroke-dashoffset={c * (1 - Math.min(1, Math.max(0, pct)))} /></svg>
      <div class="pl-ring__l"><div>{label}<small>{sub}</small></div></div>
    </div>
  );
}

/** Random-cards deep link for a drill block: subjects of the drilled topics, n = planned questions (max 25). */
export function shuffleHref(b: any, byId: Map<string, any>) {
  const subs = [...new Set((b.items ?? []).map((i: any) => byId.get(i.topicId)?.subject).filter(Boolean))];
  const n = Math.min(25, Math.max(5, (b.items ?? []).reduce((s: number, i: any) => s + i.n, 0)));
  return href(`/shuffle/?subjects=${subs.join(',')}&n=${n}`);
}

/** Primary link for a block ("Start next"). */
export function blockHref(b: PlanBlock, ctx: { byId: Map<string, any>; dueTopics: string[]; qDue: { topicId: string }[] }): string | null {
  const T = (id?: string) => (id ? ctx.byId.get(id) : undefined);
  if (b.kind === 'learn') { const t = T(b.topicId); return t ? `${learnUrl(t.subject, t.slug)}${t.anchor ? `#${t.anchor}` : ''}` : null; }
  if (b.kind === 'revise') { const t = T(b.topicIds[0]); return t ? reviseUrl(t.subject, t.slug) : null; }
  if (b.kind === 'drill') return shuffleHref(b, ctx.byId);
  if (b.kind === 'warmup') {
    const q = T(ctx.qDue[0]?.topicId); if (q) return `${learnUrl(q.subject, q.slug)}?practice=1#questions`;
    const d = T(ctx.dueTopics[0] ?? (b as any).yesterday?.[0]); return d ? reviseUrl(d.subject, d.slug) : null;
  }
  return null;
}
