// Visualize v1.3 kind validators (ENGINE-2) — sequence · cells · map. See docs/VISUALIZE.md § "v1.3 kinds".
// Used by tools/qa/test_visuals.mjs:  import { KIND_VALIDATORS } from './viz_kinds.mjs'; Object.assign(KIND_CHECKS, KIND_VALIDATORS);
// Each validator takes the ctx test_visuals passes: { S, sc, E, W, checkNums, checkSource, isStr, words, learnText, norm }
// and optionally { topic } (the parsed topic JSON) — when present, map `q` texts are also checked against topic.questions.
// The generic point checks (titles, tags, verbatim `text`, keyIdea, numbers, sources, 4–6 points) stay in test_visuals.
import fs from 'node:fs';
import path from 'node:path';

const CONTENT = new URL('../../src/content/', import.meta.url).pathname;
const ICONS = new Set(('user browser phone server lb gateway cache db queue worker cdn dns globe key counter clock chart lock file code cloud shield gear bolt ' +
  'fire pager chart-up chart-down calendar people handshake chat megaphone lightbulb wrench magnifier rocket trophy flag book target warning check money map puzzle heart star').split(' '));
const SHAPES = new Set(['box', 'cylinder', 'hex', 'actor', 'stack', 'note']);
const TIERS = new Set(['edge', 'app', 'data', 'async', 'ext']);
const PACKETS = new Set(['request', 'response', 'async', 'handshake', 'error']);
const FRAMES = new Set(['loop', 'alt', 'opt', 'par']); // alt may carry `else: <message id>` (+ `elseLabel`) — the dashed separator
const STRUCTS = new Set(['array', 'grid', 'list', 'tree', 'graph', 'buckets']);
const PIN_COLORS = new Set(['accent', 'accent-2', 'info', 'warning', 'success', 'danger']);
const isInt = (n) => Number.isInteger(n);
const uniq = (arr, E, where) => { const s = new Set(); for (const x of arr) { if (s.has(x)) E(`${where}: duplicate id "${x}"`); s.add(x); } return s; };

function labelCheck(c, where, s, maxWords = 4, maxChars = 18) {
  if (!c.isStr(s)) return c.E(`${where}: label missing`);
  if (c.words(s) > maxWords) c.E(`${where}: label > ${maxWords} words ("${s}")`);
  else if (s.length > maxChars) c.W(`${where}: label longer than ${maxChars} chars ("${s}") — may crowd the diagram`);
  c.checkNums(where, s);
}

