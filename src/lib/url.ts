// Base-path aware URL helpers (works for '/' and GitHub Pages sub-paths like '/prep-os/').
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

/** Prefix an absolute app path ('/learn/java/x/') with the configured base. */
export function href(path: string): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith('#')) return path;
  const p = path.startsWith('/') ? path : '/' + path;
  return BASE + p;
}

export const learnUrl = (subject: string, slug: string) => href(`/learn/${subject}/${slug}/`);
export const reviseUrl = (subject: string, slug: string) => href(`/revise/${subject}/${slug}/`);
export const visualizeUrl = (subject: string, slug: string) => href(`/visualize/${subject}/${slug}/`);
export const reviseSubjectUrl = (subject: string) => href(`/revise/${subject}/`);
export const subjectUrl = (subject: string) => href(`/subjects/${subject}/`);
