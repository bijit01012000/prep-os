// Visualize schema v1 / v1.1 / v1.2 (flow `steps` are "points": 4–6 per scene) — see docs/VISUALIZE.md. Validated by tools/qa/test_visuals.mjs.
export type Tag = 'problem' | 'solution' | 'key' | 'trap' | 'tradeoff' | 'recap';
export type PacketKind = 'request' | 'response' | 'async' | 'handshake' | 'error';
export interface VNode { id: string; label: string; icon?: string; shape?: string; x: number; y: number; tier?: string; rejected?: boolean }
export interface VEdge { id: string; from: string; to: string; label?: string; style?: 'solid' | 'dashed'; rejected?: boolean }
export interface VFlow { edge: string; dir?: 'fwd' | 'back'; kind?: PacketKind; label?: string }
export interface VStep {
  title: string; tag?: Tag; text: string; keyIdea?: string;
  show?: string[]; focus?: string[]; flow?: VFlow[];
  metrics?: Record<string, string>; changed?: string[]; source?: string;
  annotations?: { node: string; text: string }[];
}
export interface VMetric { id: string; label: string; unit?: string; icon?: string }
export interface FlowScene {
  id: string; title: string; kind: 'flow'; source?: string;
  metrics?: VMetric[]; legend?: PacketKind[];
  nodes: VNode[]; edges: VEdge[]; steps: VStep[];
}
export type Beat = 'situation' | 'task' | 'action' | 'result' | 'lesson';
export type Mood = 'calm' | 'alarm' | 'focus' | 'win' | 'reflect';
export interface VPanel {
  id: string; beat: Beat; title: string; scene: string[]; mood?: Mood;
  stat?: { value: string; label?: string }; text: string; keywords?: string[]; source?: string;
  gist?: string; keyIdea?: string;
}
export interface StoryScene {
  id: string; title: string; kind: 'story'; source?: string;
  hookIcon?: string; hook?: string; arc?: boolean; panels: VPanel[];
}
/** Any point-card kind (flow, sequence, cells, map, …): a diagram + 4–6 `steps` (points). Kind-specific fields pass through. */
export interface PointScene {
  id: string; title: string; kind: string; source?: string;
  metrics?: VMetric[]; legend?: PacketKind[]; steps: VStep[];
  [extra: string]: unknown;
}
export type Scene = FlowScene | StoryScene | PointScene;
/** Props every diagram kind receives (see viz/registry.ts). `active` = selected point index, -1 = overview. */
export interface SceneProps<S = PointScene> { scene: S; active: number; replay: number; reduced: boolean; label: string }
export const isStory = (s: Scene): s is StoryScene => s.kind === 'story';
export interface Visual {
  topicId: string; hook?: string; skip?: string;
  mentalModel?: { analogy?: string; chunks?: string[] };
  scenes: Scene[];
}
export const stepsOf = (s: Scene): number => (isStory(s) ? s.panels.length : (s as PointScene).steps?.length ?? 0);
