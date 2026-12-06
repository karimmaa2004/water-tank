import type {
  FluidState,
  HydraulicConstants,
  HydraulicState,
  ThermalState,
} from "../shared/types/hydraulic.ts";

export function updateFluidProperties(fluid: FluidState): void {
  const T = Math.max(0, Math.min(100, fluid.tempC));
  const dt4 = T - 4.0;
  const rho = 999.8 - 0.068 * dt4 - 0.0038 * dt4 * dt4;
  const mu = 2.414e-5 * Math.pow(10, 247.8 / (T + 133.15));
  fluid.densityKgm3 = rho;
  fluid.dynamicViscosityPas = mu;
  fluid.kinematicViscosityM2s = mu / rho;
}

export function updateThermalModel(
  state: HydraulicState,
  constants: HydraulicConstants,
  dt = 0,
): ThermalState {
  const th = state.thermal;
  const t = state.tank;
  const cTh = constants.thermal;
  const rho = state.fluid.densityKgm3;
  const cp = cTh.specificHeatJkgK;

  th.tankWallAreaM2 =
    2 * Math.PI * t.radiusM * t.heightM + 2 * Math.PI * t.radiusM * t.radiusM;
  const fluidMassKg = Math.max(25, t.volumeM3 * rho);
  const mDotIn = state.flow.inletM3s * rho;

  const pumpHeatKw = state.pump.operating
    ? Math.max(0, state.pump.shaftPowerKw - state.pump.hydraulicPowerKw) +
      (state.pump.deadHead ? cTh.deadHeadChurnKw : 0)
    : 0;
  const inletAdvectKw = (mDotIn * cp * (th.inletSupplyTempC - state.fluid.tempC)) / 1000;
  const ambientLossKw =
    (th.heatLossCoeffWm2K * th.tankWallAreaM2 * (state.fluid.tempC - th.ambientTempC)) / 1000;
  const heaterKw = Math.max(0, th.heaterPowerKw);
  const netHeatKw = pumpHeatKw + heaterKw + inletAdvectKw - ambientLossKw;
  const dTdtCPerSec = (netHeatKw * 1000) / (fluidMassKg * cp);

  th.pumpHeatKw = pumpHeatKw;
  th.inletAdvectKw = inletAdvectKw;
  th.ambientLossKw = ambientLossKw;
  th.netHeatKw = netHeatKw;
  th.dTdtCPerMin = dTdtCPerSec * 60;

  if (state.manualOverrides.tempC !== null) {
    state.fluid.tempC = state.manualOverrides.tempC;
  } else if (dt > 0) {
    state.fluid.tempC = Math.max(0, Math.min(100, state.fluid.tempC + dTdtCPerSec * dt));
  }
  updateFluidProperties(state.fluid);
  return th;
}

export function applyThermalConfig(
  state: HydraulicState,
  cfg: {
    ambientTempC?: number;
    inletSupplyTempC?: number;
    heatLossCoeffWm2K?: number;
    heaterPowerKw?: number;
  },
): ThermalState {
  const th = state.thermal;
  if (Number.isFinite(cfg.ambientTempC)) {
    th.ambientTempC = Math.max(-20, Math.min(70, Number(cfg.ambientTempC)));
  }
  if (Number.isFinite(cfg.inletSupplyTempC)) {
    th.inletSupplyTempC = Math.max(0, Math.min(95, Number(cfg.inletSupplyTempC)));
  }
  if (Number.isFinite(cfg.heatLossCoeffWm2K)) {
    th.heatLossCoeffWm2K = Math.max(0, Math.min(200, Number(cfg.heatLossCoeffWm2K)));
  }
  if (Number.isFinite(cfg.heaterPowerKw)) {
    th.heaterPowerKw = Math.max(0, Math.min(50, Number(cfg.heaterPowerKw)));
  }
  state.manualOverrides.tempC = null;
  return th;
}
