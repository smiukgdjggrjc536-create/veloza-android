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
CREATE INDEX IF NOT EXISTS idx_provider_integrations_source_priority
  ON provider_integrations(source, enabled, priority);

CREATE TABLE provider_attempts_new (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('success','failure')),
  error_code TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0
);
INSERT INTO provider_attempts_new(id,job_id,provider,outcome,error_code,started_at,finished_at,duration_ms)
SELECT id,job_id,provider,outcome,error_code,started_at,finished_at,duration_ms FROM provider_attempts;
DROP TABLE provider_attempts;
ALTER TABLE provider_attempts_new RENAME TO provider_attempts;
CREATE INDEX IF NOT EXISTS idx_provider_attempts_job ON provider_attempts(job_id,started_at);

CREATE TABLE download_records_new (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  option_id TEXT NOT NULL,
  object_key TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('ready','expired','deleted','failed'))
);
INSERT INTO download_records_new(id,job_id,provider,option_id,object_key,expires_at,created_at,status)
SELECT id,job_id,provider,option_id,object_key,expires_at,created_at,status FROM download_records;
DROP TABLE download_records;
ALTER TABLE download_records_new RENAME TO download_records;
CREATE INDEX IF NOT EXISTS idx_download_records_expiry ON download_records(status,expires_at);
