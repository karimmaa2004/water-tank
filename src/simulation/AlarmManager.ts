import type {
  ActiveAlarmSpec,
  HydraulicState,
  SensorsMap,
  SensorsSummary,
  ValveMap,
} from "../shared/types/hydraulic.ts";
import type { DB1PlcState } from "../shared/types/plc.ts";
import { calculateWaterLevel } from "./TankModel.ts";

export function validatePhysicalLimits(state: HydraulicState): void {
  const t = state.tank;
  const a = state.alarms;

  if (!Number.isFinite(t.volumeM3) || t.volumeM3 < 0) t.volumeM3 = 0;
  if (t.volumeM3 > t.maxVolumeM3) t.volumeM3 = t.maxVolumeM3;

  calculateWaterLevel(t, t.volumeM3);
  const pct = t.levelPct;

  if (!a.highSwitchLSH && pct >= 85.0) a.highSwitchLSH = true;
  else if (a.highSwitchLSH && pct < 82.0) a.highSwitchLSH = false;

  if (!a.lowSwitchLSL && pct <= 15.0) a.lowSwitchLSL = true;
  else if (a.lowSwitchLSL && pct > 18.0) a.lowSwitchLSL = false;

  a.capacityReached = t.volumeM3 >= t.maxVolumeM3 - 1e-6;
  a.highLevel = pct >= 82.5 || a.highSwitchLSH;
  a.lowLevel = pct <= 15.0 || a.lowSwitchLSL;
  a.dryRun = state.pump.dryRunTripped;
  a.overPressure = state.pump.overPressureTripped;
  a.deadHead = state.pump.deadHead;
  a.valveFault = state.valves.anyFault;
  a.sensorFault = Boolean(state.sensorsSummary?.anyFault);
  a.sensorFaultTags = state.sensorsSummary?.faultedTags || [];
  a.processFault =
    !state.pump.commandRun ||
    state.pump.faultActive ||
    a.valveFault ||
    a.sensorFault ||
    Boolean(state.system?.emergencyStop);
}

export interface SimulationAlarmInput {
  levelPct: number;
  pumpPressBar: number;
  drainFlowLmin: number;
  valvesList: ValveMap;
  valveFaultedTags: string[];
  sensors: SensorsMap;
  sensorsSummary: SensorsSummary;
  plcAlarms: DB1PlcState["DB1_Alarms"];
  emergencyStop: boolean;
}

export function evaluateSimulationAlarms(input: SimulationAlarmInput): ActiveAlarmSpec[] {
  const list: ActiveAlarmSpec[] = [];
  const {
    levelPct,
    pumpPressBar,
    drainFlowLmin,
    valvesList,
    valveFaultedTags,
    sensors,
    sensorsSummary,
    plcAlarms,
    emergencyStop,
  } = input;

  if (emergencyStop) {
    list.push({
      code: "ESTOP_ACTIVE",
      title: "Emergency Stop Active",
      severity: "CRITICAL",
      tag: "DB1_System.EmergencyStop",
      message: "Simulation E-Stop interlock active — pump and inlet isolated.",
    });
  }
  if (plcAlarms.OverPressure) {
    list.push({
      code: "OVERPRESSURE_TRIP",
      title: "Discharge Overpressure Trip",
      severity: "CRITICAL",
      tag: "DB1_Alarms.OverPressure",
      message: `PT-102 ${pumpPressBar.toFixed(2)} bar exceeded max limit.`,
    });
  }
  if (plcAlarms.DryRun) {
    list.push({
      code: "DRY_RUN_TRIP",
      title: "Pump Dry-Run / Low-Suction Trip",
      severity: "CRITICAL",
      tag: "DB1_Alarms.DryRun",
      message:
        valvesList.hv101.actualPct <= 0.5
          ? "Suction valve HV-101 closed."
          : "Tank suction head below minimum limit.",
    });
  }
  if (plcAlarms.ValveFault) {
    list.push({
      code: "VALVE_ACTUATOR_FAULT",
      title: "Valve Actuator Fault",
      severity: "HIGH",
      tag: "DB1_Alarms.ValveFault",
      message: `Valve fault on ${(valveFaultedTags || []).join(", ") || "VALVE"}.`,
    });
  }
  if (sensorsSummary.badCount > 0) {
    list.push({
      code: "SENSOR_BAD",
      title: "Transmitter Signal Failure",
      severity: "HIGH",
      tag: "DB1_Sensors.AnyFault",
      message: `${sensorsSummary.badCount} BAD channel(s): ${sensorsSummary.faultedTags.join(", ")}.`,
    });
  }
  if (plcAlarms.DeadHead) {
    list.push({
      code: "PUMP_DEAD_HEAD",
      title: "Pump Dead-Head Condition",
      severity: "HIGH",
      tag: "DB1_Alarms.DeadHead",
      message: `Pump running against closed discharge (${pumpPressBar.toFixed(2)} bar).`,
    });
  }
  if (sensorsSummary.uncertainCount > 0) {
    list.push({
      code: "SENSOR_WARN",
      title: "Sensor Quality Uncertain",
      severity: "MEDIUM",
      tag: "DB1_Sensors.AnyFault",
      message: `${sensorsSummary.uncertainCount} uncertain sensor(s): ${sensorsSummary.faultedTags.join(", ")}.`,
    });
  }
  if (plcAlarms.HighSwitch_LSH) {
    list.push({
      code: "HIGH_SWITCH_LSH",
      title: "LSH-101 High Level Switch",
      severity: "HIGH",
      tag: "DB1_Alarms.HighSwitch_LSH",
      message: `Independent level switch LSH-101 tripped (${levelPct.toFixed(1)}%).`,
    });
  } else if (plcAlarms.HighLevel) {
    list.push({
      code: "HIGH_LEVEL",
      title: "High Tank Level",
      severity: "MEDIUM",
      tag: "DB1_Alarms.HighLevel",
      message: `LT-101 ${sensors.lt101.scadaValue.toFixed(2)} m (${levelPct.toFixed(0)}%).`,
    });
  }
  if (plcAlarms.LowSwitch_LSL) {
    list.push({
      code: "LOW_SWITCH_LSL",
      title: "LSL-101 Low Level Switch",
      severity: "HIGH",
      tag: "DB1_Alarms.LowSwitch_LSL",
      message: `Independent level switch LSL-101 tripped (${levelPct.toFixed(1)}%).`,
    });
  } else if (plcAlarms.LowLevel) {
    list.push({
      code: "LOW_LEVEL",
      title: "Low Tank Level",
      severity: "MEDIUM",
      tag: "DB1_Alarms.LowLevel",
      message: `LT-101 ${sensors.lt101.scadaValue.toFixed(2)} m (${levelPct.toFixed(0)}%).`,
    });
  }
  if (valvesList.hv100.actualPct <= 0.1 && !emergencyStop) {
    list.push({
      code: "INLET_ISOLATED",
      title: "Inlet HV-100 Isolated",
      severity: "INFO",
      tag: "DB1_Valve.InletIsoOpen",
      message: "Inlet isolation valve HV-100 shut (0 L/min).",
    });
  }
  if (valvesList.dv101.targetPct > 0.5) {
    list.push({
      code: "DRAIN_OPEN",
      title: "Tank Drain DV-101 Open",
      severity: "INFO",
      tag: "DB1_Valve.DrainOpen",
      message: `Gravity drain open (${Math.round(drainFlowLmin)} L/min).`,
    });
  }
  return list;
}
