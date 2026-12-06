export const VALVE_CHARACTERISTICS = [
  "linear",
  "equal_percentage",
  "quick_opening",
] as const;

export const VALVE_STATES = [
  "OPEN",
  "CLOSED",
  "OPENING",
  "CLOSING",
  "PARTIALLY_OPEN",
  "FAULT",
] as const;

export const SENSOR_FAULT_MODES = [
  "NORMAL",
  "DISCONNECTED",
  "OUT_OF_RANGE",
  "FROZEN",
  "SIGNAL_FAILURE",
  "CALIBRATION_ERROR",
] as const;

export interface CameraPreset {
  label: string;
  pos: readonly [number, number, number] | null;
  target: readonly [number, number, number] | null;
}

export type CameraViewId =
  | "operator"
  | "front"
  | "side"
  | "top"
  | "pump"
  | "tank"
  | "orbit";

export const CAMERA_PRESETS: Record<CameraViewId, CameraPreset> = {
  operator: { label: "OPERATOR", pos: [0.15, 3.85, 12.5], target: [-0.2, 2.35, 0] },
  front: { label: "FRONT", pos: [-0.2, 2.65, 13.4], target: [-0.2, 2.35, 0] },
  side: { label: "SIDE", pos: [-11.4, 2.85, 2.2], target: [-0.8, 2.15, 0] },
  top: { label: "TOP", pos: [-0.2, 13.8, 2.4], target: [-0.2, 1.6, 0] },
  pump: { label: "PUMP", pos: [-2.75, 1.85, 3.15], target: [-3.05, 0.88, 0.15] },
  tank: { label: "TANK", pos: [1.55, 2.75, 4.45], target: [-0.15, 2.25, 0.05] },
  orbit: { label: "FREE ORBIT", pos: null, target: null },
};

export const SIMULATION_DEFAULTS = {
  maxLevelM: 4.0,
  minLevelM: 0.08,
  maxCapacityL: 4000,
  initialLevelM: 2.85,
  inletIsoOpen: true,
  inletOpeningPct: 60,
  inletCharacteristic: "linear",
  inletCv: 11.5,
  suctionIsoOpen: true,
  outletOpen: true,
  outletIsoOpen: true,
  outletOpeningPct: 82,
  outletCharacteristic: "equal_percentage",
  outletCv: 13.0,
  recircOpeningPct: 20,
  recircCharacteristic: "linear",
  recircCv: 9.0,
  drainOpen: false,
  pumpRunning: true,
  speedSetpointPct: 100,
  motorRatedPowerKw: 1.5,
  motorRatedSpeedRpm: 1450,
  pumpRatedSpeedRpm: 1450,
  ratedHeadM: 19.75,
  shutoffHeadM: 24.5,
  bepFlowLmin: 120.0,
  peakEfficiencyPct: 78.0,
  minSuctionPressureBar: 0.008,
  maxOperatingPressureBar: 3.5,
  tempC: 22.5,
  ambientTempC: 20.0,
  inletSupplyTempC: 22.3,
  heatLossCoeffWm2K: 18.0,
  heaterPowerKw: 0.0,
  physicsEnabled: true,
} as const;
