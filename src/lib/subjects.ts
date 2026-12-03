import data from '../content/subjects.json';

export interface Category { id: string; label: string; description: string }
export interface Subject {
  id: string; label: string; category: string; glyph: string; hue: number; private: boolean; authored?: boolean; description: string;
  /** Per-unit progress: 'h2' = every top-level H2 of a topic is a trackable unit (problem). */
  unitTracking?: 'h2';
  /** Code blocks in this subject's lessons get an editable "My version" (EditableCode). */
  editCode?: boolean;
}

/** Subjects hidden when PUBLIC_BUILD=1 (CONTRACT v2: salary, behavioral, projects, tixolve). */
export const PRIVATE_SUBJECTS = ['salary', 'behavioral', 'projects', 'tixolve'];
/** Subject ids dropped in v2 — topic files still on disk for these are ignored silently. */
export const REMOVED_SUBJECTS = ['sql', 'microservices', 'build-testing', 'hr'];

function envFlag(): boolean {
  let v: string | undefined;
  try { v = (globalThis as any).process?.env?.PUBLIC_BUILD; } catch { /* no process in browser */ }
  v = v ?? (import.meta.env.PUBLIC_BUILD as string | undefined);
  return v === '1' || v === 'true';
}
export const isPublicBuild = envFlag();

export const categories: Category[] = data.categories;
export const allSubjects: Subject[] = data.subjects as Subject[];
export const subjects: Subject[] = allSubjects.filter((s) => !(isPublicBuild && PRIVATE_SUBJECTS.includes(s.id)));

export const getSubject = (id: string) => subjects.find((s) => s.id === id);
export const getCategory = (id: string) => categories.find((c) => c.id === id);

/** Categories (in order) with their visible subjects; empty categories dropped. */
export function subjectsByCategory() {
  return categories
    .map((c) => ({ ...c, subjects: subjects.filter((s) => s.category === c.id) }))
    .filter((c) => c.subjects.length > 0);
}
