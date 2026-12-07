import { useEffect, useRef, useState } from "react";
import { Button, Panel, ValueList } from "../../components/common.jsx";
import { labels } from "../../data/question-bank/bank.js";
import { accuracyLabel, onCurrentDay, studyOverview, studySummary } from "../../domain/study/model.js";
import DailyStudyChart from "./DailyStudyChart.jsx";
import { useCachedAccountData } from "../../api/use-cached-account-data.js";

const numberFormat = new Intl.NumberFormat("ko-KR");
const count = value => `${numberFormat.format(value)}문제`;

function ProgressValue({ completed, total, label }) {
  return <div className="study-progress-value">
    <span>{numberFormat.format(completed)} / {numberFormat.format(total)}문제</span>
    <progress value={completed} max={total} aria-label={label} />
  </div>;
}

function DailyStudy({ requests, currentDay, solvedToday }) {
  const [pages, setPages] = useState([""]);
  const [latest, setLatest] = useState(null);
  const [showValues, setShowValues] = useState(false);
  const before = pages.at(-1);
  const path = before ? `?before=${before}` : "";

  const { data, error, retry } = useCachedAccountData(requests, path, before ? undefined : setLatest);
  const recent = before ? latest : data ?? latest;
  const today = recent?.days.find(record => record.day === currentDay) ??
    { day: currentDay, solved: solvedToday, correct: solvedToday === 0 ? 0 : null };
  const days = data && !before && !data.days.some(record => record.day === currentDay) ? [today, ...data.days] : data?.days;
  return <Panel as="section" aria-labelledby="daily-study-title">
    <h3 id="daily-study-title">일자별 학습현황</h3>
    <div className="daily-study-today" aria-label="오늘의 학습기록" role="group">
      <div><strong>오늘의 학습기록</strong><time dateTime={currentDay}>{currentDay}</time></div>
      <dl><dt>풀이</dt><dd>{count(today.solved)}</dd></dl>
      <dl><dt>정답</dt><dd>{today.correct === null ? "미기록" : count(today.correct)}</dd></dl>
    </div>
    {!data ? error ? <div>
      <p className="study-overview-error" role="alert">{error}</p>
      <Button variant="secondary" onClick={retry}>다시 시도</Button>
    </div> : <p className="muted" role="status">일자별 기록을 불러오는 중이에요.</p> :
      days.length ? <>
        <DailyStudyChart days={days} />
        <details className="daily-study-values" open={showValues} onToggle={event => setShowValues(event.currentTarget.open)}>
          <summary>일자별 수치 보기</summary>
          <table className="study-overview-table">
            <thead><tr><th scope="col">날짜</th><th scope="col">풀이</th><th scope="col">정답</th><th scope="col">정답률</th></tr></thead>
            <tbody>{days.map(day => <tr key={day.day}>
              <th scope="row"><time dateTime={day.day}>{day.day === currentDay ? "오늘" : day.day}</time></th>
              <td>{numberFormat.format(day.solved)}</td>
              <td>{day.correct === null ? "미기록" : numberFormat.format(day.correct)}</td>
              <td>{day.correct === null ? "–" : accuracyLabel(day.solved, day.correct)}</td>
            </tr>)}</tbody>
          </table>
        </details>
        {(pages.length > 1 || data.nextBefore) && <nav className="study-daily-pages" aria-label="일자별 기록 페이지">
          <Button variant="secondary" disabled={pages.length === 1} onClick={() => setPages(pages.slice(0, -1))}>최근 기록</Button>
          <span role="status">{pages.length} 페이지</span>
          <Button variant="secondary" disabled={!data.nextBefore}
            onClick={() => setPages([...pages, data.nextBefore])}>이전 기록</Button>
        </nav>}
      </> : <p className="muted">아직 일자별 학습 기록이 없어요.</p>}
  </Panel>;
}

export default function StudyOverview({ profile, busy, historyKey, requests, onReset }) {
  const current = onCurrentDay(profile);
  const { accuracy, streak, mistakeCount } = studySummary(current);
  const overview = studyOverview(current);
  const selectedLevel = overview.find(row => row.level === current.level);
  const heading = useRef(null);
  useEffect(() => { heading.current?.focus(); }, []);

  return <>
    <nav className="tabs" aria-label="학습 메뉴">
      <a className="tab" href="#">학습 화면으로</a>
    </nav>
    <main id="progress" className="study-overview" aria-labelledby="study-overview-title">
      <Panel as="section" aria-labelledby="study-overview-title">
        <div className="sectionhead">
          <h2 id="study-overview-title" ref={heading} tabIndex={-1}>나의 학습현황</h2>
          <Button variant="secondary" disabled={busy} onClick={onReset}>풀이 기록 초기화</Button>
        </div>
        <ValueList className="stats study-overview-stats" rowClass="stat" items={[
          ["누적 풀이", count(current.solved), "totalSolved"],
          ["누적 정답", count(current.correct), "totalCorrect"],
          ["정답률", accuracy, "overviewAccuracy"],
          ["오늘 푼 문제", count(current.today), "overviewToday"],
          ["연속 학습", `${streak}일`, "streak"],
          ["선택 등급 오답 노트", count(mistakeCount), "wrongTotal"],
        ]} />
      </Panel>
      <div className="study-overview-levels">
        <Panel as="section" aria-labelledby="study-level-summary-title">
          <h3 id="study-level-summary-title">등급별 진행 상태</h3>
          <p className="small muted">분류별 현재 회차의 완료 문항을 합산했어요.</p>
          <table className="study-overview-table">
            <thead><tr><th scope="col">등급</th><th scope="col">진도</th><th scope="col">오답 노트</th></tr></thead>
            <tbody>{overview.map(row => <tr key={row.level}>
              <th scope="row">{row.level}</th>
              <td><ProgressValue {...row} label={`${row.level} 전체 진도`} /></td>
              <td>{count(row.mistakes)}</td>
            </tr>)}</tbody>
          </table>
        </Panel>
        <Panel as="section" aria-labelledby="study-category-summary-title">
          <h3 id="study-category-summary-title">분류별 진행 상태</h3>
          <p className="small muted">오답노트 비율은 분류 전체 문항 수를 기준으로 계산해요.</p>
          <table className="study-overview-table">
            <thead><tr><th scope="col">분류</th><th scope="col">진도</th><th scope="col">오답 노트</th></tr></thead>
            <tbody>{selectedLevel.categories.map(category => <tr key={category.part}>
              <th scope="row">
                {labels[category.part]}{category.isWeak && <span className="study-weak-badge">약점</span>}
                <span className="small muted study-cycle">{category.cycle}회차</span>
              </th>
              <td><ProgressValue {...category} label={`${current.level} ${labels[category.part]} 진도`} /></td>
              <td>
                {count(category.mistakes)}
                <span className="small muted study-cycle">{(category.mistakes / category.total * 100).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}%</span>
              </td>
            </tr>)}</tbody>
          </table>
        </Panel>
      </div>
      <DailyStudy key={historyKey} requests={requests} currentDay={current.day} solvedToday={current.today} />
    </main>
  </>;
}
