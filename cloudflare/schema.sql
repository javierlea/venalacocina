-- Tabla principal de feeds administrables
CREATE TABLE IF NOT EXISTS feeds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  feed_url TEXT NOT NULL UNIQUE,
  site_url TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0,
  last_checked_at TEXT,
  last_success_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_feeds_active_priority ON feeds(active, priority DESC, id DESC);

-- Datos iniciales de ejemplo
INSERT OR IGNORE INTO feeds (name, feed_url, site_url, active, priority)
VALUES
  ('Blog amiga 1', 'https://example.com/feed', 'https://example.com', 1, 10),
  ('Blog amiga 2', 'https://example2.com/rss', 'https://example2.com', 1, 5);
