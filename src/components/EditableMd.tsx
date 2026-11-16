/** @jsxImportSource preact */
// Wraps an ORIGINAL (server-rendered) answer. The user can edit a copy ("My version"); the source text is never changed.
// Original ⇄ My version toggle, reset to original, small "edited" badge, debounced autosave.
import { useRef, useState } from 'preact/hooks';
import { editKey } from '../lib/progress';
import { renderUserMd } from '../lib/md-client';
import { useEntry } from './useEntry';

interface Props { topicId: string; part: string; md: string; children?: any }

export default function EditableMd({ topicId, part, md, children }: Props) {
  const key = editKey(topicId, part);
  const { entry, ready, save, saveNow, flush } = useEntry(key);
  const [editing, setEditing] = useState(false);
  const initial = useRef('');
  const mine = !!entry?.md;
  const showMine = mine && entry!.use && !editing;

  const startEdit = () => { initial.current = entry?.md || md; setEditing(true); };
  // Uncontrolled textarea (defaultValue): typing never re-renders/reset the field.
  const onInput = (v: string) => {
    save(v.trim() === md.trim() ? '' : v, true); // identical to the original → no "My version"
  };
  const reset = () => {
    if (window.confirm('Reset to the original text? Your edited version will be removed.')) { saveNow('', false); setEditing(false); }
  };
  return (
    <div class={`em${mine ? ' em--edited' : ''}`}>
      <div class="em__bar">
        {mine && <span class="chip chip--added" title="You edited this answer — the original is unchanged">edited</span>}
        {mine && !editing && (
          <div class="tc-seg em__seg" role="group" aria-label="Which version to show">
            <button type="button" class="tc-seg__btn" aria-pressed={!entry!.use} onClick={() => saveNow(entry!.md, false)}>Original</button>
            <button type="button" class="tc-seg__btn" aria-pressed={entry!.use} onClick={() => saveNow(entry!.md, true)}>My version</button>
          </div>
        )}
        <span class="em__spacer" />
        {!editing && <button type="button" class="em__btn" onClick={startEdit}>{mine ? 'Edit my version' : 'Edit'}</button>}
        {mine && !editing && <button type="button" class="em__btn" onClick={reset}>Reset to original</button>}
      </div>
      {editing && (
        <div class="em__edit">
          <label class="sr-only" for={`em-${key}`}>Edit your version (markdown). The original stays unchanged.</label>
          <textarea id={`em-${key}`} class="un__ta" rows={Math.min(18, Math.max(6, initial.current.split('\n').length + 1))} defaultValue={initial.current}
            onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} />
          <div class="un__row">
            <span class="un__state">Editing your copy — the original is unchanged. Autosaves.</span>
            <button type="button" class="btn btn--sm" onClick={() => { flush(); setEditing(false); }}>Done</button>
          </div>
        </div>
      )}
      <div hidden={showMine || editing}>{children}</div>
      {showMine && <div class="prose em__mine" dangerouslySetInnerHTML={{ __html: renderUserMd(entry!.md) }} />}
    </div>
  );
}
