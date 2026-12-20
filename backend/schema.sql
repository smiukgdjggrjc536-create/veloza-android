CREATE TABLE IF NOT EXISTS providers (
  source TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  endpoint TEXT,
  enabled INTEGER NOT NULL DEFAULT 0,
  authorization_note TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  input_url TEXT NOT NULL,
  status TEXT NOT NULL,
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

INSERT OR IGNORE INTO providers(source, display_name, endpoint, enabled, authorization_note, updated_at)
VALUES
('tiktok', 'TikTok', NULL, 0, 'Disabled until an authorized API/provider contract is verified.', datetime('now')),
('youtube', 'YouTube', NULL, 0, 'Disabled until an authorized API/provider contract is verified.', datetime('now'));
