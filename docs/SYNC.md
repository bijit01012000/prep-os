# Cross-device progress sync

Progress is always saved in the browser first (`localStorage` key `prepos:v1`). Once a Cloudflare KV
namespace named `PROGRESS` is bound to the Worker, every signed-in device also syncs to it automatically.
Without the binding the site works normally (the dashboard shows "Sync not set up").

## One-time setup (DONE for this project — KV `PROGRESS` is bound; see docs/STORAGE.md)
1. **Create the namespace** (Cloudflare dashboard → Workers & Pages → KV → Create, name e.g. `prepos-progress`)
   or run `npx wrangler kv namespace create PROGRESS` and copy the **id**.
2. **Paste the id** into your git-ignored `wrangler.jsonc` (snippet is in `wrangler.example.jsonc`):
   ```jsonc
   "kv_namespaces": [{ "binding": "PROGRESS", "id": "<ID>" }],
   ```
3. **Deploy**: `npm run build && npx wrangler deploy`. Open the site on each device, sign in — the dashboard
   "Backup progress" card shows `Synced hh:mm`.

## How it behaves
- Offline-first: every change is written locally immediately; sync runs in the background (on load, ~3 s after a
  change, when the tab is hidden, when the network returns, or via **Sync now**).
- Merge, never overwrite: per-field last-write-wins (status, bookmark, difficult, next review), revisions and
  streak days are unions, practice-question state is last-write-wins per question, removals propagate.
  Code: `src/lib/merge.js` (shared by Worker and client). Test: `node tools/qa/test_merge.mjs`.
- First sync on an existing browser keeps a backup: `prepos:v1:backup-<date>` in localStorage.
- Dashboard **Reset** and **Import → Replace** propagate to other devices; **Import → Merge** does not delete anything.
- API: `GET/PUT /api/progress` (session cookie required; 401 otherwise, 501 `sync-not-configured` without KV).

User notes and edited answers ("My notes", "My version") live in the same progress document (`notes` map, per-entry `updatedAt`), so they sync and are included in Export/Import. Source text is never modified.
