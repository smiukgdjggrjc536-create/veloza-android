CREATE TABLE IF NOT EXISTS providers (
  source TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  updated_at TEXT NOT NULL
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
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS provider_integrations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL CHECK(method IN ('GET','POST')),
  request_json TEXT NOT NULL DEFAULT '{}',
  auth_header_name TEXT,
  secret_env_name TEXT,
  options_path TEXT NOT NULL,
  id_path TEXT NOT NULL,
  label_path TEXT NOT NULL,
  mime_type_path TEXT NOT NULL,
  size_path TEXT,
  download_url_path TEXT NOT NULL,
  url_hosts_json TEXT NOT NULL,
  download_hosts_json TEXT NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS provider_attempts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('success','failure')),
  error_code TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS job_errors (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  source TEXT NOT NULL,
  error_code TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS download_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  option_id TEXT NOT NULL,
  object_key TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','deleted','failed'))
);
CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  task_name TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('success','partial','failed')),
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  error_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs(started_at);
CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status_expiry ON jobs(status,expires_at);
CREATE INDEX IF NOT EXISTS idx_provider_integrations_source_priority ON provider_integrations(source,enabled,priority);
CREATE INDEX IF NOT EXISTS idx_provider_attempts_job ON provider_attempts(job_id,started_at);
CREATE INDEX IF NOT EXISTS idx_job_errors_created ON job_errors(created_at);
CREATE INDEX IF NOT EXISTS idx_download_records_expiry ON download_records(status,expires_at);
INSERT OR IGNORE INTO providers(source,display_name,updated_at)
VALUES ('tiktok','TikTok',datetime('now')),('youtube','YouTube',datetime('now'));
