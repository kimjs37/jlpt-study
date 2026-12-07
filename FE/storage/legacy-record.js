export function localLegacyRecord() {
  try { return JSON.parse(localStorage.getItem("jlptpass")); } catch { return null; }
}
