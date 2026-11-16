/** @jsxImportSource preact */
// Behavioural STAR answer with an editable copy of each part (S/T/A/R/one-liner). Original text is never modified.
import { useEffect, useRef, useState } from 'preact/hooks';
import StarToggle from './islands/StarToggle';
import { editKey, getEntry, setEntry, subscribe, load } from '../lib/progress';

const PARTS = [['situation', 'Situation'], ['task', 'Task'], ['action', 'Action'], ['result', 'Result'], ['oneLiner', 'One-liner']] as const;
type Orig = Record<string, string | undefined>;
interface Props { topicId: string; part: string; orig: Orig; caption?: string }

export default function EditableStar({ topicId, part, orig }: Props) {
  const k = (f: string) => editKey(topicId, `${part}:${f}`);
  const [, bump] = useState(0);
  const [editing, setEditing] = useState(false);
  const draft = useRef<Orig>({});
  const [shown, setShown] = useState<readonly (readonly [string, string])[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const dirty = useRef<Set<string>>(new Set());

  useEffect(() => { load(); bump((n) => n + 1); return subscribe(() => { if (!dirty.current.size) bump((n) => n + 1); }); }, []);

  const entries = PARTS.map(([f]) => [f, getEntry(k(f))] as const);
  const mineFields = entries.filter(([, e]) => e?.md);
  const mine = mineFields.length > 0;
  const use = mine && mineFields.some(([, e]) => e!.use);
  const eff = (f: string): string | undefined => { const e = getEntry(k(f)); return use && e?.md ? e.md : orig[f]; };
  const effective: Orig = Object.fromEntries(PARTS.map(([f]) => [f, eff(f)]));

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    for (const f of dirty.current) {
      const v = draft.current[f] ?? '';
      setEntry(k(f), v.trim() === (orig[f] ?? '').trim() ? '' : v, true);
    }
    dirty.current.clear();
    bump((n) => n + 1);
  };
  const setUse = (u: boolean) => { mineFields.forEach(([f, e]) => setEntry(k(f), e!.md, u)); bump((n) => n + 1); };
  const reset = () => {
    if (window.confirm('Reset all parts to the original text? Your edited version will be removed.')) { mineFields.forEach(([f]) => setEntry(k(f), '', false)); bump((n) => n + 1); }
  };
  const startEdit = () => {
    draft.current = Object.fromEntries(PARTS.map(([f]) => [f, eff(f) ?? orig[f] ?? '']));
    setShown(PARTS.filter(([f]) => f !== 'oneLiner' || orig.oneLiner !== undefined || !!getEntry(k(f))?.md)); // fixed for the whole edit session
    setEditing(true);
  };
  // Uncontrolled textareas (defaultValue): typing never re-renders/reset a field; stable keys keep identity.
  const onInput = (f: string, v: string) => {
    draft.current[f] = v;
    dirty.current.add(f);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };

  return (
    <div class={`em${mine ? ' em--edited' : ''}`}>
      <div class="em__bar">
        {mine && <span class="chip chip--added" title="You edited parts of this answer — the original is unchanged">edited</span>}
        {mine && !editing && (
          <div class="tc-seg em__seg" role="group" aria-label="Which version to show">
            <button type="button" class="tc-seg__btn" aria-pressed={!use} onClick={() => setUse(false)}>Original</button>
            <button type="button" class="tc-seg__btn" aria-pressed={use} onClick={() => setUse(true)}>My version</button>
          </div>
        )}
        <span class="em__spacer" />
        {!editing && <button type="button" class="em__btn" onClick={startEdit}>{mine ? 'Edit my version' : 'Edit S·T·A·R'}</button>}
        {mine && !editing && <button type="button" class="em__btn" onClick={reset}>Reset to original</button>}
      </div>
      {editing ? (
        <div class="em__edit em__star">
          {shown.map(([f, label]) => (
            <div key={f}>
              <label class="em__lbl" for={`st-${part}-${f}`}>{label}</label>
              <textarea id={`st-${part}-${f}`} class="un__ta" rows={4} defaultValue={draft.current[f] ?? ''} onInput={(e) => onInput(f, (e.target as HTMLTextAreaElement).value)} />
            </div>
          ))}
          <div class="un__row">
            <span class="un__state">Editing your copy — the original is unchanged. Autosaves.</span>
            <button type="button" class="btn btn--sm" onClick={() => { flush(); setEditing(false); }}>Done</button>
          </div>
        </div>
      ) : (
        <StarToggle {...(effective as any)} />
      )}
    </div>
  );
}
