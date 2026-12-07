import type { Request } from "express";

export async function readJson(request: Request, limit: number, stripBom = false): Promise<
  { data: unknown } | { error: "too-large" | "invalid-json" }
> {
  request.setEncoding("utf8");
  let body = "";
  const retain = limit + (stripBom ? 2 : 1);
  // Drain the HTTP bridge's stream even after the retained prefix exceeds the limit.
  for await (const chunk of request) body += chunk.slice(0, retain - body.length);
  if (stripBom && body.startsWith("\uFEFF")) body = body.slice(1);
  if (body.length > limit) return { error: "too-large" };
  try {
    return { data: JSON.parse(body) as unknown };
  } catch {
    return { error: "invalid-json" };
  }
}
