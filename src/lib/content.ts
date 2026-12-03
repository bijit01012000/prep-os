import { getCollection, type CollectionEntry } from 'astro:content';
import { subjects, getSubject, PRIVATE_SUBJECTS, REMOVED_SUBJECTS, isPublicBuild } from './subjects';
import { scrubData } from './public-scrub';
import { hashStr, normText } from './cards.js';

export type TopicEntry = CollectionEntry<'topics'>;
export type Topic = TopicEntry['data'];

let cache: Topic[] | undefined;

/** All topics for visible subjects, sorted by subject order → `order` → title. */
export async function getTopics(): Promise<Topic[]> {
  if (cache) return cache;
  const all = await getCollection('topics');
  const order = new Map(subjects.map((s, i) => [s.id, i]));
  const seen = new Set<string>();
  const out: Topic[] = [];
  for (const e of all) {
    const t = e.data;
    if (!getSubject(t.subject)) {
      if (![...PRIVATE_SUBJECTS, ...REMOVED_SUBJECTS].includes(t.subject))
        console.warn(`[prep-os] topic ${e.id}: unknown subject "${t.subject}" — skipped`);
      continue;
    }
    const key = `${t.subject}/${t.slug}`;
    if (seen.has(key)) { console.warn(`[prep-os] duplicate route ${key} (${e.id}) — skipped`); continue; }
    seen.add(key);
    // Guest/public build: strip links + cross-references into the personal material (build-time only, JSON untouched).
    out.push(isPublicBuild ? scrubData(t) : t);
  }
  // Group rank inside a subject = smallest `order` among its topics (so source order decides group order).
  const gRank = new Map<string, number>();
  for (const t of out) {
    const k = `${t.subject}|${t.group ?? ''}`;
    gRank.set(k, Math.min(gRank.get(k) ?? Infinity, t.order ?? 1e9));
  }
  const sRank = new Map<string, number>();
  for (const t of out) {
    const k = `${t.subject}|${t.group ?? ''}|${t.subgroup ?? ''}`;
    sRank.set(k, Math.min(sRank.get(k) ?? Infinity, t.order ?? 1e9));
  }
  const sr = (t: Topic) => sRank.get(`${t.subject}|${t.group ?? ''}|${t.subgroup ?? ''}`)!;
  const gr = (t: Topic) => gRank.get(`${t.subject}|${t.group ?? ''}`)!;
  out.sort(
    (a, b) =>
      (order.get(a.subject)! - order.get(b.subject)!) ||
      (gr(a) - gr(b)) ||
      (a.group ?? '').localeCompare(b.group ?? '') ||
      (sr(a) - sr(b)) ||
      (a.subgroup ?? '').localeCompare(b.subgroup ?? '') ||
      ((a.order ?? 1e9) - (b.order ?? 1e9)) ||
      a.title.localeCompare(b.title),
  );
  cache = out;
  return out;
}

export async function getTopicsBySubject(subject: string) {
  return (await getTopics()).filter((t) => t.subject === subject);
}

export interface SubGroup { sub: string; topics: Topic[] }
export interface TopicGroup { group: string; topics: Topic[]; subs: SubGroup[] }
/** Topics of one subject split into groups → subgroups (sorted order). Missing group/subgroup = ''. */
export function groupTopics(list: Topic[]): TopicGroup[] {
  const out: TopicGroup[] = [];
  for (const t of list) {
    const g = t.group ?? '', sg = t.subgroup ?? '';
    let last = out[out.length - 1];
    if (!last || last.group !== g) out.push((last = { group: g, topics: [], subs: [] }));
    last.topics.push(t);
    const ls = last.subs[last.subs.length - 1];
    if (ls && ls.sub === sg) ls.topics.push(t);
    else last.subs.push({ sub: sg, topics: [t] });
  }
  return out;
}

