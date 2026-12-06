import { VALVE_CHARACTERISTICS } from "../shared/constants.ts";
import type {
  HydraulicEngineConfig,
  ValveCharacteristic,
  ValveId,
  ValveKind,
  ValveMap,
  ValveSpec,
  ValveState,
  ValvesState,
} from "../shared/types/hydraulic.ts";

export function valveFlowFraction(
  u: number,
  characteristic: ValveCharacteristic = "linear",
): number {
  const clamped = Math.max(0, Math.min(1, Number(u) || 0));
  if (clamped <= 0.001) return 0; // 0% position strictly closed (zero flow)
  if (clamped >= 0.999) return 1.0; // 100% position strictly fully open
  if (characteristic === "equal_percentage") {
    const R = 50; // Standard equal-percentage rangeability R = 50, normalized so f(0)=0, f(1)=1
    return (Math.pow(R, clamped) - 1) / (R - 1);
  }
  if (characteristic === "quick_opening") {
    return Math.sqrt(clamped);
  }
  return clamped;
}

export function classifyValveState(v: Pick<ValveSpec, "fault" | "targetPct" | "actualPct">): ValveState {
  if (v.fault) return "FAULT";
  const diff = v.targetPct - v.actualPct;
  if (Math.abs(diff) > 0.15) {
    return diff > 0 ? "OPENING" : "CLOSING";
  }
  if (v.actualPct <= 0.1) return "CLOSED";
  if (v.actualPct >= 99.9) return "OPEN";
  return "PARTIALLY_OPEN";
}

interface MakeValveInput {
  id: ValveId;
  tag: string;
  name: string;
  kind: ValveKind;
  targetPct: number;
  characteristic: ValveCharacteristic | string;
  cv: number;
  strokeRatePctPerSec?: number;
  fault?: boolean;
  faultReason?: string | null;
}

export function createValve(input: MakeValveInput): ValveSpec {
  const clampedPct = Math.max(0, Math.min(100, Number(input.targetPct) || 0));
  const normChar: ValveCharacteristic = VALVE_CHARACTERISTICS.includes(
    input.characteristic as ValveCharacteristic,
  )
    ? (input.characteristic as ValveCharacteristic)
    : "linear";
  const safeCv = Math.max(0.5, Number(input.cv) || 10);
  const v: ValveSpec = {
    id: input.id,
    tag: input.tag,
    name: input.name,
    kind: input.kind,
    targetPct: clampedPct,
    actualPct: clampedPct,
    openingFrac: clampedPct / 100,
    characteristic: normChar,
    cv: safeCv,
    kv: safeCv * 0.865,
    effectiveFlowFrac: 0,
    strokeRatePctPerSec: input.strokeRatePctPerSec ?? 85,
    fault: Boolean(input.fault),
    faultReason: input.fault ? (input.faultReason || "ACTUATOR_FAULT") : null,
    state: "CLOSED",
    dpBar: 0,
    flowLmin: 0,
  };
  v.effectiveFlowFrac = valveFlowFraction(v.openingFrac, v.characteristic);
  v.state = classifyValveState(v);
  return v;
}

export function createInitialValvesState(cfg: HydraulicEngineConfig): ValvesState {
  const inletInitPct = Number(cfg.inletOpeningPct ?? 60);
  const outletInitOpen = cfg.outletOpen ?? true;
  const outletInitPct = outletInitOpen ? Number(cfg.outletOpeningPct ?? 82) : 0;
  const recircInitPct = Number(cfg.recircOpeningPct ?? 20);

  const valveList: ValveMap = {
    hv100: createValve({
      id: "hv100",
      tag: "HV-100",
      name: "Inlet Isolation Gate Valve",
      kind: "isolation",
      targetPct: (cfg.inletIsoOpen ?? true) ? 100 : 0,
      characteristic: cfg.inletIsoCharacteristic ?? "quick_opening",
      cv: cfg.inletIsoCv ?? 95,
      strokeRatePctPerSec: 110,
      fault: Boolean(cfg.inletIsoFault),
    }),
    fcv101: createValve({
      id: "fcv101",
      tag: "FCV-101",
      name: "Inlet Modulating Control Valve",
      kind: "control",
      targetPct: inletInitPct,
      characteristic: cfg.inletCharacteristic ?? "linear",
      cv: cfg.inletCv ?? 11.5,
      strokeRatePctPerSec: 75,
      fault: Boolean(cfg.inletFault),
    }),
    hv101: createValve({
      id: "hv101",
      tag: "HV-101",
      name: "Pump Suction Isolation Valve",
      kind: "isolation",
      targetPct: (cfg.suctionIsoOpen ?? true) ? 100 : 0,
      characteristic: cfg.suctionIsoCharacteristic ?? "quick_opening",
      cv: cfg.suctionIsoCv ?? 120,
      strokeRatePctPerSec: 110,
      fault: Boolean(cfg.suctionIsoFault),
    }),
    hv102: createValve({
      id: "hv102",
      tag: "HV-102",
      name: "Outlet Isolation Gate Valve",
      kind: "isolation",
      targetPct: (cfg.outletIsoOpen ?? true) ? 100 : 0,
      characteristic: cfg.outletIsoCharacteristic ?? "quick_opening",
      cv: cfg.outletIsoCv ?? 95,
      strokeRatePctPerSec: 110,
      fault: Boolean(cfg.outletIsoFault),
    }),
    fcv102: createValve({
      id: "fcv102",
      tag: "FCV-102",
      name: "Outlet Modulating Control Valve",
      kind: "control",
      targetPct: outletInitPct,
      characteristic: cfg.outletCharacteristic ?? "equal_percentage",
      cv: cfg.outletCv ?? 13.0,
      strokeRatePctPerSec: 75,
      fault: Boolean(cfg.outletFault),
    }),
    hv103: createValve({
      id: "hv103",
      tag: "HV-103",
      name: "Recirculation Bypass Valve",
      kind: "bypass",
      targetPct: recircInitPct,
      characteristic: cfg.recircCharacteristic ?? "linear",
      cv: cfg.recircCv ?? 9.0,
      strokeRatePctPerSec: 90,
      fault: Boolean(cfg.recircFault),
    }),
    dv101: createValve({
      id: "dv101",
      tag: "DV-101",
      name: "Tank Bottom Drain Ball Valve",
      kind: "drain",
      targetPct: (cfg.drainOpen ?? false) ? 100 : 0,
      characteristic: cfg.drainCharacteristic ?? "quick_opening",
      cv: cfg.drainCv ?? 18,
      strokeRatePctPerSec: 120,
      fault: Boolean(cfg.drainFault),
    }),
  };

  const state: ValvesState = {
    list: valveList,
    inletIsoOpen: valveList.hv100.actualPct > 0.5,
    inletOpeningPct: valveList.fcv101.actualPct,
    inletTargetPct: valveList.fcv101.targetPct,
    inletState: valveList.fcv101.state,
    inletCharacteristic: valveList.fcv101.characteristic,
    inletCv: valveList.fcv101.cv,
    suctionIsoOpen: valveList.hv101.actualPct > 0.5,
    suctionIsoPct: valveList.hv101.actualPct,
    outletOpen: valveList.fcv102.targetPct > 0.5,
    outletIsoOpen: valveList.hv102.actualPct > 0.5,
    outletOpeningPct: valveList.fcv102.actualPct,
    outletTargetPct: valveList.fcv102.targetPct,
    outletState: valveList.fcv102.state,
    outletCharacteristic: valveList.fcv102.characteristic,
    outletCv: valveList.fcv102.cv,
    recircOpeningPct: valveList.hv103.actualPct,
    recircTargetPct: valveList.hv103.targetPct,
    recircState: valveList.hv103.state,
    drainOpen: valveList.dv101.actualPct > 0.5,
    drainOpeningPct: valveList.dv101.actualPct,
    anyFault: Object.values(valveList).some((v) => v.fault),
    faultedTags: [],
  };

  evaluateValveStates(state, 0);
  return state;
}

