import { Injectable } from "@nestjs/common";
import { env } from "cloudflare:workers";
import type { ProgressRecordDto, ProgressRevisionDto, SaveProgressDto } from "./progress.dto";

@Injectable()
export class ProgressService {
  async find(userId: string): Promise<ProgressRecordDto> {
    const row = await env.DB.prepare(
      "SELECT state_json, revision FROM account_study_progress WHERE user_id = ?",
    ).bind(userId).first<{ state_json: string; revision: number }>();
    return row ? { state: JSON.parse(row.state_json), revision: row.revision } : { state: null, revision: 0 };
  }

  async save(userId: string, { revision, state }: SaveProgressDto): Promise<ProgressRevisionDto | null> {
    const stateJson = JSON.stringify(state);
    const result = revision === 0
      ? await env.DB.prepare(
        "INSERT INTO account_study_progress (user_id, state_json) VALUES (?, ?) ON CONFLICT DO NOTHING",
      ).bind(userId, stateJson).run()
      : await env.DB.prepare(
        "UPDATE account_study_progress SET state_json = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP " +
        "WHERE user_id = ? AND revision = ?",
      ).bind(stateJson, userId, revision).run();

    return result.meta.changes ? { revision: revision + 1 } : null;
  }
}
