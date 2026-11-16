// One theme per site theme. With defaultColor:false Shiki emits --shiki-<key> CSS vars per token;
// src/styles/code.css picks the right one for <html data-theme>.
export const shikiThemes = {
  dark: 'github-dark',
  light: 'github-light',
  midnight: 'rose-pine',
  paper: 'rose-pine-dawn',
  gruvbox: 'gruvbox-dark-medium',
} as const;

const ALIASES: Record<string, string> = {
  text: 'plaintext', txt: 'plaintext', plain: 'plaintext', none: 'plaintext', '': 'plaintext',
  sh: 'bash', shell: 'bash', zsh: 'bash', console: 'bash', yml: 'yaml', js: 'javascript', ts: 'typescript',
  py: 'python', kt: 'kotlin', md: 'markdown', dockerfile: 'docker', gradle: 'groovy', properties: 'ini',
};
export const normalizeLang = (lang?: string) => {
  const l = (lang || 'plaintext').toLowerCase().trim();
  return ALIASES[l] ?? l;
};
export const langLabel = (lang?: string) => {
  const l = (lang || '').toLowerCase();
  return !l || l === 'text' || l === 'plaintext' ? 'text' : l;
};
