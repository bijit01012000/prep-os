// Job Hunt OS first-run seed, generated at build time from the user's own content (salary playbook + behavioral
// answers). The Worker reads it once (via ASSETS) to seed settings/templates in D1. No personal numbers live in code:
// they are parsed out of src/content/topics/salary/negotiation-playbook.json. Served only behind the login.
import type { APIRoute } from 'astro';
import { getTopics } from '../../lib/content';
import { stripMd } from '../../lib/md';

const num = (s: unknown) => { const m = /(\d+(?:\.\d+)?)/.exec(String(s ?? '')); return m ? Number(m[1]) : null; };
const unq = (s: string) => s.trim().replace(/^["“]|["”]$/g, '').trim();
const wrap = (body: string) => `Hi {{recruiter}},\n\n${body}\n\nBest,\n{{my_name}}`;

function answerAfterHeading(t: any): string {
  const i = (t?.learn ?? []).findIndex((b: any) => b.type === 'heading' && /answer/i.test(String(b.text)));
  const b = i >= 0 ? t.learn.slice(i + 1).find((x: any) => x.type === 'markdown') : null;
  return b ? stripMd(String(b.md)).replace(/\s+\n/g, '\n').trim().slice(0, 3000) : '';
}

export const GET: APIRoute = async () => {
  const topics = await getTopics();
  const pb: any = topics.find((t) => t.id === 'salary.negotiation.playbook');
  const out: any = { from: pb ? 'salary.negotiation.playbook' : null, settings: {}, emails: {}, answers: {} };
  if (pb) {
    const blocks: any[] = pb.learn ?? [];
    const playbook: Record<string, number | null> = {};
    const nums = blocks.find((b) => b.type === 'table' && (b.headers ?? []).some((h: string) => /^open$/i.test(h)));
    if (nums) {
      const H = nums.headers.map((h: string) => h.toLowerCase());
      const row = nums.rows?.[0] ?? [];
      const at = (re: RegExp) => row[H.findIndex((h: string) => re.test(h))];
      playbook.open = num(at(/^open/));
      const close = String(at(/^close/) ?? '');
      const cm = /(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/.exec(close);
      playbook.closeLow = cm ? Number(cm[1]) : num(close);
      playbook.closeHigh = cm ? Number(cm[2]) : num(close);
      playbook.floor = num(at(/^floor/));
    }
    const all = JSON.stringify(blocks);
    const cur = /(\d+(?:\.\d+)?) LPA fixed plus a (\d+(?:\.\d+)?)% target variable \(about (\d+(?:\.\d+)?) recurring/.exec(all);
    if (cur) { playbook.currentFixed = Number(cur[1]); playbook.currentVariablePct = Number(cur[2]); playbook.currentRecurring = Number(cur[3]); }
    const counter = /fixed pay (?:at|to) (\d+(?:\.\d+)?) LPA/.exec(all);
    if (counter) playbook.counter = Number(counter[1]);
    out.settings.playbook = playbook;
    if (playbook.closeLow != null || playbook.floor != null) {
      // Initial Target pay = the playbook floor for fixed (you'd never sign below it); total CTC target left for you to set.
      out.settings.target = { minFixed: playbook.floor ?? playbook.closeLow, currency: 'INR', stretch: playbook.open ?? null };
    }
    // Email scripts → templates (numbers → placeholders)
    const emails = blocks.find((b) => b.type === 'table' && /email/i.test(String(b.headers?.[0])));
    for (const [k, v] of (emails?.rows ?? []) as string[][]) {
      const body = unq(String(v)).replace(/\d+(?:\.\d+)? LPA/g, '{{counter_ctc}}').replace(/\[proof\]/g, '{{proof}}').replace(/\[date\]/, '{{deadline}}');
      if (/^counter/i.test(k)) out.emails.counter = wrap(body);
      else if (/more time/i.test(k)) out.emails.moreTime = wrap(body);
      else if (/accept/i.test(k)) out.emails.accept = wrap(unq(String(v).split(/Decline:/)[0].replace(/^Accept:\s*/, '')));
    }
    if (cur) out.answers.currentCtc = `${cur[1]} LPA fixed + ${cur[2]}% target variable (about ${cur[3]} LPA recurring)`;
  }
  const about = topics.find((t) => t.id.endsWith('q01-about-me'));
  const why = topics.find((t) => t.id.endsWith('q04-why-this-company'));
  if (about) out.answers.aboutMe = answerAfterHeading(about);
  if (why) out.answers.whyCompany = answerAfterHeading(why).replace(/\[Company\]/g, '{{company}}');
  return new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json' } });
};
