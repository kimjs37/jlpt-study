import { isStudyBitMap } from "../../../../shared/study-bitsets.mjs";

const levels = ["N5", "N4", "N3", "N2", "N1"];
const tabs = ["vocab", "grammar", "reading", "listening", "wrong"];
const modes = ["all", "new", "wrong"];
const activities = ["answer", "position", "import", "reset"] as const;

export function isStudyDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const count = (value: unknown, max = 1_000_000_000): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= max;

const validQuestionIds = (ids: unknown) => Array.isArray(ids) && ids.length <= 2000 &&
  ids.every(id => typeof id === "string" && /^N[1-5]:(vocab|grammar|reading|listening):\d{1,4}$/.test(id));

export interface StudyState extends Record<string, unknown> {
  solved: number;
  correct: number;
  today: number;
  day: string;
  wrong: string[];
  solvedIds?: string[];
  rounds?: Record<string, string>;
  mistakes?: Record<string, string>;
  level: string;
  tab: string;
  mode: string;
  idx: number;
  selected: number;
  checked: boolean;
}

export interface ProgressRecordDto {
  state: Record<string, unknown> | null;
  revision: number;
}

export interface SaveProgressDto {
  state: StudyState;
  revision: number;
  activity?: typeof activities[number];
}

export interface ProgressRevisionDto {
  revision: number;
}

export interface DailyStudyPageDto {
  days: { day: string; solved: number; correct: number | null }[];
  nextBefore: string | null;
}

function validBatches(value: unknown): boolean {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value);
  return entries.length <= 20 && entries.every(([key, raw]) => {
    if (!/^N[1-5]:(vocab|grammar|reading|listening)$/.test(key) || !raw || typeof raw !== "object") return false;
    const { sequence, cycle, set, done } = raw as Record<string, unknown>;
    if (!Array.isArray(sequence)) return false;
    const total = sequence.length;
    const validLength = key.endsWith(":listening") ? total > 0 && total <= 500 :
      total === (key.endsWith(":vocab") ? 1000 : 500);
    return validLength && new Set(sequence).size === total && sequence.every(i => count(i, total - 1)) &&
      count(cycle) && cycle >= 1 && count(set, Math.ceil(total / 100) - 1) &&
      count(done, Math.min(100, total - set * 100));
  });
}

export function isSaveProgress(value: unknown): value is SaveProgressDto {
  if (!value || typeof value !== "object") return false;
  const { revision, state, activity } = value as Partial<SaveProgressDto>;
  return count(revision) && Boolean(state &&
    (activity === undefined || activities.includes(activity)) &&
    (activity !== "answer" || (state.checked && state.today > 0)) &&
    (activity !== "reset" || state.solved === 0) &&
    count(state.solved) && count(state.correct, state.solved) &&
    count(state.today, state.solved) && isStudyDay(state.day) &&
    validQuestionIds(state.wrong) && validBatches(state.batches) &&
    (state.rounds === undefined || isStudyBitMap(state.rounds)) &&
    (state.mistakes === undefined || isStudyBitMap(state.mistakes)) &&
    (state.solvedIds === undefined || validQuestionIds(state.solvedIds)) &&
    levels.includes(state.level) && tabs.includes(state.tab) && modes.includes(state.mode) &&
    (state.idx === -1 || count(state.idx, 2000)) &&
    (state.selected === -1 || count(state.selected, 4)) &&
    typeof state.checked === "boolean" && (!state.checked || state.selected >= 0));
}
