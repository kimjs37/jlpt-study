import { AuthService } from "../auth/auth.service";
import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { isSaveProgress } from "./progress.dto";
import { ProgressService } from "./progress.service";
import { json, databaseUnavailable } from "../response";

const invalidRecord = "학습 기록 형식을 확인해 주세요.";
const maxRecordLength = 70_000;

@Controller("api/progress")
export class ProgressController {
  constructor(@Inject(ProgressService) private readonly progress: ProgressService, @Inject(AuthService) private readonly auth: AuthService) {}

  @All()
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    let result: globalThis.Response;
    try {
      result = await this.getResult(request);
    } catch (error) {
      result = databaseUnavailable(error);
    }
    result.headers.forEach((value, name) => response.setHeader(name, value));
    response.status(result.status).end(await result.text());
  }

  private async getResult(request: Request): Promise<globalThis.Response> {
    const account = await this.auth.authenticate(request.headers.authorization);
    if (!account) return json({ error: "로그인이 필요합니다." }, 401);
    const userId = account.id;
    if (request.method === "GET") return json(await this.progress.find(userId));
    if (request.method !== "PUT") return json({ error: "지원하지 않는 요청입니다." }, 405);
    if (!request.headers["content-type"]?.startsWith("application/json")) {
      return json({ error: "같은 페이지에서 다시 저장해 주세요." }, 403);
    }

    request.setEncoding("utf8");
    let body = "";
    for await (const chunk of request) {
      // Drain the HTTP bridge's request stream while retaining only enough data to check the limit.
      body += chunk.slice(0, maxRecordLength + 2 - body.length);
    }
    if (body.startsWith("\uFEFF")) body = body.slice(1);
    if (body.length > maxRecordLength) return json({ error: "학습 기록이 너무 큽니다." }, 413);
    let input: unknown;
    try {
      input = JSON.parse(body);
    } catch {
      return json({ error: invalidRecord }, 400);
    }
    if (!isSaveProgress(input)) return json({ error: invalidRecord }, 400);

    const record = await this.progress.save(userId, input);
    return record ? json(record) : json({ error: "다른 화면에서 기록이 갱신됐어요. 다시 로그인한 뒤 이어서 풀어 주세요." }, 409);
  }
}
