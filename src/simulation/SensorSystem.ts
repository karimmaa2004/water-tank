import { SENSOR_FAULT_MODES } from "../shared/constants.ts";
import type {
  HydraulicEngineConfig,
  HydraulicState,
  SensorChannel,
  SensorFaultMode,
  SensorId,
  SensorsMap,
  SensorsSummary,
} from "../shared/types/hydraulic.ts";

export interface MakeSensorInput {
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
  initialValue: number;
  hasTotalizer?: boolean;
  seed?: number;
}

export function createSensorChannel({
  id,
  tag,
  name,
  unit,
  plcAddress,
  scadaTag,
  rangeMin,
  rangeMax,
  accuracyPct,
  noiseStd,
  calibrationOffset,
  calErrorBias,
  tauSec,
  initialValue,
  hasTotalizer = false,
  seed = 17,
}: MakeSensorInput): SensorChannel {
  const init = Number(initialValue) || 0;
  return {
    id,
    tag,
    name,
    unit,
    plcAddress,
    scadaTag,
    rangeMin,
    rangeMax,
    accuracyPct,
    noiseStd: Math.max(0, Number(noiseStd) || 0),
    calibrationOffset: Number(calibrationOffset) || 0,
    calErrorBias: Number(calErrorBias) || 0,
    tauSec: Math.max(0.02, Number(tauSec) || 0.15),
    faultMode: "NORMAL",
    quality: "GOOD",
    status: "NORMAL",
    physicalValue: init,
    filteredValue: init,
    sensorValue: init,
    maSignal: 4.0,
    plcRawCounts: 0,
    plcInputValue: init,
    scadaValue: init,
    lastValidValue: init,
    frozenValue: init,
    frozenMa: 4.0,
    hasTotalizer,
    totalizerL: 0,
    _prngState: (seed * 1664525 + 1013904223) >>> 0,
    _lastNoise: 0,
    source: {
      physical: `HydraulicEngine.${id}`,
      transmitter: `${tag} (4–20 mA, ±${accuracyPct}% FS)`,
      plcChannel: `S7-1500 AI ${plcAddress}`,
      scada: scadaTag,
    },
  };
}

