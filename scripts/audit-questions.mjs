import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { questionsById, loadQuestionBank } from '../FE/data/question-bank/bank.js';
import { auditLocalRules } from './audit-local-rules.mjs';
import { loadDictionary, reviewDictionaryReading } from './review-dictionary.mjs';
import { reviewReadingVariant } from './review-reading-variants.mjs';
import { reviewReading } from './review-reading.mjs';
import { choiceMeaning } from '../FE/domain/study/meanings.js';
import { questionPrompt } from '../FE/domain/study/question-prompt.js';

await loadQuestionBank();

const ruby = /\{([^{}|]+)\|([^{}|]+)\}/g;
const underline = /\[\[([^\[\]]+)\]\]/g;
const surface = text => text.replace(ruby, '$1').replace(underline, '$1');
const normalize = text => surface(text).normalize('NFKC').trim().replace(/\s+/g, ' ');
const kana = text => text.normalize('NFKC').replace(/[ァ-ヶ]/g, char =>
  String.fromCharCode(char.charCodeAt(0) - 0x60));
const argumentsList = process.argv.slice(2);
const requireComplete = argumentsList.includes('--require-complete');
const completionLevel = argumentsList.find(argument => argument.startsWith('--level='))?.slice('--level='.length);
if (completionLevel !== undefined && !/^N[1-5]$/.test(completionLevel)) throw new Error('Invalid completion level');
const dictionary = loadDictionary(argumentsList.find(argument => !argument.startsWith('--')), kana);
const references = {
  jlpt: 'https://www.jlpt.jp/e/samples/forlearners.html',
  jmdict: 'https://www.edrdg.org/jmdict/j_jmdict.html',
  grammar: 'https://www.kyozai.jpf.go.jp/kyozai/grammar/text/kanalist/ja/render.do',
};

