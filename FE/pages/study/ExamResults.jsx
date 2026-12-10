import { useState } from "react";
import { labels, questionsById } from "../../data/question-bank/bank.js";
import { Question } from "./Question.jsx";

function ExamAnswer({ question, position, answer, profile }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{position + 1}번 · 내 답 {answer.order.indexOf(answer.selected) + 1}번 · 정답 {answer.order.indexOf(question.c) + 1}번</summary>
    {open && <Question review question={question} profile={{ ...profile, ...answer, checked: true }} />}
  </details>;
}

export function ExamResults({ profile }) {
  const { exam } = profile;
  const groups = { vocab: [], grammar: [], reading: [], listening: [] };
  for (const [position, id] of exam.questions.entries()) {
    const question = questionsById.get(id);
    if (!question) continue;
    const answer = (question.listening ? exam.listeningAnswers : exam.writtenAnswers)?.[id];
    groups[question.type].push({ question, position, answer });
  }
  return <div className="exam-results">{Object.entries(groups).map(([part, items]) => {
    const recorded = items.filter(({ answer }) => answer && Array.isArray(answer.order) && answer.order.includes(answer.selected));
    const correct = recorded.filter(({ question, answer }) => question.c === answer.selected).length;
    const missing = items.length - recorded.length;
    const reviewItems = part === "listening" ? recorded : recorded.filter(({ question, answer }) => question.c !== answer.selected);
    return <section key={part}>
      <h3>{labels[part]} · {missing ? `확인된 정답 ${correct}개 · 미기록 ${missing}개 · 총 ${items.length}문항` :
        `${correct} / ${items.length} 정답`}</h3>
      {reviewItems.length > 0 && <details>
        <summary>{part === "listening" ? "청해 답안 및 해설" : "틀린 문항 복기"} ({reviewItems.length})</summary>
        {reviewItems.map(item => <ExamAnswer key={item.question.id} {...item} profile={profile} />)}
      </details>}
    </section>;
  })}</div>;
}
