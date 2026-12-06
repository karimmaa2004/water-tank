import type { HistorianClient } from "../plc/historianClient.ts";
import type { PlcGatewayClient } from "../plc/plcGatewayClient.ts";
import type { PlcStateStore } from "../plc/plcStateStore.ts";
import { CAMERA_PRESETS } from "../shared/constants.ts";
import type { HydraulicEngine } from "../simulation/HydraulicEngine.ts";
import type { ScadaDomRefs } from "./domRefs.ts";
import type {
  HydraulicsFrameSnapshot,
  UiSensorView,
} from "./hydraulicsBridge.ts";
import type { ScadaSimState } from "./scadaState.ts";
import type { TiaDrawerController } from "./tiaDrawer.ts";

export interface HudControllerDeps {
  dom: ScadaDomRefs;
  sim: ScadaSimState;
  hydraulicEngine: HydraulicEngine;
  plcStore: PlcStateStore;
  plcGatewayClient: PlcGatewayClient;
  historianClient: HistorianClient;
  tiaDrawer: TiaDrawerController;
  drawTrendChart: () => void;
}

export interface HudController {
  syncUiControls: () => void;
  updateInstrumentationTraceUi: () => void;
  updateHudTelemetry: (hyd: HydraulicsFrameSnapshot) => void;
}

const SVG_NORMAL =
  '<circle cx="12" cy="12" r="10" fill="#16c749"/><path d="M7.5 12.2l3 3 6-6.2" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
const SVG_FAULT =
  '<circle cx="12" cy="12" r="10" fill="#e53935"/><path d="M8.5 8.5l7 7m0-7l-7 7" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>';
const SVG_OFF =
  '<circle cx="12" cy="12" r="10" fill="#64748b"/><path d="M8 12h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>';
const SVG_WARN =
  '<circle cx="12" cy="12" r="10" fill="#f59e0b"/><path d="M12 7v6" stroke="#0b1929" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="16.5" r="1.3" fill="#0b1929"/>';
const SVG_START =
  '<circle cx="12" cy="12" r="10" fill="#29b6f6"/><path d="M10 8l6 4-6 4V8z" fill="#0b1929"/>';

