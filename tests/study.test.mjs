import test from 'node:test';
import assert from 'node:assert/strict';
import { bank, loadQuestionBank, questionsById } from '../frontend/study/bank.js';
import { batchInfo, changePosition, restoreProfile, submitAnswer, reviewPool } from '../frontend/study/model.js';
import { choiceMeaning, choiceMeaningInfo } from '../frontend/study/meanings.js';
import { questionPrompt } from '../frontend/study/question-prompt.js';
await loadQuestionBank();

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
  for(const [part,groups] of Object.entries(bank)) for(const [level,qs] of Object.entries(groups)) {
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
test('every stored candidate has a Korean explanation', () => {
  let candidates = 0;
  for (const question of questionsById.values()) {
    for (const index of question.a.keys()) {
      const meaning = choiceMeaningInfo(question, index);
      const candidate = `${question.id} choice ${index + 1}`;
      assert.equal(meaning?.status, 'ko', candidate);
      assert.match(meaning.text, /[가-힣]/, candidate);
      candidates++;
    }
  }
  assert.equal(candidates, 40046);
});

test('contextual vocabulary glosses use the sense in the original sentence', () => {
  const opening = questionsById.get('N3:vocab:892');
  const dawn = questionsById.get('N3:vocab:948');
  assert.match(choiceMeaning(opening, opening.c), /정식 개장/);
  assert.match(choiceMeaning(dawn, dawn.c), /동이 트려 한다/);
});
