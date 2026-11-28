// PrepOS Bot — cheap lexical retrieval over the site's own search index (pure scoring + ASSETS loaders).
// Index format (src/lib/search.ts):
//   /search/<subject>.json → [[kind, title, context, url]]   kind: summary | section | answer | revise
//   /search-index.json     → { s:[[id,label]], t:[[title, sIdx, group, learnUrl, topicId]], q:[[question, tIdx, anchor]] }
// Scoring: unique query terms (stop-words removed, light stemming) × idf computed on the fly from substring
// document frequency; title hits weigh double. No embeddings, no external calls.

const STOP = new Set(('a an and are as at be been but by can could did do does doing for from had has have how i if in into is it its ' +
  'just me my no not of on or our please so some such than that the their them then there these they this those to too use used ' +
  'using very was we were what when where which while who why will with would you your yours about also any more most other ' +
  'explain tell give show describe difference between vs versus question answer interview example examples simply mean means ' +
  'like want need know think one two three get make way thing things here page topic happen happens work works working ' +
  'really actually exactly good better best sentence sentences short brief line lines word words').split(/\s+/));

/** Tiny suffix stemmer applied to BOTH query terms and index text (resize / resizes / resizing / resized → resiz). */
export const stem = (w0) => {
  let w = w0;
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 5 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(ss|sh|ch|x)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
};

