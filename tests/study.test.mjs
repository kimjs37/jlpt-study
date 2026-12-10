import test from 'node:test';
import assert from 'node:assert/strict';
import { bank, loadQuestionBank, originalBank, questionsById } from '../FE/data/question-bank/bank.js';
import { batchInfo, changePosition, importLegacy, onCurrentDay, questionForProfile, resetStudyProgress, restoreProfile, submitAnswer, reviewPool, studyOverview } from '../FE/domain/study/model.js';
import { choiceMeaning, choiceMeaningInfo, plain } from '../FE/domain/study/meanings.js';
import { questionPrompt } from '../FE/domain/study/question-prompt.js';
import { isSaveProgress } from '../BE/src/modules/progress/progress.dto.ts';
await loadQuestionBank();

test('account level changes preserve separate quiz progress when persisted as a position change', () => {
  const n5 = changePosition(restoreProfile(null), "vocab", "N5");
  const question = questionsById.get(n5.questionId);
  const answered = submitAnswer({ ...n5, selected: question.c }, question);
  const changed = changePosition(answered, answered.view, "N1");
  assert.equal(changed.level, "N1");
  assert.equal(changed.solved, 1);
  assert.deepEqual(changed.batches["N5:vocab"], answered.batches["N5:vocab"]);
  assert.ok(isSaveProgress({ state: changed, revision: 1, activity: "position" }));

  const restored = restoreProfile(JSON.parse(JSON.stringify(changed)));
  assert.equal(restored.level, "N1");
  const resumed = changePosition(restored, restored.view, "N5");
  assert.equal(questionsById.get(resumed.questionId).index, answered.batches["N5:vocab"].sequence[1]);
  assert.equal(resumed.batches["N1:vocab"].done, 0);
});

test('progress rejects malformed bitsets and restores valid groups from older stored records', () => {
  const profile = restoreProfile(null);
  assert.ok(isSaveProgress({ revision: 1, state: profile }));
  const malformed = {
    ...profile, solved: 7, correct: 5,
    mistakes: { "N2:vocab": "not base64!", "N2:grammar": "AQ==" },
    rounds: { "N2:reading": {}, "N2:grammar": "AQ==" },
  };
  assert.equal(isSaveProgress({ revision: 1, state: malformed }), false);
  const restored = restoreProfile(malformed);
  assert.deepEqual(restored.mistakes, { "N2:grammar": "AQ==" });
  assert.deepEqual(restored.rounds, { "N2:grammar": "AQ==" });
  assert.equal(restored.solved, 7);
  assert.equal(studyOverview(restored).find(row => row.level === "N2").mistakes, 1);
  assert.ok(isSaveProgress({ revision: 1, state: restored }));

  const { rounds, mistakes, ...older } = profile;
  const legacy = { ...older, wrong: ["N2:grammar:0"], solvedIds: ["N2:grammar:0"] };
  assert.ok(isSaveProgress({ revision: 1, state: legacy }));
  assert.deepEqual(restoreProfile(legacy).mistakes, { "N2:grammar": "AQ==" });
});

test('kanji-reading choices share the full visible hiragana ending', () => {
  let matching = 0;
  for (const questions of Object.values(bank.vocab)) {
    for (const question of questions) {
      const word = plain(question.w);
      const ending = word.match(/[\p{Script=Hiragana}]+$/u)?.[0];
      if (!question.readingTest || !ending || !/\p{Script=Han}/u.test(word)) continue;
      assert.ok(question.a.length >= 4, question.id);
      assert.equal(new Set(question.a).size, question.a.length, question.id);
      assert.ok(question.a.every(choice => choice.endsWith(ending)), question.id);
      assert.equal(question.a[question.c], question.r, question.id);
      matching++;
    }
  }
  assert.equal(matching, 911);
});

