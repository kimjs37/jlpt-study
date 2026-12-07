ALTER TABLE suggestions ADD COLUMN image_bytes INTEGER NOT NULL DEFAULT 0
  CHECK (image_bytes BETWEEN 0 AND 5000000);

CREATE INDEX IF NOT EXISTS suggestions_image_bytes_idx ON suggestions(image_bytes) WHERE image_bytes > 0;

DROP INDEX IF EXISTS suggestions_created_idx;
CREATE INDEX IF NOT EXISTS suggestions_published_idx ON suggestions(created_at DESC, id DESC)
  WHERE state = 'published';

CREATE TABLE IF NOT EXISTS suggestion_image_chunks (
  suggestion_id TEXT NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  data TEXT NOT NULL CHECK (length(data) BETWEEN 1 AND 1000000),
  PRIMARY KEY (suggestion_id, position)
) WITHOUT ROWID;
