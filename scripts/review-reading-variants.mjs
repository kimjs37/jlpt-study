// Entry-level distinctions checked in JMdict. Positions are one-based in the source bank.
const decisions = {
  'N5:vocab:470': [4, 'nonstandard', 'むづかしい는 비표준 가나로 분류된다.'],
  'N5:vocab:533': [2, 'suffix', 'ぎらい는 食わず嫌い와 같이 붙여 쓰는 접미사다.'],
  'N5:vocab:878': [4, 'variant', 'いりくち도 入口의 명사 독음으로 등재되어 있다.'],
  'N5:vocab:918': [3, 'nonstandard', 'おねいさん은 비표준 가나로 분류된다.'],
  'N5:vocab:921': [2, 'suffix', 'がわ는 隅田川처럼 합성어의 뒤에서 쓰이는 독음이다.'],
  'N4:vocab:688': [2, 'suffix', 'ぎみ는 이름 등에 붙이는 경칭이다.'],
  'N4:vocab:802': [3, 'distinct_sense', 'せいざん은 생산을 뜻하는 せいさん과 뜻이 다른 명사다. 뜻을 제시해야 구분할 수 있다.'],
  'N4:vocab:936': [2, 'suffix', 'ぎ는 心意気처럼 합성어의 뒤에서 쓰이는 독음이다.'],
  'N4:vocab:958': [2, 'suffix', 'がわり는 日替わり 같은 표현의 접미사다.'],
  'N3:vocab:38': [3, 'variant', 'わるくち와 わるぐち는 같은 표제어의 독음이다.'],
  'N3:vocab:178': [2, 'suffix', 'がかり는 二人がかり처럼 붙는 접미사다.'],
  'N3:vocab:286': [3, 'variant', '정도를 나타내는 位는 くらい와 ぐらい 모두 가능하다.'],
  'N3:vocab:355': [2, 'suffix', 'がちは 접미사 용법이며 단독 명사 勝ち는 かち로 읽는다.'],
  'N3:vocab:406': [2, 'suffix', 'ぎれ는 品切れ와 같이 접미사로 쓰인다.'],
  'N3:vocab:563': [3, 'nonstandard', 'きずく는 気付く의 비표준 가나로 분류된다.'],
  'N3:vocab:635': [3, 'suffix', 'さまさま는 お客様様처럼 접미사로 쓰이며 다양한 것을 뜻하는 단독어는 さまざま로 읽는다.'],
  'N3:vocab:763': [2, 'suffix', 'がた는 A型과 같이 붙여 쓰는 독음이다.'],
  'N3:vocab:850': [3, 'suffix', 'ぐらし는 一人暮らし와 같이 붙여 쓰며 단독어는 くらし다.'],
  'N3:vocab:994': [2, 'suffix', 'ばら는 사람들을 가리키는 접미사이며 단독 명사 原은 はら다.'],
  'N2:vocab:49': [2, 'variant', 'がくう도 架空의 독음으로 등재되어 있다.'],
  'N2:vocab:373': [3, 'nonstandard', 'こずかい는 비표준 가나로 분류된다.'],
  'N2:vocab:629': [2, 'distinct_sense', 'きょうがい는 일반적인 경계의 きょうかい와 뜻이 다른 표제어다.'],
  'N2:vocab:737': [4, 'nonstandard', 'みかずき는 비표준 가나로 분류된다.'],
  'N2:vocab:792': [3, 'variant', 'はやぐち도 早口의 독음으로 등재되어 있다.'],
  'N1:vocab:209': [2, 'distinct_sense', 'やつこ는 별도 표제어의 옛말 독음이다. 현대어라는 조건을 제시해야 구분할 수 있다.'],
  'N1:vocab:457': [2, 'variant', 'じょうしょ와 じょうちょ 모두 情緒의 독음으로 등재되어 있다.'],
  'N1:vocab:678': [3, 'historical_spelling', 'しんぢゅう는 心中에 등재된 옛 가나 표기다. 현대 가나 표기 기준으로는 しんじゅう를 고른다.'],
  'N1:vocab:798': [2, 'variant', 'ちんきん도 賃金의 독음으로 등재되어 있다.'],
  'N1:vocab:845': [4, 'nonstandard', 'さかづき는 비표준 가나로 분류된다.'],
};

export function reviewReadingVariant(q, dictionaryEvidence) {
  const decision = decisions[q.id];
  if (!decision || !dictionaryEvidence) return {};
  const [position, classification, evidence] = decision;
  const alternative = dictionaryEvidence.attested.find(item => item.position === position);
  const designated = dictionaryEvidence.attested.find(item => item.position === q.c + 1);
  if (!designated) return {};
  if (!alternative && dictionaryEvidence.attested.length === 1 &&
      ['variant', 'distinct_sense'].includes(classification)) {
    return {
      answer: 'supported_by_dictionary',
      evidence: '이 표제어의 읽기로 제시된 보기 가운데 지정 정답만 JMdict에 등재되어 있다.',
      candidateStatuses: q.a.map((_, index) => index === q.c ? 'valid' : 'not_attested'),
      evidenceSource: 'https://www.edrdg.org/jmwsgi/entr.py?svc=jmdict&e=' + designated.entryIds[0],
    };
  }
  if (!alternative) return {};
  const answer = classification === 'variant' ? 'ambiguous'
    : classification === 'distinct_sense' ? 'needs_sense_context' : 'supported';
  return {
    answer, evidence,
    candidateStatuses: q.a.map((_, index) => index === q.c ? 'valid'
      : index === position - 1 ? classification : 'pending'),
    evidenceSource: 'https://www.edrdg.org/jmwsgi/entr.py?svc=jmdict&e=' + alternative.entryIds[0],
    ...(answer !== 'supported' ? {
      suggestion: '다른 사전 등재 독음을 보기에서 교체하거나, 뜻이나 사용 범위를 지시문에 명시한다.',
    } : {}),
  };
}
