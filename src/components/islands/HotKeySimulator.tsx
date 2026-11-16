import { useMemo, useState } from 'preact/hooks';
import './HotKeySimulator.css';

/* Model (stated in the UI):
 * - Cold keys spread evenly over N nodes (consistent hashing ≈ uniform).
 * - The celebrity key hashes to one node (N1).
 * - Each node serves CAP req/s; latency ≈ 0.3 ms + M/M/1 queueing (exp. with rate μ−λ).
 * - Mitigations apply in order: L1 → coalescing → rate limit → salting.
 */
const CAP = 25_000;
const BASE_MS = 0.3;
const L1_HIT = 0.9;
const APP_SERVERS = 20;
const INFLIGHT_MS = 2;
const COALESCE_CAP = APP_SERVERS * (1000 / INFLIGHT_MS); // 10,000 upstream req/s for the key
const HOT_NODE = 1;

type Mit = { l1: boolean; salt: boolean; coalesce: boolean; limit: boolean };

const fmt = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(x >= 10_000 ? 0 : 1)}k` : `${Math.round(x)}`);
const fmtMs = (x: number) => (Number.isFinite(x) ? (x < 10 ? x.toFixed(2) : x.toFixed(0)) + ' ms' : '∞ (timeouts)');

function nodeP99(load: number): number {
  if (load >= CAP * 0.995) return Infinity;
  return BASE_MS + (Math.log(100) / (CAP - load)) * 1000;
}

/** p99 of the mixture of all served requests (bisection on the survival function). */
function clusterP99(parts: { w: number; load: number }[], l1Share: number): number {
  const total = parts.reduce((a, p) => a + p.w, 0) + l1Share;
  if (total <= 0) return BASE_MS;
  const sat = parts.filter((p) => p.load >= CAP * 0.995).reduce((a, p) => a + p.w, 0);
  if (sat / total > 0.01) return Infinity;
  const surv = (t: number) => {
    let s = 0;
    for (const p of parts) {
      if (p.w <= 0) continue;
      const rate = (CAP - p.load) / 1000; // per ms
      s += p.w * (p.load >= CAP * 0.995 ? 1 : t <= BASE_MS ? 1 : Math.exp(-rate * (t - BASE_MS)));
    }
    return s / total; // L1 hits (~0.05 ms) never exceed t > BASE_MS
  };
  let lo = BASE_MS, hi = 10_000;
  for (let k = 0; k < 60; k++) {
    const m = (lo + hi) / 2;
    if (surv(m) > 0.01) lo = m; else hi = m;
  }
  return hi;
}

const PRESETS = [
  { label: 'Uniform', v: 0 },
  { label: 'Zipf long tail', v: 5 },
  { label: 'Viral post', v: 30 },
  { label: 'Celebrity storm', v: 60 },
];

export default function HotKeySimulator() {
  const [nodes, setNodes] = useState(6);
  const [qps, setQps] = useState(100_000);
  const [hot, setHot] = useState(30);
  const [k, setK] = useState(4);
  const [limit, setLimit] = useState(15_000);
  const [mit, setMit] = useState<Mit>({ l1: false, salt: false, coalesce: false, limit: false });

  const sim = useMemo(() => {
    const H = (qps * hot) / 100;
    const cold = qps - H;
    const l1Served = mit.l1 ? H * L1_HIT : 0;
    const h1 = H - l1Served;
    const h2 = mit.coalesce ? Math.min(h1, COALESCE_CAP) : h1;
    const coalesced = h1 - h2;
    const h3 = mit.limit ? Math.min(h2, limit) : h2;
    const dropped = h2 - h3;
    const copies = mit.salt ? Math.min(k, nodes) : 1;
    const load = Array.from({ length: nodes }, () => cold / nodes);
    const hotPart = Array.from({ length: nodes }, () => 0);
    for (let c = 0; c < copies; c++) {
      const n = (HOT_NODE + c) % nodes;
      load[n] += h3 / copies;
      hotPart[n] += h3 / copies;
    }
    const p99s = load.map(nodeP99);
    const p99 = clusterP99(load.map((l) => ({ w: l, load: l })), l1Served);
    const worst = load.reduce((m, l, i) => (l > load[m] ? i : m), 0);
    return { H, cold, l1Served, coalesced, dropped, copies, load, hotPart, p99s, p99, worst, h3 };
  }, [nodes, qps, hot, k, limit, mit]);

  const util = (l: number) => l / CAP;
  const worstU = util(sim.load[sim.worst]);
  const status = (u: number) => (u >= 0.995 ? 'is-sat' : u >= 0.7 ? 'is-warm' : 'is-ok');
  const toggle = (key: keyof Mit) => setMit((m) => ({ ...m, [key]: !m[key] }));

  let advice = '';
  if (worstU >= 0.995) {
    advice = `Node N${sim.worst + 1} is at ${(worstU * 100).toFixed(0)}% of capacity — its queue grows without bound and requests time out. Adding nodes does NOT help: the hot key still lands on one node.`;
  } else if (worstU >= 0.7) {
    advice = `Node N${sim.worst + 1} runs at ${(worstU * 100).toFixed(0)}%: latency climbs steeply as utilisation → 100% (queueing). Other nodes idle at ~${((util(sim.cold / nodes)) * 100).toFixed(0)}%.`;
  } else {
    advice = `All nodes under 70% — healthy. Worst node N${sim.worst + 1} at ${(worstU * 100).toFixed(0)}%.`;
  }
  const narration = `${advice} Client p99 ≈ ${fmtMs(sim.p99)}.${sim.dropped > 0 ? ` ${fmt(sim.dropped)} req/s rejected by the rate limiter.` : ''}`;
  const maxScale = CAP * 1.6;

  return (
    <div class="hot-key-simulator">
      <div class="hot-key-simulator-controls">
        <label>
          <span>Requests on the celebrity key: <b>{hot}%</b></span>
          <input type="range" min={0} max={80} step={1} value={hot} onInput={(e) => setHot(Number((e.currentTarget as HTMLInputElement).value))} aria-valuetext={`${hot} percent`} />
        </label>
        <div class="hot-key-simulator-presets" role="group" aria-label="Skew presets">
          {PRESETS.map((p) => (
            <button type="button" key={p.label} class={hot === p.v ? 'is-on' : ''} aria-pressed={hot === p.v} onClick={() => setHot(p.v)}>
              {p.label} {p.v}%
            </button>
          ))}
        </div>
        <label>
          <span>Total traffic: <b>{fmt(qps)} req/s</b></span>
          <input type="range" min={20_000} max={200_000} step={5_000} value={qps} onInput={(e) => setQps(Number((e.currentTarget as HTMLInputElement).value))} />
        </label>
        <label>
          <span>Cache nodes: <b>{nodes}</b> (each {fmt(CAP)} req/s)</span>
          <input type="range" min={3} max={12} step={1} value={nodes} onInput={(e) => setNodes(Number((e.currentTarget as HTMLInputElement).value))} />
        </label>
      </div>

      <fieldset class="hot-key-simulator-mits">
        <legend>Mitigations (applied in this order)</legend>
        <label class={mit.l1 ? 'is-on' : ''}>
          <input type="checkbox" checked={mit.l1} onChange={() => toggle('l1')} />
          <span><b>1. Local in-process cache (L1)</b> — {L1_HIT * 100}% of hot reads served from app memory (short TTL, e.g. 1–5 s). Cost: staleness.</span>
        </label>
        <label class={mit.coalesce ? 'is-on' : ''}>
          <input type="checkbox" checked={mit.coalesce} onChange={() => toggle('coalesce')} />
          <span><b>2. Request coalescing</b> — concurrent identical reads share one in-flight fetch: ≤ {APP_SERVERS} app servers × 1 per {INFLIGHT_MS} ms = {fmt(COALESCE_CAP)} req/s upstream.</span>
        </label>
        <label class={mit.limit ? 'is-on' : ''}>
          <input type="checkbox" checked={mit.limit} onChange={() => toggle('limit')} />
          <span><b>3. Per-key rate limit</b> — cap at
            <select value={String(limit)} disabled={!mit.limit} onChange={(e) => setLimit(Number((e.currentTarget as HTMLSelectElement).value))} aria-label="Per-key limit">
              {[5_000, 10_000, 15_000, 20_000].map((v) => <option key={v} value={v}>{fmt(v)}</option>)}
            </select>
            req/s; excess gets 429 / stale fallback. Cost: user-visible errors.</span>
        </label>
        <label class={mit.salt ? 'is-on' : ''}>
          <input type="checkbox" checked={mit.salt} onChange={() => toggle('salt')} />
          <span><b>4. Key replication / salting</b> — store <code>key#0..key#{k - 1}</code>, read a random copy →
            <select value={String(k)} disabled={!mit.salt} onChange={(e) => setK(Number((e.currentTarget as HTMLSelectElement).value))} aria-label="Number of copies">
              {[2, 3, 4, 6, 8].map((v) => <option key={v} value={v}>k = {v}</option>)}
            </select>
            copies on different nodes. Cost: writes/invalidations ×{k}.</span>
        </label>
      </fieldset>

      <div class="hot-key-simulator-chart" role="img" aria-label={`Per-node load. ${sim.load.map((l, i) => `N${i + 1} ${Math.round(util(l) * 100)}%`).join(', ')}`}>
        <div class="hot-key-simulator-overlay" aria-hidden="true"><div class="hot-key-simulator-capline" style={{ bottom: `${(CAP / maxScale) * 100}%` }}><span>capacity {fmt(CAP)}</span></div></div>
        {sim.load.map((l, i) => {
          const u = util(l);
          const h = Math.min(l, maxScale) / maxScale;
          const hotH = Math.min(sim.hotPart[i], l) / Math.max(l, 1);
          return (
            <div class="hot-key-simulator-col" key={i}>
              <div class="hot-key-simulator-pct">{Math.round(u * 100)}%</div>
              <div class="hot-key-simulator-track">
                <div class={`hot-key-simulator-bar ${status(u)}`} style={{ height: `${h * 100}%` }}>
                  {sim.hotPart[i] > 0 && <div class="hot-key-simulator-hot" style={{ height: `${hotH * 100}%` }} />}
                </div>
              </div>
              <div class="hot-key-simulator-name">N{i + 1}</div>
            </div>
          );
        })}
      </div>
      <div class="hot-key-simulator-legend">
        <span><i class="sw cold" /> cold keys</span>
        <span><i class="sw hot" /> celebrity key traffic</span>
        <span><i class="sw sat" /> ≥ 100% = saturated</span>
      </div>

      <div class="hot-key-simulator-kpis">
        <div class={Number.isFinite(sim.p99) && sim.p99 < 5 ? 'ok' : Number.isFinite(sim.p99) ? 'warm' : 'sat'}>
          <dt>client p99</dt><dd>{fmtMs(sim.p99)}</dd>
        </div>
        <div><dt>hot key demand</dt><dd>{fmt(sim.H)}/s</dd></div>
        <div><dt>served by L1</dt><dd>{fmt(sim.l1Served)}/s</dd></div>
        <div><dt>collapsed by coalescing</dt><dd>{fmt(sim.coalesced)}/s</dd></div>
        <div class={sim.dropped > 0 ? 'warm' : ''}><dt>rejected (429)</dt><dd>{fmt(sim.dropped)}/s</dd></div>
        <div><dt>hot copies</dt><dd>{sim.copies} × {fmt(sim.h3 / sim.copies)}/s</dd></div>
      </div>

      <p class="hot-key-simulator-narration" aria-live="polite">{narration}</p>

      <div class="hot-key-simulator-tablewrap">
        <table class="hot-key-simulator-table">
          <thead><tr><th>Node</th><th>req/s</th><th>util</th><th>p99</th></tr></thead>
          <tbody>
            {sim.load.map((l, i) => (
              <tr key={i} class={status(util(l))}>
                <td>N{i + 1}{sim.hotPart[i] > 0 ? ' ★' : ''}</td>
                <td>{fmt(l)}</td>
                <td>{Math.round(util(l) * 100)}%</td>
                <td>{fmtMs(sim.p99s[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details class="hot-key-simulator-model">
        <summary>Model assumptions</summary>
        <p>Cold keys spread evenly; the celebrity key hashes to N2 (★ marks nodes holding a copy). Node latency = {BASE_MS} ms + M/M/1 queueing, p99 = ln(100)/(μ − λ). Client p99 is the 99th percentile over all served requests (L1 hits ≈ 0.05 ms). Numbers are illustrative, but the shape — latency exploding as one node nears 100% while others idle — is what you see in production.</p>
      </details>
    </div>
  );
}
