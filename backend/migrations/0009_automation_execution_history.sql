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
