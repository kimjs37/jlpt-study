const levels = ["N5", "N4", "N3", "N2", "N1"];
const tabs = ["vocab", "grammar", "reading", "wrong"];
const modes = ["all", "new", "wrong"];

const count = (value: unknown, max = 1_000_000_000): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;

const validQuestionIds = (ids: unknown) => Array.isArray(ids) && ids.length <= 2000 &&
  ids.every(id => typeof id === "string" && /^N[1-5]:(vocab|grammar|reading):\d{1,4}$/.test(id));

export interface StudyState extends Record<string, unknown> {
  solved: number;
  correct: number;
  today: number;
  day: string;
  wrong: string[];
  solvedIds?: string[];
  level: string;
  tab: string;
  mode: string;
  idx: number;
  selected: number;
  checked: boolean;
}

export interface ProgressRecordDto {
  state: StudyState | null;
  revision: number;
}

export interface SaveProgressDto {
  state: StudyState;
  revision: number;
}

export interface ProgressRevisionDto {
  revision: number;
}

function validBatches(value: unknown): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 15 && entries.every(([key, raw]) => {
    if (!/^N[1-5]:(vocab|grammar|reading)$/.test(key) || !raw || typeof raw !== "object") return false;
    const { sequence, cycle, set, done } = raw as Record<string, unknown>;
    const total = key.endsWith(":vocab") ? 1000 : 500;
    return Array.isArray(sequence) && sequence.length === total && new Set(sequence).size === total && sequence.every(i => count(i, total - 1)) &&
      count(cycle) && cycle >= 1 && count(set, total / 100 - 1) && count(done, 100);
  });
}

export function isSaveProgress(value: unknown): value is SaveProgressDto {
  if (!value || typeof value !== "object") return false;
  const { revision, state } = value as Partial<SaveProgressDto>;
  return count(revision) && Boolean(state &&
    count(state.solved) && count(state.correct, state.solved) &&
    count(state.today, state.solved) && /^\d{4}-\d{2}-\d{2}$/.test(state.day) &&
    validQuestionIds(state.wrong) && validBatches(state.batches) &&
    (state.solvedIds === undefined || validQuestionIds(state.solvedIds)) &&
    levels.includes(state.level) && tabs.includes(state.tab) && modes.includes(state.mode) &&
    (state.idx === -1 || count(state.idx, 2000)) &&
    (state.selected === -1 || count(state.selected, 4)) &&
    typeof state.checked === "boolean" && (!state.checked || state.selected >= 0));
}
