import type {
  HydraulicConstants,
  HydraulicEngineConfig,
  HydraulicState,
  PumpConstants,
  PumpState,
} from "../shared/types/hydraulic.ts";
import { calcPipeLossHead } from "./PipeModel.ts";
import { calcValveLossHead } from "./ValveModel.ts";

export function createPumpConstants(cfg: HydraulicEngineConfig): PumpConstants {
  const motorRatedPowerKw = Math.max(0.25, Number(cfg.motorRatedPowerKw ?? 1.5));
  const motorRatedSpeedRpm = Math.max(500, Math.round(Number(cfg.motorRatedSpeedRpm ?? 1450)));
  const pumpRatedSpeedRpm = Math.max(
    500,
    Math.round(Number(cfg.pumpRatedSpeedRpm ?? motorRatedSpeedRpm)),
  );
  const shutoffHeadM = Math.max(5, Number(cfg.shutoffHeadM ?? 24.5));
  const ratedHeadM = Math.max(2, Math.min(shutoffHeadM - 0.5, Number(cfg.ratedHeadM ?? 19.75)));
  const bepFlowLmin = Math.max(20, Number(cfg.bepFlowLmin ?? 120.0));
  const peakEfficiencyPct = Math.max(30, Math.min(92, Number(cfg.peakEfficiencyPct ?? 78.0)));
  const minSuctionPressureBar = Math.max(0.002, Number(cfg.minSuctionPressureBar ?? 0.008));
  const maxOperatingPressureBar = Math.max(
    1.2,
    Number(cfg.maxOperatingPressureBar ?? 3.5),
  );

  return {
    motorRatedPowerKw,
    motorRatedSpeedRpm,
    pumpRatedSpeedRpm,
    ratedRpm: pumpRatedSpeedRpm,
    shutoffHeadM,
    ratedHeadM,
    headDropCoeff: (shutoffHeadM - ratedHeadM) / (bepFlowLmin * bepFlowLmin),
    bepFlowLmin,
    peakEfficiencyPct,
    minSuctionPressureBar,
    maxOperatingPressureBar,
    supplyHeadNominalM: 20.4,
  };
}

export function createInitialPumpState(
  cfg: HydraulicEngineConfig,
  p: PumpConstants,
  initSuctionOk: boolean,
): PumpState {
  const cmdRun = cfg.pumpRunning ?? true;
  const startFromRest = cfg.startFromRest === true;
  const speedSetpointPct = Math.max(20, Math.min(125, Number(cfg.speedSetpointPct ?? 100)));
  const initSpeedRatio = cmdRun && initSuctionOk && !startFromRest ? speedSetpointPct / 100 : 0;

  return {
    commandRun: cmdRun,
    operatingState: cmdRun ? (initSuctionOk ? (startFromRest ? "STARTING" : "RUNNING") : "FAULT") : "OFF",
    operating: cmdRun && initSuctionOk && !startFromRest,
    faultActive: cmdRun && !initSuctionOk,
    faultReason: cmdRun && !initSuctionOk ? "LOW_SUCTION" : null,
    speedSetpointPct,
    speedRatio: initSpeedRatio,
    speedRpm: Math.round(p.pumpRatedSpeedRpm * initSpeedRatio),
    motorSpeedRpm: Math.round(p.motorRatedSpeedRpm * initSpeedRatio),
    motorLoadPct: 0,
    motorRatedPowerKw: p.motorRatedPowerKw,
    motorRatedSpeedRpm: p.motorRatedSpeedRpm,
    pumpRatedSpeedRpm: p.pumpRatedSpeedRpm,
    ratedHeadM: p.ratedHeadM,
    minSuctionPressureBar: p.minSuctionPressureBar,
    maxOperatingPressureBar: p.maxOperatingPressureBar,
    headM: 0,
    efficiencyPct: 0,
    hydraulicPowerKw: 0,
    shaftPowerKw: 0,
    dryRunTripped: cmdRun && !initSuctionOk,
    overPressureTripped: false,
    deadHead: false,
  };
}

export function hasSuctionCondition(
  state: HydraulicState,
  constants: HydraulicConstants,
): boolean {
  const hv101 = state.valves.list.hv101;
  if (hv101.actualPct <= 0.1 || hv101.effectiveFlowFrac <= 0) return false;
  const rho = state.fluid.densityKgm3;
  const hydroBar = (rho * constants.g * state.tank.levelM) / 100000;
  const approxFlow = Math.max(0, state.flow.pumpTotalM3s);
  const sucLossM =
    calcPipeLossHead(approxFlow, constants.pipes.suctionPipe, state.fluid, constants.g) +
    calcValveLossHead(approxFlow, hv101, rho, constants.g);
  const suctionBar = Math.max(0, hydroBar - (rho * constants.g * sucLossM) / 100000);
  return (
    state.tank.levelM > state.tank.minLevelM + 1e-4 &&
    suctionBar >= constants.pump.minSuctionPressureBar - 1e-6
  );
}

