/** @jsxImportSource preact */
// "My notes" box (per topic or per question). Collapsed by default; autosaves (debounced) into the progress doc.
import { useState } from 'preact/hooks';
import { noteKey } from '../lib/progress';
import { renderUserMd } from '../lib/md-client';
import { useEntry } from './useEntry';

interface Props { topicId: string; qid?: string; label?: string }

let stateTimer: ReturnType<typeof setTimeout> | undefined;

export default function UserNotes({ topicId, qid, label = 'My notes' }: Props) {
  const key = noteKey(topicId, qid);
  const { entry, ready, save, flush } = useEntry(key);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [state, setState] = useState<'' | 'saving' | 'saved'>('');
  const has = !!entry?.md;

  const toggle = () => {
    const o = !open;
    setOpen(o);
    if (o) setEditing(!has);
    else flush();
  };
  // The textarea is UNCONTROLLED (defaultValue): re-renders never touch its value/caret while typing.
  const onInput = (v: string) => {
    setState('saving'); save(v);
    if (stateTimer) clearTimeout(stateTimer);
    stateTimer = setTimeout(() => setState('saved'), 800);
  };
  const id = `un-${key.replace(/[^a-z0-9]/gi, '-')}`;
  return (
    <div class={`un${open ? ' is-open' : ''}`}>
      <button type="button" class="un__head" aria-expanded={open} aria-controls={id} onClick={toggle}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" /><path d="M13.5 6.5l4 4" /></svg>
        <span>{label}</span>
        {has && <span class="chip chip--added" title="You have notes here">saved</span>}
      </button>
      {open && (
        <div class="un__body" id={id}>
          {editing ? (
            <>
              <label class="sr-only" for={`${id}-t`}>{label} (markdown)</label>
              <textarea id={`${id}-t`} class="un__ta" rows={5} defaultValue={entry?.md ?? ''} placeholder="Write your own notes… Markdown works (lists, **bold**, `code`)."
                onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} />
              <div class="un__row">
                <span class="un__state" aria-live="polite">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : 'Autosaves as you type'}</span>
                <button type="button" class="btn btn--sm" onClick={() => { flush(); setEditing(false); }}>Done</button>
              </div>
            </>
          ) : (
            <>
              {has ? <div class="prose un__view" dangerouslySetInnerHTML={{ __html: renderUserMd(entry!.md) }} /> : <p class="muted">No notes yet.</p>}
              <div class="un__row"><button type="button" class="btn btn--sm" onClick={() => setEditing(true)}>{has ? 'Edit' : 'Add a note'}</button></div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