export function createSensorsMap(
  cfg: HydraulicEngineConfig,
  maxLevelM: number,
  initialLevelM: number,
  initSuctionBar: number,
): SensorsMap {
  return {
    lt101: createSensorChannel({
      id: "lt101",
      tag: "LT-101",
      name: "Radar Level Transmitter",
      unit: "m",
      plcAddress: "IW64",
      scadaTag: "DB1_Sensors.LT101_SCADA_m",
      rangeMin: 0,
      rangeMax: maxLevelM,
      accuracyPct: 0.25,
      noiseStd: Number(cfg.lt101NoiseStd ?? 0.003),
      calibrationOffset: Number(cfg.lt101Offset ?? 0),
      calErrorBias: 0.38,
      tauSec: 0.16,
      initialValue: initialLevelM,
      seed: 11,
    }),
    ft101: createSensorChannel({
      id: "ft101",
      tag: "FT-101",
      name: "Inlet Magnetic Flow Meter",
      unit: "L/min",
      plcAddress: "IW66",
      scadaTag: "DB1_Sensors.FT101_SCADA_Lmin",
      rangeMin: 0,
      rangeMax: 250,
      accuracyPct: 0.5,
      noiseStd: Number(cfg.ft101NoiseStd ?? 0.35),
      calibrationOffset: Number(cfg.ft101Offset ?? 0),
      calErrorBias: 24.0,
      tauSec: 0.14,
      initialValue: 122,
      hasTotalizer: true,
      seed: 23,
    }),
    ft102: createSensorChannel({
      id: "ft102",
      tag: "FT-102",
      name: "Outlet Magnetic Flow Meter",
      unit: "L/min",
      plcAddress: "IW68",
      scadaTag: "DB1_Sensors.FT102_SCADA_Lmin",
      rangeMin: 0,
      rangeMax: 250,
      accuracyPct: 0.5,
      noiseStd: Number(cfg.ft102NoiseStd ?? 0.35),
      calibrationOffset: Number(cfg.ft102Offset ?? 0),
      calErrorBias: -22.0,
      tauSec: 0.14,
      initialValue: 115,
      hasTotalizer: true,
      seed: 37,
    }),
    pt101: createSensorChannel({
      id: "pt101",
      tag: "PT-101",
      name: "Tank Hydrostatic Pressure Transmitter",
      unit: "bar",
      plcAddress: "IW70",
      scadaTag: "DB1_Sensors.PT101_SCADA_bar",
      rangeMin: 0,
      rangeMax: 1.0,
      accuracyPct: 0.3,
      noiseStd: Number(cfg.pt101NoiseStd ?? 0.002),
      calibrationOffset: Number(cfg.pt101Offset ?? 0),
      calErrorBias: 0.15,
      tauSec: 0.12,
      initialValue: initSuctionBar,
      seed: 53,
    }),
    pt102: createSensorChannel({
      id: "pt102",
      tag: "PT-102",
      name: "Pump Discharge Pressure Transmitter",
      unit: "bar",
      plcAddress: "IW72",
      scadaTag: "DB1_Sensors.PT102_SCADA_bar",
      rangeMin: 0,
      rangeMax: 4.0,
      accuracyPct: 0.4,
      noiseStd: Number(cfg.pt102NoiseStd ?? 0.008),
      calibrationOffset: Number(cfg.pt102Offset ?? 0),
      calErrorBias: 0.45,
      tauSec: 0.12,
      initialValue: 2.2,
      seed: 71,
    }),
    pt103: createSensorChannel({
      id: "pt103",
      tag: "PT-103",
      name: "Outlet Header Pressure Transmitter",
      unit: "bar",
      plcAddress: "IW74",
      scadaTag: "DB1_Sensors.PT103_SCADA_bar",
      rangeMin: 0,
      rangeMax: 4.0,
      accuracyPct: 0.4,
      noiseStd: Number(cfg.pt103NoiseStd ?? 0.006),
      calibrationOffset: Number(cfg.pt103Offset ?? 0),
      calErrorBias: 0.42,
      tauSec: 0.12,
      initialValue: 0.5,
      seed: 89,
    }),
    tt101: createSensorChannel({
      id: "tt101",
      tag: "TT-101",
      name: "Pt100 RTD Water Temperature Transmitter",
      unit: "°C",
      plcAddress: "IW76",
      scadaTag: "DB1_Sensors.TT101_SCADA_C",
      rangeMin: 0,
      rangeMax: 100,
      accuracyPct: 0.2,
      noiseStd: Number(cfg.tt101NoiseStd ?? 0.02),
      calibrationOffset: Number(cfg.tt101Offset ?? 0),
      calErrorBias: 6.5,
      tauSec: 1.2,
      initialValue: Number(cfg.tempC ?? 22.5),
      seed: 103,
    }),
  };
}

export function nextSensorNoise(sensor: SensorChannel, dt: number): number {
  if (sensor.noiseStd <= 0) {
    sensor._lastNoise = 0;
    return 0;
  }
  if (dt > 0) {
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      sensor._prngState = (Math.imul(1664525, sensor._prngState) + 1013904223) >>> 0;
      sum += sensor._prngState / 4294967296 - 0.5;
    }
    const bounded = Math.max(-2.5, Math.min(2.5, sum * 2.0));
    sensor._lastNoise = bounded * sensor.noiseStd;
  }
  return sensor._lastNoise;
}

