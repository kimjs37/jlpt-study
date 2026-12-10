import { useLayoutEffect, useRef } from "react";
import { Button, Form } from "../../components/common.jsx";
import { introductory } from "../../data/question-bank/bank.js";
import { choiceMeaningInfo, plain } from "../../domain/study/meanings.js";
import { batchInfo } from "../../domain/study/model.js";
import { ListeningFeedback, ListeningPrompt } from "./Listening.jsx";
import { questionPrompt } from "../../domain/study/question-prompt.js";

function Japanese({ text = "", level }) {
  function renderRuby(value) {
    return value.split(/(\{[^{}|]+\|[^{}]+\})/g).map((part, index) => {
      if (index % 2 === 0) return part;
      const [word, reading] = part.slice(1, -1).split(/\|(.*)/s);
      return introductory.includes(level) ? <ruby key={index}>{word}<rt>{reading}</rt></ruby> : word;
    });
  }

  return text.split(/(\[\[[^\[\]]+\]\])/g).map((part, index) => index % 2 === 0
    ? renderRuby(part)
    : <u key={index} className="question-target">{renderRuby(part.slice(2, -2))}</u>);
}

export function Question({ profile, question, busy, review = false, onPosition, onSelect, onAnswer }) {
  const { view, level, checked, selected, exam, order } = profile;
  const submit = useRef(null);
  const focusSubmit = useRef(false);
  useLayoutEffect(() => {
    if (focusSubmit.current) submit.current?.focus();
    focusSubmit.current = false;
  }, [selected]);

  const vocabulary = question.type === "vocab";
  const heading = vocabulary ? question.display || question.w : question.s || question.text;
  const headingClass = vocabulary && question.kind !== "문맥 어휘" ? "word" :
    question.type === "reading" ? "readingtext" : "grammarline";
  const testsTarget = question.readingTest || question.orthographyTest || question.kind === "문맥 어휘";
  const showReading = vocabulary && question.r && introductory.includes(level) && (!testsTarget || checked);
  const prompt = questionPrompt(question, view);
  const listening = question.listening;
  const listeningExam = Boolean(listening && view === "exam" && !review);
  const presentation = listening && (listening.optionImages ? " choices-images" : listening.spoken ? " choices-spoken" : "");
  const { batch, size, sets } = batchInfo(profile);
  const finalInBatch = batch?.done === size;
  const finalInExam = view === "exam" && exam.position === exam.questions.length - 1;

  return <>
    {listening ? <ListeningPrompt question={question} exam={listeningExam} /> : <>
      <div className={headingClass} lang="ja"><Japanese text={heading} level={level} /></div>
      {showReading && <div className="reading">{question.r}</div>}
      <div className="question">
        {prompt.language === "ko" ? <div lang="ko">{prompt.text}</div>
          : <div lang="ja"><Japanese text={prompt.text} level={level} /></div>}
        {prompt.japaneseQuestion && <div lang="ja"><Japanese text={prompt.japaneseQuestion} level={level} /></div>}
      </div>
    </>}
    <Form busy={busy} onSubmit={() => onAnswer?.(question)}>
      <div className={`choices${presentation || ""}`}>{order.map((index, position) => {
        const reveal = checked && !listeningExam;
        const status = reveal && index === question.c ? "correct" :
          reveal && selected === index ? "wrong" : selected === index ? "selected" : "";
        return <Button key={index} variant={`choice ${status}`.trim()} data-choice={index}
          aria-pressed={selected === index} disabled={checked} onClick={() => {
            if (busy) return;
            if (selected === index) submit.current?.focus();
            else {
              focusSubmit.current = true;
              onSelect(index);
            }
          }}>
          <span className="num">{position + 1}</span>
          {listening?.optionImages ? <img src={listening.optionImages[index]} alt={question.a[index]} lang="ja" /> :
            (!listening?.spoken || reveal) && <span lang={listening ? "ja" : undefined}><Japanese text={question.a[index]} level={level} /></span>}
        </Button>;
      })}</div>
      {checked && listening && !listeningExam && <ListeningFeedback question={question} selected={selected} order={order} />}
      {checked && !listening && <div className="explain" role="status">
        <strong>{selected === question.c ? "정답입니다." : <>정답 · <Japanese text={question.a[question.c]} level={level} /></>}</strong>
        <br /><Japanese text={question.e} level={level} />
        <h4>선택지 뜻 / 표현 해설</h4>
        <ul className="choice-meanings">{order.map((index, position) => {
          const meaning = choiceMeaningInfo(question, index);
          const word = plain(question.a[index]);
          return <li key={index}><span className="meaning-label">{position + 1}.</span><div><Japanese text={question.a[index]} level={level} /> · {meaning ? <>{meaning.text}{meaning.status !== "ko" && <> <span className="meaning-unverified">(한국어 뜻 보완 필요)</span> <a href={`https://jisho.org/search/${encodeURIComponent(word)}`} target="_blank" rel="noreferrer">사전 확인</a></>}</> : <> <span className="meaning-unverified">뜻 미등록</span> <a href={`https://jisho.org/search/${encodeURIComponent(word)}`} target="_blank" rel="noreferrer">사전 확인</a></>}</div></li>;
        })}</ul>
      </div>}
      {!review && <div className="actions">{checked ? <>
        {view !== "exam" && <Button variant="secondary" id="again" onClick={() => onPosition(view, level, "retry")}>다시 풀기</Button>}
        <Button id="next" onClick={() => onPosition()}>{finalInExam ? "결과 보기" : finalInBatch ? (listening ? (batch.set + 1 === sets ? "다음 회차" : "다음 묶음") : "다음 100문제 묶음") : "다음 문제"}</Button>
      </> : <Button id="submit" type="submit" ref={submit} disabled={selected < 0}>{listeningExam ? "답안 제출" : "정답 확인"}</Button>}</div>}
    </Form>
  </>;
}
