// Pipeline board: drag cards between stages (mouse), or use the per-card "Move to" menu / Alt+←/→ (keyboard & touch).
import { useState } from 'preact/hooks';
import { STATUSES, statusLabel } from '../../lib/jobs/constants.js';
import { canTransition, nextStage, prevStage } from '../../lib/jobs/status.js';
import { filterByPay } from '../../lib/jobs/pay.js';
import { relTime } from '../../lib/jobs/time.js';
import { useStore, api, refresh, setState, type App } from './store';
import { Toasts, Loading, Banner, Empty, PayBadge, Prio, Ico, toast, toastErr, appUrl, jhref, useShowRed, RedToggle, srcLabel } from './ui';
import ApplyKitPanel, { openApply } from './ApplyKit';

export async function moveApp(app: App, to: string, opts: { undo?: boolean; silent?: boolean } = {}) {
  const from = app.status;
  if (from === to) return;
  const chk = canTransition(from, to);
  if (!chk.ok && !opts.undo) { toast(chk.reason!, { kind: 'err' }); return; }
  setState((s) => ({ applications: s.applications.map((a) => (a.id === app.id ? { ...a, status: to } : a)) })); // optimistic
  try {
    await api(`applications/${app.id}/status`, { body: { status: to, undo: !!opts.undo } });
    await refresh();
    if (!opts.silent) toast(`${app.company_name}: ${statusLabel(from)} → ${statusLabel(to)}`, { undo: () => moveApp({ ...app, status: to }, from, { undo: true, silent: true }) });
  } catch (e) {
    setState((s) => ({ applications: s.applications.map((a) => (a.id === app.id ? { ...a, status: from } : a)) }));
    toastErr(e);
  }
}

export default function BoardApp() {
  const s = useStore();
  const [showRed, setShowRed] = useShowRed();
  const [over, setOver] = useState<string | null>(null);
  const [showClosed, setShowClosed] = useState(true);
  const [kitApp, setKitApp] = useState<App | null>(null);
  if (!s.ready) return <Loading s={s} />;
  const target = s.settings?.target;
  const [vis, hidden] = filterByPay(s.applications, target, showRed) as [App[], number];
  const cols = STATUSES.filter((c: any) => showClosed || !c.terminal);
  if (!s.applications.length) return <><Toasts /><Empty title="The board is empty" actions={<a class="btn btn--primary" href={jhref('add/')}><Ico n="plus" />Add a job</a>}>Every job you capture lands in <b>Wishlist</b>. Drag cards to the right as the process moves — or use “Move to” on a card (works with keyboard and touch).</Empty></>;

  const onDrop = (to: string) => (e: DragEvent) => {
    e.preventDefault(); setOver(null);
    const id = e.dataTransfer?.getData('text/x-job') || e.dataTransfer?.getData('text/plain');
    const app = s.applications.find((a) => a.id === id);
    if (app) void moveApp(app, to);
  };
  return (
    <div class="jx-board-wrap">
      <Toasts />
      <Banner s={s} />
      <div class="jx-toolbar">
        <RedToggle show={showRed} set={setShowRed} hidden={hidden} />
        <label class="jx-toggle"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed((e.target as HTMLInputElement).checked)} /><span>Show closed stages</span></label>
        <p class="jx-hint jx-toolbar__hint">Drag cards, or focus a card and press <kbd>Alt</kbd>+<kbd>→</kbd>/<kbd>←</kbd>.</p>
      </div>
      <div class="jx-board" role="list" aria-label="Pipeline">
        {cols.map((c: any) => {
          const items = vis.filter((a) => a.status === c.id).sort((a, b) => a.priority.localeCompare(b.priority) || b.updated_at - a.updated_at);
          return (
            <section role="listitem" class={`jx-col jx-col--${c.id} ${over === c.id ? 'is-over' : ''} ${c.terminal ? 'is-closed' : ''}`} data-col={c.id} aria-labelledby={`col-${c.id}`}
              onDragOver={(e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'; setOver(c.id); }}
              onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setOver(null); }} onDrop={onDrop(c.id)}>
              <h2 id={`col-${c.id}`} class="jx-col__head"><span>{c.label}</span><span class="jx-count">{items.length}</span></h2>
              <ul class="jx-col__list">
                {items.map((a) => (
                  <li class="jx-card" draggable data-testid="job-card" data-id={a.id} tabIndex={0} aria-label={`${a.company_name}, ${a.role}, ${c.label}`}
                    onDragStart={(e) => { e.dataTransfer!.setData('text/x-job', a.id); e.dataTransfer!.setData('text/plain', a.id); e.dataTransfer!.effectAllowed = 'move'; (e.currentTarget as HTMLElement).classList.add('is-drag'); }}
                    onDragEnd={(e) => (e.currentTarget as HTMLElement).classList.remove('is-drag')}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); const to = e.key === 'ArrowRight' ? nextStage(a.status) : prevStage(a.status); if (to) void moveApp(a, to); }
                      if (e.key === 'Enter') location.href = appUrl(a.id);
                    }}>
                    <div class="jx-card__top"><PayBadge app={a} target={target} /><Prio p={a.priority} /><span class="jx-card__src">{srcLabel(a.source, s.settings)}</span></div>
                    <a class="jx-card__title" href={appUrl(a.id)} draggable={false}><strong>{a.company_name}</strong><span>{a.role}</span></a>
                    <p class="jx-card__meta">{a.location}{a.location && a.last_activity_at ? ' · ' : ''}{a.last_activity_at ? relTime(a.last_activity_at) : ''}</p>
                    <div class="jx-card__act">
                      {a.status === 'wishlist' && <button type="button" class="btn btn--sm btn--primary" onClick={() => { openApply(a); setKitApp(a); }}><Ico n="ext" />Apply</button>}
                      <label class="jx-move"><span class="sr-only">Move {a.company_name} to</span>
                        <select value="" onChange={(e) => { const v = (e.target as HTMLSelectElement).value; (e.target as HTMLSelectElement).value = ''; if (v) void moveApp(a, v); }} data-testid="move-select">
                          <option value="">Move to…</option>
                          {STATUSES.filter((x: any) => x.id !== a.status).map((x: any) => <option value={x.id} disabled={!canTransition(a.status, x.id).ok}>{x.label}</option>)}
                        </select></label>
                    </div>
                  </li>
                ))}
                {!items.length && <li class="jx-col__empty">Drop here</li>}
              </ul>
            </section>
          );
        })}
      </div>
      <ApplyKitPanel app={kitApp} s={s} open={!!kitApp} onClose={() => setKitApp(null)} />
    </div>
  );
}
