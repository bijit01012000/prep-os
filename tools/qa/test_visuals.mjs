// Run: node tools/qa/test_visuals.mjs [file.json ...] — validates Visualize files (docs/VISUALIZE.md, schema v1 + v1.1 story + v1.2 points).
// Checks: schema shape, unique ids, edges/flows reference nodes/edges, every node shown at some step,
// step `text` verbatim in the topic's learn content (markdown emphasis/backticks/whitespace normalised),
// every number in authored labels appears in the lesson, `source` anchors exist (same ids as buildToc).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = new URL('../../src/content/', import.meta.url).pathname;
const VIS = path.join(ROOT, 'visuals');
const TOPICS = path.join(ROOT, 'topics');

const walk = (d, out = []) => {
  if (!fs.existsSync(d)) return out;
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p, out); else if (p.endsWith('.json')) out.push(p);
  }
  return out;
};

// ---- same anchor ids as src/lib/content.ts (slugify + buildToc) ----
const slugify = (s) =>
  s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[`*_]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'section';
function anchorsOf(topic) {
  const used = new Set();
  for (const b of topic.learn ?? []) {
    if (b?.type !== 'heading') continue;
    let id = b.id ? slugify(String(b.id)) : slugify(String(b.text ?? ''));
    const base = id; let n = 2;
    while (used.has(id) || id === 'questions' || id === 'related') id = `${base}-${n++}`;
    used.add(id);
  }
  if ((topic.questions ?? []).length) used.add('questions');
  return used;
}

// ---- normalisation for the verbatim check ----
const norm = (s) => String(s)
  .replace(/\\([\\|*_`#[\]()])/g, '$1')
  .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/[*`]/g, '')
  .replace(/(^|[^\p{L}\p{N}])_+|_+(?=[^\p{L}\p{N}]|$)/gu, '$1')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/ /g, ' ')
  .replace(/\s+/g, ' ').trim();
const SKIP_KEYS = new Set(['sources', 'type', 'variant', 'id', 'level', 'lang', 'component']);
function corpusOf(v) {
  const out = [];
  (function rec(x) {
    if (typeof x === 'string') out.push(x);
    else if (Array.isArray(x)) x.forEach(rec);
    else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (!SKIP_KEYS.has(k)) rec(y);
  })(v);
  return out.map(norm).join(' \n ');
}
const numbersIn = (s) => (norm(s).match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ''));
const words = (s) => String(s).trim().split(/\s+/).filter(Boolean).length;

const ICONS = new Set('user browser phone server lb gateway cache db queue worker cdn dns globe key counter clock chart lock file code cloud shield gear bolt'.split(' '));
const SHAPES = new Set(['box', 'cylinder', 'hex', 'actor', 'stack', 'note']);
const TIERS = new Set(['edge', 'app', 'data', 'async', 'ext']);
const TAGS = new Set(['problem', 'solution', 'key', 'trap', 'tradeoff', 'recap']);
const PACKETS = new Set(['request', 'response', 'async', 'handshake', 'error']);
const KINDS_V1 = new Set(['flow', 'story']);
// Point-card kinds rendered by other engines (src/components/viz/registry.ts). Generic checks apply here;
// kind-specific checks can be added to KIND_CHECKS[kind] = (ctx) => void.
const POINT_KINDS = new Set(['sequence', 'cells', 'map']);
import { KIND_VALIDATORS } from './viz_kinds.mjs';
const KIND_CHECKS = { ...KIND_VALIDATORS }; // sequence · cells · map — tools/qa/viz_kinds.mjs (v1.3)
const STORY_ICONS = new Set('fire pager server db chart-up chart-down clock calendar people handshake chat megaphone lightbulb wrench magnifier shield rocket trophy flag book target warning check gear code cloud money map puzzle heart star'.split(' '));
for (const i of STORY_ICONS) ICONS.add(i);
const BEATS = new Set(['situation', 'task', 'action', 'result', 'lesson']);
const MOODS = new Set(['calm', 'alarm', 'focus', 'win', 'reflect']);
const KINDS_RESERVED = new Set(['state', 'layers', 'compare', 'timeline']);
const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// "<subject>/<slug>" (route id, as used by visuals) → parsed topic
const topicById = new Map();
for (const f of walk(TOPICS)) {
  try { const t = JSON.parse(fs.readFileSync(f, 'utf8')); if (t?.subject && t?.slug) topicById.set(`${t.subject}/${t.slug}`, t); } catch { /* reported by other QA */ }
}

const files = process.argv.slice(2).length ? process.argv.slice(2).map((f) => path.resolve(f)) : walk(VIS);
if (!files.length) { console.log('visuals: no files under src/content/visuals — nothing to check'); process.exit(0); }

let failed = 0, nSkip = 0;
for (const file of files) {
  const rel = path.relative(VIS, file);
  const errs = [], warns = [];
  const E = (m) => errs.push(m), W = (m) => warns.push(m);
  let v;
  try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log(`✗ ${rel}: invalid JSON — ${e.message}`); failed++; continue; }

  const parts = rel.split(path.sep);
  const fixture = parts[0].startsWith('_');
  const pathId = parts.length === 2 ? `${parts[0]}/${parts[1].replace(/\.json$/, '')}` : '';
  if (!pathId) E(`file must live at visuals/<subject>/<slug>.json`);
  if (typeof v.topicId !== 'string') E('topicId missing');
  else if (!fixture && v.topicId !== pathId) E(`topicId "${v.topicId}" ≠ file path "${pathId}"`);
  const topic = topicById.get(v.topicId);
  if (v.skip !== undefined) {
    if (typeof v.skip !== 'string' || !v.skip.trim()) E('skip must be a non-empty reason string');
    if (!topic) E(`topic "${v.topicId}" not found in src/content/topics`);
    if (v.scenes !== undefined) E('a skip file must not have scenes');
    if (errs.length) { failed++; console.log(`✗ ${rel} (skip)\n  - ${errs.join('\n  - ')}`); } else { nSkip++; console.log(`– ${rel} — skipped: ${v.skip}`); }
    continue;
  }
  if (!topic) { E(`topic "${v.topicId}" not found in src/content/topics`); console.log(`✗ ${rel}\n  - ${errs.join('\n  - ')}`); failed++; continue; }

  // Source text = the lesson (learn blocks) + the topic's own Q&A answers (Q&A-only topics: tixolve, interview-qa, trending, AI Q-bank).
  const learnText = corpusOf(topic.learn ?? []) + ' ' + corpusOf(topic.questions ?? []);
  const lessonNums = new Set(numbersIn(learnText));
  const anchors = anchorsOf(topic);
  const checkNums = (where, s) => {
    if (typeof s !== 'string') return;
    for (const n of numbersIn(s)) if (!lessonNums.has(n)) E(`${where}: number "${n}" not found in the lesson ("${s}")`);
  };
  const checkSource = (where, src) => {
    if (typeof src !== 'string' || !src) E(`${where}: source missing`);
    else if (!anchors.has(src.replace(/^#/, ''))) E(`${where}: source anchor "${src}" not a lesson heading id (have: ${[...anchors].join(', ')})`);
  };
  const isStr = (x) => typeof x === 'string' && x.trim().length > 0;

  // ---- top level ----
  if (!isStr(v.hook)) E('hook missing'); else checkNums('hook', v.hook);
  const mm = v.mentalModel;
  if (!mm || typeof mm !== 'object') E('mentalModel missing');
  else {
    if (!isStr(mm.analogy)) E('mentalModel.analogy missing');
    else { if ((mm.analogy.match(/[.!?](\s|$)/g) ?? []).length > 1) W('mentalModel.analogy: keep it to one sentence'); checkNums('mentalModel.analogy', mm.analogy); }
    if (!Array.isArray(mm.chunks) || mm.chunks.length < 3 || mm.chunks.length > 6) E('mentalModel.chunks: need 3–6 items');
    else mm.chunks.forEach((c, i) => { if (!isStr(c)) E(`chunks[${i}] empty`); else { if (words(c) > 8) E(`chunks[${i}] > 8 words: "${c}"`); checkNums(`chunks[${i}]`, c); } });
  }
  if (!Array.isArray(v.scenes) || v.scenes.length < 1) { E('scenes: need at least one'); }
  else if (v.scenes.length > 3) E(`scenes: ${v.scenes.length} (v1.2: 1–3 dense scenes)`);

  function checkStory(S, sc) {
    if (!isStr(sc.title)) E(`${S}: title missing`); else { if (words(sc.title) > 6) E(`${S}: title > 6 words`); checkNums(`${S}.title`, sc.title); }
    if (sc.hookIcon !== undefined && !STORY_ICONS.has(sc.hookIcon)) E(`${S}: hookIcon "${sc.hookIcon}" not in the story icon set`);
    if (sc.hook !== undefined) { if (!isStr(sc.hook)) E(`${S}: hook empty`); else { if (words(sc.hook) > 8) E(`${S}: hook > 8 words`); checkNums(`${S}.hook`, sc.hook); } }
    if (sc.arc !== undefined && typeof sc.arc !== 'boolean') E(`${S}: arc must be boolean`);
    const ps = sc.panels;
    if (!Array.isArray(ps) || !ps.length) { E(`${S}: panels missing`); return 0; }
    if (ps.length > 6) E(`${S}: ${ps.length} panels (v1.2: max 6)`);
    else if (ps.length < 4) W(`${S}: ${ps.length} panels (spec: 4–6)`);
    const ids = new Set();
    ps.forEach((p, i) => {
      const P = `${S}.panel[${i + 1}]${p?.id ? ` "${p.id}"` : ''}`;
      if (!p || typeof p !== 'object') return E(`${P}: not an object`);
      if (!isStr(p.id)) E(`${P}: id missing`); else if (ids.has(p.id)) E(`${P}: duplicate id`); else ids.add(p.id);
      if (!BEATS.has(p.beat)) E(`${P}: beat "${p.beat}" not in ${[...BEATS].join('|')}`);
      if (!isStr(p.title)) E(`${P}: title missing`); else { if (words(p.title) > 6) E(`${P}: title > 6 words ("${p.title}")`); checkNums(`${P}.title`, p.title); }
      if (!Array.isArray(p.scene) || p.scene.length < 1 || p.scene.length > 3) E(`${P}: scene needs 1–3 icons`);
      else p.scene.forEach((ic) => { if (!STORY_ICONS.has(ic)) E(`${P}: scene icon "${ic}" not in the story icon set`); });
      if (p.mood !== undefined && !MOODS.has(p.mood)) E(`${P}: mood "${p.mood}" not in ${[...MOODS].join('|')}`);
      if (p.stat !== undefined) {
        if (!isStr(p.stat?.value)) E(`${P}: stat.value missing`); else checkNums(`${P}.stat.value`, p.stat.value);
        if (p.stat?.label !== undefined) { if (words(p.stat.label) > 4) E(`${P}: stat.label > 4 words`); checkNums(`${P}.stat.label`, p.stat.label); }
      }
      for (const g of ['gist', 'keyIdea']) if (p[g] !== undefined) { if (!isStr(p[g])) E(`${P}: ${g} empty`); else { if (words(p[g]) > 25) E(`${P}: ${g} > 25 words`); else if (words(p[g]) > 15) W(`${P}: ${g} > 15 words (recipe: gists ≤ 15)`); checkNums(`${P}.${g}`, p[g]); } }
      if (!isStr(p.text)) E(`${P}: text missing`);
      else if (!learnText.includes(norm(p.text))) {
        const missing = norm(p.text).split(/(?<=[.!?:;])\s+(?=\S)/).filter((x) => x.length > 2 && !learnText.includes(x));
        if (missing.length) E(`${P}: text not verbatim in lesson — "${missing[0].slice(0, 140)}"`);
        else W(`${P}: text is several verbatim sentences that are not adjacent in the lesson`);
      }
      for (const k of p.keywords ?? []) if (!isStr(k) || !String(p.text ?? '').includes(k)) E(`${P}: keyword "${k}" is not an exact substring of text`);
      checkSource(P, p.source);
    });
    return ps.length;
  }

  /** Generic point checks for kinds rendered by other engines (sequence / cells / map). */
  function checkPoints(S, sc) {
    const metricIds = new Set((Array.isArray(sc.metrics) ? sc.metrics : []).map((m) => m?.id));
    // every authored string in the scene (not the verbatim text) must only use numbers from the lesson
    (function rec(x, where) {
      if (typeof x === 'string') return checkNums(where, x);
      if (Array.isArray(x)) return x.forEach((y, i) => rec(y, `${where}[${i}]`));
      if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) if (!['text', 'source', 'id', 'kind', 'icon', 'shape', 'tier', 'tag', 'edge', 'from', 'to', 'node', 'dir', 'style'].includes(k)) rec(y, `${where}.${k}`);
    })(Object.fromEntries(Object.entries(sc).filter(([k]) => k !== 'steps')), S);
    if (!Array.isArray(sc.steps) || !sc.steps.length) { E(`${S}: steps (points) missing`); return 0; }
    if (sc.steps.length > 6) E(`${S}: ${sc.steps.length} points (v1.2: 4–6 per scene)`);
    else if (sc.steps.length < 4) W(`${S}: ${sc.steps.length} points (v1.2: 4–6)`);
    sc.steps.forEach((st, ti) => {
      const T = `${S}.step[${ti + 1}]`;
      if (!st || typeof st !== 'object') return E(`${T}: not an object`);
      if (!isStr(st.title)) E(`${T}: title missing`); else { if (words(st.title) > 6) E(`${T}: title > 6 words`); checkNums(`${T}.title`, st.title); }
      if (!TAGS.has(st.tag)) E(`${T}: tag "${st.tag}" not in ${[...TAGS].join('|')}`);
      if (!isStr(st.text)) E(`${T}: text missing`);
      else if (!learnText.includes(norm(st.text))) {
        const missing = norm(st.text).split(/(?<=[.!?:;])\s+(?=\S)/).filter((x) => x.length > 2 && !learnText.includes(x));
        if (missing.length) E(`${T}: text not verbatim in lesson — "${missing[0].slice(0, 140)}"`);
      }
      if (st.keyIdea !== undefined) { if (!isStr(st.keyIdea)) E(`${T}: keyIdea empty`); else { if (words(st.keyIdea) > 25) E(`${T}: keyIdea > 25 words`); checkNums(`${T}.keyIdea`, st.keyIdea); } }
      if (st.metrics) for (const [k, val] of Object.entries(st.metrics)) { if (!metricIds.has(k)) E(`${T}: metric "${k}" not declared on the scene`); checkNums(`${T}.metrics.${k}`, String(val)); }
      for (const [k, x] of Object.entries(st)) if (!['text', 'source', 'title', 'keyIdea', 'tag', 'metrics', 'questions', 'clusters', 'msgs', 'focus', 'href'].includes(k)) (function rec(y, where) {
        if (typeof y === 'string') return checkNums(where, y);
        if (Array.isArray(y)) return y.forEach((z, i) => rec(z, `${where}[${i}]`));
        if (y && typeof y === 'object') for (const [kk, z] of Object.entries(y)) if (!['edge', 'node', 'from', 'to', 'dir', 'kind', 'id'].includes(kk)) rec(z, `${where}.${kk}`);
      })(x, `${T}.${k}`);
      checkSource(T, st.source);
    });
    if (!sc.steps.some((x) => x?.tag === 'trap' || x?.tag === 'tradeoff')) W(`${S}: no trap/tradeoff point (v1.2 asks for at least one)`);
    return sc.steps.length;
  }

  /** Layout: crowded neighbours with long labels, and edges that pass through another node (grid space, same compression as the renderer). */
  function layoutCheck(S, sc, nodes, edges) {
    const list = [...nodes.values()].filter((n) => Number.isInteger(n.x) && Number.isInteger(n.y));
    // the renderer drops empty rows/columns (FlowScene layout), so adjacency is judged on the compressed indices
    const xs = [...new Set(list.map((n) => n.x))].sort((p, q) => p - q), ys = [...new Set(list.map((n) => n.y))].sort((p, q) => p - q);
    const P = (n) => ({ x: xs.indexOf(n.x), y: ys.indexOf(n.y) });
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j], pa = P(a), pb = P(b);
      if (Math.abs(pa.x - pb.x) <= 1 && Math.abs(pa.y - pb.y) <= 1 && String(a.label ?? '').length > 12 && String(b.label ?? '').length > 12)
        W(`${S}: "${a.id}" (${a.x},${a.y}) and "${b.id}" (${b.x},${b.y}) are adjacent on screen and both labels are > 12 chars — labels may overlap`);
    }
    for (const e of edges.values()) {
      const A = nodes.get(e.from), B = nodes.get(e.to);
      if (!A || !B) continue;
      const a = P(A), b = P(B), dx = b.x - a.x, dy = b.y - a.y;
      const horiz = Math.abs(dx * 172) >= Math.abs(dy * 140) * 0.8;
      const c1 = horiz ? { x: a.x + dx / 2, y: a.y } : { x: a.x, y: a.y + dy / 2 }, c2 = horiz ? { x: b.x - dx / 2, y: b.y } : { x: b.x, y: b.y - dy / 2 };
      for (const n of list) {
        if (n.id === e.from || n.id === e.to) continue;
        const c = P(n);
        for (let t = 0.12; t <= 0.88; t += 0.04) {
          const u = 1 - t;
          const x = u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x;
          const y = u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y;
          if (Math.abs(x - c.x) < 0.32 && Math.abs(y - c.y) < 0.32) { W(`${S}: edge "${e.id}" passes through node "${n.id}"`); break; }
        }
      }
    }
  }

  let nSteps = 0;
  const sceneIds = new Set();
  for (const [si, sc] of (v.scenes ?? []).entries()) {
    const S = `scene[${si}]${sc?.id ? ` "${sc.id}"` : ''}`;
    if (!sc || typeof sc !== 'object') { E(`${S}: not an object`); continue; }
    if (!isStr(sc.id) || !KEBAB.test(sc.id)) E(`${S}: id must be kebab-case`);
    else if (sceneIds.has(sc.id)) E(`${S}: duplicate scene id`); else sceneIds.add(sc.id);
    if (!isStr(sc.title)) E(`${S}: title missing`); else { if (words(sc.title) > 6) E(`${S}: title > 6 words`); checkNums(`${S}.title`, sc.title); }
    if (!KINDS_V1.has(sc.kind) && !POINT_KINDS.has(sc.kind)) E(`${S}: kind "${sc.kind}" ${KINDS_RESERVED.has(sc.kind) ? 'is reserved (no renderer yet)' : 'unknown'}`);
    checkSource(S, sc.source);
    if (sc.kind === 'story') { nSteps += checkStory(S, sc); continue; }
    if (POINT_KINDS.has(sc.kind)) { nSteps += checkPoints(S, sc); KIND_CHECKS[sc.kind]?.({ topic, S, sc, E, W, checkNums, checkSource, isStr, words, learnText, norm }); continue; }
    const metricIds = new Set();
    if (sc.metrics !== undefined) {
      if (!Array.isArray(sc.metrics)) E(`${S}: metrics must be an array`);
      else sc.metrics.forEach((m, i) => {
        if (!isStr(m?.id)) E(`${S}.metrics[${i}]: id missing`); else if (metricIds.has(m.id)) E(`${S}: duplicate metric id ${m.id}`); else metricIds.add(m.id);
        if (!isStr(m?.label)) E(`${S}.metrics[${i}]: label missing`); else { if (words(m.label) > 4) E(`${S}.metrics[${i}]: label > 4 words`); checkNums(`${S}.metrics[${i}].label`, m.label); }
        if (m?.unit !== undefined) checkNums(`${S}.metrics[${i}].unit`, String(m.unit));
      });
    }
    if (sc.legend !== undefined && (!Array.isArray(sc.legend) || sc.legend.some((k) => !PACKETS.has(k)))) E(`${S}: legend must list packet kinds (${[...PACKETS].join('|')})`);

    // nodes
    const nodes = new Map(); const cells = new Map();
    if (!Array.isArray(sc.nodes) || !sc.nodes.length) E(`${S}: nodes missing`);
    else if (sc.nodes.length > 10) E(`${S}: ${sc.nodes.length} nodes (max 10 per scene)`);
    for (const [ni, n] of (sc.nodes ?? []).entries()) {
      const N = `${S}.node[${ni}]${n?.id ? ` "${n.id}"` : ''}`;
      if (!isStr(n?.id)) { E(`${N}: id missing`); continue; }
      if (nodes.has(n.id)) E(`${N}: duplicate node id`); nodes.set(n.id, n);
      if (!isStr(n.label)) E(`${N}: label missing`); else { if (words(n.label) > 4) E(`${N}: label > 4 words ("${n.label}")`); if (n.label.length > 18 && n.shape !== 'note') W(`${N}: label > 18 chars ("${n.label}")`); checkNums(`${N}.label`, n.label); }
      if (n.icon !== undefined && !ICONS.has(n.icon)) E(`${N}: unknown icon "${n.icon}"`);
      if (n.shape !== undefined && !SHAPES.has(n.shape)) E(`${N}: unknown shape "${n.shape}"`);
      if (n.tier !== undefined && !TIERS.has(n.tier)) E(`${N}: unknown tier "${n.tier}"`);
      if (n.rejected !== undefined && typeof n.rejected !== 'boolean') E(`${N}: rejected must be boolean`);
      if (!Number.isInteger(n.x) || n.x < 0 || n.x > 6 || !Number.isInteger(n.y) || n.y < 0 || n.y > 4) E(`${N}: x/y must be integers in 0–6 × 0–4`);
      else { const k = `${n.x},${n.y}`; if (cells.has(k)) E(`${N}: same cell as "${cells.get(k)}"`); cells.set(k, n.id); }
    }
    // edges
    const edges = new Map();
    for (const [ei, e] of (sc.edges ?? []).entries()) {
      const ED = `${S}.edge[${ei}]${e?.id ? ` "${e.id}"` : ''}`;
      if (!isStr(e?.id)) { E(`${ED}: id missing`); continue; }
      if (edges.has(e.id) || nodes.has(e.id)) E(`${ED}: duplicate id`); edges.set(e.id, e);
      if (!nodes.has(e.from)) E(`${ED}: from "${e.from}" is not a node`);
      if (!nodes.has(e.to)) E(`${ED}: to "${e.to}" is not a node`);
      if (e.from === e.to) E(`${ED}: self-loop`);
      if (e.label !== undefined) { if (words(e.label) > 4) E(`${ED}: label > 4 words`); if (String(e.label).length > 18) W(`${ED}: label > 18 chars ("${e.label}")`); checkNums(`${ED}.label`, e.label); }
      if (e.style !== undefined && !['solid', 'dashed'].includes(e.style)) E(`${ED}: style must be solid|dashed`);
      if (e.rejected !== undefined && typeof e.rejected !== 'boolean') E(`${ED}: rejected must be boolean`);
    }
    // steps
    const shown = new Set();
    if (!Array.isArray(sc.steps) || !sc.steps.length) E(`${S}: steps (points) missing`);
    else if (sc.steps.length > 6) E(`${S}: ${sc.steps.length} points (v1.2: 4–6 per scene)`);
    else if (sc.steps.length < 4) W(`${S}: ${sc.steps.length} points (v1.2: 4–6)`);
    if (Array.isArray(sc.steps) && !sc.steps.some((x) => x?.tag === 'trap' || x?.tag === 'tradeoff')) W(`${S}: no trap/tradeoff point (v1.2 asks for at least one)`);
    for (const [ti, st] of (sc.steps ?? []).entries()) {
      nSteps++;
      const T = `${S}.step[${ti + 1}]`;
      if (!st || typeof st !== 'object') { E(`${T}: not an object`); continue; }
      if (!isStr(st.title)) E(`${T}: title missing`); else { if (words(st.title) > 6) E(`${T}: title > 6 words ("${st.title}")`); checkNums(`${T}.title`, st.title); }
      if (!TAGS.has(st.tag)) E(`${T}: tag "${st.tag}" not in ${[...TAGS].join('|')}`);
      if (!isStr(st.text)) E(`${T}: text missing`);
      else if (!learnText.includes(norm(st.text))) {
        const missing = norm(st.text).split(/(?<=[.!?:;])\s+(?=\S)/).filter((s) => s.length > 2 && !learnText.includes(s));
        if (missing.length) E(`${T}: text not verbatim in lesson — "${missing[0].slice(0, 140)}"`);
        else W(`${T}: text is several verbatim sentences that are not adjacent in the lesson`);
      }
      if (st.keyIdea !== undefined) { if (!isStr(st.keyIdea)) E(`${T}: keyIdea empty`); else { if (words(st.keyIdea) > 25) E(`${T}: keyIdea > 25 words`); checkNums(`${T}.keyIdea`, st.keyIdea); } }
      for (const id of st.show ?? []) { if (!nodes.has(id)) E(`${T}: show "${id}" is not a node`); shown.add(id); }
      for (const id of st.focus ?? []) { if (!nodes.has(id)) E(`${T}: focus "${id}" is not a node`); else if (!shown.has(id)) E(`${T}: focus "${id}" not shown yet`); }
      for (const [fi, f] of (st.flow ?? []).entries()) {
        const e = edges.get(f?.edge);
        if (!e) { E(`${T}.flow[${fi}]: edge "${f?.edge}" not found`); continue; }
        if (f.dir !== undefined && !['fwd', 'back'].includes(f.dir)) E(`${T}.flow[${fi}]: dir must be fwd|back`);
        if (f.kind !== undefined && !PACKETS.has(f.kind)) E(`${T}.flow[${fi}]: kind "${f.kind}" not in ${[...PACKETS].join('|')}`);
        if (!shown.has(e.from) || !shown.has(e.to)) E(`${T}.flow[${fi}]: edge "${e.id}" endpoints not shown yet`);
        if (f.label !== undefined) { if (words(f.label) > 4) E(`${T}.flow[${fi}]: label > 4 words`); checkNums(`${T}.flow[${fi}].label`, f.label); }
      }
      if (st.metrics !== undefined) for (const [k, val] of Object.entries(st.metrics)) {
        if (!metricIds.has(k)) E(`${T}: metric "${k}" not declared on the scene`);
        checkNums(`${T}.metrics.${k}`, String(val));
      }
      if (st.changed !== undefined) (Array.isArray(st.changed) ? st.changed : [null]).forEach((c, i) => {
        if (!isStr(c)) return E(`${T}.changed[${i}] empty`);
        if (!/^[+~−-]\s/.test(c)) E(`${T}.changed[${i}]: must start with "+ ", "~ " or "− "`);
        if (words(c.replace(/^[+~−-]\s*/, '')) > 8) E(`${T}.changed[${i}] > 8 words`);
        checkNums(`${T}.changed[${i}]`, c);
      });
      for (const [ai, a] of (st.annotations ?? []).entries()) {
        if (!nodes.has(a?.node)) E(`${T}.annotations[${ai}]: node "${a?.node}" not found`);
        else if (!shown.has(a.node)) E(`${T}.annotations[${ai}]: node "${a.node}" not shown yet`);
        if (!isStr(a?.text)) E(`${T}.annotations[${ai}]: text missing`); else { if (words(a.text) > 5) E(`${T}.annotations[${ai}] > 5 words`); checkNums(`${T}.annotations[${ai}]`, a.text); }
      }
      checkSource(T, st.source);
    }
    for (const id of nodes.keys()) if (!shown.has(id)) E(`${S}: node "${id}" is never shown at any step`);
    layoutCheck(S, sc, nodes, edges);
  }

  const tag = fixture ? ' (fixture)' : '';
  if (errs.length) {
    failed++;
    console.log(`✗ ${rel}${tag} — ${errs.length} error(s)`);
    for (const m of errs.slice(0, 40)) console.log(`  - ${m}`);
    if (errs.length > 40) console.log(`  … ${errs.length - 40} more`);
  } else console.log(`✓ ${rel}${tag} — ${(v.scenes ?? []).length} scenes, ${nSteps} steps`);
  for (const m of warns) console.log(`  ! ${m}`);
}
console.log(failed ? `visuals: ${failed}/${files.length} file(s) FAILED` : `visuals tests passed — ${files.length} file(s)${nSkip ? ` (${nSkip} skip)` : ''}`);
process.exit(failed ? 1 : 0);
