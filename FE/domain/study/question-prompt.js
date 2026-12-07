import { introductory } from "../../data/question-bank/bank.js";

function japanesePrompt(question) {
  if (question.type === "reading") return question.q;

  const beginner = question.level === "N5" || question.level === "N4";
  if (question.type === "grammar") {
    if (question.kind === "문장 구성") return "文を組み立て、★に入るものを選びなさい。";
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

function koreanPrompt(question) {
  if (question.type === "reading") return "지문을 읽고 질문에 알맞은 답을 고르세요.";
  if (question.type === "grammar") {
    return question.kind === "문장 구성"
      ? "문장을 완성한 뒤 ★에 들어갈 표현을 고르세요."
      : "빈칸에 들어갈 가장 자연스러운 표현을 고르세요.";
  }
  if (question.readingTest) return "밑줄 친 단어의 올바른 읽기를 고르세요.";
  if (question.orthographyTest) return "밑줄 친 단어의 올바른 한자 표기를 고르세요.";
  if (question.kind === "유의어") return "밑줄 친 표현과 의미가 가장 가까운 표현을 고르세요.";
  if (["용법", "문맥 어휘", "문맥 규정"].includes(question.kind)) {
    return "빈칸에 들어갈 가장 알맞은 단어를 고르세요.";
  }
  return "이 단어에 해당하는 한국어 뜻을 고르세요.";
}

export function questionPrompt(question, view) {
  if (view === "exam" || !introductory.includes(question.level)) {
    return { language: "ja", text: japanesePrompt(question) };
  }

  return {
    language: "ko",
    text: koreanPrompt(question),
    japaneseQuestion: question.type === "reading" ? question.q : undefined,
  };
}
