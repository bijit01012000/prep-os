// Visualize — diagram kinds. Every non-story kind renders a canvas from SceneProps and reuses the shared
// point cards (scene.steps), metrics strip and legend in VisualizeApp. To add a kind: add a loader to LOADERS
// (key = the `kind` string used in the JSON). `story` has its own layout.
// The v1.3 kinds are code-split: each one is fetched with import() the first time a scene of that kind is shown, so a page
// only downloads the renderers it uses. Before the chunk arrives the canvas shows an empty (busy) placeholder.
import { h, type ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { SceneProps } from './types';
import FlowScene from './FlowScene'; // eager: the most common kind, already in the main chunk (VisualizeApp uses FLOW_MS), keeps SSR

type Kind = ComponentType<SceneProps<any>>;
const LOADERS: Record<string, () => Promise<{ default: Kind }>> = {
  sequence: () => import('./SequenceScene'), // v1.3 — who calls whom (LLD, CS, Spring internals)
  cells: () => import('./CellsScene'),       // v1.3 — DSA snapshots (array/grid/list/tree/graph/buckets)
  map: () => import('./MapScene'),           // v1.3 — concept map for Q&A banks / index pages
};
const loaded: Record<string, Kind> = {};
const pending: Record<string, Promise<Kind>> = {};
const load = (kind: string) => (pending[kind] ??= LOADERS[kind]().then((m) => (loaded[kind] = m.default)));

function lazyKind(kind: string): Kind {
  return function LazyKind(props: SceneProps<any>) {
    const [C, setC] = useState<Kind | undefined>(() => loaded[kind]);
    useEffect(() => {
      if (C) return;
      let live = true;
      load(kind).then((k) => { if (live) setC(() => k); }).catch(() => { /* chunk failed: keep placeholder */ });
      return () => { live = false; };
    }, []);
    return C ? h(C, props) : h('div', { class: 'vz-canvas-svg vz-loading', role: 'img', 'aria-label': props.label, 'aria-busy': 'true' });
  };
}

export const SCENE_KINDS: Record<string, Kind> = { flow: FlowScene, ...Object.fromEntries(Object.keys(LOADERS).map((k) => [k, lazyKind(k)])) };
/** Start fetching a kind's renderer early (e.g. on tab hover). */
export const preloadKind = (kind: string) => { if (LOADERS[kind] && !loaded[kind]) load(kind).catch(() => {}); };
