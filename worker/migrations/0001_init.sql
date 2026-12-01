CREATE TABLE videos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing', -- processing | ready | error
  duration REAL NOT NULL DEFAULT 0,
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  config TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  created_at INTEGER NOT NULL
);

-- One row per page view of the player. Updated in place as the visitor watches.
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  video_id TEXT NOT NULL,
  visitor_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  played INTEGER NOT NULL DEFAULT 0,
  max_t REAL NOT NULL DEFAULT 0,
  cta_clicked INTEGER NOT NULL DEFAULT 0,
  ended INTEGER NOT NULL DEFAULT 0,
  country TEXT NOT NULL DEFAULT '??',
  device TEXT NOT NULL DEFAULT 'desktop',
  browser TEXT NOT NULL DEFAULT 'other'
);
CREATE INDEX sessions_video_time ON sessions (video_id, created_at);
