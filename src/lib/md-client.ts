// Safe client-side markdown for user-written notes / edited answers.
// Raw HTML in the input is escaped (never rendered); links are limited to http(s)/mailto. Code fences are plain (no Shiki).
import { Marked } from 'marked';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const m = new Marked({ gfm: true, breaks: true });
m.use({
  renderer: {
    html({ text }: { text: string }) { return esc(text); },
    link({ href, title, tokens }: any) {
      const text = (this as any).parser.parseInline(tokens);
      const internal = /^\/(?!\/)/.test(href) || href.startsWith('#');   // in-site links (bot citations /learn/...#anchor)
      if (!internal && !/^(https?:|mailto:)/i.test(href)) return text;
      if (internal) return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}>${text}</a>`;
      return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
    image({ text }: { text: string }) { return esc(text); },
  },
});

export function renderUserMd(md: string): string {
  const html = m.parse(md ?? '', { async: false }) as string;
  return html.replace(/<table>/g, '<div class="table-scroll"><table>').replace(/<\/table>/g, '</table></div>');
}

/** First `n` non-empty lines of markdown as plain text (for revise-page peeks). */
export const firstLines = (md: string, n = 3) =>
  md.split('\n').map((l) => l.replace(/^[#>\-*\d.\s]+/, '').replace(/[*_`]/g, '').trim()).filter(Boolean).slice(0, n);

/** Wrap cue keywords in <mark class="kw"> (text nodes only; never inside pre/code/a/mark). Same behaviour as src/lib/md.ts. */
export function highlightKw(html: string, keywords?: string[] | 0): string {
  const kws = [...new Set((keywords || []).map((k) => k.trim()).filter((k) => k.length > 1))].sort((a, b) => b.length - a.length);
  if (!kws.length || !html) return html;
  const re = new RegExp('(' + kws.map((k) => esc(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|') + ')', 'gi');
  const SKIP = new Set(['pre', 'code', 'a', 'mark', 'script', 'style', 'svg']);
  let depth = 0;
  return html.split(/(<[^>]*>)/).map((part) => {
    if (part.startsWith('<')) {
      const m = /^<\s*(\/)?\s*([a-zA-Z0-9-]+)/.exec(part);
      if (m && SKIP.has(m[2].toLowerCase()) && !part.endsWith('/>')) depth += m[1] ? -1 : 1;
      if (depth < 0) depth = 0;
      return part;
    }
    if (depth > 0 || !part.trim()) return part;
    return part.split(/(&[#a-zA-Z0-9]+;)/).map((seg) => (seg.startsWith('&') && seg.endsWith(';') ? seg : seg.replace(re, '<mark class="kw">$1</mark>'))).join('');
  }).join('');
}
