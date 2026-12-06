import { MathUtils } from "three";
import type { PlcGatewayClient } from "../plc/plcGatewayClient.ts";
import type { PlcStateStore } from "../plc/plcStateStore.ts";
import type {
  SensorFaultMode,
  SensorId,
  SensorQuality,
  SensorsSummary,
  ValveId,
  ValveState,
} from "../shared/types/hydraulic.ts";
import type {
  PlcCommState,
  PlcConfig,
  PlcDiagnostics,
} from "../shared/types/plc.ts";
import type { HydraulicEngine } from "../simulation/HydraulicEngine.ts";
import type { ScadaSimState } from "./scadaState.ts";

export interface UiValveView {
  actualPct: number;
  targetPct: number;
  openingFrac: number;
  fault: boolean;
  state: ValveState;
}

export type UiValveMap = Record<ValveId, UiValveView>;

export interface UiSensorView {
  scadaValue: number | null;
  sensorValue: number | null;
  physicalValue: number | null;
  quality: SensorQuality;
  faultMode: SensorFaultMode;
  status: string;
  maSignal: number | null;
  totalizerL: number | null;
  unit: string;
}

export type UiSensorsMap = Record<SensorId, UiSensorView>;

export interface UiThermalView {
  ambientTempC: number | null;
  netHeatKw: number | null;
}

export interface HydraulicsFrameSnapshot {
  realMode: boolean;
  hwConnected: boolean;
  commState: PlcCommState;
  gatewayCfg: PlcConfig;
  gatewayDiag: PlcDiagnostics;
  hasLevel: boolean;
  hasMaxM: boolean;
  hasCapL: boolean;
  hasRatedRpm: boolean;
  hasSpeedRpm: boolean;
  hasInlet: boolean;
  hasOutlet: boolean;
  hasPressure: boolean;
  hasTemp: boolean;
  missingCoreTags: string[];
  levelM: number | null;
  levelPct: number | null;
  volumeL: number | null;
  maxM: number | null;
  maxCapL: number | null;
  levelFracCur: number;
  hydroBar: number | null;
  suctionBar: number | null;
  suctionStaticBar: number | null;
  suctionDynamicBar: number;
  pumpDischargeStaticBar: number | null;
  pumpDischargeDynamicBar: number;
  pumpPressBar: number | null;
  outletHeaderStaticBar: number | null;
  outletHeaderDynamicBar: number;
  outletPressBar: number | null;
  inletVelMs: number;
  outletVelMs: number;
  recircVelMs: number;
  effPct: number | null;
  shaftPowerKw: number | null;
  headM: number | null;
  speedRatio: number;
  speedRpm: number | null;
  operatingState: string;
  faultReason: string | null;
  netLmin: number | null;
  rho: number | null;
  hasPrime: boolean;
  valvesList: UiValveMap;
  sensors: UiSensorsMap;
  sensorsSummary: SensorsSummary;
  thermal: UiThermalView;
}

export interface HydraulicsBridgeDeps {
  hydraulicEngine: HydraulicEngine;
  plcStore: PlcStateStore;
  plcGatewayClient: PlcGatewayClient;
  sim: ScadaSimState;
  isSoftwareGl: boolean;
}

