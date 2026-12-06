import { formatTagTimestamp } from "../shared/plc/tagSchema.ts";
import type {
  ActiveAlarmSpec,
  HistorianAlarmState,
  SensorsMap,
  SensorsSummary,
  TrendSample,
  ValveMap,
} from "../shared/types/hydraulic.ts";
import type { DB1PlcState } from "../shared/types/plc.ts";
import type { HydraulicEngine } from "../simulation/HydraulicEngine.ts";

export interface HistorianDomRefs {
  trendSampleCount: HTMLElement | null;
  trendWindowBtns: HTMLElement[];
  alarmCountPill: HTMLElement;
  alarmQuickAckBtn: HTMLButtonElement;
  alarmHistoryBtn: HTMLButtonElement;
  alarmActiveList: HTMLElement;
  alarmModal: HTMLElement;
  alarmModalSub: HTMLElement;
  alarmAckAllBtn: HTMLButtonElement;
  alarmHistoryBody: HTMLElement;
  alarmText: HTMLElement;
}

export interface HistorianDeps {
  dom: HistorianDomRefs;
  plcState: DB1PlcState;
  engine: HydraulicEngine;
  request: <T = Record<string, unknown>>(
    path: string,
    options?: { method?: string; body?: unknown },
  ) => Promise<T>;
  onDrawTrendChart: () => void;
}

export interface HistorianAlarmEvalInput {
  valvesList:
    | ValveMap
    | Record<keyof ValveMap, { actualPct: number; targetPct: number }>;
  sensors: SensorsMap | Record<keyof SensorsMap, { scadaValue: number | null }>;
  sensorsSummary: SensorsSummary;
  pumpPressBar: number | null;
  levelPct: number | null;
  drainFlowLmin: number;
}

export interface HistorianClient {
  trends: TrendSample[];
  windowSec: number;
  alarms: HistorianAlarmState;
  alarmFilter: string;
  applyInit: (payload: {
    trends?: TrendSample[];
    alarms?: HistorianAlarmState;
  }) => void;
  pushTrendSample: (sample: TrendSample) => void;
  applyAlarms: (alarmState: HistorianAlarmState) => void;
  setTrendWindow: (sec: number) => void;
  getFilteredTrends: () => TrendSample[];
  updateTrendBadge: () => void;
  evaluateSimulationAlarms: (hyd: HistorianAlarmEvalInput) => ActiveAlarmSpec[];
  fetchInitial: () => Promise<void>;
  acknowledge: (alarmId?: string) => Promise<void>;
  clearResolvedLog: () => Promise<void>;
  renderAlarmCardSummary: () => void;
  openAlarmModal: () => void;
  closeAlarmModal: () => void;
  renderAlarmModal: () => void;
}

