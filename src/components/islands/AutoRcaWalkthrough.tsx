/** @jsxImportSource preact */
import { useEffect, useState } from 'preact/hooks';
import './AutoRcaWalkthrough.css';

/* All facts below come from the AutoRCA project deep-dive (Part 1). */

interface Box {
  id: string;
  n: number;
  name: string;
  short: string;
  job: string;
  decision: string;
  talk: string;
}

const BOXES: Box[] = [
  {
    id: 'find', n: 1, name: 'Find work', short: 'poll 15 min · look back 72 h',
    job: 'Every 15 minutes, query the alarm database (MySQL) for tickets from our applications that haven\'t been analysed. Look back up to 72 hours and mark each picked ticket "in progress".',
    decision: 'The 72-hour lookback exists because the scheduler can miss a cycle — a missed cycle doesn\'t lose tickets. The "in progress" mark stops two runs picking the same ticket (not a perfect lock; with one run at a time it can\'t happen). 10 tickets run in parallel.',
    talk: '"Fifteen minutes is a balance: faster means more load on the alarm database and more model calls; slower means the diagnosis arrives after the engineer has started. A load test did 50 tickets in about 23 minutes with 10 workers — roughly 36% faster than sequential."',
  },
  {
    id: 'group', n: 2, name: 'Group', short: '1,000+ alarms → few groups (cap 20)',
    job: 'Merge near-duplicate alarms (same type, same application, almost the same text). Give each group its own time window. If there are too many groups, only the 20 most frequent are investigated in detail; the rest go into a summary table.',
    decision: 'Stops an alarm storm from hiding a second problem, and bounds the work. Price: a rare alarm that appears once may only be summarised — frequency is a decent proxy for impact.',
    talk: '"If one broken database raises 900 alarms, a separate disk failure shouldn\'t be buried inside them."',
  },
  {
    id: 'evidence', n: 3, name: 'Evidence', short: '9 sources · parallel · each optional',
    job: 'Gather topology, metrics, logs, pod state, health-check definitions, node health, infra alarms, thread dumps and related tickets — in parallel, each optional.',
    decision: 'Optional because a required source becomes a single point of failure; the scope line says what was missing. Parallel because the slowest source sets latency. Dependency search limited to 3 steps so one ticket doesn\'t become a map of the estate. Pod-state lookup went from 2–3 minutes to seconds by avoiding repeated lookups.',
    talk: '"If the log system is down, you still want an analysis based on metrics and pod state — as long as the answer says what it was missing."',
  },
  {
    id: 'prepare', n: 4, name: 'Prepare', short: 'trim · dedupe · scores → words · cap size',
    job: 'Trim logs to the alarm window, de-duplicate repeated lines and alarms, turn scores into words ("deviated by 3.2 points"), strip text the gateway filter would block, and cap the prompt well under half a megabyte.',
    decision: 'Raw evidence is too big and too messy. Capping size means rare detail can be dropped — which is why the scope line exists.',
    talk: '"Models reason better over language than over notation — and so do the humans reading the output."',
  },
  {
    id: 'ask', n: 5, name: 'Ask the AI', short: '~17 rules + evidence → 1 call',
    job: 'One structured call through the company AI gateway: about 17 numbered rules plus the evidence. E.g. trust the alarm\'s description over side-effect log errors; never let current pod state overrule the cause at alarm time; say "unknown" if the evidence doesn\'t show a cause.',
    decision: 'Gather first, then one call — not an autonomous agent. Predictable cost, latency and behaviour, and auditable; the price is it can\'t ask for more data. Rules are a reloadable text file, not a fine-tune you can\'t inspect.',
    talk: '"The important decision is that there\'s no agent deciding what to look up. That\'s what makes cost, latency and audit predictable."',
  },
  {
    id: 'check', n: 6, name: 'Check', short: 'schema valid? retry once',
    job: 'The model must reply in a strict format. If it doesn\'t, ask once more, reminding it to use only the format. Normalise the category into a short lowercase phrase.',
    decision: 'Retry once, not loop: one retry handles the common case (a stray sentence before the JSON); a model that failed twice is unlikely to succeed a third time, and a loop just adds cost and latency.',
    talk: '"If the format is wrong, ask once more."',
  },
  {
    id: 'save', n: 7, name: 'Save + post', short: 'result + exact prompt → ticket comment',
    job: 'Store the result with the exact prompt that was sent, then post an "AutoRCA Analysis" comment on the ticket: summary, category, root cause, confidence, scope, affected component, suggested actions, blast radius, impacted metrics, related tickets.',
    decision: 'Posting fails → the saved result is kept. AI platform fails → FAILED, retried next cycle. Not enough evidence → NO_DATA, no guess posted. Storing the prompt converts a trust problem into an audit problem.',
    talk: '"It\'s read-only. It never fixes anything — which is why a wrong answer costs an hour, not an outage."',
  },
];

