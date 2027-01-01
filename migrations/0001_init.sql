-- The site's tables. Applied with `npx wrangler d1 migrations apply DB --env preview --remote`
-- and again with `--env production`.

-- Cloud-fix entitlements and their usage: one row per account, kind and
-- period. Subscription grants carry period_start (first day of the month,
-- UTC) and expires_at (when that period ends); the one-time Cloud Pack is
-- period_start = '' with expires_at NULL, so it never expires.
CREATE TABLE IF NOT EXISTS usage_counters (
  user_sub TEXT NOT NULL,
  kind TEXT NOT NULL,
  period_start TEXT NOT NULL DEFAULT '',
  used INTEGER NOT NULL DEFAULT 0,
  granted INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT,
  PRIMARY KEY (user_sub, kind, period_start)
);
CREATE INDEX IF NOT EXISTS usage_counters_user_period ON usage_counters (user_sub, period_start);

-- The contact form's messages (POST /api/_site/contact): id msg_ + 16 hex,
-- path the page the message was sent from, payload a JSON string
-- {"email": "...", "message": "..."}.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY,
  path TEXT NOT NULL,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- First-party analytics events: the measurement kit's single-event POSTs
-- ({name, path, props, sid}) and the Worker's own verified settlements.
-- id evs_ + 16 hex. The funnel's money names never arrive here.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  sid TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS shipsite_events_name_time ON shipsite_events (name, occurred_at);
