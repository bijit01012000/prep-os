// Job Hunt OS — shared constants (pure; used by the Worker API, the UI islands and tests).

/** Pipeline order. Terminal states close an application. */
export const STATUSES = [
  { id: 'wishlist', label: 'Wishlist', short: 'Wish' },
  { id: 'applied', label: 'Applied', short: 'Applied' },
  { id: 'screening', label: 'Screening / OA', short: 'Screen/OA' },
  { id: 'interviews', label: 'Interviews', short: 'Interviews' },
  { id: 'offer', label: 'Offer', short: 'Offer' },
  { id: 'accepted', label: 'Accepted', short: 'Accepted', terminal: true },
  { id: 'rejected', label: 'Rejected', short: 'Rejected', terminal: true },
  { id: 'ghosted', label: 'Ghosted', short: 'Ghosted', terminal: true },
  { id: 'withdrawn', label: 'Withdrawn', short: 'Withdrawn', terminal: true },
];
export const STATUS_IDS = STATUSES.map((s) => s.id);
export const ACTIVE_STATUSES = ['applied', 'screening', 'interviews', 'offer'];
export const TERMINAL_STATUSES = STATUSES.filter((s) => s.terminal).map((s) => s.id);
export const statusLabel = (id) => STATUSES.find((s) => s.id === id)?.label ?? id;

/** All sources (plan §8) + Other. `match` = host fragments used by capture to infer the source. */
export const SOURCES = [
  { id: 'linkedin', label: 'LinkedIn', match: ['linkedin.com'] },
  { id: 'naukri', label: 'Naukri', match: ['naukri.com'] },
  { id: 'instahyre', label: 'Instahyre', match: ['instahyre.com'] },
  { id: 'careers', label: 'Company careers page', match: ['greenhouse.io', 'lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'workday.com', 'smartrecruiters.com', 'icims.com', 'recruitee.com', 'workable.com', 'keka.com', 'darwinbox', 'zohorecruit', 'freshteam.com', 'careers.', 'jobs.'] },
  { id: 'referral', label: 'Referral', match: [] },
  { id: 'recruiter', label: 'Recruiter (inbound)', match: [] },
  { id: 'wellfound', label: 'Wellfound / AngelList', match: ['wellfound.com', 'angel.co'] },
  { id: 'cutshort', label: 'Cutshort', match: ['cutshort.io'] },
  { id: 'hirist', label: 'Hirist', match: ['hirist.tech', 'hirist.com'] },
  { id: 'iimjobs', label: 'IIMJobs', match: ['iimjobs.com'] },
  { id: 'indeed', label: 'Indeed', match: ['indeed.com', 'indeed.co.in'] },
  { id: 'glassdoor', label: 'Glassdoor', match: ['glassdoor.com', 'glassdoor.co.in'] },
  { id: 'twitter', label: 'X / Twitter', match: ['x.com', 'twitter.com'] },
  { id: 'community', label: 'Community (Discord/Slack/Telegram)', match: ['discord.', 'slack.com', 't.me', 'telegram.'] },
  { id: 'campus', label: 'Campus / alumni', match: [] },
  { id: 'event', label: 'Hiring event', match: [] },
  { id: 'other', label: 'Other', match: [] },
];
export const SOURCE_IDS = SOURCES.map((s) => s.id);
export const sourceLabel = (id, custom = []) => SOURCES.find((s) => s.id === id)?.label ?? custom.find((c) => c.id === id)?.label ?? id ?? '';

export const PRIORITIES = ['A', 'B', 'C'];
export const WORK_MODES = ['onsite', 'hybrid', 'remote'];
export const PAY_BASIS = ['fixed', 'ctc'];
export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'SGD', 'AED', 'CAD', 'AUD'];
/** INR amounts are stored in lakhs per annum (LPA); every other currency in thousands per annum (k). */
export const payUnit = (currency) => (currency === 'INR' ? 'LPA' : 'k/yr');

export const ROUND_KINDS = [
  { id: 'oa', label: 'Online assessment' },
  { id: 'dsa', label: 'DSA / coding' },
  { id: 'lld', label: 'LLD / machine coding' },
  { id: 'hld', label: 'HLD / system design' },
  { id: 'tech', label: 'Technical (general)' },
  { id: 'ai', label: 'AI / ML' },
  { id: 'behavioral', label: 'Behavioral' },
  { id: 'managerial', label: 'Hiring manager' },
  { id: 'hr', label: 'HR / salary' },
  { id: 'other', label: 'Other' },
];
export const ROUND_KIND_IDS = ROUND_KINDS.map((r) => r.id);
export const ROUND_STATUS = ['scheduled', 'done', 'cancelled'];
export const ROUND_OUTCOME = ['pending', 'passed', 'failed'];

export const EVENT_KINDS = ['created', 'status', 'applied', 'note', 'email', 'call', 'message', 'round', 'offer', 'file', 'reminder', 'other'];
export const REMINDER_KINDS = ['follow_up', 'thank_you', 'prep', 'offer_deadline', 'stale', 'custom'];
export const REMINDER_STATUS = ['pending', 'done', 'dismissed'];
export const CONTACT_KINDS = ['recruiter', 'referrer', 'hiring_manager', 'interviewer', 'other'];
export const FILE_KINDS = ['resume', 'offer_letter', 'jd', 'other'];

export const DEFAULT_TZ = 'Asia/Kolkata';

/** Default settings (personal numbers are NOT here — they are seeded at first run from the salary topic). */
export const DEFAULT_SETTINGS = {
  target: { minFixed: null, minCtc: null, currency: 'INR', stretch: null },
  playbook: { open: null, closeLow: null, closeHigh: null, floor: null, counter: null, currentFixed: null, currentVariablePct: null, currentRecurring: null },
  rules: { followUpDays: 7, thankYouHours: 2, prepDays: 3, offerDeadlineHours: 48, staleDays: 14 },
  weeklyGoal: 15,
  quiet: { enabled: true, start: '23:00', end: '08:00' },
  timezone: DEFAULT_TZ,
  sources: { hidden: [], custom: [] },
  profile: { name: '', email: '', phone: '', noticeDays: null },
};
