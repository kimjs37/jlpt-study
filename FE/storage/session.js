const key = "jlptpass.session";

/** @typedef {{token: string, username: string, expiresAt: number}} AuthSession */

/** @param {unknown} value @returns {value is AuthSession} */
export function isSession(value) {
  if (!value || typeof value !== "object") return false;
  const { token, username, expiresAt } = /** @type {Record<string, unknown>} */ (value);
  return typeof token === "string" && token.length > 0 && typeof username === "string" &&
    typeof expiresAt === "number" && Number.isFinite(expiresAt);
}

export function readSession() {
  try {
    const auth = JSON.parse(sessionStorage.getItem(key));
    if (isSession(auth) && auth.expiresAt > Date.now()) return auth;
    writeSession(null);
  } catch {
    writeSession(null);
  }
  return null;
}

/** @param {AuthSession | null} auth */
export function writeSession(auth) {
  try {
    if (!auth) {
      sessionStorage.removeItem(key);
      return;
    }
    const { token, username, expiresAt } = auth;
    sessionStorage.setItem(key, JSON.stringify({ token, username, expiresAt }));
  } catch {
    // The session can still be used in memory when browser storage is unavailable.
  }
}