// ---------------------------------------------------------------- sequence
export function checkSequence(c) {
  const { S, sc, E, W, isStr } = c;
  const actors = Array.isArray(sc.actors) ? sc.actors : (E(`${S}: actors missing`), []);
  if (actors.length && (actors.length < 2 || actors.length > 6)) E(`${S}: ${actors.length} actors (need 2–6)`);
  const aIds = uniq(actors.map((a) => a?.id), E, `${S}.actors`);
  actors.forEach((a, i) => {
    const A = `${S}.actor[${i}]${a?.id ? ` "${a.id}"` : ''}`;
    if (!isStr(a?.id)) E(`${A}: id missing`);
    labelCheck(c, A, a?.label);
    if (a?.icon !== undefined && !ICONS.has(a.icon)) E(`${A}: unknown icon "${a.icon}"`);
    if (a?.shape !== undefined && !SHAPES.has(a.shape)) E(`${A}: unknown shape "${a.shape}"`);
    if (a?.tier !== undefined && !TIERS.has(a.tier)) E(`${A}: unknown tier "${a.tier}"`);
  });
  const msgs = Array.isArray(sc.messages) ? sc.messages : (E(`${S}: messages missing`), []);
  if (msgs.length > 14) E(`${S}: ${msgs.length} messages (max 14 — split the scene)`);
  const mIds = uniq(msgs.map((m) => m?.id), E, `${S}.messages`);
  for (const id of mIds) if (aIds.has(id)) E(`${S}: id "${id}" used by an actor and a message`);
  msgs.forEach((m, i) => {
    const M = `${S}.message[${i}]${m?.id ? ` "${m.id}"` : ''}`;
    if (!isStr(m?.id)) E(`${M}: id missing`);
    if (!aIds.has(m?.from)) E(`${M}: from "${m?.from}" is not an actor`);
    if (!aIds.has(m?.to)) E(`${M}: to "${m?.to}" is not an actor`);
    labelCheck(c, M, m?.label);
    if (m?.kind !== undefined && !PACKETS.has(m.kind)) E(`${M}: kind "${m.kind}" not in ${[...PACKETS].join('|')}`);
    for (const b of ['reply', 'async', 'rejected']) if (m?.[b] !== undefined && typeof m[b] !== 'boolean') E(`${M}: ${b} must be boolean`);
    // a reply goes back to its caller: some earlier non-reply message must run to → from
    if (m?.reply === true && m.from !== m.to && !msgs.slice(0, i).some((p) => p && !p.reply && p.from === m.to && p.to === m.from))
      E(`${M}: reply ${m.from} → ${m.to} has no earlier call ${m.to} → ${m.from} (a reply must go back to its caller)`);
  });
  (sc.frames ?? []).forEach((f, i) => {
    const F = `${S}.frame[${i}]`;
    if (!mIds.has(f?.from) || !mIds.has(f?.to)) E(`${F}: from/to must be message ids`);
    if (f?.kind !== undefined && !FRAMES.has(f.kind)) E(`${F}: kind "${f.kind}" not in ${[...FRAMES].join('|')}`);
    if (f?.label !== undefined) labelCheck(c, F, f.label);
    if (f?.else !== undefined) {
      const lo = Math.min(msgs.findIndex((m) => m?.id === f.from), msgs.findIndex((m) => m?.id === f.to));
      const hi = Math.max(msgs.findIndex((m) => m?.id === f.from), msgs.findIndex((m) => m?.id === f.to));
      const e = msgs.findIndex((m) => m?.id === f.else);
      if (f.kind !== 'alt') E(`${F}: "else" is only for kind "alt"`);
      if (e < 0) E(`${F}: else "${f.else}" is not a message`); else if (e <= lo || e > hi) E(`${F}: else "${f.else}" must be a message inside the frame, after its first one`);
    }
    if (f?.elseLabel !== undefined) { if (f.else === undefined) E(`${F}: elseLabel needs else`); labelCheck(c, `${F}.elseLabel`, f.elseLabel); }
  });
  (sc.activations ?? []).forEach((a, i) => {
    const A = `${S}.activation[${i}]`;
    if (!aIds.has(a?.actor)) E(`${A}: actor "${a?.actor}" not found`);
    if (!mIds.has(a?.from) || !mIds.has(a?.to)) E(`${A}: from/to must be message ids`);
  });
  const used = new Set();
  (sc.steps ?? []).forEach((st, ti) => {
    const T = `${S}.step[${ti + 1}]`;
    if (!st || typeof st !== 'object') return;
    if (st.msgs !== undefined && !Array.isArray(st.msgs)) E(`${T}: msgs must be an array of message ids`);
    for (const id of st.msgs ?? []) { if (!mIds.has(id)) E(`${T}: msgs "${id}" is not a message`); used.add(id); }
    for (const id of st.focus ?? []) if (!aIds.has(id)) E(`${T}: focus "${id}" is not an actor`);
    if (!(st.msgs ?? []).length && !(st.focus ?? []).length) E(`${T}: a point needs msgs (or focus actors) to highlight`);
    (st.annotations ?? []).forEach((a, ai) => {
      const N = `${T}.annotations[${ai}]`;
      if (a?.msg !== undefined ? !mIds.has(a.msg) : !aIds.has(a?.node)) E(`${N}: needs "msg" (message id) or "node" (actor id)`);
      if (!isStr(a?.text)) E(`${N}: text missing`); else if (c.words(a.text) > 5) E(`${N}: > 5 words`);
    });
  });
  for (const id of mIds) if (!used.has(id)) W(`${S}: message "${id}" is not in any point`);
  if (!msgs.some((m) => m?.rejected) && !(sc.steps ?? []).some((s) => s?.tag === 'trap')) W(`${S}: no rejected message and no trap point`);
}

