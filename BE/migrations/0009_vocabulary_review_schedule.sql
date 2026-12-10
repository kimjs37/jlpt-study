ALTER TABLE user_vocabulary ADD COLUMN next_review_day TEXT;
ALTER TABLE user_vocabulary ADD COLUMN review_step INTEGER NOT NULL DEFAULT 0 CHECK (review_step BETWEEN 0 AND 3);

-- Start existing studied words on the first interval from their last study date.
UPDATE user_vocabulary
SET review_step = CASE WHEN learning_status = 'mastered' THEN 1 ELSE 0 END,
    next_review_day = date(last_studied_at, '+9 hours',
      CASE WHEN learning_status = 'mastered' THEN '+3 days' ELSE '+1 day' END)
WHERE last_studied_at IS NOT NULL;

CREATE INDEX user_vocabulary_due_idx ON user_vocabulary(user_id, next_review_day)
WHERE next_review_day IS NOT NULL;

-- The existing log trigger inserts a first study or increments study_count.
CREATE TRIGGER vocabulary_first_review AFTER INSERT ON user_vocabulary
WHEN NEW.study_count > 0
BEGIN
  UPDATE user_vocabulary SET
    review_step = CASE WHEN NEW.learning_status = 'mastered' THEN 1 ELSE 0 END,
    next_review_day = date(NEW.last_studied_at, '+9 hours',
      CASE WHEN NEW.learning_status = 'mastered' THEN '+3 days' ELSE '+1 day' END)
  WHERE id = NEW.id;
END;

CREATE TRIGGER vocabulary_next_review AFTER UPDATE OF study_count ON user_vocabulary
WHEN NEW.study_count > OLD.study_count
BEGIN
  UPDATE user_vocabulary SET
    review_step = CASE WHEN NEW.learning_status = 'learning' THEN 0 ELSE min(3, OLD.review_step + 1) END,
    next_review_day = date(NEW.last_studied_at, '+9 hours', CASE
      WHEN NEW.learning_status = 'learning' THEN '+1 day'
      WHEN OLD.review_step = 0 THEN '+3 days'
      WHEN OLD.review_step = 1 THEN '+7 days'
      ELSE '+14 days' END)
  WHERE id = NEW.id;
END;
