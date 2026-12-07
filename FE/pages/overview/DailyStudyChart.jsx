import { useEffect, useRef } from "react";

const millisecondsPerDay = 86_400_000;
const numberFormat = new Intl.NumberFormat("ko-KR", { notation: "compact" });
const playedColor = "#3867e8";
const correctColor = "#16845b";

function draw(canvas, days) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width < 110 || height < 80) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const records = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const start = Date.parse(records[0].day);
  const end = Date.parse(records.at(-1).day);
  const span = Math.round((end - start) / millisecondsPerDay);
  const max = Math.max(1, ...records.map(record => record.solved));
  const magnitude = Math.max(1, 10 ** Math.floor(Math.log10(max / 4)));
  const step = [magnitude, 2 * magnitude, 5 * magnitude, 10 * magnitude].find(value => value >= max / 4);
  const limit = Math.ceil(max / step) * step;
  const left = 51;
  const right = width - (span >= 365 ? 38 : 28);
  const top = 14;
  const bottom = height - 29;
  const x = date => span ? left + (date - start) / (end - start) * (right - left) : (left + right) / 2;
  const y = count => bottom - count / limit * (bottom - top);

  ctx.font = "12px system-ui, sans-serif";
  ctx.fillStyle = "#526078";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let count = 0; count <= limit; count += step) {
    const line = y(count);
    ctx.strokeStyle = "#e6eaf1";
    ctx.beginPath();
    ctx.moveTo(left, line);
    ctx.lineTo(right, line);
    ctx.stroke();
    ctx.fillText(numberFormat.format(count), left - 8, line);
  }

  const intervals = span ? Math.min(span, Math.max(1, Math.floor((right - left) / 70))) : 0;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (let index = 0; index <= intervals; index++) {
    const date = start + (intervals ? Math.round(span * index / intervals) * millisecondsPerDay : 0);
    const iso = new Date(date).toISOString();
    ctx.fillText(span >= 365 ? iso.slice(0, 10) : iso.slice(5, 10), x(date), bottom + 9);
  }

  function series(key, color, dashed) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [4, 4] : []);
    ctx.beginPath();
    let connected = false;
    for (const record of records) {
      const value = record[key];
      if (value === null) {
        connected = false;
        continue;
      }
      const px = x(Date.parse(record.day));
      if (connected) ctx.lineTo(px, y(value));
      else ctx.moveTo(px, y(value));
      connected = true;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    for (const record of records) {
      if (record[key] === null) continue;
      ctx.beginPath();
      ctx.arc(x(Date.parse(record.day)), y(record[key]), dashed ? 2 : 3.5, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  series("solved", playedColor, false);
  series("correct", correctColor, true);
}

export default function DailyStudyChart({ days }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const render = () => draw(canvas, days);
    render();
    const observer = new ResizeObserver(render);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [days]);

  return <div className="daily-study-chart">
    <ul className="daily-study-legend" aria-label="그래프 범례">
      <li className="legend-solved">풀이 수</li><li className="legend-correct">정답 수</li>
    </ul>
    <canvas ref={canvasRef} role="img" aria-label="날짜별 풀이 수와 정답 수 꺾은선 그래프">
      날짜별 수치는 아래에서 확인할 수 있어요.
    </canvas>
  </div>;
}