export const slugify = (s: string) =>
  s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[`*_]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) || 'section';

export interface TocItem { id: string; text: string; level: number }

/** Top-level heading blocks → TOC entries; assigns unique ids in place. */
export function buildToc(topic: Topic): TocItem[] {
  const used = new Set<string>();
  const toc: TocItem[] = [];
  for (const b of topic.learn as any[]) {
    if (b.type !== 'heading') continue;
    let id = b.id ? slugify(String(b.id)) : slugify(String(b.text ?? ''));
    let n = 2;
    const baseId = id;
    while (used.has(id) || id === 'questions' || id === 'related') id = `${baseId}-${n++}`;
    used.add(id);
    b.id = id;
    toc.push({ id, text: String(b.text ?? ''), level: b.level === 3 ? 3 : 2 });
  }
  return toc;
}

export interface SourceInfo { id: string; title: string; url?: string }

/** Resolve block/question source ids against the topic's `sources` list (exact → same file before '#'). */
export function resolveSources(topic: Topic, ids: unknown): SourceInfo[] {
  const list = Array.isArray(ids) ? ids : ids ? [ids] : [];
  return list.map((raw: any) => {
    const id = typeof raw === 'string' ? raw : raw?.id ?? String(raw);
    const exact = topic.sources.find((s) => s.id === id);
    const base = id.split('#')[0];
    const near = exact ?? topic.sources.find((s) => s.id.split('#')[0] === base);
    const title = exact?.title ?? (near ? `${near.title ?? near.id} — ${id.includes('#') ? id.slice(id.indexOf('#') + 1) : ''}` : id);
    return { id, title: title || id, url: (exact ?? near)?.url };
  });
}

/** Learn-block indices (top level) the user may edit: StarToggle blocks anywhere; for `behavioral`, markdown under an "answer" heading;
 *  for `behavioral` and `projects`, any markdown block of ≥ 140 chars. Keys → 'md' | 'star'. */
export function editableBlocks(topic: Topic): Map<number, 'md' | 'star'> {
  const out = new Map<number, 'md' | 'star'>();
  let inAnswer = false;
  (topic.learn as any[]).forEach((b, i) => {
    if (!b || typeof b !== 'object') return;
    if (b.type === 'heading') { inAnswer = /answer/i.test(String(b.text ?? '')); return; }
    if (b.type === 'interactive' && b.component === 'StarToggle') out.set(i, 'star');
    else if (b.type === 'markdown' && topic.subject === 'behavioral' && inAnswer) out.set(i, 'md');
    // Behavioral + Projects: every substantial paragraph/list block (your own story, project explanations) can get a "My version".
    else if (b.type === 'markdown' && (topic.subject === 'behavioral' || topic.subject === 'projects') && String(b.md ?? '').trim().length >= 140) out.set(i, 'md');
  });
  return out;
}
export const STAR_PARTS = ['situation', 'task', 'action', 'result', 'oneLiner'] as const;

export interface Unit { id: string; title: string; theory: boolean; cardId?: string }
/** Trackable units (problems) of a topic whose subject has `unitTracking: 'h2'`: every top-level H2.
 *  Unit key = `${topic.id}#${unit.id}` (heading id from the content, made unique by buildToc).
 *  `cardId` = matching random-card id (`${topic.id}#d:${hash(title)}`) when the revise bullets contain that problem. */
export function unitsOf(topic: Topic): Unit[] {
  if (getSubject(topic.subject)?.unitTracking !== 'h2') return [];
  const bullets = new Map<string, string>();
  for (const b of (topic.revise?.mustKnow ?? []) as string[]) {
    const m = /^\*\*(.+?)\*\*\s*(?:—|–|-|:)\s*([\s\S]+)$/.exec(String(b).trim());
    if (m) bullets.set(normText(m[1]), m[2]);
  }
  return buildToc(topic).filter((h) => h.level === 2).map((h) => {
    const title = h.text.replace(/^\s*\d+\.\s*/, '').trim();
    const rest = bullets.get(normText(title));
    const theory = /\(theory\)/i.test(title) || (!!rest && /^[^:]{0,80}\(theory\)\s*:/i.test(rest));
    return { id: h.id, title, theory, cardId: rest !== undefined ? `${topic.id}#d:${hashStr(normText(title))}` : undefined };
  });
}
