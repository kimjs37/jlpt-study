import { env } from "cloudflare:workers";
import { Injectable } from "@nestjs/common";
import { levels, type StudyInput, type VocabularyQuery } from "./vocabulary.dto";

const pageSize = 25;
const cardLimit = 100;
const baseFrom = `FROM vocabulary v
  LEFT JOIN user_vocabulary u ON u.vocabulary_id = v.id AND u.user_id = ?`;
const fields = `v.id, v.level, v.word, v.reading, v.meaning_ko, v.part_of_speech, v.group_no,
  COALESCE(u.learning_status, 'unlearned') AS learning_status, COALESCE(u.study_count, 0) AS study_count,
  u.is_bookmarked, u.is_review_required, u.first_studied_at, u.last_studied_at, u.mastered_at, u.next_review_day`;

type VocabularyRow = {
  id: string; level: string; word: string; reading: string; meaning_ko: string; part_of_speech: string;
  group_no: number; learning_status: string; study_count: number; is_bookmarked: number | null;
  is_review_required: number | null; first_studied_at: string | null; last_studied_at: string | null;
  next_review_day: string | null; mastered_at: string | null;
};
type GroupRow = { level: string; group: number; total: number; studied: number; mastered: number; review: number };
type Preferences = { word: number; reading: number; meaning: number };

function toVocabulary(row: VocabularyRow) {
  return {
    id: row.id, level: row.level, word: row.word, reading: row.reading, meanings: JSON.parse(row.meaning_ko) as string[],
    parts: JSON.parse(row.part_of_speech) as string[], group: row.group_no,
    progress: { status: row.learning_status, studyCount: row.study_count, bookmarked: Boolean(row.is_bookmarked),
      review: Boolean(row.is_review_required), firstStudiedAt: row.first_studied_at, lastStudiedAt: row.last_studied_at,
      nextReviewDay: row.next_review_day, masteredAt: row.mastered_at },
  };
}

function totals(groups: GroupRow[]) {
  const counts = groups.reduce((sum, row) => ({
    total: sum.total + row.total, studied: sum.studied + row.studied,
    mastered: sum.mastered + row.mastered, review: sum.review + row.review,
  }), { total: 0, studied: 0, mastered: 0, review: 0 });
  return { ...counts, unlearned: counts.total - counts.studied };
}

@Injectable()
export class VocabularyService {
  async list(userId: string, query: VocabularyQuery, cards = false) {
    const conditions = ["v.level = ?"];
    const values: (string | number)[] = [userId, query.level];
    if (query.group) {
      conditions.push("v.group_no = ?");
      values.push(query.group);
    }
    if (query.pos) {
      conditions.push("EXISTS (SELECT 1 FROM json_each(v.part_of_speech) WHERE value = ?)");
      values.push(query.pos);
    }
    if (query.q) {
      conditions.push(`(instr(v.word, ?) > 0 OR instr(v.reading, ?) > 0 OR
        EXISTS (SELECT 1 FROM json_each(v.meaning_ko) WHERE instr(value, ?) > 0))`);
      values.push(query.q, query.q, query.q);
    }
    const byStatus: Record<string, string> = {
      unlearned: "(u.learning_status IS NULL OR u.learning_status = 'unlearned')",
      learning: "u.learning_status = 'learning'",
      mastered: "u.learning_status = 'mastered'",
      due: "u.next_review_day <= date('now', '+9 hours')",
      bookmarked: "u.is_bookmarked = 1",
      review: "u.is_review_required = 1",
      unmastered: "(u.learning_status IS NULL OR u.learning_status <> 'mastered')",
    };
    const statusFilter = byStatus[query.filter];
    if (statusFilter) conditions.push(statusFilter);

    const from = `${baseFrom} WHERE ${conditions.join(" AND ")}`;
    const order = query.filter === "due" ? "u.next_review_day, v.id" : cards ? "random()" : "v.group_no, v.id";
    const limit = cards ? cardLimit : pageSize;
    const offset = cards ? 0 : (query.page - 1) * pageSize;
    const [entries, count] = await Promise.all([
      env.DB.prepare(`SELECT ${fields} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`)
        .bind(...values, limit, offset).all<VocabularyRow>(),
      cards ? null : env.DB.prepare(`SELECT COUNT(*) AS total ${from}`).bind(...values).first<{ total: number }>(),
    ]);
    return { items: entries.results.map(toVocabulary), page: query.page, pageSize: limit, total: count?.total ?? entries.results.length };
  }

