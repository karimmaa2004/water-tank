import type {
  SENSOR_FAULT_MODES,
  VALVE_CHARACTERISTICS,
  VALVE_STATES,
} from "../constants.ts";

export type ValveCharacteristic = (typeof VALVE_CHARACTERISTICS)[number];
export type ValveState = (typeof VALVE_STATES)[number];
export type ValveId =
  | "hv100"
  | "fcv101"
  | "hv101"
  | "hv102"
  | "fcv102"
  | "hv103"
  | "dv101";
export type ValveKind = "isolation" | "control" | "bypass" | "drain";

export interface ValveSpec {
  id: ValveId;
  tag: string;
  name: string;
  kind: ValveKind;
  targetPct: number;
  actualPct: number;
  openingFrac: number;
  characteristic: ValveCharacteristic;
  cv: number;
  kv: number;
  effectiveFlowFrac: number;
  strokeRatePctPerSec: number;
  fault: boolean;
  faultReason: string | null;
  state: ValveState;
  dpBar: number;
  flowLmin: number;
}

export type ValveMap = Record<ValveId, ValveSpec>;

export interface ValvesState {
  list: ValveMap;
  inletIsoOpen: boolean;
  inletOpeningPct: number;
  inletTargetPct: number;
  inletState: ValveState;
  inletCharacteristic: ValveCharacteristic;
  inletCv: number;
  suctionIsoOpen: boolean;
  suctionIsoPct: number;
  outletOpen: boolean;
  outletIsoOpen: boolean;
  outletOpeningPct: number;
  outletTargetPct: number;
  outletState: ValveState;
  outletCharacteristic: ValveCharacteristic;
  outletCv: number;
  recircOpeningPct: number;
  recircTargetPct: number;
  recircState: ValveState;
  drainOpen: boolean;
  drainOpeningPct: number;
  anyFault: boolean;
  faultedTags: string[];
}

export interface PipeSpec {
  id: string;
  material: string;
  nominalSize: string;
  diameterM: number;
  lengthM: number;
  roughnessM: number;
  kFittings: number;
  fittings: string[];
  dischargeElevationM?: number;
  kPumpIdle?: number;
  headerBackpressureM?: number;
}

export interface PipeNetworkCatalog {
  suctionPipe: PipeSpec;
  dischargePipe: PipeSpec;
  inletPipe: PipeSpec & { dischargeElevationM: number };
  outletPipe: PipeSpec & { kPumpIdle: number; headerBackpressureM: number };
  recircPipe: PipeSpec;
  drainPipe: PipeSpec;
}

export type PumpOperatingState = "OFF" | "STARTING" | "RUNNING" | "STOPPING" | "FAULT";

export interface PumpState {
  commandRun: boolean;
  operatingState: PumpOperatingState;
  operating: boolean;
  faultActive: boolean;
  faultReason: string | null;
  speedSetpointPct: number;
  speedRatio: number;
  speedRpm: number;
  motorSpeedRpm: number;
  motorLoadPct: number;
  motorRatedPowerKw: number;
  motorRatedSpeedRpm: number;
  pumpRatedSpeedRpm: number;
  ratedHeadM: number;
  minSuctionPressureBar: number;
  maxOperatingPressureBar: number;
  headM: number;
  efficiencyPct: number;
  hydraulicPowerKw: number;
  shaftPowerKw: number;
  dryRunTripped: boolean;
  overPressureTripped: boolean;
  deadHead: boolean;
}

export interface PumpConstants {
  motorRatedPowerKw: number;
  motorRatedSpeedRpm: number;
  pumpRatedSpeedRpm: number;
  ratedRpm: number;
  shutoffHeadM: number;
  ratedHeadM: number;
  headDropCoeff: number;
  bepFlowLmin: number;
  peakEfficiencyPct: number;
  minSuctionPressureBar: number;
  maxOperatingPressureBar: number;
  supplyHeadNominalM: number;
}

export interface TankState {
  diameterM: number;
  radiusM: number;
  heightM: number;
  areaM2: number;
  maxLevelM: number;
  minLevelM: number;
  maxVolumeM3: number;
  minVolumeM3: number;
  maxCapacityL: number;
  minCapacityL: number;
  initialLevelM: number;
  initialVolumeM3: number;
  levelM: number;
  volumeM3: number;
  volumeL: number;
  levelPct: number;
}

