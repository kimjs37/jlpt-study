import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response as ExpressResponse } from "express";
import { json, sendResponse } from "../../common/http/response";
import { AuthService } from "../auth/auth.service";
import { InvalidSuggestion, readSuggestion } from "./suggestions.dto";
import { SuggestionsService } from "./suggestions.service";

const missing = () => json({ error: "건의글을 찾을 수 없어요." }, 404);

@Controller("api/suggestions")
export class SuggestionsController {
  constructor(
    @Inject(SuggestionsService) private readonly suggestions: SuggestionsService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  @All(["", ":id", ":id/image"])
  async handle(@Req() request: Request, @Res() response: ExpressResponse) {
    let result: Response;
    try {
      result = await this.getResult(request);
    } catch (error) {
      if (error instanceof InvalidSuggestion) {
        result = json({ error: error.message }, error.status);
      } else {
        console.error("Unable to access suggestions", error);
        result = json({ error: "건의게시판 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요." }, 503);
      }
    }
    await sendResponse(response, result);
  }

  private async getResult(request: Request) {
    const account = await this.auth.authenticate(request.headers.authorization);
    if (!account) return json({ error: "로그인이 필요합니다." }, 401);
    const { id } = request.params;
    if (Array.isArray(id)) return missing();
    if (!id && request.method === "GET") {
      const rawPage = request.query.page ?? "1";
      const page = Number(rawPage);
      if (typeof rawPage !== "string" || !/^[1-9][0-9]*$/.test(rawPage) || !Number.isSafeInteger(page)) {
        return json({ error: "페이지 번호를 확인해 주세요." }, 400);
      }
      return json(await this.suggestions.list(account.id, page));
    }
    if (!id && request.method === "POST") {
      const id = await this.suggestions.create(account.id, await readSuggestion(request));
      return id ? json({ id }, 201) :
        json({ error: "첨부 이미지 저장 공간이 가득 찼어요. 이미지를 빼고 건의를 등록해 주세요." }, 409);
    }
    if (id && request.path.endsWith("/image")) {
      if (request.method !== "GET") return json({ error: "지원하지 않는 요청입니다." }, 405);
      const image = await this.suggestions.image(id);
      return image ? new Response(image.bytes, { headers: {
        "Content-Type": image.type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
      } }) : missing();
    }
    if (id && request.method === "GET") {
      const post = await this.suggestions.detail(id, account.id);
      return post ? json(post) : missing();
    }
    if (id && request.method === "DELETE") {
      const result = await this.suggestions.remove(id, account.id);
      if (result === "forbidden") return json({ error: "본인이 작성한 건의글만 삭제할 수 있어요." }, 403);
      return result === "deleted" ? json({ deleted: true }) : missing();
    }
    return json({ error: "지원하지 않는 요청입니다." }, 405);
  }
}
