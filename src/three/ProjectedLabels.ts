import * as THREE from "three";
import type { SceneAnchors } from "./SceneManager.ts";

export interface ProjectedLabelsDeps {
  camera: THREE.PerspectiveCamera;
  anchors: SceneAnchors;
  tagsContainer: HTMLElement;
  leadersEl: SVGSVGElement | HTMLElement;
  cards: {
    inletCard: HTMLElement;
    levelCard: HTMLElement;
    pumpCard: HTMLElement;
    rightColumn: HTMLElement;
  };
}

export interface ProjectedLabelsUpdateInput {
  hudVisible: boolean;
  leftBarVisible: boolean;
  bottomPanelsVisible: boolean;
  fullLabels: boolean;
  pumpState: string | null | undefined;
  pumpSpeedRpm: number | null | undefined;
  pumpHeadM: number | null | undefined;
  fcv102Valve:
    | {
        openingFrac: number;
        state: string;
      }
    | null
    | undefined;
  outletFlow:
    | {
        scadaValue?: number | null;
        faultMode?: string;
        status?: string;
      }
    | number
    | null
    | undefined;
}

export interface ProjectedLabelsController {
  update: (input: ProjectedLabelsUpdateInput) => void;
  clear: () => void;
}

interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

interface ExtraTagItem {
  id: string;
  title: string;
  sub: string;
  anchor: THREE.Object3D;
  dx: number;
  dy: number;
  el: HTMLDivElement;
  subEl: HTMLSpanElement;
}

// Zero-GC reusable scratch vector
const _projVec = new THREE.Vector3();

function buildSvgArrowIcon(): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", "flow-arrow-svg");
  svg.setAttribute("viewBox", "0 0 32 16");
  svg.setAttribute("fill", "currentColor");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", "M2 6h18V2l10 6-10 6v-4H2V6z");
  svg.appendChild(path);
  return svg;
}

