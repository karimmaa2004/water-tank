import type { TrendSample } from "../shared/types/hydraulic.ts";

interface MappedTrendPoint {
  x: number;
  y: number | null;
  valid: boolean;
  quality: TrendSample["quality"];
}

export function drawTrendChart(
  canvas: HTMLCanvasElement,
  rows: TrendSample[],
  isSoftwareGl: boolean,
): void {
  const wrap = canvas.parentElement;
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  if (rect.width < 10 || rect.height < 10) return;
  const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
  const w = Math.round(rect.width * dpr);
  const h = Math.round(rect.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  const padL = 38 * dpr;
  const padR = 10 * dpr;
  const padT = 8 * dpr;
  const padB = 20 * dpr;
  const plotW = w - padL - padR;
  const plotH = Math.max(12, h - padT - padB);

  ctx.font = `500 ${11 * dpr}px "JetBrains Mono", monospace`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  const ticks = [100, 75, 50, 25, 0];
  ticks.forEach((pct) => {
    const y = padT + (1 - pct / 100) * plotH;
    ctx.strokeStyle = "rgba(92, 168, 224, 0.2)";
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();

    ctx.fillStyle = "#b9cede";
    ctx.fillText(`${pct}%`, padL - 6 * dpr, y);
  });

  const cols = 10;
  for (let i = 0; i <= cols; i++) {
    const x = padL + (i / cols) * plotW;
    ctx.strokeStyle = "rgba(92, 168, 224, 0.14)";
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
  }

  if (!rows || rows.length === 0) {
    ctx.font = `600 ${11 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillStyle = "#8fb3cf";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "Collecting persisted historian samples...",
      padL + plotW * 0.5,
      padT + plotH * 0.5,
    );
    return;
  }

  const formatTime = (ms: number): string => {
    const d = new Date(ms);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
  };
  const minMs = rows[0].ms;
  const maxMs = rows[rows.length - 1].ms;
  const spanMs = Math.max(1000, maxMs - minMs);

  ctx.font = `500 ${9.5 * dpr}px "JetBrains Mono", monospace`;
  ctx.fillStyle = "#89abc7";
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  ctx.fillText(formatTime(minMs), padL, padT + plotH + 4 * dpr);
  if (rows.length > 2) {
    ctx.textAlign = "center";
    ctx.fillText(
      formatTime(rows[Math.floor((rows.length - 1) / 2)].ms),
      padL + plotW * 0.5,
      padT + plotH + 4 * dpr,
    );
  }
  ctx.textAlign = "right";
  ctx.fillText(formatTime(maxMs), padL + plotW, padT + plotH + 4 * dpr);

  const mapped: MappedTrendPoint[] = rows.map((r, i) => {
    const x =
      rows.length === 1
        ? padL + plotW
        : maxMs > minMs
          ? padL + ((r.ms - minMs) / spanMs) * plotW
          : padL + (i / Math.max(1, rows.length - 1)) * plotW;
    const valid =
      typeof r.levelPct === "number" &&
      Number.isFinite(r.levelPct) &&
      r.quality !== "BAD";
    const y =
      valid && r.levelPct !== null
        ? padT + (1 - Math.max(0, Math.min(100, r.levelPct)) / 100) * plotH
        : null;
    return { x, y, valid, quality: r.quality };
  });

  // Contiguous valid segments leave visible gaps during BAD/offline intervals
  const segments: MappedTrendPoint[][] = [];
  let curSeg: MappedTrendPoint[] = [];
  mapped.forEach((p) => {
    if (p.valid) {
      curSeg.push(p);
    } else if (curSeg.length > 0) {
      segments.push(curSeg);
      curSeg = [];
    }
  });
  if (curSeg.length > 0) segments.push(curSeg);

  ctx.fillStyle = "rgba(239, 68, 68, 0.55)";
  mapped.forEach((p, idx) => {
    if (!p.valid) {
      const prevX = idx > 0 ? mapped[idx - 1].x : padL;
      const nextX = idx < mapped.length - 1 ? mapped[idx + 1].x : padL + plotW;
      const bw = Math.max(2 * dpr, (nextX - prevX) * 0.5);
      ctx.fillRect(p.x - bw * 0.5, padT + plotH - 3 * dpr, bw, 3 * dpr);
    }
  });

  if (segments.length === 0) {
    ctx.font = `600 ${11 * dpr}px "JetBrains Mono", monospace`;
    ctx.fillStyle = "#fca5a5";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "No valid level samples in window (Quality BAD)",
      padL + plotW * 0.5,
      padT + plotH * 0.5,
    );
    return;
  }

  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, "rgba(41, 182, 246, 0.34)");
  grad.addColorStop(1, "rgba(41, 182, 246, 0.02)");

  let lastValidPt: MappedTrendPoint | null = null;
  segments.forEach((seg) => {
    if (seg.length >= 2) {
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(seg[0].x, padT + plotH);
      seg.forEach((p) => {
        if (p.y !== null) ctx.lineTo(p.x, p.y);
      });
      ctx.lineTo(seg[seg.length - 1].x, padT + plotH);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "#29b6f6";
      ctx.lineWidth = 2.2 * dpr;
      ctx.lineJoin = "round";
      ctx.beginPath();
      seg.forEach((p, idx) => {
        if (p.y === null) return;
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    lastValidPt = seg[seg.length - 1];
  });

  const step = Math.max(1, Math.floor(mapped.length / 16));
  mapped.forEach((p, idx) => {
    if (!p.valid || p.y === null) return;
    const isLast = p === lastValidPt;
    if (!isLast && idx % step !== 0) return;
    ctx.fillStyle = isLast
      ? "#ffffff"
      : p.quality === "UNCERTAIN"
        ? "#f59e0b"
        : "#4cd3ff";
    ctx.beginPath();
    ctx.arc(p.x, p.y, (isLast ? 3.8 : 2.3) * dpr, 0, Math.PI * 2);
    ctx.fill();
  });
}
