// Visualize mode data: src/content/visuals/<subject>/<slug>.json (docs/VISUALIZE.md). Folders starting with "_" are ignored,
// and a file with `"skip": "reason"` (or no scenes) means the topic has no Visualize tab.
import type { Visual } from '../components/viz/types';

const files = import.meta.glob<Visual>('../content/visuals/*/*.json', { eager: true, import: 'default' });
const byKey = new Map<string, Visual>();
for (const [p, v] of Object.entries(files)) {
  const m = /visuals\/([^/]+)\/([^/]+)\.json$/.exec(p);
  if (!m || m[1].startsWith('_') || !v || v.skip || !Array.isArray(v.scenes) || !v.scenes.length) continue;
  byKey.set(`${m[1]}/${m[2]}`, v);
}
/** Visual for a topic route (subject + slug), if one exists. */
export const visualFor = (subject: string, slug: string): Visual | undefined => byKey.get(`${subject}/${slug}`);
export const hasVisual = (subject: string, slug: string) => byKey.has(`${subject}/${slug}`);
export const visualKeys = () => [...byKey.keys()];
