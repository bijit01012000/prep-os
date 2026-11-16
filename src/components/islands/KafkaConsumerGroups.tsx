/** @jsxImportSource preact */
import { useEffect, useState } from 'preact/hooks';
import './KafkaConsumerGroups.css';

const KEYS = ['user-a', 'user-b', 'user-c', 'user-d'];
const BROKERS = 3;
const RF = 2;
const MAX_CONSUMERS = 9;

function hash(key: string): number {
  let h = 0;
  for (let k = 0; k < key.length; k++) h = (Math.imul(h, 31) + key.charCodeAt(k)) >>> 0;
  return h;
}
const partitionFor = (key: string, P: number) => hash(key) % P;

interface Msg { key: string; off: number }
interface Group {
  name: string;
  consumers: string[];
  next: number; // id counter
  assign: Record<string, number[]>;
  committed: number[];
  current: number[];
  rebalancing: boolean;
  gen: number;
  rr: Record<string, number>;
}
interface S {
  t: number;
  P: number;
  logs: Msg[][];
  alive: boolean[];
  leader: number[];
  replicas: number[][];
  isr: number[][];
  groups: Group[];
  narr: string;
  lastHash?: string;
}

function rangeAssign(P: number, consumers: string[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const cs = [...consumers];
  const C = cs.length;
  if (!C) return out;
  const base = Math.floor(P / C);
  const extra = P % C;
  let p = 0;
  cs.forEach((c, k) => {
    const n = base + (k < extra ? 1 : 0);
    out[c] = Array.from({ length: n }, () => p++);
  });
  return out;
}

function mkGroup(name: string, prefix: string, n: number, P: number): Group {
  const consumers = Array.from({ length: n }, (_, k) => `${prefix}${k + 1}`);
  return { name, consumers, next: n + 1, assign: rangeAssign(P, consumers), committed: Array(P).fill(0), current: Array(P).fill(0), rebalancing: false, gen: 1, rr: {} };
}

function init(P: number): S {
  const replicas = Array.from({ length: P }, (_, p) => Array.from({ length: RF }, (_, r) => (p + r) % BROKERS));
  return {
    t: 0, P,
    logs: Array.from({ length: P }, () => []),
    alive: Array(BROKERS).fill(true),
    leader: replicas.map((r) => r[0]),
    replicas,
    isr: replicas.map((r) => [...r]),
    groups: [mkGroup('notification-service', 'n', 2, P), mkGroup('analytics-service', 'a', 1, P)],
    narr: `Topic "orders" created with ${P} partition(s), replication factor ${RF}, spread over ${BROKERS} brokers. Press Play or Step ▶.`,
  };
}

const clone = (s: S): S => JSON.parse(JSON.stringify(s));

function produce(s: S, key: string, ev: string[]) {
  const p = partitionFor(key, s.P);
  s.lastHash = `hash("${key}") % ${s.P} = ${p}`;
  if (s.leader[p] < 0) {
    ev.push(`Produce ${key} → P${p} FAILED: no leader (all ISR replicas down).`);
    return;
  }
  const off = s.logs[p].length;
  s.logs[p].push({ key, off });
  ev.push(`Producer: ${s.lastHash} → appended at P${p} offset ${off}. Same key ⇒ same partition ⇒ ordered.`);
}

function rebalanceStart(g: Group, why: string, ev: string[]) {
  g.rebalancing = true;
  g.assign = {};
  ev.push(`${g.name}: ${why} → REBALANCE. Consumption stops; partitions revoked.`);
}

function tick(prev: S): S {
  const s = clone(prev);
  s.t++;
  const ev: string[] = [];
  // producer: 2 messages per tick with a fixed pseudo-random key sequence
  for (let k = 0; k < 2; k++) produce(s, KEYS[(s.t * 7 + k * 3) % KEYS.length], ev);
  // replicas: alive followers catch up and rejoin ISR
  for (let p = 0; p < s.P; p++) {
    for (const b of s.replicas[p]) if (s.alive[b] && !s.isr[p].includes(b)) { s.isr[p].push(b); ev.push(`B${b} caught up on P${p} → back in ISR.`); }
  }
  for (const g of s.groups) {
    if (g.rebalancing) {
      g.rebalancing = false;
      g.gen++;
      g.assign = rangeAssign(s.P, g.consumers);
      // eager rebalance: everyone resumes from the last COMMITTED offset
      let replay = 0;
      for (let p = 0; p < s.P; p++) { replay += g.current[p] - g.committed[p]; g.current[p] = g.committed[p]; }
      const idle = g.consumers.filter((c) => !g.assign[c] || !g.assign[c].length);
      ev.push(`${g.name}: generation ${g.gen} assignment done (range assignor).${idle.length ? ` Idle: ${idle.join(', ')} (more consumers than partitions).` : ''}${replay ? ` Resuming from committed offsets → ${replay} message(s) re-read (at-least-once).` : ''}`);
      continue;
    }
    for (const c of g.consumers) {
      const parts = g.assign[c] || [];
      if (!parts.length) continue;
      const start = g.rr[c] || 0;
      for (let j = 0; j < parts.length; j++) {
        const p = parts[(start + j) % parts.length];
        if (s.leader[p] >= 0 && g.current[p] < s.logs[p].length) {
          g.current[p]++;
          g.rr[c] = (start + j + 1) % parts.length;
          break;
        }
      }
    }
    if (s.t % 2 === 0) for (let p = 0; p < s.P; p++) g.committed[p] = g.current[p];
  }
  if (s.t % 2 === 0) ev.push('Auto-commit: committed offset ← current position (every 2 ticks).');
  s.narr = `t=${s.t}. ${ev.join(' ')}`;
  return s;
}

function killBroker(prev: S, b: number): S {
  const s = clone(prev);
  s.alive[b] = false;
  const ev: string[] = [`Broker B${b} killed.`];
  for (let p = 0; p < s.P; p++) {
    s.isr[p] = s.isr[p].filter((x) => x !== b);
    if (s.leader[p] === b) {
      const nl = s.isr[p].find((x) => s.alive[x]);
      s.leader[p] = nl === undefined ? -1 : nl;
      ev.push(nl === undefined ? `P${p}: no in-sync replica left → OFFLINE.` : `P${p}: leader election → B${nl} (from ISR).`);
    }
  }
  s.narr = ev.join(' ');
  return s;
}
function reviveBroker(prev: S, b: number): S {
  const s = clone(prev);
  s.alive[b] = true;
  const ev = [`Broker B${b} restarted; it rejoins as a follower and must catch up before re-entering ISR.`];
  for (let p = 0; p < s.P; p++) {
    if (s.leader[p] < 0 && s.replicas[p].includes(b)) { s.leader[p] = b; s.isr[p] = [b]; ev.push(`P${p} back online with leader B${b}.`); }
  }
  s.narr = ev.join(' ');
  return s;
}
function addConsumer(prev: S, gi: number): S {
  const s = clone(prev);
  const g = s.groups[gi];
  if (g.consumers.length >= MAX_CONSUMERS) return prev;
  const id = `${g.name[0]}${g.next++}`;
  g.consumers.push(id);
  const ev: string[] = [];
  rebalanceStart(g, `${id} joined`, ev);
  s.narr = ev.join(' ');
  return s;
}
function removeConsumer(prev: S, gi: number, id: string): S {
  const s = clone(prev);
  const g = s.groups[gi];
  g.consumers = g.consumers.filter((c) => c !== id);
  const ev: string[] = [];
  rebalanceStart(g, `${id} died (missed heartbeats / session timeout)`, ev);
  s.narr = ev.join(' ');
  return s;
}
function produceOne(prev: S, key: string): S {
  const s = clone(prev);
  const ev: string[] = [];
  produce(s, key, ev);
  s.narr = ev.join(' ');
  return s;
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => { const m = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (m) setR(m.matches); }, []);
  return r;
}

