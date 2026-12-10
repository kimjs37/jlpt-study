const kinds = {
  kadai: { label: "과제 이해", japanese: "課題理解", prompt: "대화를 듣고 질문에 답하세요." },
  point: { label: "포인트 이해", japanese: "ポイント理解", prompt: "질문과 대화를 듣고 답을 고르세요." },
  gaiyou: { label: "개요 이해", japanese: "概要理解", prompt: "끝까지 듣고 말하는 사람의 요지를 파악하세요." },
  hatsuwa: { label: "발화 표현", japanese: "発話表現", prompt: "그림을 보고 화살표가 가리키는 사람이 할 말을 고르세요." },
  sokuji: { label: "즉시 응답", japanese: "即時応答", prompt: "한 문장과 응답 후보를 듣고 자연스러운 대답을 고르세요." },
  tougou: { label: "통합 이해", japanese: "統合理解", prompt: "안내와 대화를 듣고 필요한 정보를 종합해 답하세요." },
};

const listeningQuotas = {
  N1: { kadai: 5, point: 6, gaiyou: 5, sokuji: 11, tougou: 3 },
  N2: { kadai: 5, point: 6, gaiyou: 5, sokuji: 12, tougou: 4 },
  N3: { kadai: 6, point: 6, gaiyou: 3, hatsuwa: 4, sokuji: 9 },
  N4: { kadai: 8, point: 7, hatsuwa: 5, sokuji: 8 },
  N5: { kadai: 7, point: 6, hatsuwa: 5, sokuji: 6 },
};

function listeningEntries(recordings, sourceRevision, feedback) {
  const media = `https://raw.githubusercontent.com/Ralphbupt/japanese-grammar/${sourceRevision}/`;
  const image = file => `${media}images/choukai/${file}`;

  return recordings.flatMap(({ questions, ...recording }) => questions.map((item, position) => ({
    a: recording.options,
    c: item.answer,
    listening: {
      ...recording,
      ...item,
      groupSize: questions.length,
      position,
      feedback: feedback[`${recording.sourceId}:${position}`],
      audio: `${media}audio/choukai/${recording.audio}`,
      picture: recording.picture && { ...recording.picture, url: image(recording.picture.file) },
      optionImages: recording.optionImages?.map(image),
    },
  })));
}

export { kinds, listeningEntries, listeningQuotas };
