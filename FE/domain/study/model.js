import { listeningQuotas } from "../../data/question-bank/listening.js";
import { bank, levels, originalBank, parts, questionsById, quotas } from "../../data/question-bank/bank.js";
import { isStudyBitMap, isStudyBitset } from "../../../shared/study-bitsets.mjs";

const studyDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
});
const studyDate = () => studyDateFormat.format(new Date());

function previousDay(day) {
  return new Date(Date.parse(day) - 86400000).toISOString().slice(0, 10);
}

const initialState = () => ({
  level: "N2", tab: "vocab", mode: "new", view: "vocab", idx: -1, selected: -1, checked: false,
  today: 0, day: studyDate(), solved: 0, correct: 0, wrong: [], solvedIds: [],
  rounds: {}, mistakes: {}, lastStudyDay: "", streak: 0, accuracyBase: [0, 0],
  questionId: null, order: [], exam: null, batches: {},
});
function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [result[i], result[swap]] = [result[swap], result[i]];
  }
  return result;
}

const group = question => question.level + ":" + question.type;

function readBits(records, key) {
  return Uint8Array.from(atob(records[key] || ""), character => character.charCodeAt(0));
}

function hasBit(bits, index) {
  return Boolean(bits[index >> 3] & (1 << (index & 7)));
}

function mark(records, question, enabled = true) {
  const key = group(question);
  const previous = readBits(records, key);
  const position = question.index >> 3;
  const bytes = new Uint8Array(Math.max(previous.length, position + 1));
  bytes.set(previous);
  const mask = 1 << (question.index & 7);
  bytes[position] = enabled ? bytes[position] | mask : bytes[position] & ~mask;
  return { ...records, [key]: btoa(String.fromCharCode(...bytes)) };
}

function migrateIds(ids) {
  return ids.reduce((records, id) => {
    const question = questionsById.get(id);
    return question ? mark(records, question) : records;
  }, {});
}

function restoreBitMap(saved, legacyIds) {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
    return migrateIds(Array.isArray(legacyIds) ? legacyIds : []);
  }
  return isStudyBitMap(saved) ? saved :
    Object.fromEntries(Object.entries(saved).filter(([key, value]) => isStudyBitset(key, value)));
}

function reviewPool(profile) {
  return parts.flatMap(part => {
    const bits = readBits(profile.mistakes, profile.level + ":" + part);
    return bank[part][profile.level].filter(question => hasBit(bits, question.index));
  });
}

function countMistakes(mistakes, level, part) {
  const bits = readBits(mistakes, level + ":" + part);
  const length = Math.min(bits.length * 8, bank[part][level].length);
  let total = 0;
  for (let index = 0; index < length; index++) total += Number(hasBit(bits, index));
  return total;
}

function studyOverview(profile) {
  return levels.map(level => {
    const categories = parts.map(part => {
      const batch = profile.batches[level + ":" + part];
      return {
        part, cycle: batch?.cycle ?? 1, completed: (batch?.set ?? 0) * BATCH_SIZE + (batch?.done ?? 0),
        total: bank[part][level].length, mistakes: countMistakes(profile.mistakes, level, part),
      };
    });
    const mostMistakes = categories.reduce((highest, category) =>
      category.mistakes * highest.total > highest.mistakes * category.total ? category : highest);
    const row = { level, categories, completed: 0, total: 0, mistakes: 0 };
    for (const category of categories) {
      category.isWeak = category.mistakes > 0 &&
        category.mistakes * mostMistakes.total === mostMistakes.mistakes * category.total;
      row.completed += category.completed;
      row.total += category.total;
      row.mistakes += category.mistakes;
    }
    return row;
  });
}

function accuracyLabel(solved, correct) {
  return solved ? Math.round(correct / solved * 100) + "%" : "–";
}

function studySummary(current) {
  return {
    mistakeCount: parts.reduce((count, part) => count + countMistakes(current.mistakes, current.level, part), 0),
    accuracy: accuracyLabel(current.solved - current.accuracyBase[0], current.correct - current.accuracyBase[1]),
    streak: [current.day, previousDay(current.day)].includes(current.lastStudyDay) ? current.streak : 0,
  };
}

function drawUnsolved(profile, part, count) {
  const questions = bank[part][profile.level];
  const key = profile.level + ":" + part;
  let bits = readBits(profile.rounds, key);
  const picked = [];
  while (picked.length < count) {
    const pickedIds = new Set(picked.map(question => question.id));
    let available = questions.filter(question => !pickedIds.has(question.id) && !hasBit(bits, question.index));
    if (!available.length) {
      profile.rounds = { ...profile.rounds, [key]: "" };
      bits = new Uint8Array();
      available = questions.filter(question => !pickedIds.has(question.id));
    }
    picked.push(...shuffled(available).slice(0, count - picked.length));
  }
  return picked;
}

