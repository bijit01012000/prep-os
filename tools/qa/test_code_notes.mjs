// Run: node tools/qa/test_code_notes.mjs [subject=dsa] [--strict]
// Checks authored ★ code notes ({type:'code', notes:[{line,text}]}): valid line numbers, short single-line text,
// sensible density, and (--strict) that every code block of ≥ 5 lines has at least one note.
import fs from 'node:fs';
import path from 'node:path';
const args = process.argv.slice(2);
const subject = args.find((a) => !a.startsWith('--')) ?? 'dsa';
const strict = args.includes('--strict');
const dir = new URL(`../../src/content/topics/${subject}/`, import.meta.url).pathname;
let errors = 0, blocks = 0, noted = 0, notes = 0, missing = 0;
const E = (m) => { errors++; console.log('  ✗ ' + m); };
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort()) {
  const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  (t.learn ?? []).forEach((b, i) => {
    if (b?.type !== 'code') return;
    blocks++;
    const n = (b.code ?? '').split('\n').length;
    const ns = b.notes;
    if (ns === undefined) { if (n >= 5) { missing++; if (strict) E(`${f} learn[${i}]: ${n}-line code block has no notes`); } return; }
    if (!Array.isArray(ns) || !ns.length) return E(`${f} learn[${i}]: notes must be a non-empty array`);
    noted++; notes += ns.length;
    const seen = new Set();
    if (ns.length > Math.max(3, Math.ceil(n / 2.5))) E(`${f} learn[${i}]: ${ns.length} notes for ${n} lines — comment only the important parts`);
    for (const [k, x] of ns.entries()) {
      const W = `${f} learn[${i}].notes[${k}]`;
      if (!Number.isInteger(x?.line) || x.line < 1 || x.line > n) E(`${W}: line ${x?.line} out of range 1..${n}`);
      if (typeof x?.text !== 'string' || x.text.trim().length < 3) { E(`${W}: text missing`); continue; }
      if (x.text.length > 90) E(`${W}: text > 90 chars`);
      if (/[\n\r]|\*\//.test(x.text)) E(`${W}: text must be one line without */`);
      if (/^\s*(\/\/|#|★)/.test(x.text)) E(`${W}: don't include the comment marker — it is added at render time`);
      const key = x.line + '|' + x.text; if (seen.has(key)) E(`${W}: duplicate note`); seen.add(key);
      const src = (b.code.split('\n')[x.line - 1] ?? '').trim();
      if (!src || src === '}' ) E(`${W}: line ${x.line} is blank or a closing brace — attach the note to the line it explains`);
    }
  });
}
console.log(`${subject}: ${blocks} code blocks · ${noted} with notes (${notes} notes) · ${missing} blocks ≥5 lines without notes`);
if (errors) { console.log(`code notes: ${errors} error(s)`); process.exit(1); }
console.log('code notes tests passed');
