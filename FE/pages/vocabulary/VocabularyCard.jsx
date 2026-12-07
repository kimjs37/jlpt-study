import { Button, Panel } from "../../components/common.jsx";

export const modes = {
  word: "일본어 표기 → 읽는 법 · 뜻",
  reading: "읽는 법 → 일본어 표기 · 뜻",
  meaning: "한국어 뜻 → 일본어 표기 · 읽는 법",
};
export const displayLabels = { word: "일본어 표기", reading: "읽는 법", meaning: "한국어 뜻" };

export function VocabularyCard({ session, busy, onMove, onReveal, onStudy, onFlag }) {
  const { items, index, mode, revealed } = session;
  const item = items[index];
  const values = { word: item.word, reading: item.reading, meaning: item.meanings.join(" · ") };
  return <Panel as="section" className="vocabulary-card" aria-label="암기 카드">
    <div className="vocabulary-toolbar">
      <span>카드 {index + 1} / {items.length}</span>
      <Button variant="secondary" aria-pressed={item.progress.bookmarked} disabled={busy}
        onClick={() => onFlag(item, "bookmarked")}>즐겨찾기</Button>
    </div>
    <progress value={index + 1} max={items.length} aria-label="암기 카드 진행 위치" />
    <button type="button" className="vocabulary-card-face" aria-expanded={revealed} onClick={onReveal}>
      <span className="muted">{displayLabels[mode]}</span>
      <strong lang={mode === "meaning" ? "ko" : "ja"}>{values[mode]}</strong>
      {revealed ? Object.entries(values).filter(([field]) => field !== mode).map(([field, value]) =>
        <span key={field}><span className="muted">{displayLabels[field]} </span>
          <span lang={field === "meaning" ? "ko" : "ja"}>{value}</span>
        </span>) : <span className="muted">카드를 눌러 확인</span>}
    </button>
    <div className="vocabulary-toolbar">
      <div className="vocabulary-actions">
        <Button variant="secondary" disabled={busy || !revealed} onClick={() => onStudy(item, mode, "learning")}>복습 필요</Button>
        <Button disabled={busy || !revealed} onClick={() => onStudy(item, mode, "mastered")}>암기 완료</Button>
      </div>
      <div className="vocabulary-actions">
        <Button variant="secondary" disabled={busy || index === 0} onClick={() => onMove(-1)}>이전</Button>
        <Button variant="secondary" disabled={busy || index + 1 === items.length} onClick={() => onMove(1)}>다음</Button>
      </div>
    </div>
  </Panel>;
}