// Each level/part has its own shuffled cycle, split into consecutive 100-question sets.
const BATCH_SIZE = 100;
function batchInfo({ batches, view, level }) {
  const batch = batches?.[level + ":" + view];
  const total = bank[view]?.[level]?.length || 0;
  const size = Math.min(BATCH_SIZE, total - (batch?.set ?? 0) * BATCH_SIZE);
  return { batch, size, sets: Math.ceil(total / BATCH_SIZE) };
}
// Source items sharing a recording are consecutive and retain their original order.
function listeningGroups(questions) {
  return questions.flatMap((question, index) => question.listening.position === 0
    ? [questions.slice(index, index + question.listening.groupSize)] : []);
}

function batchSequence(questions, listening) {
  if (!listening) return shuffled(questions.map(question => question.index));

  const groups = shuffled(listeningGroups(questions));
  const indices = [];
  for (let i = 0; i < groups.length; i++) {
    const room = BATCH_SIZE - indices.length % BATCH_SIZE;
    if (groups[i].length > room) {
      // The bank has enough standalone questions to fill a boundary without splitting a recording.
      const next = groups.findIndex((group, index) => index > i && group.length <= room);
      if (next >= 0) {
        [groups[i], groups[next]] = [groups[next], groups[i]];
      } else {
        const previous = indices.findLastIndex(index => questions[index].listening.groupSize === 1);
        const [standalone] = indices.splice(previous, 1);
        groups.splice(i + 1, 0, [questions[standalone]]);
      }
    }
    indices.push(...groups[i].map(question => question.index));
  }
  return indices;
}

function drawListening(profile) {
  const level = profile.level;
  const key = level + ":listening";
  const groups = listeningGroups(bank.listening[level]);
  const bits = readBits(profile.rounds, key);
  return Object.entries(listeningQuotas[level]).flatMap(([kind, quota]) => {
    const matching = shuffled(groups.filter(([first]) => first.listening.kind === kind));
    const fresh = matching.filter(group => group.every(question => !hasBit(bits, question.index)));
    const used = matching.filter(group => !fresh.includes(group));
    const picked = [];
    for (const group of [...fresh, ...used]) {
      if (picked.length === quota) break;
      if (picked.length + group.length <= quota) picked.push(...group);
    }
    if (picked.some(question => hasBit(bits, question.index))) {
      profile.rounds = matching.flat().reduce((rounds, question) => mark(rounds, question, false), profile.rounds);
    }
    return picked;
  });
}

function validBatch(batch, total) {
  return batch && Array.isArray(batch.sequence) && batch.sequence.length === total &&
    new Set(batch.sequence).size === total && batch.sequence.every(i => Number.isInteger(i) && i >= 0 && i < total) &&
    Number.isSafeInteger(batch.cycle) && batch.cycle >= 1 && Number.isInteger(batch.set) && batch.set >= 0 && batch.set < Math.ceil(total / BATCH_SIZE) &&
    Number.isInteger(batch.done) && batch.done >= 0 && batch.done <= Math.min(BATCH_SIZE, total - batch.set * BATCH_SIZE);
}
function prepareBatch(profile, advance = false) {
  const key = profile.level + ":" + profile.view;
  const questions = bank[profile.view][profile.level];
  let batch = profile.batches?.[key];
  const fresh = cycle => ({ sequence: batchSequence(questions, profile.view === "listening"), cycle, set: 0, done: 0 });
  if (!validBatch(batch, questions.length)) batch = fresh(1);
  const length = Math.min(BATCH_SIZE, questions.length - batch.set * BATCH_SIZE);
  if (advance && batch.done === length) {
    batch = (batch.set + 1) * BATCH_SIZE >= questions.length ? fresh(batch.cycle + 1) : { ...batch, set: batch.set + 1, done: 0 };
  }
  profile.batches = { ...profile.batches, [key]: batch };
  return batch;
}
function drawRemainingListening(batch, questions, size) {
  const start = batch.set * BATCH_SIZE + batch.done;
  const end = batch.set * BATCH_SIZE + size;
  if (questions[batch.sequence[start]].listening.position > 0) return batch;

  const groups = listeningGroups(batch.sequence.slice(start, end).map(index => questions[index]));
  if (groups.length < 2) return batch;

  const [picked] = groups.splice(Math.floor(Math.random() * groups.length), 1);
  const remaining = [picked, ...groups].flatMap(items => items.map(question => question.index));
  return { ...batch, sequence: [...batch.sequence.slice(0, start), ...remaining, ...batch.sequence.slice(end)] };
}

