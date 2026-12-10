import { useEffect, useRef, useState } from "react";
import { Button } from "../../components/common.jsx";
import { kinds } from "../../data/question-bank/listening.js";

function ListeningAudio({ audio, exam }) {
  const player = useRef(null);
  const [speed, setSpeed] = useState(1);
  const [state, setState] = useState("ready");

  useEffect(() => {
    const element = player.current;
    return () => element.pause();
  }, []);

  function play() {
    const element = player.current;
    if (state === "error") element.load();
    setState("playing");
    element.play().catch(() => setState("error"));
  }

  return <div className="listening-player">
    <audio ref={player} src={audio} preload="none" controls={!exam} aria-label="청해 문제 음성"
      onError={() => setState("error")} onEnded={() => setState("ended")} />
    {exam ? <>
      <Button variant="secondary" onClick={play} disabled={state === "playing" || state === "ended"}>
        {state === "playing" ? "음성 재생 중" : state === "ended" ? "음성 재생 완료" :
          state === "error" ? "다시 시도" : "문제 음성 듣기"}
      </Button>
      <span className="small muted">음원마다 한 번 재생됩니다.</span>
    </> : <label className="small">재생 속도 <select value={speed} onChange={event => {
      const rate = Number(event.target.value);
      player.current.playbackRate = rate;
      setSpeed(rate);
    }}>
      {[0.75, 1, 1.25, 1.5].map(rate => <option key={rate} value={rate}>{rate}배</option>)}
    </select></label>}
    {state === "error" && <p role="alert" className="small">
      음원을 불러오지 못했어요. {!exam && <Button variant="secondary" onClick={play}>다시 시도</Button>}
    </p>}
  </div>;
}

function ListeningPrompt({ question, exam }) {
  const { listening, level } = question;
  const { label, japanese, prompt } = kinds[listening.kind];
  const { picture } = listening;
  const arrowStyle = picture?.box ? {
    left: `${(picture.box[1] + picture.box[3]) / 20}%`, top: `${picture.box[0] / 10}%`,
  } : undefined;
  return <div className="listening-prompt">
    <p className="listening-kind"><strong>{level} · {label}</strong> <span lang="ja">{japanese}</span></p>
    <p>{prompt}</p>
    {picture && <figure className="listening-figure">
      <a href={picture.url} target="_blank" rel="noreferrer" aria-label="상황 그림 확대">
        <img src={picture.url} alt={picture.box ? "화살표가 가리키는 사람의 상황 그림" : "문제의 상황 그림"} />
        {arrowStyle && <span className="listening-arrow" style={arrowStyle} aria-hidden="true">↓</span>}
      </a>
    </figure>}
    <ListeningAudio key={`${exam}:${listening.audio}`} audio={listening.audio} exam={exam} />
    {listening.groupSize > 1 && <p className="small muted">공통 음원 · {listening.position + 1} / {listening.groupSize}번째 질문</p>}
    {listening.question && !listening.spoken && <p className="listening-question" lang="ja">{listening.question}</p>}
  </div>;
}

function ListeningFeedback({ question, selected, order }) {
  const { listening } = question;
  const correct = selected === question.c;
  return <div className="explain listening-feedback">
    <strong>{correct ? "정답입니다." : `정답은 ${order.indexOf(question.c) + 1}번입니다.`}</strong>
    <h4>정답의 근거</h4>
    {listening.feedback.evidence.map((quote, index) => <p key={index} lang="ja">「{quote}」</p>)}
    <p>{listening.feedback.reason}</p>
    <details>
      <summary>일본어 스크립트와 영어 번역</summary>
      {listening.scene && <p lang="ja">{listening.scene}</p>}
      <ol>{listening.lines.map(([speaker, line], index) => <li key={index}>
        <span lang="ja">{speaker} · {line}</span>
        {listening.translation.lines?.[index] && <small lang="en">{listening.translation.lines[index]}</small>}
      </li>)}</ol>
      {listening.question && <p lang="ja">{listening.question}</p>}
    </details>
    <details>
      <summary>정답 및 보기 해설 · 영어</summary>
      <p lang="en">{listening.explanation}</p>
      <ol>{order.map(index => <li key={index}>
        <span lang="ja">{question.a[index]}</span>
        {listening.translation.options?.[index] && <small lang="en">{listening.translation.options[index]}</small>}
        {listening.wrong[index] && <small lang="en">{listening.wrong[index]}</small>}
      </li>)}</ol>
    </details>
  </div>;
}

export { ListeningFeedback, ListeningPrompt };
