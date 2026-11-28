# Storage & how to move to bigger storage later

**Today:** Cloudflare KV namespace `PROGRESS` (id in your git-ignored `wrangler.jsonc`), one JSON document
(`progress:v1`) holding progress, bookmarks, streaks, practice ratings and all notes / "My version" edits.
The browser keeps a local copy as an offline cache; the server copy is the source of truth across devices.

## Design (why migration is easy)
- All server storage goes through one tiny interface in `src/storage/index.js`:
  `{ name, load(), save(doc) }`. The Worker (`worker.js`) never touches KV directly.
- Backend is chosen by the `STORAGE_BACKEND` var (`kv` default, `d1` ready-made adapter included).
- Writes always **merge** (`src/lib/merge.js`) rather than overwrite, so moving data can't clobber newer edits.
- `GET /api/progress/export` downloads everything; `POST /api/progress/import` loads it into whatever backend is active.

## Limits to know
- KV value max 25 MiB; the Worker rejects bodies > 1 MB by default (raise with var `MAX_DOC_BYTES`, e.g. `"5242880"`).
- KV is eventually consistent (a change can take up to ~60 s to show on another device) and allows ~1 write/sec/key —
  fine for one person (the client debounces writes).
- If the single document ever gets large (many MB of notes): switch to D1 (below) or shard the doc per subject.

## Migrate KV → D1 (SQLite, 5 GB free) — ~10 minutes
1. `npx wrangler d1 create prep-os`  → copy the database id.
2. In your local `wrangler.jsonc` add:
   `"d1_databases": [{ "binding": "DB", "database_name": "prep-os", "database_id": "<ID>" }]`
3. `npx wrangler d1 execute prep-os --remote --command "CREATE TABLE IF NOT EXISTS progress (k TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at INTEGER NOT NULL)"`
4. While still on KV, download a backup: sign in on the site, open `/api/progress/export` (saves `prepos-progress-export.json`).
5. Add `"STORAGE_BACKEND": "d1"` under `vars`, then `npm run build && npx wrangler deploy`.
6. Import the backup into D1: from the browser console on the signed-in site:
   `fetch('/api/progress/import',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(await (await fetch('/api/progress/export')).json())})`
   — or simply open the site on a device that still has the data: it re-syncs and merges everything automatically.
7. Check the dashboard shows "Synced". (Tested locally: a KV export imported into D1 keeps topics and notes.)

## Other backends (R2, Durable Objects, Supabase/Turso…)
Add a function returning `{ name, load, save }` in `src/storage/index.js`, register it in `BACKENDS`, set `STORAGE_BACKEND`.

## PrepOS Bot tables (same D1 as Job Hunt OS)
`migrations/jobs/0002_bot.sql` adds `bot_bridge` (latest bridge heartbeat), `bot_threads`, `bot_messages` to
`prep-os-jobs` (binding `JOBS_DB`). Apply / re-apply (idempotent): `npx wrangler d1 execute JOBS_DB --remote --file=migrations/jobs/0002_bot.sql`.
Delete all chat history: `DELETE /api/bot/threads` (signed in). Details: docs/BOT.md.
