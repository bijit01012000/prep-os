/** @jsxImportSource preact */
// Wraps an ORIGINAL server-rendered code block (CodeBlock.astro, Shiki + ★ comments). The user can keep their own
// version of the code ("My version", e.g. a better approach); the source code in the topic JSON is never changed.
// Same model as EditableMd: Original ⇄ My version toggle, Reset to original, "edited" chip, debounced autosave
// (key `e:<topicId>#b<learnIndex>`). My version is shown with a tiny token highlighter (no highlighter library).
// Enabled per subject with `editCode: true` in src/content/subjects.json.
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { editKey } from '../lib/progress';
import { useEntry } from './useEntry';

interface Props { topicId: string; part: string; code: string; lang?: string; label?: string; children?: any }

const KW = new Set(('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if '
  + 'implements import instanceof int interface long native new package private protected public return short static super switch synchronized this throw '
  + 'throws transient try void volatile while var let function of in yield async await def elif lambda pass None True False and or not is with as from '
  + 'global nonlocal raise del print null true false undefined typeof struct auto unsigned signed namespace using template typename include define '
  + 'func go defer chan map range type fn mut impl pub use match loop where self Self').split(' '));
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Minimal highlighter: comments, strings, numbers, keywords, Capitalised types. Output is escaped HTML. */
export function lightHighlight(code: string, lang = ''): string {
  const hashComments = /^(py|python|sh|bash|shell|ruby|rb|yaml|yml)$/i.test(lang);
  const re = new RegExp(
    String.raw`(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*` + (hashComments ? String.raw`|#[^\n]*` : '') + `)`
    + String.raw`|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|` + '`(?:\\\\.|[^`\\\\])*`?' + `)`
    + String.raw`|(\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?[lLfFdD]?\b)`
    + String.raw`|([A-Za-z_$][\w$]*)`, 'g');
  let out = '', last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const [t] = m;
    const cls = m[1] ? 'c' : m[2] ? 's' : m[3] ? 'n' : KW.has(t) ? 'k' : /^[A-Z][a-z0-9]/.test(t) ? 't' : '';
    out += cls ? `<span class="ec-${cls}">${esc(t)}</span>` : esc(t);
    last = m.index + t.length;
    if (!t.length) re.lastIndex++;
  }
  return out + esc(code.slice(last));
}

const same = (a: string, b: string) => a.replace(/\s+$/, '') === b.replace(/\s+$/, '');

export default function EditableCode({ topicId, part, code, lang = '', label, children }: Props) {
  const key = editKey(topicId, part);
  const { entry, save, saveNow, flush } = useEntry(key);
  const [editing, setEditing] = useState(false);
  const initial = useRef('');
  const ta = useRef<HTMLTextAreaElement>(null);
  const editBtn = useRef<HTMLButtonElement>(null);
  const mine = !!entry?.md;
  const showMine = mine && entry!.use && !editing;
  const html = useMemo(() => (showMine ? lightHighlight(entry!.md.replace(/\s+$/, ''), lang) : ''), [showMine, entry?.md, lang]);

  const grow = () => { const el = ta.current; if (!el) return; el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
  useLayoutEffect(() => { if (editing) { grow(); ta.current?.focus(); } }, [editing]);

  const startEdit = () => { initial.current = entry?.md || code; setEditing(true); };
  const finish = () => { flush(); setEditing(false); setTimeout(() => editBtn.current?.focus(), 0); };
  const onInput = (v: string) => { grow(); save(same(v, code) ? '' : v, true); }; // identical to the original → no "My version"
  const reset = () => {
    if (window.confirm('Reset to the original code? Your version of this code will be removed.')) { saveNow('', false); setEditing(false); }
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation(); // never trigger page shortcuts while typing code
    const el = e.currentTarget as HTMLTextAreaElement;
    if (e.key === 'Escape') { e.preventDefault(); finish(); return; }
    if (e.key === 'Tab' && !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      // execCommand keeps the native undo stack; fall back to setRangeText
      if (!document.execCommand?.('insertText', false, '    ')) { el.setRangeText('    ', el.selectionStart, el.selectionEnd, 'end'); onInput(el.value); }
    }
  };
  const id = `ec-${key.replace(/[^a-z0-9]/gi, '-')}`;
  return (
    <div class={`em ec${mine ? ' em--edited' : ''}`}>
      <div class="em__bar ec__bar">
        {mine && <span class="chip chip--added" title="You edited this code — the original is unchanged">edited</span>}
        {mine && !editing && (
          <div class="tc-seg em__seg" role="group" aria-label="Which code to show">
            <button type="button" class="tc-seg__btn" aria-pressed={!entry!.use} onClick={() => saveNow(entry!.md, false)}>Original</button>
            <button type="button" class="tc-seg__btn" aria-pressed={entry!.use} onClick={() => saveNow(entry!.md, true)}>My version</button>
          </div>
        )}
        <span class="em__spacer" />
        {!editing && <button ref={editBtn} type="button" class="em__btn" onClick={startEdit}>{mine ? 'Edit my version' : 'Edit code'}</button>}
        {mine && !editing && <button type="button" class="em__btn" onClick={reset}>Reset to original</button>}
      </div>
      {editing && (
        <div class="ec__edit">
          <label class="sr-only" for={id}>Edit your version of this code. Tab inserts 4 spaces, Escape finishes. The original stays unchanged.</label>
          <textarea ref={ta} id={id} class="ec__ta" wrap="off" spellcheck={false} autocapitalize="off" autoComplete="off" autocorrect="off"
            rows={Math.max(4, initial.current.split('\n').length + 1)} defaultValue={initial.current}
            onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)} onKeyDown={onKey} onKeyUp={(e) => e.stopPropagation()} />
          <div class="un__row">
            <span class="un__state">Your copy — the original is unchanged. Autosaves · Tab = 4 spaces · Esc = done.</span>
            <button type="button" class="btn btn--sm" onClick={finish}>Done</button>
          </div>
        </div>
      )}
      <div hidden={showMine || editing}>{children}</div>
      {showMine && (
        <figure class="codeblock ec__mine">
          <div class="codeblock__bar">
            <span class="codeblock__lang">{label || lang || 'code'} · <span class="ec__tag">My version</span></span>
            <span class="codeblock__btns"><button type="button" class="copy-btn" data-copy aria-label="Copy my version of the code">Copy</button></span>
          </div>
          <pre class="ec__pre" tabIndex={0}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
        </figure>
      )}
    </div>
  );
}
