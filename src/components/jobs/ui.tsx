// Shared UI bits for Job Hunt OS islands (tokens only; see src/components/jobs/jobs.css).
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { evaluatePay, PAY_EMOJI, PAY_LABEL, payText } from '../../lib/jobs/pay.js';
import { statusLabel, sourceLabel, SOURCES } from '../../lib/jobs/constants.js';
import { href } from '../../lib/url';
import type { App } from './store';
import './jobs.css';

export const jhref = (p: string) => href(`/jobs/${p.replace(/^\//, '')}`);
export const appUrl = (id: string, hash = '') => jhref(`app/?id=${encodeURIComponent(id)}${hash}`);

// ---------------------------------------------------------------- icons
const P: Record<string, string> = {
  plus: '<path d="M12 5v14M5 12h14"/>', ext: '<path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', file: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
  down: '<path d="M12 4v12M6 10l6 6 6-6M5 20h14"/>', up: '<path d="M12 20V8M6 14l6-6 6 6M5 4h14"/>', trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', send: '<path d="M4 12l16-8-6 16-2-6z"/>', chev: '<path d="M9 6l6 6-6 6"/>', left: '<path d="M15 6l-6 6 6 6"/>',
  kit: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12h18"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  flame: '<path d="M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-3-1-5 1-8z"/>', target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
};
export function Ico({ n, label }: { n: string; label?: string }) {
  return <svg class="jx-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden={label ? undefined : 'true'} role={label ? 'img' : undefined} aria-label={label} focusable="false" dangerouslySetInnerHTML={{ __html: P[n] || P.check }} />;
}

// ---------------------------------------------------------------- badges
export function PayBadge({ app, target, full = false }: { app: Partial<App>; target: any; full?: boolean }) {
  const ev = evaluatePay(app, target);
  return (
    <span class={`jx-pay jx-pay--${ev.level}`} title={`${PAY_LABEL[ev.level]} — ${ev.reason}`} data-pay={ev.level}>
      <span aria-hidden="true">{PAY_EMOJI[ev.level]}</span>
      <span class={full ? '' : 'sr-only'}>{PAY_LABEL[ev.level]}{full ? '' : `: ${ev.reason}`}</span>
      {full && <span class="jx-pay__txt">{payText(app)}</span>}
      {ev.stretch && <span class="jx-pay__stretch" title="Hits your stretch target">★</span>}
    </span>
  );
}
export const StatusPill = ({ s }: { s: string }) => <span class={`jx-st jx-st--${s}`}>{statusLabel(s)}</span>;
export const Prio = ({ p }: { p: string }) => <span class={`jx-prio jx-prio--${p}`} title={`Priority ${p}`}>{p}</span>;
export function srcLabel(id: string, settings: any) { return sourceLabel(id, settings?.sources?.custom || []); }
export function sourceOptions(settings: any) {
  const hidden = new Set(settings?.sources?.hidden || []);
  return [...SOURCES.filter((s) => !hidden.has(s.id) || s.id === 'other'), ...(settings?.sources?.custom || [])];
}

