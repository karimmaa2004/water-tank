import type {
  HydraulicConstants,
  HydraulicState,
  PressureState,
} from "../shared/types/hydraulic.ts";
import { calcPipeLossHead } from "./PipeModel.ts";
import { hasSuctionCondition } from "./PumpModel.ts";
import { calcValveLossHead, valveFlowFraction } from "./ValveModel.ts";

export function solveFlowBisection(
  qMaxM3s: number,
  residualFn: (qM3s: number) => number,
): number {
  if (residualFn(0) <= 0) return 0;
  let lo = 0;
  let hi = qMaxM3s;
  for (let i = 0; i < 20; i++) {
    const mid = 0.5 * (lo + hi);
    if (residualFn(mid) > 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export function solveInletOpeningForFlow(
  state: HydraulicState,
  constants: HydraulicConstants,
  targetLmin: number,
): number {
  const targetM3s = Math.max(0, targetLmin) / 60000;
  if (targetM3s <= 0) return 0;
  const pipe = constants.pipes.inletPipe;
  const hv100 = state.valves.list.hv100;
  const fcv101 = state.valves.list.fcv101;
  const zNozzle = Math.min(pipe.dischargeElevationM, constants.pump.supplyHeadNominalM - 0.5);
  const driveHeadM = Math.max(0, constants.pump.supplyHeadNominalM - zNozzle);
  if (driveHeadM <= 0) return 0;

  const rho = state.fluid.densityKgm3;
  const g = constants.g;
  const pipeAndIsoLoss =
    calcPipeLossHead(targetM3s, pipe, state.fluid, g) +
    calcValveLossHead(targetM3s, hv100, rho, g);
  const remHeadM = driveHeadM - pipeAndIsoLoss;
  if (remHeadM <= 0.01) return 100;

  const dpBar = (rho * g * remHeadM) / 100000;
  const qM3h = targetM3s * 3600;
  const reqFlowFrac = Math.min(1, qM3h / (fcv101.kv * Math.sqrt(Math.max(1e-4, dpBar))));

  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = 0.5 * (lo + hi);
    if (valveFlowFraction(mid, fcv101.characteristic) < reqFlowFrac) lo = mid;
    else hi = mid;
  }
  return Math.max(0, Math.min(100, Math.round(0.5 * (lo + hi) * 100)));
}

export function estimateInletFlowForPct(
  state: HydraulicState,
  constants: HydraulicConstants,
  targetPct: number,
): number {
  const pipe = constants.pipes.inletPipe;
  const hv100 = state.valves.list.hv100;
  const fcv101 = state.valves.list.fcv101;
  const clampedPct = Math.max(0, Math.min(100, Number(targetPct) || 0));
  if (state.system?.emergencyStop || hv100.targetPct <= 0.1 || clampedPct <= 0.1) return 0;

  const supplyHeadM = constants.pump.supplyHeadNominalM;
  const zNozzle = Math.min(pipe.dischargeElevationM, supplyHeadM - 0.5);
  const driveHeadM = Math.max(0, supplyHeadM - zNozzle);
  if (driveHeadM <= 0) return 0;

  const rho = state.fluid.densityKgm3;
  const g = constants.g;

  const virtFcv = {
    ...fcv101,
    actualPct: clampedPct,
    effectiveFlowFrac: valveFlowFraction(clampedPct / 100, fcv101.characteristic),
  };
  const virtHv = {
    ...hv100,
    actualPct: hv100.targetPct,
    effectiveFlowFrac: valveFlowFraction(hv100.targetPct / 100, hv100.characteristic),
  };
  const qM3s = solveFlowBisection(
    0.015,
    (q) =>
      driveHeadM -
      (calcPipeLossHead(q, pipe, state.fluid, g) +
        calcValveLossHead(q, virtHv, rho, g) +
        calcValveLossHead(q, virtFcv, rho, g)),
  );
  return qM3s * 60000;
}

export function calculateInletFlow(
  state: HydraulicState,
  constants: HydraulicConstants,
): number {
  const pipe = constants.pipes.inletPipe;
  const hv100 = state.valves.list.hv100;
  const fcv101 = state.valves.list.fcv101;
  const rho = state.fluid.densityKgm3;
  const g = constants.g;

  // Inlet header is pressurized externally; E-Stop or closed HV-100/FCV-101 prevents incoming flow
  if (
    state.system?.emergencyStop ||
    hv100.actualPct <= 0.1 ||
    fcv101.actualPct <= 0.1 ||
    hv100.effectiveFlowFrac <= 0 ||
    fcv101.effectiveFlowFrac <= 0
  ) {
    state.flow.inletM3s = 0;
    state.flow.inletLmin = 0;
    state.pressure.inletPipeLossBar = 0;
    hv100.dpBar = 0;
    hv100.flowLmin = 0;
    fcv101.dpBar = 0;
    fcv101.flowLmin = 0;
    const supBar = state.system?.emergencyStop ? 0 : state.pressure.supplyBar;
    state.pressure.inletPreValveBar = supBar;
    state.pressure.inletNozzleBar =
      !state.system?.emergencyStop && hv100.actualPct > 0.1 && fcv101.actualPct > 0.1 ? supBar : 0;
    return 0;
  }

  const supplyHeadM = constants.pump.supplyHeadNominalM;
  const zNozzle = Math.min(pipe.dischargeElevationM, supplyHeadM - 0.5);
  const fullBackpressureM =
    state.tank.levelM >= state.tank.maxLevelM - 1e-4
      ? Math.max(0, supplyHeadM - zNozzle)
      : 0;
  const driveHeadM = Math.max(0, supplyHeadM - zNozzle - fullBackpressureM);

  const totalLossM = (q: number) =>
    calcPipeLossHead(q, pipe, state.fluid, g) +
    calcValveLossHead(q, hv100, rho, g) +
    calcValveLossHead(q, fcv101, rho, g);

  const qM3s = solveFlowBisection(0.015, (q) => driveHeadM - totalLossM(q));
  const pipeLossM = calcPipeLossHead(qM3s, pipe, state.fluid, g);
  const hv100LossM = calcValveLossHead(qM3s, hv100, rho, g);
  const fcv101LossM = calcValveLossHead(qM3s, fcv101, rho, g);

  state.flow.inletM3s = qM3s;
  state.flow.inletLmin = qM3s * 60000;
  state.pressure.inletPipeLossBar = (rho * g * pipeLossM) / 100000;
  hv100.dpBar = (rho * g * hv100LossM) / 100000;
  hv100.flowLmin = state.flow.inletLmin;
  fcv101.dpBar = (rho * g * fcv101LossM) / 100000;
  fcv101.flowLmin = state.flow.inletLmin;
  const supBar = (rho * g * supplyHeadM) / 100000;
  state.pressure.inletPreValveBar = Math.max(
    0,
    supBar - state.pressure.inletPipeLossBar - hv100.dpBar,
  );
  state.pressure.inletNozzleBar = Math.max(
    0,
    state.pressure.inletPreValveBar - fcv101.dpBar,
  );
  return qM3s;
}

export function calculateOutletFlow(
  state: HydraulicState,
  constants: HydraulicConstants,
): number {
  const t = state.tank;
  const p = constants.pump;
  const pipes = constants.pipes;
  const hv101 = state.valves.list.hv101;
  const hv102 = state.valves.list.hv102;
  const fcv102 = state.valves.list.fcv102;
  const hv103 = state.valves.list.hv103;
  const dv101 = state.valves.list.dv101;
  const rho = state.fluid.densityKgm3;
  const g = constants.g;

  // 1. Independent Gravity Drain DV-101 (bottom tap at 0.0 m)
  let qDrainM3s = 0;
  if (dv101.actualPct > 0.1 && dv101.effectiveFlowFrac > 0 && t.levelM > 0.002) {
    qDrainM3s = solveFlowBisection(
      0.008,
      (q) =>
        t.levelM -
        (calcPipeLossHead(q, pipes.drainPipe, state.fluid, g) +
          calcValveLossHead(q, dv101, rho, g)),
    );
    dv101.dpBar = (rho * g * calcValveLossHead(qDrainM3s, dv101, rho, g)) / 100000;
  } else {
    dv101.dpBar = (rho * g * t.levelM) / 100000;
  }
  state.flow.drainM3s = qDrainM3s;
  state.flow.drainLmin = qDrainM3s * 60000;
  dv101.flowLmin = state.flow.drainLmin;

  // 2. Suction & outlet path availability
  const hasSuction = hasSuctionCondition(state, constants);
  const pumpActive = state.pump.operating && hasSuction && state.pump.speedRatio > 0.02;
  const rN = state.pump.speedRatio;
  const outletPathOpen =
    hasSuction &&
    hv102.actualPct > 0.1 &&
    fcv102.actualPct > 0.1 &&
    hv102.effectiveFlowFrac > 0 &&
    fcv102.effectiveFlowFrac > 0;
  const recircPathOpen =
    pumpActive && hv103.actualPct > 0.1 && hv103.effectiveFlowFrac > 0;

  state.pump.deadHead = pumpActive && (!outletPathOpen || fcv102.actualPct < 4);

  if (state.manualOverrides.outletLmin !== null) {
    const qManualM3s = outletPathOpen
      ? Math.max(0, state.manualOverrides.outletLmin) / 60000
      : 0;
    state.flow.outletM3s = qManualM3s;
    state.flow.outletLmin = qManualM3s * 60000;
    state.flow.recircM3s = 0;
    state.flow.recircLmin = 0;
    state.flow.pumpTotalM3s = qManualM3s;
    state.flow.pumpTotalLmin = state.flow.outletLmin;
    state.pump.headM = pumpActive
      ? Math.max(
          0,
          p.shutoffHeadM * rN * rN -
            p.headDropCoeff * state.flow.pumpTotalLmin * state.flow.pumpTotalLmin,
        )
      : 0;
    fcv102.flowLmin = state.flow.outletLmin;
    hv102.flowLmin = state.flow.outletLmin;
    hv101.flowLmin = state.flow.pumpTotalLmin;
    hv103.flowLmin = 0;
    return qManualM3s;
  }

  if (!hasSuction || (!outletPathOpen && !recircPathOpen)) {
    state.flow.outletM3s = 0;
    state.flow.outletLmin = 0;
    state.flow.recircM3s = 0;
    state.flow.recircLmin = 0;
    state.flow.pumpTotalM3s = 0;
    state.flow.pumpTotalLmin = 0;
    state.pressure.suctionPipeLossBar = 0;
    state.pressure.dischargePipeLossBar = 0;
    state.pressure.outletPipeLossBar = 0;
    state.pressure.recircPipeLossBar = 0;
    state.pump.headM = pumpActive ? p.shutoffHeadM * rN * rN : 0;
    hv101.flowLmin = 0;
    hv102.flowLmin = 0;
    fcv102.flowLmin = 0;
    hv103.flowLmin = 0;
    return 0;
  }

  const gravityHeadM = Math.max(0, t.levelM - t.minLevelM);
  let qOutM3s = 0;
  let qRecircM3s = 0;
  let qPumpM3s = 0;

  if (pumpActive) {
    const shutoffM = p.shutoffHeadM * rN * rN;

    const calcHeaderHeadM = (qTotal: number) => {
      const qLmin = qTotal * 60000;
      const hPump = Math.max(0, shutoffM - p.headDropCoeff * qLmin * qLmin);
      const hSucLoss =
        calcPipeLossHead(qTotal, pipes.suctionPipe, state.fluid, g) +
        calcValveLossHead(qTotal, hv101, rho, g);
      const hDisLoss = calcPipeLossHead(qTotal, pipes.dischargePipe, state.fluid, g);
      return Math.max(0, gravityHeadM + hPump - hSucLoss - hDisLoss);
    };

    const calcOutletBranch = (headerHeadM: number) => {
      if (!outletPathOpen) return 0;
      const driveOutM = headerHeadM - pipes.outletPipe.headerBackpressureM;
      if (driveOutM <= 0) return 0;
      return solveFlowBisection(
        0.02,
        (qo) =>
          driveOutM -
          (calcValveLossHead(qo, hv102, rho, g) +
            calcValveLossHead(qo, fcv102, rho, g) +
            calcPipeLossHead(qo, pipes.outletPipe, state.fluid, g)),
      );
    };

    const calcRecircBranch = (headerHeadM: number) => {
      if (!recircPathOpen) return 0;
      const driveRecM = headerHeadM - gravityHeadM;
      if (driveRecM <= 0) return 0;
      return solveFlowBisection(
        0.012,
        (qr) =>
          driveRecM -
          (calcValveLossHead(qr, hv103, rho, g) +
            calcPipeLossHead(qr, pipes.recircPipe, state.fluid, g)),
      );
    };

    qPumpM3s = solveFlowBisection(0.025, (qp) => {
      const hHdr = calcHeaderHeadM(qp);
      return calcOutletBranch(hHdr) + calcRecircBranch(hHdr) - qp;
    });

    const headerHeadM = calcHeaderHeadM(qPumpM3s);
    qOutM3s = calcOutletBranch(headerHeadM);
    qRecircM3s = calcRecircBranch(headerHeadM);
    const qPumpLmin = qPumpM3s * 60000;
    state.pump.headM = Math.max(0, shutoffM - p.headDropCoeff * qPumpLmin * qPumpLmin);
  } else {
    state.pump.headM = 0;
    if (outletPathOpen) {
      qOutM3s = solveFlowBisection(0.01, (qo) => {
        const loss =
          calcPipeLossHead(qo, pipes.suctionPipe, state.fluid, g) +
          calcValveLossHead(qo, hv101, rho, g) +
          calcPipeLossHead(qo, pipes.dischargePipe, state.fluid, g, pipes.outletPipe.kPumpIdle) +
          calcValveLossHead(qo, hv102, rho, g) +
          calcValveLossHead(qo, fcv102, rho, g) +
          calcPipeLossHead(qo, pipes.outletPipe, state.fluid, g);
        return gravityHeadM - loss;
      });
    }
    qRecircM3s = 0;
    qPumpM3s = qOutM3s;
  }

  state.flow.outletM3s = qOutM3s;
  state.flow.outletLmin = qOutM3s * 60000;
  state.flow.recircM3s = qRecircM3s;
  state.flow.recircLmin = qRecircM3s * 60000;
  state.flow.pumpTotalM3s = qPumpM3s;
  state.flow.pumpTotalLmin = qPumpM3s * 60000;

  const sucPipeM = calcPipeLossHead(qPumpM3s, pipes.suctionPipe, state.fluid, g);
  const hv101M = calcValveLossHead(qPumpM3s, hv101, rho, g);
  const disPipeM = calcPipeLossHead(
    qPumpM3s,
    pipes.dischargePipe,
    state.fluid,
    g,
    pumpActive ? 0 : pipes.outletPipe.kPumpIdle,
  );
  const outPipeM = calcPipeLossHead(qOutM3s, pipes.outletPipe, state.fluid, g);
  const hv102M = outletPathOpen ? calcValveLossHead(qOutM3s, hv102, rho, g) : 0;
  const fcv102M = outletPathOpen ? calcValveLossHead(qOutM3s, fcv102, rho, g) : 0;
  const recPipeM = calcPipeLossHead(qRecircM3s, pipes.recircPipe, state.fluid, g);
  const hv103M = recircPathOpen ? calcValveLossHead(qRecircM3s, hv103, rho, g) : 0;

  state.pressure.suctionPipeLossBar = (rho * g * (sucPipeM + hv101M)) / 100000;
  state.pressure.dischargePipeLossBar = (rho * g * disPipeM) / 100000;
  state.pressure.outletPipeLossBar = (rho * g * (outPipeM + hv102M + fcv102M)) / 100000;
  state.pressure.recircPipeLossBar = (rho * g * (recPipeM + hv103M)) / 100000;

  hv101.dpBar = (rho * g * hv101M) / 100000;
  hv101.flowLmin = state.flow.pumpTotalLmin;
  hv102.dpBar = (rho * g * hv102M) / 100000;
  hv102.flowLmin = state.flow.outletLmin;
  fcv102.dpBar = (rho * g * fcv102M) / 100000;
  fcv102.flowLmin = state.flow.outletLmin;
  hv103.dpBar = (rho * g * hv103M) / 100000;
  hv103.flowLmin = state.flow.recircLmin;

  return qOutM3s;
}

export function calculatePressureAndPower(
  state: HydraulicState,
  constants: HydraulicConstants,
): PressureState {
  const p = constants.pump;
  const hv101 = state.valves.list.hv101;
  const hv102 = state.valves.list.hv102;
  const fcv102 = state.valves.list.fcv102;
  const rho = state.fluid.densityKgm3;
  const g = constants.g;

  const hydroBar = (rho * g * state.tank.levelM) / 100000;
  const sucOpen = hv101.actualPct > 0.1 && hv101.effectiveFlowFrac > 0;
  const suctionStaticBar = sucOpen
    ? Math.max(0, hydroBar - state.pressure.suctionPipeLossBar)
    : 0;
  const suctionDynamicBar = sucOpen
    ? (0.5 * rho * state.flow.suctionVelocityMs * state.flow.suctionVelocityMs) / 100000
    : 0;
  const suctionBar = suctionStaticBar + suctionDynamicBar;

  const pumpAddBar = (rho * g * state.pump.headM) / 100000;
  const calcDischargeStaticBar = state.pump.operating
    ? suctionStaticBar + pumpAddBar
    : hv101.actualPct > 0.1
      ? suctionStaticBar
      : 0.05;
  const pumpDischargeDynamicBar =
    state.pump.operating || state.flow.pumpTotalM3s > 1e-6
      ? (0.5 * rho * state.flow.dischargeVelocityMs * state.flow.dischargeVelocityMs) / 100000
      : 0;
  const calcDischargeBar = calcDischargeStaticBar + pumpDischargeDynamicBar;

  const pumpDischargeBar =
    state.manualOverrides.pressureBar !== null
      ? state.manualOverrides.pressureBar
      : Math.max(0.05, calcDischargeBar);
  const pumpDischargeStaticBar =
    state.manualOverrides.pressureBar !== null
      ? Math.max(0.05, state.manualOverrides.pressureBar - pumpDischargeDynamicBar)
      : Math.max(0.05, calcDischargeStaticBar);

  if (
    state.pump.operating &&
    state.pump.speedRatio > 0.05 &&
    calcDischargeBar > p.maxOperatingPressureBar + 1e-4
  ) {
    state.pump.overPressureTripped = true;
    state.pump.faultActive = true;
    state.pump.faultReason = "OVERPRESSURE";
    state.pump.operatingState = "FAULT";
  }

  const preValveOutletBar = Math.max(
    0.05,
    pumpDischargeStaticBar - state.pressure.dischargePipeLossBar,
  );
  const outletValveOpen =
    hv102.actualPct > 0.1 &&
    fcv102.actualPct > 0.1 &&
    hv102.effectiveFlowFrac > 0 &&
    fcv102.effectiveFlowFrac > 0;
  const valveDropBar = hv102.dpBar + fcv102.dpBar;
  const outletHeaderStaticBar =
    outletValveOpen && state.flow.outletM3s > 1e-6
      ? Math.max(0.05, preValveOutletBar - valveDropBar)
      : 0.05;
  const outletHeaderDynamicBar =
    outletValveOpen && state.flow.outletM3s > 1e-6
      ? (0.5 * rho * state.flow.outletVelocityMs * state.flow.outletVelocityMs) / 100000
      : 0;
  const outletHeaderBar = outletHeaderStaticBar + outletHeaderDynamicBar;

  state.pressure.supplyBar = state.system?.emergencyStop
    ? 0
    : Number(((rho * g * p.supplyHeadNominalM) / 100000).toFixed(2));
  state.pressure.hydroBar = hydroBar;
  state.pressure.suctionStaticBar = suctionStaticBar;
  state.pressure.suctionDynamicBar = suctionDynamicBar;
  state.pressure.suctionBar = suctionBar;
  state.pressure.pumpDischargeStaticBar = pumpDischargeStaticBar;
  state.pressure.pumpDischargeDynamicBar = pumpDischargeDynamicBar;
  state.pressure.pumpDischargeBar = pumpDischargeBar;
  state.pressure.preValveOutletBar = preValveOutletBar;
  state.pressure.outletHeaderStaticBar = outletHeaderStaticBar;
  state.pressure.outletHeaderDynamicBar = outletHeaderDynamicBar;
  state.pressure.outletHeaderBar = outletHeaderBar;

  const rN = state.pump.speedRatio;
  const qBep = Math.max(5, p.bepFlowLmin * rN);
  const qPumpLmin = state.flow.pumpTotalLmin;
  const effPct =
    state.pump.operating && qPumpLmin > 0.5
      ? p.peakEfficiencyPct * Math.max(0, 1 - Math.pow((qPumpLmin - qBep) / qBep, 2))
      : 0;
  const hydKw = (rho * g * state.flow.pumpTotalM3s * state.pump.headM) / 1000;
  const shaftKw = state.pump.operating
    ? Math.max(0.06 * rN * rN * rN, hydKw / Math.max(0.32, effPct / 100) + 0.14 * rN * rN * rN)
    : state.pump.speedRatio > 0.01
      ? 0.14 * rN * rN * rN
      : 0;

  state.pump.efficiencyPct = effPct;
  state.pump.hydraulicPowerKw = hydKw;
  state.pump.shaftPowerKw = shaftKw;
  state.pump.motorLoadPct = (shaftKw / Math.max(0.1, p.motorRatedPowerKw)) * 100;
  state.pump.speedRpm = Math.round(p.pumpRatedSpeedRpm * rN);
  state.pump.motorSpeedRpm = Math.round(p.motorRatedSpeedRpm * rN);
  return state.pressure;
}