test('saved graded reading keeps its original choices and a retry uses the new choices', () => {
  const question = questionsById.get('N5:vocab:474');
  const selected = question.legacyReadingChoices.findIndex((choice, index) => choice !== question.a[index]);
  const profile = changePosition(restoreProfile(null), 'vocab', 'N5');
  const batch = batchInfo(profile).batch;
  const sequence = [question.index, ...batch.sequence.filter(index => index !== question.index)];
  const saved = { ...profile, questionId: question.id, idx: question.index, order: [2, 0, 3, 1],
    selected, checked: true, solved: 1, today: 1,
    readingChoicesVersion: undefined, batches: { 'N5:vocab': { ...batch, sequence, done: 1 } } };
  const restored = restoreProfile(JSON.parse(JSON.stringify(saved)));
  const historical = questionForProfile(question, restored);
  assert.deepEqual(restored.order, saved.order);
  assert.equal(restored.selected, selected);
  assert.equal(historical.a[selected], question.legacyReadingChoices[selected]);
  assert.match(choiceMeaning(historical, selected), /올바른 읽기가 아님/);
  assert.equal(batchInfo(restored).batch.done, 1);

  const retry = changePosition(restored, 'vocab', 'N5', 'retry');
  assert.equal(questionForProfile(question, retry), question);
  assert.ok(retry.order.every(index => question.a[index].endsWith('い')));
  const graded = submitAnswer({ ...retry, selected }, question);
  const reloaded = restoreProfile(JSON.parse(JSON.stringify(graded)));
  assert.equal(questionForProfile(question, reloaded), question);
  assert.equal(batchInfo(reloaded).batch.done, 1);
  assert.equal(reloaded.correct, 0);
  assert.match(choiceMeaning(question, selected), /올바른 읽기가 아님/);

  const pending = restoreProfile({ ...saved, checked: false });
  assert.equal(pending.selected, -1);
  assert.equal(questionForProfile(question, pending), question);
});

test('introductory study and review use Korean instructions and preserve Japanese reading questions', () => {
  for (const level of ['N5', 'N4', 'N3']) {
    for (const part of ['vocab', 'grammar', 'reading']) {
      for (const question of bank[part][level]) {
        for (const view of [part, 'wrong']) {
          const prompt = questionPrompt(question, view);
          assert.equal(prompt.language, 'ko', question.id);
          assert.match(prompt.text, /[가-힣]/, question.id);
          assert.equal(prompt.japaneseQuestion, part === 'reading' ? question.q : undefined, question.id);
        }
        assert.equal(questionPrompt(question, 'exam').language, 'ja', question.id);
      }
    }
  }
  for (const level of ['N1', 'N2']) {
    const question = bank.grammar[level][0];
    assert.equal(questionPrompt(question, 'grammar').language, 'ja');
  }
  const reading = bank.vocab.N5.find(question => question.readingTest);
  const spelling = bank.vocab.N5.find(question => question.orthographyTest);
  assert.match(questionPrompt(reading, 'vocab').text, /올바른 읽기/);
  assert.ok(!questionPrompt(reading, 'vocab').text.includes(reading.r));
  assert.match(questionPrompt(spelling, 'vocab').text, /한자 표기/);
});
const answer = (p, wrong = false) => {
  const q = questionsById.get(p.questionId);
  assert.ok(q);
  assert.equal(p.order.length,4);
  assert.equal(new Set(p.order).size,4);
  assert.ok(p.order.includes(q.c));
  return submitAnswer({...p,selected:wrong?p.order.find(i=>i!==q.c):q.c},q);
};
test('10,000 original questions and 15 independent level/part permutations',()=>{
  let p=restoreProfile(null); let total=0;
  for(const [part,groups] of Object.entries(originalBank)) for(const [level,qs] of Object.entries(groups)) {
    total+=qs.length; assert.equal(qs.length,part==='vocab'?1000:500);
    p=changePosition(p,part,level); const b=batchInfo(p).batch;
    assert.equal(new Set(b.sequence).size,qs.length); assert.equal(b.done,0);
  }
  assert.equal(total,10000); assert.equal(Object.keys(p.batches).length,15);
  assert.ok(JSON.stringify(p).length < 70000);
});
test('100-question boundaries, no duplicate across full cycle, new random cycle',()=>{
  for(const part of ['vocab','grammar','reading']) {
    let p=changePosition(restoreProfile(null),part,'N2'); const total=bank[part].N2.length, ids=new Set(), positions=new Set();
    const sequence=[...batchInfo(p).batch.sequence];
    for(let i=0;i<total;i++){
      assert.ok(!ids.has(p.questionId));ids.add(p.questionId);
      positions.add(p.order.indexOf(questionsById.get(p.questionId).c));
      p=answer(p);assert.equal(batchInfo(p).batch.done,(i%100)+1);
      if(i%100===99){const restored=restoreProfile(JSON.parse(JSON.stringify(p)));assert.equal(restored.questionId,p.questionId);assert.equal(batchInfo(restored).batch.done,100);p=restored;}
      p=changePosition(p);
      if(i<total-1)assert.equal(batchInfo(p).batch.set,Math.floor((i+1)/100));
    }
    assert.equal(batchInfo(p).batch.cycle,2);assert.equal(batchInfo(p).batch.done,0);
    assert.notDeepEqual(batchInfo(p).batch.sequence,sequence);assert.equal(positions.size,4);
  }
});
test('retry does not advance a completed item; restore and tab change resume',()=>{
  let p=restoreProfile(null);const first=p.questionId;
  p=answer(p,true);assert.equal(batchInfo(p).batch.done,1);assert.equal(reviewPool(p).length,1);
  p=changePosition(p,p.view,p.level,'retry');assert.equal(p.questionId,first);
  p=answer(p);assert.equal(batchInfo(p).batch.done,1);
  p=changePosition(p);const next=p.questionId;
  p=restoreProfile(JSON.parse(JSON.stringify(p)));assert.equal(p.questionId,next);
  p=changePosition(p,'grammar','N1');p=answer(p);
  p=changePosition(p,'vocab','N2');assert.equal(p.questionId,next);assert.equal(batchInfo(p).batch.done,1);
  p=changePosition(p,'wrong','N2');assert.equal(p.questionId,first);p=answer(p);assert.equal(reviewPool(p).length,0);
  p=changePosition(p,'exam','N2');assert.ok(p.exam.questions.length);p=answer(p);p=changePosition(p);assert.equal(p.exam.position,1);
});
test('choice gloss display includes existing vocabulary and grammar; all reading choices',()=>{
  assert.ok(choiceMeaning(bank.vocab.N5[0],bank.vocab.N5[0].c));
  assert.equal(choiceMeaning(bank.grammar.N5[0],0),'목적어를 나타내는 조사');
  const missing=[];
  for(const qs of Object.values(bank.reading)) for(const q of qs) for(let i=0;i<q.a.length;i++) if(!choiceMeaning(q,i))missing.push(q.a[i]);
  assert.deepEqual([...new Set(missing)],[]);
});