function setBatchQuestion(profile, advance = false, randomize = false) {
  let batch = prepareBatch(profile, advance);
  const { size } = batchInfo(profile);
  if (randomize) {
    batch = drawRemainingListening(batch, bank.listening[profile.level], size);
    profile.batches = { ...profile.batches, [profile.level + ":listening"]: batch };
  }
  const index = batch.sequence[batch.set * BATCH_SIZE + Math.min(batch.done, size - 1)];
  setQuestion(profile, bank[profile.view][profile.level][index]);
}

function choiceOrder(question, requiredChoice = -1) {
  if (!question) return [];
  const indices = question.a.map((_, index) => index);
  if (question.listening) return indices;
  const distractors = shuffled(indices.filter(index => index !== question.c));
  if (requiredChoice !== -1 && requiredChoice !== question.c) {
    return shuffled([question.c, requiredChoice, ...distractors.filter(index => index !== requiredChoice).slice(0, 2)]);
  }
  return shuffled([question.c, ...distractors.slice(0, 3)]);
}

function setQuestion(profile, question, index = question?.index ?? -1) {
  profile.questionId = question?.id ?? null;
  profile.idx = index;
  profile.selected = -1;
  profile.checked = false;
  profile.order = choiceOrder(question);
  profile.readingChoicesVersion = question?.legacyReadingChoices ? 1 : undefined;
}

function questionForProfile(question, profile) {
  if (question?.legacyReadingChoices && profile.checked && profile.readingChoicesVersion !== 1) {
    return { ...question, a: question.legacyReadingChoices };
  }
  return question;
}

function startExam(profile) {
  const written = Object.keys(originalBank).flatMap((part, index) =>
    drawUnsolved(profile, part, quotas[profile.level][index]));
  profile.exam = { questions: [...written, ...drawListening(profile)].map(question => question.id),
    position: 0, correct: 0 };
  setQuestion(profile, questionsById.get(profile.exam.questions[0]), 0);
}

function onCurrentDay(saved) {
  const day = studyDate();
  return saved.day === day ? saved : { ...saved, day, today: 0 };
}

function restoreProfile(saved) {
  const profile = onCurrentDay({ ...initialState(), ...saved });
  profile.view = saved?.view || profile.tab;
  profile.rounds = restoreBitMap(saved?.rounds, saved?.solvedIds);
  profile.mistakes = restoreBitMap(saved?.mistakes, saved?.wrong);
  if (!saved?.lastStudyDay && saved?.today > 0) {
    profile.lastStudyDay = saved.day;
    profile.streak = 1;
  }

  if (!profile.batches || typeof profile.batches !== "object") profile.batches = {};
  if (parts.includes(profile.view)) {
    const old = profile.batches[profile.level + ":" + profile.view];
    const batch = prepareBatch(profile);
    const expected = batch.done < batchInfo(profile).size ? batch.sequence[batch.set * BATCH_SIZE + batch.done] : undefined;
    const last = batch.sequence[batch.set * BATCH_SIZE + batch.done - 1];
    const current = questionsById.get(profile.questionId);
    if (old !== batch || !current || current.type !== profile.view || current.level !== profile.level ||
        (current.index !== expected && !(batch.done > 0 && current.index === last))) {
      setBatchQuestion(profile, true);
    }
  }
  let question = questionsById.get(profile.questionId);
  if (!question && !saved?.view && profile.idx >= 0) {
    question = profile.tab === "wrong"
      ? questionsById.get(saved.wrong?.filter(id => id.startsWith(profile.level + ":"))[profile.idx])
      : bank[profile.tab]?.[profile.level]?.[profile.idx];
  }
  if (question) {
    profile.questionId = question.id;
    if (question.legacyReadingChoices && !profile.checked) {
      if (profile.readingChoicesVersion !== 1 &&
          question.legacyReadingChoices[profile.selected] !== question.a[profile.selected]) {
        profile.selected = -1;
      }
      profile.readingChoicesVersion = 1;
    }
    const choiceCount = Math.min(4, question.a.length);
    const validOrder = Array.isArray(profile.order) && profile.order.length === choiceCount &&
      new Set(profile.order).size === choiceCount && profile.order.includes(question.c) &&
      (!question.listening || profile.checked ||
        profile.order.every((index, position) => index === position)) &&
      profile.order.every(index => Number.isInteger(index) && index >= 0 && index < question.a.length);
    if (profile.selected >= question.a.length) profile.selected = -1;
    if (!validOrder) profile.order = choiceOrder(question, profile.checked ? profile.selected : -1);
  } else if (profile.view === "wrong") {
    setQuestion(profile, shuffled(reviewPool(profile))[0], 0);
  } else if (profile.view !== "exam") {
    setBatchQuestion(profile, true);
  }
  return profile;
}

