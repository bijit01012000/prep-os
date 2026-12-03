// PUBLIC_BUILD (guest site, docs/GUEST.md) — build-time scrub of topic/visual data. Never touches the JSON on disk and is a
// no-op in the normal (owner) build. Removes everything that points into the personal material:
//   • markdown links into the private subjects / Job Hunt OS / the owner's GitHub pages → plain link text
//   • "See also" cross-references naming the private material (Tixolve, AutoRCA) → the item (or sentence) is dropped
//   • `sources` entries that cite private material; source URLs on the owner's GitHub pages lose their link
// tools/qa/scan_guest_leaks.mjs verifies the result on the built output.
import { PRIVATE_SUBJECTS } from './subjects';

const env = (k: string): string => { try { return String((globalThis as any).process?.env?.[k] ?? ''); } catch { return ''; } };

/** Owner GitHub user(s) whose *.github.io / github.com links are personal. Set by astro.config.mjs (from the git remote)
 *  or overridden with GUEST_SCRUB_GITHUB=user1,user2. */
const OWNERS = env('GUEST_SCRUB_GITHUB').split(',').map((s) => s.trim()).filter(Boolean);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const OWNER_URL = OWNERS.length ? new RegExp(`^https?://(?:www\\.)?(?:(?:${OWNERS.map(esc).join('|')})\\.github\\.io|github\\.com/(?:${OWNERS.map(esc).join('|')}))(?:[/?#]|$)`, 'i') : null;
const PRIV_PATH = new RegExp(`^(?:https?://[^/]+)?/(?:(?:learn|revise|visualize|subjects|search|cards)/(?:${PRIVATE_SUBJECTS.join('|')})(?:[/.?#]|$)|jobs(?:[/?#]|$)|lab/(?:auto-rca-walkthrough|offer-calculator)(?:[/?#]|$))`, 'i');
/** Names of the private material that may appear in cross-references of public topics. */
const PRIV_WORD = /tixolve|auto-?rca/i;
const PRIV_TOPIC_ID = new RegExp(`^(?:${PRIVATE_SUBJECTS.join('|')})\\.`);

export const isPrivateHref = (href: string) => PRIV_PATH.test(href) || !!OWNER_URL?.test(href);

/** Markdown/text scrub (idempotent). */
export function scrubText(s: string): string {
  if (!s) return s;
  let out = s.replace(/\[([^\]\n]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (m, text, href) => (isPrivateHref(href) ? text : m));
  if (OWNER_URL) out = out.replace(/<?\bhttps?:\/\/[^\s)<>\]"']+>?/g, (u) => (OWNER_URL.test(u.replace(/^<|>$/g, '')) ? '' : u));
  if (PRIV_WORD.test(out)) {
    // a non-first item of a "See also" list: "; **Tixolve …**", ", and **Tixolve …**" (+ optional "(…)" / "in …" tail up to the next separator)
    out = out.replace(/(?:\s*;\s*|\s*,\s*(?:and\s+)?|\s+and\s+)\*\*[^*\n]*(?:tixolve|auto-?rca)[^*\n]*\*\*(?:\s*\([^)\n]*\))?/gi, '');
    // a sentence whose cross-reference is the private item: "See also: **Tixolve …** for the project-specific answer."
    out = out.replace(/(^|[.!?]\s+|\n)[^.!?\n]*\*\*[^*\n]*(?:tixolve|auto-?rca)[^*\n]*\*\*[^.!?\n]*(?:[.!?]|$)/gim, '$1');
  }
  return out;
}

const privateSource = (s: any): boolean => {
  if (typeof s === 'string') return PRIV_WORD.test(s);
  return PRIV_WORD.test([s?.id, s?.title, s?.url].filter(Boolean).join(' ')) || (s?.url ? PRIV_PATH.test(String(s.url)) : false);
};

/** Deep copy of a topic/visual with every string scrubbed and private `sources` dropped. */
export function scrubData<T>(v: T): T {
  const walk = (x: any, key = ''): any => {
    if (typeof x === 'string') return key === 'url' && OWNER_URL?.test(x) ? undefined : scrubText(x);
    if (Array.isArray(x)) {
      const arr = key === 'sources' ? x.filter((s) => !privateSource(s))
        : key === 'related' ? x.filter((id) => !PRIV_TOPIC_ID.test(String(id))) // "Related" cards would show the id as "Coming soon"
        : x;
      return arr.map((y) => walk(y));
    }
    if (x && typeof x === 'object') {
      const o: any = {};
      for (const [k, y] of Object.entries(x)) { const w = walk(y, k); if (w !== undefined) o[k] = w; }
      return o;
    }
    return x;
  };
  return walk(v);
}
