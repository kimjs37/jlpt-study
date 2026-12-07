import "reflect-metadata";
import { httpServerHandler } from "cloudflare:node";
import { env } from "cloudflare:workers";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../../app.module";
import { databaseUnavailable } from "../../common/http/response";

const port = 3000;
const app = await NestFactory.create(AppModule, { bodyParser: false, abortOnError: false });
app.getHttpAdapter().getInstance().disable("x-powered-by");
await app.listen(port);
const server = httpServerHandler({ port });
const existingRoutes = ["/api/progress", "/api/progress/daily", "/api/register", "/api/login", "/api/logout"];
const suggestionRoute = /^\/api\/suggestions(?:\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/image)?)?$/;

const vocabularyRoute = /^\/api\/vocabulary(?:\/(?:cards|summary|preferences|entries\/[a-z0-9-]{1,64}(?:\/(?:study|flags|history))?))?$/;

export default {
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (!existingRoutes.includes(path) && !suggestionRoute.test(path) && !vocabularyRoute.test(path)) return new Response("Not found", { status: 404 });
    const origin = request.headers.get("Origin");
    if (!origin || origin !== env.PAGE_ORIGIN) return new Response("Forbidden", { status: 403 });

    const cors = {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let response: Response;
    try {
      response = await server.fetch(request);
    } catch (error) {
      response = databaseUnavailable(error);
    }
    const headers = new Headers(response.headers);
    for (const [name, value] of Object.entries(cors)) headers.set(name, value);
    return new Response(response.body, { status: response.status, headers });
  },
};
