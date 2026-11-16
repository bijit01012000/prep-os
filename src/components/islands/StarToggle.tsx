import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import './StarToggle.css';

export type StarToggleProps = {
  situation?: string;
  task?: string;
  action?: string;
  result?: string;
  oneLiner?: string;
};

const DEMO: Required<StarToggleProps> = {
  situation:
    'Our payments API started timing out during a festive-sale peak — **p99 latency jumped from 180 ms to 4 s** and checkout failures hit 6%. I was the on-call backend engineer for the checkout team.',
  task:
    'I had to restore checkout within the hour *without* rolling back a release that carried a regulatory fix, and then make sure it could not happen again.',
  action:
    'I traced the slowdown to a single hot database row that every request locked.\n\n- Added a short-TTL cache for the merchant-config lookup, which removed **90% of reads** on that row\n- Moved the counter update to an async, batched write behind a queue\n- Wrote a runbook and a load test that reproduces the peak',
  result:
    'Checkout recovered in **35 minutes** and p99 settled at 210 ms. The next sale handled 2.4× the traffic with zero timeouts, and the load test is now a release gate.',
  oneLiner: 'Fixed a sale-day checkout outage in 35 min by removing a hot-row lock, then made the fix permanent.',
};

/* ---------------- tiny safe markdown subset (VNodes; text is auto-escaped) ---------------- */
function inline(src: string, keyBase = 'i'): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  const re = /\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|_(?!\s)(.+?)_|`([^`]+)`/;
  let rest = src;
  let k = 0;
  while (rest.length) {
    const m = re.exec(rest);
    if (!m) { out.push(rest); break; }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const key = `${keyBase}-${k++}`;
    if (m[1] !== undefined || m[2] !== undefined) out.push(<strong key={key}>{inline(m[1] ?? m[2], key)}</strong>);
    else if (m[3] !== undefined || m[4] !== undefined) out.push(<em key={key}>{inline(m[3] ?? m[4], key)}</em>);
    else out.push(<code key={key}>{m[5]}</code>);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

type Block = { type: 'p'; text: string } | { type: 'ul' | 'ol'; items: string[] };
function blocks(md: string): Block[] {
  const lines = (md || '').replace(/\r\n?/g, '\n').split('\n');
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) { out.push({ type: 'p', text: para.join(' ') }); para = []; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      flush();
      const type = ul ? 'ul' : 'ol';
      const last = out[out.length - 1];
      const item = (ul ?? ol)![1];
      if (last && last.type === type) last.items.push(item);
      else out.push({ type, items: [item] });
    } else if (!line.trim()) {
      flush();
    } else {
      const last = out[out.length - 1];
      if (!para.length && last && last.type !== 'p' && /^\s{2,}/.test(raw)) last.items[last.items.length - 1] += ' ' + line.trim();
      else para.push(line.trim());
    }
  }
  flush();
  return out;
}

function Md({ src }: { src: string }) {
  return (
    <>
      {blocks(src).map((b, i) =>
        b.type === 'p' ? <p key={i}>{inline(b.text, `p${i}`)}</p>
          : b.type === 'ul' ? <ul key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, `u${i}${j}`)}</li>)}</ul>
            : <ol key={i}>{b.items.map((it, j) => <li key={j}>{inline(it, `o${i}${j}`)}</li>)}</ol>,
      )}
    </>
  );
}

function firstSentence(md: string): string {
  const b = blocks(md)[0];
  if (!b) return '';
  const text = b.type === 'p' ? b.text : b.items[0];
  const m = /^.*?[.!?](?=\s|$)/.exec(text);
  let s = (m ? m[0] : text).trim();
  if ((s.match(/\*\*/g) || []).length % 2) s = s.replace(/\*\*/g, '');
  if ((s.replace(/\*\*/g, '').match(/\*/g) || []).length % 2) s = s.split('**').map((x) => x.replace(/\*/g, '')).join('**');
  return s;
}
const strip = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/(^|\W)[*_](\S)/g, '$1$2').replace(/(\S)[*_](\W|$)/g, '$1$2');
function cue(md: string): string {
  const words = strip(firstSentence(md)).split(/\s+/).filter(Boolean);
  return words.slice(0, 6).join(' ') + (words.length > 6 ? '…' : '');
}

type Part = 'situation' | 'task' | 'action' | 'result';
const PARTS: { id: Part; letter: string; label: string; prompt: string; share: number }[] = [
  { id: 'situation', letter: 'S', label: 'Situation', prompt: 'Where, when, scale, stakes', share: 0.15 },
  { id: 'task', letter: 'T', label: 'Task', prompt: 'Your responsibility / the goal', share: 0.1 },
  { id: 'action', letter: 'A', label: 'Action', prompt: 'What YOU did — 2–3 steps, say "I"', share: 0.5 },
  { id: 'result', letter: 'R', label: 'Result', prompt: 'Numbers, outcome, what you learned', share: 0.25 },
];
type View = Part | 'full' | 'short' | 'practice';
const VIEWS: { id: View; label: string }[] = [
  ...PARTS.map((p) => ({ id: p.id as View, label: p.letter })),
  { id: 'full', label: 'Full answer' },
  { id: 'short', label: '30-second' },
  { id: 'practice', label: 'Practice' },
];

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export default function StarToggle(props: StarToggleProps) {
  const has = props.situation || props.task || props.action || props.result;
  const d: Required<StarToggleProps> = has
    ? { situation: props.situation ?? '', task: props.task ?? '', action: props.action ?? '', result: props.result ?? '', oneLiner: props.oneLiner ?? '' }
    : DEMO;
  const [view, setView] = useState<View>('situation');
  const [revealed, setRevealed] = useState<Record<Part, boolean>>({ situation: false, task: false, action: false, result: false });
  const [dur, setDur] = useState(90);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [announce, setAnnounce] = useState('');
  const startRef = useRef(0);
  const elapsedRef = useRef(0);
  const tabsRef = useRef<HTMLDivElement>(null);
  const uid = useRef('st' + Math.random().toString(36).slice(2, 8)).current;

  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now() - elapsedRef.current * 1000;
    const t = setInterval(() => {
      const e = (Date.now() - startRef.current) / 1000;
      if (e >= dur) { elapsedRef.current = dur; setElapsed(dur); setRunning(false); setAnnounce('Time is up.'); return; }
      elapsedRef.current = e;
      setElapsed(e);
    }, 200);
    return () => clearInterval(t);
  }, [running, dur]);

  // Announce phase changes and milestones (not every tick).
  const left = Math.max(0, dur - elapsed);
  const phaseAt = (t: number) => {
    let acc = 0;
    for (const p of PARTS) { acc += p.share * dur; if (t < acc) return p; }
    return PARTS[PARTS.length - 1];
  };
  const curPhase = phaseAt(elapsed);
  const lastPhase = useRef<string>('');
  useEffect(() => {
    if (!running) return;
    if (lastPhase.current !== curPhase.id) {
      lastPhase.current = curPhase.id;
      setAnnounce(`${curPhase.label}: ${curPhase.prompt}.`);
    } else if (Math.ceil(left) === 10) {
      setAnnounce('10 seconds left — land the result.');
    }
  }, [curPhase.id, running, Math.ceil(left) === 10]);

  const resetTimer = () => { setRunning(false); setElapsed(0); elapsedRef.current = 0; lastPhase.current = ''; setAnnounce('Timer reset.'); };
  const pickDur = (s: number) => { setRunning(false); setDur(s); setElapsed(0); elapsedRef.current = 0; lastPhase.current = ''; };

  const onTabKey = (e: KeyboardEvent) => {
    const idx = VIEWS.findIndex((v) => v.id === view);
    let n = -1;
    if (e.key === 'ArrowRight') n = (idx + 1) % VIEWS.length;
    else if (e.key === 'ArrowLeft') n = (idx - 1 + VIEWS.length) % VIEWS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = VIEWS.length - 1;
    if (n < 0) return;
    e.preventDefault();
    setView(VIEWS[n].id);
    (tabsRef.current?.querySelectorAll('[role=tab]')[n] as HTMLElement | undefined)?.focus();
  };

  const allRevealed = PARTS.every((p) => revealed[p.id]);
  const part = PARTS.find((p) => p.id === view);

  return (
    <div class="star-toggle">
      {d.oneLiner && <p class="star-toggle-oneliner"><span>One-liner</span> {inline(d.oneLiner, 'ol')}</p>}
      <div class="star-toggle-tabs" role="tablist" aria-label="STAR answer views" ref={tabsRef} onKeyDown={onTabKey}>
        {VIEWS.map((v) => (
          <button
            type="button" key={v.id} role="tab" id={`${uid}-tab-${v.id}`} aria-controls={`${uid}-panel`}
            aria-selected={view === v.id} tabIndex={view === v.id ? 0 : -1}
            class={`${view === v.id ? 'is-on' : ''} ${v.label.length === 1 ? 'is-letter' : ''}`}
            onClick={() => setView(v.id)}
            title={PARTS.find((p) => p.id === v.id)?.label}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div class="star-toggle-panel" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${view}`}>
        {part && (
          <section class={`star-toggle-part part-${part.id}`}>
            <h4><span class="l">{part.letter}</span> {part.label}</h4>
            <div class="star-toggle-md"><Md src={d[part.id]} /></div>
          </section>
        )}
        {view === 'full' && PARTS.map((p) => (
          <section key={p.id} class={`star-toggle-part part-${p.id}`}>
            <h4><span class="l">{p.letter}</span> {p.label}</h4>
            <div class="star-toggle-md"><Md src={d[p.id]} /></div>
          </section>
        ))}
        {view === 'short' && (
          <section class="star-toggle-short">
            <p class="star-toggle-hint">First sentence of each part — about 30 seconds spoken.</p>
            {PARTS.map((p) => (
              <p key={p.id}><span class={`star-toggle-chip part-${p.id}`}>{p.letter}</span> {inline(firstSentence(d[p.id]), p.id)}</p>
            ))}
          </section>
        )}
        {view === 'practice' && (
          <section class="star-toggle-practice">
            <div class="star-toggle-timer">
              <div class="star-toggle-durs" role="radiogroup" aria-label="Speaking time">
                {[60, 90, 120].map((s) => (
                  <button type="button" key={s} role="radio" aria-checked={dur === s} class={dur === s ? 'is-on' : ''} onClick={() => pickDur(s)}>{s}s</button>
                ))}
              </div>
              <div class="star-toggle-clock" aria-label={`${mmss(left)} remaining`}>{mmss(left)}</div>
              <button type="button" class="is-primary" onClick={() => { if (elapsed >= dur) resetTimer(); setRunning(!running); }}>
                {running ? '❚❚ Pause' : elapsed > 0 && elapsed < dur ? '▶︎ Resume' : '▶︎ Start speaking'}
              </button>
              <button type="button" onClick={resetTimer}>↺ Reset</button>
            </div>
            <div class="star-toggle-bar" aria-hidden="true">
              {PARTS.map((p) => (
                <span key={p.id} class={`seg part-${p.id} ${running && curPhase.id === p.id ? 'is-now' : ''}`} style={{ flexBasis: `${p.share * 100}%` }}>{p.letter}</span>
              ))}
              <i style={{ left: `${(elapsed / dur) * 100}%` }} />
            </div>
            <p class="star-toggle-sr" aria-live="polite">{announce}</p>
            <div class="star-toggle-cues">
              {PARTS.map((p) => (
                <div key={p.id} class={`star-toggle-cue part-${p.id} ${running && curPhase.id === p.id ? 'is-now' : ''}`}>
                  <button
                    type="button" aria-expanded={revealed[p.id]}
                    onClick={() => setRevealed((r) => ({ ...r, [p.id]: !r[p.id] }))}
                  >
                    <span class="l">{p.letter}</span>
                    <span class="c">
                      <b>{p.label}</b> · {p.prompt}
                      <span class="cue">Cue: "{cue(d[p.id])}"</span>
                    </span>
                    <span class="r">{revealed[p.id] ? 'Hide' : 'Reveal'}</span>
                  </button>
                  {revealed[p.id] && <div class="star-toggle-md"><Md src={d[p.id]} /></div>}
                </div>
              ))}
            </div>
            <button type="button" class="star-toggle-all" onClick={() => setRevealed({ situation: !allRevealed, task: !allRevealed, action: !allRevealed, result: !allRevealed })}>
              {allRevealed ? 'Hide all' : 'Reveal all'}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