const reviewed = {
  'N3:grammar:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '時間さえなかった는 바빠서 점심을 먹을 시간조차 없었다는 뜻이다. ほど에는 비교할 기준이 없고, かしら·ながら·ずつ는 이 명사와 부정을 해당 뜻으로 연결하지 못한다.',
  },
  'N3:grammar:1': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '機械を使うようにしてください는 설명서를 읽은 뒤 사용하도록 요청한다. そう·ため·くらい·もの는 이 자리에서 그 요청을 구성하지 못한다.',
  },
  'N1:grammar:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '論理的であるものの는 겉보기에 논리적이라는 평가와 전제의 오류를 대조한다. 나머지 네 보기는 선후·준거·범위·비교를 나타내며 앞 표현에 직접 연결해 해당 역접을 만들지 못한다.',
  },
  'N5:grammar:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '飲む의 직접 목적어인 コーヒー는 を로 표시한다. 주어를 표시하는 が, 도구나 장소를 나타내는 で, 방향이나 도착점을 나타내는 へ·に는 여기서 목적어를 나타내지 못한다.',
    source: 'https://www.kyozai.jpf.go.jp/kyozai/material/BTS00005/en/render.do',
  },
  'N5:grammar:1': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '日曜日に는 영화를 본 시점을 표시한다. を·が·で·へ는 이 문장에서 일요일이라는 시점을 표시할 수 없다.',
    source: 'https://www.kyozai.jpf.go.jp/kyozai/material/BTS00005/en/render.do',
  },
  'N2:grammar:4': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '事実を確認しないまま行われた는 사실을 확인하지 않은 상태에서 이루어졌다는 뜻이다. うえで는 이 뜻과 접속이 맞지 않는다. ばかり·ところ에는 추가 접속 요소가 필요하며, 限り는 뒤의 과거 사실과 조건 관계가 성립하지 않는다.',
  },
  'N1:grammar:1': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '関係者の協力なしには不可能だろう는 협력 없이는 불가능하다는 뜻이다. に先立ち는 선후 관계, を皮切りに는 이후의 전개, に即して는 준거, と相まって는 결합을 나타내므로 협력이 필요조건이라는 구문에 맞지 않는다.',
  },
  'N4:reading:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'valid', 'invalid', 'invalid', 'invalid'],
    evidence: '仕事は忙しいですが、毎日いろいろなことを学べるので楽しい. 난이도·급여·퇴사 의사·이전 일의 여유는 제시되지 않는다.',
  },
  'N3:reading:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'valid', 'invalid', 'invalid'],
    evidence: '人々が集まる場所としての役割も期待されている. 권수 감소·청년 한정·영업 단축·업무 금지는 지문에 없다.',
  },
  'N2:reading:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'invalid', 'valid', 'invalid'],
    evidence: '目的を理解し、状況に応じて適切に活用できて初めて、その効果が十分に発揮される. 도입 속도와 가격은 언급되지 않고 도입만으로 해결되거나 기술이 효율과 무관하다는 주장도 지문과 어긋난다.',
  },
  'N2:reading:1': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'valid', 'invalid', 'invalid'],
    evidence: '意見を分析し、実行できるものから具体的な対策を取り、その結果を社員に知らせる. 수정된 세 번째 보기는 분석·대책 실행·결과 전달을 모두 담는다.',
  },
  'N2:reading:2': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'valid', 'invalid', 'invalid'],
    evidence: '実物を手に取って確認できないという弱点もある. 자유 반품은 언급되지 않고, 실제 매장 이용·채널 병행·구매 방법의 다양화는 다른 보기와 어긋난다.',
  },
  'N1:reading:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'valid', 'invalid', 'invalid'],
    evidence: '何を選び、何を捨てるかという判断力が問われている. 모두 기억하기·빠르게 검색하기·전문지식 피하기·전달하지 않기는 핵심이 아니다.',
  },
  'N2:grammar:2': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'valid', 'invalid', 'invalid', 'invalid'],
    evidence: 'ものの는 높은 가격이라는 단점을 인정한 뒤 좋은 서비스를 대조한다. がち는 高い에 직접 연결되지 않으며 にしては는 높은 가격에서 기대되는 좋은 서비스와 어긋나고, 나머지는 접속 형식이나 의미가 맞지 않는다.',
  },
  'N2:grammar:3': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['invalid', 'valid', 'invalid', 'invalid', 'invalid'],
    evidence: '末に는 충분한 검토를 마친 뒤 결론에 이른다는 뜻이다. につれて·次第는 이 형태에 직접 붙지 않고, 最中に는 완료 전을 뜻하며, 以来는 이후의 지속 기간을 나타낸다.',
  },
  'N4:grammar:0': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid', 'invalid'],
    evidence: '雨が降っているのに、出かけました는 역접이다. でも는 독립 접속사로 쓰려면 문장을 나눠야 하며 ながら·ように·ばかり는 이 문장에서 사건을 연결하지 못한다.',
  },
  'N5:grammar:2': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid'],
    evidence: 'もう始まりました는 이미 시작했다는 뜻이다. もし는 조건절 없이 이 완료 문장에 쓰일 수 없고, だ와 や는 이 자리에 연결되지 않는다.',
  },
  'N5:reading:0': {
    answer: 'supported', instruction: 'supported', reading: 'supported',
    candidateStatuses: ['invalid', 'invalid', 'valid', 'invalid', 'invalid'],
    evidence: '지문은 電車で三十分かかります라고 명시한다. 10·20·30분 보기와 해설의 시간 읽기를 문화청 교재와 대조했다.',
    source: 'https://www.bunka.go.jp/seisaku/kokugo_nihongo/kyoiku/seikatsusha/h25_nihongo_program_a/pdf/a_8.pdf#page=128',
  },
  'N3:vocab:216': {
    reading: 'supported',
    evidence: '수정된 해설은 사전의 精々 독음 せいぜい를 표시한다.',
    source: 'https://kotobank.jp/word/%E7%B2%BE%E7%B2%BE-545613',
  },
  'N2:grammar:5': {
    answer: 'supported', instruction: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid'],
    evidence: '締め切りに → 間に合う → ように → 提出して 순서로 문장이 성립하며 ★는 세 번째 자리다. 나머지 세 보기는 각각 첫째, 둘째, 넷째에 들어간다.',
    source: 'https://www.jlpt.jp/reference/pdf/guidebook1e.pdf#page=27',
  },
  'N1:reading:1': {
    answer: 'supported',
    candidateStatuses: ['valid', 'invalid', 'invalid', 'invalid'],
    evidence: '従来の窓口を残しつつ案内の構成を見直すことにした가 첫 보기를 직접 뒷받침한다. 접수 일원화는 채택되지 않았고 신규 이용자 제한이나 안내 폐지는 제시되지 않는다.',
  },
};

