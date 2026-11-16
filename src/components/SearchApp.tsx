/** @jsxImportSource preact */
// Two-tier search: the small global index (titles, groups, questions) loads first; per-subject
// full-text chunks (sections, answers, revise bullets) load lazily — when a subject filter is chosen,
// when the global index finds few hits, or when the user asks for full text.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { load, subscribe } from '../lib/progress';

interface Global { s: [string, string][]; t: [string, number, string, string, string][]; q: [string, number, string][] }
type Chunk = [string, string, string, string][];
interface Item { k: string; t: string; c: string; u: string; s: string; tid?: string }

const KIND: Record<string, string> = { topic: 'Topic', question: 'Question', section: 'Section', answer: 'Answer', revise: 'Revision note', summary: 'Topic summary' };
const WEIGHT: Record<string, number> = { topic: 4, question: 2.5, section: 2, summary: 1.5, answer: 1.2, revise: 1 };
const AUTO_FULLTEXT_BELOW = 8;

function highlight(text: string, terms: string[]) {
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) => (i % 2 ? <mark>{part}</mark> : part));
}

export default function SearchApp({ indexUrl, chunkBase }: { indexUrl: string; chunkBase: string }) {
  const [g, setG] = useState<Global | null>(null);
  const [chunks, setChunks] = useState<Record<string, Item[]>>({});
  const [loading, setLoading] = useState<string[]>([]);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const [subj, setSubj] = useState('');
  const [full, setFull] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  useEffect(() => {
    const read = () => setDone(new Set(Object.entries(load().topics).filter(([, t]) => t.status === 'done').map(([id]) => id)));
    read();
    return subscribe(read);
  }, []);
  const pending = useRef(new Set<string>());

  useEffect(() => {
    try {
      const p = new URLSearchParams(location.search);
      if (p.get('q')) setQ(p.get('q')!);
      if (p.get('s')) setSubj(p.get('s')!);
    } catch { /* ignore */ }
    fetch(indexUrl).then((r) => r.json()).then(setG).catch(() => setErr(true));
    input.current?.focus();
  }, []);

  const labelOf = (id: string) => g?.s.find((s) => s[0] === id)?.[1] ?? id;
  const loadChunk = (id: string) => {
    if (chunks[id] || pending.current.has(id)) return;
    pending.current.add(id);
    setLoading((l) => [...l, id]);
    fetch(`${chunkBase}${id}.json`)
      .then((r) => r.json())
      .then((rows: Chunk) => setChunks((c) => ({ ...c, [id]: rows.map(([k, t, c2, u]) => ({ k, t, c: c2, u, s: labelOf(id) })) })))
      .catch(() => { /* chunk missing: ignore */ })
      .finally(() => { pending.current.delete(id); setLoading((l) => l.filter((x) => x !== id)); });
  };

  // Global items (cheap)
  const globalItems = useMemo<(Item & { sid: string })[]>(() => {
    if (!g) return [];
    const topics = g.t.map(([t, si, grp, u, tid]) => ({ k: 'topic', t, c: grp, u, s: g.s[si]?.[1] ?? '', sid: g.s[si]?.[0] ?? '', tid }));
    const qs = g.q.map(([t, ti, a]) => {
      const tp = topics[ti];
      return { k: 'question', t, c: tp?.t ?? '', u: a ? `${tp?.u}#${a}` : tp?.u ?? '', s: tp?.s ?? '', sid: tp?.sid ?? '' };
    });
    return [...topics, ...qs];
  }, [g]);

  const terms = q.toLowerCase().split(/\s+/).filter((t) => t.length > 1 || /\d/.test(t));
  const score = (it: Item) => {
    const T = it.t.toLowerCase(), C = it.c.toLowerCase();
    let sc = 0;
    for (const term of terms) {
      if (T.includes(term)) sc += 3 + (T.startsWith(term) ? 1 : 0);
      else if (C.includes(term)) sc += 1;
      else return 0;
    }
    return sc * (WEIGHT[it.k] ?? 1);
  };

  const globalHits = useMemo(
    () => (terms.length ? globalItems.filter((it) => !subj || it.sid === subj).map((it) => ({ it, sc: score(it) })).filter((x) => x.sc > 0) : []),
    [globalItems, q, subj],
  );

  // Decide which chunks are needed (keep downloads targeted):
  //  - subject filter → that subject's chunk
  //  - "Full text" on → every chunk
  //  - few global hits → only the chunks of subjects that already matched (top 3)
  //  - no global hits (query ≥ 4 chars) → all chunks (fetched once, cached for the session)
  const hitSubjects = useMemo(() => {
    const count = new Map<string, number>();
    globalHits.forEach(({ it }) => count.set(it.sid, (count.get(it.sid) ?? 0) + it.sc));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id]) => id);
  }, [globalHits]);
  const needIds: string[] = !g || !terms.length ? []
    : subj ? [subj]
    : full ? g.s.map((x) => x[0])
    : q.trim().length >= 3 && globalHits.length > 0 && globalHits.length < AUTO_FULLTEXT_BELOW ? hitSubjects
    : q.trim().length >= 4 && globalHits.length === 0 ? g.s.map((x) => x[0]) // nothing in titles → full text everywhere (cached)
    : [];
  const wantChunks = needIds.length > 0;
  const needKey = needIds.join(',');
  useEffect(() => { needIds.forEach(loadChunk); }, [needKey]);

  const results = useMemo(() => {
    if (!terms.length) return [];
    const ids = needIds;
    const chunkHits = ids.flatMap((id) => (chunks[id] ?? []).map((it) => ({ it, sc: score(it) })).filter((x) => x.sc > 0));
    const seen = new Set<string>();
    return [...globalHits, ...chunkHits]
      .sort((a, b) => b.sc - a.sc)
      .filter(({ it }) => { const key = it.k + it.u + it.t; if (seen.has(key)) return false; seen.add(key); return true; })
      .slice(0, 80);
  }, [globalHits, chunks, needKey, q, subj]);

  const status = err ? 'Could not load the search index.'
    : !g ? 'Loading index…'
    : !terms.length ? `${g.t.length} topics · ${g.q.length} questions${subj ? ` in ${labelOf(subj)}` : ''}`
    : `${results.length}${results.length === 80 ? '+' : ''} result${results.length === 1 ? '' : 's'}${loading.length ? ' · searching full text…' : wantChunks ? ' · incl. full text' : ''}`;

  return (
    <div>
      <div class="search-box" role="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <label for="q" class="sr-only">Search topics, questions and revision notes</label>
        <input id="q" ref={input} type="search" placeholder="Search topics, questions, notes…" value={q} autocomplete="off"
          onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
      </div>
      <div class="search-filters">
        <label class="sr-only" for="search-subj">Subject</label>
        <select id="search-subj" class="search-select" value={subj} onChange={(e) => setSubj((e.target as HTMLSelectElement).value)}>
          <option value="">All subjects</option>
          {g?.s.map(([id, label]) => <option value={id}>{label}</option>)}
        </select>
        {!subj && (
          <button type="button" class="btn btn--sm" aria-pressed={full} onClick={() => setFull(!full)}>Full text</button>
        )}
        <span class="muted" aria-live="polite" style="font-size:14px">{status}</span>
        {g && terms.length > 0 && !subj && !full && results.length < AUTO_FULLTEXT_BELOW && (
          <button type="button" class="btn btn--sm btn--ghost" onClick={() => setFull(true)}>Search full text in all subjects</button>
        )}
      </div>
      <ul class="results">
        {results.map(({ it }) => (
          <li><a class="result" href={it.u}>
            <span class="result__kind">{KIND[it.k] ?? it.k} · {it.s}{it.tid && done.has(it.tid) ? <span class="result__done" aria-label="Done"> · ✓ Done</span> : null}</span>
            <div class="result__title">{highlight(it.t, terms)}</div>
            {it.c && <div class="result__ctx">{highlight(it.c.length > 160 ? it.c.slice(0, 160) + '…' : it.c, terms)}</div>}
          </a></li>
        ))}
      </ul>
    </div>
  );
}