export function createHudController(deps: HudControllerDeps): HudController {
  const {
    dom,
    sim,
    hydraulicEngine,
    plcStore,
    plcGatewayClient,
    historianClient,
    tiaDrawer,
    drawTrendChart,
  } = deps;
  const { plcState, tagMeta } = plcStore;

  function updateInstrumentationTraceUi(): void {
    const s = hydraulicEngine.state;
    const summary = s.sensorsSummary;
    const sen = hydraulicEngine.getSensor(sim.selectedSensorId) || s.sensors?.lt101;
    if (summary) {
      dom.sensorQualityBadge.textContent =
        summary.badCount > 0
          ? `${summary.goodCount}/7 GOOD · ${summary.badCount} BAD`
          : summary.uncertainCount > 0
            ? `${summary.goodCount}/7 GOOD · ${summary.uncertainCount} UNC`
            : "7/7 GOOD";
    }
    if (sen) {
      const dec = sen.unit === "L/min" ? 1 : sen.unit === "°C" ? 2 : 3;
      dom.tracePhysVal.textContent = `${sen.physicalValue.toFixed(dec)} ${sen.unit}`;
      dom.traceSensorVal.textContent = `${sen.sensorValue.toFixed(dec)} ${sen.unit} · ${sen.maSignal.toFixed(2)} mA`;
      dom.tracePlcVal.textContent = `${sen.plcInputValue.toFixed(dec)} ${sen.unit} (${Math.round(sen.plcRawCounts).toLocaleString("en-US")} ${sen.plcAddress})`;
      const totSuffix = sen.hasTotalizer ? ` · Σ ${sen.totalizerL.toFixed(1)} L` : "";
      dom.traceScadaVal.textContent = `${sen.scadaValue.toFixed(dec)} ${sen.unit} [${sen.quality}]${totSuffix}`;
      dom.traceScadaVal.className = `sensor-trace-val ${
        sen.quality === "BAD"
          ? "bad"
          : sen.quality === "UNCERTAIN"
            ? "uncertain"
            : "good"
      }`;
    }
    if (s.thermal) {
      const sign = s.thermal.netHeatKw >= 0 ? "+" : "";
      dom.thermalNetHeatHint.textContent = `Net ${sign}${s.thermal.netHeatKw.toFixed(2)} kW`;
    }
  }

  function syncUiControls(): void {
    const realMode = plcGatewayClient.isRealPlcMode();
    const hwConnected = plcGatewayClient.isHardwareConnected();
    const commState = plcGatewayClient.snapshot?.commState || "SIMULATION";

    const running = Boolean(plcState.DB1_Pump.Running);
    const pState = plcState.DB1_Pump.State || (realMode ? "NO_DATA" : "OFF");
    const camAuto = plcState.DB1_System.CameraMode === "AUTO";
    const flowSim = Boolean(plcState.DB1_System.LiveFlowPhysics);
    const estopActive = Boolean(plcState.DB1_System.EmergencyStop);

    const rawMaxM = plcState.DB1_Tank.MaxLevel_m;
    const hasMaxM =
      !realMode ||
      (hwConnected &&
        typeof rawMaxM === "number" &&
        Number.isFinite(rawMaxM) &&
        rawMaxM > 0 &&
        tagMeta.get("DB1_Tank.MaxLevel_m")?.quality !== "BAD");
    const maxM = hasMaxM && rawMaxM !== null ? Number(rawMaxM) : null;

    const rawCapL = plcState.DB1_Tank.MaxCapacity_L;
    const hasCapL =
      !realMode ||
      (hwConnected &&
        typeof rawCapL === "number" &&
        Number.isFinite(rawCapL) &&
        rawCapL > 0 &&
        tagMeta.get("DB1_Tank.MaxCapacity_L")?.quality !== "BAD");

    const rawRad = plcState.DB1_Tank.Radius_m;
    const hasRad =
      !realMode ||
      (hwConnected &&
        typeof rawRad === "number" &&
        Number.isFinite(rawRad) &&
        rawRad > 0 &&
        tagMeta.get("DB1_Tank.Radius_m")?.quality !== "BAD");
    const rawArea = plcState.DB1_Tank.Area_m2;
    const hasArea =
      !realMode ||
      (hwConnected &&
        typeof rawArea === "number" &&
        Number.isFinite(rawArea) &&
        rawArea > 0 &&
        tagMeta.get("DB1_Tank.Area_m2")?.quality !== "BAD");
    const diamStr = hasRad && rawRad !== null ? (Number(rawRad) * 2).toFixed(2) : "—";
    const areaStr = hasArea && rawArea !== null ? Number(rawArea).toFixed(2) : "—";

    dom.btnStart.classList.toggle(
      "is-active",
      running && pState !== "FAULT" && !estopActive,
    );
    dom.btnStop.classList.toggle(
      "is-active",
      !running || pState === "FAULT" || estopActive,
    );

    dom.btnEstop.disabled = realMode;
    dom.btnEstop.classList.toggle("active", estopActive);
    dom.btnEstop.setAttribute("aria-pressed", String(estopActive));
    if (realMode) {
      dom.btnEstop.textContent = estopActive
        ? "HARDWIRED E-STOP TRIPPED (READ-ONLY)"
        : hwConnected
          ? "HARDWIRED E-STOP LOOP: NORMAL (RO)"
          : "E-STOP STATUS: UNKNOWN (PLC OFFLINE)";
      dom.btnEstop.title =
        "Hardware E-Stop safety loop (DB1_System.EmergencyStop) is read-only in Real PLC mode";
    } else {
      dom.btnEstop.textContent = estopActive
        ? "SIM E-STOP TRIPPED · INTERLOCK ACTIVE (RELEASE)"
        : "SIM E-STOP LOOP: NORMAL (TEST TRIP)";
      dom.btnEstop.title =
        "Simulation-only Emergency Stop interlock test (requires confirmation)";
    }

    const simOnlyEls: Array<
      HTMLInputElement | HTMLSelectElement | HTMLButtonElement
    > = [
      dom.leftLevelSlider,
      dom.leftLevelNum,
      dom.rightLevelInput,
      dom.leftInletSlider,
      dom.leftInletNum,
      dom.valveFaultToggleBtn,
      dom.sensorFaultSelect,
      dom.sensorOffsetInput,
      dom.sensorNoiseInput,
      dom.clearSensorFaultsBtn,
      dom.togFlowSim,
    ];
    simOnlyEls.forEach((el) => {
      if (el) el.disabled = realMode;
    });

    if (!realMode) {
      dom.tiaFootStatus.textContent = plcGatewayClient.socketConnected
        ? "Simulation Mode: local hydraulic engine + live Socket.IO historian"
        : "Simulation Mode: local hydraulic engine active";
    } else if (commState === "CONNECTED") {
      dom.tiaFootStatus.textContent = `Real PLC Mode (${plcGatewayClient.snapshot.config.protocol}): live hardware cyclic reads active`;
    } else {
      dom.tiaFootStatus.textContent = `Real PLC Mode (${commState}): waiting for hardware — Quality BAD`;
    }

    const is2d = sim.viewMode === "2D";
    dom.viewModeBtn.classList.toggle("active", is2d);
    dom.viewModeBtn.setAttribute("aria-pressed", String(is2d));
    dom.viewModeBtnLabel.textContent = is2d ? "3D Twin" : "2D P&ID Plan";
    dom.mode3dBtn.classList.toggle("active", !is2d);
    dom.mode2dBtn.classList.toggle("active", is2d);
    dom.rightMode3dBtn.classList.toggle("active", !is2d);
    dom.rightMode2dBtn.classList.toggle("active", is2d);

    dom.camManualBtn.classList.toggle("active", !camAuto);
    dom.camAutoBtn.classList.toggle("active", camAuto);
    dom.rightCamManualBtn.classList.toggle("active", !camAuto);
    dom.rightCamAutoBtn.classList.toggle("active", camAuto);
    const activeViewKey = camAuto ? "operator" : sim.cameraView;
    const activeViewLabel = CAMERA_PRESETS[sim.cameraView]?.label || "FREE ORBIT";
    dom.camModeHint.textContent = is2d
      ? "2D P&ID (GPU ECO)"
      : camAuto
        ? "AUTO SWEEP"
        : activeViewLabel;
    dom.rightCamStatus.textContent = is2d
      ? "2D P&ID PLAN"
      : camAuto
        ? "AUTO"
        : activeViewLabel;
    dom.camViewBtns.forEach((btn) => {
      btn.classList.toggle(
        "active",
        !is2d && btn.dataset.camView === activeViewKey,
      );
      btn.disabled = is2d;
      btn.style.opacity = is2d ? "0.45" : "";
    });

    dom.togFlowSim.classList.toggle("active", flowSim);
    dom.togLabels.classList.toggle("active", sim.fullLabels);
    dom.togAudio.classList.toggle("active", sim.audioEnabled);
    dom.togHud.classList.toggle("active", !sim.hudVisible);
    dom.simSpeedHint.textContent = realMode
      ? "PLC CLOCK"
      : sim.timeScale === 1
        ? "1× REAL-TIME"
        : `${sim.timeScale}× FAST SIM`;
    dom.simSpeedBtns.forEach((btn) => {
      btn.classList.toggle(
        "active",
        !realMode && Number(btn.dataset.simSpeed) === sim.timeScale,
      );
      btn.disabled = realMode;
    });
    dom.hudRoot.classList.toggle("hud-hidden", !sim.hudVisible);
    dom.hudRoot.classList.toggle("bottom-hidden", !sim.bottomPanelsVisible);

    dom.leftZone.classList.toggle("is-hidden", !sim.leftBarVisible);
    dom.togLeftBarBtn.classList.toggle("active", !sim.leftBarVisible);
    dom.togLeftBarBtn.setAttribute("aria-pressed", String(!sim.leftBarVisible));
    dom.togLeftBarLabel.textContent = sim.leftBarVisible
      ? "Hide Left Bar"
      : "Show Left Bar";

    dom.bottomCards.classList.toggle("is-hidden", !sim.bottomPanelsVisible);
    dom.togBottomPanelsBtn.classList.toggle("active", !sim.bottomPanelsVisible);
    dom.togBottomPanelsBtn.setAttribute(
      "aria-pressed",
      String(!sim.bottomPanelsVisible),
    );
    dom.togBottomPanelsLabel.textContent = sim.bottomPanelsVisible
      ? "Hide Alarms & Trend"
      : "Show Alarms & Trend";

    const vl = hydraulicEngine.state.valves.list;
    const formatShortValveState = (st: string) =>
      st === "PARTIALLY_OPEN" ? "PARTIAL" : st;
    dom.leftTankGeo.textContent =
      hasRad && hasArea ? `Ø ${diamStr} m · A = ${areaStr} m²` : "NO DATA (BAD)";

    if (realMode) {
      const inPct =
        plcState.DB1_Valve.InletActual_pct ?? plcState.DB1_Valve.InletOpening_pct;
      const outPct =
        plcState.DB1_Valve.OutletActual_pct ?? plcState.DB1_Valve.OutletOpening_pct;
      dom.leftInletPctHint.textContent =
        typeof inPct === "number"
          ? `${Math.round(inPct)}% · ${plcState.DB1_Valve.InletState || "PLC"}`
          : "BAD";
      dom.leftOutletPctHint.textContent =
        typeof outPct === "number"
          ? `${Math.round(outPct)}% · ${plcState.DB1_Valve.OutletState || "PLC"}`
          : "BAD";
      if (
        document.activeElement !== dom.leftOutletSlider &&
        typeof plcState.DB1_Valve.OutletOpening_pct === "number"
      ) {
        dom.leftOutletSlider.value = String(
          Math.round(plcState.DB1_Valve.OutletOpening_pct),
        );
      }
    } else {
      dom.leftInletPctHint.textContent = `${Math.round(vl.fcv101.actualPct)}% · ${formatShortValveState(vl.fcv101.state)}`;
      dom.leftOutletPctHint.textContent = `${Math.round(vl.fcv102.actualPct)}% · ${formatShortValveState(vl.fcv102.state)}`;
      if (document.activeElement !== dom.leftOutletSlider) {
        dom.leftOutletSlider.value = String(
          Math.round(plcState.DB1_Valve.OutletOpening_pct ?? 0),
        );
      }
    }

    const outState = realMode
      ? String(plcState.DB1_Valve.OutletState || (hwConnected ? "CLOSED" : "BAD"))
      : vl.fcv102.state;
    const outPctNum = realMode
      ? Number(
          plcState.DB1_Valve.OutletActual_pct ??
            plcState.DB1_Valve.OutletOpening_pct ??
            0,
        )
      : vl.fcv102.actualPct;
    const effectiveOutOpen =
      outState !== "CLOSED" && outState !== "BAD" && outPctNum > 0.5;
    dom.leftValveBtn.textContent =
      realMode && !hwConnected
        ? "BAD"
        : outState === "FAULT"
          ? "FAULT"
          : outState === "OPENING" || outState === "CLOSING"
            ? outState
            : effectiveOutOpen
              ? "OPEN"
              : "CLOSED";
    dom.leftValveBtn.className = `valve-toggle-btn${
      (realMode && !hwConnected) || outState === "FAULT"
        ? " fault"
        : outState === "OPENING" || outState === "CLOSING"
          ? " moving"
          : effectiveOutOpen
            ? ""
            : " closed"
    }`;

    const syncIsoChip = (
      btn: HTMLButtonElement,
      openBool: boolean,
      moving = false,
      fault = false,
    ) => {
      btn.classList.toggle("shut", !openBool && !fault && !moving);
      btn.classList.toggle("moving", moving && !fault);
      btn.classList.toggle("fault", fault);
      btn.setAttribute("aria-pressed", String(Boolean(openBool)));
    };
    if (realMode) {
      syncIsoChip(
        dom.isoInletBtn,
        Boolean(plcState.DB1_Valve.InletIsoOpen),
        false,
        Boolean(plcState.DB1_Valve.InletFault),
      );
      syncIsoChip(
        dom.isoSuctionBtn,
        Boolean(plcState.DB1_Valve.SuctionIsoOpen),
        false,
        Boolean(plcState.DB1_Valve.SuctionFault),
      );
      syncIsoChip(
        dom.isoOutletBtn,
        Boolean(plcState.DB1_Valve.OutletIsoOpen),
        false,
        Boolean(plcState.DB1_Valve.OutletFault),
      );
      syncIsoChip(
        dom.recircValveBtn,
        Number(plcState.DB1_Valve.RecircOpening_pct || 0) > 0.5,
        false,
        false,
      );
      dom.drainValveBtn.classList.toggle(
        "drain-open",
        Boolean(plcState.DB1_Valve.DrainOpen),
      );
      dom.drainValveBtn.classList.toggle(
        "drain-idle",
        !plcState.DB1_Valve.DrainOpen,
      );
      dom.drainValveBtn.setAttribute(
        "aria-pressed",
        String(Boolean(plcState.DB1_Valve.DrainOpen)),
      );
    } else {
      syncIsoChip(
        dom.isoInletBtn,
        vl.hv100.targetPct > 0.5,
        vl.hv100.state === "OPENING" || vl.hv100.state === "CLOSING",
        vl.hv100.fault,
      );
      syncIsoChip(
        dom.isoSuctionBtn,
        vl.hv101.targetPct > 0.5,
        vl.hv101.state === "OPENING" || vl.hv101.state === "CLOSING",
        vl.hv101.fault,
      );
      syncIsoChip(
        dom.isoOutletBtn,
        vl.hv102.targetPct > 0.5,
        vl.hv102.state === "OPENING" || vl.hv102.state === "CLOSING",
        vl.hv102.fault,
      );
      syncIsoChip(
        dom.recircValveBtn,
        vl.hv103.targetPct > 0.5,
        vl.hv103.state === "OPENING" || vl.hv103.state === "CLOSING",
        vl.hv103.fault,
      );
      dom.drainValveBtn.classList.toggle("drain-open", vl.dv101.targetPct > 0.5);
      dom.drainValveBtn.classList.toggle("drain-idle", vl.dv101.targetPct <= 0.5);
      dom.drainValveBtn.setAttribute(
        "aria-pressed",
        String(vl.dv101.targetPct > 0.5),
      );
    }

    if (maxM !== null) {
      dom.leftLevelSlider.max = String(maxM);
      dom.leftLevelNum.max = String(maxM);
      dom.rightLevelInput.max = String(maxM);
    }
    if (document.activeElement !== dom.maxLevelInput) {
      dom.maxLevelInput.value = maxM !== null ? maxM.toFixed(1) : "";
      dom.maxLevelInput.placeholder = maxM === null ? "BAD" : "";
    }
    if (document.activeElement !== dom.maxCapacityInput) {
      dom.maxCapacityInput.value =
        hasCapL && rawCapL !== null ? String(Math.round(rawCapL)) : "";
      dom.maxCapacityInput.placeholder = !hasCapL ? "BAD" : "";
    }
    if (document.activeElement !== dom.rightCapInput) {
      dom.rightCapInput.value =
        hasCapL && rawCapL !== null ? String(Math.round(rawCapL)) : "";
      dom.rightCapInput.placeholder = !hasCapL ? "BAD" : "";
    }

    const rawSpdPct = plcState.DB1_Pump.SpeedSetpoint_pct;
    const hasSpdPct =
      !realMode ||
      (hwConnected &&
        typeof rawSpdPct === "number" &&
        Number.isFinite(rawSpdPct));
    const rawRatedRpm = plcState.DB1_Pump.RatedSpeed_rpm;
    const hasRatedRpm =
      !realMode ||
      (hwConnected &&
        typeof rawRatedRpm === "number" &&
        Number.isFinite(rawRatedRpm) &&
        rawRatedRpm > 0);
    if (hasSpdPct && hasRatedRpm) {
      const speedPct = Math.round(Number(rawSpdPct));
      const targetRpm = Math.round((speedPct / 100) * Number(rawRatedRpm));
      dom.pumpSpeedHint.textContent = `${speedPct}% · ${targetRpm.toLocaleString("en-US")} RPM`;
      if (document.activeElement !== dom.pumpSpeedSlider) {
        dom.pumpSpeedSlider.value = String(speedPct);
      }
      if (document.activeElement !== dom.pumpSpeedNum) {
        dom.pumpSpeedNum.value = String(speedPct);
      }
    } else {
      dom.pumpSpeedHint.textContent = "BAD (NO DATA)";
      if (document.activeElement !== dom.pumpSpeedNum) {
        dom.pumpSpeedNum.value = "";
      }
    }

    const syncNumField = (
      el: HTMLInputElement,
      val: number | null | undefined,
      dec: number,
    ) => {
      if (document.activeElement === el) return;
      if (!realMode || (hwConnected && typeof val === "number" && Number.isFinite(val))) {
        const num = Number(val ?? 0);
        el.value = dec === 0 ? String(Math.round(num)) : num.toFixed(dec);
        el.placeholder = "";
      } else {
        el.value = "";
        el.placeholder = "BAD";
      }
    };
    syncNumField(dom.pumpRatedPowerInput, plcState.DB1_Pump.RatedPower_kW, 1);
    syncNumField(dom.pumpRatedRpmInput, plcState.DB1_Pump.RatedSpeed_rpm, 0);
    syncNumField(dom.pumpMinSucInput, plcState.DB1_Pump.MinSuction_bar, 3);
    syncNumField(dom.pumpMaxPressInput, plcState.DB1_Pump.MaxPressure_bar, 1);
    syncNumField(
      dom.inletCvInput,
      realMode ? plcState.DB1_Valve.InletCv : vl.fcv101.cv,
      1,
    );
    syncNumField(
      dom.outletCvInput,
      realMode ? plcState.DB1_Valve.OutletCv : vl.fcv102.cv,
      1,
    );
    syncNumField(
      dom.recircPctInput,
      realMode ? plcState.DB1_Valve.RecircOpening_pct : vl.hv103.targetPct,
      0,
    );
    syncNumField(
      dom.ambientTempInput,
      realMode
        ? plcState.DB1_Thermal.Ambient_C
        : hydraulicEngine.state.thermal?.ambientTempC,
      1,
    );
    syncNumField(
      dom.heatLossInput,
      realMode
        ? plcState.DB1_Thermal.HeatLoss_Wm2K
        : hydraulicEngine.state.thermal?.heatLossCoeffWm2K,
      0,
    );
    syncNumField(
      dom.heaterPowerInput,
      realMode
        ? plcState.DB1_Thermal.Heater_kW
        : hydraulicEngine.state.thermal?.heaterPowerKw,
      1,
    );

    if (document.activeElement !== dom.inletCharSelect) {
      const ch = realMode ? plcState.DB1_Valve.InletChar : vl.fcv101.characteristic;
      if (ch) dom.inletCharSelect.value = ch;
    }
    if (document.activeElement !== dom.outletCharSelect) {
      const ch = realMode ? plcState.DB1_Valve.OutletChar : vl.fcv102.characteristic;
      if (ch) dom.outletCharSelect.value = ch;
    }

    const anyValveFault = realMode
      ? Boolean(
          plcState.DB1_Valve.InletFault ||
            plcState.DB1_Valve.OutletFault ||
            plcState.DB1_Valve.SuctionFault,
        )
      : hydraulicEngine.state.valves.anyFault;
    dom.valveFaultToggleBtn.classList.toggle("faulted", anyValveFault);
    dom.valveFaultToggleBtn.textContent = realMode
      ? anyValveFault
        ? "PLC VALVE FAULT"
        : "SIM BENCH ONLY"
      : anyValveFault
        ? "FAULT (Click Reset)"
        : "OK (Inject Fault)";

    if (!realMode) {
      const sen =
        hydraulicEngine.getSensor(sim.selectedSensorId) ||
        hydraulicEngine.state.sensors?.lt101;
      if (sen) {
        const dec = sen.unit === "L/min" ? 1 : sen.unit === "°C" ? 2 : 3;
        const stepVal = sen.unit === "L/min" ? 1 : sen.unit === "°C" ? 0.25 : 0.01;
        if (document.activeElement !== dom.sensorSelect) dom.sensorSelect.value = sen.id;
        if (document.activeElement !== dom.sensorFaultSelect) {
          dom.sensorFaultSelect.value = sen.faultMode;
        }
        if (document.activeElement !== dom.sensorOffsetInput) {
          dom.sensorOffsetInput.step = String(stepVal);
          dom.sensorOffsetInput.value = sen.calibrationOffset.toFixed(
            dec === 1 ? 1 : 2,
          );
        }
        if (document.activeElement !== dom.sensorNoiseInput) {
          dom.sensorNoiseInput.step = String(sen.unit === "L/min" ? 0.1 : 0.002);
          dom.sensorNoiseInput.value = sen.noiseStd.toFixed(
            sen.unit === "L/min" ? 2 : 3,
          );
        }
      }
    }

    updateInstrumentationTraceUi();
    tiaDrawer.updateTiaTableValues();
  }

  function updateHudTelemetry(hyd: HydraulicsFrameSnapshot): void {
    const {
      realMode,
      hwConnected,
      commState,
      gatewayCfg,
      gatewayDiag,
      levelM,
      levelPct,
      maxM,
      pumpDischargeDynamicBar,
      inletVelMs,
      outletVelMs,
      effPct,
      shaftPowerKw,
      headM,
      speedRatio,
      speedRpm,
      operatingState,
      faultReason,
      netLmin,
      rho,
      valvesList,
      sensors,
      sensorsSummary,
      thermal,
    } = hyd;

    const gwCfg = gatewayCfg || plcGatewayClient.snapshot.config;
    const gwDiag = gatewayDiag || plcGatewayClient.snapshot.diagnostics;
    const epLabel =
      gwCfg.protocol === "OPC_UA"
        ? gwCfg.opcuaEndpoint
        : `${gwCfg.host}:${gwCfg.port}`;
    const badHw = realMode && !hwConnected;

    const ltSen = sensors.lt101;
    const ft1Sen = sensors.ft101;
    const ft2Sen = sensors.ft102;
    const pt1Sen = sensors.pt101;
    const pt2Sen = sensors.pt102;
    const pt3Sen = sensors.pt103;
    const ttSen = sensors.tt101;

    const ltValid =
      !badHw &&
      hyd.hasLevel &&
      ltSen.quality !== "BAD" &&
      ltSen.scadaValue !== null &&
      maxM !== null;
    const ltPctFloat =
      ltValid && ltSen.scadaValue !== null && maxM !== null
        ? Math.max(0, Math.min(100, (ltSen.scadaValue / maxM) * 100))
        : null;
    const ltPctInt = ltPctFloat !== null ? Math.round(ltPctFloat) : null;
    const ltVolL =
      ltPctFloat !== null && hyd.hasCapL && hyd.maxCapL !== null
        ? (ltPctFloat / 100) * hyd.maxCapL
        : hyd.volumeL;

    const levelStr =
      !ltValid || ltSen.scadaValue === null
        ? "BAD (NO DATA)"
        : `${ltSen.scadaValue.toFixed(2)} m`;
    const pctStr = ltPctInt === null ? "BAD" : `${ltPctInt} %`;
    const volStr = badHw
      ? "OFFLINE"
      : ltVolL === null
        ? "NO VOL/CAP"
        : `${Math.round(ltVolL).toLocaleString("en-US")} L`;

    const ft1Valid =
      !badHw && ft1Sen.quality !== "BAD" && ft1Sen.scadaValue !== null;
    const ft2Valid =
      !badHw && ft2Sen.quality !== "BAD" && ft2Sen.scadaValue !== null;
    const pt2Valid =
      !badHw && pt2Sen.quality !== "BAD" && pt2Sen.scadaValue !== null;
    const ttValid =
      !badHw && ttSen.quality !== "BAD" && ttSen.scadaValue !== null;

    const inletStr =
      !ft1Valid || ft1Sen.scadaValue === null
        ? "BAD (NO DATA)"
        : `${Math.round(ft1Sen.scadaValue)} L/min`;
    const outletStr =
      !ft2Valid || ft2Sen.scadaValue === null
        ? "BAD (NO DATA)"
        : `${Math.round(ft2Sen.scadaValue)} L/min`;
    const pressStr =
      !pt2Valid || pt2Sen.scadaValue === null
        ? "BAD (NO DATA)"
        : `${pt2Sen.scadaValue.toFixed(2)} bar`;
    const tempStr =
      !ttValid || ttSen.scadaValue === null
        ? "BAD (NO DATA)"
        : `${ttSen.scadaValue.toFixed(1)} °C`;
    const radVal = plcState.DB1_Tank.Radius_m;
    const diamStr =
      typeof radVal === "number" && Number.isFinite(radVal)
        ? (radVal * 2).toFixed(2)
        : null;

    const applyFaultBadge = (el: HTMLElement, sen: UiSensorView) => {
      if (!sen || (sen.faultMode === "NORMAL" && !badHw)) {
        el.hidden = true;
        el.textContent = "";
      } else {
        el.hidden = false;
        el.textContent = badHw ? `${commState} · BAD` : sen.status;
        el.className = `sensor-fault-tag${!badHw && sen.quality === "UNCERTAIN" ? " uncertain" : ""}`;
      }
    };

    const paramQualityClass = (sen: UiSensorView) =>
      badHw || !sen || sen.quality === "BAD" || sen.scadaValue === null
        ? " fault"
        : sen.quality === "UNCERTAIN"
          ? " uncertain"
          : "";

    dom.leftInletFlow.textContent = inletStr;
    dom.leftInletTotal.textContent = !ft1Valid
      ? "Quality BAD"
      : ft1Sen.totalizerL === null
        ? "Σ NO TAG"
        : `Σ ${ft1Sen.totalizerL.toFixed(1)} L`;
    applyFaultBadge(dom.leftInletSensorStatus, ft1Sen);

    dom.leftLevelM.textContent = levelStr;
    applyFaultBadge(dom.leftLevelSensorStatus, ltSen);
    dom.leftLevelPct.textContent = pctStr;
    if (badHw) {
      dom.leftLevelRate.textContent = "OFFLINE";
      dom.leftLevelRate.className = "level-card-rate";
    } else if (netLmin === null) {
      dom.leftLevelRate.textContent = "FLOW BAD";
      dom.leftLevelRate.className = "level-card-rate";
    } else if (!plcState.DB1_System.LiveFlowPhysics && !realMode) {
      dom.leftLevelRate.textContent = "Flow Sim OFF";
      dom.leftLevelRate.className = "level-card-rate";
    } else if (Math.abs(netLmin) < 1.5) {
      dom.leftLevelRate.textContent = realMode
        ? "Steady"
        : `Steady · ${sim.timeScale}×`;
      dom.leftLevelRate.className = "level-card-rate";
    } else if (netLmin > 0) {
      dom.leftLevelRate.textContent = realMode
        ? `+${Math.round(netLmin)} L/m`
        : `+${Math.round(netLmin)} L/m · ${sim.timeScale}×`;
      dom.leftLevelRate.className = "level-card-rate fill";
    } else {
      dom.leftLevelRate.textContent = realMode
        ? `${Math.round(netLmin)} L/m`
        : `${Math.round(netLmin)} L/m · ${sim.timeScale}×`;
      dom.leftLevelRate.className = "level-card-rate drain";
    }
    dom.leftVolumeL.textContent = volStr;
    dom.leftLevelBar.style.width = ltPctInt === null ? "0%" : `${ltPctInt}%`;
    dom.leftLevelBar.classList.toggle("high", Boolean(plcState.DB1_Alarms.HighLevel));
    dom.leftLevelBar.classList.toggle("low", Boolean(plcState.DB1_Alarms.LowLevel));

    dom.leftCtrlPct.textContent =
      !ltValid || levelPct === null ? "BAD" : `${levelPct.toFixed(1)} %`;
    if (!badHw) {
      if (hyd.hasLevel && levelM !== null) {
        if (document.activeElement !== dom.leftLevelSlider) {
          dom.leftLevelSlider.value = levelM.toFixed(2);
        }
        if (document.activeElement !== dom.leftLevelNum) {
          dom.leftLevelNum.value = levelM.toFixed(2);
        }
        if (document.activeElement !== dom.rightLevelInput) {
          dom.rightLevelInput.value = levelM.toFixed(2);
        }
      } else {
        if (document.activeElement !== dom.leftLevelNum) dom.leftLevelNum.value = "";
        if (document.activeElement !== dom.rightLevelInput) dom.rightLevelInput.value = "";
      }
      if (!realMode) {
        if (document.activeElement !== dom.leftInletSlider) {
          dom.leftInletSlider.value = String(Math.round(sim.inletSetpointLmin));
        }
        if (document.activeElement !== dom.leftInletNum) {
          dom.leftInletNum.value = String(Math.round(sim.inletSetpointLmin));
        }
      }
    }

    dom.paramLevelM.textContent = levelStr;
    dom.paramLevelM.className = `param-value${paramQualityClass(ltSen)}`;
    dom.paramLevelPct.textContent = !ltValid
      ? badHw
        ? `PLC ${commState} · Quality BAD`
        : ltSen.status || "Missing LT-101 / MaxLevel"
      : ltSen.faultMode === "NORMAL"
        ? `${ltPctInt} % · ${volStr}`
        : `${ltSen.status}${ltSen.maSignal !== null ? ` · ${ltSen.maSignal.toFixed(1)} mA` : ""}`;

    dom.paramMaxCap.textContent =
      badHw || !hyd.hasCapL || hyd.maxCapL === null
        ? "BAD (NO DATA)"
        : `${Math.round(hyd.maxCapL).toLocaleString("en-US")} L`;
    dom.paramMaxLevel.textContent =
      badHw || !hyd.hasMaxM || maxM === null
        ? "NO MAX / GEO TAG"
        : `${maxM.toFixed(1)} m · Ø ${diamStr !== null ? `${diamStr} m` : "BAD"}`;

    dom.paramInlet.textContent = inletStr;
    dom.paramInlet.className = `param-value${paramQualityClass(ft1Sen)}`;
    dom.paramInletSub.textContent = !ft1Valid
      ? badHw
        ? `PLC ${commState} · Quality BAD`
        : ft1Sen.status
      : ft1Sen.faultMode !== "NORMAL"
        ? `${ft1Sen.status}${ft1Sen.totalizerL !== null ? ` · Σ ${ft1Sen.totalizerL.toFixed(0)} L` : ""}`
        : plcState.DB1_Valve.InletIsoOpen
          ? `${ft1Sen.totalizerL !== null ? `Σ ${ft1Sen.totalizerL.toFixed(1)} L · ` : ""}${inletVelMs.toFixed(2)} m/s`
          : `HV-100 ISOLATED${ft1Sen.totalizerL !== null ? ` · Σ ${ft1Sen.totalizerL.toFixed(0)} L` : ""}`;

    dom.paramOutlet.textContent = outletStr;
    dom.paramOutlet.className = `param-value${paramQualityClass(ft2Sen)}`;
    dom.paramOutletSub.textContent = !ft2Valid
      ? badHw
        ? `PLC ${commState} · Quality BAD`
        : ft2Sen.status
      : ft2Sen.faultMode !== "NORMAL"
        ? `${ft2Sen.status}${ft2Sen.totalizerL !== null ? ` · Σ ${ft2Sen.totalizerL.toFixed(0)} L` : ""}`
        : plcState.DB1_Valve.OutletIsoOpen
          ? plcState.DB1_Valve.DrainOpen
            ? `${ft2Sen.totalizerL !== null ? `Σ ${ft2Sen.totalizerL.toFixed(1)} L · ` : ""}DV ${Math.round(sim.curDrainFlow)} L/m`
            : `${ft2Sen.totalizerL !== null ? `Σ ${ft2Sen.totalizerL.toFixed(1)} L · ` : ""}${outletVelMs.toFixed(2)} m/s`
          : `HV-102 ISOLATED${ft2Sen.totalizerL !== null ? ` · Σ ${ft2Sen.totalizerL.toFixed(0)} L` : ""}`;

    const ptWorstQual =
      badHw ||
      pt1Sen.quality === "BAD" ||
      pt2Sen.quality === "BAD" ||
      pt3Sen.quality === "BAD"
        ? "BAD"
        : pt1Sen.quality === "UNCERTAIN" ||
            pt2Sen.quality === "UNCERTAIN" ||
            pt3Sen.quality === "UNCERTAIN"
          ? "UNCERTAIN"
          : "GOOD";
    dom.paramPressure.textContent = pressStr;
    dom.paramPressure.className = `param-value${
      ptWorstQual === "BAD"
        ? " fault"
        : ptWorstQual === "UNCERTAIN"
          ? " uncertain"
          : ""
    }`;
    const pt1Txt = pt1Sen.scadaValue !== null ? pt1Sen.scadaValue.toFixed(2) : "BAD";
    const pt3Txt = pt3Sen.scadaValue !== null ? pt3Sen.scadaValue.toFixed(2) : "BAD";
    dom.paramHydro.textContent = badHw
      ? `PLC ${commState} · No Pressure Feedback`
      : `PT1 ${pt1Txt} · Dyn ${pumpDischargeDynamicBar.toFixed(3)} · PT3 ${pt3Txt} bar`;

    const pumpTelemetryOk =
      !badHw &&
      hyd.hasSpeedRpm &&
      effPct !== null &&
      headM !== null &&
      shaftPowerKw !== null;
    dom.paramPumpEff.textContent = !pumpTelemetryOk
      ? "BAD (NO DATA)"
      : `${effPct.toFixed(0)} % eff · ${headM.toFixed(1)} m`;
    dom.paramPumpSub.textContent = badHw
      ? `PLC ${commState} · Quality BAD`
      : !hyd.hasSpeedRpm || speedRpm === null
        ? "Missing Speed_rpm / RatedSpeed_rpm"
        : `${operatingState} · ${speedRpm.toLocaleString("en-US")} RPM · ${shaftPowerKw !== null ? `${shaftPowerKw.toFixed(2)} kW` : "kW BAD"}`;

    dom.paramTemp.textContent = tempStr;
    dom.paramTemp.className = `param-value${paramQualityClass(ttSen)}`;
    const netHeatVal = thermal.netHeatKw;
    const netSign = netHeatVal !== null && netHeatVal >= 0 ? "+" : "";
    dom.paramDensity.textContent = !ttValid
      ? badHw
        ? `PLC ${commState} · Quality BAD`
        : ttSen.status
      : ttSen.faultMode !== "NORMAL"
        ? `${ttSen.status}${ttSen.maSignal !== null ? ` · ${ttSen.maSignal.toFixed(1)} mA` : ""}`
        : realMode
          ? `ρ ${rho !== null ? rho.toFixed(1) : "---"} kg/m³`
          : `ρ ${(rho ?? 0).toFixed(1)} · Amb ${(thermal.ambientTempC ?? 0).toFixed(0)}° · ${netSign}${(netHeatVal ?? 0).toFixed(2)} kW`;

    const stateClassMap: Record<string, string> = {
      RUNNING: "",
      STARTING: "starting",
      STOPPING: "stopping",
      OFF: "off",
      FAULT: "fault",
    };
    const stCls = badHw ? "fault" : stateClassMap[operatingState] ?? "off";
    dom.leftPumpDot.className = `status-dot-sm ${stCls}`;
    dom.leftPumpText.className = `pump-status-text ${stCls}`;
    dom.leftPumpText.textContent = badHw ? commState : operatingState;
    dom.leftPumpRpm.textContent = badHw
      ? "Quality BAD"
      : !hyd.hasSpeedRpm || speedRpm === null
        ? "RPM BAD"
        : `${speedRpm.toLocaleString("en-US")} RPM · ${headM !== null ? `${headM.toFixed(1)} m` : "Head BAD"}`;

    const eStopActive = Boolean(plcState.DB1_System.EmergencyStop);
    const highLevel = Boolean(plcState.DB1_Alarms.HighLevel);
    const lowLevel = Boolean(plcState.DB1_Alarms.LowLevel);
    const lshTripped = Boolean(plcState.DB1_Alarms.HighSwitch_LSH);
    const lslTripped = Boolean(plcState.DB1_Alarms.LowSwitch_LSL);
    const dryRun = Boolean(plcState.DB1_Alarms.DryRun);
    const overPress = Boolean(plcState.DB1_Alarms.OverPressure);
    const deadHead = Boolean(plcState.DB1_Alarms.DeadHead);
    const valveFault = Boolean(plcState.DB1_Alarms.ValveFault);
    const sensorFault = Boolean(plcState.DB1_Alarms.SensorFault);
    const sensorBad = sensorsSummary.badCount > 0;
    const missingCore =
      hwConnected && Boolean(hyd.missingCoreTags && hyd.missingCoreTags.length > 0);
    const inletShut =
      valvesList.hv100.actualPct <= 0.1 || valvesList.fcv101.actualPct <= 0.1;
    const outletClosed =
      valvesList.hv102.actualPct <= 0.1 || valvesList.fcv102.actualPct <= 0.1;
    const pctLabel = ltPctInt !== null ? `${ltPctInt}%` : "BAD";
    const lvlLabel =
      hyd.hasLevel && levelM !== null ? `${levelM.toFixed(2)} m` : "BAD";

    if (badHw) {
      dom.alarmText.textContent = gwDiag.lastErrorMessage
        ? `PLC ${commState}: ${gwDiag.lastErrorMessage}`
        : `PLC ${commState} — Quality BAD (hardware offline)`;
      dom.alarmText.className = "alarm-msg fault";
      dom.alarmBadgeSvg.innerHTML = SVG_FAULT;
      dom.sysPumpDot.className = "status-dot-sm fault";
      dom.sysPumpState.className = "sys-state fault";
      dom.sysPumpState.textContent = "PLC Offline";
    } else if (eStopActive) {
      dom.alarmText.textContent =
        "EMERGENCY STOP ACTIVE — Pump & actuators interlocked";
      dom.alarmText.className = "alarm-msg fault";
      dom.alarmBadgeSvg.innerHTML = SVG_FAULT;
      dom.sysPumpDot.className = "status-dot-sm fault";
      dom.sysPumpState.className = "sys-state fault";
      dom.sysPumpState.textContent = "E-STOP";
    } else if (operatingState === "FAULT" || dryRun || overPress || valveFault) {
      if (valveFault && operatingState !== "FAULT") {
        const faultedTags =
          hydraulicEngine.state.valves.faultedTags.join(", ") || "VALVE";
        dom.alarmText.textContent = `Valve actuator fault — ${faultedTags} jammed`;
        dom.alarmText.className = "alarm-msg fault";
        dom.alarmBadgeSvg.innerHTML = SVG_FAULT;
        dom.sysPumpDot.className = "status-dot-sm";
        dom.sysPumpState.className = "sys-state";
        dom.sysPumpState.textContent =
          operatingState === "RUNNING" ? "Running" : operatingState;
      } else {
        if (overPress || faultReason === "OVERPRESSURE") {
          const maxP =
            typeof plcState.DB1_Pump.MaxPressure_bar === "number"
              ? plcState.DB1_Pump.MaxPressure_bar.toFixed(1)
              : "---";
          dom.alarmText.textContent = `Overpressure trip — PT-102 exceeded ${maxP} bar`;
          dom.sysPumpState.textContent = "OverPress";
        } else {
          const minS =
            typeof plcState.DB1_Pump.MinSuction_bar === "number"
              ? plcState.DB1_Pump.MinSuction_bar.toFixed(3)
              : "---";
          dom.alarmText.textContent = !plcState.DB1_Valve.SuctionIsoOpen
            ? "Low-suction interlock — HV-101 closed!"
            : `Low-suction trip — Suction < ${minS} bar`;
          dom.sysPumpState.textContent = "Dry Run";
        }
        dom.alarmText.className = "alarm-msg fault";
        dom.alarmBadgeSvg.innerHTML = SVG_FAULT;
        dom.sysPumpDot.className = "status-dot-sm fault";
        dom.sysPumpState.className = "sys-state fault";
      }
    } else if (sensorBad || missingCore) {
      const faultList = [
        ...new Set([
          ...sensorsSummary.faultedTags,
          ...(hyd.missingCoreTags || []),
        ]),
      ]
        .slice(0, 4)
        .join(", ");
      dom.alarmText.textContent = `Missing / BAD PLC telemetry — ${faultList}`;
      dom.alarmText.className = "alarm-msg fault";
      dom.alarmBadgeSvg.innerHTML = SVG_FAULT;
      dom.sysPumpDot.className =
        operatingState === "OFF" ? "status-dot-sm off" : "status-dot-sm";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent =
        operatingState === "RUNNING" ? "Running" : operatingState;
    } else if (operatingState === "OFF") {
      const inRnd = Math.round(sim.curInlet);
      if (sim.curOutlet > 0.5 && plcState.DB1_Valve.DrainOpen) {
        dom.alarmText.textContent = `Pump OFF · Inlet ${inRnd} · Gravity ${Math.round(sim.curOutlet)} · Drain ${Math.round(sim.curDrainFlow)} L/min`;
      } else if (sim.curOutlet > 0.5) {
        dom.alarmText.textContent = `Pump OFF — Inlet ${inRnd} L/min, Gravity outlet ${Math.round(sim.curOutlet)} L/min`;
      } else if (plcState.DB1_Valve.DrainOpen) {
        dom.alarmText.textContent = `Pump OFF · Inlet ${inRnd} · Drain ${Math.round(sim.curDrainFlow)} L/min`;
      } else if (inRnd > 0.5) {
        dom.alarmText.textContent = `Pump OFF — Tank filling at ${inRnd} L/min`;
      } else {
        dom.alarmText.textContent = "Pump OFF — Motor stopped at 0 RPM";
      }
      dom.alarmText.className = "alarm-msg fault";
      dom.alarmBadgeSvg.innerHTML = SVG_OFF;
      dom.sysPumpDot.className = "status-dot-sm off";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Off (0 RPM)";
    } else if (operatingState === "STOPPING") {
      const rpmTxt =
        hyd.hasSpeedRpm && speedRpm !== null
          ? speedRpm.toLocaleString("en-US")
          : "---";
      dom.alarmText.textContent = `Pump stopping — Rotor coasting down (${rpmTxt} RPM)`;
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm stopping";
      dom.sysPumpState.className = "sys-state warn";
      dom.sysPumpState.textContent = "Stopping";
    } else if (operatingState === "STARTING") {
      const rpmTxt =
        hyd.hasSpeedRpm && speedRpm !== null
          ? speedRpm.toLocaleString("en-US")
          : "---";
      dom.alarmText.textContent = `Pump starting — VFD ramping motor (${rpmTxt} RPM)`;
      dom.alarmText.className = "alarm-msg";
      dom.alarmBadgeSvg.innerHTML = SVG_START;
      dom.sysPumpDot.className = "status-dot-sm starting";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Starting";
    } else if (deadHead) {
      const barTxt =
        hyd.pumpPressBar !== null ? hyd.pumpPressBar.toFixed(1) : "BAD";
      dom.alarmText.textContent = `Pump dead-headed — PT-102 ${barTxt} bar, heating`;
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm warn";
      dom.sysPumpState.className = "sys-state warn";
      dom.sysPumpState.textContent = "Dead-Head";
    } else if (sensorFault) {
      const faultList = sensorsSummary.faultedTags.join(", ");
      dom.alarmText.textContent = `Instrument warning — ${faultList}`;
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Running";
    } else if (highLevel) {
      dom.alarmText.textContent = `High level warning (${lvlLabel} / ${pctLabel})`;
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Running";
    } else if (lowLevel) {
      dom.alarmText.textContent = `Low level warning (${lvlLabel} / ${pctLabel})`;
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm warn";
      dom.sysPumpState.className = "sys-state warn";
      dom.sysPumpState.textContent = "Low Suction";
    } else if (valvesList.hv100.actualPct <= 0.1) {
      dom.alarmText.textContent =
        "Inlet isolation valve HV-100 closed — Supply 0 L/min";
      dom.alarmText.className = "alarm-msg warn";
      dom.alarmBadgeSvg.innerHTML = SVG_WARN;
      dom.sysPumpDot.className = "status-dot-sm";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Running";
    } else {
      dom.alarmText.textContent = plcState.DB1_Valve.DrainOpen
        ? `Drain valve DV-101 open (${Math.round(sim.curDrainFlow)} L/min)`
        : "No active alarms";
      dom.alarmText.className = `alarm-msg ${plcState.DB1_Valve.DrainOpen ? "warn" : ""}`;
      dom.alarmBadgeSvg.innerHTML = plcState.DB1_Valve.DrainOpen
        ? SVG_WARN
        : SVG_NORMAL;
      dom.sysPumpDot.className = "status-dot-sm";
      dom.sysPumpState.className = "sys-state";
      dom.sysPumpState.textContent = "Running";
    }

    if (!realMode) {
      dom.plcDot.className = eStopActive ? "plc-dot fault" : "plc-dot sim";
      dom.plcLabel.className = eStopActive
        ? "plc-status-label fault"
        : "plc-status-label sim";
      dom.plcLabel.textContent = eStopActive
        ? "Simulation · E-STOP ACTIVE"
        : "Simulation Mode · PLC Offline";
      dom.plcIp.textContent = `Target ${epLabel} · Disconnected`;
    } else if (!hwConnected) {
      const isTrying =
        commState === "RECONNECTING" || commState === "CONNECTING";
      dom.plcDot.className = isTrying ? "plc-dot warn" : "plc-dot fault";
      dom.plcLabel.className = `plc-status-label ${isTrying ? "warn" : "fault"}`;
      dom.plcLabel.textContent =
        commState === "RECONNECTING"
          ? "PLC Reconnecting..."
          : commState === "CONNECTING"
            ? "PLC Connecting..."
            : commState === "COMM_FAULT"
              ? "PLC COMM FAULT · Quality BAD"
              : "Real PLC · Disconnected";
      dom.plcIp.textContent = gwDiag.lastErrorCode
        ? `${epLabel} · ${gwDiag.lastErrorCode}`
        : `${epLabel} · Quality BAD`;
    } else if (eStopActive || operatingState === "FAULT" || dryRun || overPress || valveFault) {
      dom.plcDot.className = "plc-dot fault";
      dom.plcLabel.className = "plc-status-label fault";
      dom.plcLabel.textContent = eStopActive
        ? "PLC Connected · E-STOP ACTIVE"
        : "PLC Connected · Process Fault";
      dom.plcIp.textContent = `${epLabel} · RTT ${gwDiag.rttMs ?? "—"} ms`;
    } else if (missingCore || sensorBad) {
      dom.plcDot.className = "plc-dot warn";
      dom.plcLabel.className = "plc-status-label warn";
      dom.plcLabel.textContent = "PLC Connected · Tag Quality BAD";
      dom.plcIp.textContent = `${epLabel} · ${hyd.missingCoreTags.length} Missing`;
    } else if (deadHead || sensorFault || highLevel || lowLevel) {
      dom.plcDot.className = "plc-dot warn";
      dom.plcLabel.className = "plc-status-label warn";
      dom.plcLabel.textContent = "PLC Connected · Process Warning";
      dom.plcIp.textContent = `${epLabel} · RTT ${gwDiag.rttMs ?? "—"} ms`;
    } else {
      dom.plcDot.className = "plc-dot";
      dom.plcLabel.className = "plc-status-label";
      dom.plcLabel.textContent = `PLC Connected · ${gwCfg.protocol === "OPC_UA" ? "OPC UA Live" : "S7 DB1 Live"}`;
      dom.plcIp.textContent = `${epLabel} · RTT ${gwDiag.rttMs ?? "—"} ms`;
    }

    if (valvesList.fcv101.fault || valvesList.hv100.fault) {
      dom.sysInletDot.className = "status-dot-sm fault";
      dom.sysInletState.className = "sys-state fault";
      dom.sysInletState.textContent = badHw ? "BAD" : "FAULT";
    } else if (eStopActive || inletShut) {
      dom.sysInletDot.className = "status-dot-sm stopped";
      dom.sysInletState.className = "sys-state fault";
      dom.sysInletState.textContent = eStopActive
        ? "E-STOP"
        : valvesList.hv100.actualPct <= 0.1
          ? "HV-100 Shut"
          : "Closed";
    } else if (
      valvesList.fcv101.state === "OPENING" ||
      valvesList.fcv101.state === "CLOSING"
    ) {
      dom.sysInletDot.className = "status-dot-sm starting";
      dom.sysInletState.className = "sys-state warn";
      dom.sysInletState.textContent = `${valvesList.fcv101.state} ${Math.round(valvesList.fcv101.actualPct)}%`;
    } else if (highLevel) {
      dom.sysInletDot.className = "status-dot-sm warn";
      dom.sysInletState.className = "sys-state warn";
      dom.sysInletState.textContent = "High Level";
    } else {
      dom.sysInletDot.className = "status-dot-sm";
      dom.sysInletState.className = "sys-state";
      dom.sysInletState.textContent = `${valvesList.fcv101.state === "OPEN" ? "Open" : "Partial"} ${Math.round(valvesList.fcv101.actualPct)}%`;
    }

    if (valvesList.fcv102.fault || valvesList.hv102.fault) {
      dom.sysOutletDot.className = "status-dot-sm fault";
      dom.sysOutletState.className = "sys-state fault";
      dom.sysOutletState.textContent = badHw ? "BAD" : "FAULT";
    } else if (outletClosed) {
      dom.sysOutletDot.className = "status-dot-sm stopped";
      dom.sysOutletState.className = "sys-state fault";
      dom.sysOutletState.textContent =
        valvesList.hv102.actualPct <= 0.1 ? "HV-102 Shut" : "Closed";
    } else if (
      valvesList.fcv102.state === "OPENING" ||
      valvesList.fcv102.state === "CLOSING"
    ) {
      dom.sysOutletDot.className = "status-dot-sm starting";
      dom.sysOutletState.className = "sys-state warn";
      dom.sysOutletState.textContent = `${valvesList.fcv102.state} ${Math.round(valvesList.fcv102.actualPct)}%`;
    } else if (operatingState !== "RUNNING" && operatingState !== "STARTING") {
      if (sim.curOutlet > 0.5) {
        dom.sysOutletDot.className = "status-dot-sm warn";
        dom.sysOutletState.className = "sys-state warn";
        dom.sysOutletState.textContent = `Gravity ${Math.round(valvesList.fcv102.actualPct)}%`;
      } else {
        dom.sysOutletDot.className = "status-dot-sm stopped";
        dom.sysOutletState.className = "sys-state fault";
        dom.sysOutletState.textContent =
          valvesList.hv101.actualPct <= 0.1 ? "HV-101 Shut" : "No Flow";
      }
    } else {
      dom.sysOutletDot.className = "status-dot-sm";
      dom.sysOutletState.className = "sys-state";
      dom.sysOutletState.textContent = `${valvesList.fcv102.state === "OPEN" ? "Open" : "Partial"} ${Math.round(valvesList.fcv102.actualPct)}%`;
    }

    if (badHw) {
      dom.sysSwitchDot.className = "status-dot-sm fault";
      dom.sysSwitchState.className = "sys-state fault";
      dom.sysSwitchState.textContent = "BAD";
    } else if (lshTripped) {
      dom.sysSwitchDot.className = "status-dot-sm warn";
      dom.sysSwitchState.className = "sys-state warn";
      dom.sysSwitchState.textContent = "LSH-101 Trip";
    } else if (lslTripped) {
      dom.sysSwitchDot.className = "status-dot-sm warn";
      dom.sysSwitchState.className = "sys-state warn";
      dom.sysSwitchState.textContent = "LSL-101 Trip";
    } else {
      dom.sysSwitchDot.className = "status-dot-sm";
      dom.sysSwitchState.className = "sys-state";
      dom.sysSwitchState.textContent = "Normal";
    }

    if (sensorBad) {
      dom.sysSensorDot.className = "status-dot-sm fault";
      dom.sysSensorState.className = "sys-state fault";
      dom.sysSensorState.textContent = `${sensorsSummary.badCount} BAD`;
    } else if (sensorsSummary.uncertainCount > 0) {
      dom.sysSensorDot.className = "status-dot-sm warn";
      dom.sysSensorState.className = "sys-state warn";
      dom.sysSensorState.textContent = `${sensorsSummary.uncertainCount} UNCERTAIN`;
    } else {
      dom.sysSensorDot.className = "status-dot-sm";
      dom.sysSensorState.className = "sys-state";
      dom.sysSensorState.textContent = "7/7 GOOD";
    }

    const nowDate = new Date();
    const hh = String(nowDate.getHours()).padStart(2, "0");
    const mm = String(nowDate.getMinutes()).padStart(2, "0");
    const ss = String(nowDate.getSeconds()).padStart(2, "0");
    const dd = String(nowDate.getDate()).padStart(2, "0");
    const mo = String(nowDate.getMonth() + 1).padStart(2, "0");
    const yyyy = nowDate.getFullYear();
    dom.clockTime.textContent = `${hh}:${mm}:${ss}`;
    dom.clockDate.textContent = `${dd}/${mo}/${yyyy}`;

    if (!realMode) {
      const activeSpecs = historianClient.evaluateSimulationAlarms({
        valvesList,
        sensors,
        sensorsSummary,
        pumpPressBar: hyd.pumpPressBar,
        levelPct: hyd.levelPct,
        drainFlowLmin: sim.curDrainFlow,
      });
      const qWorst =
        sensorsSummary.badCount > 0
          ? "BAD"
          : sensorsSummary.uncertainCount > 0
            ? "UNCERTAIN"
            : "SIMULATED";
      plcGatewayClient.emitSimTelemetry({
        levelPct: plcState.DB1_Tank.WaterLevel_pct,
        levelM: plcState.DB1_Tank.WaterLevel_m,
        inletLmin: plcState.DB1_Flow.Inlet_Lmin,
        outletLmin: plcState.DB1_Flow.Outlet_Lmin,
        pressureBar: plcState.DB1_Flow.Pressure_bar,
        tempC: plcState.DB1_Flow.Temp_C,
        quality: qWorst,
        activeAlarms: activeSpecs,
      });
    }

    if (sim.bottomPanelsVisible) {
      drawTrendChart();
    }
    if (!realMode) {
      updateInstrumentationTraceUi();
    }
    if (dom.tiaDrawer.classList.contains("open")) {
      tiaDrawer.updateTiaTableValues();
    }
  }

  return { syncUiControls, updateInstrumentationTraceUi, updateHudTelemetry };
}
