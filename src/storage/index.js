// Pluggable storage for the single progress document.
// An adapter is: { name, load(): Promise<object|null>, save(doc): Promise<void> }.
// Pick the backend with the STORAGE_BACKEND var in wrangler.jsonc ("kv" default, or "d1").
// To add another backend (R2, Durable Object, external DB) implement the 2 methods and register it below.
const DOC_KEY = 'progress:v1';

export function kvAdapter(env) {
  const kv = env.PROGRESS;
  if (!kv) return null;
  return {
    name: 'kv',
    async load() { return (await kv.get(DOC_KEY, 'json')) ?? null; },
    async save(doc) { await kv.put(DOC_KEY, JSON.stringify(doc)); },
  };
}

// D1 (SQLite). One-time setup:  npx wrangler d1 create prep-os   → add the binding `DB`
// then:  npx wrangler d1 execute prep-os --remote --command "CREATE TABLE IF NOT EXISTS progress (k TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)"
export function d1Adapter(env) {
  const db = env.DB;
  if (!db) return null;
  return {
    name: 'd1',
    async load() {
      const row = await db.prepare('SELECT doc FROM progress WHERE k = ?').bind(DOC_KEY).first();
      return row ? JSON.parse(row.doc) : null;
    },
    async save(doc) {
      await db.prepare('INSERT INTO progress (k, doc, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(k) DO UPDATE SET doc = ?2, updated_at = ?3')
        .bind(DOC_KEY, JSON.stringify(doc), Date.now()).run();
    },
  };
}

const BACKENDS = { kv: kvAdapter, d1: d1Adapter };

/** Returns the configured adapter, or null when the chosen backend isn't bound (→ "sync not set up"). */
export function getStore(env) {
  const make = BACKENDS[(env.STORAGE_BACKEND || 'kv').toLowerCase()];
  return make ? make(env) : null;
}
