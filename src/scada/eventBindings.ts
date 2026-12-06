import type { HistorianClient } from "../plc/historianClient.ts";
import type { PlcGatewayClient } from "../plc/plcGatewayClient.ts";
import type { PlcStateStore } from "../plc/plcStateStore.ts";
import { CAMERA_PRESETS, type CameraViewId } from "../shared/constants.ts";
import type { SensorFaultMode, SensorId } from "../shared/types/hydraulic.ts";
import type { HydraulicEngine } from "../simulation/HydraulicEngine.ts";
import type { CameraManager } from "../three/CameraManager.ts";
import type { ProjectedLabelsController } from "../three/ProjectedLabels.ts";
import type { Tank3DHandle } from "../three/Tank3D.ts";
import type { AudioEngine } from "./audioEngine.ts";
import type { ScadaDomRefs } from "./domRefs.ts";
import type { HudController } from "./hudController.ts";
import type { ScadaSimState, ViewportMode } from "./scadaState.ts";
import type { TiaDrawerController } from "./tiaDrawer.ts";

export interface ScadaEventBindingsDeps {
  dom: ScadaDomRefs;
  sim: ScadaSimState;
  hydraulicEngine: HydraulicEngine;
  plcStore: PlcStateStore;
  plcGatewayClient: PlcGatewayClient;
  historianClient: HistorianClient;
  tiaDrawer: TiaDrawerController;
  hudController: HudController;
  audio: AudioEngine;
  cameraManager: CameraManager;
  tank3d: Tank3DHandle;
  projectedLabels: ProjectedLabelsController;
  onStartLoop: () => void;
  onStopLoop: () => void;
}

export interface ScadaEventActions {
  setCameraView: (viewId: string) => void;
  setViewMode: (nextMode: ViewportMode | string) => void;
}

