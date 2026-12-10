import { useEffect, useRef, useState } from "react";
import { jsonOptions } from "../../api/records.js";
import { Button, Form, Panel } from "../../components/common.jsx";
import { displayLabels, modes, VocabularyCard } from "./VocabularyCard.jsx";

const filters = {
  all: "모든 어휘", unlearned: "미학습", learning: "학습 중", mastered: "암기 완료",
  bookmarked: "즐겨찾기", review: "복습 대상", due: "오늘 복습할 단어", unmastered: "미암기",
};
const parts = {
  noun: "명사", verb: "동사", adjective: "형용사", adverb: "부사", expression: "표현",
  particle: "조사", conjunction: "접속사", interjection: "감탄사", prefix: "접두사",
  suffix: "접미사", counter: "수사·단위", pronoun: "대명사", other: "기타",
};
const percentFormat = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 });
function percent(number, total) {
  const value = total ? number * 100 / total : 0;
  return value > 0 && value < 0.1 ? "<0.1" : percentFormat.format(value);
}
function useVocabularyData(requests, path, version) {
  const [result, setResult] = useState(null);
  const key = path + ":" + version;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    requests.request(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ key, path, data });
    }, error => {
      if (!controller.signal.aborted) setResult({ key, path, error: error.message });
    });
    return () => controller.abort();
  }, [requests, path, key]);
  if (result?.key === key) return result;
  return result?.path === path && result.data ? { data: result.data } : {};
}

function Entry({ item, preferences, busy, onFlag, onStudy }) {
  return <li className="vocabulary-entry">
    <div className="vocabulary-entry-text">
      {preferences.word && <strong className="vocabulary-word" lang="ja">{item.word}</strong>}
      {preferences.reading && <span lang="ja">{item.reading}</span>}
      {preferences.meaning && <span>{item.meanings.join(" · ")}</span>}
      <small className="muted">{item.parts.map(part => parts[part] ?? part).join(" · ")} | {filters[item.progress.status]}
        {item.progress.nextReviewDay && <> · 복습 예정 <time>{item.progress.nextReviewDay}</time></>}</small>
    </div>
    <div className="vocabulary-actions">
      <Button variant="secondary" aria-pressed={item.progress.bookmarked} disabled={busy}
        onClick={() => onFlag(item, "bookmarked")}>즐겨찾기</Button>
      <Button variant="secondary" aria-pressed={item.progress.review} disabled={busy}
        onClick={() => onFlag(item, "review")}>복습 대상</Button>
      <Button variant="secondary" disabled={busy} onClick={() => onStudy(item, "list",
        item.progress.status === "mastered" ? "learning" : "mastered")}>
        {item.progress.status === "mastered" ? "학습 중으로 변경" : "암기 완료"}
      </Button>
    </div>
  </li>;
}

