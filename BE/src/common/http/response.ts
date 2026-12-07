import type { Response as ExpressResponse } from "express";

export const json = (value: unknown, status = 200) => Response.json(value, {
  status,
  headers: { "Cache-Control": "no-store" },
});

export async function sendResponse(response: ExpressResponse, result: Response): Promise<void> {
  result.headers.forEach((value, name) => response.setHeader(name, value));
  response.status(result.status).end(Buffer.from(await result.arrayBuffer()));
}

export function databaseUnavailable(error: unknown) {
  console.error("Unable to access study progress", error);
  return json({ error: "학습 기록에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." }, 503);
}
