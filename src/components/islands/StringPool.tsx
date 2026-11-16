import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import './StringPool.css';

/* ------------------------------------------------------------------ *
 * A tiny interpreter for the String subset taught in Lecture 25.      *
 * The whole program is run up front into frames (one per line), so    *
 * stepping, jumping and going back are all just "show frame i".       *
 * ------------------------------------------------------------------ */

type Obj = { id: number; text: string; pooled: boolean };
type Variable = { name: string; obj: number; final: boolean; konst: string | null };
type Out = { line: number; code: string; value: string; why: string };
type Frame = {
  line: number | null; // index into raw lines of the statement just executed
  objs: Obj[];
  vars: Variable[];
  out: Out[];
  text: string;
  created: number[];
  touched: string[];
  total: number; // String objects created so far
};
type Program = { lines: string[]; exec: number[]; frames: Frame[] };

const PRESETS: { name: string; code: string }[] = [
  {
    name: 'Literal vs new String',
    code: `String a = "hi";
String b = "hi";
String c = new String("hi");
System.out.println(a == b);
System.out.println(a == c);
System.out.println(a.equals(c));
System.out.println(a == c.intern());`,
  },
  {
    name: 'intern() on a heap-only String',
    code: `String s = new String("a") + new String("b");
String t = s.intern();
String u = "ab";
System.out.println(s == t);
System.out.println(t == u);`,
  },
  {
    name: 'Concatenation: compile time vs runtime',
    code: `String a = "ja" + "va";
System.out.println(a == "java");
String p = "ja";
String b = p + "va";
System.out.println(b == "java");
final String q = "ja";
String c = q + "va";
System.out.println(c == "java");`,
  },
  {
    name: 'How many objects: new String("abc")?',
    code: `String x = new String("abc");
String y = new String("abc");
System.out.println(x == y);
System.out.println(x.equals(y));
String z = "abc";
System.out.println(x == z);
System.out.println(x.intern() == z);`,
  },
];

/* ------------------------------ parsing ------------------------------ */
const LIT = /^"((?:[^"\\]|\\.)*)"$/;
const IDENT = /^[A-Za-z_]\w*$/;

/** index of `token` at paren depth 0 and outside string literals, or -1 */
function topIndex(s: string, token: string, from = 0): number {
  let q = false, d = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
    if (c === '"') { q = true; continue; }
    if (c === '(') d++;
    else if (c === ')') d--;
    else if (d === 0 && i >= from && s.startsWith(token, i)) return i;
  }
  return -1;
}
function splitTop(s: string, token: string): string[] {
  const parts: string[] = [];
  let rest = s;
  for (;;) {
    const i = topIndex(rest, token);
    if (i < 0) { parts.push(rest.trim()); return parts; }
    parts.push(rest.slice(0, i).trim());
    rest = rest.slice(i + token.length);
  }
}
function stripComment(line: string): string {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
    if (c === '"') q = true;
    else if (c === '/' && line[i + 1] === '/') return line.slice(0, i);
  }
  return line;
}
function stripParens(s: string): string {
  s = s.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let d = 0, whole = true, q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\') i++; else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      else if (c === '(') d++;
      else if (c === ')') { d--; if (d === 0 && i < s.length - 1) { whole = false; break; } }
    }
    if (!whole) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}
const unescape = (t: string) => t.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c));

type Ctx = { objs: Obj[]; vars: Variable[]; notes: string[]; created: number[]; next: { id: number }; total: { n: number } };

