import { AuthService } from "../auth/auth.service";
import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { isSaveProgress, isStudyDay } from "./progress.dto";
import { ProgressService } from "./progress.service";
import { readJson } from "../../common/http/request";
import { json, databaseUnavailable, sendResponse } from "../../common/http/response";

const invalidRecord = "학습 기록 형식을 확인해 주세요.";
const maxRecordLength = 70_000;

@Controller("api/progress")
export class ProgressController {
  constructor(@Inject(ProgressService) private readonly progress: ProgressService, @Inject(AuthService) private readonly auth: AuthService) {}

  @All(["", "daily"])
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    let result: globalThis.Response;
    try {
      result = await this.getResult(request);
    } catch (error) {
      result = databaseUnavailable(error);
    }
    await sendResponse(response, result);
  }

  private async getResult(request: Request): Promise<globalThis.Response> {
    const account = await this.auth.authenticate(request.headers.authorization);
    if (!account) return json({ error: "로그인이 필요합니다." }, 401);
    const userId = account.id;
    if (request.path.endsWith("/daily")) {
      if (request.method !== "GET") return json({ error: "지원하지 않는 요청입니다." }, 405);
      const { before } = request.query;
      if (before !== undefined && !isStudyDay(before)) return json({ error: "조회할 날짜를 확인해 주세요." }, 400);
      return json(await this.progress.findDaily(userId, before));
    }
    if (request.method === "GET") return json(await this.progress.find(userId));
    if (request.method !== "PUT") return json({ error: "지원하지 않는 요청입니다." }, 405);
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      return json({ error: "같은 페이지에서 다시 저장해 주세요." }, 403);
    }

    const body = await readJson(request, maxRecordLength, true);
    if ("error" in body) return body.error === "too-large"
      ? json({ error: "학습 기록이 너무 큽니다." }, 413)
      : json({ error: invalidRecord }, 400);
    if (!isSaveProgress(body.data)) return json({ error: invalidRecord }, 400);

    const record = await this.progress.save(userId, body.data);
    return record ? json(record) : json({ error: "다른 화면에서 기록이 갱신됐어요. 다시 로그인한 뒤 이어서 풀어 주세요." }, 409);
  }
}
