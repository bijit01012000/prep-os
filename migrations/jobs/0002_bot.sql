-- PrepOS Bot — D1 schema (same database as Job Hunt OS: prep-os-jobs, binding JOBS_DB). Idempotent (safe to re-run).
-- Apply: npx wrangler d1 execute JOBS_DB --remote --file migrations/jobs/0002_bot.sql
-- Times are epoch milliseconds (UTC). Message text lives only here (your own D1) — it is never logged.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);

-- Latest heartbeat from the bridge on the Mac (single row, k = 'bridge'). Online iff ts is < BOT_TTL_MS (60 s) old.
-- D1 rather than KV: a 20 s heartbeat is ~4,300 writes/day, above the KV free-plan write quota, and D1 reads are
-- strongly consistent (no stale "offline" after the bridge starts).
CREATE TABLE IF NOT EXISTS bot_bridge (
  k TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  ts INTEGER NOT NULL,
  info TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS bot_threads (
  id TEXT PRIMARY KEY,
  topic_id TEXT NOT NULL DEFAULT '',             -- '' for pages without a topic (dashboard, plan, …)
  path TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bot_threads_topic ON bot_threads (topic_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS bot_threads_updated ON bot_threads (updated_at DESC);

CREATE TABLE IF NOT EXISTS bot_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL REFERENCES bot_threads(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,                           -- order within the thread
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  chip TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  sources TEXT NOT NULL DEFAULT '[]',             -- JSON [{title,url}] (assistant turns)
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bot_messages_thread ON bot_messages (thread_id, seq);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (2, '0002_bot', CAST(strftime('%s','now') AS INTEGER) * 1000);
