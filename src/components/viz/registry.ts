// Visualize — diagram kinds. Every non-story kind renders a canvas from SceneProps and reuses the shared
// point cards (scene.steps), metrics strip and legend in VisualizeApp. To add a kind: import its component
// here and add it to SCENE_KINDS (key = the `kind` string used in the JSON). `story` has its own layout.
import type { ComponentType } from 'preact';
import type { SceneProps } from './types';
import FlowScene from './FlowScene';
import SequenceScene from './SequenceScene';
import CellsScene from './CellsScene';
import MapScene from './MapScene';

export const SCENE_KINDS: Record<string, ComponentType<SceneProps<any>>> = {
  flow: FlowScene,
  sequence: SequenceScene, // v1.3 — who calls whom (LLD, CS, Spring internals)
  cells: CellsScene,       // v1.3 — DSA snapshots (array/grid/list/tree/graph/buckets)
  map: MapScene,           // v1.3 — concept map for Q&A banks / index pages
};
