import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Button, Panel, SelectionButtons } from "./components/common.jsx";
import { AccountForm } from "./pages/account/AccountForm.jsx";
import { useStudySession } from "./pages/account/use-study-session.js";
import { createAccountRequests } from "./api/account-requests.js";
import { suggestionPagePath } from "./api/suggestions.js";
import { levels } from "./data/question-bank/bank.js";
import { localLegacyRecord } from "./storage/legacy-record.js";

const loadStudy = () => import("./pages/study/Study.jsx").then(({ Study }) => ({ default: Study }));
const Study = lazy(loadStudy);
const loadSuggestions = () => import("./pages/suggestions/Suggestions.jsx");
const Suggestions = lazy(loadSuggestions);
const loadOverview = () => import("./pages/overview/StudyOverview.jsx");
const StudyOverview = lazy(loadOverview);
const Vocabulary = lazy(() => import("./pages/vocabulary/Vocabulary.jsx"));
const studyLevels = levels.map(level => [level, level]);

function routeFromHash() {
  if (location.hash === "#suggestions") return "suggestions";
  if (location.hash === "#progress") return "progress";
  if (location.hash === "#vocabulary") return "vocabulary";
  return "study";
}

export function App() {
  const {
    name, setName, password, setPassword, register, setRegister, session, busy, restoring, status, expireSession,
    load, logout, saveLegacy, readLegacyFile, selectLevel, selectPosition, selectAnswer, answer, resetAccuracy,
  } = useStudySession();
  const [route, setRoute] = useState(routeFromHash);
  const [vocabularyBusy, setVocabularyBusy] = useState(false);
  const level = session?.profile.level;

  useEffect(() => {
    const syncPage = () => setRoute(routeFromHash());
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  const token = session?.token;
  const dailyRevision = session?.dailyRevision;
  const suggestionRequests = useMemo(() => token ? createAccountRequests("suggestions", token, expireSession) : null, [token, expireSession]);
  const vocabularyRequests = useMemo(() => token ? createAccountRequests("vocabulary", token, expireSession) : null,
    [token, expireSession]);
  const dailyRequests = useMemo(() => token ? createAccountRequests("progress/daily", token, expireSession) : null,
    [token, expireSession, dailyRevision]);
  const preloadSuggestions = useCallback(() => {
    if (!suggestionRequests) return;
    loadSuggestions().catch(() => {});
    suggestionRequests.prefetch(suggestionPagePath(1));
  }, [suggestionRequests]);
  const preloadOverview = useCallback(() => {
    if (!dailyRequests) return;
    loadOverview().catch(() => {});
    dailyRequests.prefetch("");
  }, [dailyRequests]);

  useEffect(() => {
    if (route === "suggestions") preloadSuggestions();
    if (route === "progress") preloadOverview();
  }, [route, preloadSuggestions, preloadOverview]);

  return <div className="app">
    <header className="app-header">
      <div><div className="brand">JLPT <span>PASS</span></div><div className="sub">일본어 능력시험 합격 학습 플랫폼</div></div>
      {session && <fieldset className="study-level-control" disabled={busy || vocabularyBusy}>
        <legend>학습 등급</legend>
        <div className="levelgrid">
          <SelectionButtons items={studyLevels} selected={level} onSelect={selectLevel}
            variant="level" dataAttribute="data-study-level" />
        </div>
      </fieldset>}
    </header>
    <section className="hero">
      <div><h1>오늘도 한 단계 합격에 가까워지기</h1><p>N5부터 N1까지, 어휘 · 문법 · 독해 · 청해를 체계적으로 학습하세요.</p></div>
    </section>
    <Panel className="profile">
      {session ? <div className="account-bar"><strong>{session.username}님</strong><Button variant="secondary" disabled={busy} onClick={logout}>로그아웃</Button></div> : !restoring && <AccountForm
        name={name} password={password} register={register} busy={busy}
        onName={setName} onPassword={setPassword} onSubmit={load}
        onToggle={() => { setRegister(!register); setPassword(""); }}
      />}
      <p className={status.error ? "muted error" : "muted"} id="profileStatus" role="status">{status.message}</p>
      {route === "study" && session?.profile.solved === 0 && <details id="legacyImport" className="profile__import">
        <summary>이전 브라우저 기록 가져오기</summary>
        {localLegacyRecord() && <Button variant="secondary" id="importLocal" disabled={busy}
          onClick={() => saveLegacy(localLegacyRecord())}>이 브라우저의 기록 가져오기</Button>}
        <label htmlFor="importFile">기록 파일 (JSON)</label>
        <input id="importFile" type="file" accept=".json,application/json" disabled={busy} onChange={readLegacyFile} />
      </details>}
    </Panel>
    {route === "study" && !session && !restoring && <nav aria-label="학습 화면 이동">
      <a className="tab" href="#vocabulary">어휘공부</a>
    </nav>}
    {route === "vocabulary" && <Suspense fallback={<p role="status">어휘공부를 여는 중이에요.</p>}>
      {session ? <Vocabulary key={session.token} requests={vocabularyRequests} level={level}
        disabled={busy} onBusyChange={setVocabularyBusy} /> :
        !restoring && <Panel><h2>어휘공부</h2><p>로그인하면 어휘를 공부하고 암기 기록을 저장할 수 있어요.</p>
          <a className="tab" href="#">문제 풀이</a>
        </Panel>}
    </Suspense>}
    {route === "suggestions" && <>
      <nav className="suggestions-navigation" aria-label="학습 화면 이동">
        <a className="secondary suggestions-back" href="#">학습 화면으로</a>
      </nav>
      <Suspense fallback={<p role="status">건의게시판을 여는 중이에요.</p>}>
        {session ? <Suggestions key={session.token} requests={suggestionRequests} /> :
          !restoring && <Panel><p>로그인하면 건의게시판을 이용할 수 있어요.</p></Panel>}
      </Suspense>
    </>}
    {route === "progress" && <Suspense fallback={<p role="status">학습현황을 여는 중이에요.</p>}>
      {session ? <StudyOverview key={session.token} profile={session.profile} busy={busy}
        historyKey={dailyRevision} requests={dailyRequests} onReset={resetAccuracy} /> :
        !restoring && <Panel className="study-overview-signin">
          <p>로그인하면 나의 학습현황을 볼 수 있어요.</p><a className="tab" href="#">학습 화면으로</a>
        </Panel>}
    </Suspense>}
    {session && route === "study" && <Suspense fallback={<p role="status">학습 화면을 여는 중이에요.</p>}><Study profile={session.profile} busy={busy}
      onPosition={selectPosition}
      onSelect={selectAnswer}
      onAnswer={answer}
      onOverviewIntent={preloadOverview}
      onSuggestionsIntent={preloadSuggestions}
    /></Suspense>}
    <footer>JLPT PASS · 학습 기록은 로그인한 계정별로 저장됩니다.</footer>
  </div>;
}
