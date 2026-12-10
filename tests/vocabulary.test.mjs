import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const directory = new URL("../BE/migrations/", import.meta.url);
const seed = readFileSync(new URL("0007_seed_vocabulary.sql", directory), "utf8");
const supplement = readFileSync(new URL("0008_vocabulary_ko_reviewed.sql", directory), "utf8");

function database(context, prior = false) {
  const db = new DatabaseSync(":memory:");
  context.after(() => db.close());
  for (const file of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
    if (prior && file >= "0006") break;
    db.exec(readFileSync(new URL(file, directory), "utf8"));
  }
  return db;
}

test("vocabulary seed retains IDs and counts when applied again", context => {
  const db = database(context);
  const rows = db.prepare("SELECT * FROM vocabulary ORDER BY id").all();
  const seen = new Set();
  const levels = new Set();
  for (const row of rows) {
    levels.add(row.level);
    assert.match(row.reading, /^[ぁ-ゖァ-ヺー]+$/u);
    assert.equal(row.id, "oj-" + row.source_id);
    const meanings = JSON.parse(row.meaning_ko);
    assert.ok(meanings.length);
    assert.ok(meanings.every(meaning => /[가-힣]/.test(meaning) && !/[a-z]/i.test(meaning)));
    const key = JSON.stringify([row.word, row.reading, meanings.sort()]);
    assert.ok(!seen.has(key), row.id);
    seen.add(key);
  }
  assert.equal(levels.size, 5);
  db.exec(seed);
  db.exec(supplement);
  assert.deepEqual(db.prepare("SELECT * FROM vocabulary ORDER BY id").all(), rows);
  const groupSizes = db.prepare(`SELECT g.total, COUNT(v.id) AS actual
    FROM vocabulary_groups g JOIN vocabulary v USING (level, group_no) GROUP BY g.level, g.group_no`).all();
  assert.ok(groupSizes.every(row => row.total === row.actual && row.total >= 1 && row.total <= 100));
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("vocabulary migration preserves existing data and study retries count only once", context => {
  const db = database(context, true);
  db.exec(`
    INSERT INTO users (id, username, password_hash, password_salt) VALUES ('a', 'account-a', 'hash', 'salt'),
      ('b', 'account-b', 'hash', 'salt');
    INSERT INTO account_study_progress (user_id, state_json, revision) VALUES ('a', '{"solved":1}', 7);
    INSERT INTO account_study_daily (user_id, day, solved, correct) VALUES ('a', '2026-12-01', 1, 1);
    INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('session-a', 'a', 9999999);
  `);
  const existing = ["users", "sessions", "account_study_progress", "account_study_daily"]
    .map(table => db.prepare(`SELECT * FROM ${table} ORDER BY 1`));
  const baseline = existing.map(query => query.all());
  db.exec(readFileSync(new URL("0006_vocabulary.sql", directory), "utf8"));
  db.exec(seed);
  const { id } = db.prepare("SELECT id FROM vocabulary LIMIT 1").get();
  db.prepare("INSERT INTO user_vocabulary (user_id, vocabulary_id, is_bookmarked) VALUES ('a', ?, 1)").run(id);
  const record = db.prepare(`INSERT INTO user_vocabulary_study_logs (user_id,id,vocabulary_id,study_mode,learning_result,studied_at)
    VALUES (?,?,?,'word',?,?) ON CONFLICT(user_id,id) DO NOTHING`);
  record.run("a", "event1", id, "learning", "2026-12-01 00:00:00");
  record.run("a", "event1", id, "learning", "2026-12-01 00:00:00");
  record.run("a", "event2", id, "mastered", "2026-12-02 00:00:00");
  record.run("b", "event1", id, "learning", "2026-12-02 00:00:00");
  db.exec(seed);
  const original = db.prepare("SELECT * FROM vocabulary ORDER BY id").all();
  const saved = ["user_vocabulary", "user_vocabulary_study_logs"]
    .map(table => db.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`));
  const beforeSupplement = saved.map(query => query.all());
  db.exec(supplement);
  const additions = db.prepare("SELECT COUNT(*) AS total FROM vocabulary WHERE meaning_source = ?")
    .get("JLPT PASS/어휘 문제 한국어 뜻풀이").total;
  assert.ok(additions > 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM vocabulary").get().total, original.length + additions);
  assert.deepEqual(db.prepare("SELECT * FROM vocabulary WHERE meaning_source <> ? ORDER BY id")
    .all("JLPT PASS/어휘 문제 한국어 뜻풀이"), original);
  assert.deepEqual(saved.map(query => query.all()), beforeSupplement);

  const progress = db.prepare("SELECT * FROM user_vocabulary WHERE user_id = ? AND vocabulary_id = ?");
  const accountA = progress.get("a", id);
  const accountB = progress.get("b", id);
  assert.equal(accountA.study_count, 2);
  assert.equal(accountA.is_bookmarked, 1);
  assert.equal(accountA.is_review_required, 0);
  assert.equal(accountA.first_studied_at, "2026-12-01 00:00:00");
  assert.equal(accountA.last_studied_at, "2026-12-02 00:00:00");
  assert.equal(accountA.mastered_at, "2026-12-02 00:00:00");
  assert.equal(accountA.learning_status, "mastered");
  assert.equal(accountB.study_count, 1);
  assert.equal(accountB.learning_status, "learning");
  assert.equal(accountB.is_bookmarked, 0);
  assert.equal(accountB.is_review_required, 1);
  db.exec(readFileSync(new URL("0009_vocabulary_review_schedule.sql", directory), "utf8"));
  assert.equal(progress.get("a", id).next_review_day, "2026-12-05");
  assert.equal(progress.get("b", id).next_review_day, "2026-12-03");
  for (const [user, prior] of [["a", accountA], ["b", accountB]]) {
    const updated = progress.get(user, id);
    for (const [field, value] of Object.entries(prior)) assert.equal(updated[field], value);
  }
  assert.deepEqual(existing.map(query => query.all()), baseline);
});

test("review dates use Korean study days, grow on recall and reset on difficulty", context => {
  const db = database(context);
  db.exec("INSERT INTO users (id, username, password_hash, password_salt) VALUES ('a','user-a','h','s'), ('b','user-b','h','s')");
  const { id } = db.prepare("SELECT id FROM vocabulary LIMIT 1").get();
  const insert = db.prepare(`INSERT INTO user_vocabulary_study_logs
    (user_id,id,vocabulary_id,study_mode,learning_result,studied_at)
    VALUES (?,?,?,'word',?,?) ON CONFLICT(user_id,id) DO NOTHING`);
  const query = db.prepare("SELECT next_review_day, review_step FROM user_vocabulary WHERE vocabulary_id = ? AND user_id = ?");
  const events = [
    ["learning", "2026-12-01 14:59:59", "2026-12-02", 0],
    ["mastered", "2026-12-01 15:00:00", "2026-12-05", 1],
    ["mastered", "2026-12-05 00:00:00", "2026-12-12", 2],
    ["mastered", "2026-12-12 00:00:00", "2026-12-26", 3],
    ["mastered", "2026-12-26 00:00:00", "2027-01-09", 3],
    ["learning", "2027-01-09 00:00:00", "2027-01-10", 0],
  ];
  for (const [index, [result, time, day, step]] of events.entries()) {
    for (let retry = 0; retry < 2; retry++) insert.run("a", String(index), id, result, time);
    assert.deepEqual({ ...query.get(id, "a") }, { next_review_day: day, review_step: step });
  }
  insert.run("b", "0", id, "mastered", "2026-12-01 00:00:00");
  assert.equal(query.get(id, "b").next_review_day, "2026-12-04");
  assert.equal(query.get(id, "a").next_review_day, "2027-01-10");
});
