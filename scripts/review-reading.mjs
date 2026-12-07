const day = /([月火水木金土日])(?:よう日|曜日)/;

const policy = '窓口を残して案内を見直す';
const policyQuestions = new Set(['委員会が選んだ方針は何か。', '窓口と案内について、どのような方針を取ったか。']);
const receptionQuestion = '当日の受付は何時から始まりますか。';
const rules = {
  'どこでありますか。': [
    /(?:曜日|よう日)(?:に)?、([^、。]+)で「/,
    /時まで、([^、。]+)で行う/,
  ],
  '何時から始まりますか。': [
    /(?:^|。)(\d+時)にはじまります/,
    /(\d+時)から\d+時まで(?:です|、)/,
  ],
  [receptionQuestion]: [/当日の受付は(\d+時)に始まり/],
  '何時に終わりますか。': [
    /(\d+時)(?:に(?:おわります|終わります)|までです)/,
  ],
  '何曜日に行いますか。': [day],
  '参加費はいくらですか。': [/(?:参加費|お金)は(\d+円)で(?:す|、)/],
  'これから申し込める人数は何人か。': [/残りの定員は(\d+人)である/],
  '試行後、どのような効果が見られたか。': [
    /(?:試行の結果、|代わりに案内を整理したところ、)([^。]+)。/,
  ],
  '本文で取り上げられた課題は何か。': [
    /運営委員会では、([^、。]+)をめぐり/,
    /では、([^、。]+)について利用者から意見を集めてきた/,
  ],
  '委員会が選んだ方針は何か。': [
    /従来の窓口を残しつつ案内の構成を見直すことにした/,
    /窓口を続けることにした。代わりに案内を整理した/,
  ],
};

export function reviewReading(question, normalize) {
  const originalPrompt = normalize(question.q);
  const prompt = policyQuestions.has(originalPrompt) ? '委員会が選んだ方針は何か。' : originalPrompt;
  if (!Object.hasOwn(rules, prompt)) return {};
  const passage = normalize(question.text);
  if (prompt === '何時から始まりますか。') {
    const reception = passage.match(/当日の受付は(\d+時)に始まり、行事は\d+時に終わります/);
    if (reception) return {
      answer: 'insufficient_evidence',
      instruction: 'ambiguous_referent',
      candidateStatuses: question.a.map(choice =>
        normalize(choice) === reception[1] ? 'reception_only' : 'unsupported'),
      evidence: reception[0] + '。受付 시작 시각만 제시되어 행사 시작 시각은 확정할 수 없다.',
      suggestion: '질문을 当日の受付は何時から始まりますか。로 구체화한다.',
    };
  }

  const match = rules[prompt].map(rule => passage.match(rule)).find(Boolean);
  if (!match) return {};
  const expected = prompt === '何曜日に行いますか。' ? match[1] + '曜日'
    : prompt === '委員会が選んだ方針は何か。' ? policy : match[1];
  const candidateStatuses = question.a.map(choice => normalize(choice) === expected ? 'valid' : 'invalid');
  const valid = candidateStatuses.filter(status => status === 'valid').length;
  return {
    answer: valid === 0 ? 'no_supported_choice' : valid > 1 ? 'ambiguous'
      : candidateStatuses[question.c] === 'valid' ? 'supported' : 'incorrect_key',
    instruction: question.level === 'N2' && originalPrompt === '委員会が選んだ方針は何か。'
      ? 'unsupported_referent' : 'supported',
    candidateStatuses,
    evidence: match[0] + ' → ' + expected,
    ...(question.level === 'N2' && originalPrompt === '委員会が選んだ方針は何か。'
      ? { suggestion: '지문에 위원회가 등장하지 않으므로 질문의 주어를 지문에 맞춘다.' } : {}),
  };
}
