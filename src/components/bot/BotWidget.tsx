/** @jsxImportSource preact */
// PrepOS Bot — floating button + bottom sheet (phones) / side panel (>= 1024px). Mounted once in Base.astro (client:idle).
// Talks to /api/bot/* (see docs/PREPOS_BOT_PLAN.md §7). Markdown goes through the safe renderer (raw HTML escaped).
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { renderUserMd } from '../../lib/md-client';
import { setEntry } from '../../lib/progress';
import { chat, getStatus, getThread, listThreads, deleteThread, BotError, type Source, type ThreadSummary } from './api';
import { buildContext, readSelection, saveToNotes, openQuestion, myVersionText } from './context';
import { chipsFor, type Chip } from './chips';
import './bot.css';

interface Props { subject?: string; topicId?: string; title?: string }
interface Msg { role: 'user' | 'assistant'; text: string; sources?: Source[]; qid?: string; stopped?: boolean }

const MODELS = [
  { id: 'haiku', label: 'Haiku', alias: 'claude-haiku-5-5' },
  { id: 'sonnet', label: 'Sonnet', alias: 'claude-sonnet-5-5' },
  { id: 'opus', label: 'Opus', alias: 'claude-opus-5-5' },
] as const;
const MODEL_KEY = 'prepos:botModel';
const ls = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function mdHtml(text: string): string {
  const h = renderUserMd(text);
  return h.replace(/<pre>/g, '<div class="bot-code"><button type="button" class="bot-code__copy" data-bot-copy>Copy</button><pre>').replace(/<\/pre>/g, '</pre></div>');
}

function MsgBody({ text }: { text: string }) {
  const html = useMemo(() => mdHtml(text), [text]);
  return <div class="bot-md prose" dangerouslySetInnerHTML={{ __html: html }} />;
}

const Ico = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>
);