// ---------------------------------------------------------------- cells
function cellsShape(sc) {
  const s = sc.structure;
  if (s === 'array' || s === 'list') return { refs: (sc.cells ?? []).map((_, i) => String(i)), n: (sc.cells ?? []).length };
  if (s === 'grid') return { refs: (sc.rows ?? []).flatMap((r, i) => (Array.isArray(r) ? r : []).map((_, j) => `${i},${j}`)) };
  if (s === 'buckets') return { refs: (sc.buckets ?? []).flatMap((ch, b) => (Array.isArray(ch) ? ch : []).map((_, j) => `${b},${j}`)) };
  return { refs: (sc.nodes ?? []).map((_, i) => String(i)) };
}
const refKey = (r) => (Array.isArray(r) && r.length === 2 && r.every(isInt) ? `${r[0]},${r[1]}` : isInt(r) ? String(r) : null);

export function checkCells(c) {
  const { S, sc, E, W, isStr } = c;
  if (!STRUCTS.has(sc.structure)) { E(`${S}: structure "${sc.structure}" not in ${[...STRUCTS].join('|')}`); return; }
  const strArr = (a, where, min, max) => {
    if (!Array.isArray(a)) return E(`${where}: must be an array`);
    if (a.length < min || a.length > max) E(`${where}: ${a.length} items (need ${min}–${max})`);
    a.forEach((v, i) => { if (typeof v !== 'string') E(`${where}[${i}]: values are strings`); else if (v.length > 6) W(`${where}[${i}]: "${v}" is long for a cell`); });
  };
  const s = sc.structure;
  if (s === 'array' || s === 'list') strArr(sc.cells, `${S}.cells`, 1, s === 'list' ? 8 : 14);
  if (s === 'grid') {
    if (!Array.isArray(sc.rows) || sc.rows.length < 1 || sc.rows.length > 10) E(`${S}.rows: need 1–10 rows`);
    else sc.rows.forEach((r, i) => strArr(r, `${S}.rows[${i}]`, 1, 12));
    for (const k of ['rowLabels', 'colLabels']) if (sc[k] !== undefined) strArr(sc[k], `${S}.${k}`, 0, 12);
  }
  if (s === 'buckets') {
    if (!Array.isArray(sc.buckets) || sc.buckets.length < 1 || sc.buckets.length > 10) E(`${S}.buckets: need 1–10 buckets`);
    else sc.buckets.forEach((b, i) => strArr(b, `${S}.buckets[${i}]`, 0, 6));
    if (sc.bucketLabels !== undefined) strArr(sc.bucketLabels, `${S}.bucketLabels`, 0, 10);
  }
  if (s === 'tree' || s === 'graph') {
    const ns = sc.nodes;
    if (!Array.isArray(ns) || ns.length < 1 || ns.length > 15) E(`${S}.nodes: need 1–15 nodes`);
    else {
      const cellsAt = new Set();
      let roots = 0;
      ns.forEach((n, i) => {
        const N = `${S}.nodes[${i}]`;
        if (typeof n?.v !== 'string') E(`${N}: v (string value) missing`);
        if (s === 'tree') {
          if (n.parent === undefined || n.parent === -1) roots++;
          else if (!isInt(n.parent) || n.parent < 0 || n.parent >= ns.length || n.parent === i) E(`${N}: parent must be another node index`);
          if (n.side !== undefined && !['L', 'R'].includes(n.side)) E(`${N}: side must be L|R`);
        } else {
          if (!isInt(n.x) || !isInt(n.y) || n.x < 0 || n.x > 6 || n.y < 0 || n.y > 4) E(`${N}: x/y must be integers in 0–6 × 0–4`);
          else { const k = `${n.x},${n.y}`; if (cellsAt.has(k)) E(`${N}: same cell as another node`); cellsAt.add(k); }
        }
      });
      if (s === 'tree' && roots !== 1) E(`${S}: tree needs exactly one root (node without parent), found ${roots}`);
      if (s === 'tree') { // no cycles + ≤ 1 L / ≤ 1 R per parent
        ns.forEach((n, i) => { let p = n.parent, hops = 0; while (isInt(p) && p >= 0 && hops <= ns.length) { p = ns[p]?.parent; hops++; } if (hops > ns.length) E(`${S}.nodes[${i}]: parent chain loops`); });
        const sides = new Set(); ns.forEach((n, i) => { if (n.side) { const k = `${n.parent}${n.side}`; if (sides.has(k)) E(`${S}.nodes[${i}]: parent ${n.parent} already has a ${n.side} child`); sides.add(k); } });
      }
    }
    if (s === 'graph') (sc.edges ?? []).forEach((e, i) => {
      const G = `${S}.edges[${i}]`;
      if (!isInt(e?.from) || !isInt(e?.to) || e.from < 0 || e.to < 0 || e.from >= (ns?.length ?? 0) || e.to >= (ns?.length ?? 0) || e.from === e.to) E(`${G}: from/to must be two different node indexes`);
      if (e?.label !== undefined) labelCheck(c, G, e.label, 3, 8);
      if (e?.directed !== undefined && typeof e.directed !== 'boolean') E(`${G}: directed must be boolean`);
    });
  }
  const { refs } = cellsShape(sc);
  const refSet = new Set(refs);
  if (s === 'buckets') (sc.buckets ?? []).forEach((_, b) => refSet.add(`b${b}`));
  const pIds = uniq((sc.pointers ?? []).map((p) => p?.id), E, `${S}.pointers`);
  (sc.pointers ?? []).forEach((p, i) => {
    const P = `${S}.pointers[${i}]`;
    if (!isStr(p?.id)) E(`${P}: id missing`);
    labelCheck(c, P, p?.label, 1, 8);
    if (p?.color !== undefined && !PIN_COLORS.has(p.color)) E(`${P}: color "${p.color}" not in ${[...PIN_COLORS].join('|')}`);
  });
  if ((sc.pointers ?? []).length > 4) W(`${S}: ${(sc.pointers ?? []).length} pointers — keep it to ≤ 4 for legibility`);
  const vIds = uniq((sc.vars ?? []).map((v) => v?.id), E, `${S}.vars`);
  (sc.vars ?? []).forEach((v, i) => labelCheck(c, `${S}.vars[${i}]`, v?.label, 2, 10));
  if (sc.complexity !== undefined) {
    if (!Array.isArray(sc.complexity) || sc.complexity.length > 3) E(`${S}.complexity: array of ≤ 3 {label, value}`);
    else sc.complexity.forEach((x, i) => {
      labelCheck(c, `${S}.complexity[${i}]`, x?.label, 2, 10);
      if (!isStr(x?.value) || !/^O\(.+\)$/.test(x.value)) E(`${S}.complexity[${i}]: value must look like O(...)`);
      else if (!c.learnText.includes(c.norm(x.value))) E(`${S}.complexity[${i}]: "${x.value}" does not appear in the lesson`);
    });
  } else W(`${S}: no complexity chips`);
  if (sc.overview !== undefined && (!isInt(sc.overview) || sc.overview < 0 || sc.overview >= (sc.steps ?? []).length)) E(`${S}: overview must be a point index`);
  if (sc.showIndex !== undefined && typeof sc.showIndex !== 'boolean') E(`${S}: showIndex must be boolean`);

  (sc.steps ?? []).forEach((st, ti) => {
    const T = `${S}.step[${ti + 1}]`;
    if (!st || typeof st !== 'object') return;
    const R = (r, where) => { const k = refKey(r); if (k === null || !refSet.has(k)) E(`${T}.${where}: ${JSON.stringify(r)} is not a cell of this ${s}`); };
    for (const [p, r] of Object.entries(st.at ?? {})) { if (!pIds.has(p)) E(`${T}.at: pointer "${p}" not declared`); if (r !== null) R(r, `at.${p}`); }
    for (const f of ['hl', 'dim', 'ok', 'bad']) { if (st[f] !== undefined && !Array.isArray(st[f])) E(`${T}.${f}: must be an array`); for (const r of st[f] ?? []) R(r, f); }
    for (const [k, v] of Object.entries(st.values ?? {})) { if (!refSet.has(k.replace(/\s+/g, ''))) E(`${T}.values: "${k}" is not a cell`); if (typeof v !== 'string') E(`${T}.values.${k}: must be a string`); }
    if (st.cells !== undefined) { if (!(s === 'array' || s === 'list')) E(`${T}.cells: only for array/list`); else { strArr(st.cells, `${T}.cells`, 1, 14); if (st.cells.length !== (sc.cells ?? []).length) E(`${T}.cells: must keep the scene's length (${(sc.cells ?? []).length})`); } }
    if (st.range !== undefined) { if (!['array', 'list', 'grid'].includes(s)) E(`${T}.range: only for array/list/grid`); R(st.range?.from, 'range.from'); R(st.range?.to, 'range.to'); if (st.range?.label !== undefined) labelCheck(c, `${T}.range`, st.range.label, 3, 14); }
    if (st.edges !== undefined) {
      if (!['tree', 'graph'].includes(s)) E(`${T}.edges: only for tree/graph`);
      const has = (a, b) => s === 'tree' ? (sc.nodes?.[b]?.parent === a || sc.nodes?.[a]?.parent === b) : (sc.edges ?? []).some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
      for (const e of st.edges) if (!Array.isArray(e) || e.length !== 2 || !has(e[0], e[1])) E(`${T}.edges: ${JSON.stringify(e)} is not an edge`);
    }
    if (st.links !== undefined) {
      if (s !== 'list') E(`${T}.links: only for list`);
      for (const [k, v] of Object.entries(st.links)) { if (!refSet.has(k)) E(`${T}.links: "${k}" is not a node`); if (v !== null && !refSet.has(String(v))) E(`${T}.links.${k}: target must be a node index or null`); }
    }
    for (const [k, v] of Object.entries(st.vars ?? {})) { if (!vIds.has(k)) E(`${T}.vars: "${k}" not declared on the scene`); if (typeof v !== 'string') E(`${T}.vars.${k}: must be a string`); }
    if (st.note !== undefined) { if (!isStr(st.note)) E(`${T}: note empty`); else if (c.words(st.note) > 9) E(`${T}: note > 9 words`); }
    if (!['at', 'hl', 'dim', 'ok', 'bad', 'range', 'edges', 'links', 'values', 'cells', 'note'].some((f) => st[f] !== undefined)) W(`${T}: snapshot changes nothing in the picture`);
  });
}

