import { useCallback, useEffect, useRef, useState } from "react";
import { jsonOptions, requestApi, requestRecord } from "../../api/records.js";
import { loadQuestionBank } from "../../data/question-bank/bank.js";
import { changePosition, importLegacy, resetStudyProgress, restoreProfile, submitAnswer } from "../../domain/study/model.js";
import { isSession, readSession, writeSession } from "../../storage/session.js";

export function useStudySession() {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [register, setRegister] = useState(false);
  const [session, setSession] = useState(null);
  const activeSession = useRef(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [status, setStatus] = useState({ message: "회원가입 또는 로그인하면 계정의 학습 기록을 이어서 공부할 수 있어요." });

  const updateSession = useCallback(next => {
    activeSession.current = next;
    setSession(next);
  }, []);

  const clearSession = useCallback(() => {
    writeSession(null);
    updateSession(null);
  }, [updateSession]);

  const expireSession = useCallback(token => {
    if (activeSession.current?.token !== token) return;
    clearSession();
    setStatus({ message: "로그인 세션이 만료됐어요. 다시 로그인해 주세요.", error: true });
  }, [clearSession]);

  const run = useCallback(async (message, operation, fallback, restoringSession = false) => {
    if (pending.current) return;
    const token = activeSession.current?.token;
    pending.current = true;
    setBusy(true);
    setStatus({ message });
    try {
      await operation();
    } catch (error) {
      if (token !== activeSession.current?.token) return;
      if (error?.status === 401 && (token || restoringSession)) clearSession();
      setStatus({ message: error?.message || fallback, error: true });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [clearSession]);

  function load() {
    const username = name.trim().normalize("NFC");
    if (!username || !password || pending.current) return;
    return run("계정을 확인하는 중이에요.", async () => {
      const auth = await requestApi(register ? "register" : "login", jsonOptions("POST", { username, password }));
      setPassword("");
      await restoreSession(auth);
    }, "로그인에 실패했어요.");
  }

  const restoreSession = useCallback(async auth => {
    if (!isSession(auth)) throw new Error("로그인 응답을 확인해 주세요.");
    const [record] = await Promise.all([requestRecord(auth.token), loadQuestionBank()]);
    if (!Number.isSafeInteger(record?.revision) || record.revision < 0 ||
        (record.state !== null && (!record.state || typeof record.state !== "object" || Array.isArray(record.state)))) {
      throw new Error("학습 기록 응답을 확인해 주세요.");
    }
    const profile = restoreProfile(record.state);
    writeSession(auth);
    updateSession({ username: auth.username, token: auth.token, revision: record.revision,
      dailyRevision: record.revision, profile });
    setName(auth.username);
    setStatus({ message: record.revision ? `${auth.username}님의 기록을 불러왔어요.` : `${auth.username}님, 첫 학습을 시작해 보세요.` });
  }, [updateSession]);

  function logout() {
    const current = activeSession.current;
    if (!current || pending.current) return;
    return run("로그아웃하는 중이에요.", async () => {
      await requestApi("logout", { method: "POST" }, current.token);
      if (activeSession.current?.token !== current.token) return;
      clearSession();
      setPassword("");
      setRegister(false);
      setStatus({ message: "로그아웃했어요." });
    }, "로그아웃에 실패했어요.");
  }

  function save(profile, activity) {
    const current = activeSession.current;
    if (!profile || !current || pending.current) return;
    const { username, revision, token } = current;
    return run(`${username}님의 기록을 저장하는 중이에요.`, async () => {
      const record = await requestRecord(token, jsonOptions("PUT", { revision, state: profile, activity }));
      if (activeSession.current?.token !== token) return;
      if (!Number.isSafeInteger(record?.revision) || record.revision <= revision) {
        throw new Error("학습 기록 저장 응답을 확인해 주세요.");
      }
      updateSession({ ...current, revision: record.revision, profile,
        dailyRevision: activity === "position" ? current.dailyRevision : record.revision });
      setStatus({ message: activity === "position" && profile.level !== current.profile.level ? `학습 등급을 ${profile.level}로 변경했어요.` :
        `${username}님의 학습 기록이 저장됐어요.` });
    }, "저장에 실패했어요. 같은 동작을 다시 시도해 주세요.");
  }

  function saveLegacy(record) {
    const current = activeSession.current;
    if (!current || current.profile.solved !== 0 || pending.current) return;
    const profile = importLegacy(record);
    if (profile) return save(profile, "import");
    setStatus({ message: "이전 JLPT PASS에서 내보낸 기록 파일을 선택해 주세요." });
  }

  async function readLegacyFile(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || pending.current) return;
    const current = activeSession.current;
    try {
      if (file.size > 1_000_000) throw new Error();
      const record = JSON.parse(await file.text());
      if (activeSession.current === current) saveLegacy(record);
    } catch {
      if (activeSession.current === current) setStatus({ message: "올바른 JSON 학습 기록 파일을 선택해 주세요." });
    }
  }

  function selectAnswer(selected) {
    const current = activeSession.current;
    if (current && !pending.current && !current.profile.checked) {
      updateSession({ ...current, profile: { ...current.profile, selected } });
    }
  }

  function selectPosition(view, level, action) {
    const current = activeSession.current;
    if (!current || pending.current) return;
    const next = changePosition(current.profile, view, level, action);
    if (next.view === "exam" && !next.questionId) return save(next, "position");
    updateSession({ ...current, profile: next });
  }

  function selectLevel(level) {
    const current = activeSession.current;
    if (!current || pending.current || level === current.profile.level) return;
    return save(changePosition(current.profile, current.profile.view, level), "position");
  }

  function answer(question) {
    const current = activeSession.current;
    if (current && !pending.current) return save(submitAnswer(current.profile, question), "answer");
  }

  function resetAccuracy() {
    const current = activeSession.current;
    if (!current || pending.current) return;
    if (window.confirm("이 계정의 모든 등급·분류의 풀이 기록, 오답노트, 일자별 기록을 삭제할까요? 현재 등급의 첫 문제부터 다시 시작합니다.")) {
      save(resetStudyProgress(current.profile), "reset");
    }
  }

  useEffect(() => {
    const auth = readSession();
    if (auth) {
      run("학습 기록을 불러오는 중이에요.", () => restoreSession(auth), "학습 기록을 불러오지 못했어요.", true)
        .finally(() => setRestoring(false));
    } else {
      setRestoring(false);
      loadQuestionBank().catch(() => {});
    }
  }, [restoreSession, run]);

  return {
    name, setName, password, setPassword, register, setRegister, session, busy, restoring, status, expireSession,
    load, logout, saveLegacy, readLegacyFile, selectLevel, selectPosition, selectAnswer, answer, resetAccuracy,
  };
}
