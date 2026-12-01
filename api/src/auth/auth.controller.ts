import { All, Controller, Inject, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService, credentials } from "./auth.service";
import { json, databaseUnavailable } from "../response";
@Controller("api")
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}
  @All(["register", "login", "logout"])
  async handle(@Req() request: Request, @Res() response: Response) {
    let result: globalThis.Response;
    try { result = await this.process(request); } catch (error) { result = databaseUnavailable(error); }
    result.headers.forEach((value, name) => response.setHeader(name, value));
    response.status(result.status).end(await result.text());
  }
  private async process(request: Request) {
    if (request.method !== "POST") return json({error:"지원하지 않는 요청입니다."},405);
    const path = new URL(request.originalUrl, "http://localhost").pathname;
    if (path === "/api/logout") { await this.auth.logout(request.headers.authorization); return json({ok:true}); }
    if (!request.headers["content-type"]?.startsWith("application/json")) return json({error:"JSON 요청이 필요합니다."},400);
    request.setEncoding("utf8"); let body = "";
    for await (const chunk of request) { body += chunk.slice(0, Math.max(0, 4097-body.length)); }
    if (body.length > 4096) return json({error:"요청이 너무 큽니다."},413);
    let input; try { input = credentials(JSON.parse(body)); } catch { input = null; }
    if (!input) return json({error:"아이디는 3~32자, 비밀번호는 8~128자로 입력해 주세요."},400);
    const ip = request.headers["cf-connecting-ip"];
    if (!(await this.auth.limit("ip:" + (typeof ip === "string" ? ip : "local"), 60)) || !(await this.auth.limit("name:" + input.username.toLowerCase(), 12))) return json({error:"요청이 너무 많아요. 15분 후 다시 시도해 주세요."},429);
    const register = path === "/api/register";
    const session = register ? await this.auth.register(input.username,input.password) : await this.auth.login(input.username,input.password);
    return session ? json(session,register ? 201 : 200) : json({error:register ? "이미 사용 중인 아이디입니다." : "아이디 또는 비밀번호가 올바르지 않습니다."},register ? 409 : 401);
  }
}
