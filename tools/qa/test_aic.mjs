// Run: node tools/qa/test_aic.mjs [ai-coding/<slug> ...]   — structural validator for the authored `ai-coding` subject (docs/AI_CODING_PLAN.md).
import fs from 'node:fs';
import path from 'node:path';
const DIR = new URL('../../src/content/topics/', import.meta.url).pathname;
const SUBJ = 'ai-coding';
const GROUPS = { A: 'A · Playbook', B: 'B · Scenario Playbooks', C: 'C · Interviewer Questions on AI Use', D: 'D · Quick Revision', E: 'E · Mock Interviews' };
const MOCK_HEADINGS = [/^The brief$/i, /^Time plan$/i, /^Phase 1/i, /^Planted traps$/i, /^Self-score$/i, /^Interviewer follow-ups$/i, /^Ideal debrief$/i, /^What fails you$/i];
const args = process.argv.slice(2);
const files = (args.length ? args.map((a) => path.join(DIR, a.endsWith('.json') ? a : a + '.json')) : fs.readdirSync(path.join(DIR, SUBJ)).map((f) => path.join(DIR, SUBJ, f))).filter((f) => f.endsWith('.json'));
const exists = (s, slug) => fs.existsSync(path.join(DIR, s, slug + '.json'));
let bad = 0, topics = 0, cards = 0;
for (const f of files.sort()) {
  const rel = path.relative(DIR, f);
  let t; try { t = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { console.log(`✗ ${rel}: invalid JSON`); bad++; continue; }
  const errs = [], warns = []; topics++;
  const E = (m) => errs.push(m), W = (m) => warns.push(m);
  const slug = path.basename(f, '.json');
  const letter = (slug.match(/^([a-e])\d\d-/) ?? [])[1]?.toUpperCase();
  if (!letter) E('slug must look like a05-kebab-title (letters a–e)');
  if (t.subject !== SUBJ) E(`subject must be ${SUBJ}`); if (t.id !== `${SUBJ}.${slug}`) E(`id must be ${SUBJ}.${slug}`);
  if (t.origin !== 'authored') E('origin must be "authored"');
  if (letter && t.group !== GROUPS[letter]) E(`group must be "${GROUPS[letter]}"`);
  for (const k of ['title', 'summary', 'subgroup']) if (!t[k]) E(`missing ${k}`);
  if (!Number.isFinite(t.order)) E('missing numeric order');
  // links: /learn/<subject>/<slug>/ and related ids must resolve
  const text = JSON.stringify([t.learn, t.questions, t.revise]);
  for (const m of text.matchAll(/\/(?:learn|revise|visualize)\/([\w-]+)\/([\w-]+)\//g)) if (!exists(m[1], m[2])) E(`dead link /${m[1]}/${m[2]}/`);
  for (const r of t.related ?? []) { const [s, ...rest] = String(r).split('.'); const sl = rest.join('.'); const ok = fs.existsSync(path.join(DIR, s)) && fs.readdirSync(path.join(DIR, s)).some((x) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, s, x), 'utf8')).id === r; } catch { return false; } }); if (!ok) E(`related id not found: ${r}`); }
  const qs = t.questions ?? [];
  if (letter === 'A' || letter === 'B') {
    if (qs.length < 6) E(`needs ≥ 6 question cards (has ${qs.length})`);
    for (const q of qs) {
      const w = `${q.id}`; cards++;
      const need = letter === 'B' ? ['Say', 'Prompt', 'Approach', 'Verify', 'Remember'] : ['Say', 'Approach', 'Verify', 'Remember'];
      let last = -1;
      for (const l of need) { const i = (q.a ?? '').indexOf(`**${l}:**`); if (i < 0) E(`${w}: missing **${l}:**`); else { if (i < last) E(`${w}: **${l}:** out of order`); last = i; } }
      if (letter === 'B' && !/```/.test(q.a ?? '')) E(`${w}: Prompt must be a fenced code block`);
      if ((q.a ?? '').split(/\s+/).length > 300) W(`${w}: > 300 words`);
    }
  } else if (letter === 'C') {
    if (qs.length < 8) E(`needs ≥ 8 questions (has ${qs.length})`);
    for (const q of qs) { cards++; if (!/\*\*Remember:\*\*/.test(q.a ?? '')) E(`${q.id}: missing **Remember:**`); }
  } else if (letter === 'E') {
    const heads = (t.learn ?? []).filter((b) => b.type === 'heading').map((b) => String(b.text).trim());
    for (const re of MOCK_HEADINGS) if (!heads.some((h) => re.test(h))) E(`mock missing heading ${re}`);
    if (!(t.learn ?? []).some((b) => b.type === 'code')) E('mock needs the planted-bug code blocks');
    if (!(t.learn ?? []).some((b) => b.type === 'expandable')) E('mock needs expandable reveal blocks for the planted traps');
    cards += qs.length;
  }
  for (const q of qs) {
    if (!q.q || !q.a) E(`${q.id}: empty q/a`);
    if (!q.cue?.hook) E(`${q.id}: missing cue.hook`); else if (q.cue.hook.split(/\s+/).length > 14) W(`${q.id}: cue.hook > 14 words`);
    for (const k of q.cue?.keywords ?? []) if (!(q.a ?? '').includes(k)) E(`${q.id}: cue keyword not in answer: "${k}"`);
    if (!q.tag) W(`${q.id}: missing tag`);
  }
  const r = t.revise ?? {}; if (!(r.mustKnow?.length || r.memoryCue || r.sheet)) E('revise block empty');
  console.log(`${errs.length ? '✗' : '✓'} ${rel} — ${qs.length} Qs`);
  errs.forEach((m) => console.log('  - ' + m)); warns.forEach((m) => console.log('  ! ' + m));
  if (errs.length) bad++;
}
console.log(bad ? `ai-coding: ${bad} file(s) FAILED` : `ai-coding tests passed — ${topics} topic(s), ${cards} cards`);
process.exit(bad ? 1 : 0);
