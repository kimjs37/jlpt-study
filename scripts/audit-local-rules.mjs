const ruby = /\{([^{}|]+)\|([^{}|]+)\}/g;
const days = ['月', '火', '水', '木', '金', '土', '日'];
const dayReadings = ['げつ', 'か', 'すい', 'もく', 'きん', 'ど', 'にち'];
const hours = [
  'れい', 'いち', 'に', 'さん', 'よ', 'ご', 'ろく', 'しち', 'はち', 'く',
  'じゅう', 'じゅういち', 'じゅうに', 'じゅうさん', 'じゅうよ', 'じゅうご',
  'じゅうろく', 'じゅうしち', 'じゅうはち', 'じゅうく', 'にじゅう', 'にじゅういち',
  'にじゅうに', 'にじゅうさん', 'にじゅうよ',
];

function expectedRuby(base) {
  const weekday = days.indexOf(base[0]);
  if (weekday !== -1 && base.slice(1) === '曜日') return [dayReadings[weekday] + 'ようび'];
  const hour = /^([0-9]{1,2})時$/.exec(base);
  if (hour && hours[Number(hour[1])]) {
    const number = Number(hour[1]);
    const readings = [hours[number] + 'じ'];
    if (number === 7 || number === 17) readings.push(number === 7 ? 'ななじ' : 'じゅうななじ');
    if (number === 0) readings.push('ぜろじ');
    return readings;
  }
  return {
    '十分': ['じゅっぷん', 'じっぷん'],
    '二十分': ['にじゅっぷん', 'にじっぷん'],
    '三十分': ['さんじゅっぷん', 'さんじっぷん'],
  }[base];
}

export function auditLocalRules(q, fields, normalize, kana, dictionaryEvidence) {
  const confirmedIssues = [];
  const reviewCandidates = [];
  let fixedRubyChecks = 0;
  let matchesAuthoredExample = null;
  const examplePrefix = '문장 · ';
  const template = fields.heading;
  if (q.e.startsWith(examplePrefix) && template.split('（　）').length === 2) {
    const example = normalize(q.e.slice(examplePrefix.length));
    const matched = q.a.flatMap((choice, index) =>
      normalize(template.replace('（　）', () => choice)) === example ? [index + 1] : []);
    matchesAuthoredExample = matched.includes(q.c + 1);
    if (!matchesAuthoredExample) confirmedIssues.push({
      code: 'key_example_mismatch', field: 'explanation', example, matched, answer: q.c + 1,
    });
  }

  for (const [field, text] of Object.entries(fields)) {
    for (const [, base, reading] of text.matchAll(ruby)) {
      const expected = expectedRuby(base.normalize('NFKC'));
      if (!expected) continue;
      // 十分 can also mean "sufficiently"; only test it as a time answer.
      if (base === '十分' && !(q.type === 'reading' && q.id === 'N5:reading:0')) continue;
      fixedRubyChecks++;
      if (!expected.includes(kana(reading))) confirmedIssues.push({
        code: 'fixed_ruby_mismatch', field, base, reading, expected,
      });
    }
  }

  if (dictionaryEvidence?.attested.length > 1) reviewCandidates.push({
    code: 'multiple_dictionary_matches', choices: dictionaryEvidence.attested,
  });
  return { confirmedIssues, reviewCandidates, fixedRubyChecks, matchesAuthoredExample };
}
