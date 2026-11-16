import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import './RagPipeline.css';

type PhaseId = 'ingest' | 'query';
type Stage = { id: string; title: string; short: string; wrong: string[]; metric: string; optional?: boolean };

const DOCS = [
  {
    id: 'refund-policy.md',
    text: 'Refunds. Customers can request a full refund within 30 days of delivery. Items must be unused and in their original packaging. After 30 days and up to 60 days, we offer store credit instead of a refund. Digital products are non-refundable once downloaded. To start a refund, open Orders, choose the item and click Request refund. Refunds go back to the original payment method within 5 to 7 business days.',
  },
  { id: 'shipping.md', text: 'Standard shipping takes 3 to 5 business days. Express shipping arrives the next business day if ordered before 2 pm. Shipping fees are not refundable unless the item arrived damaged.' },
  { id: 'warranty.pdf', text: 'All electronics carry a 1-year limited warranty covering manufacturing defects. Accidental damage and water damage are not covered. Warranty claims need the order number and a photo of the defect.' },
];
const RAW_SAMPLE = `<nav>Home | Help | Login</nav>\n<h1>Refunds</h1>\n<p>Customers can request a full refund within 30 days of delivery…</p>\n<footer>© 2025 Acme · Cookie settings</footer>`;

const INGEST: Stage[] = [
  { id: 'docs', title: 'Documents', short: 'Sources', wrong: ['Stale or duplicate versions of the same policy', 'Access control not captured → users retrieve docs they must not see', 'Important sources missing from the crawl'], metric: 'Corpus coverage & freshness (age of newest doc vs source of truth)' },
  { id: 'parse', title: 'Parse & clean', short: 'Parse', wrong: ['PDF tables flattened into word soup', 'Nav bars, footers, cookie banners left in the text', 'OCR errors on scanned docs; headings lost (no section context)'], metric: 'Parse error rate; manual spot-check of N random docs' },
  { id: 'chunk', title: 'Chunk', short: 'Chunk', wrong: ['Too small → a fact is split from its condition ("within 30 days" lands in another chunk)', 'Too large → embedding is diluted, fewer chunks fit the prompt, higher cost', 'Splitting mid-sentence or mid-table'], metric: 'Retrieval recall@k on an eval set, swept across chunk size / overlap' },
  { id: 'embed', title: 'Embed', short: 'Embed', wrong: ['Different embedding model at ingest vs query time → garbage similarity', 'Text beyond the model\'s max tokens silently truncated', 'Model upgraded without re-embedding the corpus'], metric: 'recall@k; embedding cost & throughput' },
  { id: 'index', title: 'Vector store + keyword index', short: 'Index', wrong: ['No metadata (source, section, date, ACL) → cannot filter or cite', 'ANN parameters too aggressive (e.g. HNSW ef too low) → true neighbours missed', 'No BM25 index → exact tokens like SKUs or error codes are missed'], metric: 'ANN recall vs brute force; index freshness lag' },
];

