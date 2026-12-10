import { Button, Panel, SelectionButtons, ValueList } from "../../components/common.jsx";
import { labels, questionsById } from "../../data/question-bank/bank.js";
import { batchInfo, onCurrentDay, questionForProfile, studySummary } from "../../domain/study/model.js";
import { ExamResults } from "./ExamResults.jsx";
import { Question } from "./Question.jsx";

const studyTabs = [
  ["vocab", "📚 어휘"], ["grammar", "✍️ 문법"], ["reading", "📖 독해"],
  ["listening", "🎧 청해"], ["exam", labels.exam], ["wrong", "↻ 오답 노트"],
];
export function Study({ profile, busy, onPosition, onSelect, onAnswer, onOverviewIntent, onSuggestionsIntent }) {
  const current = onCurrentDay(profile);
  const { view, level, checked, today, exam } = current;
  const question = questionForProfile(questionsById.get(current.questionId), current);
  const { accuracy, mistakeCount } = studySummary(current);
  const { batch, size, sets } = batchInfo(current);
  const total = view === "exam" ? exam?.questions.length || 0 : view === "wrong" ? mistakeCount : size;
  const completed = view === "exam" ? (exam?.position || 0) + Number(checked) : view === "wrong" ? 0 : batch?.done || 0;


  return <>
    <nav className="tabs" id="studyTabs" inert={busy}>
      <SelectionButtons items={studyTabs} selected={view} onSelect={onPosition} variant="tab" dataAttribute="data-tab" />
      <a className="tab" href="#progress" onPointerEnter={onOverviewIntent} onFocus={onOverviewIntent}
        onClick={onOverviewIntent}>나의 학습현황</a>
      <a className="tab" href="#vocabulary">어휘공부</a>
    </nav>
    <div className="layout" id="study" inert={busy}>
      <Panel as="main">
        <div className="sectionhead"><div>
          <h2 id="mainTitle">{labels[view]}</h2>
          <div className="muted small" id="mainDesc">{view === "exam" ? "어휘·문법·독해·청해 순서로 푸는 시험 비율 연습" : view === "wrong" ? "틀린 문제를 다시 풀어 보세요." : `${batch?.cycle || 1}회차 · ${ (batch?.set || 0) + 1} / ${sets} 묶음 · ${size}문제`}</div>
        </div></div>
        <ValueList className="stats" rowClass="stat" items={[
          ["오늘 푼 문제", today, "todayCount"], ["정답률", accuracy, "accuracy"], ["이 등급 오답", mistakeCount, "wrongCount"],
        ]} />
        <div className="sectionhead">
          <span className="small muted" id="qCount">{view === "wrong" ? `현재 오답 ${total}개` : `${completed} / ${total}문항`}</span>
          {view === "exam" && question && <span className="small muted">{level} · {labels[question.type]}</span>}
        </div>
        <div className="progress"><i id="bar" style={{ width: total ? `${Math.min(100, completed / total * 100)}%` : "0%" }} /></div>
        {batch && completed === total && <p className="batch-complete" role="status">{size}문제 묶음 완료!</p>}
        <div id="quiz">
          {question ? <Question profile={current} question={question} busy={busy} onPosition={onPosition} onSelect={onSelect} onAnswer={onAnswer} /> :
            <div className={view === "exam" ? "exam-complete" : "empty"}>{view === "exam" ? <>
              시험 비율 연습 완료 · {exam?.correct || 0} / {total} 정답<br />
              {exam && <ExamResults profile={current} />}
              <Button variant="secondary" id="restartExam" onClick={() => onPosition("exam", level, "restart")}>새 시험 시작</Button>
            </> : "이 등급에서 복습할 오답이 없어요."}</div>}
        </div>
      </Panel>
      <aside>
        <Panel className="sidebox">
          <h3>문제은행 안내</h3>
          <p className="small muted" style={{ lineHeight: 1.8, margin: 0 }}>
            등급별 어휘 1,000문항, 문법·독해 각 500문항의 연습 문제입니다. <a href="./question-bank-notice.txt">문제은행 출처</a>
            <br />청해 콘텐츠는 <a href="https://jpnotes.dev/">JPNotes</a>의 비상업용 자료입니다. <a href="./listening-notice.txt">청해 출처 및 라이선스</a>
          </p>
        </Panel>
        <a className="secondary suggestions-entry" href="#suggestions" onPointerEnter={onSuggestionsIntent}
          onFocus={onSuggestionsIntent} onClick={onSuggestionsIntent}>건의게시판</a>
      </aside>
    </div>
  </>;
}