const SHOW = 10;

export default function KafkaConsumerGroups() {
  const [hist, setHist] = useState<S[]>(() => [init(4)]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const reduced = useReducedMotion();
  const s = hist[idx];

  const push = (n: S) => {
    const h = [...hist.slice(0, idx + 1), n].slice(-300);
    setHist(h);
    setIdx(h.length - 1);
  };
  const forward = () => {
    if (idx < hist.length - 1) setIdx(idx + 1);
    else push(tick(s));
  };
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(forward, (reduced ? 900 : 1300) / speed);
    return () => clearTimeout(t);
  });
  const act = (fn: (x: S) => S) => push(fn(s));
  const setP = (P: number) => { setPlaying(false); setHist([init(P)]); setIdx(0); };

  const keyClass = (k: string) => `k${KEYS.indexOf(k)}`;
  const ownerOf = (g: Group, p: number) => Object.keys(g.assign).find((c) => g.assign[c].includes(p));

  return (
    <section class="kafka-consumer-groups" aria-label="Kafka partitions, replicas and consumer groups">
      <div class="kafka-consumer-groups-top">
        <label class="slider">
          Partitions <b>{s.P}</b>
          <input type="range" min={1} max={8} value={s.P} onInput={(e) => setP(Number((e.target as HTMLInputElement).value))} aria-label="Number of partitions" />
        </label>
        <small>Changing P recreates the topic. (Real Kafka only lets you <em>add</em> partitions — and that remaps <code>hash(key) % P</code>, breaking per-key order across the change.)</small>
      </div>

      <div class="kafka-consumer-groups-ctrl">
        <button type="button" aria-label="Step back" disabled={idx === 0} onClick={() => { setPlaying(false); setIdx(idx - 1); }}>◀</button>
        <button type="button" class="primary" onClick={() => setPlaying(!playing)}>{playing ? '❚❚ Pause' : '▶ Play'}</button>
        <button type="button" aria-label="Step forward one tick" onClick={() => { setPlaying(false); forward(); }}>▶</button>
        <button type="button" onClick={() => { setPlaying(false); setHist([init(s.P)]); setIdx(0); }}>↺ Reset</button>
        <select aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number((e.target as HTMLSelectElement).value))}>
          <option value={0.5}>0.5×</option><option value={1}>1×</option><option value={2}>2×</option>
        </select>
        <span class="count">tick {s.t}</span>
      </div>
      <p class="kafka-consumer-groups-narr" aria-live="polite">{s.narr}</p>

      <div class="kafka-consumer-groups-prod">
        <span class="lbl">Producer — send one:</span>
        {KEYS.map((k) => (
          <button type="button" key={k} class={`key ${keyClass(k)}`} onClick={() => act((x) => produceOne(x, k))}>{k} → P{partitionFor(k, s.P)}</button>
        ))}
        {s.lastHash && <code class="hash">{s.lastHash}</code>}
      </div>

      <div class="kafka-consumer-groups-brokers">
        {Array.from({ length: BROKERS }, (_, b) => (
          <div key={b} class={`broker${s.alive[b] ? '' : ' dead'}`}>
            <div class="bh"><b>Broker B{b}</b>
              <button type="button" onClick={() => act((x) => (x.alive[b] ? killBroker(x, b) : reviveBroker(x, b)))} disabled={s.alive[b] && s.alive.filter(Boolean).length === 1}>
                {s.alive[b] ? '💥 Kill' : '↻ Restart'}
              </button>
            </div>
            <div class="reps">
              {s.replicas.map((r, p) => (r.includes(b) ? (
                <span key={p} class={`rep${s.leader[p] === b ? ' leader' : ''}${s.isr[p].includes(b) ? '' : ' oos'}`} title={s.leader[p] === b ? 'leader' : s.isr[p].includes(b) ? 'in-sync follower' : 'out of sync'}>
                  P{p} {s.leader[p] === b ? 'L' : 'F'}
                </span>
              ) : null))}
            </div>
          </div>
        ))}
      </div>
      <p class="kafka-consumer-groups-legend"><span class="rep leader">L</span> leader (serves reads/writes) · <span class="rep">F</span> follower in ISR · <span class="rep oos">F</span> out of sync</p>

      <div class="kafka-consumer-groups-parts">
        {s.logs.map((log, p) => {
          const vis = log.slice(-SHOW);
          return (
            <div key={p} class={`part${s.leader[p] < 0 ? ' offline' : ''}`}>
              <div class="ph">
                <b>P{p}</b>
                <small>{s.leader[p] < 0 ? 'OFFLINE' : `leader B${s.leader[p]} · ISR [${s.isr[p].map((x) => 'B' + x).join(',')}]`}</small>
              </div>
              <div class="log">
                {vis.length === 0 && <span class="empty">empty</span>}
                {vis.map((m) => <span key={m.off} class={`m ${keyClass(m.key)}`} title={`${m.key} @${m.off}`}>{m.off}</span>)}
              </div>
              <div class="owners">
                {s.groups.map((g, gi) => {
                  const o = ownerOf(g, p);
                  const lag = log.length - g.committed[p];
                  return (
                    <span key={gi} class={`own g${gi}`}>
                      {g.name.split('-')[0]}: {g.rebalancing ? '…' : o ?? '—'} · cur {g.current[p]} · com {g.committed[p]} · <b class={lag > 4 ? 'hi' : ''}>lag {lag}</b>
                    </span>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div class="kafka-consumer-groups-groups">
        {s.groups.map((g, gi) => {
          const totalLag = s.logs.reduce((a, l, p) => a + l.length - g.committed[p], 0);
          return (
            <div key={gi} class={`group g${gi}${g.rebalancing ? ' rebal' : ''}`}>
              <div class="gh">
                <b>Group “{g.name}”</b>
                <small>gen {g.gen} · total lag {totalLag}{g.rebalancing ? ' · REBALANCING' : ''}</small>
              </div>
              <div class="cons">
                {g.consumers.map((c) => {
                  const parts = g.assign[c] || [];
                  return (
                    <span key={c} class={`c${!g.rebalancing && !parts.length ? ' idle' : ''}`}>
                      <b>{c}</b> {g.rebalancing ? 'waiting…' : parts.length ? parts.map((p) => 'P' + p).join(' ') : 'idle'}
                      <button type="button" aria-label={`Kill consumer ${c}`} onClick={() => act((x) => removeConsumer(x, gi, c))}>✕</button>
                    </span>
                  );
                })}
                <button type="button" class="add" disabled={g.consumers.length >= MAX_CONSUMERS} onClick={() => act((x) => addConsumer(x, gi))}>+ consumer</button>
              </div>
            </div>
          );
        })}
      </div>
      <p class="kafka-consumer-groups-key">
        Each <b>group</b> gets <b>every</b> message (pub/sub across groups); inside a group each partition has exactly <b>one</b> owner (queue semantics). Consumers beyond P sit idle. <b>Lag</b> = log-end offset − committed offset. After a rebalance the new owner starts at the <b>committed</b> offset, so messages between committed and current are read again.
      </p>
    </section>
  );
}