export function evaluatePumpState(
  state: HydraulicState,
  constants: HydraulicConstants,
  dt = 0,
): void {
  const p = constants.pump;
  const suctionOk = hasSuctionCondition(state, constants);

  if (state.pump.commandRun && !suctionOk) {
    state.pump.dryRunTripped = true;
    state.pump.faultActive = true;
    state.pump.faultReason = "LOW_SUCTION";
  } else if (!state.pump.commandRun && state.pump.faultReason === "LOW_SUCTION" && suctionOk) {
    state.pump.dryRunTripped = false;
    state.pump.faultActive = false;
    state.pump.faultReason = null;
  }

  if (state.pump.overPressureTripped) {
    state.pump.faultActive = true;
    state.pump.faultReason = "OVERPRESSURE";
  }

  const targetRatio =
    state.pump.commandRun && !state.pump.faultActive && suctionOk
      ? state.pump.speedSetpointPct / 100
      : 0;

  if (dt > 0) {
    const rampRate = targetRatio > state.pump.speedRatio ? 4.5 : 3.5;
    const alpha = 1 - Math.exp(-rampRate * dt);
    state.pump.speedRatio += (targetRatio - state.pump.speedRatio) * alpha;
    if (Math.abs(state.pump.speedRatio - targetRatio) < 2e-3) {
      state.pump.speedRatio = targetRatio;
    }
  }

  state.pump.speedRpm = Math.round(p.pumpRatedSpeedRpm * state.pump.speedRatio);
  state.pump.motorSpeedRpm = Math.round(p.motorRatedSpeedRpm * state.pump.speedRatio);

  if (state.pump.faultActive) {
    state.pump.operatingState = "FAULT";
    state.pump.operating = false;
  } else if (!state.pump.commandRun) {
    state.pump.operatingState = state.pump.speedRatio > 0.005 ? "STOPPING" : "OFF";
    state.pump.operating = false;
  } else if (state.pump.speedRatio >= targetRatio * 0.96 && targetRatio > 0.01) {
    state.pump.operatingState = "RUNNING";
    state.pump.operating = true;
  } else {
    state.pump.operatingState = "STARTING";
    state.pump.operating = state.pump.speedRatio > 0.02;
  }
}

export function applyPumpCommand(
  state: HydraulicState,
  constants: HydraulicConstants,
  run: boolean,
): boolean {
  const next = Boolean(run);
  if (next && state.system?.emergencyStop) {
    state.pump.commandRun = false;
    evaluatePumpState(state, constants, 0);
    return false;
  }
  state.pump.commandRun = next;
  state.pump.overPressureTripped = false;
  state.pump.dryRunTripped = false;
  state.pump.faultActive = false;
  state.pump.faultReason = null;
  evaluatePumpState(state, constants, 0);
  return true;
}

export function applySpeedSetpointPct(
  state: HydraulicState,
  constants: HydraulicConstants,
  pct: number,
): void {
  const clamped = Math.max(20, Math.min(125, Number(pct) || 100));
  state.pump.speedSetpointPct = clamped;
  if (
    state.pump.operatingState === "RUNNING" &&
    !state.pump.faultActive &&
    hasSuctionCondition(state, constants)
  ) {
    state.pump.speedRatio = clamped / 100;
  }
  evaluatePumpState(state, constants, 0);
}

export function applyPumpConfig(
  state: HydraulicState,
  constants: HydraulicConstants,
  cfg: {
    motorRatedPowerKw?: number;
    motorRatedSpeedRpm?: number;
    pumpRatedSpeedRpm?: number;
    ratedHeadM?: number;
    shutoffHeadM?: number;
    peakEfficiencyPct?: number;
    minSuctionPressureBar?: number;
    maxOperatingPressureBar?: number;
  },
): void {
  const p = constants.pump;
  const sp = state.pump;
  if (Number.isFinite(cfg.motorRatedPowerKw)) {
    p.motorRatedPowerKw = Math.max(0.25, Math.min(25, cfg.motorRatedPowerKw as number));
    sp.motorRatedPowerKw = p.motorRatedPowerKw;
  }
  if (Number.isFinite(cfg.motorRatedSpeedRpm)) {
    p.motorRatedSpeedRpm = Math.max(500, Math.min(3600, Math.round(cfg.motorRatedSpeedRpm as number)));
    sp.motorRatedSpeedRpm = p.motorRatedSpeedRpm;
  }
  if (Number.isFinite(cfg.pumpRatedSpeedRpm)) {
    p.pumpRatedSpeedRpm = Math.max(500, Math.min(3600, Math.round(cfg.pumpRatedSpeedRpm as number)));
    p.ratedRpm = p.pumpRatedSpeedRpm;
    sp.pumpRatedSpeedRpm = p.pumpRatedSpeedRpm;
  }
  if (Number.isFinite(cfg.ratedHeadM)) {
    p.ratedHeadM = Math.max(2, Math.min(60, cfg.ratedHeadM as number));
    p.shutoffHeadM = Math.max(p.ratedHeadM + 1.5, cfg.shutoffHeadM ?? p.ratedHeadM * 1.24);
    p.headDropCoeff = (p.shutoffHeadM - p.ratedHeadM) / (p.bepFlowLmin * p.bepFlowLmin);
    sp.ratedHeadM = p.ratedHeadM;
  }
  if (Number.isFinite(cfg.peakEfficiencyPct)) {
    p.peakEfficiencyPct = Math.max(30, Math.min(92, cfg.peakEfficiencyPct as number));
  }
  if (Number.isFinite(cfg.minSuctionPressureBar)) {
    p.minSuctionPressureBar = Math.max(0.002, Math.min(2.0, cfg.minSuctionPressureBar as number));
    sp.minSuctionPressureBar = p.minSuctionPressureBar;
  }
  if (Number.isFinite(cfg.maxOperatingPressureBar)) {
    p.maxOperatingPressureBar = Math.max(1.0, Math.min(10.0, cfg.maxOperatingPressureBar as number));
    sp.maxOperatingPressureBar = p.maxOperatingPressureBar;
  }
  evaluatePumpState(state, constants, 0);
}
