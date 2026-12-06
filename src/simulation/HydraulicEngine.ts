import { VALVE_CHARACTERISTICS } from "../shared/constants.ts";
import type {
  FluidState,
  HydraulicConstants,
  HydraulicEngineConfig,
  HydraulicState,
  PipeSpec,
  PressureState,
  SensorChannel,
  SensorFaultMode,
  SensorId,
  ValveCharacteristic,
  ValveId,
  ValveSpec,
} from "../shared/types/hydraulic.ts";
import { validatePhysicalLimits } from "./AlarmManager.ts";
import {
  calculateInletFlow as solveInletFlow,
  calculateOutletFlow as solveOutletFlow,
  calculatePressureAndPower,
  estimateInletFlowForPct as estimateInletPctFlow,
  solveFlowBisection,
  solveInletOpeningForFlow as solveInletOpening,
} from "./HydraulicSolver.ts";
import {
  calcPipeLossHead,
  createPipeNetworkCatalog,
  darcyFrictionFactor,
  updatePipeVelocities,
} from "./PipeModel.ts";
import {
  applyPumpCommand,
  applyPumpConfig,
  applySpeedSetpointPct,
  createInitialPumpState,
  createPumpConstants,
  evaluatePumpState,
  hasSuctionCondition,
} from "./PumpModel.ts";
import {
  applySensorConfig,
  applySensorFault,
  createSensorsMap,
  evaluateAllSensors,
  evaluateSingleSensor,
  nextSensorNoise,
  resetSensorTotalizer,
} from "./SensorSystem.ts";
import {
  calculateTankVolume as calcTankVol,
  calculateWaterLevel as calcTankLevel,
  createInitialTankState,
  updateTankCapacity,
  updateTankMaxLevel,
} from "./TankModel.ts";
import {
  applyThermalConfig,
  updateFluidProperties,
  updateThermalModel,
} from "./ThermalModel.ts";
import {
  calcValveLossHead,
  classifyValveState,
  createInitialValvesState,
  evaluateValveStates,
  valveFlowFraction,
} from "./ValveModel.ts";

export class HydraulicEngine {
  private _initialConfig: HydraulicEngineConfig;
  public state!: HydraulicState;
  public constants!: HydraulicConstants;

  constructor(config: HydraulicEngineConfig = {}) {
    this._initialConfig = config;
    this.initialize(config);
  }