/** Lower-case word tokens (keeps c++, c#, k8s, o(n) style tokens readable), stop-words removed, stemmed, unique. */
export function tokenize(text, max = 32) {
  const out = [];
  const seen = new Set();
  for (const raw of String(text || '').toLowerCase().match(/[a-z0-9][a-z0-9+#]*/g) || []) {
    if (raw.length < 2 || STOP.has(raw) || /^\d+$/.test(raw)) continue;
    const t = stem(raw);
    if (seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** ' w1 w2 … ' — lower-case, punctuation → spaces, each word stemmed like query terms, so `includes(' ' + t + ' ')`
 *  is a cheap exact (stemmed) word match: "factor" hits "factors" but not "factorial". */
export const norm = (s) => ' ' + (String(s || '').toLowerCase().match(/[a-z0-9][a-z0-9+#]*/g) || []).map(stem).join(' ') + ' ';

/** Prepare index rows once (normalized text cached on the doc). */
export function prepDocs(rows) {
  const docs = [];
  for (const r of rows || []) {
    if (!Array.isArray(r) || r.length < 4) continue;
    const [kind, title, ctx, url] = r.map((x) => String(x ?? ''));
    if (!url.startsWith('/')) continue;
    docs.push({ kind, title, ctx, url, lt: norm(title), lc: norm(title + ' ' + ctx), raw: (title + ' ' + ctx).toLowerCase() });
  }
  return docs;
}

/** Global index → docs (topic titles + question titles) for pages without a subject. */
export function prepGlobal(idx) {
  const rows = [];
  const t = Array.isArray(idx?.t) ? idx.t : [];
  const s = Array.isArray(idx?.s) ? idx.s : [];
  for (const [title, si, group, url] of t) rows.push(['topic', title, [s[si]?.[1], group].filter(Boolean).join(' › '), url]);
  for (const [q, ti, anchor] of Array.isArray(idx?.q) ? idx.q : []) {
    const topic = t[ti];
    if (topic) rows.push(['answer', q, topic[0], anchor ? `${topic[3]}#${anchor}` : topic[3]]);
  }
  return prepDocs(rows);
}

const KIND_W = { section: 1, answer: 1, summary: 0.9, topic: 1, revise: 0.75 };

/**
 * Top-k docs for the query terms. Returns [{ kind, title, ctx, url, score }], deduped by url, best first.
 * opts.skipUrlPrefix: docs whose url starts with it are skipped (the current page, already in the prompt).
 */
export function rank(docs, terms, k = 6, opts = {}) {
  if (!docs?.length || !terms?.length) return [];
  const N = docs.length;
  const keys = terms.map((t) => ' ' + t + ' ');                 // exact stemmed word
  const idf = keys.map((t) => {
    let df = 0;
    for (const d of docs) if (d.lc.includes(t)) df++;
    if (!df) for (const d of docs) if (d.raw.includes(t.trim())) df++;     // only inside compounds (ConcurrentHashMap)
    return df === 0 ? 0 : Math.log(1 + (N - df + 0.5) / (df + 0.5));
  });
  const scored = [];
  for (const d of docs) {
    if (opts.skipUrlPrefix && d.url.startsWith(opts.skipUrlPrefix)) continue;
    let s = 0;
    let hits = 0;
    for (let i = 0; i < terms.length; i++) {
      if (!idf[i]) continue;
      // whole (stemmed) word = full weight; only inside a longer word ("hashmap" in "concurrenthashmap") = 0.3
      const w = d.lc.includes(keys[i]) ? 1 : d.raw.includes(terms[i]) ? 0.3 : 0;
      if (!w) continue;
      hits++;
      s += idf[i] * w * (d.lt.includes(keys[i]) ? 2 : 1);
    }
    if (!hits) continue;
    s *= (KIND_W[d.kind] ?? 1) * (1 + 0.15 * (hits - 1));       // reward covering several query terms
    scored.push({ d, s });
  }
  scored.sort((a, b) => b.s - a.s);
  const out = [];
  const seen = new Set();
  for (const { d, s } of scored) {
    if (seen.has(d.url)) continue;
    seen.add(d.url);
    out.push({ kind: d.kind, title: d.title, ctx: d.ctx, url: d.url, score: Math.round(s * 100) / 100 });
    if (out.length >= k) break;
  }
  return out;
}

/** Human-readable source title for a ranked doc (search rows store the topic title in `ctx` for sections/revise). */
export function sourceTitle(doc) {
  if (doc.kind === 'section' || doc.kind === 'revise') return `${doc.ctx.slice(0, 80)} › ${doc.title.slice(0, 80)}`;
  return doc.title.slice(0, 160);
}

/**
 * Pick lesson blocks for the prompt. blocks = [{ h?:true, text, url? }] in page order. Headings are kept (cheap
 * outline); if the whole page fits the budget it is sent as is, otherwise the intro plus the blocks that best
 * match the query terms (kept in page order).
 */
export function selectBlocks(blocks, terms, budget = 12000) {
  const total = blocks.reduce((n, b) => n + b.text.length + 1, 0);
  if (total <= budget) return blocks;
  const keep = new Set();
  let used = 0;
  blocks.forEach((b, i) => { if (b.h && used + b.text.length < budget * 0.25) { keep.add(i); used += b.text.length + 1; } });
  // Intro (first ~1,500 chars of body text).
  for (let i = 0, intro = 0; i < blocks.length && intro < 1500; i++) {
    if (blocks[i].h) continue;
    keep.add(i); intro += blocks[i].text.length; used += blocks[i].text.length + 1;
  }
  const scored = blocks.map((b, i) => {
    if (b.h || keep.has(i)) return { i, s: -1 };
    const lc = norm(b.text);
    let s = 0;
    for (const t of terms) if (lc.includes(' ' + t + ' ')) s++;
    return { i, s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  for (const { i } of scored) {
    const len = blocks[i].text.length + 1;
    if (used + len > budget) continue;
    keep.add(i); used += len;
  }
  return blocks.filter((_, i) => keep.has(i));
}

// ------------------------------------------------------------------------------------------- ASSETS loaders (Worker)
const CACHE = new Map();               // per-isolate cache: url → { at, docs }
const CACHE_MS = 10 * 60_000;

async function cached(key, load) {
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.docs;
  const docs = await load();
  if (CACHE.size > 24) CACHE.clear();
  CACHE.set(key, { at: Date.now(), docs });
  return docs;
}

async function assetJson(env, origin, path) {
  if (!env.ASSETS) return null;
  const r = await env.ASSETS.fetch(new Request(origin + path));
  if (!r.ok) return null;
  try { return await r.json(); } catch { return null; }
}

export const subjectDocs = (env, origin, subject) =>
  cached(`s:${subject}`, async () => prepDocs((await assetJson(env, origin, `/search/${subject}.json`)) || []));

export const globalDocs = (env, origin) => cached('g', async () => prepGlobal((await assetJson(env, origin, '/search-index.json')) || {}));

/** topicId → { title, url } for the "study today" chip (due topic ids come from the client progress summary). */
export async function topicTitles(env, origin, ids) {
  const want = new Set(ids);
  if (!want.size) return [];
  const idx = await cached('gt', async () => {
    const g = await assetJson(env, origin, '/search-index.json');
    return (g?.t || []).map(([title, , group, url, id]) => ({ id, title, group, url }));
  });
  return idx.filter((t) => want.has(t.id));
}