  async detail(userId: string, id: string) {
    const row = await env.DB.prepare(`SELECT ${fields}, v.source, v.source_id, v.license, v.meaning_source,
      v.created_at, v.updated_at ${baseFrom} WHERE v.id = ?`).bind(userId, id).first<VocabularyRow & {
        source: string; source_id: string; license: string; meaning_source: string; created_at: string; updated_at: string;
      }>();
    return row && { ...toVocabulary(row), source: row.source, sourceId: row.source_id, license: row.license,
      meaningSource: row.meaning_source, createdAt: row.created_at, updatedAt: row.updated_at };
  }

  async history(userId: string, id: string, page: number) {
    if (!await env.DB.prepare("SELECT id FROM vocabulary WHERE id = ?").bind(id).first()) return null;
    const { results } = await env.DB.prepare(`SELECT id, study_mode AS mode, learning_result AS result, studied_at AS studiedAt
      FROM user_vocabulary_study_logs WHERE user_id = ? AND vocabulary_id = ?
      ORDER BY studied_at DESC, id DESC LIMIT ? OFFSET ?`)
      .bind(userId, id, pageSize + 1, (page - 1) * pageSize).all();
    return { items: results.slice(0, pageSize), page, hasMore: results.length > pageSize };
  }

  async summary(userId: string) {
    const [groups, day, preferences] = await Promise.all([
      env.DB.prepare(`WITH account_counts AS (
        SELECT v.level, v.group_no, SUM(u.study_count > 0) AS studied,
          SUM(u.learning_status = 'mastered') AS mastered, SUM(u.is_review_required) AS review
        FROM user_vocabulary u JOIN vocabulary v ON v.id = u.vocabulary_id
        WHERE u.user_id = ? GROUP BY v.level, v.group_no
      )
      SELECT g.level, g.group_no AS "group", g.total, COALESCE(a.studied, 0) AS studied,
        COALESCE(a.mastered, 0) AS mastered, COALESCE(a.review, 0) AS review
      FROM vocabulary_groups g LEFT JOIN account_counts a USING (level, group_no)
      WHERE g.total > 0 ORDER BY g.group_no`).bind(userId).all<GroupRow>(),
      env.DB.prepare(`SELECT COUNT(DISTINCT vocabulary_id) AS today FROM user_vocabulary_study_logs
        WHERE user_id = ? AND studied_at >= datetime('now', '+9 hours', 'start of day', '-9 hours')
          AND studied_at < datetime('now', '+9 hours', 'start of day', '+1 day', '-9 hours')`)
        .bind(userId).first<{ today: number }>(),
      this.preferences(userId),
    ]);
    return {
      totals: { ...totals(groups.results), today: day?.today ?? 0 },
      levels: levels.map(level => {
        const matching = groups.results.filter(group => group.level === level);
        return { level, ...totals(matching), groups: matching };
      }),
      preferences,
    };
  }

  async preferences(userId: string) {
    const row = await env.DB.prepare(`SELECT show_word AS word, show_reading AS reading, show_meaning AS meaning
      FROM user_vocabulary_preferences WHERE user_id = ?`).bind(userId).first<Preferences>();
    return { word: row?.word !== 0, reading: row?.reading !== 0, meaning: row?.meaning !== 0 };
  }

  async setPreference(userId: string, { column, value }: { column: string; value: number }) {
    await env.DB.prepare(`INSERT INTO user_vocabulary_preferences (user_id, ${column}) VALUES (?, ?)
      ON CONFLICT(user_id) DO UPDATE SET ${column} = excluded.${column}`).bind(userId, value).run();
    return this.preferences(userId);
  }

  async setFlag(userId: string, id: string, { column, value }: { column: string; value: number }) {
    await env.DB.prepare(`INSERT INTO user_vocabulary (user_id, vocabulary_id, ${column})
      SELECT ?, id, ? FROM vocabulary WHERE id = ?
      ON CONFLICT(user_id, vocabulary_id) DO UPDATE SET ${column} = excluded.${column}, updated_at = CURRENT_TIMESTAMP`)
      .bind(userId, value, id).run();
    return this.detail(userId, id);
  }

  async recordStudy(userId: string, id: string, { eventId, mode, result }: StudyInput) {
    await env.DB.prepare(`INSERT INTO user_vocabulary_study_logs (user_id, id, vocabulary_id, study_mode, learning_result)
      SELECT ?, ?, id, ?, ? FROM vocabulary WHERE id = ? ON CONFLICT(user_id, id) DO NOTHING`)
      .bind(userId, eventId, mode, result, id).run();
    const event = await env.DB.prepare(`SELECT vocabulary_id, study_mode, learning_result FROM user_vocabulary_study_logs
      WHERE user_id = ? AND id = ?`).bind(userId, eventId)
      .first<{ vocabulary_id: string; study_mode: string; learning_result: string }>();
    if (event && (event.vocabulary_id !== id || event.study_mode !== mode || event.learning_result !== result)) {
      return { conflict: true } as const;
    }
    return { item: await this.detail(userId, id) } as const;
  }
}
