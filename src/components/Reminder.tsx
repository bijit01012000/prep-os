/** @jsxImportSource preact */
// One-line "💡 My reminder" for a Q&A question (inside its <summary>, so it shows while collapsed) or a DSA problem
// (in the Done/Revise row). Autosaves (debounced) into the synced notes map; Enter saves, Esc cancels, × clears.
// Clicks are preventDefault-ed so the surrounding <summary> does not toggle; keys typed here never reach page shortcuts.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { remQKey, remUKey, cleanReminder, MAX_REMINDER } from '../lib/reminders.js';
import { getEntry } from '../lib/progress';
import { useEntry } from './useEntry';

interface Props { topicId: string; kind: 'q' | 'u'; id: string }

export default function Reminder({ topicId, kind, id }: Props) {
  const key = kind === 'q' ? remQKey(topicId, id) : remUKey(topicId, id);
  const { entry, save, saveNow, cancel: drop } = useEntry(key, 600);
  const [editing, setEditing] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const before = useRef('');
  const refocus = useRef(false);
  const closing = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  const text = cleanReminder(entry?.md ?? '');

  // Layout effect: focus + caret land before the next paint, so the first keystroke after a tap goes to the end of the text.
  useLayoutEffect(() => {
    if (editing) { const el = input.current; if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
    else if (refocus.current) { refocus.current = false; opener.current?.focus(); }
  }, [editing]);

  // Write only real changes: unchanged text (or clearing a reminder that never existed) writes nothing.
  const write = (v: string) => {
    const stored = getEntry(key);
    if (v === (stored?.md ?? '') || (!v && !stored)) drop();
    else saveNow(v, true);
  };
  const close = (focusBack: boolean) => { closing.current = true; refocus.current = focusBack; setEditing(false); };
  const start = () => { before.current = text; closing.current = false; setEditing(true); };
  const commit = (focusBack = false) => { if (closing.current) return; write(cleanReminder(input.current?.value)); close(focusBack); };
  const cancel = () => { if (closing.current) return; write(before.current); close(true); };
  const clear = () => { const was = editing; write(''); close(true); if (!was) setTimeout(() => opener.current?.focus(), 0); };
  const onInput = (v: string) => { const c = cleanReminder(v); if (c || getEntry(key)) save(c, true); else drop(); };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation(); // page shortcuts (practice G/A, reels j/k, [ ]) must not fire while typing
    if (e.key === 'Enter') { e.preventDefault(); commit(true); }
    else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
  };
  // Inside <summary>: a click must never toggle the question; Space keyup on a focused input can toggle it in some browsers.
  // Native listeners (not Preact props): a click that re-renders this island must still be prevented reliably.
  useEffect(() => {
    const el = root.current; if (!el) return;
    const guard = (e: Event) => e.preventDefault();
    const swallow = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === ' ' && (e.target as HTMLElement).tagName === 'INPUT') e.preventDefault(); };
    el.addEventListener('click', guard);
    el.addEventListener('keyup', swallow);
    return () => { el.removeEventListener('click', guard); el.removeEventListener('keyup', swallow); };
  }, []);
  const fid = `rem-${key.replace(/[^a-z0-9]/gi, '-')}`;

  return (
    <span ref={root} class={`rem${text ? ' rem--set' : ''}${editing ? ' rem--edit' : ''}`}>
      {editing ? (
        <span key="form" class="rem__form">
          <span aria-hidden="true" class="rem__ico">💡</span>
          <label class="sr-only" for={fid}>My reminder (one line, up to {MAX_REMINDER} characters). Enter saves, Escape cancels.</label>
          <input ref={input} id={fid} class="rem__in" type="text" maxLength={MAX_REMINDER} defaultValue={text} placeholder="One-line reminder… (Enter saves, Esc cancels)"
            autoComplete="off" spellcheck={true} enterKeyHint="done"
            onInput={(e) => onInput((e.target as HTMLInputElement).value)} onKeyDown={onKey}
            onBlur={() => commit(false)} />
          <button type="button" class="rem__x" aria-label="Clear reminder" title="Clear reminder" onMouseDown={(e) => e.preventDefault()} onClick={clear}>×</button>
        </span>
      ) : text ? (
        <span key="line" class="rem__line">
          <button ref={opener} type="button" class="rem__txt" onClick={start} title="Tap to edit your reminder" aria-label={`My reminder: ${text}. Edit`}>
            <span aria-hidden="true" class="rem__ico">💡</span><span class="rem__t">{text}</span>
          </button>
          <button type="button" class="rem__x" aria-label="Clear reminder" title="Clear reminder" onClick={clear}>×</button>
        </span>
      ) : (
        <button key="add" ref={opener} type="button" class="rem__add" onClick={start} title="Add a one-line reminder (visible without opening)">
          <span aria-hidden="true">💡</span><span>Add reminder</span>
        </button>
      )}
    </span>
  );
}
