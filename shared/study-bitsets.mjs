const groupPattern = /^N[1-5]:(vocab|grammar|reading|listening)$/;

/** @param {string} key @param {unknown} value */
export function isStudyBitset(key, value) {
  if (!groupPattern.test(key) || typeof value !== "string") return false;
  const maxBytes = key.endsWith(":vocab") ? 125 : 63;
  if (value.length > Math.ceil(maxBytes / 3) * 4) return false;
  try {
    return atob(value).length <= maxBytes;
  } catch {
    return false;
  }
}

/** @param {unknown} value */
export function isStudyBitMap(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) &&
    Object.entries(value).every(([key, encoded]) => isStudyBitset(key, encoded)));
}
