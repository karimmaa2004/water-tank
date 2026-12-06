import {
  SENSOR_FAULT_MODES,
  VALVE_CHARACTERISTICS,
} from "../shared/constants.ts";
import {
  PLC_TAG_MAP,
  PLC_TAG_SPECS,
  createDefaultPlcState,
  createInitialTagMeta,
} from "../shared/plc/tagSchema.ts";
import type {
  SensorFaultMode,
  SensorId,
  ValveCharacteristic,
} from "../shared/types/hydraulic.ts";
import type {
  DB1PlcState,
  PlcCommState,
  PlcConfig,
  PlcOperatingMode,
  PlcTagSpec,
  TagMetaEntry,
} from "../shared/types/plc.ts";
import type { HydraulicEngine } from "../simulation/HydraulicEngine.ts";

export type TiaTagListener = (
  tagName: string,
  value: unknown,
  state: DB1PlcState,
) => void;

export interface PlcStoreCallbacks {
  isRealPlcMode?: () => boolean;
  writePlcTag?: (
    tagName: string,
    value: boolean | number | string,
    confirmed: boolean,
  ) => Promise<boolean>;
  getGatewayInfo?: () => {
    mode: PlcOperatingMode;
    commState: PlcCommState;
    config: PlcConfig;
  };
  onGaugeScaleChange?: (maxLevelM: number, maxCapacityL: number) => void;
  onUiSync?: () => void;
  onCameraModeChange?: (mode: "AUTO" | "MANUAL") => void;
  onInletSetpointChange?: (lmin: number) => void;
  getSelectedSensorId?: () => SensorId;
  onAudioValveClick?: (open: boolean) => void;
  onStatusMessage?: (msg: string, isError?: boolean) => void;
}

export interface TiaMappingExport {
  project: string;
  controller: string;
  plcMasterOnly: boolean;
  mode: PlcOperatingMode;
  commState: PlcCommState;
  endpoint: string;
  dataBlock: string;
  exportedAt: string;
  tags: Array<{
    symbolicName: string;
    s7Address: string;
    opcuaNodeId: string;
    dataType: string;
    category: string;
    direction: string;
    unit: string | null;
    writable: boolean;
    requiresConfirmation: boolean;
    quality: string;
    lastUpdate: string | null;
    commStatus: string;
    currentValue: unknown;
  }>;
}

export interface PlcStateStore {
  plcState: DB1PlcState;
  tagMeta: Map<string, TagMetaEntry>;
  TAG_SCHEMA: readonly PlcTagSpec[];
  TAG_SCHEMA_MAP: Map<string, PlcTagSpec>;
  bindCallbacks: (next: PlcStoreCallbacks) => void;
  getTiaTag: (tagName: string) => unknown;
  setTiaTag: (
    tagName: string,
    rawValue: unknown,
    skipNotify?: boolean,
    confirmed?: boolean,
  ) => boolean;
  applyTiaTags: (tagMap: Record<string, unknown>) => number;
  onTiaTagChange: (cb: TiaTagListener) => () => void;
  syncPlcFromEngine: () => void;
  recomputeDerivedTankTags: () => void;
  simBenchAction: (action: string, value: unknown) => boolean;
  exportTiaMapping: () => TiaMappingExport;
  readNumTag: (tag: string, hwConnected: boolean) => number | null;
}

function parseBoolValue(val: unknown): boolean {
  return val === true || val === "true" || val === 1 || val === "1";
}

export function formatTiaNumeric(schema: PlcTagSpec, val: unknown): string {
  if (val === null || val === undefined || !Number.isFinite(Number(val))) {
    return "—";
  }
  const num = Number(val);
  if (schema.type === "INT" || schema.type === "DINT" || schema.tag.endsWith("_rpm")) {
    return Math.round(num).toLocaleString("en-US");
  }
  if (
    schema.tag === "DB1_Pump.MinSuction_bar" ||
    schema.tag === "DB1_Sensors.LT101_Noise_m" ||
    schema.tag === "DB1_Sensors.LT101_Phys_m" ||
    schema.tag === "DB1_Sensors.LT101_PLC_m" ||
    schema.tag === "DB1_Sensors.LT101_SCADA_m" ||
    (schema.tag.startsWith("DB1_Sensors.PT") && schema.tag.endsWith("_bar"))
  ) {
    return num.toFixed(3);
  }
  if (
    schema.tag.endsWith("_m") ||
    schema.tag.endsWith("_bar") ||
    schema.tag.endsWith("_ms") ||
    schema.tag.endsWith("_kW") ||
    schema.tag.endsWith("_m2") ||
    schema.tag.endsWith("_mA") ||
    schema.tag === "DB1_Sensors.TT101_Phys_C" ||
    schema.tag === "DB1_Sensors.TT101_SCADA_C" ||
    schema.tag === "DB1_Sensors.TT101_Offset_C"
  ) {
    return num.toFixed(2);
  }
  return num.toFixed(1);
}

