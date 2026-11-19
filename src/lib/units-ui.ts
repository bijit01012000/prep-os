// Learn page: per-problem Done / Revise toggles (unit-tracked subjects such as DSA) + the problem index.
// Markup is server-rendered (Blocks.astro / learn page); this only paints state and wires clicks. No layout shift.
import { load, subscribe, setUnits, markUnitRevised, unitKey, todayStr, type Store } from './progress';

export function initUnits() {
  const idx = document.querySelector<HTMLElement>('[data-units-topic]');
  if (!idx) return;
  const topicId = idx.dataset.unitsTopic!;
  const total = Number(idx.dataset.unitsTotal) || 0;
  const rows = [...document.querySelectorAll<HTMLElement>('.pt-row[data-unit]')];
  const chips = [...idx.querySelectorAll<HTMLAnchorElement>('[data-unit-chip]')];
  const ref = (r: HTMLElement) => ({ id: r.dataset.unit!, title: r.dataset.title, cardId: r.dataset.card || undefined });
  let filter = 'all';

  const paint = (s: Store = load()) => {
    const today = todayStr();
    let done = 0;
    for (const r of rows) {
      const p = s.probs?.[unitKey(topicId, r.dataset.unit!)];
      const d = !!p?.d, rv = !!p?.r, due = rv && !!p?.n && p.n <= today;
      if (d) done++;
      r.classList.toggle('is-done', d); r.classList.toggle('is-rev', rv);
      r.querySelector('.pt-done')!.setAttribute('aria-pressed', String(d));
      r.querySelector('.pt-rev')!.setAttribute('aria-pressed', String(rv));
      (r.querySelector('.pt-due') as HTMLElement).hidden = !due;
      const lbl = r.querySelector('.pt-done .pt-l'); if (lbl) lbl.textContent = d ? 'Done ✓' : 'Done';
      const rl = r.querySelector('.pt-rev .pt-l'); if (rl) rl.textContent = rv ? (due ? 'Revise · due' : `Revise · ${p!.n.slice(5)}`) : 'Revise';
    }
    for (const c of chips) {
      const p = s.probs?.[unitKey(topicId, c.dataset.unitChip!)];
      c.classList.toggle('is-done', !!p?.d); c.classList.toggle('is-rev', !!p?.r);
      const show = filter === 'all' || (filter === 'todo' && !p?.d) || (filter === 'rev' && !!p?.r);
      (c.parentElement as HTMLElement).hidden = !show;
    }
    const n = idx.querySelector('[data-units-count]'); if (n) n.textContent = `${done} / ${total} done`;
    const bar = idx.querySelector<HTMLElement>('[data-units-bar]'); if (bar) bar.style.width = `${total ? (done / total) * 100 : 0}%`;
  };

  document.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.pt-row .pt-btn');
    if (btn) {
      const r = btn.closest<HTMLElement>('.pt-row')!;
      const p = load().probs?.[unitKey(topicId, r.dataset.unit!)];
      const note = r.querySelector('.pt-note')!;
      if (btn.classList.contains('pt-done')) { setUnits(topicId, [ref(r)], { d: !p?.d }, total); note.textContent = p?.d ? 'Marked not done' : 'Marked done'; }
      else if (btn.classList.contains('pt-rev')) { setUnits(topicId, [ref(r)], { r: !p?.r }, total); note.textContent = p?.r ? 'Removed from revision' : 'Added to revision (1-3-7-14-30) and the random-cards pile'; }
      else if (btn.classList.contains('pt-due')) { markUnitRevised(unitKey(topicId, r.dataset.unit!)); note.textContent = 'Revision logged'; }
      return;
    }
    const f = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-units-filter]');
    if (f) {
      filter = f.dataset.unitsFilter!;
      idx.querySelectorAll('[data-units-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === f)));
      paint();
    }
  });
  paint();
  subscribe(paint);
}