function importLegacy(record) {
  if (!record || !Number.isSafeInteger(record.solved) ||
      !Number.isSafeInteger(record.correct) || !Array.isArray(record.wrong) ||
      record.correct < 0 || record.solved < record.correct || record.solved > 1_000_000_000) {
    return null;
  }

  const wrong = new Set();
  for (const original of record.wrong) {
    if (!original || !levels.includes(original.level) ||
        !["vocab", "grammar", "reading"].includes(original.type)) continue;
    const question = (bank[original.type]?.[original.level] || []).find(candidate => {
      if (candidate.type === "grammar") return stripReading(candidate.s) === original.s;
      if (candidate.type === "reading") return stripReading(candidate.text) === original.text && stripReading(candidate.q) === original.q;
      return candidate.w === original.w && candidate.q === original.q;
    });
    if (question) wrong.add(question.id);
  }
  const initial = initialState();
  const parsedDay = typeof record.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(record.day) ? Date.parse(record.day) : NaN;
  const dated = Number.isFinite(parsedDay) && new Date(parsedDay).toISOString().slice(0, 10) === record.day && record.day <= initial.day;
  const day = dated ? record.day : initial.day;
  const today = dated && Number.isSafeInteger(record.today) && record.today >= 0 && record.today <= record.solved ? record.today : 0;
  const profile = restoreProfile({
    ...initial, day, today, solved: record.solved, correct: record.correct,
    mistakes: migrateIds([...wrong]), rounds: migrateIds([...wrong]),
  });
  return { ...profile, day, today };
}

function changePosition(state, view = state.view, level = state.level, action = "next") {
  const next = { ...onCurrentDay(state), level, view,
    tab: view === "exam" ? "vocab" : view, mode: view === "wrong" ? "wrong" : "new" };
  const previous = questionsById.get(state.questionId);

  if (action === "retry" && previous) {
    setQuestion(next, previous, state.idx);
  } else if (view === "exam") {
    if (level !== state.level || view !== state.view || !state.exam || action === "restart") {
      startExam(next);
    } else {
      const position = state.exam.position + 1;
      next.exam = { ...state.exam, position };
      setQuestion(next, questionsById.get(next.exam.questions[position]), position);
    }
  } else if (view === "wrong") {
    const pool = reviewPool(next);
    const available = pool.length > 1 ? pool.filter(question => question.id !== previous?.id) : pool;
    setQuestion(next, shuffled(available)[0], 0);
  } else {
    setBatchQuestion(next, true, view === "listening" && level !== state.level);
  }
  return next;
}

function submitAnswer(state, question) {
  if (!question || question.id !== state.questionId || state.selected < 0 || !state.order.includes(state.selected) || state.checked) return null;
  const current = onCurrentDay(state);
  const isCorrect = current.selected === question.c;
  const streak = current.lastStudyDay === current.day ? current.streak :
    (current.lastStudyDay === previousDay(current.day) ? current.streak + 1 : 1);
  const answerKey = question.listening ? "listeningAnswers" : "writtenAnswers";
  const exam = current.view === "exam" ? {
    ...current.exam,
    correct: current.exam.correct + Number(isCorrect),
    [answerKey]: { ...current.exam[answerKey], [question.id]: { selected: current.selected, order: current.order } },
  } : current.exam;
  let batches = current.batches;
  if (parts.includes(current.view)) {
    const key = current.level + ":" + current.view;
    const batch = batches[key];
    if (batch && batch.done < batchInfo(current).size && batch.sequence[batch.set * BATCH_SIZE + batch.done] === question.index && question.level === current.level && question.type === current.view) {
      batches = { ...batches, [key]: { ...batch, done: batch.done + 1 } };
    }
  }
  return {
    ...current, batches, checked: true, today: current.today + 1, solved: current.solved + 1,
    correct: current.correct + Number(isCorrect), lastStudyDay: current.day, streak, exam,
    rounds: current.view === "wrong" ? current.rounds : mark(current.rounds, question),
    mistakes: isCorrect && current.view !== "wrong" ? current.mistakes : mark(current.mistakes, question, !isCorrect),
  };
}

function stripReading(text) {
  return text.replace(/\{([^{}|]+)\|[^{}]+\}/g, "$1");
}

function resetStudyProgress(profile) {
  const view = parts.includes(profile.view) ? profile.view : "vocab";
  return restoreProfile({ ...initialState(), level: profile.level, view, tab: view });
}

export { accuracyLabel, resetStudyProgress, batchInfo, changePosition, importLegacy, onCurrentDay, questionForProfile, restoreProfile, reviewPool, studyOverview, studySummary, submitAnswer };
