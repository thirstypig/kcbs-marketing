-- Blog comments (D1). Nothing here is public except approved comments' name, text and date.
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  page TEXT NOT NULL,                 -- '/blog/3-2-1-ribs/'
  name TEXT NOT NULL,
  email TEXT NOT NULL,                -- moderators only, never sent to readers
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  decided_at TEXT,
  decided_by TEXT
);
CREATE INDEX IF NOT EXISTS comments_page ON comments (page, status, created_at);
CREATE INDEX IF NOT EXISTS comments_status ON comments (status, created_at);

-- Hourly limit. "who" is a keyed hash of the sender's IP address; rows are deleted after an hour.
CREATE TABLE IF NOT EXISTS attempts (who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_who ON attempts (who, at);