const QUERY: Stage[] = [
  { id: 'question', title: 'User question', short: 'Question', wrong: ['Ambiguous or multi-part question', 'Prompt injection in the question ("ignore your rules…")'], metric: 'Share of queries by intent; % out-of-scope' },
  { id: 'rewrite', title: 'Query rewrite', short: 'Rewrite', optional: true, wrong: ['Rewrite drifts from the user\'s intent', 'Adds an LLM call (latency + cost)'], metric: 'recall@k with vs without rewrite; added p95 latency' },
  { id: 'qembed', title: 'Embed query', short: 'Embed', wrong: ['Not the same model / normalisation as the corpus'], metric: 'Embedding p95 latency' },
  { id: 'retrieve', title: 'Hybrid retrieve (vector + BM25)', short: 'Retrieve', wrong: ['Vector-only misses exact terms; BM25-only misses synonyms ("money back" ≠ "refund")', 'k too small → the answer chunk never reaches the reranker', 'Score scales differ → naive score addition; use Reciprocal Rank Fusion'], metric: 'recall@k (k ≈ 20–50) — the ceiling for everything downstream' },
  { id: 'rerank', title: 'Rerank (cross-encoder)', short: 'Rerank', wrong: ['Adds 50–300 ms per query', 'Reranking too few candidates cannot fix poor recall'], metric: 'nDCG@k / MRR; rerank latency' },
  { id: 'topk', title: 'Top-k context + threshold', short: 'Top-k', wrong: ['Too many chunks → "lost in the middle", higher cost', 'Too few → missing facts', 'No relevance threshold → irrelevant context gets forced into an answer'], metric: 'Context precision / context recall' },
  { id: 'prompt', title: 'Prompt assembly', short: 'Prompt', wrong: ['No instruction to cite or to say "I don\'t know"', 'Instructions inside retrieved docs treated as commands (indirect injection)', 'Context exceeds the token budget'], metric: 'Prompt tokens per query; injection test pass rate' },
  { id: 'llm', title: 'LLM', short: 'LLM', wrong: ['Hallucinates beyond the context', 'Ignores context in favour of training data'], metric: 'Faithfulness / groundedness; p95 latency; cost per query' },
  { id: 'answer', title: 'Grounded answer + citations', short: 'Answer', wrong: ['Citations that do not support the sentence they follow', 'Should have escalated but answered'], metric: 'Citation accuracy, answer relevance, thumbs-up rate, escalation rate' },
];

type Hit = { id: string; text: string; v: number; bm: number; rr: number };
const IN_SCOPE = {
  q: 'Can I get my money back after 45 days?',
  rewritten: 'refund eligibility 45 days after delivery store credit policy',
  hits: [
    { id: 'refund-policy.md#2', text: 'After 30 days and up to 60 days, we offer store credit instead of a refund.', v: 0.86, bm: 6.9, rr: 0.95 },
    { id: 'refund-policy.md#1', text: 'Customers can request a full refund within 30 days of delivery.', v: 0.82, bm: 7.4, rr: 0.9 },
    { id: 'refund-policy.md#4', text: 'Refunds go back to the original payment method within 5 to 7 business days.', v: 0.71, bm: 4.2, rr: 0.41 },
    { id: 'shipping.md#3', text: 'Shipping fees are not refundable unless the item arrived damaged.', v: 0.55, bm: 3.1, rr: 0.18 },
    { id: 'warranty.pdf#1', text: 'All electronics carry a 1-year limited warranty…', v: 0.47, bm: 0.0, rr: 0.05 },
  ] as Hit[],
  hitsNoRewrite: [
    { id: 'refund-policy.md#4', text: 'Refunds go back to the original payment method within 5 to 7 business days.', v: 0.74, bm: 2.2, rr: 0.41 },
    { id: 'refund-policy.md#1', text: 'Customers can request a full refund within 30 days of delivery.', v: 0.72, bm: 0.0, rr: 0.9 },
    { id: 'shipping.md#3', text: 'Shipping fees are not refundable unless the item arrived damaged.', v: 0.51, bm: 1.4, rr: 0.18 },
    { id: 'refund-policy.md#2', text: 'After 30 days and up to 60 days, we offer store credit instead of a refund.', v: 0.66, bm: 0.0, rr: 0.95 },
    { id: 'warranty.pdf#1', text: 'All electronics carry a 1-year limited warranty…', v: 0.42, bm: 0.0, rr: 0.05 },
  ] as Hit[],
};
const OUT_SCOPE = {
  q: 'What is the CEO\'s salary?',
  rewritten: 'chief executive officer compensation salary',
  hits: [
    { id: 'warranty.pdf#3', text: 'Warranty claims need the order number and a photo of the defect.', v: 0.21, bm: 0.0, rr: 0.03 },
    { id: 'shipping.md#1', text: 'Standard shipping takes 3 to 5 business days.', v: 0.18, bm: 0.0, rr: 0.02 },
    { id: 'refund-policy.md#3', text: 'Digital products are non-refundable once downloaded.', v: 0.16, bm: 0.0, rr: 0.02 },
  ] as Hit[],
};
const THRESHOLD = 0.3;
const TOPK = 2;
const RRF_K = 60;