test('Korean meanings follow original choice indexes regardless of display order',()=>{
  const q={type:'grammar',a:['一方だ','に関する','ように言う','たとたんに'],c:3};
  const expected=['계속 ~하기만 한다 (일방적인 변화)','~에 관한','~하도록 말하다','~하자마자'];
  for(const order of [[3,1,0,2],[1,2,3,0]])assert.deepEqual(order.map(i=>choiceMeaningInfo(q,i).text),order.map(i=>expected[i]));
  assert.deepEqual(choiceMeaningInfo({type:'vocab',a:['明日'],c:0},0).status,'ko');
  assert.match(choiceMeaningInfo({type:'vocab',a:['事実'],c:0},0).text,/사실/);
  assert.equal(choiceMeaningInfo({type:'grammar',a:['未知の検査用仮文字列'],c:0},0),null);
});
test('reading distractors are labeled without inventing a word definition',()=>{
  const q={type:'vocab',readingTest:true,w:'七日',r:'なのか',q:'なのか',a:['なのか','ななななか'],c:0};
  assert.match(choiceMeaningInfo(q,0).text,/7일/);
  assert.match(choiceMeaningInfo(q,1).text,/올바른 읽기가 아님/);
});
test('reading distractors name the tested word even when the option is another known reading',()=>{
  const question = questionsById.get('N5:vocab:458');
  const otherReading = question.a.indexOf('おちゃ');
  assert.deepEqual(choiceMeaningInfo(question, otherReading), {
    text: '해당 한자의 올바른 읽기가 아님 · 医者: いしゃ',
    status: 'ko',
  });
});
test('grammar answer fragments use the completed sentence for that question only',()=>{
  const question = questionsById.get('N5:grammar:157');
  assert.match(choiceMeaning(question, question.c), /시간이 없으니까 택시로 갑시다/);
  assert.ok(question.a.every((_, index) => index === question.c || !choiceMeaning(question, index)?.includes('택시로 갑시다')));
});
test('every written study candidate has a Korean explanation', () => {
  let candidates = 0;
  for (const question of questionsById.values()) {
    if (question.type === 'listening') continue;
    for (const index of question.a.keys()) {
      const meaning = choiceMeaningInfo(question, index);
      const candidate = `${question.id} choice ${index + 1}`;
      assert.equal(meaning?.status, 'ko', candidate);
      assert.match(meaning.text, /[가-힣]/, candidate);
      candidates++;
    }
  }
  assert.equal(candidates, 40045);
});