const SOURCES = ['topology', 'metrics', 'logs', 'pod state', 'health checks', 'node health', 'infra alarms', 'thread dumps', 'related tickets'];

const MANUAL: { step: string; by: string }[] = [
  { step: 'Read the alarm.', by: 'find' },
  { step: 'Open the metrics tool and look at graphs around the alarm time.', by: 'evidence' },
  { step: 'Open the log tool and search for errors.', by: 'evidence' },
  { step: 'Check whether the pod is crashing, restarting, out of memory, failing a health check.', by: 'evidence' },
  { step: 'Look at the dependency map: what does this service talk to, and what talks to it.', by: 'evidence' },
  { step: 'Check whether something else broke at the same time — a node, a disk, another service.', by: 'evidence' },
  { step: 'If it\'s a JVM, maybe take a thread dump and read it.', by: 'evidence' },
  { step: 'Write a note, in whatever format they prefer.', by: 'ask' },
];

const PROBLEMS: [string, string][] = [
  ['Slow', 'The first diagnosis takes an hour. The customer is waiting.'],
  ['Evidence expires', 'Pods get replaced. Kubernetes events are kept for about an hour.'],
  ['Depends on the person', 'A new engineer knows less than a veteran. Night shift knows less than day shift.'],
  ['Inconsistent notes', 'Free text can\'t be searched, counted or trended.'],
  ['Alarm storms', 'One ticket can hold over a thousand alarms. No human reads them all.'],
];

const NUMBERS: [string, string][] = [
  ['15 min', 'scheduler interval'],
  ['72 h', 'lookback'],
  ['10', 'tickets in parallel'],
  ['50 in ~23 min', 'load test, ~36% faster'],
  ['20', 'groups in detail'],
  ['~17', 'prompt rules'],
  ['15–30 min', 'ticket → analysis'],
];

type Status = 'idle' | 'active' | 'done' | 'warn' | 'fail';
interface Frame {
  box: number; // index into BOXES, -1 = start
  narr: string;
  statuses: Status[];
  missing?: string[];
  outcome?: { kind: 'ok' | 'warn' | 'fail'; text: string };
}

type ScenarioId = 'happy' | 'source' | 'format' | 'platform' | 'post' | 'nodata';
const SCENARIOS: { id: ScenarioId; label: string }[] = [
  { id: 'happy', label: 'Happy path' },
  { id: 'source', label: 'Log source down' },
  { id: 'format', label: 'Malformed AI reply' },
  { id: 'platform', label: 'AI platform down' },
  { id: 'post', label: 'Posting fails' },
  { id: 'nodata', label: 'Not enough evidence' },
];

