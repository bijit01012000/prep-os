// Pluggable storage for the progress documents (one per key: the owner's 'progress:v1', the guest's 'progress:guest').
// An adapter is: { name, load(): Promise<object|null>, save(doc): Promise<void> }, bound to one document key.
// Pick the backend with the STORAGE_BACKEND var in wrangler.jsonc ("kv" default, or "d1").
// To add another backend (R2, Durable Object, external DB) implement the 2 methods and register it below.
export const DOC_KEY = 'progress:v1';

export function kvAdapter(env, key = DOC_KEY) {
  const kv = env.PROGRESS;
  if (!kv) return null;
  return {
    name: 'kv',
    async load() { return (await kv.get(key, 'json')) ?? null; },
    async save(doc) { await kv.put(key, JSON.stringify(doc)); },
  };
}

// D1 (SQLite). One-time setup:  npx wrangler d1 create prep-os   → add the binding `DB`
// then:  npx wrangler d1 execute prep-os --remote --command "CREATE TABLE IF NOT EXISTS progress (k TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)"
export function d1Adapter(env, key = DOC_KEY) {
  const db = env.DB;
  if (!db) return null;
  return {
    name: 'd1',
    async load() {
      const row = await db.prepare('SELECT doc FROM progress WHERE k = ?').bind(key).first();
      return row ? JSON.parse(row.doc) : null;
    },
    async save(doc) {
      await db.prepare('INSERT INTO progress (k, doc, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET doc = ?2, updated_at = ?3')
        .bind(key, JSON.stringify(doc), Date.now()).run();
    },
  };
}

const BACKENDS = { kv: kvAdapter, d1: d1Adapter };

/** Returns the configured adapter for document `key` (default: the owner's doc), or null when the chosen backend isn't
 *  bound (→ "sync not set up"). */
export function getStore(env, key = DOC_KEY) {
  if (typeof key !== 'string' || !/^progress:[\w-]+$/.test(key)) throw new Error(`invalid progress key: ${key}`);
  const make = BACKENDS[(env.STORAGE_BACKEND || 'kv').toLowerCase()];
  return make ? make(env, key) : null;
}