export function evaluateValveStates(vs: ValvesState, dt = 0): void {
  const list = vs.list;
  const faultedTags: string[] = [];

  Object.values(list).forEach((v) => {
    if (!v.fault && dt > 0) {
      const diff = v.targetPct - v.actualPct;
      const maxStep = v.strokeRatePctPerSec * dt;
      if (Math.abs(diff) <= maxStep) {
        v.actualPct = v.targetPct;
      } else {
        v.actualPct += Math.sign(diff) * maxStep;
      }
    }
    v.actualPct = Math.max(0, Math.min(100, v.actualPct));
    v.openingFrac = v.actualPct / 100;
    v.kv = v.cv * 0.865;
    v.effectiveFlowFrac = valveFlowFraction(v.openingFrac, v.characteristic);
    v.state = classifyValveState(v);
    if (v.fault) faultedTags.push(v.tag);
  });

  // Synchronize flat compatibility fields with authoritative actuator states
  vs.inletIsoOpen = list.hv100.actualPct > 0.5;
  vs.inletOpeningPct = Math.round(list.fcv101.actualPct * 10) / 10;
  vs.inletTargetPct = list.fcv101.targetPct;
  vs.inletState = list.fcv101.state;
  vs.inletCharacteristic = list.fcv101.characteristic;
  vs.inletCv = list.fcv101.cv;

  vs.suctionIsoOpen = list.hv101.actualPct > 0.5;
  vs.suctionIsoPct = Math.round(list.hv101.actualPct * 10) / 10;

  vs.outletIsoOpen = list.hv102.actualPct > 0.5;
  vs.outletOpen = list.fcv102.targetPct > 0.5;
  vs.outletOpeningPct = Math.round(list.fcv102.actualPct * 10) / 10;
  vs.outletTargetPct = list.fcv102.targetPct;
  vs.outletState = list.fcv102.state;
  vs.outletCharacteristic = list.fcv102.characteristic;
  vs.outletCv = list.fcv102.cv;

  vs.recircOpeningPct = Math.round(list.hv103.actualPct * 10) / 10;
  vs.recircTargetPct = list.hv103.targetPct;
  vs.recircState = list.hv103.state;

  vs.drainOpen = list.dv101.actualPct > 0.5;
  vs.drainOpeningPct = Math.round(list.dv101.actualPct * 10) / 10;

  vs.anyFault = faultedTags.length > 0;
  vs.faultedTags = faultedTags;
}

export function calcValveLossHead(
  flowM3s: number,
  valve: Pick<ValveSpec, "actualPct" | "effectiveFlowFrac" | "kv"> | null | undefined,
  densityKgm3: number,
  g: number,
): number {
  if (flowM3s <= 0) return 0;
  if (!valve || valve.actualPct <= 0.1 || valve.effectiveFlowFrac <= 1e-4) {
    return 1e9; // Closed valve blocks flow
  }
  const qM3h = flowM3s * 3600;
  const kvEff = Math.max(1e-4, valve.kv * valve.effectiveFlowFrac);
  const dpBar = Math.pow(qM3h / kvEff, 2);
  return (dpBar * 100000) / (densityKgm3 * g);
}