// ---------------------------------------------------------------- toasts (with undo)
interface Toast { id: number; msg: string; undo?: () => void | Promise<void>; kind?: 'ok' | 'err' }
let toasts: Toast[] = []; let tid = 0;
const tsubs = new Set<(t: Toast[]) => void>();
export function toast(msg: string, opts: { undo?: () => void | Promise<void>; kind?: 'ok' | 'err'; ms?: number } = {}) {
  const t = { id: ++tid, msg, undo: opts.undo, kind: opts.kind };
  toasts = [...toasts.slice(-2), t]; tsubs.forEach((f) => f(toasts));
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== t.id); tsubs.forEach((f) => f(toasts)); }, opts.ms ?? (opts.undo ? 8000 : 4000));
}
export const toastErr = (e: any) => toast(e?.message || String(e), { kind: 'err', ms: 7000 });
export function Toasts() {
  const [list, set] = useState(toasts);
  useEffect(() => { tsubs.add(set); return () => { tsubs.delete(set); }; }, []);
  return (
    <div class="jx-toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={`jx-toast ${t.kind === 'err' ? 'jx-toast--err' : ''}`}>
          <span>{t.msg}</span>
          {t.undo && <button type="button" class="jx-toast__undo" onClick={async () => { toasts = toasts.filter((x) => x.id !== t.id); tsubs.forEach((f) => f(toasts)); try { await t.undo!(); } catch (e) { toastErr(e); } }}><Ico n="undo" />Undo</button>}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- modal / drawer (native <dialog>)
export function Modal({ open, onClose, title, children, wide = false, side = false, labelId }: { open: boolean; onClose: () => void; title: string; children: ComponentChildren; wide?: boolean; side?: boolean; labelId?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
    if (!open && d.open) d.close();
  }, [open]);
  const id = labelId || 'dlg-' + title.replace(/\W+/g, '-').toLowerCase();
  return (
    <dialog ref={ref} class={`jx-dialog ${wide ? 'jx-dialog--wide' : ''} ${side ? 'jx-dialog--side' : ''}`} aria-labelledby={id} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && (
        <div class="jx-dialog__inner">
          <header class="jx-dialog__head"><h2 id={id}>{title}</h2><button type="button" class="jx-icon-btn" onClick={onClose} aria-label="Close"><Ico n="x" /></button></header>
          <div class="jx-dialog__body">{children}</div>
        </div>
      )}
    </dialog>
  );
}

export async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ } ta.remove(); return ok;
  }
}
export function CopyBtn({ text, label = 'Copy', what }: { text: string; label?: string; what?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" class="btn btn--sm jx-copy" disabled={!text} aria-label={what ? `Copy ${what}` : undefined}
      onClick={async () => { if (await copyText(text)) { setDone(true); setTimeout(() => setDone(false), 1400); } else toast('Copy failed — select and copy manually', { kind: 'err' }); }}>
      <Ico n={done ? 'check' : 'copy'} />{done ? 'Copied' : label}
    </button>
  );
}

export function Empty({ title, children, actions }: { title: string; children?: ComponentChildren; actions?: ComponentChildren }) {
  return <div class="jx-empty"><p class="jx-empty__title">{title}</p>{children && <div class="jx-empty__body">{children}</div>}{actions && <div class="btn-row jx-empty__actions">{actions}</div>}</div>;
}

export function Loading({ s }: { s: { ready: boolean; error?: string } }) {
  if (s.error && !s.ready) return <div class="jx-empty" role="alert"><p class="jx-empty__title">Could not load your job tracker</p><p>{s.error}</p><button class="btn" type="button" onClick={() => location.reload()}>Retry</button></div>;
  return <div class="jx-loading" aria-busy="true">Loading…</div>;
}
export function Banner({ s }: { s: { offline?: boolean; stale?: boolean } }) {
  if (s.offline) return <p class="jx-banner" role="status">Offline — showing your last synced data (read-only).</p>;
  return null;
}

/** "Show 🔴 below target" toggle — per-browser view preference. Default: hidden. */
export function useShowRed(): [boolean, (v: boolean) => void] {
  const [v, set] = useState(false);
  useEffect(() => { try { set(localStorage.getItem('jobs:showRed') === '1'); } catch { /* ignore */ } }, []);
  return [v, (x: boolean) => { set(x); try { localStorage.setItem('jobs:showRed', x ? '1' : '0'); } catch { /* ignore */ } }];
}
export function RedToggle({ show, set, hidden }: { show: boolean; set: (v: boolean) => void; hidden: number }) {
  return (
    <label class="jx-toggle">
      <input type="checkbox" checked={show} onChange={(e) => set((e.target as HTMLInputElement).checked)} data-testid="show-red" />
      <span>Show 🔴 below target{!show && hidden ? ` (${hidden} hidden)` : ''}</span>
    </label>
  );
}

export const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const qs = (k: string) => (typeof location !== 'undefined' ? new URLSearchParams(location.search).get(k) : null);