test('contextual vocabulary glosses use the sense in the original sentence', () => {
  const opening = questionsById.get('N3:vocab:892');
  const dawn = questionsById.get('N3:vocab:948');
  assert.match(choiceMeaning(opening, opening.c), /정식 개장/);
  assert.match(choiceMeaning(dawn, dawn.c), /동이 트려 한다/);
});

test('restoring the sentence composition question handles a retired fifth choice', () => {
  const profile = restoreProfile({
    view: 'wrong', level: 'N2', questionId: 'N2:grammar:5',
    checked: true, selected: 4, order: [4, 0, 1, 3],
  });
  const question = questionsById.get(profile.questionId);
  assert.match(questionPrompt(question, 'wrong').text, /★/);
  assert.deepEqual([...profile.order].sort(), [0, 1, 2, 3]);
  assert.equal(profile.selected, -1);
  assert.equal(profile.checked, true);
  assert.equal(question.a[question.c], 'ように');
});

test('reset clears account progress and restores the first question in the active level and category', () => {
  const first = changePosition(restoreProfile(null), 'grammar', 'N4');
  const question = questionsById.get(first.questionId);
  const solved = submitAnswer({ ...first, selected: first.order.find(choice => choice !== question.c) }, question);
  assert.equal(solved.solved, 1);
  assert.ok(Object.keys(solved.mistakes).length);

  const reset = resetStudyProgress(solved);
  assert.equal(reset.level, 'N4');
  assert.equal(reset.view, 'grammar');
  assert.equal(reset.solved, 0);
  assert.equal(reset.today, 0);
  assert.equal(reset.correct, 0);
  assert.equal(reset.streak, 0);
  assert.deepEqual(reset.rounds, {});
  assert.deepEqual(reset.mistakes, {});
  assert.deepEqual(Object.keys(reset.batches), ['N4:grammar']);
  const { batch } = batchInfo(reset);
  assert.equal(batch.done, 0);
  assert.equal(batch.set, 0);
  assert.equal(reset.idx, batch.sequence[0]);
  assert.equal(restoreProfile(JSON.parse(JSON.stringify(reset))).questionId, reset.questionId);
  assert.equal(resetStudyProgress({ ...solved, view: 'wrong' }).view, 'vocab');
});

test('overview keeps regular progress and active mistakes separate by level and category', () => {
  let profile = answer(changePosition(restoreProfile(null), 'grammar', 'N4'), true);
  profile = answer(changePosition(profile, 'vocab', 'N2'), true);
  profile = answer(changePosition(profile, 'exam', 'N1'));
  const [n4, n2, n1] = ['N4', 'N2', 'N1'].map(level => studyOverview(profile).find(row => row.level === level));
  assert.deepEqual([n4.completed, n4.total, n4.mistakes], [1, 2150, 1]);
  assert.deepEqual(n4.categories.map(item => [item.part, item.completed, item.mistakes]), [
    ['vocab', 0, 0], ['grammar', 1, 1], ['reading', 0, 0], ['listening', 0, 0],
  ]);
  assert.deepEqual([n2.completed, n2.mistakes], [1, 1]);
  assert.deepEqual([n1.completed, n1.mistakes], [0, 0]);
  const reviewed = answer(changePosition(profile, 'wrong', 'N4'));
  const updated = studyOverview(reviewed).find(row => row.level === 'N4');
  assert.deepEqual([updated.completed, updated.mistakes], [1, 0]);
});

test('overview highlights the highest mistake ratios, including ties and empty levels', () => {
  const profile = restoreProfile({ mistakes: {
    'N4:vocab': btoa('\x07'),
    'N4:grammar': btoa('\x03'),
    'N4:reading': btoa('\x03'),
    'N5:vocab': btoa('\x01'),
  } });
  const weak = level => studyOverview(profile).find(row => row.level === level)
    .categories.filter(category => category.isWeak).map(category => category.part);
  assert.deepEqual(weak('N4'), ['grammar', 'reading']);
  assert.deepEqual(weak('N5'), ['vocab']);
  assert.deepEqual(weak('N2'), []);
});

test('legacy import retains dated activity without attributing unknown dates to today', () => {
  const legacy = { solved: 11, correct: 8, wrong: [], today: 3 };
  const dated = importLegacy({ ...legacy, day: '2024-02-29' });
  assert.deepEqual([dated.day, dated.today, dated.solved, dated.correct], ['2024-02-29', 3, 11, 8]);
  assert.equal(onCurrentDay(dated).today, 0);
  assert.equal(importLegacy(legacy).today, 0);
  assert.equal(importLegacy({ ...legacy, day: '2024-02-30' }).today, 0);
});
