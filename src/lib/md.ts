// Markdown → HTML (build time). Fenced code blocks are highlighted with the same Shiki themes
// as <CodeBlock> so everything matches in all 4 site themes.
import { Marked } from 'marked';
import { createShikiHighlighter } from '@astrojs/markdown-remark';
import { shikiThemes, normalizeLang, langLabel } from './shiki';

let hl: ReturnType<typeof createShikiHighlighter> | undefined;
const highlighter = () => (hl ??= createShikiHighlighter({ themes: { ...shikiThemes } }));

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Same chrome as src/components/blocks/CodeBlock.astro (keep in sync). */
export function codeChrome(innerHtml: string, lang?: string, caption?: string) {
  return `<figure class="codeblock"><div class="codeblock__bar"><span class="codeblock__lang">${escapeHtml(
    langLabel(lang),
  )}</span><button type="button" class="copy-btn" data-copy aria-label="Copy code">Copy</button></div>${innerHtml}${
    caption ? `<figcaption class="codeblock__caption">${escapeHtml(caption)}</figcaption>` : ''
  }</figure>`;
}

export async function highlight(code: string, lang?: string) {
  const h = await highlighter();
  return h.codeToHtml(code ?? '', normalizeLang(lang), { defaultColor: false });
}

const marked = new Marked({
  gfm: true,
  async: true,
  async walkTokens(token: any) {
    if (token.type === 'code') {
      const html = await highlight(token.text, token.lang);
      token.type = 'html';
      token.block = true;
      token.text = codeChrome(html, token.lang);
    }
  },
});

// Open external links in a new tab; wrap tables so they scroll inside themselves on mobile.
marked.use({
  renderer: {
    link({ href, title, tokens }: any) {
      const text = (this as any).parser.parseInline(tokens);
      const ext = /^https?:\/\//.test(href);
      return `<a href="${escapeHtml(href)}"${title ? ` title="${escapeHtml(title)}"` : ''}${
        ext ? ' target="_blank" rel="noopener noreferrer"' : ''
      }>${text}</a>`;
    },
  },
});

const mdCache = new Map<string, Promise<string>>();
export function renderMd(md?: string): Promise<string> {
  const src = md ?? '';
  if (!mdCache.has(src)) {
    mdCache.set(
      src,
      (marked.parse(src) as Promise<string>).then((html) =>
        html.replace(/<table>/g, '<div class="table-scroll"><table>').replace(/<\/table>/g, '</table></div>'),
      ),
    );
  }
  return mdCache.get(src)!;
}

const inlineMarked = new Marked({ gfm: true });
export function renderInline(md?: string): string {
  return inlineMarked.parseInline(md ?? '') as string;
}

/** Plain text (for search index / aria labels). */
export function stripMd(md?: string): string {
  return (md ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~#>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Wrap cue keywords in <mark class="kw"> inside rendered HTML — text nodes only.
 * Never touches tags/attributes, and skips everything inside <pre>, <code>, <a>, <mark>, <script>, <style>
 * (so code blocks and links are never altered). Case-insensitive, longest keyword first.
 */
export function highlightKeywords(html: string, keywords?: string[]): string {
  const kws = [...new Set((keywords ?? []).map((k) => k.trim()).filter((k) => k.length > 1))].sort((a, b) => b.length - a.length);
  if (!kws.length || !html) return html;
  const re = new RegExp(
    '(' + kws.map((k) => escapeHtml(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|') + ')',
    'gi',
  );
  const SKIP = new Set(['pre', 'code', 'a', 'mark', 'script', 'style', 'svg']);
  let depth = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((part) => {
      if (part.startsWith('<')) {
        const m = /^<\s*(\/)?\s*([a-zA-Z0-9-]+)/.exec(part);
        if (m && SKIP.has(m[2].toLowerCase()) && !part.endsWith('/>')) depth += m[1] ? -1 : 1;
        if (depth < 0) depth = 0;
        return part;
      }
      if (depth > 0 || !part.trim()) return part;
      // don't split HTML entities: only match outside &...; sequences
      return part
        .split(/(&[#a-zA-Z0-9]+;)/)
        .map((seg) => (seg.startsWith('&') && seg.endsWith(';') ? seg : seg.replace(re, '<mark class="kw">$1</mark>')))
        .join('');
    })
    .join('');
}
