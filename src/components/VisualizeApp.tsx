/** @jsxImportSource preact */
// Visualize mode (docs/VISUALIZE.md v1.2): every scene opens as the COMPLETE picture; all points are listed at once.
// Tap a point → its nodes/edges light up (others dim) and its packets play. Play all walks the points, then returns.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import './visualize.css';
import type { Visual, Scene, PointScene as FlowT, StoryScene as StoryT } from './viz/types';
import { stepsOf } from './viz/types';
import { FLOW_MS } from './viz/FlowScene';
import { SCENE_KINDS } from './viz/registry';
import StoryScene, { inlineMd } from './viz/StoryScene';

interface Props { visual: Visual; title: string; learnUrl: string; anchors: Record<string, string> }

const TAG_LABEL: Record<string, string> = { problem: 'Problem', solution: 'Solution', key: 'Key', trap: 'Trap', tradeoff: 'Trade-off', recap: 'Recap' };
const I = {
  left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6', replay: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  play: 'M7 4.5v15l12-7.5z', pause: 'M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z', overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', eyeOff: 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M19 19v2H6',
};
const Ico = ({ d }: { d: string }) => <svg class="vz-ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={d} /></svg>;

/** Metric card whose number ticks up from 0 (or the previous value) when shown. */
function Metric({ label, unit, value, icon, changed, done, reduced }: { label: string; unit?: string; value?: string; icon: string; changed: boolean; done: boolean; reduced: boolean }) {
  const [shown, setShown] = useState(value);
  const prev = useRef<string | undefined>(undefined);
  useEffect(() => {
    const from = prev.current; prev.current = value;
    const m = value && /^([^\d]*)(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(value);
    if (!m || reduced) { setShown(value); return; }
    const to = Number(m[2].replace(/,/g, ''));
    const fm = from && /(\d[\d,]*(?:\.\d+)?)/.exec(from);
    const start = fm ? Number(fm[1].replace(/,/g, '')) : 0;
    const dec = (m[2].split('.')[1] ?? '').length, commas = m[2].includes(',');
    if (start === to) { setShown(value); return; }
    let raf = 0; const t0 = performance.now();
    const fmt = (n: number) => { const s = n.toFixed(dec); return commas ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 800), e = 1 - (1 - k) ** 3;
      setShown(k >= 1 ? value : `${m[1]}${fmt(start + (to - start) * e)}${m[3]}`);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return (
    <div class={`vz-metric${changed ? ' is-changed' : ''}${value ? '' : ' is-empty'}`}>
      <span class="vz-metric-k"><Ico d={icon} />{label}</span>
      <span class="vz-metric-v">{shown ?? '—'}{shown && unit ? <small> {unit}</small> : null}{done && value ? <span class="vz-done" aria-hidden="true">✓</span> : null}</span>
    </div>
  );
}
const metricIcon = (unit = '', label = '') => /ms|min|hour|sec|\bs\b|latency|time|p99/i.test(unit + ' ' + label) ? 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2' : /%|ratio|hit|avail/i.test(unit + label) ? 'M4 20V10M10 20V4M16 20v-7M22 20H2' : /storage|tb|gb|cache|space|length/i.test(unit + label) ? 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3zM4 6c0 1.7 3.6 3 8 3s8-1.3 8-3' : 'M13 2L4 14h7l-1 8 9-12h-7z';

export default function VisualizeApp({ visual, title, learnUrl, anchors }: Props) {
  const scenes = visual.scenes;
  const KEY = `prepos:viz:${visual.topicId}`;
  const [si, setSi] = useState(0);
  const [active, setActive] = useState(-1); // flow: selected point · story: open panel · -1 = overview
  const [playing, setPlaying] = useState(false);
  const [replay, setReplay] = useState(0);
  const [recall, setRecall] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [reduced, setReduced] = useState(false);
  const [ready, setReady] = useState(false);
  const [mmOpen, setMmOpen] = useState(false);
  const [played, setPlayed] = useState<Record<number, boolean>>({}); // scene → every point has been shown once
  const rootRef = useRef<HTMLDivElement>(null);

  const scene: Scene = scenes[si] ?? scenes[0];
  const N = stepsOf(scene);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (v && Number.isInteger(v.scene) && scenes[v.scene]) {
        setSi(v.scene);
        if (Number.isInteger(v.point) && v.point >= -1 && v.point < stepsOf(scenes[v.scene])) setActive(v.point);
      }
      if (localStorage.getItem('prepos:viz:recall') === '1') setRecall(true);
    } catch { /* ignore */ }
    try {
      const mq = matchMedia('(prefers-reduced-motion: reduce)');
      setReduced(mq.matches);
      mq.addEventListener?.('change', () => setReduced(mq.matches));
    } catch { /* ignore */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) try { localStorage.setItem(KEY, JSON.stringify({ scene: si, point: active })); } catch { /* ignore */ } }, [si, active, ready]);
  useEffect(() => { if (active === N - 1 && !played[si]) setPlayed((p) => ({ ...p, [si]: true })); }, [active, si]);
  // phones: bring the canvas into view whenever the selected point changes
  const userMoved = useRef(false);
  useEffect(() => {
    if (!userMoved.current) return;
    userMoved.current = false;
    const root = rootRef.current, c = canvasRef.current;
    if (!root || !c || root.getBoundingClientRect().width >= 880 || scene.kind === 'story') return;
    c.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [active]);
  useEffect(() => { if (ready) try { localStorage.setItem('prepos:viz:recall', recall ? '1' : '0'); } catch { /* ignore */ } }, [recall, ready]);

  const pickScene = (i: number) => { setPlaying(false); setActive(-1); setSi(i); };
  const canvasRef = useRef<HTMLDivElement>(null);
  const toggle = (i: number) => { userMoved.current = true; setPlaying(false); setActive(active === i ? -1 : i); setReplay((r) => r + 1); };
  const move = (d: 1 | -1) => { userMoved.current = true; setPlaying(false); setActive((a) => (a < 0 ? (d > 0 ? 0 : N - 1) : a + d >= N || a + d < 0 ? -1 : a + d)); };
  const togglePlay = () => { userMoved.current = true; if (playing) { setPlaying(false); setActive(-1); } else { setActive(0); setPlaying(true); setReplay((r) => r + 1); } };

  // Play all: ~3 s per point (longer when a point has several packets), then back to the overview
  useEffect(() => {
    if (!playing) return;
    const flows = scene.kind !== 'story' ? ((scene as FlowT).steps[active]?.flow?.length ?? 0) : 0;
    const dwell = scene.kind === 'story' ? 3800 : Math.max(3000, flows * FLOW_MS + 700);
    const t = setTimeout(() => { if (active >= N - 1) { setPlaying(false); setActive(-1); setPlayed((p) => ({ ...p, [si]: true })); } else setActive(active + 1); }, dwell);
    return () => clearTimeout(t);
  }, [playing, active, si]);

  // keys: ← → move between points (inside the visual, or when nothing else has focus); ↑ ↓ / Esc / R / Space only inside .vz,
  // so Space still scrolls the page elsewhere. Scene tabs handle their own arrows (roving focus).
  const keyRef = useRef<(e: KeyboardEvent) => void>();
  keyRef.current = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const el = e.target as HTMLElement;
    if (el?.closest?.('input, textarea, select, [contenteditable="true"], .theme-menu[open]')) return;
    if (el?.closest?.('[role="tab"], .vz-stop')) return;
    const inside = !!rootRef.current && rootRef.current.contains(el);
    const free = inside || el === document.body || el === document.documentElement || !el;
    if ((free && e.key === 'ArrowRight') || (inside && e.key === 'ArrowDown')) { e.preventDefault(); move(1); }
    else if ((free && e.key === 'ArrowLeft') || (inside && e.key === 'ArrowUp')) { e.preventDefault(); move(-1); }
    else if (!free) return;
    else if (e.key === 'Escape') { setPlaying(false); setActive(-1); }
    else if (e.key === 'r' || e.key === 'R') setReplay((r) => r + 1);
    else if (e.key === ' ' && inside && !el?.closest?.('button, a, summary, [role="button"]')) { e.preventDefault(); togglePlay(); }
  };
  useEffect(() => { const h = (e: KeyboardEvent) => keyRef.current?.(e); document.addEventListener('keydown', h); return () => document.removeEventListener('keydown', h); }, []);

  // swipe on the canvas = next / previous point (native listeners — Preact's onTouch* detection is unreliable)
  const swipeRef = useRef<(d: 1 | -1) => void>();
  swipeRef.current = move;
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let s: { x: number; y: number } | null = null, multi = false;
    const start = (e: TouchEvent) => { if (e.touches.length > 1) { multi = true; s = null; return; } multi = false; const t = e.touches[0]; s = t ? { x: t.clientX, y: t.clientY } : null; };
    const end = (e: TouchEvent) => {
      const t = e.changedTouches[0], a = s; s = null;
      if (!a || !t || multi) return; // pinch-zoom is not a swipe
      const dx = t.clientX - a.x, dy = t.clientY - a.y;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) swipeRef.current?.(dx < 0 ? 1 : -1);
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', end, { passive: true });
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchend', end); };
  }, [si]);

  const metrics = useMemo(() => {
    if (scene.kind === 'story') return null;
    const vals: Record<string, string> = {};
    (scene as FlowT).steps.forEach((s) => Object.assign(vals, s.metrics ?? {}));
    return vals;
  }, [scene]);
  const changedMetrics = new Set(scene.kind !== 'story' && active >= 0 ? Object.keys((scene as FlowT).steps[active]?.metrics ?? {}) : []);

  const flowLabel = (s: FlowT) => active >= 0
    ? `Point ${active + 1} of ${N}: ${s.steps[active].title}. Highlighted in the diagram of ${s.title}.`
    : `Diagram of ${s.title}${Array.isArray(s.nodes) ? ': ' + (s.nodes as { label: string; rejected?: boolean }[]).map((n) => n.label + (n.rejected ? ' (rejected)' : '')).join(', ') : ''}.`;
  const status = active >= 0 ? `${scene.kind === 'story' ? 'Panel' : 'Point'} ${active + 1}/${N}` : 'Overview';

  const tools = (
    <div class="vz-tools" role="group" aria-label="Playback">
      {scene.kind === 'story' && <button type="button" class="vz-tool" aria-pressed={recall} onClick={() => setRecall(!recall)} title="Recall mode: blur the words, keep the pictures"><Ico d={recall ? I.eyeOff : I.eye} /><span>Recall</span></button>}
      {scene.kind !== 'story' && <button type="button" class="vz-tool vz-tool--icon" onClick={() => setReplay((r) => r + 1)} title="Replay packets (R)" aria-label="Replay packets"><Ico d={I.replay} /></button>}
      {active >= 0 && <button type="button" class="vz-tool" onClick={() => { setPlaying(false); setActive(-1); }} title="Back to the whole picture (Esc)"><Ico d={I.overview} /><span>Overview</span></button>}
      <button type="button" class="vz-tool vz-tool--go" aria-pressed={playing} onClick={togglePlay} title="Play all / stop (Space)"><Ico d={playing ? I.pause : I.play} /><span>{playing ? 'Stop' : 'Play all'}</span></button>
    </div>
  );

  return (
    <div class={`vz${active >= 0 && scene.kind !== 'story' ? ' is-pointing' : ''}`} ref={rootRef}>
      <header class="vz-head">
        <h1 class="vz-title">{title}</h1>
        {visual.hook && <p class="vz-hook" dangerouslySetInnerHTML={{ __html: inlineMd(visual.hook) }} />}
        {visual.mentalModel && (
          <div class={`vz-mm${mmOpen ? ' is-open' : ''}`}>
            {visual.mentalModel.analogy && <button type="button" class="vz-mm-a" aria-expanded={mmOpen} onClick={() => setMmOpen(!mmOpen)}><span class="vz-mm-k">Picture it</span>{visual.mentalModel.analogy}</button>}
            {(visual.mentalModel.chunks?.length ?? 0) > 0 && (
              <ol class="vz-chunks" aria-label="The shape of the topic">
                {visual.mentalModel.chunks!.map((c, i) => <li key={i}><span class="vz-chunk-n">{i + 1}</span>{c}</li>)}
              </ol>
            )}
          </div>
        )}
      </header>

      {scenes.length > 1 && (
        <div class="vz-tabs" role="tablist" aria-label="Scenes">
          {scenes.map((s, i) => (
            <button key={s.id} type="button" role="tab" id={`vz-tab-${s.id}`} aria-selected={i === si} aria-controls="vz-stage" tabIndex={i === si ? 0 : -1} class={i === si ? 'on' : ''} onClick={() => pickScene(i)}
              onKeyDown={(e) => {
                const k = e.key, n = scenes.length;
                const to = k === 'ArrowRight' ? (i + 1) % n : k === 'ArrowLeft' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
                if (to < 0) return;
                e.preventDefault(); pickScene(to);
                (e.currentTarget.parentElement?.children[to] as HTMLElement | undefined)?.focus();
              }}>
              <span class="vz-tab-n">{i + 1}</span>{s.title}{s.kind === 'story' && <span class="vz-tab-kind">story</span>}
            </button>
          ))}
        </div>
      )}

      {scene.kind !== 'story' ? (() => {
        const fs = scene as FlowT;
        const Kind = SCENE_KINDS[fs.kind];
        return (
          <div class="vz-body" id="vz-stage" role={scenes.length > 1 ? 'tabpanel' : undefined} aria-labelledby={scenes.length > 1 ? `vz-tab-${fs.id}` : undefined}>
            <section class="vz-stage" aria-label="Diagram">
              <div class="vz-canvas" ref={canvasRef}>
                <div class="vz-hud">
                  {fs.metrics?.length ? (
                    <div class="vz-metrics">
                      {fs.metrics.map((m) => <Metric key={`${fs.id}-${m.id}`} label={m.label} unit={m.unit} value={metrics?.[m.id]} icon={metricIcon(m.unit, m.label)} changed={changedMetrics.has(m.id)} done={active < 0 && !!played[si]} reduced={reduced} />)}
                    </div>
                  ) : <span />}
                  {tools}
                </div>
                {Kind
                  ? <Kind key={fs.id} scene={fs} active={active} replay={replay} reduced={reduced} label={flowLabel(fs)} />
                  : <div class="vz-canvas-svg vz-unsupported"><p>This diagram kind (<code>{fs.kind}</code>) is not available yet — the points on the side still work.</p></div>}
                {active >= 0 && (
                  <div class={`vz-caption vz-pt--${fs.steps[active].tag ?? 'key'}`} aria-hidden="true">
                    <span class="vz-pt-n">{active + 1}</span>
                    <span><b>{fs.steps[active].title}</b>{fs.steps[active].keyIdea && <> — <span dangerouslySetInnerHTML={{ __html: inlineMd(fs.steps[active].keyIdea!) }} /></>}</span>
                  </div>
                )}
                {fs.legend?.length ? <ul class="vz-legend" aria-label="Packet colours">{fs.legend.map((k) => <li key={k} class={`vz-k-${k}`}><span />{k}</li>)}</ul> : null}
              </div>
            </section>
            <aside class="vz-side" aria-label="Points">
              <div class="vz-side-head"><span class="vz-sec-k">{N} points · tap one</span><span class="vz-side-st" aria-live="polite">{status}</span></div>
              <ol class="vz-points">
                {fs.steps.map((p, i) => {
                  const on = i === active;
                  const src = p.source ?? fs.source;
                  return (
                    <li key={i} id={`vz-pt-${si}-${i}`} class={`vz-pt vz-pt--${p.tag ?? 'key'}${on ? ' is-on' : ''}${active >= 0 && !on ? ' is-off' : ''}`}>
                      <button type="button" class="vz-pt-btn" aria-pressed={on} onClick={() => toggle(i)}>
                        <span class="vz-pt-top"><span class="vz-pt-n">{i + 1}</span>{p.tag && <span class={`vz-tag vz-tag--${p.tag}`}>{TAG_LABEL[p.tag] ?? p.tag}</span>}</span>
                        <span class="vz-pt-title">{p.title}</span>
                        {p.keyIdea && <span class="vz-pt-key" dangerouslySetInnerHTML={{ __html: inlineMd(p.keyIdea) }} />}
                      </button>
                      {on && (p.changed?.length ?? 0) > 0 && (
                        <ul class="vz-pt-ch" aria-label="What changed">{p.changed!.map((c, k) => { const m = /^([+~−-])\s*(.*)$/.exec(c); const sign = m?.[1] === '-' ? '−' : m?.[1] ?? '•'; return <li key={k} class={`vz-ch--${sign === '+' ? 'add' : sign === '~' ? 'mod' : 'del'}`}><b aria-hidden="true">{sign}</b>{m?.[2] ?? c}</li>; })}</ul>
                      )}
                      <details class="vz-pt-src">
                        <summary>from lesson</summary>
                        <p dangerouslySetInnerHTML={{ __html: inlineMd(p.text) }} />
                        {src && <a class="vz-readmore" href={`${learnUrl}#${encodeURIComponent(src)}`}><Ico d={I.book} />Read in lesson{anchors[src] ? <> — <span>{anchors[src]}</span></> : null} →</a>}
                      </details>
                    </li>
                  );
                })}
              </ol>
              <p class="vz-hint"><kbd>←</kbd><kbd>→</kbd> point · <kbd>Esc</kbd> overview · <kbd>R</kbd> replay · <kbd>Space</kbd> play all</p>
            </aside>
          </div>
        );
      })() : (
        <section class="vz-storywrap" id="vz-stage" role={scenes.length > 1 ? 'tabpanel' : undefined} aria-labelledby={scenes.length > 1 ? `vz-tab-${scene.id}` : undefined} ref={canvasRef}>
          <div class="vz-story-tools">{tools}</div>
          <StoryScene scene={scene as StoryT} open={active} setOpen={(i) => { setPlaying(false); setActive(i); }} reduced={reduced} recall={recall} revealed={revealed} reveal={(id) => setRevealed((r) => ({ ...r, [id]: true }))} />
          {(() => { const src = (scene as StoryT).source; return src ? <a class="vz-readmore vz-story-src" href={`${learnUrl}#${encodeURIComponent(src)}`}><Ico d={I.book} />Read the full answer in the lesson{anchors[src] ? <> — <span>{anchors[src]}</span></> : null} →</a> : null; })()}
        </section>
      )}

      <div class="vz-mbar" role="group" aria-label="Point navigation">
        <button type="button" class="vz-btn" onClick={() => move(-1)} aria-label="Previous point"><Ico d={I.left} /></button>
        <button type="button" class="vz-btn vz-btn--go" aria-pressed={playing} onClick={togglePlay}><Ico d={playing ? I.pause : I.play} /><span class="vz-btn-t">{playing ? `Stop · ${status}` : active >= 0 ? status : 'Play all'}</span></button>
        <button type="button" class="vz-btn" onClick={() => move(1)} aria-label="Next point"><Ico d={I.right} /></button>
      </div>
    </div>
  );
}
