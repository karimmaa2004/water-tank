import type {
  FlowState,
  FluidState,
  PipeNetworkCatalog,
  PipeSpec,
} from "../shared/types/hydraulic.ts";

export function createPipeNetworkCatalog(maxLevelM: number): PipeNetworkCatalog {
  return {
    suctionPipe: {
      id: "PIPE-SUC-101",
      material: "AISI 316L Stainless Steel (Sch 40S)",
      nominalSize: "DN65 (2.5 in)",
      diameterM: 0.065,
      lengthM: 1.6,
      roughnessM: 4.5e-5,
      kFittings: 2.8, // Tank nozzle + DN80->DN65 concentric reducer + flange gaskets + coupling
      fittings: ["Tank Nozzle", "Concentric Reducer DN80x65", "EPDM Flange Gaskets", "Grooved Coupling"],
    },
    dischargePipe: {
      id: "PIPE-DIS-102",
      material: "AISI 316L Stainless Steel (Sch 40S)",
      nominalSize: "DN50 (2 in)",
      diameterM: 0.050,
      lengthM: 4.2,
      roughnessM: 4.5e-5,
      kFittings: 5.2, // Pump reducer/expander + 4x 90° forged elbows + tee + coupling
      fittings: ["Pump Concentric Reducer DN40x50", "4x 90deg Elbows", "Header Tee", "Grooved Coupling"],
    },
    inletPipe: {
      id: "PIPE-IN-100",
      material: "AISI 316L Stainless Steel (Sch 40S)",
      nominalSize: "DN50 (2 in)",
      diameterM: 0.050,
      lengthM: 8.5,
      roughnessM: 4.5e-5,
      kFittings: 5.8, // 90° tank-entry elbow + flanged couplings + U-bolt span + nozzle collar
      dischargeElevationM: maxLevelM + 0.30,
      fittings: ["90deg Tank-Entry Elbow", "3x Bolted Flange Pairs + Gaskets", "Grooved Coupling", "Top Nozzle Collar"],
    },
    outletPipe: {
      id: "PIPE-OUT-102",
      material: "AISI 316L Stainless Steel (Sch 40S)",
      nominalSize: "DN50 (2 in)",
      diameterM: 0.050,
      lengthM: 6.7,
      roughnessM: 4.5e-5,
      kFittings: 4.4, // Outlet header flanges, coupling, FT-102 spool, exit header
      kPumpIdle: 18.0,
      headerBackpressureM: 1.6,
      fittings: ["Bolted Flange Pairs + Gaskets", "Grooved Coupling", "FT-102 Spool"],
    },
    recircPipe: {
      id: "PIPE-REC-103",
      material: "AISI 316L Stainless Steel (Sch 40S)",
      nominalSize: "DN40 (1.5 in)",
      diameterM: 0.040,
      lengthM: 4.1,
      roughnessM: 4.5e-5,
      kFittings: 4.8, // Tee + 2x 90° elbows + coupling + tank return nozzle
      fittings: ["Branch Tee", "2x 90deg Elbows", "Union Coupling", "Tank Return Flange"],
    },
    drainPipe: {
      id: "PIPE-DRN-101",
      material: "AISI 304 Stainless Steel (Sch 40S)",
      nominalSize: "DN20 (3/4 in)",
      diameterM: 0.020,
      lengthM: 1.2,
      roughnessM: 4.5e-5,
      kFittings: 3.2, // Tank bottom reducer tap + 90° elbow + discharge nozzle
      fittings: ["Tank Drain Reducer", "90deg Elbow", "Sump Discharge"],
    },
  };
}

export function darcyFrictionFactor(re: number, relRough: number): number {
  if (re < 1) return 0;
  if (re < 2300) return 64 / re;
  const term = relRough / 3.7 + 5.74 / Math.pow(re, 0.9);
  const invSqrtF = -2.0 * Math.log10(term);
  return 1 / (invSqrtF * invSqrtF);
}

export function calcPipeLossHead(
  flowM3s: number,
  pipe: PipeSpec,
  fluid: FluidState,
  g: number,
  extraK = 0,
): number {
  if (flowM3s <= 0) return 0;
  const area = Math.PI * (pipe.diameterM * 0.5) * (pipe.diameterM * 0.5);
  const vel = flowM3s / area;
  const re = (fluid.densityKgm3 * vel * pipe.diameterM) / fluid.dynamicViscosityPas;
  const f = darcyFrictionFactor(re, pipe.roughnessM / pipe.diameterM);
  const kTotal = f * (pipe.lengthM / pipe.diameterM) + (pipe.kFittings || 0) + extraK;
  return kTotal * ((vel * vel) / (2 * g));
}

export function updatePipeVelocities(flow: FlowState, pipes: PipeNetworkCatalog) {
  const aSuc = Math.PI * (pipes.suctionPipe.diameterM * 0.5) ** 2;
  const aDis = Math.PI * (pipes.dischargePipe.diameterM * 0.5) ** 2;
  const aIn = Math.PI * (pipes.inletPipe.diameterM * 0.5) ** 2;
  const aOut = Math.PI * (pipes.outletPipe.diameterM * 0.5) ** 2;
  const aRec = Math.PI * (pipes.recircPipe.diameterM * 0.5) ** 2;
  const aDrain = Math.PI * (pipes.drainPipe.diameterM * 0.5) ** 2;

  flow.suctionVelocityMs = flow.pumpTotalM3s / aSuc;
  flow.dischargeVelocityMs = flow.pumpTotalM3s / aDis;
  flow.inletVelocityMs = flow.inletM3s / aIn;
  flow.outletVelocityMs = flow.outletM3s / aOut;
  flow.recircVelocityMs = flow.recircM3s / aRec;
  flow.drainVelocityMs = flow.drainM3s / aDrain;

  return {
    suctionVelocityMs: flow.suctionVelocityMs,
    dischargeVelocityMs: flow.dischargeVelocityMs,
    inletVelocityMs: flow.inletVelocityMs,
    outletVelocityMs: flow.outletVelocityMs,
    recircVelocityMs: flow.recircVelocityMs,
    drainVelocityMs: flow.drainVelocityMs,
  };
}
