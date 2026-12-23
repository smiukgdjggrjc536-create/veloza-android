CREATE TABLE IF NOT EXISTS provider_attempts (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('boxland','tikultra')),
  outcome TEXT NOT NULL CHECK(outcome IN ('success','failure')),
  error_code TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_provider_attempts_job ON provider_attempts(job_id,started_at);

CREATE TABLE IF NOT EXISTS job_errors (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  source TEXT NOT NULL,
  error_code TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_job_errors_created ON job_errors(created_at);

CREATE TABLE IF NOT EXISTS download_records (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK(provider IN ('boxland','tikultra')),
  option_id TEXT NOT NULL,
  object_key TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','deleted','failed'))
);
CREATE INDEX IF NOT EXISTS idx_download_records_expiry ON download_records(status,expires_at);