function buildFrames(sc: ScenarioId): Frame[] {
  const st: Status[] = BOXES.map(() => 'idle');
  const frames: Frame[] = [];
  const push = (box: number, narr: string, extra: Partial<Frame> = {}) => frames.push({ box, narr, statuses: [...st], ...extra });
  const missing = sc === 'source' ? ['logs'] : sc === 'nodata' ? ['metrics', 'logs', 'pod state', 'thread dumps'] : [];
  push(-1, 'Monitoring raises alarms; a ticket opens in the alarm database. Press Play or Step ▶.');
  st[0] = 'active';
  push(0, 'Step 1 — every 15 minutes the scheduler polls the alarm database, looks back 72 h and marks the ticket "in progress".');
  st[0] = 'done'; st[1] = 'active';
  push(1, 'Step 2 — 1,000+ alarms collapse into a few groups (near-duplicates merged; only the top 20 investigated in detail).');
  st[1] = 'done'; st[2] = 'active';
  push(2, 'Step 3 — nine evidence sources are queried in parallel. Each is optional.', { missing: [] });
  if (missing.length) {
    st[2] = 'warn';
    push(2, sc === 'source'
      ? 'The log system is down. The pipeline continues without it — the scope line will say "logs not available".'
      : 'Most sources returned nothing — pods were replaced and events expired.', { missing });
  }
  if (sc === 'nodata') {
    st[2] = 'fail';
    push(2, 'Not enough evidence: the ticket is marked NO_DATA and no guess is posted.', { missing, outcome: { kind: 'warn', text: 'NO_DATA — no comment posted (refusing to guess is a feature)' } });
    return frames;
  }
  if (st[2] !== 'warn') st[2] = 'done';
  st[3] = 'active';
  push(3, 'Step 4 — trim to the alarm window, de-duplicate, turn scores into words, strip filter-blocking text, cap the size.', { missing });
  st[3] = 'done'; st[4] = 'active';
  push(4, 'Step 5 — one structured call through the company AI gateway: ~17 rules + the evidence.', { missing });
  if (sc === 'platform') {
    st[4] = 'fail';
    push(4, 'The AI platform fails. The ticket is marked FAILED and retried in a later cycle.', { missing, outcome: { kind: 'fail', text: 'FAILED — analysis appears in a later cycle' } });
    return frames;
  }
  st[4] = 'done'; st[5] = 'active';
  if (sc === 'format') {
    st[5] = 'warn';
    push(5, 'Step 6 — schema check fails (a stray sentence before the JSON). Ask once more, reminding the model to use only the format.', { missing });
    st[4] = 'active';
    push(4, 'Retry: the same evidence with a format reminder. Exactly one retry — never a loop.', { missing });
    st[4] = 'done'; st[5] = 'active';
    push(5, 'Second reply passes the schema. Category normalised to a short lowercase phrase.', { missing });
  } else {
    push(5, 'Step 6 — the reply passes the strict schema check. Category normalised to a short lowercase phrase.', { missing });
  }
  st[5] = 'done'; st[6] = 'active';
  push(6, 'Step 7 — the result is saved together with the exact prompt that was sent.', { missing });
  if (sc === 'post') {
    st[6] = 'warn';
    push(6, 'Posting the ticket comment fails. The saved result is kept — the analysis isn\'t lost and the ticket is still "done".', { missing, outcome: { kind: 'warn', text: 'Result visible in the database; comment missing' } });
    return frames;
  }
  st[6] = 'done';
  push(6, 'Comment "AutoRCA Analysis" posted on the ticket: what broke, why, what else is affected, what to check next — with confidence and a scope line.', {
    missing,
    outcome: { kind: 'ok', text: sc === 'source' ? 'Posted · scope: "logs not available"' : 'Posted · typical ticket → analysis: 15–30 min' },
  });
  return frames;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!m) return;
    setR(m.matches);
    const f = () => setR(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  return r;
}

