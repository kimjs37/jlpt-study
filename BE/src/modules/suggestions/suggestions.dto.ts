import type { Request } from "express";

const maxImageBytes = 5_000_000;
const maxRequestBytes = maxImageBytes + 32_768;
const invalidPost = "건의명(100자 이내)과 건의 내용(5,000자 이내)을 입력해 주세요.";
const invalidImage = "JPEG, PNG, WebP 이미지 1개를 첨부할 수 있어요.";
const imageTooLarge = "이미지는 5 MB 이하로 첨부해 주세요.";

export interface NewSuggestion {
  title: string;
  body: string;
  image: { type: string; bytes: ArrayBuffer } | null;
}

export class InvalidSuggestion extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function imageType(bytes: Buffer) {
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 33 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    bytes.readUInt32BE(8) === 13 && bytes.toString("ascii", 12, 16) === "IHDR") return "image/png";
  if (bytes.length >= 20 && bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP" && bytes.readUInt32LE(4) === bytes.length - 8 &&
    ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("ascii", 12, 16))) return "image/webp";
  return null;
}

export async function readSuggestion(request: Request): Promise<NewSuggestion> {
  const contentType = request.headers["content-type"];
  if (!contentType || !/^multipart\/form-data\s*;/i.test(contentType)) {
    throw new InvalidSuggestion("건의 등록 양식을 확인해 주세요.", 415);
  }

  const chunks: Buffer[] = [];
  let size = 0;
  // Drain the Worker HTTP stream while retaining only a bounded request body.
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= maxRequestBytes) chunks.push(chunk);
  }
  if (size > maxRequestBytes) throw new InvalidSuggestion(imageTooLarge, 413);
  let form: FormData;
  try {
    form = await new Request("https://suggestion.invalid", {
      method: "POST",
      headers: { "Content-Type": contentType },
      body: Buffer.concat(chunks, size),
    }).formData();
  } catch {
    throw new InvalidSuggestion("건의 등록 양식을 확인해 주세요.");
  }

  const title = form.get("title");
  const submittedBody = form.get("body");
  const body = typeof submittedBody === "string" ? submittedBody.replace(/\r\n/g, "\n") : submittedBody;
  if (typeof title !== "string" || !title.trim() || title.length > 100 ||
      typeof body !== "string" || !body.trim() || body.length > 5000 ||
      form.getAll("title").length !== 1 || form.getAll("body").length !== 1) {
    throw new InvalidSuggestion(invalidPost);
  }
  const files = form.getAll("image");
  if (files.length > 1 || [...form.keys()].some(key => !["title", "body", "image"].includes(key))) {
    throw new InvalidSuggestion(invalidImage);
  }
  const file = files[0];
  if (file === undefined) return { title: title.trim(), body: body.trim(), image: null };
  if (typeof file === "string" || !file.size) throw new InvalidSuggestion(invalidImage);
  if (file.size > maxImageBytes) throw new InvalidSuggestion(imageTooLarge, 413);
  const bytes = await file.arrayBuffer();
  const type = imageType(Buffer.from(bytes));
  if (!type || type !== file.type) throw new InvalidSuggestion(invalidImage);
  return { title: title.trim(), body: body.trim(), image: { type, bytes } };
}