export default function BotWidget({ subject, topicId, title }: Props) {
  const page = useMemo(() => ({ subject, topicId, title }), [subject, topicId, title]);
  const pageKey = topicId || 'path:' + (typeof location !== 'undefined' ? location.pathname : '');
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState<boolean | null>(null);
  const [model, setModel] = useState<string>(() => { const m = ls.get(MODEL_KEY); return MODELS.some((x) => x.id === m) ? m! : 'sonnet'; });
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ kind: string; text: string } | null>(null);
  const [sel, setSel] = useState('');        // attached selection
  const [selHint, setSelHint] = useState(''); // live selection on the page (for the mini-button)
  const [hist, setHist] = useState<ThreadSummary[] | null>(null);
  const [showHist, setShowHist] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const [hasMine, setHasMine] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const fabRef = useRef<HTMLButtonElement>(null);
  const ctl = useRef<AbortController | null>(null);
  const stick = useRef(true);
  const restored = useRef(false);

  const chips = useMemo(() => chipsFor({ topicId, subject, hasMine }), [topicId, subject, hasMine]);

  // ---- status (once on mount; every 30 s only while open) ----
  const refreshStatus = useCallback(async () => { setOnline((await getStatus()).online); }, []);
  useEffect(() => { refreshStatus(); }, []);
  useEffect(() => {
    if (!open) return;
    refreshStatus();
    const t = setInterval(refreshStatus, 30000);
    return () => clearInterval(t);
  }, [open]);

  // ---- open / close ----
  const openSheet = useCallback((withSel?: string) => {
    if (withSel) setSel(withSel); else { const s = readSelection(); if (s) setSel(s); }
    setHasMine(!!myVersionText(topicId, openQuestion()?.id));
    setOpen(true);
  }, [topicId]);
  const closeSheet = useCallback(() => { setOpen(false); setShowHist(false); setTimeout(() => fabRef.current?.focus(), 0); }, []);
  useEffect(() => { if (open) setTimeout(() => taRef.current?.focus(), 30); }, [open]);

  // Alt+B toggles (e.code: Option+B types a symbol on macOS)
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyB') { e.preventDefault(); open ? closeSheet() : openSheet(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, openSheet, closeSheet]);

  // live selection → "Ask about selection" mini-button
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => { clearTimeout(t); t = setTimeout(() => setSelHint(readSelection()), 200); };
    document.addEventListener('selectionchange', on);
    return () => { document.removeEventListener('selectionchange', on); clearTimeout(t); };
  }, []);

  // ---- restore this page's last thread (after reload) on first open ----
  useEffect(() => {
    if (!open || restored.current) return;
    restored.current = true;
    const id = ls.get('prepos:botThread:' + pageKey);
    if (id && !msgs.length) loadThread(id, true);
  }, [open]);

  async function loadThread(id: string, quiet = false) {
    const m = await getThread(id);
    if (!m) { if (quiet) ls.del('prepos:botThread:' + pageKey); return; }
    setMsgs(m.map((x) => ({ role: x.role, text: x.content, sources: x.sources })));
    setThreadId(id); ls.set('prepos:botThread:' + pageKey, id); setShowHist(false); stick.current = true; setErr(null);
  }
  async function openHistory() {
    setShowHist((v) => !v);
    if (topicId) setHist(await listThreads(topicId));
  }
  async function removeThread(id: string) {
    if (!(await deleteThread(id))) return;
    setHist((h) => (h ?? []).filter((t) => t.id !== id));
    if (id === threadId) newChat();
  }
  function newChat() {
    ctl.current?.abort();
    setMsgs([]); setThreadId(undefined); setErr(null); setBusy(false); setShowHist(false);
    ls.del('prepos:botThread:' + pageKey);
    setTimeout(() => taRef.current?.focus(), 0);
  }

  // ---- send / stop ----
  async function send(text: string, chip?: Chip) {
    text = text.trim();
    if (!text || busy) return;
    setErr(null); setBusy(true); setInput('');
    const q = openQuestion();
    const ctx = buildContext(page, sel, chip?.id === 'critique-my-answer');
    const shown = chip && text === chip.message ? chip.label : text;
    setMsgs((m) => [...m, { role: 'user', text: sel ? `> ${sel.slice(0, 200)}${sel.length > 200 ? '…' : ''}\n\n${shown}` : shown }]);
    setSel(''); stick.current = true;
    const ac = new AbortController(); ctl.current = ac;
    let started = false;
    const alias = MODELS.find((x) => x.id === model)!.alias;
    try {
      await chat({ threadId, message: text, model: alias, chip: chip?.id, context: ctx }, {
        onDelta: (t) => {
          setMsgs((m) => {
            if (!started) { started = true; return [...m, { role: 'assistant', text: t, qid: q?.id }]; }
            const c = m.slice(); const last = c[c.length - 1]; c[c.length - 1] = { ...last, text: last.text + t }; return c;
          });
        },
        onDone: (d) => {
          if (d.threadId) { setThreadId(d.threadId); ls.set('prepos:botThread:' + pageKey, d.threadId); }
          if (d.sources?.length) setMsgs((m) => { const c = m.slice(); const last = c[c.length - 1]; if (last?.role === 'assistant') c[c.length - 1] = { ...last, sources: d.sources }; return c; });
        },
      }, ac.signal);
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        setMsgs((m) => { const c = m.slice(); const last = c[c.length - 1]; if (last?.role === 'assistant') c[c.length - 1] = { ...last, stopped: true }; return c; });
      } else {
        const be = e instanceof BotError ? e : new BotError('network', 'Something went wrong.');
        if (be.kind === 'offline') setOnline(false);
        setErr({ kind: be.kind, text: be.message });
        setInput((v) => v || text);
      }
    } finally { setBusy(false); ctl.current = null; }
  }
  useEffect(() => { if (!input && taRef.current) taRef.current.style.height = 'auto'; }, [input]);
  const stop = () => ctl.current?.abort();
  useEffect(() => () => ctl.current?.abort(), []);

  // autoscroll while streaming (unless the user scrolled up)
  useEffect(() => { const el = logRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [msgs, busy, err]);
  const onScroll = () => { const el = logRef.current!; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; };

  // ---- sheet-level keys: Esc closes, Tab trapped ----
  const onSheetKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const els = [...(sheetRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((x) => x.offsetParent !== null);
    if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  // Only while the input/select is focused: keep page shortcuts (Visualize arrows, j/k, [ ] …) from firing.
  const swallow = (e: Event) => { e.stopPropagation(); if ((e as KeyboardEvent).key === 'Escape' && e.type === 'keydown') closeSheet(); };
  const onComposerKey = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') e.stopPropagation();   // Tab must reach the dialog's focus trap
    if (e.key === 'Escape') { closeSheet(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (online !== false) send(input); }
  };
  const growTa = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 140) + 'px'; };

  const onLogClick = async (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-bot-copy]');
    if (!b) return;
    const txt = b.parentElement?.querySelector('pre')?.textContent ?? '';
    await copyText(txt); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1400);
  };
  async function copyText(t: string) {
    try { await navigator.clipboard.writeText(t); } catch {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch { /* ignore */ } ta.remove();
    }
  }

  const offline = online === false;
  const canSave = !!topicId;

  return (
    <div class="bot" data-open={open ? '' : undefined} data-online={online === null ? 'unknown' : online ? 'yes' : 'no'}>
      {!open && selHint && (
        <button type="button" class="bot__selbtn" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => openSheet(selHint)}>
          Ask about selection
        </button>
      )}
      {!open && (
        <button type="button" ref={fabRef} class="bot__fab" onClick={() => openSheet()} aria-label={`PrepOS Bot${offline ? ' (offline)' : ''}`} title="PrepOS Bot  (Alt+B)">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="4" y="7" width="16" height="12" rx="3.5" /><path d="M12 7V4M9 12.5v1M15 12.5v1M9.5 16.2c1.6 1 3.4 1 5 0" /></svg>
          <span class="bot__fab-t">PrepOS Bot</span>
          <span class={`bot__dot${online ? ' is-on' : ''}`} aria-hidden="true" />
        </button>
      )}
      {open && <div class="bot__scrim" onClick={closeSheet} aria-hidden="true" />}
      {open && (
        <section ref={sheetRef} class="bot__sheet" role="dialog" aria-modal={typeof matchMedia !== 'undefined' && matchMedia('(min-width: 1024px)').matches ? undefined : 'true'} aria-label="PrepOS Bot" onKeyDown={onSheetKey as any}>
          <header class="bot__head">
            <div class="bot__title">
              <span class={`bot__dot${online ? ' is-on' : ''}`} aria-hidden="true" />
              <strong>PrepOS Bot</strong>
              <span class="bot__state">{online === null ? 'checking…' : online ? "online" : 'offline'}</span>
            </div>
            <label class="sr-only" for="bot-model">Model</label>
            <select id="bot-model" class="bot__model" value={model} onKeyDown={swallow} onKeyUp={swallow}
              onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setModel(v); ls.set(MODEL_KEY, v); }}>
              {MODELS.map((m) => <option value={m.id}>{m.label}</option>)}
            </select>
            {topicId && <button type="button" class="bot__ib" onClick={openHistory} aria-pressed={showHist} aria-label="Chat history for this page" title="History"><Ico d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4l3 2" /></button>}
            <button type="button" class="bot__ib" onClick={newChat} aria-label="New chat" title="New chat"><Ico d="M12 5v14M5 12h14" /></button>
            <button type="button" class="bot__ib" onClick={closeSheet} aria-label="Close PrepOS Bot" title="Close (Esc)"><Ico d="M6 6l12 12M18 6L6 18" /></button>
          </header>

          {showHist && (
            <div class="bot__hist" role="region" aria-label="Chat history">
              {hist === null ? <p class="bot__muted">Loading…</p> : hist.length === 0 ? <p class="bot__muted">No saved chats for this page yet.</p> : (
                <ul>{hist.map((t) => (
                  <li key={t.id}>
                    <button type="button" class="bot__hrow" onClick={() => loadThread(t.id)} aria-current={t.id === threadId ? 'true' : undefined}>
                      <span>{t.title || 'Chat'}</span>
                      {t.updatedAt && <small>{new Date(t.updatedAt).toLocaleDateString()}</small>}
                    </button>
                    <button type="button" class="bot__ib bot__ib--sm" onClick={() => removeThread(t.id)} aria-label={`Delete chat ${t.title || ''}`}><Ico d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></button>
                  </li>
                ))}</ul>
              )}
            </div>
          )}

          <div class="bot__log" ref={logRef} onScroll={onScroll} onClick={onLogClick as any} role="log" aria-live="polite" aria-relevant="additions text" aria-busy={busy}>
            {offline && (
              <div class="bot__offline" role="status">
                <p><strong>Bot offline — start the bridge on your Mac</strong></p>
                <p class="bot__muted">The bot runs through Claude Code on your Mac. Start the bridge there, then retry.</p>
                <button type="button" class="bot__btn" onClick={refreshStatus}>Retry</button>
              </div>
            )}
            {!offline && msgs.length === 0 && (
              <div class="bot__empty">
                <p><strong>{title ? `Ask about “${title}”` : 'Ask anything about your prep'}</strong></p>
                <p class="bot__muted">I can see this page, your progress{topicId ? ' and your own edits' : ''}. Pick a chip or type below.</p>
              </div>
            )}
            {msgs.map((m, i) => (
              <article class={`bot__msg bot__msg--${m.role}`} key={i}>
                {m.role === 'user' ? <div class="bot__bubble"><MsgBody text={m.text} /></div> : (
                  <>
                    <MsgBody text={m.text} />
                    {m.stopped && <p class="bot__muted">Stopped.</p>}
                    {m.sources && m.sources.length > 0 && (
                      <p class="bot__src"><span>Sources:</span> {m.sources.map((s) => <a href={s.url}>{s.title}</a>)}</p>
                    )}
                    {!(busy && i === msgs.length - 1) && (
                      <div class="bot__acts">
                        <button type="button" class="bot__act" onClick={async () => { await copyText(m.text); setCopied(i); setTimeout(() => setCopied(null), 1400); }}>{copied === i ? 'Copied' : 'Copy'}</button>
                        {canSave && <button type="button" class="bot__act" onClick={() => { if (saveToNotes(page, m.qid, m.text, setEntry)) { setSaved(i); setTimeout(() => setSaved(null), 1800); } }}>{saved === i ? 'Saved to notes' : 'Save to my notes'}</button>}
                      </div>
                    )}
                  </>
                )}
              </article>
            ))}
            {busy && msgs[msgs.length - 1]?.role === 'user' && <p class="bot__think" aria-label="Thinking"><span /><span /><span /></p>}
            {err && (
              <div class="bot__err" role="alert">
                <p>{err.text}</p>
                {err.kind === 'offline' ? <button type="button" class="bot__btn" onClick={refreshStatus}>Retry</button>
                  : err.kind === 'auth' ? <button type="button" class="bot__btn" onClick={() => location.reload()}>Reload</button>
                  : <button type="button" class="bot__btn" onClick={() => { setErr(null); setMsgs((m) => (m[m.length - 1]?.role === 'user' ? m.slice(0, -1) : m)); send(input || [...msgs].reverse().find((x) => x.role === 'user')?.text.replace(/^>.*\n\n/, '') || ''); }}>Retry</button>}
              </div>
            )}
          </div>

          <div class="bot__foot">
            {!offline && (
              <div class="bot__chips" role="group" aria-label="Quick actions">
                {chips.map((c) => (
                  <button type="button" class="bot__chip" key={c.id} disabled={busy} onClick={() => send(c.message, c)}>{c.label}</button>
                ))}
              </div>
            )}
            {sel && (
              <div class="bot__selchip"><span>“{sel.slice(0, 90)}{sel.length > 90 ? '…' : ''}”</span>
                <button type="button" class="bot__ib bot__ib--sm" onClick={() => setSel('')} aria-label="Remove selected text"><Ico d="M6 6l12 12M18 6L6 18" /></button></div>
            )}
            <form class="bot__form" onSubmit={(e) => { e.preventDefault(); send(input); }}>
              <label class="sr-only" for="bot-input">Message PrepOS Bot</label>
              <textarea id="bot-input" ref={taRef} class="bot__ta" rows={1} value={input} disabled={offline}
                placeholder={offline ? 'Bot offline' : sel ? 'Ask about the selected text…' : 'Ask a question…'}
                onInput={(e) => { const t = e.target as HTMLTextAreaElement; setInput(t.value); growTa(t); }}
                onKeyDown={onComposerKey as any} onKeyUp={swallow} onKeyPress={swallow} />
              {busy
                ? <button type="button" class="bot__send bot__send--stop" onClick={stop} aria-label="Stop generating"><Ico d="M7 7h10v10H7z" /></button>
                : <button type="submit" class="bot__send" disabled={offline || !input.trim()} aria-label="Send"><Ico d="M5 12l14-7-5 14-2-6z" /></button>}
            </form>
            <p class="bot__hint">Sent to Claude (via your Mac). Alt+B toggles.</p>
          </div>
        </section>
      )}
    </div>
  );
}
