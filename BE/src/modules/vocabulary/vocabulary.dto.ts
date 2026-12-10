export const levels = ["N5", "N4", "N3", "N2", "N1"];
export const studyModes = ["list", "word", "reading", "meaning"];
const filters = ["all", "unlearned", "learning", "mastered", "bookmarked", "review", "due", "unmastered"];
export const idPattern = /^[a-z0-9-]{1,64}$/;
const eventIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function vocabularyQuery(query: Record<string, unknown>) {
  const { level, group, pos = "", q = "", filter = "all", page = "1" } = query;
  if (typeof level !== "string" || !levels.includes(level) ||
      (group !== undefined && (typeof group !== "string" || !/^(?:[1-9]|[12][0-9]|30)$/.test(group))) ||
      typeof pos !== "string" || !/^[a-z0-9-]{0,24}$/.test(pos) ||
      typeof q !== "string" || q.length > 100 ||
      typeof filter !== "string" || !filters.includes(filter) ||
      typeof page !== "string" || !/^[1-9][0-9]{0,2}$/.test(page)) return null;
  return { level, group: Number(group) || 0, pos, q: q.normalize("NFKC").trim(), filter, page: Number(page) };
}
export type VocabularyQuery = NonNullable<ReturnType<typeof vocabularyQuery>>;

export function studyInput(input: Record<string, unknown>) {
  const { eventId, mode, result } = input;
  if (typeof eventId !== "string" || !eventIdPattern.test(eventId) ||
      typeof mode !== "string" || !studyModes.includes(mode) ||
      (result !== "learning" && result !== "mastered")) return null;
  return { eventId, mode, result };
}
export type StudyInput = NonNullable<ReturnType<typeof studyInput>>;

export const preferenceColumns = { word: "show_word", reading: "show_reading", meaning: "show_meaning" } as const;
export const flagColumns = { bookmarked: "is_bookmarked", review: "is_review_required" } as const;

export function toggleInput<T extends Record<string, string>>(input: Record<string, unknown>, columns: T) {
  const { field, value } = input;
  if (typeof field !== "string" || !Object.hasOwn(columns, field) || typeof value !== "boolean") return null;
  return { column: columns[field] as T[keyof T], value: Number(value) };
}