export function createProjectedLabelsController(
  deps: ProjectedLabelsDeps,
): ProjectedLabelsController {
  const { camera, anchors, tagsContainer, leadersEl, cards } = deps;

  const refValveTag = document.createElement("div");
  refValveTag.className = "tag-badge";
  const valveTitle = document.createElement("span");
  valveTitle.className = "tag-title";
  valveTitle.textContent = "FCV-102 Outlet Valve";
  const valvePillEl = document.createElement("span");
  valvePillEl.className = "valve-pill";
  valvePillEl.id = "tagValvePill";
  valvePillEl.textContent = "OPEN";
  refValveTag.append(valveTitle, valvePillEl);
  tagsContainer.appendChild(refValveTag);

  const refOutletTag = document.createElement("div");
  refOutletTag.className = "tag-badge";
  const outletTitle = document.createElement("span");
  outletTitle.className = "tag-title";
  outletTitle.textContent = "FT-102 Outlet Flow";
  const outletRow = document.createElement("div");
  outletRow.className = "outlet-flow-row";
  const tagOutletFlowEl = document.createElement("span");
  tagOutletFlowEl.id = "tagOutletFlow";
  tagOutletFlowEl.textContent = "110 L/min";
  outletRow.append(tagOutletFlowEl, buildSvgArrowIcon());
  refOutletTag.append(outletTitle, outletRow);
  tagsContainer.appendChild(refOutletTag);

  const extraTagSpecs = [
    { id: "lblLt101", title: "LT-101 RADAR", sub: "Continuous Probe Transmitter", anchor: anchors.lt101, dx: 12, dy: -56 },
    { id: "lblInlet", title: "HV-100 · FT-101 · FCV-101", sub: "Inlet Manifold & Control Valve", anchor: anchors.inlet, dx: -15, dy: -46 },
    { id: "lblLsh", title: "LSH-101 (85%)", sub: "High-Level Switch", anchor: anchors.lsh101, dx: 20, dy: -26 },
    { id: "lblLsl", title: "LSL-101 (15%)", sub: "Low-Level Switch", anchor: anchors.lsl101, dx: 20, dy: -16 },
    { id: "lblPt101", title: "PT-101 HYDRO", sub: "Tank Static Head Gauge", anchor: anchors.pt101, dx: 22, dy: -22 },
    { id: "lblTt101", title: "TT-101 RTD", sub: "Process Water Temp Sensor", anchor: anchors.tt101, dx: -95, dy: -22 },
    { id: "lblDrain", title: "DV-101 DRAIN", sub: "Gravity Drain & Sump", anchor: anchors.drain, dx: 20, dy: 12 },
    { id: "lblPump", title: "P-101 PUMP & HV-101", sub: "1,450 RPM Centrifugal Skid", anchor: anchors.pump, dx: -10, dy: -56 },
    { id: "lblMcc", title: "MCC-101 VFD CABINET", sub: "S7-1500 Drive & Conduit", anchor: anchors.mcc, dx: -40, dy: -44 },
    { id: "lblSkid", title: "MOUNTING SKID", sub: "Fixed Steel Frame", anchor: anchors.skid, dx: 18, dy: 28 },
  ];

  const extraTags: ExtraTagItem[] = extraTagSpecs.map((cfg) => {
    const el = document.createElement("div");
    el.className = "tag-badge compact";
    const titleEl = document.createElement("span");
    titleEl.className = "tag-title";
    titleEl.textContent = cfg.title;
    const subEl = document.createElement("span");
    subEl.className = "tag-sub";
    subEl.textContent = cfg.sub;
    el.append(titleEl, subEl);
    el.style.opacity = "0";
    tagsContainer.appendChild(el);
    return { ...cfg, el, subEl };
  });

  function projectWorld(obj3d: THREE.Object3D): ProjectedPoint {
    obj3d.getWorldPosition(_projVec);
    _projVec.project(camera);
    const visible = _projVec.z < 1 && _projVec.z > -1;
    return {
      x: ((_projVec.x + 1) * 0.5) * window.innerWidth,
      y: ((-_projVec.y + 1) * 0.5) * window.innerHeight,
      visible,
    };
  }

  function setCardLeader(
    svgLines: string[],
    cardEl: HTMLElement,
    anchorPt: ProjectedPoint,
    side: "right" | "top" = "right",
    color = "#37c8ff",
  ): void {
    if (!anchorPt.visible || window.innerWidth <= 820) return;
    const r = cardEl.getBoundingClientRect();
    if (r.width === 0) return;
    let sx = r.right;
    let sy = r.top + r.height * 0.5;
    if (side === "top") {
      sx = r.left + r.width * 0.5;
      sy = r.top;
    }
    const midX = sx + (anchorPt.x - sx) * 0.55;
    svgLines.push(
      `<polyline points="${sx.toFixed(1)},${sy.toFixed(1)} ${midX.toFixed(1)},${sy.toFixed(1)} ${anchorPt.x.toFixed(1)},${anchorPt.y.toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.4" stroke-opacity="0.65"/>`,
      `<circle cx="${anchorPt.x.toFixed(1)}" cy="${anchorPt.y.toFixed(1)}" r="3.5" fill="${color}" stroke="#ffffff" stroke-width="1"/>`,
    );
  }

  function clear(): void {
    leadersEl.innerHTML = "";
    refValveTag.style.opacity = "0";
    refOutletTag.style.opacity = "0";
    for (const tag of extraTags) {
      tag.el.style.opacity = "0";
    }
  }

  function update(input: ProjectedLabelsUpdateInput): void {
    if (!input.hudVisible || window.innerWidth <= 820) {
      leadersEl.innerHTML = "";
      return;
    }

    const W = window.innerWidth;
    const H = window.innerHeight;
    const remPx = Math.min(W * 0.0078125, H * 0.013889);
    const rightOpen = cards.rightColumn.style.display !== "none";
    const rightSafe = rightOpen ? W - 32.5 * remPx : W - 2.4 * remPx;
    const leftSafe = input.leftBarVisible ? 30.2 * remPx : 2.4 * remPx;
    const topSafe = 8.8 * remPx;
    const botSafe = input.bottomPanelsVisible ? H - 14.2 * remPx : H - 2.6 * remPx;

    const svgParts: string[] = [];

    const pInlet = projectWorld(anchors.inlet);
    const pLevel = projectWorld(anchors.level);
    const pPump = projectWorld(anchors.pump);
    const pumpState = input.pumpState;
    const pumpLeaderColor =
      pumpState === "RUNNING"
        ? "#16c749"
        : pumpState === "STARTING"
          ? "#29b6f6"
          : pumpState === "STOPPING"
            ? "#f59e0b"
            : pumpState === "OFF"
              ? "#94a3b8"
              : "#ef4444";

    setCardLeader(svgParts, cards.inletCard, pInlet, "right", "#29b6f6");
    setCardLeader(svgParts, cards.levelCard, pLevel, "right", "#29b6f6");
    setCardLeader(svgParts, cards.pumpCard, pPump, "right", pumpLeaderColor);

    const pValve = projectWorld(anchors.valve);
    const pOutlet = projectWorld(anchors.outlet);
    const valveOpenFrac = input.fcv102Valve ? input.fcv102Valve.openingFrac : 0;
    const vState = input.fcv102Valve ? input.fcv102Valve.state : "CLOSED";

    if (pValve.visible) {
      const vx = Math.max(leftSafe, Math.min(rightSafe - 8 * remPx, pValve.x + 8));
      const vy = Math.max(topSafe + 3.8 * remPx, Math.min(botSafe - 4.2 * remPx, pValve.y - 6.4 * remPx));
      refValveTag.style.left = `${vx}px`;
      refValveTag.style.top = `${vy}px`;
      refValveTag.style.opacity = "1";
      const lineColor =
        vState === "FAULT"
          ? "#ff1744"
          : vState === "OPENING"
            ? "#29b6f6"
            : vState === "CLOSING"
              ? "#f59e0b"
              : valveOpenFrac > 0.04
                ? "#16c749"
                : "#ef4444";
      svgParts.push(
        `<polyline points="${vx.toFixed(1)},${(vy + 22).toFixed(1)} ${pValve.x.toFixed(1)},${(vy + 22).toFixed(1)} ${pValve.x.toFixed(1)},${pValve.y.toFixed(1)}" fill="none" stroke="${lineColor}" stroke-width="2"/>`,
        `<circle cx="${pValve.x.toFixed(1)}" cy="${pValve.y.toFixed(1)}" r="4" fill="${lineColor}" stroke="#ffffff" stroke-width="1"/>`,
      );
    } else {
      refValveTag.style.opacity = "0";
    }

    if (pOutlet.visible) {
      const ox = Math.max(leftSafe, Math.min(rightSafe - 8 * remPx, pOutlet.x - 8));
      const oy = Math.max(topSafe + 3.8 * remPx, Math.min(botSafe - 4.2 * remPx, pOutlet.y - 5.2 * remPx));
      refOutletTag.style.left = `${ox}px`;
      refOutletTag.style.top = `${oy}px`;
      refOutletTag.style.opacity = "1";
      svgParts.push(
        `<line x1="${ox.toFixed(1)}" y1="${(oy + 20).toFixed(1)}" x2="${pOutlet.x.toFixed(1)}" y2="${pOutlet.y.toFixed(1)}" stroke="#29b6f6" stroke-width="1.6" stroke-opacity="0.78"/>`,
        `<circle cx="${pOutlet.x.toFixed(1)}" cy="${pOutlet.y.toFixed(1)}" r="3.5" fill="#29b6f6" stroke="#ffffff" stroke-width="1"/>`,
      );
    } else {
      refOutletTag.style.opacity = "0";
    }

    const pillLabel =
      vState === "FAULT"
        ? `FAULT (${Math.round(valveOpenFrac * 100)}%)`
        : vState === "OPENING" || vState === "CLOSING"
          ? `${vState} ${Math.round(valveOpenFrac * 100)}%`
          : vState === "PARTIALLY_OPEN"
            ? `PARTIAL ${Math.round(valveOpenFrac * 100)}%`
            : vState === "OPEN"
              ? "OPEN 100%"
              : "CLOSED";
    valvePillEl.textContent = pillLabel;
    valvePillEl.className = `valve-pill ${vState === "CLOSED" || vState === "FAULT" ? "closed" : ""}`;

    const outObj = typeof input.outletFlow === "object" && input.outletFlow !== null ? input.outletFlow : null;
    const outScadaVal = outObj ? outObj.scadaValue : input.outletFlow;
    const outIsNum = typeof outScadaVal === "number" && Number.isFinite(outScadaVal);
    const outStatus =
      outObj && outObj.faultMode && outObj.faultMode !== "NORMAL"
        ? ` [${outObj.status ?? outObj.faultMode}]`
        : "";
    tagOutletFlowEl.textContent = !outIsNum ? `BAD${outStatus}` : `${Math.round(outScadaVal)} L/min${outStatus}`;

    for (const tag of extraTags) {
      if (!input.fullLabels) {
        tag.el.style.opacity = "0";
        continue;
      }
      const pt = projectWorld(tag.anchor);
      if (!pt.visible) {
        tag.el.style.opacity = "0";
        continue;
      }
      if (tag.id === "lblPump") {
        const rpmVal = input.pumpSpeedRpm;
        const headVal = input.pumpHeadM;
        const rpmStr = typeof rpmVal === "number" && Number.isFinite(rpmVal) ? `${rpmVal.toLocaleString("en-US")} RPM` : "RPM BAD";
        const headStr = typeof headVal === "number" && Number.isFinite(headVal) ? `${headVal.toFixed(1)} m` : "Head BAD";
        tag.subEl.textContent = `${pumpState || "OFFLINE"} · ${rpmStr} · ${headStr}`;
      }
      const tx = Math.max(leftSafe, Math.min(rightSafe - 8.5 * remPx, pt.x + tag.dx));
      const ty = Math.max(topSafe + 3 * remPx, Math.min(botSafe - 3 * remPx, pt.y + tag.dy));
      tag.el.style.left = `${tx}px`;
      tag.el.style.top = `${ty}px`;
      tag.el.style.opacity = "1";
      svgParts.push(
        `<line x1="${tx.toFixed(1)}" y1="${ty.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${pt.y.toFixed(1)}" stroke="#4db8e8" stroke-width="1.3" stroke-dasharray="4 3" stroke-opacity="0.85"/>`,
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="3.5" fill="#4db8e8" stroke="#ffffff" stroke-width="1"/>`,
      );
    }

    leadersEl.innerHTML = svgParts.join("");
  }

  return { update, clear };
}
