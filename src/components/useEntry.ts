// Preact hook: a saved note/edit entry with debounced autosave and live updates (other tabs / sync).
import { useEffect, useRef, useState } from 'preact/hooks';
import { getEntry, setEntry, subscribe, type NoteEntry } from '../lib/progress';

export function useEntry(key: string, delay = 700) {
  const [entry, setE] = useState<NoteEntry | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const pending = useRef<{ md: string; use: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    setE(getEntry(key));
    setReady(true);
    const off = subscribe(() => { if (!pending.current) setE(getEntry(key)); });
    return () => { off(); flush(); };
  }, [key]);

  function flush() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    if (pending.current) {
      const p = pending.current;
      pending.current = null;
      setE(setEntry(key, p.md, p.use).notes[key]);
    }
  }
  /** Debounced autosave (typing). */
  function save(md: string, use = true) {
    pending.current = { md, use };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  }
  /** Immediate save (buttons). */
  function saveNow(md: string, use = true) {
    pending.current = { md, use };
    flush();
  }
  /** Drop a pending (not yet written) debounced save. */
  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = undefined;
    pending.current = null;
  }
  return { entry, ready, save, saveNow, flush, cancel };
}