export function computeHydraulicsAndMassBalance(
  dt: number,
  deps: HydraulicsBridgeDeps,
): HydraulicsFrameSnapshot {
  const { hydraulicEngine, plcStore, plcGatewayClient, sim, isSoftwareGl } = deps;
  const { plcState, tagMeta, TAG_SCHEMA } = plcStore;
  const snap = plcGatewayClient.snapshot;
  const realMode = snap.mode === "REAL_PLC";
  const hwConnected = realMode && snap.commState === "CONNECTED";
  const dampRate = isSoftwareGl ? 32 : 24;

  if (!realMode) {
    const s = hydraulicEngine.update(dt, sim.timeScale);
    plcStore.syncPlcFromEngine();

    const vl = s.valves.list;
    sim.curPump = MathUtils.damp(sim.curPump, s.pump.speedRatio, dampRate, dt);
    sim.curValve = vl.fcv102.openingFrac;
    sim.curInletValve = vl.fcv101.openingFrac;
    sim.curHv100 = vl.hv100.openingFrac;
    sim.curHv101 = vl.hv101.openingFrac;
    sim.curHv102 = vl.hv102.openingFrac;
    sim.curHv103 = vl.hv103.openingFrac;
    sim.curDrain = vl.dv101.openingFrac;

    sim.curInlet = MathUtils.damp(sim.curInlet, s.flow.inletLmin, dampRate, dt);
    sim.curOutlet = MathUtils.damp(sim.curOutlet, s.flow.outletLmin, dampRate, dt);
    sim.curRecirc = MathUtils.damp(sim.curRecirc, s.flow.recircLmin, dampRate, dt);
    sim.curDrainFlow = MathUtils.damp(sim.curDrainFlow, s.flow.drainLmin, dampRate, dt);
    sim.curTempC = s.fluid.tempC;
    sim.curLevelM = s.tank.levelM;

    return {
      realMode: false,
      hwConnected: false,
      commState: "SIMULATION",
      gatewayCfg: snap.config,
      gatewayDiag: snap.diagnostics,
      hasLevel: true,
      hasMaxM: true,
      hasCapL: true,
      hasRatedRpm: true,
      hasSpeedRpm: true,
      hasInlet: true,
      hasOutlet: true,
      hasPressure: true,
      hasTemp: true,
      missingCoreTags: [],
      levelM: s.tank.levelM,
      levelPct: s.tank.levelPct,
      volumeL: s.tank.volumeL,
      maxM: s.tank.maxLevelM,
      maxCapL: Number(plcState.DB1_Tank.MaxCapacity_L),
      levelFracCur: Math.max(0, Math.min(1, s.tank.levelM / s.tank.maxLevelM)),
      hydroBar: s.pressure.hydroBar,
      suctionBar: s.pressure.suctionBar,
      suctionStaticBar: s.pressure.suctionStaticBar,
      suctionDynamicBar: s.pressure.suctionDynamicBar,
      pumpDischargeStaticBar: s.pressure.pumpDischargeStaticBar,
      pumpDischargeDynamicBar: s.pressure.pumpDischargeDynamicBar,
      pumpPressBar: s.pressure.pumpDischargeBar,
      outletHeaderStaticBar: s.pressure.outletHeaderStaticBar,
      outletHeaderDynamicBar: s.pressure.outletHeaderDynamicBar,
      outletPressBar: s.pressure.outletHeaderBar,
      inletVelMs: s.flow.inletVelocityMs,
      outletVelMs: s.flow.outletVelocityMs,
      recircVelMs: s.flow.recircVelocityMs,
      effPct: s.pump.efficiencyPct,
      shaftPowerKw: s.pump.shaftPowerKw,
      headM: s.pump.headM,
      speedRatio: s.pump.speedRatio,
      speedRpm: s.pump.speedRpm,
      operatingState: s.pump.operatingState,
      faultReason: s.pump.faultReason,
      netLmin: s.flow.netM3s * 60000,
      rho: s.fluid.densityKgm3,
      hasPrime: vl.hv101.actualPct > 0.5 && s.tank.levelM > s.tank.minLevelM,
      valvesList: vl,
      sensors: s.sensors,
      sensorsSummary: s.sensorsSummary,
      thermal: s.thermal,
    };
  }

  // REAL_PLC mode: never step local physics or silently invent fallback numbers for missing PLC tags
  const serverTags = snap.tags || {};
  const plcRecord = plcState as unknown as Record<string, Record<string, unknown>>;
  TAG_SCHEMA.forEach((schema) => {
    if (schema.tag === "DB1_System.CameraMode") return;
    const rt = serverTags[schema.tag];
    const [blk, fld] = schema.tag.split(".");
    if (rt) {
      const q = hwConnected ? rt.quality || "BAD" : "BAD";
      tagMeta.set(schema.tag, {
        quality: q,
        lastUpdate: rt.lastUpdate || null,
        commStatus: hwConnected
          ? rt.commStatus || "OK"
          : snap.commState || "DISCONNECTED",
      });
      if (plcRecord[blk]) {
        plcRecord[blk][fld] = hwConnected && q !== "BAD" ? rt.value : null;
      }
    } else {
      tagMeta.set(schema.tag, {
        quality: "BAD",
        lastUpdate: null,
        commStatus: snap.commState || "DISCONNECTED",
      });
      if (plcRecord[blk]) plcRecord[blk][fld] = null;
    }
  });

  const readNumTag = (tag: string): number | null =>
    plcStore.readNumTag(tag, hwConnected);

  const rawMaxM = readNumTag("DB1_Tank.MaxLevel_m");
  const hasMaxM = rawMaxM !== null && rawMaxM > 0.1;
  const maxM = hasMaxM ? rawMaxM : null;

  const rawLevelM = readNumTag("DB1_Tank.WaterLevel_m");
  const hasLevel = rawLevelM !== null && hasMaxM && maxM !== null;
  const levelM = hasLevel && maxM !== null ? Math.max(0, Math.min(maxM, rawLevelM)) : null;
  const levelPct =
    hasLevel && levelM !== null && maxM !== null
      ? Math.max(0, Math.min(100, (levelM / maxM) * 100))
      : null;

  const rawCapL = readNumTag("DB1_Tank.MaxCapacity_L");
  const hasCapL = rawCapL !== null && rawCapL > 0;
  const maxCapL = hasCapL ? rawCapL : null;
  const rawVolL = readNumTag("DB1_Tank.Volume_L");
  const volumeL =
    rawVolL !== null
      ? rawVolL
      : hasLevel && hasCapL && levelPct !== null && maxCapL !== null
        ? (levelPct / 100) * maxCapL
        : null;

  const inletLmin = readNumTag("DB1_Flow.Inlet_Lmin");
  const outletLmin = readNumTag("DB1_Flow.Outlet_Lmin");
  const recircLmin = readNumTag("DB1_Flow.Recirc_Lmin");
  const drainLmin = readNumTag("DB1_Flow.Drain_Lmin");
  const hasInlet = inletLmin !== null;
  const hasOutlet = outletLmin !== null;

  const ratedRpm = readNumTag("DB1_Pump.RatedSpeed_rpm");
  const hasRatedRpm = ratedRpm !== null && ratedRpm > 0;
  const speedRpm = readNumTag("DB1_Pump.Speed_rpm");
  const hasSpeedRpm = speedRpm !== null && speedRpm >= 0;
  const speedRatio =
    hasRatedRpm && hasSpeedRpm && ratedRpm !== null && speedRpm !== null
      ? Math.min(1.3, speedRpm / ratedRpm)
      : 0;

  const tempC = readNumTag("DB1_Flow.Temp_C");
  const hasTemp = tempC !== null;
  const hydroBar = readNumTag("DB1_Tank.HydroPressure_bar");
  const suctionBar = readNumTag("DB1_Flow.SuctionPressure_bar");
  const pumpPressBar = readNumTag("DB1_Flow.Pressure_bar");
  const hasPressure = pumpPressBar !== null;
  const outletPressBar = readNumTag("DB1_Flow.OutletPressure_bar");
  const effPct = readNumTag("DB1_Pump.Efficiency_pct");
  const shaftPowerKw = readNumTag("DB1_Pump.Power_kW");
  const headM = readNumTag("DB1_Pump.Head_m");
  const inletTotalL =
    readNumTag("DB1_Sensors.FT101_Total_L") ??
    readNumTag("DB1_Flow.TotalInlet_L");
  const outletTotalL =
    readNumTag("DB1_Sensors.FT102_Total_L") ??
    readNumTag("DB1_Flow.TotalOutlet_L");

  const missingCoreTags: string[] = [];
  if (hwConnected) {
    if (rawLevelM === null) missingCoreTags.push("DB1_Tank.WaterLevel_m");
    if (!hasMaxM) missingCoreTags.push("DB1_Tank.MaxLevel_m");
    if (!hasCapL) missingCoreTags.push("DB1_Tank.MaxCapacity_L");
    if (!hasInlet) missingCoreTags.push("DB1_Flow.Inlet_Lmin");
    if (!hasOutlet) missingCoreTags.push("DB1_Flow.Outlet_Lmin");
    if (!hasPressure) missingCoreTags.push("DB1_Flow.Pressure_bar");
    if (!hasTemp) missingCoreTags.push("DB1_Flow.Temp_C");
    if (!hasSpeedRpm) missingCoreTags.push("DB1_Pump.Speed_rpm");
    if (!hasRatedRpm) missingCoreTags.push("DB1_Pump.RatedSpeed_rpm");
  }

  const animEnabled =
    hwConnected &&
    plcState.DB1_Anim.AnimationEnable !== false &&
    plcState.DB1_Ctrl.SystemStopped !== true;
  const ctrlFault =
    Boolean(plcState.DB1_Ctrl.SystemFault) ||
    Boolean(plcState.DB1_Alarms.DryRun) ||
    Boolean(plcState.DB1_Alarms.OverPressure) ||
    Boolean(plcState.DB1_System.EmergencyStop);

  const operatingState = !hwConnected
    ? "FAULT"
    : ctrlFault
      ? "FAULT"
      : (plcState.DB1_Ctrl.SystemRunning || plcState.DB1_Pump.Running) &&
          hasSpeedRpm &&
          speedRpm !== null &&
          speedRpm > 20
        ? "RUNNING"
        : hasSpeedRpm && speedRpm !== null && speedRpm > 20
          ? "STOPPING"
          : "OFF";
  plcState.DB1_Pump.State = operatingState;

  const mkValve = (pct: number | null | undefined, fault = false): UiValveView => {
    const valid = typeof pct === "number" && Number.isFinite(pct);
    const p = valid ? Math.max(0, Math.min(100, pct)) : 0;
    return {
      actualPct: p,
      targetPct: p,
      openingFrac: p / 100,
      fault: Boolean(fault) || (!hwConnected && realMode),
      state: !hwConnected
        ? "FAULT"
        : fault
          ? "FAULT"
          : !valid
            ? "CLOSED"
            : p <= 0.5
              ? "CLOSED"
              : p >= 99.5
                ? "OPEN"
                : "PARTIALLY_OPEN",
    };
  };

  const vl: UiValveMap = {
    hv100: mkValve(plcState.DB1_Valve.InletIsoOpen ? 100 : 0, false),
    hv101: mkValve(
      plcState.DB1_Valve.SuctionIsoOpen ? 100 : 0,
      Boolean(plcState.DB1_Valve.SuctionFault),
    ),
    hv102: mkValve(plcState.DB1_Valve.OutletIsoOpen ? 100 : 0, false),
    hv103: mkValve(plcState.DB1_Valve.RecircOpening_pct, false),
    fcv101: mkValve(
      plcState.DB1_Valve.InletActual_pct ?? plcState.DB1_Valve.InletOpening_pct,
      Boolean(plcState.DB1_Valve.InletFault),
    ),
    fcv102: mkValve(
      plcState.DB1_Valve.OutletActual_pct ?? plcState.DB1_Valve.OutletOpening_pct,
      Boolean(plcState.DB1_Valve.OutletFault),
    ),
    dv101: mkValve(plcState.DB1_Valve.DrainOpen ? 100 : 0, false),
  };

  const effSpeedRatio = animEnabled ? speedRatio : 0;
  const effInlet =
    animEnabled && plcState.DB1_Anim.WaterInletAnimState !== false && hasInlet && inletLmin !== null
      ? Math.max(0, inletLmin)
      : 0;
  const effOutlet =
    animEnabled && plcState.DB1_Anim.WaterOutletAnimState !== false && hasOutlet && outletLmin !== null
      ? Math.max(0, outletLmin)
      : 0;
  const effRecirc = animEnabled && recircLmin !== null ? Math.max(0, recircLmin) : 0;
  const effDrain = animEnabled && drainLmin !== null ? Math.max(0, drainLmin) : 0;

  sim.curPump = animEnabled ? MathUtils.damp(sim.curPump, effSpeedRatio, dampRate, dt) : 0;
  sim.curValve = vl.fcv102.openingFrac;
  sim.curInletValve = vl.fcv101.openingFrac;
  sim.curHv100 = vl.hv100.openingFrac;
  sim.curHv101 = vl.hv101.openingFrac;
  sim.curHv102 = vl.hv102.openingFrac;
  sim.curHv103 = vl.hv103.openingFrac;
  sim.curDrain = vl.dv101.openingFrac;
  sim.curInlet = animEnabled ? MathUtils.damp(sim.curInlet, effInlet, dampRate, dt) : 0;
  sim.curOutlet = animEnabled ? MathUtils.damp(sim.curOutlet, effOutlet, dampRate, dt) : 0;
  sim.curRecirc = animEnabled ? MathUtils.damp(sim.curRecirc, effRecirc, dampRate, dt) : 0;
  sim.curDrainFlow = animEnabled ? MathUtils.damp(sim.curDrainFlow, effDrain, dampRate, dt) : 0;
  sim.curLevelM = hasLevel && levelM !== null ? levelM : 0;
  sim.curTempC = hasTemp ? tempC : null;

  const mkSensorView = (
    tag: string,
    rawVal: number | null,
    unit: string,
    totalizerVal: number | null = null,
  ): UiSensorView => {
    const meta = tagMeta.get(tag) || {
      quality: "BAD" as const,
      commStatus: snap.commState,
    };
    const hasNum = typeof rawVal === "number" && Number.isFinite(rawVal);
    const q: SensorQuality =
      hwConnected && hasNum
        ? meta.quality === "GOOD" || meta.quality === "UNCERTAIN"
          ? meta.quality
          : "GOOD"
        : "BAD";
    return {
      scadaValue: q !== "BAD" ? rawVal : null,
      sensorValue: q !== "BAD" ? rawVal : null,
      physicalValue: q !== "BAD" ? rawVal : null,
      quality: q,
      faultMode: q === "BAD" ? "SIGNAL_FAILURE" : "NORMAL",
      status:
        q === "BAD"
          ? hwConnected
            ? `MISSING (${tag.split(".")[1]})`
            : meta.commStatus || snap.commState
          : "NORMAL",
      maSignal: null,
      totalizerL:
        hwConnected && typeof totalizerVal === "number" && Number.isFinite(totalizerVal)
          ? totalizerVal
          : null,
      unit,
    };
  };

  const sensors: UiSensorsMap = {
    lt101: mkSensorView("DB1_Tank.WaterLevel_m", rawLevelM, "m"),
    ft101: mkSensorView("DB1_Flow.Inlet_Lmin", inletLmin, "L/min", inletTotalL),
    ft102: mkSensorView("DB1_Flow.Outlet_Lmin", outletLmin, "L/min", outletTotalL),
    pt101: mkSensorView("DB1_Tank.HydroPressure_bar", hydroBar, "bar"),
    pt102: mkSensorView("DB1_Flow.Pressure_bar", pumpPressBar, "bar"),
    pt103: mkSensorView("DB1_Flow.OutletPressure_bar", outletPressBar, "bar"),
    tt101: mkSensorView("DB1_Flow.Temp_C", tempC, "°C"),
  };

  const sensorArr = Object.entries(sensors) as Array<[SensorId, UiSensorView]>;
  const badEntries = sensorArr.filter(([, x]) => x.quality === "BAD");
  const uncertainEntries = sensorArr.filter(([, x]) => x.quality === "UNCERTAIN");
  const badCount = badEntries.length;
  const uncertainCount = uncertainEntries.length;
  const rho =
    hasTemp && tempC !== null
      ? 1000 * (1 - ((tempC - 4) * (tempC - 4)) / 140000)
      : null;

  return {
    realMode: true,
    hwConnected,
    commState: snap.commState,
    gatewayCfg: snap.config,
    gatewayDiag: snap.diagnostics,
    hasLevel,
    hasMaxM,
    hasCapL,
    hasRatedRpm,
    hasSpeedRpm,
    hasInlet,
    hasOutlet,
    hasPressure,
    hasTemp,
    missingCoreTags,
    levelM,
    levelPct,
    volumeL,
    maxM,
    maxCapL,
    levelFracCur:
      hasLevel && levelM !== null && maxM !== null
        ? Math.max(0, Math.min(1, levelM / maxM))
        : 0,
    hydroBar,
    suctionBar,
    suctionStaticBar: suctionBar,
    suctionDynamicBar: 0,
    pumpDischargeStaticBar: pumpPressBar,
    pumpDischargeDynamicBar: 0,
    pumpPressBar,
    outletHeaderStaticBar: outletPressBar,
    outletHeaderDynamicBar: 0,
    outletPressBar,
    inletVelMs: hasInlet && inletLmin !== null ? inletLmin / 600 : 0,
    outletVelMs: hasOutlet && outletLmin !== null ? outletLmin / 600 : 0,
    recircVelMs: recircLmin !== null ? recircLmin / 600 : 0,
    effPct,
    shaftPowerKw,
    headM,
    speedRatio,
    speedRpm,
    operatingState,
    faultReason: plcState.DB1_System.EmergencyStop
      ? "ESTOP"
      : snap.diagnostics?.lastErrorCode || null,
    netLmin:
      hasInlet && hasOutlet && inletLmin !== null && outletLmin !== null
        ? inletLmin - outletLmin - (drainLmin || 0)
        : null,
    rho,
    hasPrime:
      hwConnected &&
      vl.hv101.actualPct > 0.5 &&
      hasLevel &&
      levelM !== null &&
      levelM > 0.05,
    valvesList: vl,
    sensors,
    sensorsSummary: {
      anyFault: badCount > 0 || uncertainCount > 0,
      faultedTags: hwConnected
        ? [...badEntries, ...uncertainEntries].map(([k]) => k.toUpperCase())
        : badCount > 0
          ? [snap.commState]
          : [],
      goodCount: sensorArr.length - badCount - uncertainCount,
      badCount,
      uncertainCount,
    },
    thermal: {
      ambientTempC: null,
      netHeatKw: null,
    },
  };
}
