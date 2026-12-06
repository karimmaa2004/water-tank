import { describe, expect, it } from "vitest";
import { HydraulicEngine } from "../../src/simulation/HydraulicEngine.ts";
import { valveFlowFraction } from "../../src/simulation/ValveModel.ts";

describe("HydraulicEngine & Simulation Submodules", () => {
  it("initializes with coherent default cylindrical tank & pipe geometry", () => {
    const eng = new HydraulicEngine();
    expect(eng.state.tank.maxLevelM).toBe(4.0);
    expect(eng.state.tank.maxCapacityL).toBe(4000);
    expect(eng.state.tank.levelM).toBeCloseTo(2.85, 2);
    expect(eng.state.tank.volumeL).toBeCloseTo(2850, 0);
    expect(eng.constants.pipes.suctionPipe.id).toBe("PIPE-SUC-101");
    expect(eng.state.pump.operatingState).toBe("RUNNING");
  });

  it("enforces mass balance dV/dt = Qin - (Qout + Qdrain) and cuts off inlet at maxLevelM", () => {
    const eng = new HydraulicEngine({
      initialLevelM: 2.0,
      inletOpeningPct: 100,
      outletOpen: false,
      recircOpeningPct: 0,
      pumpRunning: false,
    });
    const volBefore = eng.state.tank.volumeM3;
    expect(eng.state.flow.outletM3s).toBe(0);
    expect(eng.state.flow.inletLmin).toBeGreaterThan(0);

    eng.update(0.5, 10); // 5 process seconds
    expect(eng.state.tank.volumeM3).toBeGreaterThan(volBefore);

    // Fill to max capacity and verify backpressure cuts inlet flow to 0
    const fullEng = new HydraulicEngine({
      initialLevelM: 4.0,
      inletOpeningPct: 100,
      outletOpen: false,
      pumpRunning: false,
    });
    expect(fullEng.state.alarms.capacityReached).toBe(true);
    expect(fullEng.state.flow.inletLmin).toBe(0);
  });

  it("stops incoming flow when inlet valve is closed and stops outgoing flow when outlet valve is closed", () => {
    const eng = new HydraulicEngine({
      initialLevelM: 2.5,
      inletOpeningPct: 0,
      outletOpen: true,
      outletOpeningPct: 80,
      recircOpeningPct: 0,
    });
    expect(eng.state.flow.inletLmin).toBe(0);
    expect(eng.state.flow.outletLmin).toBeGreaterThan(0);

    eng.setValveTarget("fcv102", 0, true);
    eng.setValveTarget("fcv101", 80, true);
    eng.update(0.05, 1);
    expect(eng.state.flow.inletLmin).toBeGreaterThan(0);
    expect(eng.state.flow.outletLmin).toBe(0);
    expect(eng.state.pump.deadHead).toBe(true);
  });

  it("computes valve characteristics (linear, equal_percentage R=50, quick_opening) with strict 0%/100% bounds", () => {
    expect(valveFlowFraction(0, "linear")).toBe(0);
    expect(valveFlowFraction(1, "linear")).toBe(1);
    expect(valveFlowFraction(0.5, "linear")).toBeCloseTo(0.5, 5);

    expect(valveFlowFraction(0, "equal_percentage")).toBe(0);
    expect(valveFlowFraction(1, "equal_percentage")).toBe(1);
    expect(valveFlowFraction(0.5, "equal_percentage")).toBeCloseTo(
      (Math.pow(50, 0.5) - 1) / 49,
      5,
    );

    expect(valveFlowFraction(0, "quick_opening")).toBe(0);
    expect(valveFlowFraction(1, "quick_opening")).toBe(1);
    expect(valveFlowFraction(0.25, "quick_opening")).toBeCloseTo(0.5, 5);
  });

  it("ramps valve actuators through OPENING/CLOSING states and freezes on FAULT", () => {
    const eng = new HydraulicEngine({ inletOpeningPct: 20 });
    eng.setValveTarget("fcv101", 90, false);
    expect(eng.getValve("fcv101")?.state).toBe("OPENING");

    eng.update(0.2, 1);
    const midPct = eng.getValve("fcv101")?.actualPct ?? 0;
    expect(midPct).toBeGreaterThan(20);
    expect(midPct).toBeLessThan(90);

    eng.setValveFault("fcv101", true, "ACTUATOR_JAM");
    expect(eng.getValve("fcv101")?.state).toBe("FAULT");
    expect(eng.state.alarms.valveFault).toBe(true);
    eng.update(1.0, 1);
    expect(eng.getValve("fcv101")?.actualPct).toBeCloseTo(midPct, 5);
  });

  it("enforces centrifugal pump affinity laws (H ~ N^2, Q ~ N, P ~ N^3)", () => {
    const eng = new HydraulicEngine({
      initialLevelM: 2.8,
      outletOpeningPct: 100,
      recircOpeningPct: 0,
      speedSetpointPct: 100,
    });
    eng.update(0, 1);
    const head100 = eng.state.pump.headM;
    const flow100 = eng.state.flow.pumpTotalLmin;
    const pow100 = eng.state.pump.hydraulicPowerKw;

    eng.setSpeedSetpointPct(50);
    eng.update(0, 1);
    const head50 = eng.state.pump.headM;
    const flow50 = eng.state.flow.pumpTotalLmin;
    const pow50 = eng.state.pump.hydraulicPowerKw;

    expect(head50).toBeLessThan(head100 * 0.35);
    expect(flow50).toBeLessThan(flow100 * 0.6);
    expect(pow50).toBeLessThan(pow100 * 0.25);
  });

  it("trips pump on low suction (HV-101 closed), overpressure, and E-Stop", () => {
    const eng = new HydraulicEngine({ suctionIsoOpen: false, pumpRunning: true });
    expect(eng.state.pump.dryRunTripped).toBe(true);
    expect(eng.state.pump.operatingState).toBe("FAULT");

    const eng2 = new HydraulicEngine({
      suctionIsoOpen: true,
      pumpRunning: true,
      maxOperatingPressureBar: 1.5,
      shutoffHeadM: 25,
      ratedHeadM: 20,
      outletOpen: false,
      recircOpeningPct: 0,
    });
    eng2.update(0.1, 1);
    expect(eng2.state.pump.overPressureTripped).toBe(true);
    expect(eng2.state.alarms.overPressure).toBe(true);

    const eng3 = new HydraulicEngine({ pumpRunning: true, inletOpeningPct: 60, outletOpeningPct: 80 });
    eng3.setEmergencyStop(true);
    expect(eng3.state.system.emergencyStop).toBe(true);
    expect(eng3.state.pump.commandRun).toBe(false);
    expect(eng3.getValve("fcv101")?.targetPct).toBe(0);
    expect(eng3.getValve("fcv102")?.targetPct).toBe(0);
    expect(eng3.setPumpCommand(true)).toBe(false);
  });

  it("evaluates thermal energy balance ODE and fluid property response", () => {
    const eng = new HydraulicEngine({
      tempC: 20.0,
      ambientTempC: 20.0,
      inletOpeningPct: 0,
      outletOpen: false,
      recircOpeningPct: 0,
      pumpRunning: false,
      heaterPowerKw: 20.0,
      heatLossCoeffWm2K: 0,
    });
    const rhoCold = eng.state.fluid.densityKgm3;
    eng.update(5.0, 20); // 100 process seconds at 20 kW
    expect(eng.state.fluid.tempC).toBeGreaterThan(20.1);
    expect(eng.state.fluid.densityKgm3).toBeLessThan(rhoCold);
  });

  it("evaluates 4-20 mA transmitters, IW counts, calibration offset, totalizer, and all sensor faults", () => {
    const eng = new HydraulicEngine({ initialLevelM: 2.0, maxLevelM: 4.0 });
    const lt = eng.getSensor("lt101")!;
    expect(lt.maSignal).toBeCloseTo(12.0, 1);
    expect(lt.plcRawCounts).toBeGreaterThan(13750);
    expect(lt.plcRawCounts).toBeLessThan(13900);

    eng.setSensorConfig("lt101", { calibrationOffset: 0.5, noiseStd: 0 });
    expect(eng.getSensor("lt101")!.scadaValue).toBeCloseTo(2.5, 2);

    eng.setSensorFault("lt101", "DISCONNECTED");
    expect(eng.getSensor("lt101")!.quality).toBe("BAD");
    expect(eng.getSensor("lt101")!.maSignal).toBe(0);
    expect(eng.getSensor("lt101")!.plcRawCounts).toBe(-32768);

    eng.setSensorFault("lt101", "SIGNAL_FAILURE");
    expect(eng.getSensor("lt101")!.maSignal).toBe(3.2);
    expect(eng.getSensor("lt101")!.plcRawCounts).toBe(-32768);

    eng.setSensorFault("lt101", "OUT_OF_RANGE");
    expect(eng.getSensor("lt101")!.maSignal).toBe(22.5);
    expect(eng.getSensor("lt101")!.plcRawCounts).toBe(32767);

    eng.setSensorFault("lt101", "NORMAL");
    eng.setSensorFault("lt101", "FROZEN");
    const frozenBefore = eng.getSensor("lt101")!.scadaValue;
    eng.state.tank.volumeM3 = 3.5 * eng.state.tank.areaM2;
    eng.validatePhysicalLimits();
    eng._evaluateSensors(0.1, 0.1);
    expect(eng.getSensor("lt101")!.quality).toBe("UNCERTAIN");
    expect(eng.getSensor("lt101")!.scadaValue).toBeCloseTo(frozenBefore, 4);

    eng.setSensorFault("lt101", "CALIBRATION_ERROR");
    expect(eng.getSensor("lt101")!.quality).toBe("UNCERTAIN");

    eng.update(1.0, 10);
    expect(eng.getSensor("ft101")!.totalizerL).toBeGreaterThan(0);
    eng.resetTotalizer("ft101");
    expect(eng.getSensor("ft101")!.totalizerL).toBe(0);
  });
});
