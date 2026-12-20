CREATE TABLE IF NOT EXISTS providers (
  source TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  endpoint TEXT,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  authorization_note TEXT,
  updated_at TEXT NOT NULL,
  url_hosts TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK(length(source) BETWEEN 2 AND 40),
  input_url TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('processing','awaiting_selection','ready','unsupported','failed')),
  provider_job_id TEXT,
  options_json TEXT,
  selected_option_id TEXT,
  result_object_key TEXT,
  result_url TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_credentials (
  id INTEGER PRIMARY KEY CHECK(id=1),
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status_expiry ON jobs(status,expires_at);
INSERT OR IGNORE INTO providers(source,display_name,endpoint,enabled,authorization_note,updated_at)
VALUES ('tiktok','TikTok',NULL,0,'Real provider activation is configured at launch.',datetime('now')),
       ('youtube','YouTube',NULL,0,'Real provider activation is configured at launch.',datetime('now'));

CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
