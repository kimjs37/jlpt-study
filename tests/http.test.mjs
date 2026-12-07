import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import { readJson } from "../BE/src/common/http/request.ts";
import { json, sendResponse } from "../BE/src/common/http/response.ts";
import { ApiError, requestApi } from "../FE/api/records.js";
import { createAccountRequests } from "../FE/api/account-requests.js";

test("API errors preserve HTTP status even when the server responds with plain text", async context => {
  const previous = process.env.PUBLIC_JLPT_API_URL;
  process.env.PUBLIC_JLPT_API_URL = "https://example.test/api/progress/";
  context.after(() => {
    if (previous === undefined) delete process.env.PUBLIC_JLPT_API_URL;
    else process.env.PUBLIC_JLPT_API_URL = previous;
  });
  let reply = () => new Response("Expired", { status: 401 });
  context.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://example.test/api/suggestions/item");
    assert.equal(options.headers.get("Authorization"), "Bearer session-token");
    return reply(options);
  });
  const expired = [];
  const requests = createAccountRequests("suggestions", "session-token", token => expired.push(token));
  await assert.rejects(requests.read("/item"), { name: "ApiError", status: 401 });
  assert.deepEqual(expired, ["session-token"]);
  reply = () => Response.json({ error: "다시 시도해 주세요." }, { status: 503 });
  await assert.rejects(requests.read("/item"), error =>
    error instanceof ApiError && error.status === 503 && error.message === "다시 시도해 주세요.");
  reply = () => new Response(Uint8Array.of(0, 255), { headers: { "Content-Type": "image/png" } });
  const image = await requests.request("/item", { asBlob: true });
  assert.equal(image.type, "image/png");
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), Uint8Array.of(0, 255));
  reply = () => new Response('{"id":1}');
  assert.deepEqual(await requests.read("/item"), { id: 1 });
  delete process.env.PUBLIC_JLPT_API_URL;
  await assert.rejects(requestApi("progress"), /API 주소가 설정되지 않았어요/);
});

test("bounded JSON reading drains oversized input and preserves per-route BOM policy", async () => {
  const input = limit => readJson(Readable.from(["\uFEFF", '{"ok":true}']), limit, true);
  assert.deepEqual(await input(11), { data: { ok: true } });
  assert.deepEqual(await input(10), { error: "too-large" });
  assert.deepEqual(await readJson(Readable.from(['\uFEFF{}']), 3), { error: "invalid-json" });
  let drained = false;
  const stream = Readable.from((async function* () {
    yield "123456";
    yield "789";
    drained = true;
  })());
  assert.deepEqual(await readJson(stream, 3), { error: "too-large" });
  assert.ok(drained);
});

test("HTTP response adapter preserves status, headers and binary bytes", async () => {
  const headers = new Headers();
  let status;
  let body;
  const response = {
    setHeader: (name, value) => headers.set(name, value),
    status(code) { status = code; return this; },
    end(value) { body = value; },
  };
  await sendResponse(response, json({ error: "로그인이 필요합니다." }, 401));
  assert.equal(status, 401);
  assert.equal(headers.get("cache-control"), "no-store");
  assert.deepEqual(JSON.parse(body.toString("utf8")), { error: "로그인이 필요합니다." });
  await sendResponse(response, new Response(Uint8Array.of(0, 128, 255), {
    headers: { "Content-Type": "image/png" },
  }));
  assert.equal(status, 200);
  assert.equal(headers.get("content-type"), "image/png");
  assert.deepEqual(body, Buffer.from([0, 128, 255]));
});
