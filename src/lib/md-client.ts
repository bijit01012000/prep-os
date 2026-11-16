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
      if (!/^(https?:|mailto:)/i.test(href)) return text;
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
