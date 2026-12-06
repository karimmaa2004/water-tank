import fs from "node:fs";
import path from "node:path";
import type { PlcStatusSnapshot } from "./plcGateway.ts";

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
  timestamp: string;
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

interface PersistedHistorianPayload {
  version: 1;
  savedAt: string;
  trends: TrendSample[];
  alarms: AlarmRecord[];
}

export const MAX_TREND_SAMPLES = 3600;
export const MAX_ALARM_RECORDS = 500;

function sanitizeFiniteOrNull(val: unknown, decimals = 2): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(decimals));
}

function escapeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? "" : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export class HistorianStore {
  private readonly filePath: string;
  private trends: TrendSample[] = [];
  private alarms: AlarmRecord[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private lastTrendMs = 0;
  private lastTrendQuality = "";
  private lastTrendMode = "";
  private seq = 1;

  constructor(filePath?: string) {
    this.filePath =
      filePath || path.resolve(process.cwd(), "data", "scada_historian.json");
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, "utf8");
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedHistorianPayload>;
      if (Array.isArray(parsed.trends)) {
        this.trends = parsed.trends
          .filter((t): t is TrendSample => Boolean(t && typeof t.ms === "number" && typeof t.ts === "string"))
          .slice(-MAX_TREND_SAMPLES);
        const last = this.trends[this.trends.length - 1];
        if (last) {
          this.lastTrendMs = last.ms;
          this.lastTrendQuality = last.quality;
          this.lastTrendMode = last.mode;
        }
      }
      if (Array.isArray(parsed.alarms)) {
        this.alarms = parsed.alarms
          .filter((a): a is AlarmRecord => Boolean(a && typeof a.id === "string" && typeof a.code === "string"))
          .slice(-MAX_ALARM_RECORDS);
      }
    } catch {
      this.trends = [];
      this.alarms = [];
    }
  }

  private scheduleSave(immediate = false): void {
    this.dirty = true;
    if (immediate) {
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      this.flushSync();
      return;
    }
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 2500);
  }

  flushSync(): void {
    if (!this.dirty) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const payload: PersistedHistorianPayload = {
        version: 1,
        savedAt: new Date().toISOString(),
        trends: this.trends.slice(-MAX_TREND_SAMPLES),
        alarms: this.alarms.slice(-MAX_ALARM_RECORDS),
      };
      const tmpPath = `${this.filePath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(payload), "utf8");
      fs.renameSync(tmpPath, this.filePath);
      this.dirty = false;
    } catch {
      /* ignore transient disk write errors */
    }
  }

  recordTrend(input: {
    levelPct: unknown;
    levelM: unknown;
    inletLmin: unknown;
    outletLmin: unknown;
    pressureBar: unknown;
    tempC: unknown;
    mode: "SIMULATION" | "REAL_PLC";
    quality: "SIMULATED" | "GOOD" | "UNCERTAIN" | "BAD";
  }): TrendSample | null {
    const nowMs = Date.now();
    const minIntervalMs = 450;
    const modeChanged = input.mode !== this.lastTrendMode || input.quality !== this.lastTrendQuality;
    if (!modeChanged && nowMs - this.lastTrendMs < minIntervalMs) {
      return null;
    }

    const sample: TrendSample = {
      ts: new Date(nowMs).toISOString(),
      ms: nowMs,
      levelPct: sanitizeFiniteOrNull(input.levelPct, 2),
      levelM: sanitizeFiniteOrNull(input.levelM, 3),
      inletLmin: sanitizeFiniteOrNull(input.inletLmin, 1),
      outletLmin: sanitizeFiniteOrNull(input.outletLmin, 1),
      pressureBar: sanitizeFiniteOrNull(input.pressureBar, 2),
      tempC: sanitizeFiniteOrNull(input.tempC, 2),
      mode: input.mode,
      quality: input.quality,
    };

    this.trends.push(sample);
    if (this.trends.length > MAX_TREND_SAMPLES) {
      this.trends.splice(0, this.trends.length - MAX_TREND_SAMPLES);
    }
    this.lastTrendMs = nowMs;
    this.lastTrendMode = sample.mode;
    this.lastTrendQuality = sample.quality;
    this.scheduleSave(false);
    return sample;
  }

  getTrends(windowSec?: number): TrendSample[] {
    if (!windowSec || !Number.isFinite(windowSec) || windowSec <= 0) {
      return this.trends.slice();
    }
    const cutoff = Date.now() - windowSec * 1000;
    return this.trends.filter((t) => t.ms >= cutoff);
  }

  clearTrends(): TrendSample[] {
    this.trends = [];
    this.lastTrendMs = 0;
    this.scheduleSave(true);
    return [];
  }

  toCsv(windowSec?: number): string {
    const rows = this.getTrends(windowSec);
    const lines = [
      "Timestamp,Mode,Quality,Level_pct,Level_m,Inlet_Lmin,Outlet_Lmin,Pressure_bar,Temp_C",
    ];
    for (const r of rows) {
      lines.push(
        [
          escapeCsvCell(r.ts),
          escapeCsvCell(r.mode),
          escapeCsvCell(r.quality),
          escapeCsvCell(r.levelPct ?? ""),
          escapeCsvCell(r.levelM ?? ""),
          escapeCsvCell(r.inletLmin ?? ""),
          escapeCsvCell(r.outletLmin ?? ""),
          escapeCsvCell(r.pressureBar ?? ""),
          escapeCsvCell(r.tempC ?? ""),
        ].join(","),
      );
    }
    return lines.join("\n");
  }

  reconcileAlarms(
    activeSpecs: ActiveAlarmSpec[],
    source: "SIMULATION" | "REAL_PLC",
  ): { changed: boolean; state: HistorianAlarmState } {
    const nowIso = new Date().toISOString();
    const specMap = new Map<string, ActiveAlarmSpec>();
    for (const spec of activeSpecs) {
      if (spec && typeof spec.code === "string" && spec.code.trim()) {
        specMap.set(spec.code.trim(), {
          code: spec.code.trim().slice(0, 48),
          title: String(spec.title || spec.code).trim().slice(0, 80),
          severity:
            spec.severity === "CRITICAL" ||
            spec.severity === "HIGH" ||
            spec.severity === "MEDIUM" ||
            spec.severity === "INFO"
              ? spec.severity
              : "MEDIUM",
          tag: String(spec.tag || "SYSTEM").trim().slice(0, 64),
          message: String(spec.message || spec.title || spec.code).trim().slice(0, 200),
        });
      }
    }

    let changed = false;

    // 1. Transition existing active alarms that are no longer active
    for (const rec of this.alarms) {
      if (rec.state === "ACTIVE_UNACK" || rec.state === "ACTIVE_ACK") {
        const current = specMap.get(rec.code);
        if (!current) {
          if (rec.state === "ACTIVE_UNACK") {
            rec.state = "RTN_UNACK";
          } else {
            rec.state = "CLEARED";
          }
          rec.clearedAt = nowIso;
          rec.lastUpdatedAt = nowIso;
          changed = true;
        } else {
          if (
            rec.message !== current.message ||
            rec.severity !== current.severity ||
            rec.source !== source
          ) {
            rec.message = current.message;
            rec.severity = current.severity;
            rec.title = current.title;
            rec.source = source;
            rec.lastUpdatedAt = nowIso;
            changed = true;
          }
          specMap.delete(rec.code);
        }
      }
    }

    // 2. Raise newly active alarms (or reactivate an unacknowledged RTN record cleanly)
    for (const spec of specMap.values()) {
      const existingRtn = this.alarms.find(
        (r) => r.code === spec.code && r.state === "RTN_UNACK",
      );
      if (existingRtn) {
        existingRtn.state = "ACTIVE_UNACK";
        existingRtn.source = source;
        existingRtn.title = spec.title;
        existingRtn.severity = spec.severity;
        existingRtn.tag = spec.tag;
        existingRtn.message = spec.message;
        existingRtn.clearedAt = null;
        existingRtn.lastUpdatedAt = nowIso;
        existingRtn.occurrences += 1;
        changed = true;
      } else {
        const record: AlarmRecord = {
          id: `ALM-${Date.now()}-${(this.seq++).toString(36)}`,
          code: spec.code,
          title: spec.title,
          severity: spec.severity,
          source,
          tag: spec.tag,
          message: spec.message,
          state: "ACTIVE_UNACK",
          raisedAt: nowIso,
          lastUpdatedAt: nowIso,
          acknowledgedAt: null,
          acknowledgedBy: null,
          clearedAt: null,
          occurrences: 1,
        };
        this.alarms.push(record);
        changed = true;
      }
    }

    if (this.alarms.length > MAX_ALARM_RECORDS) {
      // Prune oldest CLEARED entries first
      const activeOrUnack = this.alarms.filter((a) => a.state !== "CLEARED");
      const cleared = this.alarms.filter((a) => a.state === "CLEARED");
      const keepCleared = Math.max(0, MAX_ALARM_RECORDS - activeOrUnack.length);
      this.alarms = [...cleared.slice(-keepCleared), ...activeOrUnack];
      changed = true;
    }

    if (changed) {
      this.scheduleSave(true);
    }

    return { changed, state: this.getAlarmState() };
  }

  acknowledge(idOrAll: string, operator = "OPERATOR"): { count: number; state: HistorianAlarmState } {
    const nowIso = new Date().toISOString();
    const cleanOp = String(operator || "OPERATOR").trim().slice(0, 48) || "OPERATOR";
    const target = String(idOrAll || "ALL").trim();
    let count = 0;

    for (const rec of this.alarms) {
      if (target !== "ALL" && rec.id !== target) continue;
      if (rec.state === "ACTIVE_UNACK") {
        rec.state = "ACTIVE_ACK";
        rec.acknowledgedAt = nowIso;
        rec.acknowledgedBy = cleanOp;
        rec.lastUpdatedAt = nowIso;
        count += 1;
      } else if (rec.state === "RTN_UNACK") {
        rec.state = "CLEARED";
        rec.acknowledgedAt = nowIso;
        rec.acknowledgedBy = cleanOp;
        rec.lastUpdatedAt = nowIso;
        count += 1;
      }
    }

    if (count > 0) {
      this.scheduleSave(true);
    }

    return { count, state: this.getAlarmState() };
  }

  clearResolvedHistory(): HistorianAlarmState {
    this.alarms = this.alarms.filter((a) => a.state !== "CLEARED");
    this.scheduleSave(true);
    return this.getAlarmState();
  }

  getAlarmState(): HistorianAlarmState {
    const sevWeight: Record<AlarmSeverity, number> = {
      CRITICAL: 4,
      HIGH: 3,
      MEDIUM: 2,
      INFO: 1,
    };

    const activeAlarms = this.alarms
      .filter((a) => a.state === "ACTIVE_UNACK" || a.state === "ACTIVE_ACK" || a.state === "RTN_UNACK")
      .sort((a, b) => {
        const sw = sevWeight[b.severity] - sevWeight[a.severity];
        if (sw !== 0) return sw;
        return b.raisedAt.localeCompare(a.raisedAt);
      });

    const history = this.alarms.slice(-150).reverse();
    const unackCount = activeAlarms.filter(
      (a) => a.state === "ACTIVE_UNACK" || a.state === "RTN_UNACK",
    ).length;
    const criticalCount = activeAlarms.filter(
      (a) => a.severity === "CRITICAL" && (a.state === "ACTIVE_UNACK" || a.state === "ACTIVE_ACK"),
    ).length;

    return {
      activeCount: activeAlarms.filter((a) => a.state !== "RTN_UNACK").length,
      unackCount,
      criticalCount,
      activeAlarms,
      history,
      timestamp: new Date().toISOString(),
    };
  }
}

export function evaluateRealPlcAlarms(snapshot: PlcStatusSnapshot): ActiveAlarmSpec[] {
  const alarms: ActiveAlarmSpec[] = [];
  const t = snapshot.tags;

  if (snapshot.commState !== "CONNECTED") {
    const isHbStall =
      snapshot.diagnostics.lastErrorCode === "HEARTBEAT_STALL" ||
      snapshot.diagnostics.lastErrorCode === "PLC_STOP";
    alarms.push({
      code: isHbStall ? "PLC_HEARTBEAT_STALL" : "PLC_COMM_OFFLINE",
      title: isHbStall
        ? "PLC Heartbeat Stalled / CPU STOP"
        : `PLC Communication ${snapshot.commState}`,
      severity: "CRITICAL",
      tag: isHbStall ? "DB1_Comm.Heartbeat" : "GATEWAY.COMM",
      message:
        snapshot.diagnostics.lastErrorMessage ||
        `Hardware controller is ${snapshot.commState} — process values are Quality: BAD`,
    });
    return alarms;
  }

  const requiredTags = [
    "DB1_Ctrl.SystemRunning",
    "DB1_Tank.WaterLevel_m",
    "DB1_Tank.WaterLevel_pct",
    "DB1_Tank.MaxLevel_m",
    "DB1_Tank.MaxCapacity_L",
    "DB1_Flow.Inlet_Lmin",
    "DB1_Flow.Outlet_Lmin",
    "DB1_Flow.Pressure_bar",
    "DB1_Flow.Temp_C",
    "DB1_Pump.Speed_rpm",
    "DB1_Anim.AnimationEnable",
    "DB1_Comm.Heartbeat",
  ];
  const badCore = requiredTags.filter((name) => {
    const rt = t[name];
    return !rt || rt.quality === "BAD" || rt.value === null || rt.value === undefined;
  });
  if (badCore.length > 0) {
    alarms.push({
      code: "MISSING_CORE_TAGS",
      title: "Missing or BAD Quality PLC Tags",
      severity: "HIGH",
      tag: badCore[0],
      message: `${badCore.length} required PLC tag(s) missing or BAD quality: ${badCore.slice(0, 4).join(", ")}`,
    });
  }

  if (t["DB1_System.EmergencyStop"]?.value === true) {
    alarms.push({
      code: "ESTOP_ACTIVE",
      title: "Hardwired Emergency Stop Active",
      severity: "CRITICAL",
      tag: "DB1_System.EmergencyStop",
      message: "Hardwired E-Stop loop tripped in PLC — pump & actuators interlocked",
    });
  }
  if (t["DB1_Alarms.HighHighLevel"]?.value === true) {
    alarms.push({
      code: "HIGH_HIGH_LEVEL",
      title: "Critical High-High Tank Level (HH)",
      severity: "CRITICAL",
      tag: "DB1_Alarms.HighHighLevel",
      message: "PLC triggered Critical High-High tank level interlock (>= 95%)",
    });
  }
  if (t["DB1_Alarms.LowLowLevel"]?.value === true) {
    alarms.push({
      code: "LOW_LOW_LEVEL",
      title: "Critical Low-Low Tank Level (LL)",
      severity: "CRITICAL",
      tag: "DB1_Alarms.LowLowLevel",
      message: "PLC triggered Critical Low-Low tank level interlock (<= 5%)",
    });
  }
  if (t["DB1_Alarms.OverPressure"]?.value === true) {
    alarms.push({
      code: "OVERPRESSURE_TRIP",
      title: "Discharge Overpressure Trip",
      severity: "CRITICAL",
      tag: "DB1_Alarms.OverPressure",
      message: "PT-102 exceeded maximum operating pressure limit",
    });
  }
  if (t["DB1_Alarms.DryRun"]?.value === true) {
    alarms.push({
      code: "DRY_RUN_TRIP",
      title: "Low Suction / Dry-Run Trip",
      severity: "CRITICAL",
      tag: "DB1_Alarms.DryRun",
      message: "Pump P-101 tripped on low suction pressure or closed HV-101",
    });
  }
  if (t["DB1_Alarms.ValveFault"]?.value === true) {
    alarms.push({
      code: "VALVE_ACTUATOR_FAULT",
      title: "Valve Actuator Fault",
      severity: "HIGH",
      tag: "DB1_Alarms.ValveFault",
      message: "Control or isolation valve actuator fault reported by PLC",
    });
  }
  if (t["DB1_Alarms.SensorFault"]?.value === true) {
    alarms.push({
      code: "SENSOR_LOOP_FAULT",
      title: "Transmitter Loop Fault",
      severity: "HIGH",
      tag: "DB1_Alarms.SensorFault",
      message: "PLC reported instrumentation transmitter fault",
    });
  }
  if (t["DB1_Alarms.ProcessFault"]?.value === true || t["DB1_Ctrl.SystemFault"]?.value === true) {
    alarms.push({
      code: "PLC_PROCESS_FAULT",
      title: "PLC Process / System Fault",
      severity: "HIGH",
      tag: "DB1_Alarms.ProcessFault",
      message: String(t["DB1_Alarms.AlarmDescription"]?.value || "Composite process fault latched in TIA Portal PLC"),
    });
  }
  if (t["DB1_Alarms.DeadHead"]?.value === true) {
    alarms.push({
      code: "PUMP_DEAD_HEAD",
      title: "Pump Dead-Head Condition",
      severity: "MEDIUM",
      tag: "DB1_Alarms.DeadHead",
      message: "Pump running against closed discharge path — thermal buildup risk",
    });
  }
  if (t["DB1_Alarms.HighSwitch_LSH"]?.value === true || t["DB1_Alarms.HighLevel"]?.value === true) {
    alarms.push({
      code: "HIGH_LEVEL",
      title: "Tank High Level Alarm (LSH-101)",
      severity: "MEDIUM",
      tag: "DB1_Alarms.HighLevel",
      message: "Tank level reached high alarm threshold",
    });
  }
  if (t["DB1_Alarms.LowSwitch_LSL"]?.value === true || t["DB1_Alarms.LowLevel"]?.value === true) {
    alarms.push({
      code: "LOW_LEVEL",
      title: "Tank Low Level Alarm (LSL-101)",
      severity: "MEDIUM",
      tag: "DB1_Alarms.LowLevel",
      message: "Tank level fell below low suction alarm threshold",
    });
  }

  const plcActiveAlarm = t["DB1_Alarms.ActiveAlarm"]?.value === true;
  const plcAlarmCode = Number(t["DB1_Alarms.AlarmCode"]?.value || 0);
  if (plcActiveAlarm && alarms.length === 0) {
    const desc = String(t["DB1_Alarms.AlarmDescription"]?.value || "Active PLC alarm").trim();
    alarms.push({
      code: plcAlarmCode > 0 ? `PLC_ALM_${plcAlarmCode}` : "PLC_ACTIVE_ALARM",
      title: plcAlarmCode > 0 ? `PLC Alarm #${plcAlarmCode}` : "Active PLC Alarm",
      severity: "HIGH",
      tag: "DB1_Alarms.ActiveAlarm",
      message: desc || "Alarm active in Siemens TIA Portal PLC",
    });
  }

  return alarms;
}
