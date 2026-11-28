// PrepOS Bot — extract the lesson text of the current topic from its built page (env.ASSETS + HTMLRewriter).
// Only the lesson body and the questions section are read (no nav, notes UI, scripts, styles or SVG).
// Returns blocks [{ h?:true, text, url? }] in page order; headings carry an anchor URL for citations.

const BLOCK = 'h1, h2, h3, h4, h5, p, li, pre, blockquote, summary, dt, dd, tr, figcaption, caption';
const SKIP = 'script, style, svg, button, template, noscript, select, textarea, a.anchor, .src-badge, .block-meta, .callout__head';
const ROOTS = ['.lesson__body', 'section[aria-labelledby="questions"]'];
const MAX_BLOCKS = 3000;
const MAX_CHARS = 200_000;

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rarr: '→', larr: '←', mdash: '—', ndash: '–', hellip: '…', times: '×', ge: '≥', le: '≤' };
/** HTMLRewriter hands us raw (entity-encoded) text. */
export const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
  return ENT[e.toLowerCase()] ?? m;
});

export async function lessonBlocks(env, origin, learnPath) {
  if (!env.ASSETS || typeof HTMLRewriter === 'undefined') return [];
  const res = await env.ASSETS.fetch(new Request(origin + learnPath));
  if (!res.ok || !(res.headers.get('content-type') || '').includes('text/html')) return [];

  const blocks = [];
  let chars = 0;
  let cur = '';
  let heading = null;            // { url } while inside a heading element
  let skip = 0;
  let inRoot = 0;
  const flush = () => {
    const text = decodeEntities(cur).replace(/\s+/g, ' ').trim();
    cur = '';
    if (!text || text === '-' || blocks.length >= MAX_BLOCKS || chars > MAX_CHARS) return;
    chars += text.length;
    if (heading) blocks.push({ h: true, text, url: heading.url });
    else blocks.push({ text });
  };

  let rw = new HTMLRewriter();
  for (const root of ROOTS) {
    rw = rw.on(root, {
      element(el) {
        inRoot++;
        if (root.startsWith('section')) { flush(); heading = { url: `${learnPath}#questions` }; cur = 'Interview questions'; flush(); heading = null; }
        el.onEndTag(() => { flush(); inRoot--; });
      },
      text(t) { if (inRoot && !skip) cur += t.text; },
    });
  }
  rw = rw
    .on(ROOTS.map((r) => SKIP.split(', ').map((s) => `${r} ${s}`).join(', ')).join(', '), {
      element(el) { skip++; el.onEndTag(() => { skip--; }); },
    })
    .on(ROOTS.map((r) => BLOCK.split(', ').map((s) => `${r} ${s}`).join(', ')).join(', '), {
      element(el) {
        flush();
        const tag = el.tagName.toLowerCase();
        const isH = /^h[1-5]$/.test(tag);
        if (isH) { const id = el.getAttribute('id'); heading = { url: id ? `${learnPath}#${id}` : learnPath }; }
        if (tag === 'li') cur = '- ';
        el.onEndTag(() => { flush(); if (isH) heading = null; });
      },
    })
    .on(ROOTS.map((r) => `${r} br, ${r} td, ${r} th`).join(', '), {
      element() { cur += ' '; },
    });

  await rw.transform(res).arrayBuffer();
  return blocks;
}