  initialize(config: HydraulicEngineConfig = {}): HydraulicState {
    const cfg: HydraulicEngineConfig = { ...this._initialConfig, ...config };
    const tank = createInitialTankState(cfg);
    const pipes = createPipeNetworkCatalog(tank.maxLevelM);
    const pumpConst = createPumpConstants(cfg);

    this.constants = {
      g: 9.80665,
      pipes,
      suctionPipe: pipes.suctionPipe,
      dischargePipe: pipes.dischargePipe,
      inletPipe: pipes.inletPipe,
      outletPipe: pipes.outletPipe,
      recircPipe: pipes.recircPipe,
      drainPipe: pipes.drainPipe,
      pump: pumpConst,
      thermal: {
        specificHeatJkgK: 4184,
        deadHeadChurnKw: 1.8,
        defaultAmbientC: Number(cfg.ambientTempC ?? 20.0),
        defaultInletSupplyTempC: Number(cfg.inletSupplyTempC ?? 22.3),
        defaultHeatLossWm2K: Math.max(0, Number(cfg.heatLossCoeffWm2K ?? 18.0)),
        defaultHeaterPowerKw: Math.max(0, Number(cfg.heaterPowerKw ?? 0.0)),
      },
    };

    const valves = createInitialValvesState(cfg);
    const initSuctionBar = (cfg.suctionIsoOpen ?? true)
      ? (997.7 * 9.80665 * tank.initialLevelM) / 100000
      : 0;
    const initSuctionOk =
      (cfg.suctionIsoOpen ?? true) &&
      tank.initialLevelM > tank.minLevelM + 1e-4 &&
      initSuctionBar >= pumpConst.minSuctionPressureBar - 1e-6;

    const pump = createInitialPumpState(cfg, pumpConst, initSuctionOk);
    const sensors = createSensorsMap(cfg, tank.maxLevelM, tank.initialLevelM, initSuctionBar);

    this.state = {
      tank,
      valves,
      pump,
      flow: {
        inletM3s: 0,
        inletLmin: 0,
        outletM3s: 0,
        outletLmin: 0,
        recircM3s: 0,
        recircLmin: 0,
        pumpTotalM3s: 0,
        pumpTotalLmin: 0,
        drainM3s: 0,
        drainLmin: 0,
        netM3s: 0,
        suctionVelocityMs: 0,
        dischargeVelocityMs: 0,
        inletVelocityMs: 0,
        outletVelocityMs: 0,
        recircVelocityMs: 0,
        drainVelocityMs: 0,
      },
      pressure: {
        supplyBar: 2.0,
        inletPreValveBar: 1.95,
        inletNozzleBar: 0.42,
        hydroBar: 0,
        suctionStaticBar: 0,
        suctionDynamicBar: 0,
        suctionBar: 0,
        pumpDischargeStaticBar: 0,
        pumpDischargeDynamicBar: 0,
        pumpDischargeBar: 0,
        preValveOutletBar: 0,
        outletHeaderStaticBar: 0,
        outletHeaderDynamicBar: 0,
        outletHeaderBar: 0,
        suctionPipeLossBar: 0,
        dischargePipeLossBar: 0,
        inletPipeLossBar: 0,
        outletPipeLossBar: 0,
        recircPipeLossBar: 0,
      },
      fluid: {
        tempC: Number(cfg.tempC ?? 22.5),
        densityKgm3: 997.7,
        dynamicViscosityPas: 9.44e-4,
        kinematicViscosityM2s: 9.46e-7,
      },
      thermal: {
        ambientTempC: Number(cfg.ambientTempC ?? 20.0),
        inletSupplyTempC: Number(cfg.inletSupplyTempC ?? 22.3),
        heatLossCoeffWm2K: Math.max(0, Number(cfg.heatLossCoeffWm2K ?? 18.0)),
        heaterPowerKw: Math.max(0, Number(cfg.heaterPowerKw ?? 0.0)),
        tankWallAreaM2:
          2 * Math.PI * tank.radiusM * tank.heightM + 2 * Math.PI * tank.radiusM * tank.radiusM,
        pumpHeatKw: 0,
        inletAdvectKw: 0,
        ambientLossKw: 0,
        netHeatKw: 0,
        dTdtCPerMin: 0,
      },
      sensors,
      sensorsSummary: {
        anyFault: false,
        faultedTags: [],
        goodCount: 7,
        badCount: 0,
        uncertainCount: 0,
      },
      alarms: {
        highLevel: false,
        lowLevel: false,
        highSwitchLSH: false,
        lowSwitchLSL: false,
        dryRun: false,
        overPressure: false,
        deadHead: false,
        valveFault: false,
        sensorFault: false,
        sensorFaultTags: [],
        capacityReached: false,
        processFault: false,
      },
      physicsEnabled: cfg.physicsEnabled ?? true,
      system: {
        emergencyStop: false,
      },
      manualOverrides: {
        outletLmin: null,
        pressureBar: null,
        tempC: null,
      },
    };

    this._updateFluidProperties();
    this._evaluateValveStates(0);
    this._evaluatePumpState(0);
    this.calculateInletFlow();
    this.calculateOutletFlow();
    this.calculatePipeVelocity();
    this.calculatePressure();
    this._updateThermalModel(0);
    this._evaluatePumpState(0);
    this._evaluateSensors(0);
    this.validatePhysicalLimits();
    return this.state;
  }

  reset(): HydraulicState {
    return this.initialize({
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
      minSuctionPressureBar: 0.008,
      maxOperatingPressureBar: 3.5,
      tempC: 22.5,
      physicsEnabled: true,
    });
  }

  _valveFlowFraction(u: number, characteristic: ValveCharacteristic = "linear"): number {
    return valveFlowFraction(u, characteristic);
  }

  _classifyValveState(v: ValveSpec) {
    return classifyValveState(v);
  }

  _evaluateValveStates(dt = 0): void {
    evaluateValveStates(this.state.valves, dt);
  }

  getValve(id: ValveId | string): ValveSpec | null {
    return this.state.valves.list[id as ValveId] || null;
  }

  setValveTarget(id: ValveId | string, targetPct: number, immediate = false): boolean {
    const v = this.state.valves.list[id as ValveId];
    if (!v) return false;
    const clamped = Math.max(0, Math.min(100, Number(targetPct) || 0));
    v.targetPct = clamped;
    if (immediate && !v.fault) {
      v.actualPct = clamped;
    }
    this._evaluateValveStates(0);
    return true;
  }