export function createPlcStateStore(
  engine: HydraulicEngine,
  initialCallbacks: PlcStoreCallbacks = {},
): PlcStateStore {
  const plcState: DB1PlcState = createDefaultPlcState();
  const tagMeta = createInitialTagMeta();
  const tiaListeners = new Set<TiaTagListener>();
  let callbacks: PlcStoreCallbacks = { ...initialCallbacks };

  function bindCallbacks(next: PlcStoreCallbacks): void {
    callbacks = { ...callbacks, ...next };
  }

  function getBlockRecord(block: string): Record<string, unknown> | undefined {
    return (plcState as unknown as Record<string, Record<string, unknown>>)[block];
  }

  function getTiaTag(tagName: string): unknown {
    const parts = String(tagName).split(".");
    if (parts.length !== 2) return undefined;
    const [block, field] = parts;
    return getBlockRecord(block)?.[field];
  }

  function readNumTag(tag: string, hwConnected: boolean): number | null {
    if (!hwConnected) return null;
    const meta = tagMeta.get(tag);
    if (!meta || meta.quality === "BAD") return null;
    const [blk, fld] = tag.split(".");
    const v = getBlockRecord(blk)?.[fld];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  }

  function syncPlcFromEngine(): void {
    const s = engine.state;
    const vl = s.valves.list;
    const sen = s.sensors;
    const th = s.thermal;

    plcState.DB1_Tank.WaterLevel_m = s.tank.levelM;
    plcState.DB1_Tank.WaterLevel_pct = Number(s.tank.levelPct.toFixed(1));
    plcState.DB1_Tank.MaxLevel_m = s.tank.maxLevelM;
    plcState.DB1_Tank.MaxCapacity_L = s.tank.maxCapacityL;
    plcState.DB1_Tank.Radius_m = Number(s.tank.radiusM.toFixed(3));
    plcState.DB1_Tank.Area_m2 = Number(s.tank.areaM2.toFixed(3));
    plcState.DB1_Tank.Volume_L = Math.round(s.tank.volumeL);
    plcState.DB1_Tank.HydroPressure_bar = Number(s.pressure.hydroBar.toFixed(2));

    plcState.DB1_Flow.Inlet_Lmin = Math.round(s.flow.inletLmin);
    plcState.DB1_Flow.Outlet_Lmin = Math.round(s.flow.outletLmin);
    plcState.DB1_Flow.Recirc_Lmin = Math.round(s.flow.recircLmin);
    plcState.DB1_Flow.Drain_Lmin = Number(s.flow.drainLmin.toFixed(1));
    plcState.DB1_Flow.InletVelocity_ms = Number(s.flow.inletVelocityMs.toFixed(2));
    plcState.DB1_Flow.OutletVelocity_ms = Number(s.flow.outletVelocityMs.toFixed(2));
    plcState.DB1_Flow.SuctionPressure_bar = Number(s.pressure.suctionBar.toFixed(2));
    plcState.DB1_Flow.Pressure_bar = Number(s.pressure.pumpDischargeBar.toFixed(2));
    plcState.DB1_Flow.OutletPressure_bar = Number(s.pressure.outletHeaderBar.toFixed(2));
    plcState.DB1_Flow.Temp_C = Number(s.fluid.tempC.toFixed(1));
    plcState.DB1_Flow.Density_kgm3 = Number(s.fluid.densityKgm3.toFixed(1));

    plcState.DB1_Pump.Running = s.pump.commandRun;
    plcState.DB1_Pump.State = s.pump.operatingState;
    plcState.DB1_Pump.SpeedSetpoint_pct = s.pump.speedSetpointPct;
    plcState.DB1_Pump.Speed_rpm = s.pump.speedRpm;
    plcState.DB1_Pump.RatedPower_kW = s.pump.motorRatedPowerKw;
    plcState.DB1_Pump.RatedSpeed_rpm = s.pump.pumpRatedSpeedRpm;
    plcState.DB1_Pump.RatedHead_m = Number(s.pump.ratedHeadM.toFixed(2));
    plcState.DB1_Pump.Head_m = Number(s.pump.headM.toFixed(2));
    plcState.DB1_Pump.Efficiency_pct = Number(s.pump.efficiencyPct.toFixed(1));
    plcState.DB1_Pump.Power_kW = Number(s.pump.shaftPowerKw.toFixed(2));
    plcState.DB1_Pump.MinSuction_bar = Number(s.pump.minSuctionPressureBar.toFixed(3));
    plcState.DB1_Pump.MaxPressure_bar = Number(s.pump.maxOperatingPressureBar.toFixed(2));

    plcState.DB1_Valve.OutletOpen = vl.fcv102.targetPct > 0.5;
    plcState.DB1_Valve.InletOpening_pct = Math.round(vl.fcv101.targetPct);
    plcState.DB1_Valve.OutletOpening_pct = Math.round(vl.fcv102.targetPct);
    plcState.DB1_Valve.InletActual_pct = Number(vl.fcv101.actualPct.toFixed(1));
    plcState.DB1_Valve.OutletActual_pct = Number(vl.fcv102.actualPct.toFixed(1));
    plcState.DB1_Valve.RecircOpening_pct = Number(vl.hv103.actualPct.toFixed(1));
    plcState.DB1_Valve.InletIsoOpen = vl.hv100.targetPct > 0.5;
    plcState.DB1_Valve.SuctionIsoOpen = vl.hv101.targetPct > 0.5;
    plcState.DB1_Valve.OutletIsoOpen = vl.hv102.targetPct > 0.5;
    plcState.DB1_Valve.DrainOpen = vl.dv101.targetPct > 0.5;
    plcState.DB1_Valve.InletState = vl.fcv101.state;
    plcState.DB1_Valve.OutletState = vl.fcv102.state;
    plcState.DB1_Valve.RecircState = vl.hv103.state;
    plcState.DB1_Valve.InletChar = vl.fcv101.characteristic;
    plcState.DB1_Valve.OutletChar = vl.fcv102.characteristic;
    plcState.DB1_Valve.InletCv = Number(vl.fcv101.cv.toFixed(1));
    plcState.DB1_Valve.OutletCv = Number(vl.fcv102.cv.toFixed(1));
    plcState.DB1_Valve.InletFault = vl.fcv101.fault;
    plcState.DB1_Valve.OutletFault = vl.fcv102.fault;
    plcState.DB1_Valve.SuctionFault = vl.hv101.fault;

    if (sen) {
      plcState.DB1_Sensors.LT101_Phys_m = Number(sen.lt101.physicalValue.toFixed(3));
      plcState.DB1_Sensors.LT101_mA = Number(sen.lt101.maSignal.toFixed(2));
      plcState.DB1_Sensors.LT101_IW = Math.round(sen.lt101.plcRawCounts);
      plcState.DB1_Sensors.LT101_PLC_m = Number(sen.lt101.plcInputValue.toFixed(3));
      plcState.DB1_Sensors.LT101_SCADA_m = Number(sen.lt101.scadaValue.toFixed(3));
      plcState.DB1_Sensors.LT101_Offset_m = Number(sen.lt101.calibrationOffset.toFixed(3));
      plcState.DB1_Sensors.LT101_Noise_m = Number(sen.lt101.noiseStd.toFixed(3));
      plcState.DB1_Sensors.LT101_Fault = sen.lt101.faultMode;

      plcState.DB1_Sensors.FT101_Phys_Lmin = Number(sen.ft101.physicalValue.toFixed(1));
      plcState.DB1_Sensors.FT101_mA = Number(sen.ft101.maSignal.toFixed(2));
      plcState.DB1_Sensors.FT101_IW = Math.round(sen.ft101.plcRawCounts);
      plcState.DB1_Sensors.FT101_SCADA_Lmin = Number(sen.ft101.scadaValue.toFixed(1));
      plcState.DB1_Sensors.FT101_Total_L = Number(sen.ft101.totalizerL.toFixed(1));
      plcState.DB1_Sensors.FT101_TotalReset = false;
      plcState.DB1_Sensors.FT101_Fault = sen.ft101.faultMode;

      plcState.DB1_Sensors.FT102_Phys_Lmin = Number(sen.ft102.physicalValue.toFixed(1));
      plcState.DB1_Sensors.FT102_mA = Number(sen.ft102.maSignal.toFixed(2));
      plcState.DB1_Sensors.FT102_IW = Math.round(sen.ft102.plcRawCounts);
      plcState.DB1_Sensors.FT102_SCADA_Lmin = Number(sen.ft102.scadaValue.toFixed(1));
      plcState.DB1_Sensors.FT102_Total_L = Number(sen.ft102.totalizerL.toFixed(1));
      plcState.DB1_Sensors.FT102_TotalReset = false;
      plcState.DB1_Sensors.FT102_Fault = sen.ft102.faultMode;

      plcState.DB1_Sensors.PT101_Static_bar = Number(s.pressure.hydroBar.toFixed(3));
      plcState.DB1_Sensors.PT101_SCADA_bar = Number(sen.pt101.scadaValue.toFixed(3));
      plcState.DB1_Sensors.PT101_IW = Math.round(sen.pt101.plcRawCounts);
      plcState.DB1_Sensors.PT101_Fault = sen.pt101.faultMode;

      plcState.DB1_Sensors.PT102_Static_bar = Number(s.pressure.pumpDischargeStaticBar.toFixed(3));
      plcState.DB1_Sensors.PT102_Dyn_bar = Number(s.pressure.pumpDischargeDynamicBar.toFixed(3));
      plcState.DB1_Sensors.PT102_SCADA_bar = Number(sen.pt102.scadaValue.toFixed(3));
      plcState.DB1_Sensors.PT102_IW = Math.round(sen.pt102.plcRawCounts);
      plcState.DB1_Sensors.PT102_Fault = sen.pt102.faultMode;

      plcState.DB1_Sensors.PT103_Static_bar = Number(s.pressure.outletHeaderStaticBar.toFixed(3));
      plcState.DB1_Sensors.PT103_Dyn_bar = Number(s.pressure.outletHeaderDynamicBar.toFixed(3));
      plcState.DB1_Sensors.PT103_SCADA_bar = Number(sen.pt103.scadaValue.toFixed(3));
      plcState.DB1_Sensors.PT103_IW = Math.round(sen.pt103.plcRawCounts);
      plcState.DB1_Sensors.PT103_Fault = sen.pt103.faultMode;

      plcState.DB1_Sensors.TT101_Phys_C = Number(sen.tt101.physicalValue.toFixed(2));
      plcState.DB1_Sensors.TT101_mA = Number(sen.tt101.maSignal.toFixed(2));
      plcState.DB1_Sensors.TT101_IW = Math.round(sen.tt101.plcRawCounts);
      plcState.DB1_Sensors.TT101_SCADA_C = Number(sen.tt101.scadaValue.toFixed(2));
      plcState.DB1_Sensors.TT101_Offset_C = Number(sen.tt101.calibrationOffset.toFixed(2));
      plcState.DB1_Sensors.TT101_Fault = sen.tt101.faultMode;

      plcState.DB1_Sensors.AnyFault = s.sensorsSummary.anyFault;
      plcState.DB1_Sensors.FaultedTags = s.sensorsSummary.faultedTags.length
        ? s.sensorsSummary.faultedTags.join(", ")
        : "NONE";
    }

    if (th) {
      plcState.DB1_Thermal.Ambient_C = Number(th.ambientTempC.toFixed(1));
      plcState.DB1_Thermal.InletSupply_C = Number(th.inletSupplyTempC.toFixed(1));
      plcState.DB1_Thermal.HeatLoss_Wm2K = Number(th.heatLossCoeffWm2K.toFixed(1));
      plcState.DB1_Thermal.Heater_kW = Number(th.heaterPowerKw.toFixed(2));
      plcState.DB1_Thermal.PumpHeat_kW = Number(th.pumpHeatKw.toFixed(2));
      plcState.DB1_Thermal.AmbientLoss_kW = Number(th.ambientLossKw.toFixed(2));
      plcState.DB1_Thermal.NetHeat_kW = Number(th.netHeatKw.toFixed(2));
    }

    plcState.DB1_Alarms.HighLevel = s.alarms.highLevel;
    plcState.DB1_Alarms.LowLevel = s.alarms.lowLevel;
    plcState.DB1_Alarms.HighSwitch_LSH = s.alarms.highSwitchLSH;
    plcState.DB1_Alarms.LowSwitch_LSL = s.alarms.lowSwitchLSL;
    plcState.DB1_Alarms.DeadHead = s.alarms.deadHead;
    plcState.DB1_Alarms.DryRun = s.alarms.dryRun;
    plcState.DB1_Alarms.OverPressure = s.alarms.overPressure;
    plcState.DB1_Alarms.ValveFault = s.alarms.valveFault;
    plcState.DB1_Alarms.SensorFault = s.alarms.sensorFault;
    plcState.DB1_Alarms.ProcessFault = s.alarms.processFault;

    plcState.DB1_Cmd.PumpStart = s.pump.commandRun;
    plcState.DB1_Cmd.PumpStop = !s.pump.commandRun;
    plcState.DB1_Cmd.InletValveOpen = vl.hv100.targetPct > 0.5 && vl.fcv101.targetPct > 0.5;
    plcState.DB1_Cmd.OutletValveOpen = vl.fcv102.targetPct > 0.5;
    plcState.DB1_Cmd.ControlValveSetpoint_pct = Math.round(vl.fcv102.targetPct);
    plcState.DB1_Cmd.AlarmReset = false;

    plcState.DB1_System.EmergencyStop = Boolean(s.system?.emergencyStop);
    plcState.DB1_System.LiveFlowPhysics = s.physicsEnabled;

    const simNowIso = new Date().toISOString();
    const sensorQualityMap: Record<string, TagMetaEntry["quality"]> = sen
      ? {
          LT101: sen.lt101.quality,
          FT101: sen.ft101.quality,
          FT102: sen.ft102.quality,
          PT101: sen.pt101.quality,
          PT102: sen.pt102.quality,
          PT103: sen.pt103.quality,
          TT101: sen.tt101.quality,
        }
      : {};

    for (const schema of PLC_TAG_SPECS) {
      let q: TagMetaEntry["quality"] = "SIMULATED";
      if (schema.tag.startsWith("DB1_Sensors.")) {
        const prefix = schema.tag.split(".")[1].split("_")[0];
        if (sensorQualityMap[prefix] && sensorQualityMap[prefix] !== "GOOD") {
          q = sensorQualityMap[prefix];
        }
      }
      tagMeta.set(schema.tag, {
        quality: q,
        lastUpdate: simNowIso,
        commStatus: "SIM_LOCAL",
      });
    }
  }

  function recomputeDerivedTankTags(): void {
    engine._evaluateValveStates(0);
    engine._evaluatePumpState(0);
    engine.validatePhysicalLimits();
    engine.calculateInletFlow();
    engine.calculateOutletFlow();
    engine.calculatePipeVelocity();
    engine.calculatePressure();
    engine._evaluatePumpState(0);
    engine._updateThermalModel(0);
    engine._evaluateSensors(0);
    engine.validatePhysicalLimits();
    syncPlcFromEngine();
  }

  function setTiaTag(
    tagName: string,
    rawValue: unknown,
    skipNotify = false,
    confirmed = false,
  ): boolean {
    const parts = String(tagName).split(".");
    if (parts.length !== 2) return false;
    const [block, field] = parts;
    const blkRec = getBlockRecord(block);
    if (!blkRec || !(field in blkRec)) return false;

    if (tagName === "DB1_System.CameraMode") {
      const mode: "AUTO" | "MANUAL" =
        String(rawValue).toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
      plcState.DB1_System.CameraMode = mode;
      callbacks.onCameraModeChange?.(mode);
      callbacks.onUiSync?.();
      if (!skipNotify) {
        tiaListeners.forEach((cb) => {
          try {
            cb(tagName, mode, plcState);
          } catch {
            /* ignore subscriber errors */
          }
        });
      }
      return true;
    }

    const schema = PLC_TAG_MAP.get(tagName);
    if (!schema || !schema.writable) {
      const msg = `${tagName} is READ-ONLY in PLC-Master architecture; control executes in TIA Portal.`;
      callbacks.onStatusMessage?.(msg, false);
      return false;
    }

    if (callbacks.isRealPlcMode?.() && tagName !== "DB1_System.CameraMode") {
      let typedVal: boolean | number | string;
      if (schema.type === "BOOL") typedVal = parseBoolValue(rawValue);
      else if (schema.type === "INT") typedVal = Math.round(Number(rawValue));
      else if (schema.type === "REAL") typedVal = Number(rawValue);
      else typedVal = String(rawValue);

      if (callbacks.writePlcTag) {
        callbacks
          .writePlcTag(tagName, typedVal, confirmed)
          .then((wrote) => {
            if (wrote) {
              callbacks.onStatusMessage?.(
                `PLC write OK: ${tagName} = ${String(typedVal)}`,
                false,
              );
            }
          })
          .catch((err: Error) => {
            callbacks.onStatusMessage?.(
              `PLC write blocked: ${err.message}`,
              true,
            );
          });
      }
      return true;
    }

    const s = engine.state;

    if (tagName === "DB1_Tank.MaxLevel_m") {
      const nextMax = Number(rawValue);
      if (!Number.isFinite(nextMax)) return false;
      engine.setMaxLevel(nextMax);
      callbacks.onGaugeScaleChange?.(s.tank.maxLevelM, s.tank.maxCapacityL);
    } else if (tagName === "DB1_Tank.MaxCapacity_L") {
      const cap = Number(rawValue);
      if (!Number.isFinite(cap)) return false;
      engine.setTankCapacity(cap);
      callbacks.onGaugeScaleChange?.(s.tank.maxLevelM, s.tank.maxCapacityL);
    } else if (tagName === "DB1_Valve.InletOpening_pct") {
      const openPct = Number(rawValue);
      if (!Number.isFinite(openPct)) return false;
      if (openPct > 0 && s.system?.emergencyStop) return false;
      const clampedPct = Math.max(0, Math.min(100, Math.round(openPct)));
      engine.setValveTarget("fcv101", clampedPct);
      callbacks.onInletSetpointChange?.(
        Math.round(engine.estimateInletFlowForPct(clampedPct)),
      );
    } else if (tagName === "DB1_Pump.Running") {
      const ok = engine.setPumpCommand(parseBoolValue(rawValue));
      if (!ok) return false;
      s.manualOverrides.outletLmin = null;
      s.manualOverrides.pressureBar = null;
    } else if (tagName === "DB1_Pump.SpeedSetpoint_pct") {
      const pct = Number(rawValue);
      if (!Number.isFinite(pct)) return false;
      engine.setSpeedSetpointPct(pct);
      s.manualOverrides.outletLmin = null;
      s.manualOverrides.pressureBar = null;
    } else if (tagName === "DB1_Pump.RatedPower_kW") {
      const kw = Number(rawValue);
      if (!Number.isFinite(kw)) return false;
      engine.setPumpConfig({ motorRatedPowerKw: kw });
    } else if (tagName === "DB1_Pump.RatedSpeed_rpm") {
      const rpm = Number(rawValue);
      if (!Number.isFinite(rpm)) return false;
      engine.setPumpConfig({ motorRatedSpeedRpm: rpm, pumpRatedSpeedRpm: rpm });
    } else if (tagName === "DB1_Pump.RatedHead_m") {
      const hd = Number(rawValue);
      if (!Number.isFinite(hd)) return false;
      engine.setPumpConfig({ ratedHeadM: hd });
    } else if (tagName === "DB1_Pump.MinSuction_bar") {
      const bar = Number(rawValue);
      if (!Number.isFinite(bar)) return false;
      engine.setPumpConfig({ minSuctionPressureBar: bar });
    } else if (tagName === "DB1_Pump.MaxPressure_bar") {
      const bar = Number(rawValue);
      if (!Number.isFinite(bar)) return false;
      engine.setPumpConfig({ maxOperatingPressureBar: bar });
    } else if (tagName === "DB1_Valve.OutletOpen") {
      const open = parseBoolValue(rawValue);
      const nextPct = open ? Math.max(s.valves.list.fcv102.targetPct, 82) : 0;
      engine.setValveTarget("fcv102", nextPct);
      s.manualOverrides.outletLmin = null;
      s.manualOverrides.pressureBar = null;
      callbacks.onAudioValveClick?.(open);
    } else if (tagName === "DB1_Valve.OutletOpening_pct") {
      const openPct = Number(rawValue);
      if (!Number.isFinite(openPct)) return false;
      engine.setValveTarget("fcv102", Math.max(0, Math.min(100, Math.round(openPct))));
      s.manualOverrides.outletLmin = null;
      s.manualOverrides.pressureBar = null;
    } else if (tagName === "DB1_Valve.RecircOpening_pct") {
      const recPct = Number(rawValue);
      if (!Number.isFinite(recPct)) return false;
      engine.setValveTarget("hv103", Math.max(0, Math.min(100, Math.round(recPct))));
    } else if (tagName === "DB1_Valve.InletIsoOpen") {
      const open = parseBoolValue(rawValue);
      if (open && s.system?.emergencyStop) return false;
      engine.setValveTarget("hv100", open ? 100 : 0);
      callbacks.onInletSetpointChange?.(
        Math.round(engine.estimateInletFlowForPct(s.valves.list.fcv101.targetPct)),
      );
      callbacks.onAudioValveClick?.(open);
    } else if (tagName === "DB1_Valve.SuctionIsoOpen") {
      const open = parseBoolValue(rawValue);
      engine.setValveTarget("hv101", open ? 100 : 0);
      s.manualOverrides.pressureBar = null;
      callbacks.onAudioValveClick?.(open);
    } else if (tagName === "DB1_Valve.OutletIsoOpen") {
      const open = parseBoolValue(rawValue);
      engine.setValveTarget("hv102", open ? 100 : 0);
      s.manualOverrides.outletLmin = null;
      s.manualOverrides.pressureBar = null;
      callbacks.onAudioValveClick?.(open);
    } else if (tagName === "DB1_Valve.DrainOpen") {
      const open = parseBoolValue(rawValue);
      engine.setValveTarget("dv101", open ? 100 : 0);
      callbacks.onAudioValveClick?.(open);
    } else if (tagName === "DB1_Valve.InletChar") {
      if (!VALVE_CHARACTERISTICS.includes(String(rawValue) as ValveCharacteristic)) {
        return false;
      }
      engine.setValveConfig("fcv101", { characteristic: String(rawValue) });
    } else if (tagName === "DB1_Valve.OutletChar") {
      if (!VALVE_CHARACTERISTICS.includes(String(rawValue) as ValveCharacteristic)) {
        return false;
      }
      engine.setValveConfig("fcv102", { characteristic: String(rawValue) });
    } else if (tagName === "DB1_Valve.InletCv") {
      const cv = Number(rawValue);
      if (!Number.isFinite(cv)) return false;
      engine.setValveConfig("fcv101", { cv });
    } else if (tagName === "DB1_Valve.OutletCv") {
      const cv = Number(rawValue);
      if (!Number.isFinite(cv)) return false;
      engine.setValveConfig("fcv102", { cv });
    } else if (tagName === "DB1_Cmd.PumpStart") {
      if (parseBoolValue(rawValue)) engine.setPumpCommand(true);
    } else if (tagName === "DB1_Cmd.PumpStop") {
      if (parseBoolValue(rawValue)) engine.setPumpCommand(false);
    } else if (tagName === "DB1_Cmd.InletValveOpen") {
      const open = parseBoolValue(rawValue);
      if (open && s.system?.emergencyStop) return false;
      engine.setValveTarget("hv100", open ? 100 : 0);
      const nextInPct = open ? Math.max(s.valves.list.fcv101.targetPct, 60) : 0;
      engine.setValveTarget("fcv101", nextInPct);
      callbacks.onInletSetpointChange?.(
        Math.round(engine.estimateInletFlowForPct(nextInPct)),
      );
    } else if (tagName === "DB1_Cmd.OutletValveOpen") {
      const open = parseBoolValue(rawValue);
      engine.setValveTarget("fcv102", open ? Math.max(s.valves.list.fcv102.targetPct, 82) : 0);
    } else if (tagName === "DB1_Cmd.ControlValveSetpoint_pct") {
      const pct = Number(rawValue);
      if (!Number.isFinite(pct)) return false;
      engine.setValveTarget("fcv102", Math.max(0, Math.min(100, Math.round(pct))));
    } else if (tagName === "DB1_Cmd.AlarmReset") {
      if (parseBoolValue(rawValue)) engine.alarmReset();
    } else if (tagName === "DB1_Sensors.LT101_Offset_m") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setSensorConfig("lt101", { calibrationOffset: v });
    } else if (tagName === "DB1_Sensors.LT101_Noise_m") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setSensorConfig("lt101", { noiseStd: v });
    } else if (tagName === "DB1_Sensors.TT101_Offset_C") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setSensorConfig("tt101", { calibrationOffset: v });
    } else if (tagName === "DB1_Sensors.FT101_TotalReset") {
      if (parseBoolValue(rawValue)) engine.resetTotalizer("ft101");
    } else if (tagName === "DB1_Sensors.FT102_TotalReset") {
      if (parseBoolValue(rawValue)) engine.resetTotalizer("ft102");
    } else if (tagName === "DB1_Thermal.Ambient_C") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setThermalConfig({ ambientTempC: v });
    } else if (tagName === "DB1_Thermal.InletSupply_C") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setThermalConfig({ inletSupplyTempC: v });
    } else if (tagName === "DB1_Thermal.HeatLoss_Wm2K") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setThermalConfig({ heatLossCoeffWm2K: v });
    } else if (tagName === "DB1_Thermal.Heater_kW") {
      const v = Number(rawValue);
      if (!Number.isFinite(v)) return false;
      engine.setThermalConfig({ heaterPowerKw: v });
    } else if (tagName === "DB1_System.LiveFlowPhysics") {
      s.physicsEnabled = parseBoolValue(rawValue);
    } else if (tagName === "DB1_System.CameraMode") {
      const mode: "AUTO" | "MANUAL" =
        String(rawValue).toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
      plcState.DB1_System.CameraMode = mode;
      callbacks.onCameraModeChange?.(mode);
    } else {
      return false;
    }

    recomputeDerivedTankTags();
    callbacks.onUiSync?.();

    if (!skipNotify) {
      tiaListeners.forEach((cb) => {
        try {
          cb(tagName, getTiaTag(tagName), plcState);
        } catch {
          /* ignore subscriber errors */
        }
      });
    }
    return true;
  }

  // Strictly SIMULATION-ONLY testbench actions (never callable or routed to DB1 writes in REAL_PLC mode)
  function simBenchAction(action: string, value: unknown): boolean {
    if (callbacks.isRealPlcMode?.()) {
      return false;
    }
    const s = engine.state;
    const defaultSensorId: SensorId = callbacks.getSelectedSensorId?.() ?? "lt101";

    if (action === "waterLevelM") {
      const v = Number(value);
      if (!Number.isFinite(v)) return false;
      engine.calculateTankVolume(v);
    } else if (action === "inletFlowLmin") {
      const flow = Number(value);
      if (!Number.isFinite(flow)) return false;
      const clamped = Math.max(0, Math.min(250, flow));
      callbacks.onInletSetpointChange?.(clamped);
      const pct = engine.solveInletOpeningForFlow(clamped);
      engine.setValveTarget("fcv101", pct);
    } else if (action === "estop") {
      engine.setEmergencyStop(Boolean(value));
    } else if (action === "valveFault") {
      if (value) {
        engine.setValveFault("fcv102", true, "OUTLET_ACTUATOR_FAULT");
      } else {
        engine.setValveFault("fcv101", false);
        engine.setValveFault("fcv102", false);
        engine.setValveFault("hv101", false);
      }
    } else if (action === "sensorFault") {
      const payload = (value && typeof value === "object" ? value : {}) as {
        id?: SensorId;
        mode?: string;
      };
      const sid = payload.id || defaultSensorId;
      const mode = String(payload.mode || "NORMAL");
      if (!SENSOR_FAULT_MODES.includes(mode as SensorFaultMode)) return false;
      engine.setSensorFault(sid, mode);
    } else if (action === "sensorOffset") {
      const payload = (value && typeof value === "object" ? value : {}) as {
        id?: SensorId;
        offset?: unknown;
      };
      const sid = payload.id || defaultSensorId;
      const offset = Number(payload.offset);
      if (!Number.isFinite(offset)) return false;
      engine.setSensorConfig(sid, { calibrationOffset: offset });
    } else if (action === "sensorNoise") {
      const payload = (value && typeof value === "object" ? value : {}) as {
        id?: SensorId;
        noise?: unknown;
      };
      const sid = payload.id || defaultSensorId;
      const noise = Number(payload.noise);
      if (!Number.isFinite(noise)) return false;
      engine.setSensorConfig(sid, { noiseStd: noise });
    } else if (action === "resetTotalizers") {
      engine.resetTotalizer("ALL");
    } else if (action === "clearSensorFaults") {
      (Object.keys(s.sensors || {}) as SensorId[]).forEach((id) =>
        engine.setSensorFault(id, "NORMAL"),
      );
    } else {
      return false;
    }

    recomputeDerivedTankTags();
    callbacks.onUiSync?.();
    return true;
  }

  function applyTiaTags(tagMap: Record<string, unknown>): number {
    if (!tagMap || typeof tagMap !== "object") return 0;
    let count = 0;
    Object.entries(tagMap).forEach(([k, v]) => {
      if (setTiaTag(k, v, true)) count++;
    });
    if (count > 0) {
      tiaListeners.forEach((cb) => {
        try {
          cb("*", plcState, plcState);
        } catch {
          /* ignore subscriber errors */
        }
      });
    }
    return count;
  }

  function onTiaTagChange(cb: TiaTagListener): () => void {
    if (typeof cb !== "function") return () => {};
    tiaListeners.add(cb);
    return () => tiaListeners.delete(cb);
  }

  function exportTiaMapping(): TiaMappingExport {
    const snap = callbacks.getGatewayInfo?.();
    return {
      project: "Water_Tank_Monitoring_System_FIG1",
      controller: "SIMATIC S7-1500 / OPC UA Gateway (PLC-Master Read-Only)",
      plcMasterOnly: true,
      mode: snap?.mode || "REAL_PLC",
      commState: snap?.commState || "DISCONNECTED",
      endpoint: snap?.config
        ? snap.config.protocol === "OPC_UA"
          ? snap.config.opcuaEndpoint
          : `${snap.config.host}:${snap.config.port}`
        : "192.168.101.23:102",
      dataBlock: "DB1",
      exportedAt: new Date().toISOString(),
      tags: PLC_TAG_SPECS.map((s) => {
        const meta = tagMeta.get(s.tag) || {
          quality: "BAD",
          lastUpdate: null,
          commStatus: "DISCONNECTED",
        };
        return {
          symbolicName: s.tag,
          s7Address: s.s7Addr,
          opcuaNodeId: s.opcuaNodeId,
          dataType: s.type,
          category: s.category,
          direction: s.direction,
          unit: s.unit || null,
          writable: s.writable,
          requiresConfirmation: Boolean(s.requiresConfirmation),
          quality: meta.quality,
          lastUpdate: meta.lastUpdate,
          commStatus: meta.commStatus,
          currentValue: getTiaTag(s.tag),
        };
      }),
    };
  }

  return {
    plcState,
    tagMeta,
    TAG_SCHEMA: PLC_TAG_SPECS,
    TAG_SCHEMA_MAP: PLC_TAG_MAP,
    bindCallbacks,
    getTiaTag,
    setTiaTag,
    applyTiaTags,
    onTiaTagChange,
    syncPlcFromEngine,
    recomputeDerivedTankTags,
    simBenchAction,
    exportTiaMapping,
    readNumTag,
  };
}
