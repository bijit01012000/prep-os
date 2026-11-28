// Page context + client-side progress summary for the bot. Everything is read lazily at send time.
import { load, streak, isDue, questionsDue, getTopic, editKey, noteKey, getEntry, todayStr } from '../../lib/progress';

export interface PageInfo { subject?: string; topicId?: string; title?: string }

export interface BotContext {
  path: string; subject?: string; topicId?: string; title?: string;
  questionId?: string; question?: string; selection?: string; progress?: any; myVersion?: string;
}

const MAX_SEL = 2000;

/** Currently open question on a Q&A page (last opened <details class="q">), if any. */
export function openQuestion(): { id: string; text: string } | undefined {
  try {
    const all = [...document.querySelectorAll<HTMLElement>('details.q[open]')];
    if (!all.length) return undefined;
    const active = document.activeElement?.closest?.('details.q[open]') as HTMLElement | null;
    const el = active ?? all[all.length - 1];
    const id = el.dataset.qid;
    if (!id) return undefined;
    const text = el.querySelector('.q__text')?.textContent?.trim() ?? '';
    return { id, text: text.slice(0, 600) };
  } catch { return undefined; }
}

export function readSelection(): string {
  try {
    const s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return '';
    const node = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
    if (node?.closest('.bot, input, textarea')) return '';
    return s.toString().trim().slice(0, MAX_SEL);
  } catch { return ''; }
}

export function progressSummary(topicId?: string) {
  try {
    const s = load();
    const today = todayStr();
    const topics = Object.entries(s.topics);
    const probs = Object.values(s.probs ?? {});
    const st = streak(s);
    const out: any = {
      topicsDone: topics.filter(([, t]) => t.status === 'done').length,
      topicsLearning: topics.filter(([, t]) => t.status === 'learning').length,
      topicsDueForRevision: topics.filter(([, t]) => isDue(t, today)).length,
      dueTopicIds: topics.filter(([, t]) => isDue(t, today)).map(([id]) => id).slice(0, 12),
      questionsDue: questionsDue(s, today).reduce((n, x) => n + x.due, 0),
      problemsDone: probs.filter((p) => p.d).length,
      problemsToRevise: probs.filter((p) => p.r).length,
      cardsToRevise: Object.values(s.cards ?? {}).filter((c) => c.s === 'r').length,
      streak: st.current, studiedToday: st.studiedToday,
      today,
    };
    if (topicId) {
      const t = getTopic(topicId, s);
      out.thisTopic = {
        status: t.status, revisions: t.revisions.length, nextReview: t.nextReview, due: isDue(t, today),
        bookmarked: !!t.bookmarked, difficult: !!t.difficult,
      };
    }
    return out;
  } catch { return undefined; }
}

/** The user's own edited answers ("My version") on this topic, as plain text (max ~4000 chars). */
export function myVersionText(topicId?: string, qid?: string): string {
  if (!topicId) return '';
  try {
    const notes = load().notes ?? {};
    const pre = `e:${topicId}#`;
    const keys = Object.keys(notes).filter((k) => k.startsWith(pre) && notes[k].md && notes[k].use !== false);
    if (qid) keys.sort((a, b) => Number(b === editKey(topicId, `q:${qid}`)) - Number(a === editKey(topicId, `q:${qid}`)));
    let out = '';
    for (const k of keys) {
      const part = k.slice(pre.length);
      const chunk = `[${part}]\n${notes[k].md}\n\n`;
      if (out.length + chunk.length > 4000) break;
      out += chunk;
    }
    return out.trim();
  } catch { return ''; }
}

export function buildContext(page: PageInfo, selection: string, wantMine: boolean): BotContext {
  const q = openQuestion();
  const ctx: BotContext = {
    path: location.pathname, subject: page.subject, topicId: page.topicId, title: page.title,
    progress: progressSummary(page.topicId),
  };
  if (q) { ctx.questionId = q.id; ctx.question = q.text; }
  if (selection) ctx.selection = selection;
  if (wantMine) { const m = myVersionText(page.topicId, q?.id); if (m) ctx.myVersion = m; }
  return ctx;
}

/** Append a bot reply to the user's notes for this topic (or the open question). Returns false if no topic. */
export function saveToNotes(page: PageInfo, qid: string | undefined, text: string, setEntry: (k: string, md: string) => any): boolean {
  if (!page.topicId) return false;
  const key = noteKey(page.topicId, qid);
  const prev = getEntry(key)?.md ?? '';
  const stamp = `**PrepOS Bot** (${todayStr()})`;
  setEntry(key, `${prev ? prev.replace(/\s+$/, '') + '\n\n---\n\n' : ''}${stamp}\n\n${text}`);
  return true;
}
