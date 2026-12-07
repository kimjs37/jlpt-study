import { Injectable } from "@nestjs/common";
import { env } from "cloudflare:workers";
import type { DailyStudyPageDto, ProgressRecordDto, ProgressRevisionDto, SaveProgressDto } from "./progress.dto";

const dailyPageSize = 30;

@Injectable()
export class ProgressService {
  async find(userId: string): Promise<ProgressRecordDto> {
    const row = await env.DB.prepare(
      "SELECT state_json, revision FROM account_study_progress WHERE user_id = ?",
    ).bind(userId).first<{ state_json: string; revision: number }>();
    if (!row) return { state: null, revision: 0 };
    const state: unknown = JSON.parse(row.state_json);
    if (!state || typeof state !== "object" || Array.isArray(state)) throw new Error("Invalid saved study record.");
    return { state: state as Record<string, unknown>, revision: row.revision };
  }

  async findDaily(userId: string, before?: string): Promise<DailyStudyPageDto> {
    const query = env.DB.prepare(`SELECT day, solved, correct FROM account_study_daily
      WHERE user_id = ? ${before ? "AND day < ?" : ""} ORDER BY day DESC LIMIT ?`);
    const statement = before ? query.bind(userId, before, dailyPageSize + 1) : query.bind(userId, dailyPageSize + 1);
    const { results } = await statement.all<DailyStudyPageDto["days"][number]>();
    const days = results.slice(0, dailyPageSize);
    return { days, nextBefore: results.length > dailyPageSize ? days[dailyPageSize - 1].day : null };
  }

  async save(userId: string, input: SaveProgressDto): Promise<ProgressRevisionDto | null> {
    const { revision, state } = input;
    const stateJson = JSON.stringify(state);
    const progress = revision === 0
      ? env.DB.prepare(
        "INSERT INTO account_study_progress (user_id, state_json) VALUES (?, ?) ON CONFLICT DO NOTHING",
      ).bind(userId, stateJson)
      : env.DB.prepare(
        "UPDATE account_study_progress SET state_json = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP " +
        "WHERE user_id = ? AND revision = ?",
      ).bind(stateJson, userId, revision);

    const daily = this.dailyChange(userId, input);
    // Check the same revision in the daily statement before advancing it in the same transaction.
    const result = daily ? (await env.DB.batch([daily, progress]))[1] : await progress.run();

    return result.meta.changes ? { revision: revision + 1 } : null;
  }

  private dailyChange(userId: string, { revision, state, activity }: SaveProgressDto) {
    if (activity === "position") return null;
    if (activity === "reset" || (activity === undefined && state.solved === 0 && revision > 0)) {
      return env.DB.prepare(`DELETE FROM account_study_daily WHERE user_id = ? AND EXISTS (
        SELECT 1 FROM account_study_progress WHERE user_id = ? AND revision = ?
        AND (? = 1 OR json_extract(state_json, '$.solved') > 0)
      )`).bind(userId, userId, revision, Number(activity === "reset"));
    }
    if (state.today === 0) return null;
    return env.DB.prepare(`WITH incoming(user_id, expected_revision, day, today, solved, correct, graded) AS (
      VALUES (?, ?, ?, ?, ?, ?, ?)
    ), comparison AS (
      SELECT incoming.*, COALESCE(progress.revision, 0) AS saved_revision,
        CASE WHEN json_extract(progress.state_json, '$.day') = incoming.day
          THEN json_extract(progress.state_json, '$.today') ELSE 0 END AS previous_today,
        COALESCE(json_extract(progress.state_json, '$.solved'), 0) AS previous_solved,
        COALESCE(json_extract(progress.state_json, '$.correct'), 0) AS previous_correct,
        COALESCE(daily.solved, 0) AS recorded,
        CASE WHEN daily.solved IS NULL THEN 0 ELSE daily.correct END AS recorded_correct
      FROM incoming
      LEFT JOIN account_study_progress AS progress ON progress.user_id = incoming.user_id
      LEFT JOIN account_study_daily AS daily ON daily.user_id = incoming.user_id AND daily.day = incoming.day
    )
    INSERT INTO account_study_daily (user_id, day, solved, correct)
    SELECT user_id, day, today,
      CASE WHEN graded = 1 AND solved = previous_solved + 1 AND today = previous_today + 1
        AND today = recorded + 1 AND correct - previous_correct BETWEEN 0 AND 1
        THEN recorded_correct + correct - previous_correct END
    FROM comparison WHERE saved_revision = expected_revision AND today > recorded AND today > previous_today
    ON CONFLICT (user_id, day) DO UPDATE SET solved = excluded.solved, correct = excluded.correct`)
      .bind(userId, revision, state.day, state.today, state.solved, state.correct,
        Number(activity === "answer" || (activity === undefined && state.checked)));
  }
}
