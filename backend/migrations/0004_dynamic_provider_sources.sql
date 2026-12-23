-- Expand job source identifiers so registered providers can create jobs.
CREATE TABLE jobs_new (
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
INSERT INTO jobs_new (id,source,input_url,status,provider_job_id,options_json,selected_option_id,result_object_key,result_url,error_code,created_at,updated_at,expires_at)
SELECT id,source,input_url,status,provider_job_id,options_json,selected_option_id,result_object_key,result_url,error_code,created_at,updated_at,expires_at FROM jobs;
DROP TABLE jobs;
ALTER TABLE jobs_new RENAME TO jobs;
CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_status_expiry ON jobs(status,expires_at);