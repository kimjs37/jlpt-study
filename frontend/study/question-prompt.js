export function questionPrompt(question) {
  if (question.type === "reading") return question.q;

  const beginner = question.level === "N5" || question.level === "N4";
  if (question.type === "grammar") {
    if (question.kind === "문장 구성") return "手順を自然な順序に並べてください。";
    return beginner ? "（　）に なにを いれますか。" :
      "（　）に{入|はい}る{最|もっと}も{自然|しぜん}なものを{選|えら}びなさい。";
  }

  if (question.readingTest) {
    return beginner ? "せんが ひいてある ことばは、ひらがなで どう かきますか。" :
      "{下線部|かせんぶ}の{読|よ}み{方|かた}を{選|えら}びなさい。";
  }
  if (question.orthographyTest) {
    return beginner ? "せんが ひいてある ことばは、かんじで どう かきますか。" :
      "{下線部|かせんぶ}のことばの{漢字表記|かんじひょうき}を{選|えら}びなさい。";
  }
  if (question.kind === "유의어") return "下線部とほぼ同じ意味の表現を選びなさい。";
  if (question.kind === "용법" || question.kind === "문맥 어휘" || question.kind === "문맥 규정") {
    return beginner ? "（　）に はいる いちばん いい ことばは どれですか。" :
      "（　）に{入|はい}る{最|もっと}も{適切|てきせつ}なことばを{選|えら}びなさい。";
  }

  return beginner ? "この ことばの かんこくごの いみは どれですか。" :
    "このことばの{意味|いみ}に{合|あ}う{韓国語|かんこくご}を{選|えら}びなさい。";
}