export function evaluateSingleSensor(
  sensor: SensorChannel,
  physicalVal: number,
  dt = 0,
  totalizerDt = dt,
): void {
  const span = Math.max(1e-4, sensor.rangeMax - sensor.rangeMin);
  sensor.physicalValue = physicalVal;

  if (dt > 0) {
    const alpha = 1 - Math.exp(-dt / sensor.tauSec);
    sensor.filteredValue += (physicalVal - sensor.filteredValue) * alpha;
  } else {
    sensor.filteredValue = physicalVal;
  }

  const noise = nextSensorNoise(sensor, dt);
  const mode: SensorFaultMode = SENSOR_FAULT_MODES.includes(sensor.faultMode)
    ? sensor.faultMode
    : "NORMAL";

  if (mode === "DISCONNECTED") {
    sensor.status = "DISCONNECTED";
    sensor.quality = "BAD";
    sensor.maSignal = 0.0;
    sensor.plcRawCounts = -32768;
    sensor.sensorValue = sensor.rangeMin;
    sensor.plcInputValue = sensor.rangeMin;
    sensor.scadaValue = sensor.rangeMin;
    return;
  }

  if (mode === "SIGNAL_FAILURE") {
    sensor.status = "SIGNAL_FAILURE";
    sensor.quality = "BAD";
    sensor.maSignal = 3.2;
    sensor.plcRawCounts = -32768;
    sensor.sensorValue = sensor.rangeMin - span * 0.05;
    sensor.plcInputValue = sensor.rangeMin;
    sensor.scadaValue = sensor.rangeMin;
    return;
  }

  if (mode === "OUT_OF_RANGE") {
    sensor.status = "OUT_OF_RANGE";
    sensor.quality = "BAD";
    sensor.maSignal = 22.5;
    sensor.plcRawCounts = 32767;
    sensor.sensorValue = sensor.rangeMax + span * 0.15625;
    sensor.plcInputValue = sensor.rangeMax + span * 0.1851;
    sensor.scadaValue = sensor.plcInputValue;
    return;
  }

  if (mode === "FROZEN") {
    sensor.status = "FROZEN";
    sensor.quality = "UNCERTAIN";
    sensor.sensorValue = sensor.frozenValue;
    sensor.maSignal = sensor.frozenMa;
    const normFrozen = Math.max(
      0,
      Math.min(1.08, (sensor.frozenValue - sensor.rangeMin) / span),
    );
    sensor.plcRawCounts = Math.round(normFrozen * 27648);
    sensor.plcInputValue = sensor.rangeMin + (sensor.plcRawCounts / 27648) * span;
    sensor.scadaValue = sensor.plcInputValue;
    if (sensor.hasTotalizer && totalizerDt > 0) {
      sensor.totalizerL += (Math.max(0, sensor.scadaValue) / 60) * totalizerDt;
    }
    return;
  }

  const bias = mode === "CALIBRATION_ERROR" ? sensor.calErrorBias : 0;
  const rawMeas = sensor.filteredValue + sensor.calibrationOffset + bias + noise;
  const clampedMeas = Math.max(
    sensor.rangeMin,
    Math.min(sensor.rangeMax * 1.05, rawMeas),
  );
  const u = (clampedMeas - sensor.rangeMin) / span;

  sensor.sensorValue = clampedMeas;
  sensor.maSignal = 4.0 + 16.0 * u;
  sensor.plcRawCounts = Math.max(0, Math.min(29030, Math.round(27648 * u)));
  sensor.plcInputValue = sensor.rangeMin + (sensor.plcRawCounts / 27648) * span;
  sensor.scadaValue = sensor.plcInputValue;
  sensor.lastValidValue = sensor.scadaValue;
  sensor.frozenValue = sensor.sensorValue;
  sensor.frozenMa = sensor.maSignal;

  if (mode === "CALIBRATION_ERROR") {
    sensor.status = "CALIBRATION_ERROR";
    sensor.quality = "UNCERTAIN";
  } else {
    sensor.status = "NORMAL";
    sensor.quality = "GOOD";
  }

  if (sensor.hasTotalizer && totalizerDt > 0) {
    sensor.totalizerL += (Math.max(0, sensor.scadaValue) / 60) * totalizerDt;
  }
}