// ---------------------------------------------------------------- map
let _visuals = null, _topics = null;
const slugify = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[`*_]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'section';
function anchorsOf(topic) {
  const used = new Set();
  for (const b of topic.learn ?? []) {
    if (b?.type !== 'heading') continue;
    let id = b.id ? slugify(String(b.id)) : slugify(String(b.text ?? '')); const base = id; let n = 2;
    while (used.has(id) || id === 'questions' || id === 'related') id = `${base}-${n++}`;
    used.add(id);
  }
  const qs = topic.questions ?? [];
  if (qs.length) used.add('questions');
  qs.forEach((q, i) => used.add(`q-${q.id ? String(q.id).replace(/^q-/, '') : String(i + 1)}`));
  return used;
}
function loadTopics() {
  if (_topics) return _topics;
  _topics = new Map();
  const walk = (d) => { if (!fs.existsSync(d)) return; for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (p.endsWith('.json')) { try { const t = JSON.parse(fs.readFileSync(p, 'utf8')); if (t?.subject && t?.slug) _topics.set(`${t.subject}/${t.slug}`, t); } catch { /* other QA */ } } } };
  walk(path.join(CONTENT, 'topics'));
  return _topics;
}
function loadVisuals() {
  if (_visuals) return _visuals;
  _visuals = new Set();
  const root = path.join(CONTENT, 'visuals');
  if (fs.existsSync(root)) for (const s of fs.readdirSync(root)) { if (s.startsWith('_')) continue; const d = path.join(root, s); if (fs.statSync(d).isDirectory()) for (const f of fs.readdirSync(d)) if (f.endsWith('.json')) _visuals.add(`${s}/${f.replace(/\.json$/, '')}`); }
  return _visuals;
}
/** Validates a map chip href: "#anchor" (this lesson), "/learn/<s>/<slug>/[#anchor]", "/visualize/<s>/<slug>/". Returns an error string or null. */
export function checkHref(h, selfAnchors) {
  if (typeof h !== 'string' || !h) return 'href empty';
  if (h.startsWith('#')) return selfAnchors && !selfAnchors.has(h.slice(1)) ? `anchor "${h}" not in this lesson` : null;
  const m = /^\/(learn|visualize|revise)\/([a-z0-9-]+)\/([a-z0-9-]+)\/(#[^\s]+)?$/.exec(h);
  if (!m) return `href "${h}" must be "#anchor", "/learn/<subject>/<slug>/[#anchor]" or "/visualize/<subject>/<slug>/"`;
  const id = `${m[2]}/${m[3]}`, t = loadTopics().get(id);
  if (!t) return `href "${h}": topic ${id} not found`;
  if (m[1] === 'visualize' && !loadVisuals().has(id)) return `href "${h}": ${id} has no visual yet`;
  if (m[4] && !anchorsOf(t).has(m[4].slice(1))) return `href "${h}": anchor not found in ${id}`;
  return null;
}

export function checkMap(c) {
  const { S, sc, E, W, isStr } = c;
  const cls = Array.isArray(sc.clusters) ? sc.clusters : (E(`${S}: clusters missing`), []);
  if (cls.length && (cls.length < 3 || cls.length > 7)) (cls.length < 2 || cls.length > 8 ? E : W)(`${S}: ${cls.length} clusters (spec: 3–7)`);
  const cIds = uniq(cls.map((x) => x?.id), E, `${S}.clusters`);
  cls.forEach((x, i) => {
    const C = `${S}.cluster[${i}]${x?.id ? ` "${x.id}"` : ''}`;
    if (!isStr(x?.id)) E(`${C}: id missing`);
    labelCheck(c, C, x?.label, 4, 20);
    if (x?.icon !== undefined && !ICONS.has(x.icon)) E(`${C}: unknown icon "${x.icon}"`);
    if (x?.tier !== undefined && !TIERS.has(x.tier)) E(`${C}: unknown tier "${x.tier}"`);
  });
  if (sc.center !== undefined) { labelCheck(c, `${S}.center`, sc.center?.label, 5, 24); if (sc.center?.icon !== undefined && !ICONS.has(sc.center.icon)) E(`${S}.center: unknown icon "${sc.center.icon}"`); }
  const qs = Array.isArray(sc.questions) ? sc.questions : (E(`${S}: questions missing`), []);
  if (qs.length > 24) E(`${S}: ${qs.length} question chips (max 24 — split into scenes)`);
  const qIds = uniq(qs.map((q) => q?.id), E, `${S}.questions`);
  for (const id of qIds) if (cIds.has(id)) E(`${S}: id "${id}" used by a cluster and a question`);
  const per = new Map();
  const selfAnchors = c.topic ? anchorsOf(c.topic) : null;
  const qCorpus = c.topic ? c.learnText + ' \n ' + (c.topic.questions ?? []).map((q) => c.norm(q.q ?? '')).join(' \n ') : c.learnText;
  qs.forEach((q, i) => {
    const Q = `${S}.question[${i}]${q?.id ? ` "${q.id}"` : ''}`;
    if (!isStr(q?.id)) E(`${Q}: id missing`);
    if (!cIds.has(q?.cluster)) E(`${Q}: cluster "${q?.cluster}" not found`); else per.set(q.cluster, (per.get(q.cluster) ?? 0) + 1);
    labelCheck(c, Q, q?.label, 6, 30);
    if (q?.n !== undefined && !/^Q\d+$/.test(String(q.n))) E(`${Q}: n must look like "Q12"`);
    if (q?.q !== undefined) { if (!isStr(q.q)) E(`${Q}: q empty`); else if (!qCorpus.includes(c.norm(q.q))) E(`${Q}: q is not a verbatim question from the topic ("${q.q.slice(0, 80)}")`); }
    if (q?.href !== undefined) {
      const err = checkHref(q.href, selfAnchors);
      if (err) E(`${Q}: ${err}`);
      else if (q.href.startsWith('#') && !selfAnchors) c.checkSource(`${Q}.href`, q.href.slice(1));
    }
  });
  for (const id of cIds) { const n = per.get(id) ?? 0; if (!n) E(`${S}: cluster "${id}" has no questions`); else if (n > 8) W(`${S}: cluster "${id}" has ${n} questions (≤ 8 reads best)`); }
  const lit = new Set();
  (sc.steps ?? []).forEach((st, ti) => {
    const T = `${S}.step[${ti + 1}]`;
    if (!st || typeof st !== 'object') return;
    for (const id of st.clusters ?? []) { if (!cIds.has(id)) E(`${T}: clusters "${id}" not found`); lit.add(id); }
    for (const id of st.questions ?? []) { if (!qIds.has(id)) E(`${T}: questions "${id}" not found`); else lit.add(qs.find((q) => q.id === id).cluster); }
    if (!(st.clusters ?? []).length && !(st.questions ?? []).length) E(`${T}: a point needs clusters and/or questions to highlight`);
  });
  for (const id of cIds) if (!lit.has(id)) W(`${S}: cluster "${id}" is never highlighted by a point`);
}

export const KIND_VALIDATORS = { sequence: checkSequence, cells: checkCells, map: checkMap };
export default KIND_VALIDATORS;
