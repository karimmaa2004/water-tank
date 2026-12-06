import type { SensorId } from "../shared/types/hydraulic.ts";
import type { DB1PlcState } from "../shared/types/plc.ts";
import type { ScadaDomRefs } from "./domRefs.ts";
import type {
  HydraulicsFrameSnapshot,
  UiSensorView,
  UiValveView,
} from "./hydraulicsBridge.ts";
import type { ScadaSimState } from "./scadaState.ts";

type PidAction =
  | { type: "selectSensor"; sensorId: SensorId }
  | { type: "togglePump" }
  | { type: "toggleValve"; tag: string };

interface PidHitbox {
  x: number;
  y: number;
  w: number;
  h: number;
  action: PidAction;
}

export interface PidRendererDeps {
  dom: ScadaDomRefs;
  sim: ScadaSimState;
  plcState: DB1PlcState;
  isRealPlcMode: () => boolean;
  getTiaTag: (tagName: string) => unknown;
  setTiaTag: (tagName: string, value: unknown) => boolean;
  onSyncUiControls: () => void;
}

export interface PidRenderer {
  drawPidSchematic: (
    hyd: HydraulicsFrameSnapshot,
    dt: number,
    elapsedSec: number,
  ) => void;
}

function pidQualityColor(sensor: UiSensorView | undefined, badHw: boolean): string {
  if (badHw || !sensor || sensor.quality === "BAD" || sensor.scadaValue === null) {
    return "#ef4444";
  }
  if (sensor.quality === "UNCERTAIN") return "#f59e0b";
  return "#22c55e";
}

function pidValveColor(v: UiValveView | undefined): string {
  if (!v || v.fault || v.state === "FAULT") return "#ef4444";
  if (v.state === "OPENING") return "#38bdf8";
  if (v.state === "CLOSING") return "#f59e0b";
  if (v.actualPct > 98) return "#22c55e";
  if (v.actualPct > 0.5) return "#10b981";
  return "#ef4444";
}