  setValveConfig(
    id: ValveId | string,
    cfg: {
      characteristic?: ValveCharacteristic | string;
      cv?: number;
      strokeRatePctPerSec?: number;
    } = {},
  ): boolean {
    const v = this.state.valves.list[id as ValveId];
    if (!v) return false;
    if (
      cfg.characteristic &&
      VALVE_CHARACTERISTICS.includes(cfg.characteristic as ValveCharacteristic)
    ) {
      v.characteristic = cfg.characteristic as ValveCharacteristic;
    }
    if (Number.isFinite(cfg.cv)) {
      v.cv = Math.max(0.5, Math.min(300, Number(cfg.cv)));
      v.kv = v.cv * 0.865;
    }
    if (Number.isFinite(cfg.strokeRatePctPerSec)) {
      v.strokeRatePctPerSec = Math.max(10, Math.min(500, Number(cfg.strokeRatePctPerSec)));
    }
    this._evaluateValveStates(0);
    return true;
  }

  setValveFault(id: ValveId | string, fault: boolean, reason = "ACTUATOR_JAM"): boolean {
    const v = this.state.valves.list[id as ValveId];
    if (!v) return false;
    v.fault = Boolean(fault);
    v.faultReason = v.fault ? reason : null;
    this._evaluateValveStates(0);
    this.validatePhysicalLimits();
    return true;
  }

  _updateFluidProperties(): FluidState {
    updateFluidProperties(this.state.fluid);
    return this.state.fluid;
  }

  _hasSuctionCondition(): boolean {
    return hasSuctionCondition(this.state, this.constants);
  }

  _evaluatePumpState(dt = 0): void {
    evaluatePumpState(this.state, this.constants, dt);
  }

  setPumpCommand(run: boolean): boolean {
    return applyPumpCommand(this.state, this.constants, run);
  }

  setEmergencyStop(active: boolean): void {
    const tripped = Boolean(active);
    if (!this.state.system) this.state.system = { emergencyStop: false };
    this.state.system.emergencyStop = tripped;
    if (tripped) {
      this.state.pump.commandRun = false;
      this.setValveTarget("fcv101", 0);
      this.setValveTarget("fcv102", 0);
    }
    this._evaluateValveStates(0);
    this._evaluatePumpState(0);
    this.validatePhysicalLimits();
  }

  alarmReset(): void {
    const s = this.state;
    s.pump.overPressureTripped = false;
    s.pump.dryRunTripped = false;
    s.pump.faultActive = false;
    s.pump.faultReason = null;
    (Object.keys(s.valves?.list || {}) as ValveId[]).forEach((k) => {
      this.setValveFault(k, false);
    });
    (Object.keys(s.sensors || {}) as SensorId[]).forEach((id) => {
      this.setSensorFault(id, "NORMAL");
    });
    this._evaluateValveStates(0);
    this._evaluatePumpState(0);
    this._evaluateSensors(0);
    this.validatePhysicalLimits();
  }

  setSpeedSetpointPct(pct: number): void {
    applySpeedSetpointPct(this.state, this.constants, pct);
  }

  setPumpConfig(
    cfg: {
      motorRatedPowerKw?: number;
      motorRatedSpeedRpm?: number;
      pumpRatedSpeedRpm?: number;
      ratedHeadM?: number;
      shutoffHeadM?: number;
      peakEfficiencyPct?: number;
      minSuctionPressureBar?: number;
      maxOperatingPressureBar?: number;
    } = {},
  ): void {
    applyPumpConfig(this.state, this.constants, cfg);
  }

  _darcyFrictionFactor(re: number, relRough: number): number {
    return darcyFrictionFactor(re, relRough);
  }

  _calcPipeLossHead(flowM3s: number, pipe: PipeSpec, extraK = 0): number {
    return calcPipeLossHead(flowM3s, pipe, this.state.fluid, this.constants.g, extraK);
  }

  _calcValveLossHead(flowM3s: number, valve: ValveSpec): number {
    return calcValveLossHead(flowM3s, valve, this.state.fluid.densityKgm3, this.constants.g);
  }

  _solveFlowBisection(qMaxM3s: number, residualFn: (qM3s: number) => number): number {
    return solveFlowBisection(qMaxM3s, residualFn);
  }

  calculateTankVolume(levelM = this.state.tank.levelM): number {
    return calcTankVol(this.state.tank, levelM);
  }

  calculateWaterLevel(volumeM3 = this.state.tank.volumeM3): number {
    return calcTankLevel(this.state.tank, volumeM3);
  }

  setTankCapacity(nextCapL: number): void {
    updateTankCapacity(this.state.tank, nextCapL, this.state.thermal);
    this.validatePhysicalLimits();
  }

  setMaxLevel(nextMaxLevelM: number): void {
    updateTankMaxLevel(
      this.state.tank,
      nextMaxLevelM,
      this.state.sensors,
      this.state.thermal,
    );
    this.validatePhysicalLimits();
  }