function rrf(hits: Hit[]) {
  const byV = hits.slice().sort((a, b) => b.v - a.v).map((h) => h.id);
  const byB = hits.filter((h) => h.bm > 0).sort((a, b) => b.bm - a.bm).map((h) => h.id);
  return hits
    .map((h) => {
      const rv = byV.indexOf(h.id) + 1;
      const rb = byB.indexOf(h.id) + 1;
      const score = 1 / (RRF_K + rv) + (rb ? 1 / (RRF_K + rb) : 0);
      return { ...h, rv, rb, fused: score };
    })
    .sort((a, b) => b.fused - a.fused);
}

function fakeVec(seed: string): string {
  let h = 2166136261;
  const out: string[] = [];
  for (let i = 0; i < 5; i++) {
    for (const ch of seed + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    out.push((((h >>> 0) % 2000) / 1000 - 1).toFixed(2));
  }
  return `[${out.join(', ')}, … 1536 dims]`;
}

function chunkWords(words: string[], size: number, overlap: number) {
  const step = Math.max(1, size - overlap);
  const chunks: { start: number; end: number }[] = [];
  for (let s = 0; s < words.length; s += step) {
    const e = Math.min(words.length, s + size);
    chunks.push({ start: s, end: e });
    if (e >= words.length) break;
  }
  return chunks;
}

const T = '︎';

export default function RagPipeline() {
  const [phase, setPhase] = useState<PhaseId>('ingest');
  const [useRewrite, setUseRewrite] = useState(true);
  const [scope, setScope] = useState<'in' | 'out'>('in');
  const [size, setSize] = useState(30);
  const [overlap, setOverlap] = useState(6);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  const stages = useMemo(() => (phase === 'ingest' ? INGEST : QUERY.filter((s) => useRewrite || s.id !== 'rewrite')), [phase, useRewrite]);
  const count = stages.length;
  useEffect(() => { setI((v) => Math.min(v, count - 1)); }, [count]);
  useEffect(() => {
    if (!playing) return;
    if (i >= count - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(count - 1, v + 1)), 2600 / speed);
    return () => clearTimeout(t);
  }, [playing, i, count, speed]);

  const stage = stages[Math.min(i, count - 1)];
  const words = useMemo(() => DOCS[0].text.split(/\s+/), []);
  const ov = Math.min(overlap, size - 5);
  const chunks = useMemo(() => chunkWords(words, size, ov), [words, size, ov]);

  const sc = scope === 'in' ? IN_SCOPE : OUT_SCOPE;
  const hits = scope === 'in' ? (useRewrite ? IN_SCOPE.hits : IN_SCOPE.hitsNoRewrite) : OUT_SCOPE.hits;
  const fused = useMemo(() => rrf(hits), [hits]);
  const reranked = useMemo(() => fused.slice().sort((a, b) => b.rr - a.rr), [fused]);
  const ctx = reranked.filter((h) => h.rr >= THRESHOLD).slice(0, TOPK);
  const noContext = ctx.length === 0;

  const selectPhase = (p: PhaseId) => { setPhase(p); setI(0); setPlaying(false); };
  const prev = () => { setPlaying(false); setI((v) => Math.max(0, v - 1)); };
  const next = () => { setPlaying(false); setI((v) => Math.min(count - 1, v + 1)); };
  const toggle = () => { if (playing) setPlaying(false); else { if (i >= count - 1) setI(0); setPlaying(true); } };
  const reset = () => { setPlaying(false); setI(0); };
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
  };

  const qText = useRewrite ? sc.rewritten : sc.q;

  const data: Record<string, ComponentChildren> = {
    docs: (
      <ul class="rag-pipeline-doclist">
        {DOCS.map((d) => <li key={d.id}><code>{d.id}</code> <span>{d.text.split(/\s+/).length} words</span></li>)}
      </ul>
    ),
    parse: (
      <div class="rag-pipeline-twocol">
        <div><div class="lbl">raw HTML</div><pre>{RAW_SAMPLE}</pre></div>
        <div><div class="lbl">clean text + metadata</div><pre>{`{ "source": "refund-policy.md",\n  "section": "Refunds",\n  "text": "Customers can request a full refund within 30 days of delivery…" }`}</pre></div>
      </div>
    ),
    chunk: (
      <div class="rag-pipeline-chunker">
        <div class="rag-pipeline-sliders">
          <label>Chunk size: <b>{size} words</b>
            <input type="range" min={10} max={70} value={size} onInput={(e) => setSize(Number((e.currentTarget as HTMLInputElement).value))} />
          </label>
          <label>Overlap: <b>{ov} words</b>
            <input type="range" min={0} max={30} value={overlap} onInput={(e) => setOverlap(Number((e.currentTarget as HTMLInputElement).value))} />
          </label>
        </div>
        <p class="rag-pipeline-muted">{words.length} words → <b>{chunks.length} chunks</b>. Highlighted words are repeated from the previous chunk (overlap keeps facts and their conditions together).</p>
        <ol class="rag-pipeline-chunks">
          {chunks.map((c, k) => {
            const prevEnd = k > 0 ? chunks[k - 1].end : 0;
            return (
              <li key={k} style={{ '--hue': String((k * 67) % 360) } as any}>
                <span class="tag">#{k + 1} · w{c.start + 1}–{c.end}</span>
                {words.slice(c.start, c.end).map((w, j) => {
                  const idx = c.start + j;
                  return <span key={j} class={k > 0 && idx < prevEnd ? 'ov' : ''}>{w} </span>;
                })}
              </li>
            );
          })}
        </ol>
      </div>
    ),
    embed: (
      <pre>{chunks.slice(0, 3).map((c, k) => `chunk #${k + 1} → ${fakeVec(String(c.start))}`).join('\n')}{chunks.length > 3 ? `\n… ${chunks.length - 3} more` : ''}</pre>
    ),
    index: (
      <div class="rag-pipeline-twocol">
        <div><div class="lbl">vector store (ANN, e.g. HNSW)</div><pre>{`id: refund-policy.md#1\nvec: ${fakeVec('0')}\nmeta: {section: "Refunds", acl: "public", updated: "2025-03-02"}`}</pre></div>
        <div><div class="lbl">keyword index (BM25, inverted)</div><pre>{`"refund"  → #1, #2, #4, shipping#3\n"30"      → #1, #2\n"credit"  → #2\n"warranty"→ warranty#1, #2, #3`}</pre></div>
      </div>
    ),
    question: (
      <div class="rag-pipeline-qpick">
        <div class="seg" role="radiogroup" aria-label="Question">
          <button type="button" role="radio" aria-checked={scope === 'in'} class={scope === 'in' ? 'is-on' : ''} onClick={() => setScope('in')}>Answerable</button>
          <button type="button" role="radio" aria-checked={scope === 'out'} class={scope === 'out' ? 'is-on' : ''} onClick={() => setScope('out')}>Not in the docs</button>
        </div>
        <blockquote>"{sc.q}"</blockquote>
      </div>
    ),
    rewrite: (
      <pre>{`original : ${sc.q}\nrewritten: ${sc.rewritten}\n// expands "money back" → "refund", adds domain terms for BM25`}</pre>
    ),
    qembed: <pre>{`embed("${qText}")\n→ ${fakeVec(qText)}`}</pre>,
    retrieve: (
      <div class="rag-pipeline-tablewrap">
        <table class="rag-pipeline-table">
          <thead><tr><th>chunk</th><th>cosine</th><th>vec rank</th><th>BM25</th><th>bm rank</th><th>RRF</th></tr></thead>
          <tbody>
            {fused.map((h) => (
              <tr key={h.id}>
                <td><code>{h.id}</code></td><td>{h.v.toFixed(2)}</td><td>{h.rv}</td>
                <td>{h.bm ? h.bm.toFixed(1) : '—'}</td><td>{h.rb || '—'}</td><td>{h.fused.toFixed(4)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p class="rag-pipeline-muted">RRF score = Σ 1 / ({RRF_K} + rank) across both lists — no need to normalise cosine vs BM25 scales.{!useRewrite && scope === 'in' ? ' Without rewrite, BM25 cannot match "money back" to "refund", so the key chunk #2 ranks low.' : ''}</p>
      </div>
    ),
    rerank: (
      <div class="rag-pipeline-tablewrap">
        <table class="rag-pipeline-table">
          <thead><tr><th>#</th><th>chunk</th><th>cross-encoder</th></tr></thead>
          <tbody>
            {reranked.map((h, k) => (
              <tr key={h.id} class={h.rr >= THRESHOLD ? 'is-good' : 'is-low'}>
                <td>{k + 1}</td><td><code>{h.id}</code></td><td>{h.rr.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p class="rag-pipeline-muted">The cross-encoder reads (question, chunk) together — slower but far more precise than cosine.</p>
      </div>
    ),
    topk: noContext ? (
      <p class="rag-pipeline-warn">No chunk scores ≥ {THRESHOLD} → context is empty. The pipeline must NOT ask the LLM to improvise.</p>
    ) : (
      <ol class="rag-pipeline-ctx">{ctx.map((h, k) => <li key={h.id}><b>[{k + 1}]</b> <code>{h.id}</code> — {h.text}</li>)}</ol>
    ),
    prompt: (
      <pre>{`SYSTEM: Answer ONLY from the context. Cite sources as [n].\nIf the context does not contain the answer, say you don't know.\n\nCONTEXT:\n${noContext ? '(none above threshold)' : ctx.map((h, k) => `[${k + 1}] (${h.id}) ${h.text}`).join('\n')}\n\nQUESTION: ${sc.q}`}</pre>
    ),
    llm: <pre>{noContext ? '// Router short-circuits: empty context → skip generation (or ask LLM with refusal rule)' : `model.generate(prompt, temperature=0)\n→ streams tokens… (${ctx.length} context chunks, ~${180 + ctx.length * 40} prompt tokens)`}</pre>,
    answer: noContext ? (
      <div class="rag-pipeline-answer is-idk">
        <p>"I don't know — the help-center documents don't cover that. I've passed your question to a human agent."</p>
        <p class="rag-pipeline-muted">Escalate / fallback path: log the gap so content owners can add docs.</p>
      </div>
    ) : (
      <div class="rag-pipeline-answer">
        <p>"Not a cash refund — full refunds are only available within 30 days of delivery <sup>[2]</sup>. At 45 days you're still eligible for <b>store credit</b>, offered from day 31 up to day 60 <sup>[1]</sup>."</p>
        <p class="rag-pipeline-muted">Every sentence maps to a cited chunk → faithfulness can be checked automatically.</p>
      </div>
    ),
  };

  return (
    <div class="rag-pipeline" onKeyDown={onKey}>
      <div class="rag-pipeline-top">
        <div class="seg" role="tablist" aria-label="Pipeline phase">
          <button type="button" role="tab" aria-selected={phase === 'ingest'} class={phase === 'ingest' ? 'is-on' : ''} onClick={() => selectPhase('ingest')}>1 · Ingestion (offline)</button>
          <button type="button" role="tab" aria-selected={phase === 'query'} class={phase === 'query' ? 'is-on' : ''} onClick={() => selectPhase('query')}>2 · Query (online)</button>
        </div>
        {phase === 'query' && (
          <label class="rag-pipeline-check">
            <input type="checkbox" checked={useRewrite} onChange={(e) => setUseRewrite((e.currentTarget as HTMLInputElement).checked)} />
            Query rewrite
          </label>
        )}
      </div>

      <ol class="rag-pipeline-flow" aria-label="Pipeline stages">
        {stages.map((s, k) => {
          const branch = s.id === 'answer' && noContext;
          return (
            <li key={s.id} class={`${k === i ? 'is-current' : k < i ? 'is-done' : ''}`}>
              <button type="button" aria-current={k === i ? 'step' : undefined} onClick={() => { setPlaying(false); setI(k); }} class={branch ? 'is-branch' : ''}>
                <span class="n">{k + 1}</span>
                <span class="t">{branch ? 'I don\'t know / escalate' : s.short}</span>
              </button>
              {k < stages.length - 1 && <span class="arrow" aria-hidden="true">→</span>}
            </li>
          );
        })}
      </ol>

      <div class="rag-pipeline-narration" aria-live="polite">
        <b>{stage.title}{stage.id === 'answer' && noContext ? ' → fallback' : ''}.</b>{' '}
        {narrate(stage.id, { noContext, useRewrite, chunks: chunks.length, topk: ctx.length })}
      </div>

      <div class="rag-pipeline-detail">
        <section class="rag-pipeline-data" aria-label="Data at this stage">
          <h4>Data at this stage</h4>
          {data[stage.id]}
        </section>
        <section class="rag-pipeline-risk" aria-label="What can go wrong">
          <h4>What can go wrong</h4>
          <ul>{stage.wrong.map((w) => <li key={w}>{w}</li>)}</ul>
          <h4>Metric to watch</h4>
          <p class="rag-pipeline-metric">{stage.metric}</p>
        </section>
      </div>

      <div class="rag-pipeline-controls" role="group" aria-label="Animation controls">
        <button type="button" onClick={prev} disabled={i === 0} aria-label="Previous stage">◀{T}</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : `▶${T} Play`}</button>
        <button type="button" onClick={next} disabled={i >= count - 1} aria-label="Next stage">▶{T}</button>
        <button type="button" onClick={reset}>↺ Reset</button>
        <label class="speed">Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option>
          </select>
        </label>
        <span class="count">Stage {i + 1}/{count}</span>
      </div>
    </div>
  );
}

function narrate(id: string, s: { noContext: boolean; useRewrite: boolean; chunks: number; topk: number }): string {
  switch (id) {
    case 'docs': return 'Collect the source documents with their metadata (owner, date, access rules). Ingestion runs offline, on a schedule or on change events.';
    case 'parse': return 'Extract text from HTML/PDF, drop boilerplate, keep structure (headings, tables) and metadata so chunks can be filtered and cited later.';
    case 'chunk': return `Split into retrievable units. Current settings produce ${s.chunks} chunks from the refund policy — drag the sliders to see the trade-off.`;
    case 'embed': return 'Each chunk becomes a dense vector; semantically similar text lands close together. The SAME model must embed queries later.';
    case 'index': return 'Vectors go into an ANN index; the same chunks also go into a BM25 keyword index for exact-term matches. Metadata travels with both.';
    case 'question': return 'The online path starts. Toggle between a question the docs can answer and one they cannot.';
    case 'rewrite': return 'An LLM (or rules) rewrites the question into a retrieval-friendly query: expands synonyms, resolves pronouns from chat history.';
    case 'qembed': return `Embed ${s.useRewrite ? 'the rewritten' : 'the raw'} query with the same model used at ingestion.`;
    case 'retrieve': return 'Run vector search and BM25 in parallel, then fuse with Reciprocal Rank Fusion. Recall here caps the quality of everything after.';
    case 'rerank': return 'A cross-encoder rescores the fused candidates; we keep only those above a relevance threshold.';
    case 'topk': return s.noContext ? 'Nothing clears the threshold — a "no good context" signal.' : `Keep the top ${s.topk} chunks; more is not better (cost, lost-in-the-middle).`;
    case 'prompt': return 'Assemble system rules + numbered context + question. The rules demand citations and permit "I don\'t know".';
    case 'llm': return s.noContext ? 'With empty context the router skips generation — the cheapest hallucination prevention.' : 'The LLM generates an answer constrained to the context.';
    case 'answer': return s.noContext ? 'Answer honestly "I don\'t know" and escalate to a human; log the content gap.' : 'Grounded answer with citations the user (and an evaluator) can verify.';
    default: return '';
  }
}
