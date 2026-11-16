// Content collections — schema mirrors docs/CONTRACT.md §2.
// Deliberately LENIENT: unknown extra fields pass through, most fields are optional with
// defaults, and block objects are only required to have a `type` string. The renderers
// cope with missing fields; unknown block types render nothing (with a dev-only warning box).
import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const sourceRef = z.union([
  z.string(),
  z.object({ id: z.string(), title: z.string().optional(), url: z.string().optional() }).passthrough(),
]);

const sourceList = z
  .array(sourceRef)
  .optional()
  .default([])
  .transform((arr) => arr.map((s) => (typeof s === 'string' ? s : s.id)));

const difficulty = z
  .string()
  .optional()
  .transform((d) => (d === 'intermediate' || d === 'advanced' ? d : 'core') as 'core' | 'intermediate' | 'advanced');

const codeSnippet = z
  .object({ lang: z.string().optional().default('text'), code: z.string().default(''), caption: z.string().optional() })
  .passthrough();

// Blocks are validated loosely; see src/components/blocks/Blocks.astro for per-type handling.
const block = z.object({ type: z.string() }).passthrough();

const question = z
  .object({
    id: z.string().optional(),
    q: z.string(),
    a: z.string().optional().default(''),
    code: z.array(codeSnippet).optional().default([]),
    followUps: z.array(z.string()).optional().default([]),
    difficulty,
    sources: sourceList,
    origin: z.string().optional(),
    // v2: optional authored memory cue
    cue: z
      .object({
        keywords: z.array(z.string()).optional().default([]),
        hook: z.string().optional(),
        icon: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const revise = z
  .object({
    mustKnow: z.array(z.string()).optional().default([]),
    traps: z.array(z.string()).optional().default([]),
    compare: z
      .array(
        z.object({
          title: z.string().optional(),
          headers: z.array(z.string()).optional().default([]),
          rows: z.array(z.array(z.string())).optional().default([]),
        }).passthrough(),
      )
      .optional()
      .default([]),
    complexity: z
      .array(z.object({ op: z.string(), value: z.string(), note: z.string().optional() }).passthrough())
      .optional()
      .default([]),
    codePatterns: z.array(codeSnippet).optional().default([]),
    topQuestions: z
      .array(
        z.object({ q: z.string(), a: z.string().optional().default(''), followUps: z.array(z.string()).optional().default([]) }).passthrough(),
      )
      .optional()
      .default([]),
    memoryCue: z.string().optional(),
    sheet: z.array(z.string()).optional().default([]),
  })
  .passthrough();

const topics = defineCollection({
  // id = "<folder>/<file>" (e.g. "java/hashmap-internals") so equal slugs in different subjects never collide.
  loader: glob({
    pattern: '**/*.json',
    base: './src/content/topics',
    generateId: ({ entry }) => entry.replace(/\.json$/, ''),
  }),
  schema: z
    .object({
      id: z.string(),
      subject: z.string(),
      slug: z.string(),
      title: z.string(),
      summary: z.string().optional().default(''),
      difficulty,
      order: z.number().optional(),
      group: z.string().optional(),
      subgroup: z.string().optional(),
      estMinutes: z
        .object({ learn: z.number().optional(), revise: z.number().optional() })
        .passthrough()
        .optional()
        .default({}),
      origin: z.string().optional().default('source'),
      tags: z.array(z.string()).optional().default([]),
      sources: z
        .array(
          z.union([
            z.string().transform((id) => ({ id, title: id, url: undefined as string | undefined })),
            z.object({ id: z.string(), title: z.string().optional(), url: z.string().optional() }).passthrough(),
          ]),
        )
        .optional()
        .default([]),
      related: z.array(z.string()).optional().default([]),
      learn: z.array(block).optional().default([]),
      questions: z.array(question).optional().default([]),
      revise: revise.optional().default({}),
    })
    .passthrough(),
});

export const collections = { topics };
