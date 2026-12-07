CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  author_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  image_type TEXT,
  state TEXT NOT NULL CHECK (state IN ('uploading', 'published', 'deleting')),
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS suggestions_created_idx ON suggestions(created_at DESC, id DESC)
  WHERE state IN ('published', 'deleting');
