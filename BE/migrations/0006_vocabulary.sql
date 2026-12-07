CREATE TABLE vocabulary_groups (
  level TEXT NOT NULL CHECK (level IN ('N5','N4','N3','N2','N1')),
  group_no INTEGER NOT NULL CHECK (group_no > 0),
  total INTEGER NOT NULL DEFAULT 0 CHECK (total BETWEEN 0 AND 100),
  PRIMARY KEY (level, group_no)
);

CREATE TABLE vocabulary (
  id TEXT PRIMARY KEY NOT NULL,
  level TEXT NOT NULL,
  word TEXT NOT NULL,
  reading TEXT NOT NULL,
  meaning_ko TEXT NOT NULL CHECK (json_valid(meaning_ko) AND json_type(meaning_ko) = 'array' AND json_array_length(meaning_ko) > 0),
  part_of_speech TEXT NOT NULL CHECK (json_valid(part_of_speech) AND json_type(part_of_speech) = 'array'),
  source TEXT NOT NULL,
  source_id TEXT NOT NULL,
  license TEXT NOT NULL,
  meaning_source TEXT NOT NULL,
  group_no INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (level, group_no) REFERENCES vocabulary_groups(level, group_no),
  UNIQUE (source, source_id),
  UNIQUE (level, word, reading, meaning_ko)
);

CREATE INDEX vocabulary_level_group_idx ON vocabulary(level, group_no, id);
CREATE INDEX vocabulary_level_word_idx ON vocabulary(level, word, id);

CREATE TRIGGER vocabulary_count_insert AFTER INSERT ON vocabulary
BEGIN
  UPDATE vocabulary_groups SET total = total + 1 WHERE level = NEW.level AND group_no = NEW.group_no;
END;

CREATE TRIGGER vocabulary_count_delete AFTER DELETE ON vocabulary
BEGIN
  UPDATE vocabulary_groups SET total = total - 1 WHERE level = OLD.level AND group_no = OLD.group_no;
END;

CREATE TRIGGER vocabulary_count_move AFTER UPDATE OF level, group_no ON vocabulary
WHEN NEW.level <> OLD.level OR NEW.group_no <> OLD.group_no
BEGIN
  UPDATE vocabulary_groups SET total = total - 1 WHERE level = OLD.level AND group_no = OLD.group_no;
  UPDATE vocabulary_groups SET total = total + 1 WHERE level = NEW.level AND group_no = NEW.group_no;
END;

CREATE TABLE user_vocabulary (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id),
  learning_status TEXT NOT NULL DEFAULT 'unlearned' CHECK (learning_status IN ('unlearned','learning','mastered')),
  study_count INTEGER NOT NULL DEFAULT 0 CHECK (study_count >= 0),
  is_bookmarked INTEGER NOT NULL DEFAULT 0 CHECK (is_bookmarked IN (0,1)),
  is_review_required INTEGER NOT NULL DEFAULT 0 CHECK (is_review_required IN (0,1)),
  first_studied_at TEXT,
  last_studied_at TEXT,
  mastered_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, vocabulary_id)
);
CREATE INDEX user_vocabulary_vocabulary_idx ON user_vocabulary(vocabulary_id);

CREATE TABLE user_vocabulary_study_logs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id),
  study_mode TEXT NOT NULL CHECK (study_mode IN ('list','word','reading','meaning')),
  learning_result TEXT NOT NULL CHECK (learning_result IN ('learning','mastered')),
  studied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, id)
);
CREATE INDEX vocabulary_logs_user_date_idx ON user_vocabulary_study_logs(user_id, studied_at, vocabulary_id);
CREATE INDEX vocabulary_logs_vocabulary_idx ON user_vocabulary_study_logs(vocabulary_id, user_id, studied_at DESC, id DESC);

-- A retried event ID has no effect. The record and log change in the same statement.
CREATE TRIGGER vocabulary_apply_study AFTER INSERT ON user_vocabulary_study_logs
BEGIN
  INSERT INTO user_vocabulary
    (user_id, vocabulary_id, learning_status, study_count, is_review_required,
     first_studied_at, last_studied_at, mastered_at)
  VALUES
    (NEW.user_id, NEW.vocabulary_id, NEW.learning_result, 1, NEW.learning_result = 'learning',
     NEW.studied_at, NEW.studied_at, CASE WHEN NEW.learning_result = 'mastered' THEN NEW.studied_at END)
  ON CONFLICT(user_id, vocabulary_id) DO UPDATE SET
    learning_status = excluded.learning_status,
    study_count = user_vocabulary.study_count + 1,
    is_review_required = excluded.is_review_required,
    first_studied_at = COALESCE(user_vocabulary.first_studied_at, excluded.first_studied_at),
    last_studied_at = excluded.last_studied_at,
    mastered_at = CASE WHEN excluded.mastered_at IS NOT NULL
      THEN COALESCE(user_vocabulary.mastered_at, excluded.mastered_at) END,
    updated_at = CURRENT_TIMESTAMP;
END;

CREATE TABLE user_vocabulary_preferences (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_word INTEGER NOT NULL DEFAULT 1 CHECK (show_word IN (0,1)),
  show_reading INTEGER NOT NULL DEFAULT 1 CHECK (show_reading IN (0,1)),
  show_meaning INTEGER NOT NULL DEFAULT 1 CHECK (show_meaning IN (0,1))
);

-- The question bank remains a static asset and its IDs can be linked here later.
CREATE TABLE vocabulary_question_links (
  question_id TEXT NOT NULL,
  vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id),
  PRIMARY KEY (question_id, vocabulary_id)
);
CREATE INDEX vocabulary_question_vocabulary_idx ON vocabulary_question_links(vocabulary_id);
