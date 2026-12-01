export async function requestApi(path, options = {}, token) {
  const configured = import.meta.env.VITE_JLPT_API_URL?.trim();
  const base = configured || (import.meta.env.DEV ? "http://localhost:8787" : "");
  if (!base) throw new Error("운영 API 주소가 설정되지 않았어요. 관리자에게 문의해 주세요.");
  const url = base.replace(/\/+$/, "").replace(/\/api\/progress$/, "") + "/api/" + path;
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response;
  try { response = await fetch(url, { ...options, headers }); }
  catch { throw new Error("학습기록 API에 연결하지 못했어요."); }
  let result; try { result = await response.json(); } catch { throw new Error("서버 응답을 확인해 주세요."); }
  if (!response.ok) { const error = new Error(result.error || "요청에 실패했어요."); error.status = response.status; throw error; }
  return result;
}
export const requestRecord = (token, options) => requestApi("progress", options, token);
export function localLegacyRecord() {
  try { return JSON.parse(localStorage.getItem("jlptpass")); } catch { return null; }
}
