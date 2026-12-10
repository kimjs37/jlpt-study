import assert from "node:assert/strict";
import test from "node:test";
import { isSaveProgress } from "../BE/src/modules/progress/progress.dto.ts";
import { bank, loadQuestionBank, questionsById } from "../FE/data/question-bank/bank.js";
import { listeningQuotas } from "../FE/data/question-bank/listening.js";
import { batchInfo, changePosition, restoreProfile, reviewPool, submitAnswer } from "../FE/domain/study/model.js";

await loadQuestionBank();

const questionCounts = { N1: 160, N2: 142, N3: 142, N4: 150, N5: 146 };
const examCounts = { N1: 30, N2: 32, N3: 28, N4: 28, N5: 24 };
const clone = value => JSON.parse(JSON.stringify(value));

function assertGrouped(questions, checkBatchBoundary = false) {
  for (const [index, question] of questions.entries()) {
    const { sourceId, position, groupSize } = question.listening;
    if (!position) continue;
    assert.equal(questions[index - 1]?.listening.sourceId, sourceId);
    assert.equal(questions[index - 1].listening.position, position - 1);
    assert.ok(position < groupSize);
    if (checkBatchBoundary) assert.notEqual(index % 100, 0);
  }
}

test("all five listening levels have valid source media, options and types", () => {
  const media = /^https:\/\/raw\.githubusercontent\.com\/Ralphbupt\/japanese-grammar\/[a-f0-9]{40}\//;
  for (const [level, total] of Object.entries(questionCounts)) {
    const questions = bank.listening[level];
    assert.equal(questions.length, total);
    assert.deepEqual(new Set(questions.map(question => question.listening.kind)), new Set(Object.keys(listeningQuotas[level])));
    const sources = new Set(questions.map(question => question.listening.sourceId + ":" + question.listening.position));
    assert.equal(sources.size, total);
    for (const question of questions) {
      const { listening } = question;
      assert.match(listening.audio, media);
      assert.match(listening.audio, /\.mp3$/);
      assert.ok(question.a.length === 3 || question.a.length === 4);
      assert.ok(question.a[question.c]);
      assert.ok(listening.explanation);
      assert.equal(listening.wrong.length, question.a.length);
      assert.ok(listening.wrong.every((reason, index) => index === question.c || Boolean(reason)));
      if (listening.picture) assert.match(listening.picture.url, media);
      if (listening.optionImages) {
        assert.equal(listening.optionImages.length, question.a.length);
        for (const image of listening.optionImages) assert.match(image, media);
      }
    }
  }
});

test("listening preserves group order, records mistakes and advances through a partial final batch", () => {
  const level = "N1";
  let profile = changePosition(restoreProfile(null), "listening", level);
  const sequence = batchInfo(profile).batch.sequence;
  assertGrouped(sequence.map(index => bank.listening[level][index]), true);
  const seen = new Set();
  for (let index = 0; index < questionCounts[level]; index++) {
    const question = questionsById.get(profile.questionId);
    assert.equal(question.index, sequence[index]);
    assert.deepEqual(profile.order, [...question.a.keys()]);
    seen.add(question.id);
    const selected = index === 0 ? profile.order.find(i => i !== question.c) : question.c;
    profile = submitAnswer({ ...profile, selected }, question);
    assert.ok(isSaveProgress({ revision: index, state: profile, activity: "answer" }));
    if (index === 0) {
      const restored = restoreProfile(clone(profile));
      assert.equal(reviewPool(restored)[0].id, question.id);
      const review = changePosition(restored, "wrong", level);
      assert.equal(review.questionId, question.id);
      assert.deepEqual(review.order, [...question.a.keys()]);
      assert.equal(reviewPool(submitAnswer({ ...review, selected: question.c }, question)).length, 0);
    }
    profile = changePosition(restoreProfile(clone(profile)));
  }
  assert.equal(seen.size, questionCounts[level]);
  assert.equal(batchInfo(profile).batch.cycle, 2);
  assert.equal(batchInfo(profile).size, 100);
});

test("changing listening level draws from the current batch's unanswered questions", context => {
  let random = 0.75;
  context.mock.method(Math, "random", () => random);
  const sequence = [...bank.listening.N5.keys()];
  const original = changePosition(restoreProfile(null), "listening", "N3");
  original.batches["N5:listening"] = { sequence, cycle: 1, set: 0, done: 4 };

  let current = changePosition(original, "listening", "N5");
  assert.equal(current.questionId, "N5:listening:76");
  const first = questionsById.get(current.questionId);
  current = submitAnswer({ ...current, selected: first.c }, first);
  current = changePosition(current, "listening", "N3");
  random = 0.25;
  current = changePosition(current, "listening", "N5");

  assert.equal(current.questionId, "N5:listening:27");
  assert.equal(batchInfo(current).batch.done, 5);
  assert.deepEqual(batchInfo(current).batch.sequence.slice(0, 5), [0, 1, 2, 3, 76]);
  assert.deepEqual(batchInfo(current).batch.sequence.slice(100), sequence.slice(100));
  assert.equal(new Set(batchInfo(current).batch.sequence).size, sequence.length);
  assert.ok(isSaveProgress({ state: current, revision: 1, activity: "position" }));
  assert.equal(restoreProfile(clone(current)).questionId, current.questionId);
});