export function bindScadaEvents(deps: ScadaEventBindingsDeps): ScadaEventActions {
  const {
    dom,
    sim,
    hydraulicEngine,
    plcStore,
    plcGatewayClient,
    historianClient,
    tiaDrawer,
    hudController,
    audio,
    cameraManager,
    tank3d,
    projectedLabels,
    onStartLoop,
    onStopLoop,
  } = deps;
  const { plcState, getTiaTag, setTiaTag, simBenchAction, exportTiaMapping, recomputeDerivedTankTags } =
    plcStore;
  const { syncUiControls } = hudController;

  dom.btnStart.addEventListener("click", () => {
    if (plcGatewayClient.isRealPlcMode()) {
      dom.tiaFootStatus.textContent =
        "PLC-Master Mode (RO): START command executes exclusively in Siemens TIA Portal (DB1_Ctrl.StartCmd).";
      return;
    }
    setTiaTag("DB1_Pump.Running", true);
  });

  dom.btnStop.addEventListener("click", () => {
    if (plcGatewayClient.isRealPlcMode()) {
      dom.tiaFootStatus.textContent =
        "PLC-Master Mode (RO): STOP command executes exclusively in Siemens TIA Portal (DB1_Ctrl.StopCmd).";
      return;
    }
    setTiaTag("DB1_Pump.Running", false);
  });

  dom.btnReset.addEventListener("click", () => {
    if (plcGatewayClient.isRealPlcMode()) {
      dom.tiaFootStatus.textContent =
        "PLC-Master Mode (RO): RESET command executes exclusively in Siemens TIA Portal (DB1_Ctrl.ResetCmd).";
      return;
    }
    hydraulicEngine.reset();
    sim.inletSetpointLmin = 122;
    sim.curTempC = 22.5;
    sim.selectedSensorId = "lt101";
    plcState.DB1_System.CameraMode = "AUTO";
    sim.cameraView = "operator";
    sim.cameraTransitionActive = false;
    sim.cameraNeedsSync = true;
    tank3d.updateGaugeScaleTexture(4.0, 4000);
    recomputeDerivedTankTags();
    syncUiControls();
  });

  dom.btnEstop.addEventListener("click", async () => {
    if (plcGatewayClient.isRealPlcMode()) {
      dom.tiaFootStatus.textContent =
        "Hardware Emergency Stop (DB1_System.EmergencyStop) is read-only; SCADA cannot override physical safety loop.";
      return;
    }
    const nextEstop = !Boolean(plcState.DB1_System.EmergencyStop);
    const ok = await plcGatewayClient.openConfirmModal({
      title: nextEstop
        ? "Simulation E-Stop Interlock Test"
        : "Release Simulation E-Stop Test",
      sub: "SIMULATION TESTBENCH ONLY",
      body: nextEstop
        ? "Trips the local hydraulic simulation Emergency Stop interlock. In Real PLC mode, E-Stop is strictly a hardwired read-only input."
        : "Releases the local simulation Emergency Stop interlock test.",
      tag: "SIM_BENCH.EmergencyStop",
      value: String(nextEstop).toUpperCase(),
    });
    if (!ok) return;
    simBenchAction("estop", nextEstop);
  });

  function setCameraView(viewId: string): void {
    const key: CameraViewId =
      viewId in CAMERA_PRESETS ? (viewId as CameraViewId) : "operator";
    sim.cameraView = key;
    sim.cameraTransitionActive = key !== "orbit";
    if (plcState.DB1_System.CameraMode !== "MANUAL") {
      setTiaTag("DB1_System.CameraMode", "MANUAL");
    } else {
      syncUiControls();
    }
  }

  function setViewMode(nextMode: ViewportMode | string): void {
    const mode: ViewportMode = nextMode === "2D" ? "2D" : "3D";
    if (sim.viewMode === mode) {
      syncUiControls();
      return;
    }
    onStopLoop();
    sim.viewMode = mode;
    const is2d = mode === "2D";
    dom.glCanvas.style.display = is2d ? "none" : "block";
    dom.pidCanvas.style.display = is2d ? "block" : "none";
    dom.leaders.style.display = is2d ? "none" : "block";
    dom.tags.style.display = is2d ? "none" : "block";
    if (is2d) {
      projectedLabels.clear();
    }
    cameraManager.setEnabled(!is2d);
    if (!is2d) {
      cameraManager.resize(window.innerWidth, window.innerHeight);
    }
    syncUiControls();
    onStartLoop();
  }

  dom.viewModeBtn.addEventListener("click", () => {
    setViewMode(sim.viewMode === "2D" ? "3D" : "2D");
  });
  [dom.mode3dBtn, dom.rightMode3dBtn].forEach((b) =>
    b.addEventListener("click", () => setViewMode("3D")),
  );
  [dom.mode2dBtn, dom.rightMode2dBtn].forEach((b) =>
    b.addEventListener("click", () => setViewMode("2D")),
  );

  [dom.camManualBtn, dom.rightCamManualBtn].forEach((b) =>
    b.addEventListener("click", () => {
      if (sim.viewMode === "2D") setViewMode("3D");
      sim.cameraTransitionActive = false;
      setTiaTag("DB1_System.CameraMode", "MANUAL");
    }),
  );
  [dom.camAutoBtn, dom.rightCamAutoBtn].forEach((b) =>
    b.addEventListener("click", () => {
      if (sim.viewMode === "2D") setViewMode("3D");
      sim.cameraView = "operator";
      sim.cameraTransitionActive = false;
      setTiaTag("DB1_System.CameraMode", "AUTO");
    }),
  );
  dom.camViewBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (sim.viewMode === "2D") setViewMode("3D");
      setCameraView(btn.dataset.camView || "operator");
    });
  });

  // Bench inputs
  dom.leftLevelSlider.addEventListener("input", () => {
    simBenchAction("waterLevelM", Number(dom.leftLevelSlider.value));
  });
  dom.leftLevelNum.addEventListener("input", () => {
    const v = Number(dom.leftLevelNum.value);
    if (
      Number.isFinite(v) &&
      v >= 0 &&
      v <= (Number(plcState.DB1_Tank.MaxLevel_m) || 10)
    ) {
      simBenchAction("waterLevelM", v);
    }
  });
  dom.leftLevelNum.addEventListener("change", () => {
    simBenchAction("waterLevelM", Number(dom.leftLevelNum.value));
  });
  dom.rightLevelInput.addEventListener("input", () => {
    const v = Number(dom.rightLevelInput.value);
    if (
      Number.isFinite(v) &&
      v >= 0 &&
      v <= (Number(plcState.DB1_Tank.MaxLevel_m) || 10)
    ) {
      simBenchAction("waterLevelM", v);
    }
  });
  dom.rightLevelInput.addEventListener("change", () => {
    simBenchAction("waterLevelM", Number(dom.rightLevelInput.value));
  });

  dom.maxLevelInput.addEventListener("input", () => {
    const v = Number(dom.maxLevelInput.value);
    if (Number.isFinite(v) && v >= 1.0 && v <= 10.0) {
      setTiaTag("DB1_Tank.MaxLevel_m", v);
    }
  });
  dom.maxLevelInput.addEventListener("change", () => {
    setTiaTag("DB1_Tank.MaxLevel_m", Number(dom.maxLevelInput.value));
  });

  dom.maxCapacityInput.addEventListener("input", () => {
    const v = Number(dom.maxCapacityInput.value);
    if (Number.isFinite(v) && v >= 500 && v <= 32000) {
      setTiaTag("DB1_Tank.MaxCapacity_L", v);
    }
  });
  dom.maxCapacityInput.addEventListener("change", () => {
    setTiaTag("DB1_Tank.MaxCapacity_L", Number(dom.maxCapacityInput.value));
  });

  dom.rightCapInput.addEventListener("input", () => {
    const v = Number(dom.rightCapInput.value);
    if (Number.isFinite(v) && v >= 500 && v <= 32000) {
      setTiaTag("DB1_Tank.MaxCapacity_L", v);
    }
  });
  dom.rightCapInput.addEventListener("change", () => {
    setTiaTag("DB1_Tank.MaxCapacity_L", Number(dom.rightCapInput.value));
  });

  dom.leftInletSlider.addEventListener("input", () => {
    simBenchAction("inletFlowLmin", Number(dom.leftInletSlider.value));
  });
  dom.leftInletNum.addEventListener("input", () => {
    const v = Number(dom.leftInletNum.value);
    if (Number.isFinite(v) && v >= 0 && v <= 250) {
      simBenchAction("inletFlowLmin", v);
    }
  });
  dom.leftInletNum.addEventListener("change", () => {
    simBenchAction("inletFlowLmin", Number(dom.leftInletNum.value));
  });

  dom.leftOutletSlider.addEventListener("input", () => {
    setTiaTag("DB1_Valve.OutletOpening_pct", Number(dom.leftOutletSlider.value));
  });
  dom.leftValveBtn.addEventListener("click", () => {
    setTiaTag("DB1_Valve.OutletOpen", !plcState.DB1_Valve.OutletOpen);
  });
  dom.isoInletBtn.addEventListener("click", () => {
    setTiaTag("DB1_Valve.InletIsoOpen", !plcState.DB1_Valve.InletIsoOpen);
  });
  dom.isoSuctionBtn.addEventListener("click", () => {
    setTiaTag("DB1_Valve.SuctionIsoOpen", !plcState.DB1_Valve.SuctionIsoOpen);
  });
  dom.isoOutletBtn.addEventListener("click", () => {
    setTiaTag("DB1_Valve.OutletIsoOpen", !plcState.DB1_Valve.OutletIsoOpen);
  });
  dom.recircValveBtn.addEventListener("click", () => {
    const nextPct =
      hydraulicEngine.state.valves.list.hv103.targetPct > 0.5 ? 0 : 20;
    setTiaTag("DB1_Valve.RecircOpening_pct", nextPct);
  });
  dom.drainValveBtn.addEventListener("click", () => {
    setTiaTag("DB1_Valve.DrainOpen", !plcState.DB1_Valve.DrainOpen);
  });

  dom.pumpSpeedSlider.addEventListener("input", () => {
    setTiaTag("DB1_Pump.SpeedSetpoint_pct", Number(dom.pumpSpeedSlider.value));
  });
  dom.pumpSpeedNum.addEventListener("input", () => {
    const v = Number(dom.pumpSpeedNum.value);
    if (Number.isFinite(v) && v >= 20 && v <= 125) {
      setTiaTag("DB1_Pump.SpeedSetpoint_pct", v);
    }
  });
  dom.pumpSpeedNum.addEventListener("change", () => {
    setTiaTag("DB1_Pump.SpeedSetpoint_pct", Number(dom.pumpSpeedNum.value));
  });
  dom.pumpRatedPowerInput.addEventListener("change", () => {
    setTiaTag("DB1_Pump.RatedPower_kW", Number(dom.pumpRatedPowerInput.value));
  });
  dom.pumpRatedRpmInput.addEventListener("change", () => {
    setTiaTag("DB1_Pump.RatedSpeed_rpm", Number(dom.pumpRatedRpmInput.value));
  });
  dom.pumpMinSucInput.addEventListener("change", () => {
    setTiaTag("DB1_Pump.MinSuction_bar", Number(dom.pumpMinSucInput.value));
  });
  dom.pumpMaxPressInput.addEventListener("change", () => {
    setTiaTag("DB1_Pump.MaxPressure_bar", Number(dom.pumpMaxPressInput.value));
  });
  dom.inletCharSelect.addEventListener("change", () => {
    setTiaTag("DB1_Valve.InletChar", dom.inletCharSelect.value);
  });
  dom.inletCvInput.addEventListener("change", () => {
    setTiaTag("DB1_Valve.InletCv", Number(dom.inletCvInput.value));
  });
  dom.outletCharSelect.addEventListener("change", () => {
    setTiaTag("DB1_Valve.OutletChar", dom.outletCharSelect.value);
  });
  dom.outletCvInput.addEventListener("change", () => {
    setTiaTag("DB1_Valve.OutletCv", Number(dom.outletCvInput.value));
  });
  dom.recircPctInput.addEventListener("change", () => {
    setTiaTag("DB1_Valve.RecircOpening_pct", Number(dom.recircPctInput.value));
  });
  dom.valveFaultToggleBtn.addEventListener("click", () => {
    simBenchAction("valveFault", !hydraulicEngine.state.valves.anyFault);
  });

  dom.sensorSelect.addEventListener("change", () => {
    sim.selectedSensorId = dom.sensorSelect.value as SensorId;
    syncUiControls();
  });
  dom.sensorFaultSelect.addEventListener("change", () => {
    simBenchAction("sensorFault", {
      id: sim.selectedSensorId,
      mode: dom.sensorFaultSelect.value as SensorFaultMode,
    });
  });
  dom.sensorOffsetInput.addEventListener("change", () => {
    simBenchAction("sensorOffset", {
      id: sim.selectedSensorId,
      offset: Number(dom.sensorOffsetInput.value),
    });
  });
  dom.sensorNoiseInput.addEventListener("change", () => {
    simBenchAction("sensorNoise", {
      id: sim.selectedSensorId,
      noise: Number(dom.sensorNoiseInput.value),
    });
  });
  dom.resetTotalizerBtn.addEventListener("click", () => {
    if (plcGatewayClient.isRealPlcMode()) {
      setTiaTag("DB1_Sensors.FT101_TotalReset", true);
      setTiaTag("DB1_Sensors.FT102_TotalReset", true);
    } else {
      simBenchAction("resetTotalizers", true);
    }
  });
  dom.clearSensorFaultsBtn.addEventListener("click", () => {
    simBenchAction("clearSensorFaults", true);
  });
  dom.ambientTempInput.addEventListener("change", () => {
    setTiaTag("DB1_Thermal.Ambient_C", Number(dom.ambientTempInput.value));
  });
  dom.heatLossInput.addEventListener("change", () => {
    setTiaTag("DB1_Thermal.HeatLoss_Wm2K", Number(dom.heatLossInput.value));
  });
  dom.heaterPowerInput.addEventListener("change", () => {
    setTiaTag("DB1_Thermal.Heater_kW", Number(dom.heaterPowerInput.value));
  });

  dom.togFlowSim.addEventListener("click", () => {
    setTiaTag(
      "DB1_System.LiveFlowPhysics",
      !plcState.DB1_System.LiveFlowPhysics,
    );
  });
  dom.simSpeedBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = Number(btn.dataset.simSpeed);
      if (Number.isFinite(next) && next >= 1 && next <= 25) {
        sim.timeScale = next;
        syncUiControls();
      }
    });
  });
  dom.togLabels.addEventListener("click", () => {
    sim.fullLabels = !sim.fullLabels;
    syncUiControls();
  });
  dom.togAudio.addEventListener("click", () => {
    audio.init();
    sim.audioEnabled = !sim.audioEnabled;
    syncUiControls();
  });
  dom.togHud.addEventListener("click", () => {
    sim.hudVisible = false;
    syncUiControls();
  });
  dom.restoreHudBtn.addEventListener("click", () => {
    sim.hudVisible = true;
    syncUiControls();
  });
  dom.togLeftBarBtn.addEventListener("click", () => {
    sim.leftBarVisible = !sim.leftBarVisible;
    syncUiControls();
  });
  dom.togBottomPanelsBtn.addEventListener("click", () => {
    sim.bottomPanelsVisible = !sim.bottomPanelsVisible;
    syncUiControls();
  });

  dom.paramsToggleBtn.addEventListener("click", () => {
    const hidden = dom.rightColumn.style.display === "none";
    dom.rightColumn.style.display = hidden ? "" : "none";
    dom.paramsToggleBtn.classList.toggle("active", hidden);
  });

  dom.tiaMonitorBtn.addEventListener("click", () => tiaDrawer.toggleTiaDrawer());
  dom.leftTiaOpenBtn.addEventListener("click", () =>
    tiaDrawer.toggleTiaDrawer(true),
  );
  dom.rightTiaOpenBtn.addEventListener("click", () =>
    tiaDrawer.toggleTiaDrawer(true),
  );
  dom.closeTiaDrawerBtn.addEventListener("click", () =>
    tiaDrawer.toggleTiaDrawer(false),
  );

  dom.filterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      sim.activeTagFilter = tab.dataset.tagGroup || "ALL";
      dom.filterTabs.forEach((t) => t.classList.toggle("active", t === tab));
      tiaDrawer.buildTiaTable();
    });
  });

  dom.copyJsonBtn.addEventListener("click", async () => {
    const json = JSON.stringify(exportTiaMapping(), null, 2);
    try {
      await navigator.clipboard.writeText(json);
      dom.tiaFootStatus.textContent = "Copied DB1 JSON schema to clipboard";
    } catch {
      dom.tiaFootStatus.textContent =
        "JSON schema ready via window.exportTiaMapping()";
    }
    window.setTimeout(() => {
      syncUiControls();
    }, 2500);
  });

  dom.downloadJsonBtn.addEventListener("click", () => {
    const json = JSON.stringify(exportTiaMapping(), null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tia_portal_db1_water_tank.json";
    a.click();
    URL.revokeObjectURL(url);
    dom.tiaFootStatus.textContent = "Exported tia_portal_db1_water_tank.json";
    window.setTimeout(() => {
      syncUiControls();
    }, 2500);
  });

  dom.downloadMdBtn.addEventListener("click", async () => {
    try {
      const resp = await fetch("/api/plc/mapping?format=md");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const md = await resp.text();
      const blob = new Blob([md], { type: "text/markdown" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "PLC_TAG_MAPPING.md";
      a.click();
      URL.revokeObjectURL(url);
      dom.tiaFootStatus.textContent = "Exported PLC_TAG_MAPPING.md";
    } catch (err) {
      dom.tiaFootStatus.textContent = `Markdown export failed: ${
        err instanceof Error ? err.message : String(err)
      }`;
    }
    window.setTimeout(() => {
      syncUiControls();
    }, 2500);
  });

  dom.plcClusterBtn.addEventListener("click", () =>
    plcGatewayClient.openPlcModal(),
  );
  dom.plcClusterBtn.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      plcGatewayClient.openPlcModal();
    }
  });
  dom.plcLinkBtn.addEventListener("click", () => plcGatewayClient.openPlcModal());
  dom.closePlcModalBtn.addEventListener("click", () =>
    plcGatewayClient.closePlcModal(),
  );
  dom.plcModal.addEventListener("click", (e) => {
    if (e.target === dom.plcModal) plcGatewayClient.closePlcModal();
  });

  dom.plcAuthorizeBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.authorize();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "Authorization failed",
        "bad",
      );
    }
  });
  dom.plcRevokeBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.revoke();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "Revoke failed",
        "bad",
      );
    }
  });
  dom.plcApplyModeCfgBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.saveConfigAndMode();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "Configuration failed",
        "bad",
      );
    }
  });
  dom.plcConnectBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.connect();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "PLC connection failed",
        "bad",
      );
      await plcGatewayClient.fetchStatus();
    }
  });
  dom.plcDisconnectBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.disconnect();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "Disconnect failed",
        "bad",
      );
    }
  });
  dom.plcResetDiagBtn.addEventListener("click", async () => {
    try {
      await plcGatewayClient.resetDiagnostics();
    } catch (err) {
      plcGatewayClient.setBanner(
        (err instanceof Error ? err.message : null) || "Reset counters failed",
        "bad",
      );
    }
  });

  dom.confirmCmdCancelX.addEventListener("click", () =>
    plcGatewayClient.resolveConfirmModal(false),
  );
  dom.confirmCmdCancelBtn.addEventListener("click", () =>
    plcGatewayClient.resolveConfirmModal(false),
  );
  dom.confirmCmdAcceptBtn.addEventListener("click", () =>
    plcGatewayClient.resolveConfirmModal(true),
  );
  dom.confirmCmdModal.addEventListener("click", (e) => {
    if (e.target === dom.confirmCmdModal) {
      plcGatewayClient.resolveConfirmModal(false);
    }
  });

  dom.alarmQuickAckBtn.addEventListener("click", () => {
    historianClient.acknowledge("ALL").catch((err: Error) => {
      dom.alarmText.textContent = err.message || "Acknowledge failed";
      dom.alarmText.className = "alarm-msg fault";
    });
  });
  dom.alarmHistoryBtn.addEventListener("click", () =>
    historianClient.openAlarmModal(),
  );
  dom.closeAlarmModalBtn.addEventListener("click", () =>
    historianClient.closeAlarmModal(),
  );
  dom.alarmModal.addEventListener("click", (e) => {
    if (e.target === dom.alarmModal) historianClient.closeAlarmModal();
  });
  dom.alarmFilterTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      historianClient.alarmFilter = tab.dataset.alarmFilter || "ACTIVE";
      dom.alarmFilterTabs.forEach((t) =>
        t.classList.toggle("active", t === tab),
      );
      historianClient.renderAlarmModal();
    });
  });
  dom.alarmAckAllBtn.addEventListener("click", () => {
    historianClient.acknowledge("ALL").catch((err: Error) => {
      dom.alarmModalSub.textContent = err.message || "Acknowledge failed";
    });
  });
  dom.alarmClearHistoryBtn.addEventListener("click", () => {
    historianClient.clearResolvedLog().catch((err: Error) => {
      dom.alarmModalSub.textContent = err.message || "Clear history failed";
    });
  });

  dom.trendWindowBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      historianClient.setTrendWindow(Number(btn.dataset.trendWindow || 0));
    });
  });
  dom.trendExportCsvBtn.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = `/api/historian/export.csv?windowSec=${encodeURIComponent(String(historianClient.windowSec || 0))}`;
    a.download = "scada_trend_historian.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
  });

  window.addEventListener("resize", () => {
    cameraManager.resize(window.innerWidth, window.innerHeight);
  });

  dom.glCanvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    onStopLoop();
  });

  dom.glCanvas.addEventListener("webglcontextrestored", () => {
    onStartLoop();
  });

  return { setCameraView, setViewMode };
}