export interface FlowState {
  inletM3s: number;
  inletLmin: number;
  outletM3s: number;
  outletLmin: number;
  recircM3s: number;
  recircLmin: number;
  pumpTotalM3s: number;
  pumpTotalLmin: number;
  drainM3s: number;
  drainLmin: number;
  netM3s: number;
  suctionVelocityMs: number;
  dischargeVelocityMs: number;
  inletVelocityMs: number;
  outletVelocityMs: number;
  recircVelocityMs: number;
  drainVelocityMs: number;
}

export interface PressureState {
  supplyBar: number;
  inletPreValveBar: number;
  inletNozzleBar: number;
  hydroBar: number;
  suctionStaticBar: number;
  suctionDynamicBar: number;
  suctionBar: number;
  pumpDischargeStaticBar: number;
  pumpDischargeDynamicBar: number;
  pumpDischargeBar: number;
  preValveOutletBar: number;
  outletHeaderStaticBar: number;
  outletHeaderDynamicBar: number;
  outletHeaderBar: number;
  suctionPipeLossBar: number;
  dischargePipeLossBar: number;
  inletPipeLossBar: number;
  outletPipeLossBar: number;
  recircPipeLossBar: number;
}

export interface FluidState {
  tempC: number;
  densityKgm3: number;
  dynamicViscosityPas: number;
  kinematicViscosityM2s: number;
}

export interface ThermalState {
  ambientTempC: number;
  inletSupplyTempC: number;
  heatLossCoeffWm2K: number;
  heaterPowerKw: number;
  tankWallAreaM2: number;
  pumpHeatKw: number;
  inletAdvectKw: number;
  ambientLossKw: number;
  netHeatKw: number;
  dTdtCPerMin: number;
}

export interface ThermalConstants {
  specificHeatJkgK: number;
  deadHeadChurnKw: number;
  defaultAmbientC: number;
  defaultInletSupplyTempC: number;
  defaultHeatLossWm2K: number;
  defaultHeaterPowerKw: number;
}

export type SensorFaultMode = (typeof SENSOR_FAULT_MODES)[number];
export type SensorQuality = "GOOD" | "UNCERTAIN" | "BAD";
export type SensorId = "lt101" | "ft101" | "ft102" | "pt101" | "pt102" | "pt103" | "tt101";

export interface SensorChannel {
  id: SensorId;
  tag: string;
  name: string;
  unit: string;
  plcAddress: string;
  scadaTag: string;
  rangeMin: number;
  rangeMax: number;
  accuracyPct: number;
  noiseStd: number;
  calibrationOffset: number;
  calErrorBias: number;
  tauSec: number;
  faultMode: SensorFaultMode;
  quality: SensorQuality;
  status: SensorFaultMode;
  physicalValue: number;
  filteredValue: number;
  sensorValue: number;
  maSignal: number;
  plcRawCounts: number;
  plcInputValue: number;
  scadaValue: number;
  lastValidValue: number;
  frozenValue: number;
  frozenMa: number;
  hasTotalizer: boolean;
  totalizerL: number;
  _prngState: number;
  _lastNoise: number;
  source: {
    physical: string;
    transmitter: string;
    plcChannel: string;
    scada: string;
  };
}

export type SensorsMap = Record<SensorId, SensorChannel>;

export interface SensorsSummary {
  anyFault: boolean;
  faultedTags: string[];
  goodCount: number;
  badCount: number;
  uncertainCount: number;
}

export interface AlarmsState {
  highLevel: boolean;
  lowLevel: boolean;
  highSwitchLSH: boolean;
  lowSwitchLSL: boolean;
  dryRun: boolean;
  overPressure: boolean;
  deadHead: boolean;
  valveFault: boolean;
  sensorFault: boolean;
  sensorFaultTags: string[];
  capacityReached: boolean;
  processFault: boolean;
}

export interface SystemSafetyState {
  emergencyStop: boolean;
}

export interface ManualOverrides {
  outletLmin: number | null;
  pressureBar: number | null;
  tempC: number | null;
}

export interface HydraulicState {
  tank: TankState;
  valves: ValvesState;
  pump: PumpState;
  flow: FlowState;
  pressure: PressureState;
  fluid: FluidState;
  thermal: ThermalState;
  sensors: SensorsMap;
  sensorsSummary: SensorsSummary;
  alarms: AlarmsState;
  physicsEnabled: boolean;
  system: SystemSafetyState;
  manualOverrides: ManualOverrides;
}

