/** @jsxImportSource preact */
// Per-topic progress controls.
//  - variant "toolbar": slim one-row bar at the top of Learn (status segment + icon buttons + next review)
//  - variant "footer":  "Mark done / I revised this" row at the bottom of Learn
//  - variant "revise":  bookmark / difficult / Revised ✓ at the bottom of Revise
// The instance with `record` (default true) logs the visit (recent list + streak) on mount.
import { useEffect, useState } from 'preact/hooks';
import {
  load, subscribe, getTopic, recordVisit, setStatus, toggleBookmark, toggleDifficult, markRevised,
  isDue, type Store, type Status,
} from '../lib/progress';

interface Props { topicId: string; variant?: 'toolbar' | 'footer' | 'revise'; record?: boolean }

const fmt = (d?: string) => {
  if (!d) return '';
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};
const I = {
  bookmark: (on: boolean) => <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z" /></svg>,
  flag: (on: boolean) => <svg viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" /></svg>,
  check: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  refresh: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" /></svg>,
};

export default function TopicControls({ topicId, variant = 'toolbar', record = true }: Props) {
  const [store, setStore] = useState<Store | null>(null);
  const [flash, setFlash] = useState('');
  useEffect(() => {
    setStore(record ? recordVisit(topicId) : load());
    return subscribe(setStore);
  }, [topicId]);

  const t = getTopic(topicId, store ?? load());
  const ready = store !== null;
  const due = isDue(t);
  const say = (m: string) => { setFlash(m); setTimeout(() => setFlash(''), 2500); };
  const revise = () => { const s = markRevised(topicId); const nt = getTopic(topicId, s); say(`Revision #${nt.revisions.length} logged · next ${fmt(nt.nextReview)}`); };
  const next = t.nextReview ? <>{due ? <span class="chip chip--due">due</span> : null} next review <strong>{fmt(t.nextReview)}</strong></> : null;
  const times = t.revisions.length;
  const last = times ? fmt(new Date(t.revisions[times - 1]).toISOString().slice(0, 10)) : '';
  const counter = (
    <span class="chip" title={times ? `Last revised ${last}` : 'Not revised yet'} aria-label={`${times} revisions`}>
      ↻ {times}×{times > 0 && last ? ` · last ${last}` : ''}
    </span>
  );

  if (variant === 'footer') {
    return (
      <div class="tc-foot">
        <span class="tc-foot__label">Finished this topic?</span>
        <button type="button" class="btn btn--sm" aria-pressed={t.status === 'done'} disabled={!ready}
          onClick={() => { setStatus(topicId, t.status === 'done' ? 'learning' : 'done'); say(t.status === 'done' ? 'Marked as learning' : 'Marked as done'); }}>
          {I.check}{t.status === 'done' ? 'Done ✓' : 'Mark done'}
        </button>
        <button type="button" class="btn btn--sm" disabled={!ready} onClick={revise}>{I.refresh}I revised this</button>
        {ready && counter}
        <span class="tc-note" aria-live="polite">{flash || (ready && next)}</span>
      </div>
    );
  }

  if (variant === 'revise') {
    return (
      <div class="tc-foot">
        <button type="button" class="btn btn--sm btn--primary" disabled={!ready} onClick={revise}>{I.check}Revised ✓</button>
        {ready && counter}
        <button type="button" class="btn btn--sm" aria-pressed={!!t.bookmarked} disabled={!ready} onClick={() => toggleBookmark(topicId)}>{I.bookmark(!!t.bookmarked)}{t.bookmarked ? 'Bookmarked' : 'Bookmark'}</button>
        <button type="button" class="btn btn--sm" aria-pressed={!!t.difficult} disabled={!ready} onClick={() => toggleDifficult(topicId)}>{I.flag(!!t.difficult)}{t.difficult ? 'Difficult' : 'Mark difficult'}</button>
        <span class="tc-note" aria-live="polite">{flash || (ready && (next ?? 'Reviews follow a 1 → 3 → 7 → 14 → 30-day schedule.'))}</span>
      </div>
    );
  }

  const seg = (s: Status, label: string) => (
    <button type="button" class="tc-seg__btn" aria-pressed={t.status === s} disabled={!ready} onClick={() => setStatus(topicId, s)}>{label}</button>
  );
  return (
    <div class="tc-bar">
      <div class="tc-seg" role="group" aria-label="Topic status">
        {seg('new', 'New')}{seg('learning', 'Learning')}{seg('done', 'Done')}
      </div>
      <button type="button" class="tc-icon" aria-pressed={!!t.bookmarked} disabled={!ready} title={t.bookmarked ? 'Remove bookmark' : 'Bookmark'} aria-label="Bookmark" onClick={() => toggleBookmark(topicId)}>{I.bookmark(!!t.bookmarked)}</button>
      <button type="button" class="tc-icon" aria-pressed={!!t.difficult} disabled={!ready} title={t.difficult ? 'Unmark difficult' : 'Mark difficult'} aria-label="Mark difficult" onClick={() => toggleDifficult(topicId)}>{I.flag(!!t.difficult)}</button>
      <button type="button" class="tc-icon" disabled={!ready} title="I revised this (schedules next review)" aria-label="I revised this" onClick={revise}>{I.refresh}</button>
      {ready && counter}
      <span class="tc-note" aria-live="polite">{flash || (ready && next)}</span>
    </div>
  );
}
