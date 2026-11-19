// Templates with {{placeholders}} + the default template set. Numbers are never hard-coded: {{expected_ctc}} /
// {{counter_ctc}} are filled at render time from the user's settings (seeded from the salary playbook topic).
import { expectedCtc } from './pay.js';

const PH = /\{\{\s*([a-z_]+)\s*\}\}/gi;

/** Fill {{key}} placeholders. Unknown/empty keys become a visible "[key]" so nothing silently disappears. */
export function fillTemplate(text, vars = {}) {
  return String(text || '').replace(PH, (_, k) => {
    const v = vars[k.toLowerCase()];
    return v === undefined || v === null || v === '' ? `[${k.toLowerCase()}]` : String(v);
  });
}
export const placeholders = (text) => [...new Set([...String(text || '').matchAll(PH)].map((m) => m[1].toLowerCase()))];

/** Variables available to every template for one application. */
export function templateVars(app, settings, extra = {}) {
  const ex = expectedCtc(settings);
  const p = settings?.profile || {};
  const first = (s) => String(s || '').trim().split(/\s+/)[0] || '';
  return {
    company: app?.company_name || '',
    role: app?.role || '',
    recruiter: extra.recruiter || first(app?.recruiter_name) || 'there',
    referrer: extra.referrer || first(app?.referral_name) || 'there',
    interviewer: extra.interviewer || 'there',
    my_name: p.name || '',
    my_email: p.email || '',
    my_phone: p.phone || '',
    job_link: app?.url || '',
    expected_ctc: ex ? ex.short : '',
    expected_range: ex ? ex.range : '',
    counter_ctc: ex ? `${ex.counter} ${ex.currency === 'INR' ? 'LPA' : ex.currency + 'k'}` : '',
    current_ctc: ex?.current || '',
    notice_period: p.noticeDays ? `${p.noticeDays} days` : '',
    applied_date: extra.applied_date || '',
    round: extra.round || 'interview',
    proof: extra.proof || '[one proof point]',
    deadline: extra.deadline || '[date]',
    ...extra,
  };
}

/** Gmail compose URL (opens a prefilled draft; nothing is sent automatically). */
export function gmailComposeUrl({ to = '', subject = '', body = '' }) {
  const q = new URLSearchParams({ view: 'cm', fs: '1', to, su: subject, body });
  return `https://mail.google.com/mail/?${q.toString()}`;
}
export function mailtoUrl({ to = '', subject = '', body = '' }) {
  const enc = (s) => encodeURIComponent(s).replace(/%20/g, '%20');
  return `mailto:${encodeURIComponent(to)}?subject=${enc(subject)}&body=${enc(body)}`;
}

/**
 * Default templates. `seed` (from /jobs/seed.json, parsed out of the salary + behavioral topics) can replace the
 * negotiation / time / accept bodies with the user's own playbook wording (numbers turned into placeholders).
 */
export function defaultTemplates(seed = {}) {
  const em = seed.emails || {};
  return [
    { key: 'cold_email', name: 'Cold email to recruiter / hiring manager', kind: 'email', sort: 1,
      subject: 'Application: {{role}} at {{company}}',
      body: `Hi {{recruiter}},

I came across the {{role}} opening at {{company}} ({{job_link}}) and I'd love to be considered. I'm a backend engineer (Java / Spring Boot, microservices, Kafka, observability) with hands-on applied-AI work (RAG, LLM integration).

One thing I'd bring: {{proof}}.

My résumé is attached. Would you be open to a short call this week?

Thanks,
{{my_name}}
{{my_phone}}` },
    { key: 'referral_ask', name: 'Referral ask', kind: 'message', sort: 2,
      subject: 'Referral for {{role}} at {{company}}?',
      body: `Hi {{referrer}},

Hope you're doing well! I'm applying for the {{role}} role at {{company}} ({{job_link}}). My background is backend (Java / Spring, distributed systems, observability) plus applied AI (RAG), which looks like a strong match.

Would you be comfortable referring me? I can send my résumé and a 3-line summary you can paste into the referral form.

Thanks a lot,
{{my_name}}` },
    { key: 'follow_up', name: 'Follow-up (7 days after applying)', kind: 'email', sort: 3,
      subject: 'Following up: {{role}} application',
      body: `Hi {{recruiter}},

I applied for the {{role}} position at {{company}} on {{applied_date}} and wanted to check whether there's an update. I'm still very interested — {{proof}} is the kind of work I'd bring to the team.

Happy to share anything else that helps.

Best,
{{my_name}}` },
    { key: 'thank_you', name: 'Thank-you after an interview', kind: 'email', sort: 4,
      subject: 'Thank you — {{role}} {{round}}',
      body: `Hi {{interviewer}},

Thank you for your time today for the {{round}} for the {{role}} role at {{company}}. I enjoyed the discussion, especially [one specific topic], and it made me even more excited about the team.

Looking forward to the next steps.

Best regards,
{{my_name}}` },
    { key: 'offer_negotiation', name: 'Offer negotiation (counter once, with reasons)', kind: 'email', sort: 5,
      subject: 'Re: Offer — {{role}} at {{company}}',
      body: em.counter || `Hi {{recruiter}},

Thank you for the offer; I'm excited about the role. I'd like to move forward if we can adjust fixed pay to {{counter_ctc}}, reflecting the scope of the role and my work on {{proof}}. If fixed is constrained, I'd welcome a sign-on or a review of the level.

Best,
{{my_name}}` },
    { key: 'more_time', name: 'Ask for more time on an offer', kind: 'email', sort: 6,
      subject: 'Re: Offer — {{role}}',
      body: em.moreTime || `Hi {{recruiter}},

I'm grateful for the offer and want to decide carefully. Could I have until {{deadline}}? I'll reply sooner if possible.

Best,
{{my_name}}` },
    { key: 'accept', name: 'Accept offer', kind: 'email', sort: 7,
      subject: 'Offer acceptance — {{role}} at {{company}}',
      body: em.accept || `Hi {{recruiter}},

Delighted to accept on the terms in your email of [date] (fixed [X], [items]); please share the formal letter and BGV steps.

Best,
{{my_name}}` },
  ];
}

/** Default profile answers for application forms (numbers come from settings; edit in the Apply Kit). */
export function defaultAnswers(seed = {}) {
  const a = seed.answers || {};
  return [
    { label: 'Full name', value: '', sort: 1 },
    { label: 'Email', value: '', sort: 2 },
    { label: 'Phone', value: '', sort: 3 },
    { label: 'LinkedIn URL', value: '', sort: 4 },
    { label: 'GitHub / portfolio', value: '', sort: 5 },
    { label: 'Current location', value: '', sort: 6 },
    { label: 'Notice period', value: '', sort: 7 },
    { label: 'Current CTC', value: a.currentCtc || '', sort: 8 },
    { label: 'Work authorisation', value: 'Indian citizen — no sponsorship needed for roles in India', sort: 9 },
    { label: 'Willing to relocate', value: '', sort: 10 },
    { label: 'Tell me about yourself (short)', value: a.aboutMe || '', sort: 11 },
    { label: 'Why this company (draft)', value: a.whyCompany || 'I want to work on {{company}}\'s [product/scale problem]. My backend + observability + applied-AI background maps directly to the {{role}} role, and [specific reason].', sort: 12 },
  ];
}