export function createHistorianClient(deps: HistorianDeps): HistorianClient {
  const { dom, plcState, engine, request, onDrawTrendChart } = deps;

  const client: HistorianClient = {
    trends: [],
    windowSec: 300,
    alarms: {
      activeCount: 0,
      unackCount: 0,
      criticalCount: 0,
      activeAlarms: [],
      history: [],
      timestamp: null,
    },
    alarmFilter: "ACTIVE",

    applyInit(payload) {
      if (!payload || typeof payload !== "object") return;
      if (Array.isArray(payload.trends)) {
        this.trends = payload.trends.slice(-3600);
      }
      if (payload.alarms) {
        this.applyAlarms(payload.alarms);
      }
      this.updateTrendBadge();
    },

    pushTrendSample(sample) {
      if (!sample || typeof sample.ms !== "number") return;
      this.trends.push(sample);
      if (this.trends.length > 3600) {
        this.trends.splice(0, this.trends.length - 3600);
      }
      this.updateTrendBadge();
    },

    applyAlarms(alarmState) {
      if (!alarmState || typeof alarmState !== "object") return;
      this.alarms = alarmState;
      this.renderAlarmCardSummary();
      if (dom.alarmModal.classList.contains("open")) {
        this.renderAlarmModal();
      }
    },

    setTrendWindow(sec) {
      this.windowSec = Number(sec) || 0;
      dom.trendWindowBtns.forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.trendWindow) === this.windowSec);
      });
      this.updateTrendBadge();
      onDrawTrendChart();
    },

    getFilteredTrends() {
      if (!this.windowSec || this.windowSec <= 0) return this.trends;
      const cutoff = Date.now() - this.windowSec * 1000;
      return this.trends.filter((t) => t.ms >= cutoff);
    },

    updateTrendBadge() {
      const pts = this.getFilteredTrends().length;
      if (dom.trendSampleCount) {
        dom.trendSampleCount.textContent = `${pts} pts`;
      }
    },

    evaluateSimulationAlarms(hyd) {
      const list: ActiveAlarmSpec[] = [];
      const estop = Boolean(plcState.DB1_System.EmergencyStop);
      const vl = hyd.valvesList;
      const sen = hyd.sensors;
      const summary = hyd.sensorsSummary;

      if (estop) {
        list.push({
          code: "ESTOP_ACTIVE",
          title: "Emergency Stop Active",
          severity: "CRITICAL",
          tag: "DB1_System.EmergencyStop",
          message: "Simulation E-Stop interlock active — pump and inlet isolated.",
        });
      }
      if (plcState.DB1_Alarms.OverPressure) {
        list.push({
          code: "OVERPRESSURE_TRIP",
          title: "Discharge Overpressure Trip",
          severity: "CRITICAL",
          tag: "DB1_Alarms.OverPressure",
          message: `PT-102 ${(hyd.pumpPressBar ?? 0).toFixed(2)} bar exceeded max limit.`,
        });
      }
      if (plcState.DB1_Alarms.DryRun) {
        list.push({
          code: "DRY_RUN_TRIP",
          title: "Pump Dry-Run / Low-Suction Trip",
          severity: "CRITICAL",
          tag: "DB1_Alarms.DryRun",
          message:
            vl.hv101.actualPct <= 0.5
              ? "Suction valve HV-101 closed."
              : "Tank suction head below minimum limit.",
        });
      }
      if (plcState.DB1_Alarms.ValveFault) {
        list.push({
          code: "VALVE_ACTUATOR_FAULT",
          title: "Valve Actuator Fault",
          severity: "HIGH",
          tag: "DB1_Alarms.ValveFault",
          message: `Valve fault on ${(engine.state.valves.faultedTags || []).join(", ") || "VALVE"}.`,
        });
      }
      if (summary.badCount > 0) {
        list.push({
          code: "SENSOR_BAD",
          title: "Transmitter Signal Failure",
          severity: "HIGH",
          tag: "DB1_Sensors.AnyFault",
          message: `${summary.badCount} BAD channel(s): ${summary.faultedTags.join(", ")}.`,
        });
      }
      if (plcState.DB1_Alarms.DeadHead) {
        list.push({
          code: "PUMP_DEAD_HEAD",
          title: "Pump Dead-Head Condition",
          severity: "HIGH",
          tag: "DB1_Alarms.DeadHead",
          message: `Pump running against closed discharge (${(hyd.pumpPressBar ?? 0).toFixed(2)} bar).`,
        });
      }
      if (summary.uncertainCount > 0) {
        list.push({
          code: "SENSOR_WARN",
          title: "Sensor Quality Uncertain",
          severity: "MEDIUM",
          tag: "DB1_Sensors.AnyFault",
          message: `${summary.uncertainCount} uncertain sensor(s): ${summary.faultedTags.join(", ")}.`,
        });
      }
      if (plcState.DB1_Alarms.HighSwitch_LSH) {
        list.push({
          code: "HIGH_SWITCH_LSH",
          title: "LSH-101 High Level Switch",
          severity: "HIGH",
          tag: "DB1_Alarms.HighSwitch_LSH",
          message: `Independent level switch LSH-101 tripped (${(hyd.levelPct ?? 0).toFixed(1)}%).`,
        });
      } else if (plcState.DB1_Alarms.HighLevel) {
        list.push({
          code: "HIGH_LEVEL",
          title: "High Tank Level",
          severity: "MEDIUM",
          tag: "DB1_Alarms.HighLevel",
          message: `LT-101 ${(sen.lt101.scadaValue ?? 0).toFixed(2)} m (${(hyd.levelPct ?? 0).toFixed(0)}%).`,
        });
      }
      if (plcState.DB1_Alarms.LowSwitch_LSL) {
        list.push({
          code: "LOW_SWITCH_LSL",
          title: "LSL-101 Low Level Switch",
          severity: "HIGH",
          tag: "DB1_Alarms.LowSwitch_LSL",
          message: `Independent level switch LSL-101 tripped (${(hyd.levelPct ?? 0).toFixed(1)}%).`,
        });
      } else if (plcState.DB1_Alarms.LowLevel) {
        list.push({
          code: "LOW_LEVEL",
          title: "Low Tank Level",
          severity: "MEDIUM",
          tag: "DB1_Alarms.LowLevel",
          message: `LT-101 ${(sen.lt101.scadaValue ?? 0).toFixed(2)} m (${(hyd.levelPct ?? 0).toFixed(0)}%).`,
        });
      }
      if (vl.hv100.actualPct <= 0.1 && !estop) {
        list.push({
          code: "INLET_ISOLATED",
          title: "Inlet HV-100 Isolated",
          severity: "INFO",
          tag: "DB1_Valve.InletIsoOpen",
          message: "Inlet isolation valve HV-100 shut (0 L/min).",
        });
      }
      if (vl.dv101.targetPct > 0.5) {
        list.push({
          code: "DRAIN_OPEN",
          title: "Tank Drain DV-101 Open",
          severity: "INFO",
          tag: "DB1_Valve.DrainOpen",
          message: `Gravity drain open (${Math.round(hyd.drainFlowLmin)} L/min).`,
        });
      }
      return list;
    },

    async fetchInitial() {
      try {
        const data = await request<{
          trends?: TrendSample[];
          alarms?: HistorianAlarmState;
        }>("/api/historian/state");
        this.applyInit(data);
      } catch {
        /* initial socket push will also populate historian */
      }
    },

    async acknowledge(alarmId = "ALL") {
      const data = await request<{ alarms?: HistorianAlarmState }>(
        "/api/historian/alarms/ack",
        {
          method: "POST",
          body: { alarmId },
        },
      );
      if (data?.alarms) this.applyAlarms(data.alarms);
    },

    async clearResolvedLog() {
      const data = await request<{ alarms?: HistorianAlarmState }>(
        "/api/historian/alarms/reset-log",
        {
          method: "POST",
          body: {},
        },
      );
      if (data?.alarms) this.applyAlarms(data.alarms);
    },

    renderAlarmCardSummary() {
      const st = this.alarms;
      const act = Number(st.activeCount || 0);
      const unack = Number(st.unackCount || 0);
      dom.alarmCountPill.textContent = `${act} ACT · ${unack} UNACK`;
      dom.alarmCountPill.classList.toggle("has-unack", unack > 0);
      dom.alarmQuickAckBtn.disabled = unack === 0;

      dom.alarmActiveList.innerHTML = "";
      const active = Array.isArray(st.activeAlarms) ? st.activeAlarms : [];
      if (active.length === 0) {
        const chip = document.createElement("span");
        chip.className = "alarm-mini-chip ok";
        chip.textContent = "ISA-18.2 NORMAL";
        dom.alarmActiveList.appendChild(chip);
        return;
      }
      active.slice(0, 6).forEach((alm) => {
        const chip = document.createElement("span");
        const sevCls =
          alm.severity === "CRITICAL"
            ? "crit"
            : alm.severity === "HIGH" || alm.severity === "MEDIUM"
              ? "warn"
              : "";
        const ackMark = alm.state === "ACTIVE_UNACK" ? "!" : "✓";
        chip.className = `alarm-mini-chip ${sevCls}`.trim();
        chip.textContent = `${ackMark} ${alm.code}`;
        chip.title = `${alm.title}: ${alm.message}`;
        dom.alarmActiveList.appendChild(chip);
      });
      if (active.length > 6) {
        const more = document.createElement("span");
        more.className = "alarm-mini-chip";
        more.textContent = `+${active.length - 6} more`;
        dom.alarmActiveList.appendChild(more);
      }
    },

    openAlarmModal() {
      this.renderAlarmModal();
      dom.alarmModal.classList.add("open");
    },

    closeAlarmModal() {
      dom.alarmModal.classList.remove("open");
    },

    renderAlarmModal() {
      const st = this.alarms;
      const allRows = Array.isArray(st.history) ? st.history : [];
      dom.alarmModalSub.textContent = `${st.activeCount || 0} ACTIVE · ${st.unackCount || 0} UNACKNOWLEDGED · ${allRows.length} STORED`;
      dom.alarmAckAllBtn.disabled = !st.unackCount;

      let rows = allRows;
      if (this.alarmFilter === "ACTIVE") {
        rows = allRows.filter((r) => r.state !== "CLEARED");
      } else if (this.alarmFilter === "UNACK") {
        rows = allRows.filter(
          (r) => r.state === "ACTIVE_UNACK" || r.state === "RTN_UNACK",
        );
      }

      dom.alarmHistoryBody.innerHTML = "";
      if (rows.length === 0) {
        const tr = document.createElement("tr");
        const td = document.createElement("td");
        td.colSpan = 7;
        td.className = "tia-ts";
        td.textContent = "No alarm records match the current filter.";
        tr.appendChild(td);
        dom.alarmHistoryBody.appendChild(tr);
        return;
      }

      rows.forEach((alm) => {
        const tr = document.createElement("tr");

        const tdTs = document.createElement("td");
        tdTs.className = "tia-ts";
        tdTs.textContent = formatTagTimestamp(alm.raisedAt);

        const tdSev = document.createElement("td");
        const sevSpan = document.createElement("span");
        sevSpan.className = `sev-badge ${alm.severity}`;
        sevSpan.textContent = alm.severity;
        tdSev.appendChild(sevSpan);

        const tdState = document.createElement("td");
        const stSpan = document.createElement("span");
        stSpan.className = `alm-state-badge ${alm.state}`;
        stSpan.textContent = alm.state;
        tdState.appendChild(stSpan);

        const tdCode = document.createElement("td");
        const cDiv = document.createElement("div");
        cDiv.className = "tia-tag-name";
        cDiv.textContent = alm.code;
        const tDiv = document.createElement("div");
        tDiv.className = "tia-s7-addr";
        tDiv.textContent = `${alm.tag} (${alm.source})`;
        tdCode.append(cDiv, tDiv);

        const tdMsg = document.createElement("td");
        tdMsg.textContent = alm.message || alm.title;

        const tdAck = document.createElement("td");
        tdAck.className = "tia-ts";
        tdAck.textContent = alm.acknowledgedBy
          ? `${alm.acknowledgedBy} @ ${formatTagTimestamp(alm.acknowledgedAt)}`
          : "—";

        const tdAct = document.createElement("td");
        if (alm.state === "ACTIVE_UNACK" || alm.state === "RTN_UNACK") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tia-edit-btn";
          btn.textContent = "ACK";
          btn.addEventListener("click", () => {
            this.acknowledge(alm.id).catch((err: Error) => {
              dom.alarmText.textContent = err.message || "Acknowledge failed";
              dom.alarmText.className = "alarm-msg fault";
            });
          });
          tdAct.appendChild(btn);
        } else {
          const doneSpan = document.createElement("span");
          doneSpan.className = "tia-s7-addr";
          doneSpan.textContent = alm.state === "CLEARED" ? "CLEARED" : "ACKED";
          tdAct.appendChild(doneSpan);
        }

        tr.append(tdTs, tdSev, tdState, tdCode, tdMsg, tdAck, tdAct);
        dom.alarmHistoryBody.appendChild(tr);
      });
    },
  };

  return client;
}
