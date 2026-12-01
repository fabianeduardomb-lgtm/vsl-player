ALTER TABLE sessions ADD COLUMN experiment_id TEXT;
ALTER TABLE sessions ADD COLUMN variant_id TEXT;
-- 1 when the visitor comes from a datacenter / VPN / proxy network.
ALTER TABLE sessions ADD COLUMN vpn INTEGER NOT NULL DEFAULT 0;
CREATE INDEX sessions_experiment ON sessions (experiment_id, variant_id);

CREATE TABLE conversions (
  id TEXT PRIMARY KEY,          -- platform:order id, so retried webhooks don't double count
  video_id TEXT,
  session_id TEXT,
  visitor_id TEXT,
  experiment_id TEXT,
  variant_id TEXT,
  amount REAL NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'USD',
  platform TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX conversions_video_time ON conversions (video_id, created_at);

CREATE TABLE experiments (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,           -- headline | autostart | speed | thumb | progress | video | custom
  metric TEXT NOT NULL,         -- play_rate | pitch | cta | conversion
  variants TEXT NOT NULL,       -- JSON Variant[]
  status TEXT NOT NULL DEFAULT 'running',  -- running | paused | done
  winner TEXT,
  auto_apply INTEGER NOT NULL DEFAULT 1,
  min_samples INTEGER NOT NULL DEFAULT 300,
  created_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX experiments_video ON experiments (video_id, status);

-- Per-video security settings live outside the public config.
ALTER TABLE videos ADD COLUMN security TEXT NOT NULL DEFAULT '{}';