test("returning to a listening level finishes a recording already in progress", () => {
  const questions = bank.listening.N1;
  const first = questions.find(question => question.listening.groupSize > 1);
  const sequence = [first.index, first.index + 1, ...questions.map(question => question.index)
    .filter(index => index !== first.index && index !== first.index + 1)];
  const initial = restoreProfile({ level: "N1", view: "listening", tab: "listening",
    batches: { "N1:listening": { sequence, cycle: 1, set: 0, done: 0 } } });
  const answered = submitAnswer({ ...initial, selected: first.c }, first);
  const otherLevel = changePosition(answered, "listening", "N2");
  const returned = changePosition(otherLevel, "listening", "N1");

  assert.equal(returned.questionId, questions[first.index + 1].id);
  assert.deepEqual(batchInfo(returned).batch.sequence, sequence);
});

test("restoring or retrying listening uses source choice order for unanswered attempts", () => {
  const question = bank.listening.N5.find(item => !item.listening.spoken && !item.listening.optionImages);
  const order = [...question.a.keys()].reverse();
  const exam = changePosition(restoreProfile(null), "exam", "N5");
  const saved = { ...exam, questionId: question.id, order };
  assert.deepEqual(restoreProfile(saved).order, [...question.a.keys()]);
  const graded = restoreProfile({ ...saved, checked: true, selected: question.c });
  assert.deepEqual(graded.order, order);
  assert.deepEqual(changePosition(graded, "exam", "N5", "retry").order, [...question.a.keys()]);
});

test("each new mixed exam includes the listening quota and keeps recording groups contiguous", () => {
  for (const [level, count] of Object.entries(examCounts)) {
    let profile = changePosition(restoreProfile(null), "exam", level);
    for (let cycle = 0; cycle < 8; cycle++) {
      const { questions } = profile.exam;
      const listening = questions.slice(-count).map(id => questionsById.get(id));
      assert.ok(listening.every(question => question.type === "listening" && question.level === level));
      assert.equal(questions.filter(id => id.includes(":listening:")).length, count);
      assert.equal(new Set(questions).size, questions.length);
      assertGrouped(listening);
      assert.deepEqual(Object.fromEntries(Object.keys(listeningQuotas[level]).map(kind => [
        kind, listening.filter(question => question.listening.kind === kind).length,
      ])), listeningQuotas[level]);

      const position = questions.length - count;
      profile = restoreProfile({ ...clone(profile), exam: { ...profile.exam, position },
        questionId: questions[position], idx: position, order: [] });
      for (const question of listening) {
        assert.deepEqual(profile.order, [...question.a.keys()]);
        const selected = question.c;
        profile = submitAnswer({ ...profile, selected }, question);
        assert.equal(profile.exam.listeningAnswers[question.id].selected, selected);
        profile = changePosition(profile);
      }
      assert.equal(profile.exam.position, questions.length);
      profile = changePosition(profile, "exam", level, "restart");
    }
  }
});

test("all listening reasons reference Japanese material from the corresponding question", () => {
  const normalize = value => value.replace(/[\s。、！？「」『』・…,.!?]/g, "");
  for (const question of Object.values(bank.listening).flat()) {
    const { feedback, lines, scene } = question.listening;
    const material = [scene, ...lines.map(([, line]) => line), question.listening.question, ...question.a].map(normalize);
    assert.match(feedback.reason, /[가-힣]/, question.id);
    assert.ok(feedback.evidence.length > 0, question.id);
    for (const quote of feedback.evidence) {
      assert.ok(material.some(value => value.includes(normalize(quote))), question.id);
    }
  }
});

test("mixed exam restores all four section scores and the choices actually shown", () => {
  let profile = changePosition(restoreProfile(null), "exam", "N3");
  let expectedCorrect = 0;
  const shown = new Map();
  while (profile.questionId) {
    const question = questionsById.get(profile.questionId);
    const selected = profile.exam.position % 2 ? question.c : profile.order.find(index => index !== question.c);
    shown.set(question.id, { selected, order: [...profile.order] });
    expectedCorrect += Number(selected === question.c);
    profile = changePosition(submitAnswer({ ...profile, selected }, question));
  }
  const { exam } = restoreProfile(clone(profile));
  assert.equal(exam.correct, expectedCorrect);
  for (const [id, answer] of shown) {
    const record = questionsById.get(id).listening ? exam.listeningAnswers : exam.writtenAnswers;
    assert.deepEqual(record[id], answer);
  }
  assert.equal(Object.keys(exam.writtenAnswers).length + Object.keys(exam.listeningAnswers).length, exam.questions.length);
});