export default function AutoRcaWalkthrough() {
  const [mode, setMode] = useState<'before' | 'after'>('after');
  const [sc, setSc] = useState<ScenarioId>('happy');
  const [frames, setFrames] = useState<Frame[]>(() => buildFrames('happy'));
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [sel, setSel] = useState<string>('find');
  const reduced = useReducedMotion();

  useEffect(() => {
    setFrames(buildFrames(sc));
    setI(0);
    setPlaying(false);
  }, [sc]);
  useEffect(() => {
    if (!playing) return;
    if (i >= frames.length - 1) {
      setPlaying(false);
      return;
    }
    const t = setTimeout(() => setI((x) => Math.min(x + 1, frames.length - 1)), (reduced ? 900 : 1600) / speed);
    return () => clearTimeout(t);
  }, [playing, i, frames, speed, reduced]);

  const f = frames[Math.min(i, frames.length - 1)];
  useEffect(() => {
    if (f.box >= 0) setSel(BOXES[f.box].id);
  }, [f]);
  const box = BOXES.find((b) => b.id === sel)!;

  return (
    <section class="auto-rca-walkthrough" aria-label="AutoRCA architecture walkthrough">
      <div class="auto-rca-walkthrough-tabs" role="tablist" aria-label="View">
        <button role="tab" type="button" aria-selected={mode === 'before'} class={mode === 'before' ? 'on' : ''} onClick={() => setMode('before')}>
          Before · manual on-call
        </button>
        <button role="tab" type="button" aria-selected={mode === 'after'} class={mode === 'after' ? 'on' : ''} onClick={() => setMode('after')}>
          After · AutoRCA
        </button>
      </div>

      {mode === 'before' ? (
        <div class="auto-rca-walkthrough-before" role="tabpanel">
          <p class="lead">
            An alarm fires and a ticket opens — it says <em>what</em> is wrong ("pod not ready"), not <em>why</em>. An engineer repeats the same investigation every time:
            <strong> 30 to 90 minutes</strong> for a first diagnosis.
          </p>
          <ol class="auto-rca-walkthrough-manual">
            {MANUAL.map((m) => {
              const b = BOXES.find((x) => x.id === m.by)!;
              return (
                <li key={m.step}>
                  <span>{m.step}</span>
                  <button type="button" class="chip" onClick={() => { setMode('after'); setSel(b.id); }} title="See the AutoRCA step that automates this">
                    → automated in step {b.n}: {b.name}
                  </button>
                </li>
              );
            })}
          </ol>
          <h4>Five structural problems</h4>
          <div class="auto-rca-walkthrough-problems">
            {PROBLEMS.map(([k, v]) => (
              <div key={k} class="card">
                <strong>{k}</strong>
                <span>{v}</span>
              </div>
            ))}
          </div>
          <p class="note">AutoRCA attacks the first hour, not the fix: it shortens time-to-first-diagnosis and makes it consistent. A human still decides and acts.</p>
        </div>
      ) : (
        <div class="auto-rca-walkthrough-after" role="tabpanel">
          <div class="auto-rca-walkthrough-scen">
            <label>
              Scenario{' '}
              <select value={sc} onChange={(e) => setSc((e.target as HTMLSelectElement).value as ScenarioId)}>
                {SCENARIOS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>

          <div class="auto-rca-walkthrough-src">
            <span class="db">Alarm database (MySQL)</span>
            <span class={`ticket${f.box === -1 ? ' pulse' : ''}`}>ticket · 1,000+ alarms</span>
          </div>

          <ol class="auto-rca-walkthrough-pipe">
            {BOXES.map((b, k) => (
              <li key={b.id} class={`st-${f.statuses[k]}${sel === b.id ? ' sel' : ''}`}>
                <button type="button" onClick={() => setSel(b.id)} aria-pressed={sel === b.id} aria-label={`Step ${b.n}: ${b.name} (${f.statuses[k]}). Show details.`}>
                  <span class="n">{b.n}</span>
                  <span class="t">
                    <b>{b.name}</b>
                    <small>{b.short}</small>
                  </span>
                  <span class="s" aria-hidden="true">
                    {f.statuses[k] === 'done' ? '✓' : f.statuses[k] === 'fail' ? '✕' : f.statuses[k] === 'warn' ? '!' : f.statuses[k] === 'active' ? '●' : ''}
                  </span>
                </button>
                {b.id === 'evidence' && (f.statuses[k] !== 'idle') && (
                  <div class="auto-rca-walkthrough-fan">
                    {SOURCES.map((s) => (
                      <span key={s} class={(f.missing || []).includes(s) ? 'miss' : 'got'}>{s}</span>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>

          {f.outcome && <div class={`auto-rca-walkthrough-out ${f.outcome.kind}`}>{f.outcome.text}</div>}

          <div class="auto-rca-walkthrough-ctrl">
            <button type="button" onClick={() => { setPlaying(false); setI((x) => Math.max(0, x - 1)); }} disabled={i === 0} aria-label="Step back">◀</button>
            <button type="button" class="primary" onClick={() => { if (i >= frames.length - 1) setI(0); setPlaying((p) => !p); }}>
              {playing ? '❚❚ Pause' : '▶ Play'}
            </button>
            <button type="button" onClick={() => { setPlaying(false); setI((x) => Math.min(frames.length - 1, x + 1)); }} disabled={i >= frames.length - 1} aria-label="Step forward">▶</button>
            <button type="button" onClick={() => { setPlaying(false); setI(0); }}>↺ Reset</button>
            <label class="speed">
              Speed
              <select value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
                <option value={0.5}>0.5×</option>
                <option value={1}>1×</option>
                <option value={2}>2×</option>
              </select>
            </label>
            <span class="count">{i + 1}/{frames.length}</span>
          </div>
          <p class="auto-rca-walkthrough-narr" aria-live="polite">{f.narr}</p>

          <div class="auto-rca-walkthrough-detail">
            <h4>
              {box.n}. {box.name}
            </h4>
            <dl>
              <dt>Responsibility</dt>
              <dd>{box.job}</dd>
              <dt>Design decision &amp; price</dt>
              <dd>{box.decision}</dd>
              <dt>Interview talking point</dt>
              <dd class="talk">{box.talk}</dd>
            </dl>
          </div>

          <div class="auto-rca-walkthrough-nums">
            {NUMBERS.map(([k, v]) => (
              <div key={k}>
                <b>{k}</b>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