export interface HydraulicConstants {
  g: number;
  pipes: PipeNetworkCatalog;
  suctionPipe: PipeSpec;
  dischargePipe: PipeSpec;
  inletPipe: PipeSpec & { dischargeElevationM: number };
  outletPipe: PipeSpec & { kPumpIdle: number; headerBackpressureM: number };
  recircPipe: PipeSpec;
  drainPipe: PipeSpec;
  pump: PumpConstants;
  thermal: ThermalConstants;
}

export interface HydraulicEngineConfig {
  maxLevelM?: number;
  minLevelM?: number;
  heightM?: number;
  radiusM?: number;
  diameterM?: number;
  maxCapacityL?: number;
  initialLevelM?: number;
  motorRatedPowerKw?: number;
  motorRatedSpeedRpm?: number;
  pumpRatedSpeedRpm?: number;
  shutoffHeadM?: number;
  ratedHeadM?: number;
  bepFlowLmin?: number;
  peakEfficiencyPct?: number;
  minSuctionPressureBar?: number;
  maxOperatingPressureBar?: number;
  speedSetpointPct?: number;
  ambientTempC?: number;
  inletSupplyTempC?: number;
  heatLossCoeffWm2K?: number;
  heaterPowerKw?: number;
  inletOpeningPct?: number;
  inletCharacteristic?: ValveCharacteristic;
  inletCv?: number;
  inletIsoOpen?: boolean;
  inletIsoCharacteristic?: ValveCharacteristic;
  inletIsoCv?: number;
  inletIsoFault?: boolean;
  inletFault?: boolean;
  suctionIsoOpen?: boolean;
  suctionIsoCharacteristic?: ValveCharacteristic;
  suctionIsoCv?: number;
  suctionIsoFault?: boolean;
  outletOpen?: boolean;
  outletOpeningPct?: number;
  outletCharacteristic?: ValveCharacteristic;
  outletCv?: number;
  outletIsoOpen?: boolean;
  outletIsoCharacteristic?: ValveCharacteristic;
  outletIsoCv?: number;
  outletIsoFault?: boolean;
  outletFault?: boolean;
  recircOpeningPct?: number;
  recircCharacteristic?: ValveCharacteristic;
  recircCv?: number;
  recircFault?: boolean;
  drainOpen?: boolean;
  drainCharacteristic?: ValveCharacteristic;
  drainCv?: number;
  drainFault?: boolean;
  pumpRunning?: boolean;
  startFromRest?: boolean;
  tempC?: number;
  physicsEnabled?: boolean;
  lt101NoiseStd?: number;
  lt101Offset?: number;
  ft101NoiseStd?: number;
  ft101Offset?: number;
  ft102NoiseStd?: number;
  ft102Offset?: number;
  pt101NoiseStd?: number;
  pt101Offset?: number;
  pt102NoiseStd?: number;
  pt102Offset?: number;
  pt103NoiseStd?: number;
  pt103Offset?: number;
  tt101NoiseStd?: number;
  tt101Offset?: number;
}

export type AlarmSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "INFO";
export type AlarmLifecycleState = "ACTIVE_UNACK" | "ACTIVE_ACK" | "RTN_UNACK" | "CLEARED";

export interface ActiveAlarmSpec {
  code: string;
  title: string;
  severity: AlarmSeverity;
  tag: string;
  message: string;
}

export interface AlarmRecord {
  id: string;
  code: string;
  title: string;
  severity: AlarmSeverity;
  source: "SIMULATION" | "REAL_PLC";
  tag: string;
  message: string;
  state: AlarmLifecycleState;
  raisedAt: string;
  lastUpdatedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
  clearedAt: string | null;
  occurrences: number;
}

export interface HistorianAlarmState {
  activeCount: number;
  unackCount: number;
  criticalCount: number;
  activeAlarms: AlarmRecord[];
  history: AlarmRecord[];
  timestamp: string | null;
}

export interface TrendSample {
  ts: string;
  ms: number;
  levelPct: number | null;
  levelM: number | null;
  inletLmin: number | null;
  outletLmin: number | null;
  pressureBar: number | null;
  tempC: number | null;
  mode: "SIMULATION" | "REAL_PLC";
  quality: "SIMULATED" | "GOOD" | "UNCERTAIN" | "BAD";
}