function constText(s: string, ctx: Ctx): string | null {
  s = stripParens(s);
  const parts = splitTop(s, '+');
  if (parts.length > 1) {
    let out = '';
    for (const p of parts) { const t = constText(p, ctx); if (t === null) return null; out += t; }
    return out;
  }
  const m = LIT.exec(s);
  if (m) return unescape(m[1]);
  if (IDENT.test(s)) { const v = ctx.vars.find((x) => x.name === s); return v ? v.konst : null; }
  return null;
}
const q = (t: string) => `"${t}"`;
function newObj(ctx: Ctx, text: string, pooled: boolean): Obj {
  const o = { id: ctx.next.id++, text, pooled };
  ctx.objs.push(o); ctx.created.push(o.id); ctx.total.n++;
  return o;
}
function poolLit(ctx: Ctx, text: string): Obj {
  const hit = ctx.objs.find((o) => o.pooled && o.text === text);
  if (hit) { ctx.notes.push(`The literal ${q(text)} is already in the String pool, so @${hit.id} is reused (no new object).`); return hit; }
  const o = newObj(ctx, text, true);
  ctx.notes.push(`The literal ${q(text)} is not in the pool yet: one pooled object @${o.id} is created.`);
  return o;
}
function evalStr(s: string, ctx: Ctx, runtimeOperand = false): { text: string; obj: Obj | null } {
  s = stripParens(s);
  const parts = splitTop(s, '+');
  if (parts.length > 1) {
    const ct = constText(s, ctx);
    if (ct !== null) {
      ctx.notes.push('Every operand is a compile-time constant, so javac folds the + into ONE literal at compile time.');
      const o = poolLit(ctx, ct);
      return { text: ct, obj: o };
    }
    const vals = parts.map((p) => evalStr(p, ctx, true));
    const text = vals.map((v) => v.text).join('');
    const o = newObj(ctx, text, false);
    ctx.notes.push(`At least one operand is only known at runtime, so + builds a NEW String ${q(text)} on the heap (@${o.id}) through StringBuilder or invokedynamic. It is not pooled automatically.`);
    return { text, obj: o };
  }
  const lit = LIT.exec(s);
  if (lit) {
    const text = unescape(lit[1]);
    if (runtimeOperand) return { text, obj: null };
    return { text, obj: poolLit(ctx, text) };
  }
  const iv = /^(.+)\.intern\(\)$/.exec(s);
  if (iv) {
    const base = evalStr(iv[1], ctx);
    const hit = ctx.objs.find((o) => o.pooled && o.text === base.text);
    if (hit) { ctx.notes.push(`intern(): the pool already has ${q(base.text)} (@${hit.id}), so that pooled instance is returned.`); return { text: base.text, obj: hit }; }
    if (base.obj) {
      base.obj.pooled = true;
      ctx.notes.push(`intern(): ${q(base.text)} is not in the pool, so (Java 7+) the pool now holds a reference to @${base.obj.id} itself and returns it.`);
    }
    return { text: base.text, obj: base.obj };
  }
  const nw = /^new\s+String\((.*)\)$/.exec(s);
  if (nw) {
    const inner = evalStr(nw[1], ctx);
    const o = newObj(ctx, inner.text, false);
    ctx.notes.push(`new String(...) always allocates a separate heap object @${o.id} with the same characters. It does not touch the pool.`);
    return { text: inner.text, obj: o };
  }
  if (IDENT.test(s)) {
    const v = ctx.vars.find((x) => x.name === s);
    if (!v) throw new Error(`unknown variable "${s}"`);
    const o = ctx.objs.find((x) => x.id === v.obj)!;
    return { text: o.text, obj: o };
  }
  throw new Error(`unsupported expression: ${s}`);
}
function evalValue(s: string, ctx: Ctx): { value: string; why: string } {
  s = stripParens(s);
  for (const op of ['==', '!=']) {
    const i = topIndex(s, op);
    if (i > 0) {
      const l = evalStr(s.slice(0, i), ctx), r = evalStr(s.slice(i + 2), ctx);
      const same = l.obj !== null && l.obj === r.obj;
      const v = op === '==' ? same : !same;
      const lid = l.obj ? `@${l.obj.id}` : '?', rid = r.obj ? `@${r.obj.id}` : '?';
      return {
        value: String(v),
        why: `${op} compares REFERENCES: ${lid} vs ${rid}, ${same ? 'the same object' : 'different objects'}${l.text === r.text && !same ? ' (equal characters do not matter)' : ''}.`,
      };
    }
  }
  const eq = /^(.+)\.equals\((.+)\)$/.exec(s);
  if (eq) {
    const l = evalStr(eq[1], ctx), r = evalStr(eq[2], ctx);
    const v = l.text === r.text;
    return { value: String(v), why: `equals compares CHARACTERS: ${q(l.text)} vs ${q(r.text)}, ${v ? 'identical content' : 'different content'}. References are irrelevant.` };
  }
  const v = evalStr(s, ctx);
  return { value: q(v.text), why: `The expression evaluates to the String ${q(v.text)}.` };
}

