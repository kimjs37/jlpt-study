import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService } from "../auth/auth.service";
import { readJson } from "../../common/http/request";
import { databaseUnavailable, json, sendResponse } from "../../common/http/response";
import { flagColumns, idPattern, preferenceColumns, studyInput, toggleInput, vocabularyQuery } from "./vocabulary.dto";
import { VocabularyService } from "./vocabulary.service";

const invalid = () => json({ error: "어휘 학습 요청을 확인해 주세요." }, 400);
const notFound = () => json({ error: "어휘를 찾을 수 없어요." }, 404);
const unsupported = () => json({ error: "지원하지 않는 요청입니다." }, 405);

async function readInput(request: Request): Promise<Record<string, unknown> | null> {
  const type = request.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return null;
  const body = await readJson(request, 1024);
  if ("error" in body) return null;
  const { data } = body;
  return data !== null && typeof data === "object" && !Array.isArray(data) ? data as Record<string, unknown> : null;
}

@Controller("api/vocabulary")
export class VocabularyController {
  constructor(
    @Inject(VocabularyService) private readonly vocabulary: VocabularyService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @All(["", "cards", "summary", "preferences", "entries/:id", "entries/:id/study", "entries/:id/flags", "entries/:id/history"])
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    let result: globalThis.Response;
    try {
      const account = await this.auth.authenticate(request.headers.authorization);
      result = account ? await this.getResult(request, account.id) : json({ error: "로그인이 필요합니다." }, 401);
    } catch (error) {
      result = databaseUnavailable(error);
    }
    await sendResponse(response, result);
  }

  private async getResult(request: Request, userId: string) {
    const [, section = "", id = "", action = ""] = request.path.split("/").slice(2);
    const method = request.method;
    if (section === "" || section === "cards") {
      if (method !== "GET") return unsupported();
      const query = vocabularyQuery(request.query);
      return query ? json(await this.vocabulary.list(userId, query, section === "cards")) : invalid();
    }
    if (section === "summary") return method === "GET" ? json(await this.vocabulary.summary(userId)) : unsupported();
    if (section === "preferences") {
      if (method === "GET") return json(await this.vocabulary.preferences(userId));
      if (method !== "PUT") return unsupported();
      const body = await readInput(request);
      const input = body && toggleInput(body, preferenceColumns);
      return input ? json(await this.vocabulary.setPreference(userId, input)) : invalid();
    }
    if (!idPattern.test(id)) return notFound();
    if (!action) {
      if (method !== "GET") return unsupported();
      const item = await this.vocabulary.detail(userId, id);
      return item ? json(item) : notFound();
    }
    if (action === "history" && method === "GET") {
      const page = request.query.page ?? "1";
      if (typeof page !== "string" || !/^[1-9][0-9]{0,2}$/.test(page)) return invalid();
      const history = await this.vocabulary.history(userId, id, Number(page));
      return history ? json(history) : notFound();
    }
    if (action === "study" && method === "POST") {
      const body = await readInput(request);
      const input = body && studyInput(body);
      if (!input) return invalid();
      const result = await this.vocabulary.recordStudy(userId, id, input);
      if (result.conflict) return json({ error: "이미 사용한 학습 기록 번호예요." }, 409);
      return result.item ? json(result.item) : notFound();
    }
    if (action === "flags" && method === "PUT") {
      const body = await readInput(request);
      const input = body && toggleInput(body, flagColumns);
      if (!input) return invalid();
      const item = await this.vocabulary.setFlag(userId, id, input);
      return item ? json(item) : notFound();
    }
    return unsupported();
  }
}