export default function Vocabulary({ requests, level, disabled, onBusyChange }) {
  const [previousLevel, setPreviousLevel] = useState(level);
  const [group, setGroup] = useState("");
  const [pos, setPos] = useState("");
  const [filter, setFilter] = useState("all");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState("word");
  const [session, setSession] = useState(null);
  const [running, setRunning] = useState(false);
  const busy = disabled || running;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [summaryVersion, setSummaryVersion] = useState(0);
  const [listVersion, setListVersion] = useState(0);
  const [preferences, setPreferences] = useState(null);
  const pendingEvents = useRef(new Map());

  if (previousLevel !== level) {
    setPreviousLevel(level);
    setGroup("");
    resetView();
  }

  const query = new URLSearchParams({ level, pos, filter, q: search, page });
  if (group) query.set("group", group);
  const summary = useVocabularyData(requests, "/summary", summaryVersion);
  const listing = useVocabularyData(requests, session ? null : "?" + query, listVersion);
  const activeLevel = summary.data?.levels.find(row => row.level === level);
  const activeGroup = activeLevel?.groups.find(row => String(row.group) === group);
  const shown = preferences ?? summary.data?.preferences;
  const visibleFields = shown ?? (summary.error ? { word: true, reading: true, meaning: true } : null);
  const data = listing.data;
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  useEffect(() => {
    if (data && page > pageCount) setPage(pageCount);
  }, [data, page, pageCount]);

  function resetView() {
    setSession(null);
    setPage(1);
    setError("");
    setNotice("");
  }

  async function run(action) {
    if (busy) return;
    setRunning(true);
    onBusyChange(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setRunning(false);
      onBusyChange(false);
    }
  }

  function refreshProgress() {
    setSummaryVersion(value => value + 1);
    setListVersion(value => value + 1);
  }

  function updateCard(item, advance) {
    setSession(current => {
      if (!current) return null;
      const items = current.items.map(previous => previous.id === item.id ? item : previous);
      const index = advance ? Math.min(current.index + 1, items.length - 1) : current.index;
      return { ...current, items, index, revealed: index === current.index && current.revealed };
    });
  }

  function startCards() {
    run(async () => {
      const { items } = await requests.request("/cards?" + query);
      if (items.length) setSession({ items, index: 0, mode, revealed: false });
      else setNotice("현재 조건의 암기 카드가 없어요.");
    });
  }

  function flag(item, field) {
    run(async () => {
      const next = await requests.request(`/entries/${item.id}/flags`,
        jsonOptions("PUT", { field, value: !item.progress[field] }));
      updateCard(next, false);
      refreshProgress();
    });
  }

  function study(item, studyMode, result) {
    run(async () => {
      const key = [item.id, studyMode, result].join("/");
      const eventId = pendingEvents.current.get(key) ?? crypto.randomUUID();
      pendingEvents.current.set(key, eventId);
      const next = await requests.request(`/entries/${item.id}/study`,
        jsonOptions("POST", { eventId, mode: studyMode, result }));
      pendingEvents.current.delete(key);
      if (filter === "due" && session) {
        const remaining = session.items.filter(card => card.id !== item.id);
        setSession(remaining.length ? { ...session, items: remaining, revealed: false,
          index: Math.min(session.index, remaining.length - 1) } : null);
      } else updateCard(next, true);
      refreshProgress();
      setNotice(`${item.word} · 다음 복습 ${next.progress.nextReviewDay}`);
    });
  }

  function toggleDisplay(field) {
    run(async () => {
      const value = !shown[field];
      setPreferences({ ...shown, [field]: value });
      try {
        setPreferences(await requests.request("/preferences", jsonOptions("PUT", { field, value })));
      } catch (failure) {
        setPreferences(preferences);
        throw failure;
      }
    });
  }

  return <section className="vocabulary" aria-labelledby="vocabulary-title">
    <nav aria-label="학습 화면 이동" className="vocabulary-actions" inert={busy}>
      <a className="tab" href="#">문제 풀이</a>
      <a className="tab" href="#progress">나의 학습현황</a>
    </nav>
    <Panel as="section">
      <h2 id="vocabulary-title">어휘공부</h2>
      <p className="muted">공개 자료를 바탕으로 구성한 자체 학습용 어휘입니다. JLPT 공식 어휘 목록과는 별개입니다.</p>
      {summary.error ? <p className="error" role="alert">{summary.error}
        <Button variant="secondary" onClick={() => setSummaryVersion(value => value + 1)}>다시 불러오기</Button>
      </p> : !summary.data ? <p role="status">학습 현황을 불러오는 중이에요.</p> : <>
        <dl className="vocabulary-stats">
          {[
            ["전체", summary.data.totals.total], ["학습", summary.data.totals.studied],
            ["암기 완료", summary.data.totals.mastered], ["미학습", summary.data.totals.unlearned],
            ["복습 대상", summary.data.totals.review], ["오늘 학습", summary.data.totals.today],
            ["전체 암기율", percent(summary.data.totals.mastered, summary.data.totals.total) + "%"],
          ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString("ko-KR")}</dd></div>)}
        </dl>
        {activeLevel && <p className="muted small">
          선택 등급 {activeLevel.total.toLocaleString("ko-KR")}개 · 학습 {percent(activeLevel.studied, activeLevel.total)}% ·
          {" "}암기 {activeLevel.mastered.toLocaleString("ko-KR")}개
        </p>}
      </>}
    </Panel>

    <Panel as="section" aria-label="어휘 검색 및 학습 설정">
      <Form className="vocabulary-toolbar" busy={busy} onSubmit={() => { setSearch(draft); resetView(); }}>
        <label className="vocabulary-search">어휘 검색
          <input type="search" value={draft} maxLength={100} placeholder="일본어 표기, 읽는 법, 한국어 뜻"
            onChange={event => setDraft(event.target.value)} />
        </label>
        <Button type="submit" disabled={busy}>검색</Button>
      </Form>
      <fieldset className="vocabulary-controls" disabled={busy}>
        <legend>조회 조건</legend>
        <label>학습 묶음
          <select value={group} onChange={event => { setGroup(event.target.value); resetView(); }}>
            <option value="">전체 묶음</option>
            {(activeLevel?.groups ?? []).map(row => <option key={row.group} value={row.group}>
              {row.group}번 · 학습 {percent(row.studied, row.total)}% · 암기 {row.mastered}/{row.total}
            </option>)}
          </select>
        </label>
        <label>품사
          <select value={pos} onChange={event => { setPos(event.target.value); resetView(); }}>
            <option value="">전체 품사</option>
            {Object.entries(parts).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>학습 상태
          <select value={filter} onChange={event => { setFilter(event.target.value); resetView(); }}>
            {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </fieldset>
      {activeGroup && <div className="vocabulary-toolbar">
        <span>묶음 {activeGroup.group} · 학습 {activeGroup.studied}/{activeGroup.total} · 암기 {activeGroup.mastered}/{activeGroup.total}</span>
        {activeGroup.studied === activeGroup.total && activeLevel.groups.some(row => row.group === activeGroup.group + 1) &&
          <Button variant="secondary" disabled={busy} onClick={() => { setGroup(String(activeGroup.group + 1)); resetView(); }}>다음 묶음</Button>}
      </div>}
      <div className="vocabulary-toolbar">
        <fieldset className="vocabulary-controls" disabled={busy || !shown}>
          <legend>목록 표시</legend>
          {Object.entries(displayLabels).map(([key, label]) => <label className="vocabulary-toggle" key={key}>
            <input type="checkbox" checked={Boolean(shown?.[key])} onChange={() => toggleDisplay(key)} />{label}
          </label>)}
        </fieldset>
        <div className="vocabulary-actions">
          <label>카드 학습 방식
            <select value={mode} disabled={busy || Boolean(session)} onChange={event => setMode(event.target.value)}>
              {Object.entries(modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {session ? <Button variant="secondary" disabled={busy} onClick={() => setSession(null)}>목록으로</Button>
            : <Button disabled={busy} onClick={startCards}>암기 카드 시작</Button>}
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </Panel>

    {session ? <VocabularyCard session={session} busy={busy} onStudy={study} onFlag={flag}
      onMove={delta => { setNotice(""); setSession(current => ({ ...current, revealed: false, index: current.index + delta })); }}
      onReveal={() => setSession(current => ({ ...current, revealed: !current.revealed }))} /> :
      <Panel as="section" aria-label="어휘 목록">
        {listing.error ? <p className="error" role="alert">{listing.error}
          <Button variant="secondary" onClick={() => setListVersion(value => value + 1)}>다시 불러오기</Button>
        </p> : !data || !visibleFields ? <p role="status">어휘를 불러오는 중이에요.</p> :
          data.items.length === 0 ? <p>조건에 맞는 어휘가 없어요.</p> : <>
            <p className="muted" role="status">{data.total.toLocaleString("ko-KR")}개 어휘</p>
            <ul className="vocabulary-list">{data.items.map(item =>
              <Entry key={item.id} item={item} preferences={visibleFields} busy={busy} onFlag={flag} onStudy={study} />)}
            </ul>
            {pageCount > 1 && <nav className="vocabulary-actions vocabulary-pagination" aria-label="어휘 목록 페이지">
              <Button variant="secondary" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>이전</Button>
              <span>{page} / {pageCount}</span>
              <Button variant="secondary" disabled={busy || page >= pageCount} onClick={() => setPage(page + 1)}>다음</Button>
            </nav>}
          </>}
      </Panel>}
    <p className="muted"><a href="./vocabulary-notice.txt">어휘 데이터 출처 및 라이선스</a></p>
  </section>;
}
