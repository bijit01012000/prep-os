// One-line "My reminder" per question / DSA problem — pure helpers shared by the islands, the Revise page,
// Reels and Random cards. Stored in the synced progress doc `notes` map (src/lib/merge.js, last-write-wins per key):
//   'r:<topicId>#q:<qid>'     — a Q&A question (qid = question id without the 'q-' prefix, or its 1-based index)
//   'r:<topicId>#u:<unitId>'  — a DSA problem (top-level H2 unit id)
// Plain JS, no imports (unit-tested by tools/qa/test_reminders.mjs).

export const MAX_REMINDER = 160;

export const remQKey = (topicId, qid) => `r:${topicId}#q:${qid}`;
export const remUKey = (topicId, unitId) => `r:${topicId}#u:${unitId}`;

/** Single line, collapsed whitespace, ≤ MAX_REMINDER chars. */
export const cleanReminder = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_REMINDER);

/** Reminder key for a random/reels card: q cards → their question, d cards → their DSA problem (anchor). '' = none. */
export function cardRemKey(card) {
  if (!card || !card.topic) return '';
  if (card.type === 'q') {
    const i = String(card.id ?? '').indexOf('#q:');
    return i < 0 ? '' : remQKey(card.topic, card.id.slice(i + 3));
  }
  if (card.type === 'd' && card.anchor) return remUKey(card.topic, card.anchor);
  return '';
}

/** Current reminder text for a key ('' when unset or cleared). */
export function reminderOf(notes, key) {
  const e = key && notes ? notes[key] : undefined;
  return e && typeof e.md === 'string' ? cleanReminder(e.md) : '';
}

/** All non-empty reminders of one topic: [{ key, kind: 'q' | 'u', id, text }] (stable key order). */
export function topicReminders(notes, topicId) {
  const pre = `r:${topicId}#`;
  const out = [];
  for (const key of Object.keys(notes ?? {}).sort()) {
    if (!key.startsWith(pre)) continue;
    const m = /^(q|u):(.+)$/.exec(key.slice(pre.length));
    const text = reminderOf(notes, key);
    if (m && text) out.push({ key, kind: m[1], id: m[2], text });
  }
  return out;
}
