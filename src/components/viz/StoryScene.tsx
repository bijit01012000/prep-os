/** @jsxImportSource preact */
// Visualize — "story" scene (v1.2): a behavioral STAR answer as a comic grid — tension road on top, every panel
// visible at once (art + beat + title + stat + gist); tap a panel to expand its verbatim text. Recall mode blurs words.
import { useEffect, useRef } from 'preact/hooks';
import type { StoryScene as StorySceneT, Mood, VPanel } from './types';
import { useSize } from './camera';
import { Glyph, VizDefs, prism } from './shapes';

export const TENSION: Record<Mood, number> = { calm: 0.2, alarm: 1, focus: 0.7, win: 0.08, reflect: 0.36 };
export const BEAT_LETTER: Record<string, string> = { situation: 'S', task: 'T', action: 'A', result: 'R', lesson: 'L' };
export const BEAT_LABEL: Record<string, string> = { situation: 'Situation', task: 'Task', action: 'Action', result: 'Result', lesson: 'Lesson' };
const r1 = (n: number) => Math.round(n * 10) / 10;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Tiny inline markdown (bold / italic / code) over escaped text; optional exact-substring keyword highlights. */
export function inlineMd(src: string, keywords: string[] = []): string {
  let s = esc(src);
  const kws = [...new Set(keywords.filter((k) => k && k.length > 1))].sort((a, b) => b.length - a.length).map(esc);
  if (kws.length) s = s.replace(new RegExp('(' + kws.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g'), '\u0001$1\u0002');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
  return s.replace(/\u0001/g, '<mark class="vz-kw">').replace(/\u0002/g, '</mark>');
}

/** Panel illustration: mood-coloured isometric platform with 1–3 sticker icons. */
function PanelArt({ p }: { p: VPanel }) {
  const [a, b, c] = p.scene;
  return (
    <svg class="vz-pa" viewBox="-110 -150 220 200" aria-hidden="true" focusable="false">
      <ellipse class="vz-shadow" cx="6" cy="22" rx="98" ry="34" />
      {prism([[-56, -46], [56, -46], [56, 46], [-56, 46]], 0, 14, 'vz-plat')}
      {prism([[-44, -34], [44, -34], [44, 34], [-44, 34]], 14, 3, 'vz-plat vz-f--inset')}
      {b && <Glyph name={b} x={-64} y={-58} size={50} sticker cls="vz-st2" />}
      {c && <Glyph name={c} x={64} y={-48} size={46} sticker cls="vz-st3" />}
      <g class="vz-hero"><Glyph name={a} x={0} y={-82} size={84} sticker cls="vz-st1" /></g>
    </svg>
  );
}

/** Tension road: mood curve with one clickable stop per panel. */
function Road({ scene, open, onPick }: { scene: StorySceneT; open: number; onPick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { w } = useSize(ref, { w: 1000, h: 150 });
  const narrow = w < 640;
  const n = scene.panels.length, W = narrow ? 560 : 1000, H = narrow ? 168 : 150, x0 = narrow ? 58 : 80;
  const step = n > 1 ? (W - 2 * x0) / (n - 1) : 0;
  const pts = scene.panels.map((p, i) => ({ x: x0 + i * step, y: H - 40 - TENSION[p.mood ?? 'focus'] * (H - 76) }));
  let d = `M${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < n; i++) { const mx = (pts[i - 1].x + pts[i].x) / 2; d += `C${r1(mx)} ${r1(pts[i - 1].y)} ${r1(mx)} ${r1(pts[i].y)} ${r1(pts[i].x)} ${r1(pts[i].y)}`; }
  return (
    <div class="vz-road-wrap" ref={ref}>
    <svg class="vz-road-svg" viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Tension across the story">
      <VizDefs id="vz" />
      <text class="vz-arc-k" transform={`translate(16 ${H - 30}) rotate(-90)`}>TENSION ↑</text>
      <path class="vz-road-edge" d={d} />
      <path class="vz-road" d={d} />
      <path class="vz-road-dash" d={d} />
      {scene.panels.map((p, i) => (
        <g key={p.id} class={`vz-stop vz-mood-${p.mood ?? 'focus'}${i === open ? ' is-cur' : ''}`} transform={`translate(${r1(pts[i].x)} ${r1(pts[i].y)})`}
          role="button" tabIndex={0} aria-label={`${BEAT_LABEL[p.beat] ?? p.beat}: ${p.title}`} aria-pressed={i === open}
          onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(i); } }}>
          <circle class="vz-stop-sh" cx="3" cy="5" r="25" />
          <circle class="vz-stop-c" r="25" />
          <Glyph name={p.scene[0]} size={30} cls="vz-st1" />
          <text class="vz-stop-t" y="44" text-anchor="middle">{BEAT_LETTER[p.beat]}{i + 1}</text>
        </g>
      ))}
    </svg>
    </div>
  );
}

export default function StoryScene({ scene, open, setOpen, recall, revealed, reveal, reduced = false }: {
  scene: StorySceneT; open: number; setOpen: (i: number) => void; recall: boolean; reduced?: boolean;
  revealed: Record<string, boolean>; reveal: (id: string) => void;
}) {
  const pick = (i: number) => setOpen(open === i ? -1 : i);
  // keep the open panel in view however it was opened (tap, road stop, keys, swipe, Play all)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (open < 0) return;
    document.getElementById(`vz-panel-${scene.panels[open]?.id}`)?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  }, [open]);
  return (
    <div class={`vz-story${recall ? ' is-recall' : ''}`}>
      <div class="vz-story-head">
        {scene.hookIcon && <svg class="vz-hookic" viewBox="-30 -30 60 60" aria-hidden="true" focusable="false"><circle class="vz-hookic-c" r="27" /><Glyph name={scene.hookIcon} size={34} sticker cls="vz-st1" /></svg>}
        <p class="vz-story-hook">{scene.hook ?? scene.title}</p>
      </div>
      {scene.arc !== false && <Road scene={scene} open={open} onPick={pick} />}
      <ol class="vz-comic">
        {scene.panels.map((p, i) => {
          const isOpen = open === i;
          const gist = p.gist ?? p.keyIdea;
          const shown = !recall || revealed[p.id];
          return (
            <li key={p.id} id={`vz-panel-${p.id}`} class={`vz-cp vz-mood-${p.mood ?? 'focus'}${isOpen ? ' is-open' : ''}`}>
              <button type="button" class="vz-cp-btn" aria-expanded={isOpen} aria-controls={`vz-cpt-${p.id}`} onClick={() => pick(i)}>
                <span class="vz-cp-art"><PanelArt p={p} />{p.stat && <span class="vz-cp-stat"><b>{p.stat.value}</b>{p.stat.label && <small>{p.stat.label}</small>}</span>}</span>
                <span class="vz-cp-body">
                  <span class={`vz-tag vz-beat-tag vz-beat--${p.beat}`}>{BEAT_LETTER[p.beat]}{i + 1} · {BEAT_LABEL[p.beat] ?? p.beat}</span>
                  <span class="vz-cp-title">{p.title}</span>
                  {gist && <span class={`vz-cp-gist${shown ? '' : ' is-blur'}`} dangerouslySetInnerHTML={{ __html: inlineMd(gist) }} />}
                  {!isOpen && <span class="vz-cp-more">{recall ? 'Tell it, then tap' : 'Tap for the exact words'}</span>}
                </span>
              </button>
              {isOpen && (
                <div class="vz-cp-text" id={`vz-cpt-${p.id}`}>
                  {shown
                    ? <p dangerouslySetInnerHTML={{ __html: inlineMd(p.text, p.keywords) }} />
                    : <button type="button" class="vz-btn vz-btn--sm" onClick={() => reveal(p.id)}>Reveal the words</button>}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