  solveInletOpeningForFlow(targetLmin: number): number {
    return solveInletOpening(this.state, this.constants, targetLmin);
  }

  estimateInletFlowForPct(targetPct: number): number {
    return estimateInletPctFlow(this.state, this.constants, targetPct);
  }

  calculateInletFlow(): number {
    return solveInletFlow(this.state, this.constants);
  }

  calculateOutletFlow(): number {
    return solveOutletFlow(this.state, this.constants);
  }

  calculatePipeVelocity() {
    return updatePipeVelocities(this.state.flow, this.constants.pipes);
  }

  calculatePressure(): PressureState {
    return calculatePressureAndPower(this.state, this.constants);
  }

  _updateThermalModel(dt = 0) {
    return updateThermalModel(this.state, this.constants, dt);
  }

  setThermalConfig(
    cfg: {
      ambientTempC?: number;
      inletSupplyTempC?: number;
      heatLossCoeffWm2K?: number;
      heaterPowerKw?: number;
    } = {},
  ) {
    const th = applyThermalConfig(this.state, cfg);
    this._updateThermalModel(0);
    this._evaluateSensors(0);
    return th;
  }

  _nextSensorNoise(sensor: SensorChannel, dt: number): number {
    return nextSensorNoise(sensor, dt);
  }

  _evaluateSingleSensor(
    sensor: SensorChannel,
    physicalVal: number,
    dt = 0,
    totalizerDt = dt,
  ): void {
    evaluateSingleSensor(sensor, physicalVal, dt, totalizerDt);
  }

  _evaluateSensors(dt = 0, totalizerDt = dt): void {
    evaluateAllSensors(this.state, dt, totalizerDt);
  }

  getSensor(id: SensorId | string): SensorChannel | null {
    return this.state.sensors?.[id as SensorId] || null;
  }

  setSensorFault(id: SensorId | string, faultMode: SensorFaultMode | string = "NORMAL"): boolean {
    const ok = applySensorFault(this.state.sensors, id, faultMode);
    if (!ok) return false;
    this._evaluateSensors(0);
    this.validatePhysicalLimits();
    return true;
  }

  setSensorConfig(
    id: SensorId | string,
    cfg: {
      calibrationOffset?: number;
      noiseStd?: number;
      calErrorBias?: number;
    } = {},
  ): boolean {
    const ok = applySensorConfig(this.state.sensors, id, cfg);
    if (!ok) return false;
    this._evaluateSensors(0);
    return true;
  }

  resetTotalizer(id: SensorId | "ALL" | string = "ALL"): boolean {
    return resetSensorTotalizer(this.state.sensors, id);
  }

  validatePhysicalLimits(): void {
    validatePhysicalLimits(this.state);
  }

  update(deltaTime: number, timeScale = 1): HydraulicState {
    const dtTotal = Math.max(0, Math.min(10, Number(deltaTime) || 0));
    const scale = Math.max(1, Math.min(25, Number(timeScale) || 1));
    if (dtTotal === 0) {
      this._updateFluidProperties();
      this._evaluateValveStates(0);
      this._evaluatePumpState(0);
      this.calculateInletFlow();
      this.calculateOutletFlow();
      this.calculatePipeVelocity();
      this.calculatePressure();
      this._updateThermalModel(0);
      this._evaluateSensors(0, 0);
      this.validatePhysicalLimits();
      return this.state;
    }

    const dtScaledTotal = dtTotal * scale;
    const steps = Math.max(1, Math.ceil(dtScaledTotal / 0.08));
    const dtActuator = dtTotal / steps;
    const dtProcess = dtScaledTotal / steps;

    for (let i = 0; i < steps; i++) {
      const s = this.state;
      this._evaluateValveStates(dtActuator);
      this._evaluatePumpState(dtActuator);
      this._updateThermalModel(dtProcess);

      const qInM3s = this.calculateInletFlow();
      const qOutM3s = this.calculateOutletFlow();
      const qDrainM3s = s.flow.drainM3s;
      s.flow.netM3s = qInM3s - (qOutM3s + qDrainM3s);

      if (s.physicsEnabled) {
        // Recirculation returns directly into tank, so net mass balance = Qin - (Qout + Qdrain)
        s.tank.volumeM3 += s.flow.netM3s * dtProcess;
      }
      this.validatePhysicalLimits();
      this.calculatePipeVelocity();
      this.calculatePressure();
      this._evaluatePumpState(0);
      this._evaluateSensors(dtActuator, dtProcess);
      this.validatePhysicalLimits();
    }

    return this.state;
  }
}