const out = new URL('../reports/', import.meta.url);
const reviewRows = readFileSync(new URL('question-content-reviews.jsonl', out), 'utf8')
  .trim().split('\n').map(line => JSON.parse(line));
const savedReviews = new Map(reviewRows.map(row => [row.id, row]));
const rows = [];
const summary = { questions: 0, candidates: 0, rubyTags: 0, byGroup: {}, flags: {},
  answerJudgments: 0, candidateJudgments: 0, instructionJudgments: 0, readingJudgments: 0, readingDirectQuote: 0, readingMultipleQuotes: 0, dictionaryChoiceEvidence: 0, dictionaryRubyMatches: 0, dictionaryRubyDifferences: 0, grammarSourceMatches: 0, vocabularyGlossReadingsMatched: 0 };
const hash = createHash('sha256');

for (const q of questionsById.values()) {
  if (q.type === "listening") continue;
  const serializedQuestion = JSON.stringify(q);
  hash.update(serializedQuestion + '\n');
  const checkpoint = savedReviews.get(q.id);
  const currentReview = checkpoint?.fingerprint === createHash('sha256').update(serializedQuestion).digest('hex')
    ? checkpoint : undefined;
  const instructions = { study: questionPrompt(q, 'vocab'), exam: questionPrompt(q, 'exam') };
  const heading = q.type === 'vocab' ? q.display || q.w : q.s || q.text;
  const fields = { heading, explanation: q.e, ...Object.fromEntries(q.a.map((value, i) => ['choice' + (i + 1), value])) };
  for (const [mode, prompt] of Object.entries(instructions)) {
    fields[mode + 'Instruction'] = prompt.text;
    if (prompt.japaneseQuestion) fields[mode + 'Question'] = prompt.japaneseQuestion;
  }

  const findings = [];
  const flag = (code, field, detail) => {
    findings.push({ code, field, detail });
    summary.flags[code] = (summary.flags[code] ?? 0) + 1;
  };
  if (!Number.isInteger(q.c) || q.c < 0 || q.c >= q.a.length) flag('invalid_answer_index', 'choices', q.c);
  if (![4, 5].includes(q.a.length)) flag('invalid_candidate_count', 'choices', q.a.length);
  const normalized = q.a.map(normalize);
  if (normalized.includes('')) flag('empty_candidate', 'choices');
  if (new Set(normalized).size !== normalized.length) flag('duplicate_candidate', 'choices');
  if (!heading) flag('empty_heading', 'heading');
  if ((q.readingTest || q.orthographyTest || q.kind === '유의어') && !heading.match(underline)) {
    flag('missing_target_underline', 'heading');
  }
  if (q.readingTest && heading.match(underline)?.some(target => target.match(ruby))) {
    flag('target_has_ruby', 'heading');
  }
  if (q.readingTest && q.a[q.c] && kana(surface(q.a[q.c])) !== kana(q.r)) {
    flag('answer_disagrees_with_stored_reading', 'choices', q.r);
  }
  if (q.type === 'grammar' && q.kind !== '문장 구성' && heading.split('（　）').length !== 2) {
    flag('unexpected_blank_count', 'heading');
  }

  const dictionaryRubyDifferences = [];
  for (const [field, text] of Object.entries(fields)) {
    const withoutRuby = text.replace(ruby, '');
    if (/[{}]/.test(withoutRuby) || /\[\[|\]\]/.test(text.replace(underline, ''))) {
      flag('malformed_markup', field);
    }
    for (const [, base, reading] of text.matchAll(ruby)) {
      summary.rubyTags++;
      if (!/^[\p{Script=Hiragana}\p{Script=Katakana}ー・ 　]+$/u.test(reading)) {
        flag('non_kana_ruby', field, { base, reading });
      }
      const registered = dictionary?.readings.get(base);
      if (registered?.has(kana(reading))) summary.dictionaryRubyMatches++;
      else if (registered) {
        summary.dictionaryRubyDifferences++;
        dictionaryRubyDifferences.push({ field, base, reading, registered: [...registered.keys()] });
      }
    }
  }

  // Literal matches are evidence to inspect, since a passage can mention both
  // the correct answer and distractors or negate a statement.
  const literalMatches = q.type === 'reading'
    ? normalized.flatMap((choice, i) => {
        if (!choice) return [];
        const sentence = surface(heading).split(/(?<=。|！|？)/u)
          .find(part => normalize(part).includes(choice));
        return sentence ? [{ position: i + 1, sentence: sentence.trim() }] : [];
      })
    : [];
  if (literalMatches.some(match => match.position === q.c + 1)) summary.readingDirectQuote++;
  if (literalMatches.length > 1) summary.readingMultipleQuotes++;

  const referenceReview = reviewDictionaryReading(q, surface, kana, dictionary);
  if (referenceReview.dictionaryEvidence) summary.dictionaryChoiceEvidence++;
  const local = auditLocalRules(q, fields, normalize, kana, referenceReview.dictionaryEvidence);
  for (const { code, field, ...detail } of local.confirmedIssues) flag(code, field, detail);
  const review = {
    ...referenceReview,
    ...reviewReadingVariant(q, referenceReview.dictionaryEvidence),
    ...(q.type === 'reading' ? reviewReading(q, normalize) : {}),
    ...reviewed[q.id],
    ...currentReview,
  };
  if (review.answer) summary.answerJudgments++;
  if (review.instruction) summary.instructionJudgments++;
  if (review.reading) summary.readingJudgments++;
  const group = q.level + ':' + q.type;
  summary.byGroup[group] = (summary.byGroup[group] ?? 0) + 1;
  summary.questions++;
  summary.candidates += q.a.length;
  summary.candidateJudgments += review.candidateStatuses?.filter(status => status !== 'pending').length ?? 0;
  const completedSentences = q.type === 'grammar' && heading.includes('（　）') && q.kind !== '문장 구성'
    ? q.a.map(choice => surface(heading.replace('（　）', () => choice))) : undefined;
  const authoredSentence = q.type === 'grammar' && q.e.startsWith('문장 · ')
    ? normalize(q.e.slice('문장 · '.length)) : null;
  const sourceMatchPositions = authoredSentence && completedSentences
    ? completedSentences.flatMap((sentence, index) => normalize(sentence) === authoredSentence ? [index + 1] : [])
    : [];
  if (sourceMatchPositions.includes(q.c + 1)) summary.grammarSourceMatches++;
  const glossReading = q.type === 'vocab' && q.e.match(/^(.+)（([ぁ-ヿー]+)）$/);
  const glossReadingMatches = Boolean(glossReading && glossReading[1].includes('{') &&
    kana(glossReading[1].replace(ruby, '$2')) === kana(glossReading[2]) &&
    q.r && kana(q.r) === kana(glossReading[2]));
  if (glossReadingMatches) summary.vocabularyGlossReadingsMatched++;
  rows.push({
    id: q.id, kind: q.kind ?? q.type, heading, instructions, explanation: q.e,
    choices: q.a.map((text, i) => ({
      position: i + 1, text, designatedAnswer: i === q.c,
      contextStatus: review.candidateStatuses?.[i] ?? 'pending',
    })),
    sourceSentence: q.sourceId ? 'https://tatoeba.org/sentences/show/' + q.sourceId : null,
    answer: review.answer ?? 'pending',
    instruction: review.instruction ?? 'pending',
    reading: review.reading ?? 'pending',
    explanationReview: review.explanationFingerprint === createHash('sha256')
      .update(JSON.stringify(q.a.map((_, index) => choiceMeaning(q, index)))).digest('hex')
      ? review.explanationReview : 'pending',
    evidence: review.evidence ?? null,
    ...(review.modelReview ? { modelReview: review.modelReview } : {}),
    evidenceSource: review.source ?? review.evidenceSource ?? null,
    suggestion: review.suggestion ?? null,
    literalMatches, findings, local,
    ...(dictionaryRubyDifferences.length ? { dictionaryRubyDifferences } : {}),
    ...(review.dictionaryEvidence ? { dictionaryEvidence: review.dictionaryEvidence } : {}),
    ...(completedSentences ? { completedSentences } : {}),
    ...(authoredSentence ? { authoredSentence, sourceMatchPositions } : {}),
    ...(glossReadingMatches ? { glossReadingMatches } : {}),
  });
}

