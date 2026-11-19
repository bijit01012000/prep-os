// "Prep for this interview": pick relevant Prep OS topics by matching JD / role / round-type keywords against
// topic titles + tags. Topics come from /jobs/topics.json: [title, tags[], subject, url, group].

/** Keyword → search terms (lower-case). Only keywords found in the JD/role text are used. */
export const KEYWORDS = {
  java: ['java', 'jvm', 'collections', 'streams', 'concurrency', 'garbage'],
  spring: ['spring', 'spring boot', 'hibernate', 'jpa', 'security'],
  kafka: ['kafka', 'event', 'outbox', 'messaging'],
  redis: ['redis', 'cache', 'caching'],
  microservices: ['microservice', 'saga', 'gateway', 'circuit', 'resilience'],
  'system design': ['design', 'scal', 'rate limit', 'sharding', 'consistent hashing', 'load balanc'],
  sql: ['sql', 'index', 'transaction', 'isolation', 'database', 'postgres', 'mysql'],
  postgres: ['postgres', 'index', 'sql'],
  docker: ['docker', 'container'],
  kubernetes: ['kubernetes', 'k8s', 'pod', 'helm'],
  aws: ['aws', 'cloud', 's3', 'lambda'],
  'distributed': ['distributed', 'consensus', 'replication', 'cap'],
  observability: ['observability', 'tracing', 'logging', 'metrics', 'rca'],
  rag: ['rag', 'retrieval', 'embedding', 'vector'],
  llm: ['llm', 'prompt', 'agent', 'rag', 'ai'],
  ai: ['ai', 'llm', 'rag', 'ml'],
  'machine learning': ['ml', 'model'],
  dsa: ['array', 'graph', 'tree', 'dynamic programming', 'binary search'],
  algorithms: ['graph', 'tree', 'dynamic programming', 'sorting'],
  multithreading: ['thread', 'concurrency', 'deadlock', 'executor'],
  rest: ['rest', 'api', 'http'],
  testing: ['junit', 'mockito', 'test'],
  oop: ['solid', 'design pattern', 'oop'],
  lld: ['lld', 'design pattern', 'class diagram', 'machine coding'],
};

/** Round kind → subjects (Prep OS subject ids) that are always relevant. */
export const ROUND_SUBJECTS = {
  oa: ['dsa'], dsa: ['dsa'], lld: ['lld'], hld: ['hld'], tech: ['java', 'spring', 'interview-qa'],
  ai: ['ai'], behavioral: ['behavioral'], managerial: ['behavioral', 'projects'], hr: ['salary', 'behavioral'], other: [],
};

const norm = (s) => String(s || '').toLowerCase();

/** Keywords (from KEYWORDS) that appear in the text. */
export function extractKeywords(text) {
  const t = ` ${norm(text).replace(/[^a-z0-9+#.\s-]/g, ' ')} `;
  return Object.keys(KEYWORDS).filter((k) => new RegExp(`[^a-z]${k.replace(/[.+]/g, '\\$&')}[^a-z]`).test(t));
}

/**
 * @param {{ kind?: string, title?: string }} round
 * @param {{ jd_text?: string, role?: string, tags?: string[] }} app
 * @param {Array<[string, string[], string, string, string?]>} topics
 * @returns {Array<{ title: string, url: string, subject: string, score: number, why: string[] }>}
 */
export function prepTopics(round, app, topics, limit = 8) {
  const kws = extractKeywords([app?.role, app?.jd_text, (app?.tags || []).join(' '), round?.title].join(' '));
  const subs = ROUND_SUBJECTS[round?.kind || 'other'] || [];
  const terms = [...new Set(kws.flatMap((k) => [k, ...KEYWORDS[k]]))];
  const scored = [];
  for (const [title, tags = [], subject, url, group] of topics || []) {
    const hay = norm(`${title} ${(tags || []).join(' ')} ${group || ''}`);
    const why = terms.filter((w) => hay.includes(w));
    let score = why.length * 2;
    if (subs.includes(subject)) score += 3;
    if (/start here|overview|playbook|cheat|recap/i.test(title)) score += subs.includes(subject) ? 2 : 0;
    if (score > 0) scored.push({ title, url, subject, score, why: [...new Set([...(subs.includes(subject) ? [subject] : []), ...why])].slice(0, 4) });
  }
  scored.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  // keep a mix: at most 4 from one subject
  const per = {}, out = [];
  for (const s of scored) { if ((per[s.subject] = (per[s.subject] || 0) + 1) > 4) continue; out.push(s); if (out.length >= limit) break; }
  return out;
}
