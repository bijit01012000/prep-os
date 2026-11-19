-- Job Hunt OS — D1 schema v1. Idempotent (safe to re-run).
-- Apply: npx wrangler d1 execute prep-os-jobs --remote --file migrations/jobs/0001_init.sql
-- Times are epoch milliseconds (UTC). Amounts: INR in LPA, other currencies in thousands per year.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT NOT NULL DEFAULT '',
  careers_url TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS companies_name ON companies (name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  company_name TEXT NOT NULL,
  role TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT '',
  apply_url TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'other',
  source_detail TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  work_mode TEXT NOT NULL DEFAULT '',            -- '' | onsite | hybrid | remote
  status TEXT NOT NULL DEFAULT 'wishlist',       -- wishlist applied screening interviews offer accepted rejected ghosted withdrawn
  max_stage INTEGER NOT NULL DEFAULT 0,          -- highest pipeline stage reached (funnel)
  priority TEXT NOT NULL DEFAULT 'B',            -- A | B | C
  pay_min REAL,
  pay_max REAL,
  pay_basis TEXT NOT NULL DEFAULT 'ctc',         -- fixed | ctc (total)
  currency TEXT NOT NULL DEFAULT 'INR',
  pay_disclosed INTEGER NOT NULL DEFAULT 0,
  jd_text TEXT NOT NULL DEFAULT '',              -- JD snapshot (postings disappear)
  resume_id TEXT,                                -- résumé version used
  referral_name TEXT NOT NULL DEFAULT '',
  referral_contact TEXT NOT NULL DEFAULT '',
  recruiter_name TEXT NOT NULL DEFAULT '',
  recruiter_email TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',               -- JSON array of strings
  notes TEXT NOT NULL DEFAULT '',
  applied_at INTEGER,
  offer_deadline INTEGER,
  last_activity_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER                             -- soft delete (undo); purged after 30 days by the cron
);
CREATE INDEX IF NOT EXISTS applications_status ON applications (status, deleted_at);
CREATE INDEX IF NOT EXISTS applications_applied ON applications (applied_at);
CREATE INDEX IF NOT EXISTS applications_company ON applications (company_id);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  application_id TEXT REFERENCES applications(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'recruiter',        -- recruiter referrer hiring_manager interviewer other
  role TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  linkedin TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS contacts_app ON contacts (application_id);

CREATE TABLE IF NOT EXISTS rounds (
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'tech',             -- oa dsa lld hld tech ai behavioral managerial hr other
  title TEXT NOT NULL DEFAULT '',
  scheduled_at INTEGER,
  duration_min INTEGER NOT NULL DEFAULT 60,
  interviewer TEXT NOT NULL DEFAULT '',
  link TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'scheduled',      -- scheduled done cancelled
  outcome TEXT NOT NULL DEFAULT 'pending',       -- pending passed failed
  feedback TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rounds_app ON rounds (application_id);
CREATE INDEX IF NOT EXISTS rounds_time ON rounds (scheduled_at);

CREATE TABLE IF NOT EXISTS events (                -- timeline
  id TEXT PRIMARY KEY,
  application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'note',             -- created status applied note email call message round offer file reminder other
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  meta TEXT NOT NULL DEFAULT '{}',
  at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_app ON events (application_id, at);

CREATE TABLE IF NOT EXISTS reminders (
  id TEXT PRIMARY KEY,
  application_id TEXT REFERENCES applications(id) ON DELETE CASCADE,
  round_id TEXT REFERENCES rounds(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'custom',           -- follow_up thank_you prep offer_deadline stale custom
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  due_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',        -- pending done dismissed
  snoozed_until INTEGER,
  sent_at INTEGER,                               -- push sent for the current due time (reset on snooze)
  dedupe_key TEXT UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS reminders_due ON reminders (status, due_at);
CREATE INDEX IF NOT EXISTS reminders_app ON reminders (application_id);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  key TEXT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'email',            -- email message note
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 100,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_answers (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 100,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS resume_versions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  file_key TEXT,                                 -- R2 object key
  file_name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE IF NOT EXISTS attachments (           -- offer letters and other files per application (R2)
  id TEXT PRIMARY KEY,
  application_id TEXT REFERENCES applications(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'other',            -- resume offer_letter jd other
  name TEXT NOT NULL DEFAULT '',
  file_key TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL DEFAULT '',
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX IF NOT EXISTS attachments_app ON attachments (application_id);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_ok_at INTEGER,
  fail_count INTEGER NOT NULL DEFAULT 0
);

INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (1, '0001_init', CAST(strftime('%s','now') AS INTEGER) * 1000);
