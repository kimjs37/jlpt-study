export class ApiError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function jsonOptions(method, values) {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) };
}

export async function requestApi(path, { asBlob = false, ...options } = {}, token) {
  const base = process.env.PUBLIC_JLPT_API_URL?.trim();
  if (!base) throw new Error("운영 API 주소가 설정되지 않았어요. 관리자에게 문의해 주세요.");
  const url = base.replace(/\/+$/, "").replace(/\/api\/progress$/, "") + "/api/" + path;
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response;
  try { response = await fetch(url, { ...options, headers }); }
  catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error("서버에 연결하지 못했어요.");
  }
  if (response.ok && asBlob) return response.blob();
  let result;
  try {
    result = await response.json();
  } catch (error) {
    if (options.signal?.aborted) throw error;
    if (response.ok) throw new Error("서버 응답을 확인해 주세요.");
  }
  if (!response.ok) {
    const message = typeof result?.error === "string" && result.error ? result.error : "요청에 실패했어요.";
    throw new ApiError(response.status, message);
  }
  return result;
}
export const requestRecord = (token, options) => requestApi("progress", options, token);