export function evaluateAllSensors(
  state: HydraulicState,
  dt = 0,
  totalizerDt = dt,
): void {
  const sen = state.sensors;
  if (!sen) return;

  sen.lt101.rangeMax = state.tank.maxLevelM;

  evaluateSingleSensor(sen.lt101, state.tank.levelM, dt, totalizerDt);
  evaluateSingleSensor(sen.ft101, state.flow.inletLmin, dt, totalizerDt);
  evaluateSingleSensor(sen.ft102, state.flow.outletLmin, dt, totalizerDt);
  evaluateSingleSensor(sen.pt101, state.pressure.hydroBar, dt, totalizerDt);
  evaluateSingleSensor(sen.pt102, state.pressure.pumpDischargeBar, dt, totalizerDt);
  evaluateSingleSensor(sen.pt103, state.pressure.outletHeaderBar, dt, totalizerDt);
  evaluateSingleSensor(sen.tt101, state.fluid.tempC, dt, totalizerDt);

  const all = Object.values(sen);
  const faultedTags: string[] = [];
  let goodCount = 0;
  let badCount = 0;
  let uncertainCount = 0;

  all.forEach((item) => {
    if (item.quality === "GOOD") goodCount++;
    else if (item.quality === "BAD") {
      badCount++;
      faultedTags.push(`${item.tag}:${item.status}`);
    } else {
      uncertainCount++;
      faultedTags.push(`${item.tag}:${item.status}`);
    }
  });

  const summary: SensorsSummary = {
    anyFault: faultedTags.length > 0,
    faultedTags,
    goodCount,
    badCount,
    uncertainCount,
  };
  state.sensorsSummary = summary;
}

export function applySensorFault(
  sensors: SensorsMap | null | undefined,
  id: SensorId | string,
  faultMode: SensorFaultMode | string = "NORMAL",
): boolean {
  const sensor = sensors?.[id as SensorId];
  if (!sensor) return false;
  const nextMode: SensorFaultMode = SENSOR_FAULT_MODES.includes(
    String(faultMode) as SensorFaultMode,
  )
    ? (String(faultMode) as SensorFaultMode)
    : "NORMAL";
  if (nextMode === "FROZEN" && sensor.faultMode !== "FROZEN") {
    sensor.frozenValue = sensor.sensorValue;
    sensor.frozenMa = sensor.maSignal;
  }
  sensor.faultMode = nextMode;
  return true;
}

export function applySensorConfig(
  sensors: SensorsMap | null | undefined,
  id: SensorId | string,
  cfg: {
    calibrationOffset?: number;
    noiseStd?: number;
    calErrorBias?: number;
  } = {},
): boolean {
  const sensor = sensors?.[id as SensorId];
  if (!sensor) return false;
  if (Number.isFinite(cfg.calibrationOffset)) {
    const span = Math.max(0.1, sensor.rangeMax - sensor.rangeMin);
    sensor.calibrationOffset = Math.max(
      -span,
      Math.min(span, Number(cfg.calibrationOffset)),
    );
  }
  if (Number.isFinite(cfg.noiseStd)) {
    const span = Math.max(0.1, sensor.rangeMax - sensor.rangeMin);
    sensor.noiseStd = Math.max(0, Math.min(span * 0.25, Number(cfg.noiseStd)));
  }
  if (Number.isFinite(cfg.calErrorBias)) {
    sensor.calErrorBias = Number(cfg.calErrorBias);
  }
  return true;
}

export function resetSensorTotalizer(
  sensors: SensorsMap | null | undefined,
  id: SensorId | "ALL" | string = "ALL",
): boolean {
  if (!sensors) return false;
  if (id === "ALL") {
    if (sensors.ft101) sensors.ft101.totalizerL = 0;
    if (sensors.ft102) sensors.ft102.totalizerL = 0;
    return true;
  }
  const sensor = sensors[id as SensorId];
  if (sensor && sensor.hasTotalizer) {
    sensor.totalizerL = 0;
    return true;
  }
  return false;
}
