import { Button, Panel, SelectionButtons, ValueList } from "../components.jsx";
import { bank, labels, levels, questionsById } from "./bank.js";
import { batchInfo, onCurrentDay, previousDay, reviewPool } from "./model.js";
import { Question } from "./Question.jsx";

const studyTabs = [
  ["vocab", "📚 어휘"], ["grammar", "✍️ 문법"], ["reading", "📖 독해"],
  ["exam", labels.exam], ["wrong", "↻ 오답 노트"],
];
const studyLevels = levels.map(level => [level, level]);

export function Study({ profile, busy, onPosition, onSelect, onAnswer, onResetAccuracy }) {
  const current = onCurrentDay(profile);
  const { view, level, checked, today, solved, correct, accuracyBase, exam } = current;
  const question = questionsById.get(current.questionId);
  const attempts = solved - accuracyBase[0];
  const accuracy = attempts ? Math.round((correct - accuracyBase[1]) / attempts * 100) + "%" : "-";
  const mistakeCount = reviewPool(current).length;
  const streak = [current.day, previousDay(current.day)].includes(current.lastStudyDay) ? current.streak : 0;
  const { batch, sets } = batchInfo(current);
  const total = view === "exam" ? exam?.questions.length || 0 : view === "wrong" ? mistakeCount : 100;
  const completed = view === "exam" ? (exam?.position || 0) + Number(checked) : view === "wrong" ? 0 : batch?.done || 0;


  return <>
    <nav className="tabs" id="studyTabs" inert={busy}>
      <SelectionButtons items={studyTabs} selected={view} onSelect={onPosition} variant="tab" dataAttribute="data-tab" />
    </nav>
    <div className="layout" id="study" inert={busy}>
      <Panel as="main">
        <div className="sectionhead"><div>
          <h2 id="mainTitle">{labels[view]}</h2>
          <div className="muted small" id="mainDesc">{view === "exam" ? "어휘·문법·독해 순서로 푸는 시험 비율 연습" : view === "wrong" ? "4지선다 · 보기 무작위" : `${batch?.cycle || 1}회차 · ${ (batch?.set || 0) + 1} / ${sets} 묶음 · 100문제씩 학습`}</div>
        </div></div>
        <ValueList className="stats" rowClass="stat" items={[
          ["오늘 푼 문제", today, "todayCount"], ["정답률", accuracy, "accuracy"], ["이 등급 오답", mistakeCount, "wrongCount"],
        ]} />
        <div className="sectionhead">
          <span className="small muted" id="qCount">{view === "wrong" ? `현재 오답 ${total}개` : `${completed} / ${total}문항`}</span>
          <span className="small muted" id="levelLabel">{level} {labels[view === "exam" && question ? question.type : view]}</span>
        </div>
        <div className="progress"><i id="bar" style={{ width: total ? `${Math.min(100, completed / total * 100)}%` : "0%" }} /></div>
        {batch && completed === total && <p className="batch-complete" role="status">100문제 묶음 완료! 다음 묶음에서 이어서 학습할 수 있어요.</p>}
        <div id="quiz">
          {question ? <Question profile={current} question={question} busy={busy} onPosition={onPosition} onSelect={onSelect} onAnswer={onAnswer} /> :
            <div className="empty">{view === "exam" ? <>
              시험 비율 연습 완료 · {exam?.correct || 0} / {total} 정답<br />
              <Button variant="secondary" id="restartExam" onClick={() => onPosition("exam", level, "restart")}>새 시험 시작</Button>
            </> : "이 등급에서 복습할 오답이 없어요."}</div>}
        </div>
      </Panel>
      <aside>
        <Panel className="sidebox">
          <h3>학습 등급 선택</h3>
          <div className="levelgrid" id="levels">
            <SelectionButtons items={studyLevels} selected={level} onSelect={newLevel => onPosition(view, newLevel)} variant="level" dataAttribute="data-l" />
          </div>
          <p className="small muted" style={{ margin: "11px 0 0" }}>전체 등급을 지원하며 N2가 기본 선택입니다.</p>
        </Panel>
        <Panel className="sidebox">
          <h3>나의 학습 현황</h3>
          <ValueList rowClass="sideitem" items={[
            ["연속 학습", `${streak}일`, "streak"], ["누적 풀이", `${solved}문제`, "totalSolved"],
            ["정답", `${correct}문제`, "totalCorrect"], ["오답 노트", `${mistakeCount}문제`, "wrongTotal"],
            ["선택 등급", level, "currentLevel"],
          ]} />
          <Button variant="secondary" id="resetAccuracy" disabled={busy} onClick={onResetAccuracy}>정답률 초기화</Button>
        </Panel>
        <Panel className="sidebox">
          <h3>문제은행 안내</h3>
          <p className="small muted" style={{ lineHeight: 1.8, margin: 0 }}>
            등급별 어휘 1,000문항, 문법·독해 각 500문항의 연습 문제입니다. <a href={`${import.meta.env.BASE_URL}question-bank-notice.txt`}>문제은행 출처</a>
          </p>
        </Panel>
      </aside>
    </div>
  </>;
}
