CREATE TABLE IF NOT EXISTS account_study_daily (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  solved INTEGER NOT NULL CHECK (solved > 0),
  correct INTEGER CHECK (correct BETWEEN 0 AND solved),
  PRIMARY KEY (user_id, day)
) WITHOUT ROWID;

INSERT OR IGNORE INTO account_study_daily (user_id, day, solved)
SELECT user_id, json_extract(state, '$.day'), json_extract(state, '$.today')
FROM (SELECT user_id, CASE WHEN json_valid(state_json) THEN state_json END AS state FROM account_study_progress)
WHERE length(json_extract(state, '$.day')) = 10
  AND date(json_extract(state, '$.day'), '+0 days') = json_extract(state, '$.day')
  AND json_type(state, '$.today') = 'integer'
  AND json_extract(state, '$.today') > 0;