function build(code: string): Program {
  const lines = code.replace(/\r/g, '').split('\n');
  if (lines.length > 16) throw new Error('at most 16 lines');
  const ctx: Ctx = { objs: [], vars: [], notes: [], created: [], next: { id: 1 }, total: { n: 0 } };
  const out: Out[] = [];
  const frames: Frame[] = [];
  const exec: number[] = [];
  const snap = (line: number | null, text: string, created: number[], touched: string[]): Frame => ({
    line, text, created, touched, total: ctx.total.n,
    objs: ctx.objs.map((o) => ({ ...o })), vars: ctx.vars.map((v) => ({ ...v })), out: out.map((o) => ({ ...o })),
  });
  frames.push(snap(null, 'Ready. Step through the program: each line runs one statement and the heap and references update.', [], []));

  lines.forEach((raw, li) => {
    const src = stripComment(raw).trim();
    if (!src) return;
    ctx.notes = []; ctx.created = [];
    const fail = (m: string) => { throw new Error(`line ${li + 1}: ${m}`); };
    if (!src.endsWith(';')) fail('missing ";"');
    const body = src.slice(0, -1).trim();
    let touched: string[] = [];
    try {
      let m: RegExpExecArray | null;
      if ((m = /^(final\s+)?String\s+(\w+)\s*=(?!=)\s*(.+)$/.exec(body))) {
        const name = m[2];
        if (ctx.vars.some((v) => v.name === name)) fail(`variable "${name}" is already defined`);
        const konst = m[1] ? constText(m[3], ctx) : null;
        const v = evalStr(m[3], ctx);
        ctx.vars.push({ name, obj: v.obj!.id, final: !!m[1], konst });
        touched = [name];
        ctx.notes.push(`${m[1] ? 'final ' : ''}${name} now points to @${v.obj!.id}${konst !== null ? ' (a constant variable: javac inlines it in later + expressions)' : ''}.`);
      } else if ((m = /^(\w+)\s*=(?!=)\s*(.+)$/.exec(body))) {
        const v = ctx.vars.find((x) => x.name === m![1]);
        if (!v) fail(`unknown variable "${m[1]}"`);
        const r = evalStr(m[2], ctx);
        v!.obj = r.obj!.id; v!.konst = null;
        touched = [m[1]];
        ctx.notes.push(`${m[1]} now points to @${r.obj!.id}.`);
      } else {
        const pr = /^System\.out\.println\((.+)\)$/.exec(body);
        const r = evalValue(pr ? pr[1] : body, ctx);
        out.push({ line: li, code: pr ? pr[1].trim() : body, value: r.value, why: r.why });
        ctx.notes.push(`Result: ${pr ? pr[1].trim() : body} is ${r.value}. ${r.why}`);
      }
    } catch (e) {
      throw new Error(e instanceof Error && e.message.startsWith('line ') ? e.message : `line ${li + 1}: ${(e as Error).message}`);
    }
    const made = ctx.created.length;
    const tail = made ? ` String objects created by this line: ${made}.` : ' No new object was created.';
    exec.push(li);
    frames.push(snap(li, `${ctx.notes.join(' ')}${tail}`, [...ctx.created], touched));
  });
  if (!exec.length) throw new Error('no statements');
  return { lines, exec, frames };
}

/* -------------------------------- UI -------------------------------- */
const COLORS = ['var(--accent)', 'var(--info)', 'var(--accent-2)', 'var(--warning)', 'var(--success)', 'var(--danger)'];
type Arrow = { d: string; color: string; id: string };

const prefersReduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function StringPool() {
  const [preset, setPreset] = useState(0);
  const [draft, setDraft] = useState(PRESETS[0].code);
  const [prog, setProg] = useState<Program>(() => build(PRESETS[0].code));
  const [err, setErr] = useState<string | null>(null);
  const [i, setI] = useState(0); // number of executed statements
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const wrap = useRef<HTMLDivElement>(null);

  const load = (src: string, presetIdx: number | null) => {
    try {
      const p = build(src);
      setProg(p); setDraft(src); setErr(null); setI(0); setPlaying(false);
      if (presetIdx !== null) setPreset(presetIdx);
    } catch (e) { setErr((e as Error).message); }
  };

  const last = prog.frames.length - 1;
  const fr = prog.frames[Math.min(i, last)];

  useEffect(() => {
    if (!playing) return;
    if (i >= last) { setPlaying(false); return; }
    const t = setTimeout(() => setI((v) => Math.min(v + 1, last)), 1500 / speed);
    return () => clearTimeout(t);
  }, [playing, i, last, speed]);

  const toggle = () => {
    if (playing) { setPlaying(false); return; }
    if (prefersReduced()) { setI(last); return; }
    if (i >= last) setI(0);
    setPlaying(true);
  };

  // measure reference arrows (variable chip -> object card)
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const base = el.getBoundingClientRect();
      const next: Arrow[] = [];
      const perObj: Record<number, number> = {};
      fr.vars.forEach((v, k) => {
        const a = el.querySelector(`[data-var="${v.name}"]`) as HTMLElement | null;
        const b = el.querySelector(`[data-obj="${v.obj}"]`) as HTMLElement | null;
        if (!a || !b) return;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const n = (perObj[v.obj] = (perObj[v.obj] ?? 0) + 1) - 1;
        const off = n * 7;
        let d: string;
        if (ra.right + 8 < rb.left) {
          const x1 = ra.right - base.left, y1 = ra.top + ra.height / 2 - base.top;
          const x2 = rb.left - base.left - 2, y2 = Math.min(rb.bottom - 4, rb.top + 12 + off) - base.top;
          const c = Math.max(24, (x2 - x1) / 2);
          d = `M${x1} ${y1} C${x1 + c} ${y1} ${x2 - c} ${y2} ${x2} ${y2}`;
        } else {
          const x1 = ra.left + ra.width / 2 - base.left, y1 = ra.bottom - base.top;
          const x2 = Math.min(rb.right - 8, rb.left + 14 + off * 2) - base.left, y2 = rb.top - base.top - 2;
          const c = Math.max(24, (y2 - y1) / 2);
          d = `M${x1} ${y1} C${x1} ${y1 + c} ${x2} ${y2 - c} ${x2} ${y2}`;
        }
        next.push({ d, color: COLORS[k % COLORS.length], id: `${v.name}-${v.obj}` });
      });
      setArrows((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => { ro?.disconnect(); window.removeEventListener('resize', measure); };
  }, [fr, prog]);

  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); setPlaying(false); setI((v) => Math.min(last, v + 1)); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); setPlaying(false); setI((v) => Math.max(0, v - 1)); }
  };

  const pooled = fr.objs.filter((o) => o.pooled);
  const heap = fr.objs.filter((o) => !o.pooled);
  const varsOf = (id: number) => fr.vars.filter((v) => v.obj === id);
  const colorOf = (name: string) => COLORS[fr.vars.findIndex((v) => v.name === name) % COLORS.length];

  const Card = (o: Obj) => (
    <div class={`string-pool-obj ${fr.created.includes(o.id) ? 'is-new' : ''}`} data-obj={o.id} key={o.id}>
      <span class="at">@{o.id}</span>
      <code class="txt">{q(o.text)}</code>
      <span class="refs">
        {varsOf(o.id).map((v) => <b key={v.name} style={{ '--vc': colorOf(v.name) }}>{v.name}</b>)}
      </span>
    </div>
  );

  return (
    <div class="string-pool" onKeyDown={onKey}>
      <div class="string-pool-toolbar">
        <label class="string-pool-preset">
          Preset
          <select value={String(preset)} onChange={(e) => { const k = Number((e.currentTarget as HTMLSelectElement).value); load(PRESETS[k].code, k); }}>
            {PRESETS.map((p, k) => <option value={k} key={p.name}>{p.name}</option>)}
          </select>
        </label>
        <span class="string-pool-total">String objects created: <b>{fr.total}</b></span>
      </div>

      <div class="string-pool-grid" ref={wrap}>
        <div class="string-pool-code">
          <h4>Code (click a line to run up to it)</h4>
          <ol aria-label="Program lines">
            {prog.lines.map((ln, li) => {
              const k = prog.exec.indexOf(li);
              const done = k >= 0 && k < i;
              const cur = fr.line === li;
              const next = k === i && k >= 0;
              return (
                <li key={li} class={`${cur ? 'is-cur' : ''} ${done ? 'is-done' : ''} ${next ? 'is-next' : ''}`}>
                  {k >= 0 ? (
                    <button type="button" aria-current={cur ? 'step' : undefined} onClick={() => { setPlaying(false); setI(k + 1); }}>
                      <span class="mark" aria-hidden="true">{cur ? '▶' : next ? '·' : ''}</span>
                      <code>{ln}</code>
                    </button>
                  ) : (
                    <div class="blank"><span class="mark" /><code>{ln || ' '}</code></div>
                  )}
                </li>
              );
            })}
          </ol>
        </div>

        <div class="string-pool-stack">
          <h4>Stack (variables)</h4>
          {fr.vars.length === 0 && <p class="muted">No variables yet.</p>}
          {fr.vars.map((v) => (
            <div key={v.name} class={`string-pool-var ${fr.touched.includes(v.name) ? 'is-touched' : ''}`} data-var={v.name} style={{ '--vc': colorOf(v.name) }}>
              <span class="dot" aria-hidden="true" />
              <code>{v.final ? 'final ' : ''}{v.name}</code>
              <span class="to">→ @{v.obj}</span>
            </div>
          ))}
        </div>

        <div class="string-pool-heap">
          <h4>Heap</h4>
          <div class="string-pool-pool">
            <h5>String pool (since Java 7 inside the heap)</h5>
            <div class="cards">{pooled.length ? pooled.map(Card) : <p class="muted">empty</p>}</div>
          </div>
          <div class="string-pool-rest">
            <h5>Rest of the heap (ordinary objects)</h5>
            <div class="cards">{heap.length ? heap.map(Card) : <p class="muted">empty</p>}</div>
          </div>
        </div>

        <svg class="string-pool-arrows" aria-hidden="true" focusable="false">
          <defs>
            {COLORS.map((c, k) => (
              <marker key={k} id={`sp-arrow-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M0 0 L10 5 L0 10 z" style={{ fill: c }} />
              </marker>
            ))}
          </defs>
          {arrows.map((a) => {
            const k = COLORS.indexOf(a.color);
            return <path key={a.id} d={a.d} fill="none" style={{ stroke: a.color }} stroke-width="2" marker-end={`url(#sp-arrow-${k})`} />;
          })}
        </svg>
      </div>

      <div class="string-pool-results">
        <h4>Results</h4>
        {fr.out.length === 0 ? <p class="muted">Comparisons print here.</p> : (
          <ul>
            {fr.out.map((o, k) => (
              <li key={k} class={k === fr.out.length - 1 && fr.line === o.line ? 'is-latest' : ''}>
                <code class="expr">{o.code}</code>
                <span class={`val ${o.value === 'true' ? 'is-true' : o.value === 'false' ? 'is-false' : ''}`}>{o.value === 'true' ? '✓ true' : o.value === 'false' ? '✗ false' : o.value}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div class="string-pool-narration" aria-live="polite">
        <b>{fr.line === null ? 'Start' : `Line ${fr.line + 1}`}.</b> {fr.text}
      </div>

      <div class="string-pool-controls" role="group" aria-label="Step controls">
        <button type="button" onClick={() => { setPlaying(false); setI((v) => Math.max(0, v - 1)); }} disabled={i === 0} aria-label="Previous line">◂ Back</button>
        <button type="button" class="is-primary" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" onClick={() => { setPlaying(false); setI((v) => Math.min(last, v + 1)); }} disabled={i >= last} aria-label="Run next line">Step ▸</button>
        <button type="button" onClick={() => { setPlaying(false); setI(0); }}>↺ Reset</button>
        <label class="string-pool-speed">
          Speed
          <select value={String(speed)} onChange={(e) => setSpeed(Number((e.currentTarget as HTMLSelectElement).value))}>
            <option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option>
          </select>
        </label>
        <span class="string-pool-count">line {Math.min(i, last)}/{last}</span>
      </div>

      <details class="string-pool-edit">
        <summary>Edit the program</summary>
        <p class="muted">Supported: <code>String x = ...;</code>, <code>final String x = ...;</code>, reassignment, <code>"lit"</code>, <code>new String(...)</code>, <code>.intern()</code>, <code>+</code>, and <code>==</code>, <code>!=</code>, <code>.equals(...)</code> inside <code>System.out.println(...)</code>.</p>
        <textarea
          value={draft} rows={8} spellcheck={false} aria-label="Program source"
          onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
        />
        <div class="string-pool-editbar">
          <button type="button" onClick={() => load(draft, null)}>Run my program</button>
          <button type="button" onClick={() => load(PRESETS[preset].code, preset)}>Restore preset</button>
        </div>
        {err && <div class="string-pool-err" role="alert">Cannot run: {err}</div>}
      </details>
      <p class="string-pool-note">
        Simplified for teaching: literals are interned when their line runs (the JVM resolves them lazily); in a runtime <code>+</code> the constant parts are not pooled (Java 9+ passes them in the invokedynamic recipe).
      </p>
    </div>
  );
}