summary.snapshotSha256 = hash.digest('hex');
summary.references = references;
if (dictionary) summary.dictionarySha256 = dictionary.sha256;
mkdirSync(out, { recursive: true });
writeFileSync(new URL('question-audit.jsonl', out), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
const levelOrder = ['N5', 'N4', 'N3', 'N2', 'N1'];
const typeOrder = ['grammar', 'vocab', 'reading'];
const queue = rows.flatMap(row => {
  const stages = ['answer', 'instruction', 'reading', 'explanationReview'].filter(stage => row[stage] === 'pending');
  if (row.choices.some(choice => choice.contextStatus === 'pending')) stages.push('choices');
  return stages.length ? [{ id: row.id, stages }] : [];
}).sort((left, right) => {
  const [aLevel, aType, aIndex] = left.id.split(':');
  const [bLevel, bType, bIndex] = right.id.split(':');
  return typeOrder.indexOf(aType) - typeOrder.indexOf(bType) ||
    levelOrder.indexOf(aLevel) - levelOrder.indexOf(bLevel) || Number(aIndex) - Number(bIndex);
});
summary.pendingByStage = Object.fromEntries(['answer', 'choices', 'instruction', 'reading', 'explanationReview']
  .map(stage => [stage, queue.filter(item => item.stages.includes(stage)).length]));
const issues = rows.filter(row => row.suggestion || row.findings.length ||
  ['answer', 'instruction', 'reading', 'explanationReview'].some(stage => row[stage] === 'issue') ||
  Object.values(row.modelReview ?? {}).some(decision => decision.status === 'issue'));
summary.issues = issues.length;
if (completionLevel) {
  const localRows = rows.filter(row => row.id.startsWith(completionLevel + ':'));
  const localQueue = queue.filter(row => row.id.startsWith(completionLevel + ':'));
  const localCandidates = localRows.filter(row => row.local.reviewCandidates.length &&
    !['supported', 'supported_by_dictionary'].includes(row.answer));
  const scopedReport = {
    level: completionLevel,
    questions: localRows.length,
    confirmedIssues: localRows.filter(row => row.local.confirmedIssues.length || row.findings.length)
      .map(row => ({ id: row.id, findings: row.findings })),
    dictionaryReviewCandidates: localCandidates.map(row => ({ id: row.id, findings: row.local.reviewCandidates })),
    matchingAuthoredExamples: localRows.filter(row => row.local.matchesAuthoredExample === true).length,
    fixedRubyChecks: localRows.reduce((count, row) => count + row.local.fixedRubyChecks, 0),
    pendingByStage: Object.fromEntries(Object.keys(summary.pendingByStage)
      .map(stage => [stage, localQueue.filter(item => item.stages.includes(stage)).length])),
  };
  writeFileSync(new URL('question-local-audit-' + completionLevel + '.json', out),
    JSON.stringify(scopedReport, null, 2) + '\n');
}
summary.nextAnswerReview = queue.find(item => item.stages.includes('answer'))?.id ?? null;
writeFileSync(new URL('question-audit-summary.json', out), JSON.stringify(summary, null, 2) + '\n');
writeFileSync(new URL('question-review-queue.jsonl', out), queue.map(row => JSON.stringify(row)).join('\n') + '\n');
console.log(JSON.stringify(summary, null, 2));
writeFileSync(new URL('question-review-issues.jsonl', out), issues.map(row => JSON.stringify({
  id: row.id, suggestion: row.suggestion, evidence: row.evidence,
  findings: row.findings, modelReview: row.modelReview,
})).join('\n') + (issues.length ? '\n' : ''));
const inCompletionScope = item => !completionLevel || item.id.startsWith(completionLevel + ':');
if (requireComplete && (queue.some(inCompletionScope) || issues.some(inCompletionScope))) {
  console.error((completionLevel ?? 'N1–N5') + ' content review is incomplete. See question-review-queue.jsonl and question-audit.jsonl.');
  process.exitCode = 1;
}
