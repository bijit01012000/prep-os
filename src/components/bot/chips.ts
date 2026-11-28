// Quick-action chips. The client sends `chip` (id) + `message`; prompt templates live server-side.
export interface Chip { id: string; label: string; message: string }

const C = (id: string, label: string, message: string): Chip => ({ id, label, message });

export const CHIP_EXPLAIN = C('explain-simply', 'Explain simply', 'Explain this simply, as if I am new to it.');
export const CHIP_DIFFERENT = C('different-approach', 'Different approach', 'Show me a different approach to this.');
export const CHIP_TRAP = C('why-this-trap', 'Why this trap?', 'Why is this a trap, and how do I avoid falling for it?');
export const CHIP_QUIZ = C('quiz-me', 'Quiz me', 'Quiz me on this, one question at a time.');
export const CHIP_FOLLOWUPS = C('follow-ups', 'Likely follow-ups', 'What follow-up questions are likely, and how should I answer them?');
export const CHIP_CRITIQUE = C('critique-my-answer', 'Critique my answer', 'Critique my version of this answer.');
export const CHIP_STUDY = C('study-today', 'What should I study today?', 'What should I study today?');
export const CHIP_SUMMARY = C('summarize-page', 'Summarize this page', 'Summarize this page.');

export const PERSONAL_SUBJECTS = new Set(['behavioral', 'projects', 'tixolve', 'salary']);

export function chipsFor(opts: { topicId?: string; subject?: string; hasMine: boolean }): Chip[] {
  const out: Chip[] = [];
  if (opts.topicId) {
    if (opts.subject && PERSONAL_SUBJECTS.has(opts.subject)) {
      out.push(CHIP_CRITIQUE, CHIP_FOLLOWUPS, CHIP_EXPLAIN);
    } else {
      out.push(CHIP_EXPLAIN, CHIP_DIFFERENT, CHIP_TRAP, CHIP_QUIZ, CHIP_FOLLOWUPS);
    }
    out.push(CHIP_SUMMARY);
  }
  out.push(CHIP_STUDY);
  return out;
}