export function createPidRenderer(deps: PidRendererDeps): PidRenderer {
  const { dom, sim, plcState } = deps;
  const pidHitboxes: PidHitbox[] = [];

  function getPidSafeStageBounds(W: number, H: number) {
    if (!sim.hudVisible) {
      return {
        x: 18,
        y: 18,
        w: Math.max(240, W - 36),
        h: Math.max(220, H - 36),
      };
    }
    const topEl = dom.topHeader;
    const topRect = topEl ? topEl.getBoundingClientRect() : null;
    const leftRect = sim.leftBarVisible ? dom.leftZone.getBoundingClientRect() : null;
    const rightOpen = dom.rightColumn.style.display !== "none";
    const rightRect = rightOpen ? dom.rightColumn.getBoundingClientRect() : null;
    const botRect = sim.bottomPanelsVisible
      ? dom.bottomCards.getBoundingClientRect()
      : null;

    const padL =
      W <= 820
        ? 14
        : leftRect && leftRect.width > 10
          ? leftRect.right + 14
          : 18;
    const padR =
      W <= 820
        ? W - 14
        : rightRect && rightRect.width > 10
          ? rightRect.left - 14
          : W - 18;
    const padT =
      topRect && topRect.height > 10 ? topRect.bottom + 12 : 84;
    const padB =
      W <= 820
        ? H - 14
        : botRect && botRect.height > 10
          ? botRect.top - 12
          : H - 18;

    return {
      x: padL,
      y: padT,
      w: Math.max(220, padR - padL),
      h: Math.max(180, padB - padT),
    };
  }

  function drawPidSchematic(
    hyd: HydraulicsFrameSnapshot,
    _dt: number,
    elapsedSec: number,
  ): void {
    const c = dom.pidCanvas;
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (W < 20 || H < 20) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cw = Math.round(W * dpr);
    const ch = Math.round(H * dpr);
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = "#061321";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.045)";
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, H);
      ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(W, gy);
      ctx.stroke();
    }

    const bounds = getPidSafeStageBounds(W, H);
    const LOG_W = 1000;
    const LOG_H = 600;
    const sc = Math.min(bounds.w / LOG_W, bounds.h / LOG_H);
    const ox = bounds.x + (bounds.w - LOG_W * sc) * 0.5;
    const oy = bounds.y + (bounds.h - LOG_H * sc) * 0.5;

    pidHitboxes.length = 0;
    const registerHit = (
      lx: number,
      ly: number,
      lw: number,
      lh: number,
      action: PidAction,
    ) => {
      pidHitboxes.push({
        x: ox + lx * sc,
        y: oy + ly * sc,
        w: lw * sc,
        h: lh * sc,
        action,
      });
    };

    ctx.translate(ox, oy);
    ctx.scale(sc, sc);

    ctx.fillStyle = "rgba(8, 23, 39, 0.86)";
    ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(10, 8, LOG_W - 20, LOG_H - 16, 10);
    ctx.fill();
    ctx.stroke();

    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = "#7dd3fc";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      "P&ID SCHEMATIC · TK-101 WATER TANK & CENTRIFUGAL PUMP SKID",
      28,
      28,
    );

    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillStyle = "#4ade80";
    ctx.textAlign = "right";
    ctx.fillText("2D PLAN ACTIVE · 3D WEBGL PAUSED", LOG_W - 28, 28);

    const vl = hyd.valvesList;
    const sen = hyd.sensors;
    const badHw = hyd.realMode && !hyd.hwConnected;
    const flowPhase = sim.flowPhase;

    const drawPipe = (
      pts: ReadonlyArray<readonly [number, number]>,
      active: boolean,
      dashed = false,
      width = 7,
    ) => {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (dashed) ctx.setLineDash([8, 6]);
      ctx.strokeStyle = active ? "#0ea5e9" : "#334155";
      ctx.lineWidth = width;
      ctx.beginPath();
      pts.forEach((p, idx) =>
        idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]),
      );
      ctx.stroke();

      ctx.strokeStyle = active ? "#7dd3fc" : "#475569";
      ctx.lineWidth = Math.max(2, width - 4);
      ctx.beginPath();
      pts.forEach((p, idx) =>
        idx === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]),
      );
      ctx.stroke();
      ctx.restore();
    };

    const drawChevrons = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      count: number,
      speedNorm: number,
    ) => {
      if (speedNorm <= 0.03) return;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const ang = Math.atan2(dy, dx);
      ctx.fillStyle = "#e0f2fe";
      for (let i = 0; i < count; i++) {
        const u = (i / count + flowPhase * Math.max(0.15, speedNorm)) % 1;
        const px = x1 + dx * u;
        const py = y1 + dy * u;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, -4.5);
        ctx.lineTo(-1.5, 0);
        ctx.lineTo(-4, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    };

    const drawIsoValve = (
      x: number,
      y: number,
      tag: string,
      v: UiValveView,
      vertical = false,
      clickTag: string | null = null,
    ) => {
      const col = pidValveColor(v);
      ctx.save();
      ctx.translate(x, y);
      if (vertical) ctx.rotate(Math.PI / 2);
      ctx.fillStyle = v && v.actualPct > 0.5 ? col : "#0f172a";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-14, -10);
      ctx.lineTo(0, 0);
      ctx.lineTo(-14, 10);
      ctx.closePath();
      ctx.moveTo(14, -10);
      ctx.lineTo(0, 0);
      ctx.lineTo(14, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -16);
      ctx.moveTo(-8, -16);
      ctx.lineTo(8, -16);
      ctx.stroke();
      ctx.restore();

      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "center";
      const labelY = vertical ? y + 4 : y + 23;
      const labelX = vertical ? x + 36 : x;
      ctx.fillText(tag, labelX, labelY);
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = col;
      const stateStr = v?.fault
        ? "FAULT"
        : v?.actualPct > 98
          ? "OPEN"
          : v?.actualPct > 0.5
            ? `${Math.round(v.actualPct)}%`
            : "SHUT";
      ctx.fillText(stateStr, labelX, labelY + 12);
      if (clickTag) {
        registerHit(x - 20, y - 22, 40, 44, {
          type: "toggleValve",
          tag: clickTag,
        });
      }
    };

    const drawCtrlValve = (
      x: number,
      y: number,
      tag: string,
      v: UiValveView,
      clickTag: string | null = null,
    ) => {
      const col = pidValveColor(v);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle =
        v && v.actualPct > 0.5 ? "rgba(16, 185, 129, 0.25)" : "#0f172a";
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-16, -11);
      ctx.lineTo(0, 0);
      ctx.lineTo(-16, 11);
      ctx.closePath();
      ctx.moveTo(16, -11);
      ctx.lineTo(0, 0);
      ctx.lineTo(16, 11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -18);
      ctx.stroke();
      ctx.fillStyle = "#1d4ed8";
      ctx.strokeStyle = col;
      ctx.beginPath();
      ctx.arc(0, -18, 13, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.font = '700 10.5px "JetBrains Mono", monospace';
      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "center";
      ctx.fillText(tag, x, y + 23);
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.fillStyle = col;
      ctx.fillText(
        `${Math.round(v?.actualPct || 0)}% · ${v?.state === "PARTIALLY_OPEN" ? "MOD" : v?.state || "SHUT"}`,
        x,
        y + 35,
      );
      if (clickTag) {
        registerHit(x - 22, y - 32, 44, 56, {
          type: "toggleValve",
          tag: clickTag,
        });
      }
    };

    const drawTransmitter = (
      x: number,
      y: number,
      px: number,
      py: number,
      id: SensorId,
      tag: string,
      valStr: string,
      subStr: string,
      sensorObj: UiSensorView,
    ) => {
      const selected = sim.selectedSensorId === id;
      const qCol = pidQualityColor(sensorObj, badHw);
      const isBad =
        badHw ||
        !sensorObj ||
        sensorObj.quality === "BAD" ||
        sensorObj.scadaValue === null;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.7)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, y);
      ctx.stroke();

      ctx.fillStyle = selected ? "#0f2e4a" : "#0a1d31";
      ctx.strokeStyle = selected ? "#38bdf8" : qCol;
      ctx.lineWidth = selected ? 2.6 : 1.9;
      ctx.beginPath();
      ctx.arc(x, y, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x - 18, y);
      ctx.lineTo(x + 18, y);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.4)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = "#bae6fd";
      ctx.fillText(tag, x, y - 7);
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.fillStyle = qCol;
      ctx.fillText(isBad ? "BAD" : valStr, x, y + 9);

      if (subStr) {
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.fillStyle = "#94a3b8";
        ctx.fillText(subStr, x, y + 30);
      }
      registerHit(x - 24, y - 24, 48, 52, {
        type: "selectSensor",
        sensorId: id,
      });
    };

    // 1. Rear Pump Discharge Pipe
    const pumpFlowActive = sim.curOutlet > 0.5 || sim.curRecirc > 0.5;
    drawPipe(
      [
        [190, 382],
        [190, 275],
        [635, 275],
      ],
      pumpFlowActive,
      false,
      7,
    );
    drawChevrons(
      190,
      372,
      190,
      282,
      3,
      pumpFlowActive ? Math.max(0.2, hyd.outletVelMs) : 0,
    );
    drawChevrons(
      202,
      275,
      372,
      275,
      3,
      pumpFlowActive ? Math.max(0.2, hyd.outletVelMs) : 0,
    );
    drawChevrons(
      580,
      275,
      632,
      275,
      2,
      pumpFlowActive ? Math.max(0.2, hyd.outletVelMs) : 0,
    );

    // 2. Upper Inlet Header
    const inletActive = sim.curInlet > 0.5;
    drawPipe(
      [
        [52, 96],
        [452, 96],
        [452, 168],
      ],
      inletActive,
      false,
      8,
    );
    drawChevrons(62, 96, 442, 96, 6, inletActive ? hyd.inletVelMs : 0);

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = "#7dd3fc";
    ctx.textAlign = "left";
    ctx.fillText("SUPPLY IN", 24, 78);

    // 3. Tank TK-101 Vessel Cross-Section & Live Water Level
    const tx = 376;
    const ty = 166;
    const tw = 200;
    const th = 270;
    const innerBot = ty + th - 6;
    const innerTop = ty + 14;
    const innerH = innerBot - innerTop;
    const waterH = hyd.levelFracCur * innerH;
    const waterTopY = innerBot - waterH;

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.5;
    ctx.fillRect(52, 466, 895, 12);
    ctx.strokeRect(52, 466, 895, 12);

    [tx + 22, tx + tw - 36].forEach((lx) => {
      ctx.fillStyle = "#334155";
      ctx.fillRect(lx, ty + th, 14, 466 - (ty + th));
      ctx.strokeStyle = "#64748b";
      ctx.strokeRect(lx, ty + th, 14, 466 - (ty + th));
    });

    ctx.fillStyle = "#08192b";
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.roundRect(tx, ty, tw, th, 8);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(tx + 26, ty);
    ctx.lineTo(tx + 26, ty - 18);
    ctx.lineTo(tx + 10, ty - 18);
    ctx.lineTo(tx + 10, ty - 10);
    ctx.stroke();
    ctx.fillStyle = "#334155";
    ctx.fillRect(tx + 146, ty - 10, 32, 10);
    ctx.strokeRect(tx + 146, ty - 10, 32, 10);

    if (waterH > 1.5) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(tx + 3, ty + 3, tw - 6, th - 6, 5);
      ctx.clip();

      const wGrad = ctx.createLinearGradient(0, waterTopY, 0, innerBot);
      wGrad.addColorStop(0, "rgba(56, 189, 248, 0.72)");
      wGrad.addColorStop(0.35, "rgba(14, 165, 233, 0.62)");
      wGrad.addColorStop(1, "rgba(3, 105, 161, 0.80)");
      ctx.fillStyle = wGrad;
      ctx.fillRect(tx + 3, waterTopY, tw - 6, waterH + 6);

      const amp = inletActive ? 2.6 : 1.0;
      ctx.strokeStyle = "#bae6fd";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let wx = tx + 3; wx <= tx + tw - 3; wx += 8) {
        const wy =
          waterTopY + Math.sin((wx - tx) * 0.08 - elapsedSec * 5.2) * amp;
        if (wx === tx + 3) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();

      if (inletActive && waterTopY > ty + 14) {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.82)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(452, ty + 4);
        ctx.lineTo(452, waterTopY);
        ctx.stroke();
      }
      ctx.restore();
    } else if (inletActive) {
      ctx.strokeStyle = "rgba(186, 230, 253, 0.82)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(452, ty + 4);
      ctx.lineTo(452, innerBot);
      ctx.stroke();
    }

    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "left";
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
      const sy = innerBot - f * innerH;
      ctx.strokeStyle = "rgba(148, 163, 184, 0.5)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx + 4, sy);
      ctx.lineTo(tx + 14, sy);
      ctx.stroke();
      ctx.fillText(`${Math.round(f * 100)}%`, tx + 17, sy + 3);
    });

    const ltValid =
      !badHw &&
      hyd.hasLevel &&
      sen.lt101.quality !== "BAD" &&
      sen.lt101.scadaValue !== null;
    const volValid = !badHw && hyd.volumeL !== null && hyd.hasCapL;
    ctx.textAlign = "center";
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = "#f1f5f9";
    ctx.fillText("TK-101", tx + tw * 0.5, ty + 34);
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = !ltValid ? "#ef4444" : "#38bdf8";
    ctx.fillText(
      !ltValid || sen.lt101.scadaValue === null || hyd.levelPct === null
        ? "BAD (NO DATA)"
        : `${sen.lt101.scadaValue.toFixed(2)} m · ${Math.round(hyd.levelPct)}%`,
      tx + tw * 0.5,
      ty + 54,
    );
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.fillStyle = !volValid ? "#fca5a5" : "#bae6fd";
    ctx.fillText(
      !volValid || hyd.volumeL === null || hyd.maxCapL === null
        ? badHw
          ? "OFFLINE"
          : "NO CAP / VOL TAG"
        : `${Math.round(hyd.volumeL).toLocaleString("en-US")} / ${Math.round(hyd.maxCapL).toLocaleString("en-US")} L`,
      tx + tw * 0.5,
      ty + 70,
    );

    const sgX = tx - 26;
    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(tx, innerTop);
    ctx.lineTo(sgX, innerTop);
    ctx.moveTo(tx, innerBot);
    ctx.lineTo(sgX, innerBot);
    ctx.stroke();
    ctx.fillStyle = "#08192b";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.6;
    ctx.fillRect(sgX - 5, innerTop, 10, innerH);
    if (waterH > 1) {
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(sgX - 3, waterTopY, 6, waterH);
    }
    ctx.strokeRect(sgX - 5, innerTop, 10, innerH);
    ctx.font = '600 8.5px "JetBrains Mono", monospace';
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "center";
    ctx.fillText("LG-101", sgX, innerTop - 10);

    const lshY = innerBot - 0.85 * innerH;
    const lslY = innerBot - 0.15 * innerH;
    const lshTrip = Boolean(plcState.DB1_Alarms.HighSwitch_LSH);
    const lslTrip = Boolean(plcState.DB1_Alarms.LowSwitch_LSL);
    [
      { y: lshY, tag: "LSH-101", trip: lshTrip },
      { y: lslY, tag: "LSL-101", trip: lslTrip },
    ].forEach((sw) => {
      ctx.strokeStyle = sw.trip ? "#f59e0b" : "#64748b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx + tw, sw.y);
      ctx.lineTo(tx + tw + 18, sw.y);
      ctx.stroke();
      ctx.fillStyle = sw.trip ? "rgba(245, 158, 11, 0.22)" : "#0f172a";
      ctx.fillRect(tx + tw + 18, sw.y - 10, 56, 20);
      ctx.strokeRect(tx + tw + 18, sw.y - 10, 56, 20);
      ctx.font = '700 8.8px "JetBrains Mono", monospace';
      ctx.fillStyle = sw.trip ? "#fbbf24" : "#22c55e";
      ctx.textAlign = "center";
      ctx.fillText(
        `${sw.tag.slice(0, 3)} ${sw.trip ? "TRIP" : "OK"}`,
        tx + tw + 46,
        sw.y + 3,
      );
    });

    // 4. Pump Suction Line
    const suctionActive =
      hyd.hasPrime && (hyd.speedRatio > 0.02 || sim.curOutlet > 0.5);
    drawPipe(
      [
        [tx, 412],
        [216, 412],
      ],
      suctionActive,
      false,
      7,
    );
    drawChevrons(
      tx - 6,
      412,
      224,
      412,
      3,
      suctionActive ? Math.max(0.2, hyd.outletVelMs) : 0,
    );

    // 5. Centrifugal Pump P-101 & Induction Motor M-101
    const px = 190;
    const py = 412;
    const pState = hyd.operatingState;
    const pColor =
      pState === "RUNNING"
        ? "#22c55e"
        : pState === "STARTING"
          ? "#38bdf8"
          : pState === "STOPPING"
            ? "#f59e0b"
            : pState === "FAULT"
              ? "#ef4444"
              : "#64748b";

    ctx.strokeStyle = "#94a3b8";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(132, py);
    ctx.lineTo(162, py);
    ctx.stroke();

    ctx.fillStyle = "#1e3a5f";
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(74, py - 20, 58, 40, 5);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillStyle = "#e2e8f0";
    ctx.textAlign = "center";
    ctx.fillText("M-101", 103, py + 4);

    ctx.fillStyle = "#0b2238";
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(px, py, 27, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(sim.shaftAngle);
    ctx.strokeStyle = pState === "FAULT" ? "#fca5a5" : "#38bdf8";
    ctx.lineWidth = 2.2;
    for (let v = 0; v < 6; v++) {
      const a = (v * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 18, Math.sin(a) * 18);
      ctx.stroke();
    }
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "rgba(9, 25, 42, 0.9)";
    ctx.strokeStyle = pColor;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(72, 488, 160, 58, 6);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillStyle = pColor;
    ctx.fillText(`P-101 · ${pState}`, 82, 505);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = "#cbd5e1";
    const pumpRpmValid = !badHw && hyd.hasSpeedRpm && hyd.speedRpm !== null;
    const pumpEffStr =
      hyd.effPct !== null ? `${hyd.effPct.toFixed(0)}% eff` : "eff BAD";
    const pumpHeadStr =
      hyd.headM !== null ? `H ${hyd.headM.toFixed(1)} m` : "H BAD";
    const pumpKwStr =
      hyd.shaftPowerKw !== null
        ? `${hyd.shaftPowerKw.toFixed(2)} kW`
        : "kW BAD";
    ctx.fillText(
      !pumpRpmValid || hyd.speedRpm === null
        ? "BAD (NO DATA)"
        : `${hyd.speedRpm.toLocaleString("en-US")} RPM · ${pumpEffStr}`,
      82,
      521,
    );
    ctx.fillText(badHw ? "---" : `${pumpHeadStr} · ${pumpKwStr}`, 82, 536);
    registerHit(72, 384, 152, 162, { type: "togglePump" });

    // 6. Outlet Header & Recirculation Loop
    const outletActive = sim.curOutlet > 0.5;
    drawPipe(
      [
        [635, 275],
        [952, 275],
      ],
      outletActive,
      false,
      8,
    );
    drawChevrons(642, 275, 945, 275, 5, outletActive ? hyd.outletVelMs : 0);

    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillStyle = "#7dd3fc";
    ctx.textAlign = "right";
    ctx.fillText("OUTLET", 974, 256);

    const recircActive = sim.curRecirc > 0.4;
    drawPipe(
      [
        [795, 275],
        [795, 412],
        [tx + tw, 412],
      ],
      recircActive,
      false,
      6,
    );
    drawChevrons(795, 282, 795, 405, 2, recircActive ? hyd.recircVelMs : 0);
    drawChevrons(
      790,
      412,
      tx + tw + 6,
      412,
      3,
      recircActive ? hyd.recircVelMs : 0,
    );

    // 7. Bottom Drain DV-101 & Floor Trench
    const drainActive = sim.curDrainFlow > 0.5;
    drawPipe(
      [
        [520, ty + th],
        [520, 524],
        [640, 524],
        [640, 545],
      ],
      drainActive,
      false,
      5,
    );
    drawChevrons(520, ty + th + 6, 635, 524, 3, drainActive ? 0.65 : 0);

    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 1.5;
    ctx.fillRect(615, 545, 54, 12);
    ctx.strokeRect(615, 545, 54, 12);
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = drainActive ? "#38bdf8" : "#94a3b8";
    ctx.textAlign = "center";
    ctx.fillText(
      drainActive
        ? `TRENCH ${Math.round(sim.curDrainFlow)} L/m`
        : "DRAIN TRENCH",
      642,
      570,
    );

    // 8. Interactive Valves
    drawIsoValve(130, 96, "HV-100", vl.hv100, false, "DB1_Valve.InletIsoOpen");
    drawCtrlValve(
      345,
      96,
      "FCV-101",
      vl.fcv101,
      "DB1_Valve.InletOpening_pct",
    );
    drawIsoValve(
      300,
      412,
      "HV-101",
      vl.hv101,
      false,
      "DB1_Valve.SuctionIsoOpen",
    );
    drawIsoValve(
      660,
      275,
      "HV-102",
      vl.hv102,
      false,
      "DB1_Valve.OutletIsoOpen",
    );
    drawCtrlValve(735, 275, "FCV-102", vl.fcv102, "DB1_Valve.OutletOpen");
    drawIsoValve(
      795,
      344,
      "HV-103",
      vl.hv103,
      true,
      "DB1_Valve.RecircOpening_pct",
    );
    drawIsoValve(568, 524, "DV-101", vl.dv101, false, "DB1_Valve.DrainOpen");

    // 9. All 7 Interactive Instrumentation Transmitters
    drawTransmitter(
      235,
      50,
      235,
      96,
      "ft101",
      "FT-101",
      sen.ft101.scadaValue !== null
        ? `${Math.round(sen.ft101.scadaValue)} L/m`
        : "BAD",
      badHw || sen.ft101.totalizerL === null
        ? ""
        : `Σ ${sen.ft101.totalizerL.toFixed(0)} L`,
      sen.ft101,
    );
    drawTransmitter(
      498,
      114,
      498,
      166,
      "lt101",
      "LT-101",
      sen.lt101.scadaValue !== null
        ? `${sen.lt101.scadaValue.toFixed(2)} m`
        : "BAD",
      hyd.levelPct !== null ? `${Math.round(hyd.levelPct)}%` : "BAD",
      sen.lt101,
    );
    drawTransmitter(
      300,
      336,
      376,
      336,
      "tt101",
      "TT-101",
      sen.tt101.scadaValue !== null
        ? `${sen.tt101.scadaValue.toFixed(1)} °C`
        : "BAD",
      hyd.rho !== null ? `ρ ${hyd.rho.toFixed(0)}` : "",
      sen.tt101,
    );
    drawTransmitter(
      622,
      456,
      576,
      412,
      "pt101",
      "PT-101",
      sen.pt101.scadaValue !== null
        ? `${sen.pt101.scadaValue.toFixed(2)} b`
        : "BAD",
      "HYDRO",
      sen.pt101,
    );
    drawTransmitter(
      262,
      224,
      262,
      275,
      "pt102",
      "PT-102",
      sen.pt102.scadaValue !== null
        ? `${sen.pt102.scadaValue.toFixed(2)} b`
        : "BAD",
      "DISCH",
      sen.pt102,
    );
    drawTransmitter(
      868,
      224,
      868,
      275,
      "ft102",
      "FT-102",
      sen.ft102.scadaValue !== null
        ? `${Math.round(sen.ft102.scadaValue)} L/m`
        : "BAD",
      badHw || sen.ft102.totalizerL === null
        ? ""
        : `Σ ${sen.ft102.totalizerL.toFixed(0)} L`,
      sen.ft102,
    );
    drawTransmitter(
      938,
      224,
      938,
      275,
      "pt103",
      "PT-103",
      sen.pt103.scadaValue !== null
        ? `${sen.pt103.scadaValue.toFixed(2)} b`
        : "BAD",
      "HEADER",
      sen.pt103,
    );

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "left";
    ctx.fillText(
      "Click any transmitter to inspect 4-20 mA trace · Click pump or valves to command TIA DB1",
      28,
      LOG_H - 22,
    );

    ctx.restore();
  }

  dom.pidCanvas.addEventListener("click", (e) => {
    if (sim.viewMode !== "2D") return;
    const rect = dom.pidCanvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    for (const box of pidHitboxes) {
      if (
        cx >= box.x &&
        cx <= box.x + box.w &&
        cy >= box.y &&
        cy <= box.y + box.h
      ) {
        const act = box.action;
        if (act.type === "selectSensor") {
          sim.selectedSensorId = act.sensorId;
          deps.onSyncUiControls();
        } else if (act.type === "togglePump") {
          if (deps.isRealPlcMode()) {
            deps.setTiaTag(
              plcState.DB1_Pump.Running
                ? "DB1_Cmd.PumpStop"
                : "DB1_Cmd.PumpStart",
              true,
            );
          } else {
            deps.setTiaTag(
              "DB1_Pump.Running",
              !Boolean(plcState.DB1_Pump.Running),
            );
          }
        } else if (act.type === "toggleValve") {
          if (act.tag === "DB1_Valve.InletOpening_pct") {
            const cur = Number(plcState.DB1_Valve.InletOpening_pct) || 0;
            deps.setTiaTag("DB1_Valve.InletOpening_pct", cur > 5 ? 0 : 60);
          } else if (act.tag === "DB1_Valve.RecircOpening_pct") {
            const cur = Number(plcState.DB1_Valve.RecircOpening_pct) || 0;
            deps.setTiaTag("DB1_Valve.RecircOpening_pct", cur > 5 ? 0 : 20);
          } else {
            deps.setTiaTag(act.tag, !Boolean(deps.getTiaTag(act.tag)));
          }
        }
        break;
      }
    }
  });

  return { drawPidSchematic };
}
