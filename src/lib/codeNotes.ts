// Authored "explain the important line" comments for code blocks, kept OUTSIDE the verbatim source code.
// A block may carry notes: [{ line, text }] — `line` is the 1-based line of the ORIGINAL code the note explains.
// At render time each note becomes a comment line inserted just above that line, with the same indentation.
// The marker "★" tells authored notes apart from the source's own comments.
export interface CodeNote { line: number; text: string }

const COMMENT: Record<string, [string, string]> = { python: ['# ', ''], py: ['# ', ''], sql: ['-- ', ''], bash: ['# ', ''], sh: ['# ', ''], yaml: ['# ', ''], html: ['<!-- ', ' -->'], xml: ['<!-- ', ' -->'] };

export function withNotes(code: string, notes: CodeNote[] | undefined, lang = 'java'): string {
  if (!notes?.length) return code;
  const lines = code.split('\n');
  const [open, close] = COMMENT[(lang || '').toLowerCase()] ?? ['// ', ''];
  const byLine = new Map<number, string[]>();
  for (const n of notes) {
    if (!Number.isInteger(n.line) || n.line < 1 || n.line > lines.length || !n.text) continue;
    (byLine.get(n.line) ?? byLine.set(n.line, []).get(n.line)!).push(n.text.trim());
  }
  const out: string[] = [];
  lines.forEach((l, i) => {
    const indent = (l.match(/^\s*/) ?? [''])[0];
    for (const t of byLine.get(i + 1) ?? []) out.push(`${indent}${open}★ ${t}${close}`);
    out.push(l);
  });
  return out.join('\n');
}
