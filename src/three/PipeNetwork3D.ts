import * as THREE from "three";
import { addContactShadow, type MaterialRegistry } from "./materials.ts";
import type { SceneAnchors } from "./SceneManager.ts";
import {
  buildControlValve,
  buildIsolationValve,
  type ControlValveHandle,
  type IsolationValveHandle,
} from "./Valve3D.ts";
import {
  buildFlowMeter,
  buildPressureGauge,
  type FlowMeterHandle,
  type PressureGaugeHandle,
} from "./Instrument3D.ts";

export function addFlangePair(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  rotZ = Math.PI / 2,
  radius = 0.24
): THREE.Group {
  const fGroup = new THREE.Group();
  fGroup.position.copy(pos);
  fGroup.rotation.z = rotZ;

  const disc1 = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.052, 24), mats.matBrushedSteel);
  disc1.position.y = -0.036;
  const disc2 = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.052, 24), mats.matBrushedSteel);
  disc2.position.y = 0.036;
  const gasket = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 0.024, 24),
    mats.matGasketEPDM
  );
  fGroup.add(disc1, disc2, gasket);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), mats.matDarkSteel);
    b.position.set(Math.cos(a) * (radius - 0.042), 0, Math.sin(a) * (radius - 0.042));
    fGroup.add(b);
  }
  parent.add(fGroup);
  return fGroup;
}

export function addConcentricReducer(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  rFrom: number,
  rTo: number,
  length = 0.26,
  axis: "x" | "y" | "z" = "x"
): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(pos);
  if (axis === "x") g.rotation.z = Math.PI / 2;
  else if (axis === "z") g.rotation.x = Math.PI / 2;

  const cone = new THREE.Mesh(new THREE.CylinderGeometry(rTo, rFrom, length, 22), mats.matBrushedSteel);
  cone.castShadow = true;
  const collarA = new THREE.Mesh(
    new THREE.CylinderGeometry(rFrom * 1.12, rFrom * 1.12, 0.038, 22),
    mats.matDarkSteel
  );
  collarA.position.y = -length * 0.5;
  const collarB = new THREE.Mesh(
    new THREE.CylinderGeometry(rTo * 1.12, rTo * 1.12, 0.038, 22),
    mats.matDarkSteel
  );
  collarB.position.y = length * 0.5;
  g.add(cone, collarA, collarB);
  parent.add(g);
  return g;
}

export function addPipeCoupling(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  pipeR = 0.16,
  axis: "x" | "y" | "z" = "x"
): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(pos);
  if (axis === "x") g.rotation.z = Math.PI / 2;
  else if (axis === "z") g.rotation.x = Math.PI / 2;

  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(pipeR * 1.28, pipeR * 1.28, 0.15, 22),
    mats.matDarkSteel
  );
  const gasketLip = new THREE.Mesh(
    new THREE.CylinderGeometry(pipeR * 1.18, pipeR * 1.18, 0.175, 22),
    mats.matGasketEPDM
  );
  const lug1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, pipeR * 2.8), mats.matPipeClamp);
  const bolt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, pipeR * 2.95, 8),
    mats.matBrushedSteel
  );
  bolt.rotation.x = Math.PI / 2;
  g.add(gasketLip, sleeve, lug1, bolt);
  parent.add(g);
  return g;
}

export function addElbow90(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
  pipeR = 0.15,
  bendR = 0.28
): THREE.Group {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.set(rotX, rotY, rotZ);

  const bend = new THREE.Mesh(
    new THREE.TorusGeometry(bendR, pipeR * 1.06, 16, 18, Math.PI / 2),
    mats.matBrushedSteel
  );
  bend.castShadow = true;
  const weldA = new THREE.Mesh(
    new THREE.CylinderGeometry(pipeR * 1.14, pipeR * 1.14, 0.045, 20),
    mats.matDarkSteel
  );
  weldA.position.set(bendR, 0, 0);
  const weldB = new THREE.Mesh(
    new THREE.CylinderGeometry(pipeR * 1.14, pipeR * 1.14, 0.045, 20),
    mats.matDarkSteel
  );
  weldB.rotation.z = Math.PI / 2;
  weldB.position.set(0, bendR, 0);
  g.add(bend, weldA, weldB);
  parent.add(g);
  return g;
}

export function addPipeSupport(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pipePos: THREE.Vector3,
  floorY = 0.24,
  pipeR = 0.16,
  axis: "x" | "z" = "x"
): THREE.Group {
  const g = new THREE.Group();
  const spanH = Math.max(0.25, pipePos.y - floorY - pipeR * 0.8);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, spanH, 0.11), mats.matDarkSteel);
  post.position.set(pipePos.x, floorY + spanH * 0.5, pipePos.z);
  post.castShadow = true;
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.32), mats.matDarkSteel);
  base.position.set(pipePos.x, floorY + 0.03, pipePos.z);
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.07, 0.22), mats.matPipeClamp);
  saddle.position.set(pipePos.x, pipePos.y - pipeR * 0.95, pipePos.z);
  const uBolt = new THREE.Mesh(new THREE.TorusGeometry(pipeR * 1.1, 0.018, 8, 18), mats.matPipeClamp);
  uBolt.position.set(pipePos.x, pipePos.y, pipePos.z);
  if (axis === "x") uBolt.rotation.y = Math.PI / 2;
  g.add(post, base, saddle, uBolt);
  parent.add(g);
  return g;
}

export interface PipeNetworkHandles {
  hv100: IsolationValveHandle;
  ft101Ctrl: FlowMeterHandle;
  fcv101Ctrl: ControlValveHandle;
  hv102: IsolationValveHandle;
  fcv102Ctrl: ControlValveHandle;
  valveHandwheelGroup: THREE.Group | null;
  ft102Ctrl: FlowMeterHandle;
  pt103Gauge: PressureGaugeHandle;
  hv103: IsolationValveHandle;
  mccLampRunMat: THREE.MeshBasicMaterial;
  mccLampWarnMat: THREE.MeshBasicMaterial;
  mccLampFaultMat: THREE.MeshBasicMaterial;
  chevronInst: THREE.InstancedMesh;
  chevronInletCount: number;
  chevronOutletCount: number;
  chevronRecircCount: number;
}

export function buildPipeNetworkAndMcc(
  machineRoot: THREE.Group,
  mats: MaterialRegistry,
  anchors: SceneAnchors,
  tankX: number,
  levelZeroY: number,
  fullWaterHeight: number,
  motorX: number,
  baseZ: number
): PipeNetworkHandles {
  // Upper Inlet Piping Manifold (HV-100, FT-101, FCV-101)
  const inletPipeGroup = new THREE.Group();
  machineRoot.add(inletPipeGroup);

  const inletCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.45, 0.24, 0.08),
    new THREE.Vector3(-6.45, 4.76, 0.08),
    new THREE.Vector3(-6.32, 5.08, 0.08),
    new THREE.Vector3(-6.02, 5.18, 0.08),
    new THREE.Vector3(-1.35, 5.18, 0.08),
    new THREE.Vector3(-0.48, 5.14, 0.08),
    new THREE.Vector3(-0.22, 4.92, 0.08),
    new THREE.Vector3(tankX, 4.62, 0.08),
  ]);
  const inletPipeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(inletCurve, 48, 0.16, 20, false),
    mats.matBrushedSteel
  );
  inletPipeMesh.castShadow = true;
  inletPipeGroup.add(inletPipeMesh);

  const supplyPier = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.68), mats.matPadConcrete);
  supplyPier.position.set(-6.45, 0.12, 0.08);
  supplyPier.receiveShadow = true;
  addContactShadow(inletPipeGroup, mats.matContactShadow, -6.45, 0.003, 0.08, 0.92, 0.92, 0.38);
  const supplyFloorFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20),
    mats.matDarkSteel
  );
  supplyFloorFlange.position.set(-6.45, 0.265, 0.08);
  const supplyRiserCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.175, 0.022, 8, 20),
    mats.matPipeClamp
  );
  supplyRiserCollar.rotation.x = Math.PI / 2;
  supplyRiserCollar.position.set(-6.45, 2.55, 0.08);
  const supplyWallBrace = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.1, 0.12), mats.matGalvanized);
  supplyWallBrace.position.set(-6.05, 2.55, 0.08);
  inletPipeGroup.add(supplyPier, supplyFloorFlange, supplyRiserCollar, supplyWallBrace);

  const inletSupportPier = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 0.56), mats.matPadConcrete);
  inletSupportPier.position.set(-5.65, 0.12, 0.08);
  inletSupportPier.receiveShadow = true;
  addContactShadow(inletPipeGroup, mats.matContactShadow, -5.65, 0.003, 0.08, 0.78, 0.78, 0.35);
  inletPipeGroup.add(inletSupportPier);

  const hv100 = buildIsolationValve(
    inletPipeGroup,
    mats,
    new THREE.Vector3(-4.95, 5.18, 0.08),
    false,
    mats.matValveRed
  );
  const ft101Ctrl = buildFlowMeter(inletPipeGroup, mats, new THREE.Vector3(-3.45, 5.18, 0.08));
  const fcv101Ctrl = buildControlValve(
    inletPipeGroup,
    mats,
    new THREE.Vector3(-2.25, 5.18, 0.08),
    false
  );

  addElbow90(inletPipeGroup, mats, new THREE.Vector3(-6.03, 4.76, 0.08), 0, 0, Math.PI / 2, 0.16, 0.42);
  addPipeCoupling(inletPipeGroup, mats, new THREE.Vector3(-5.65, 5.18, 0.08), 0.16, "x");
  addFlangePair(inletPipeGroup, mats, new THREE.Vector3(-4.15, 5.18, 0.08), Math.PI / 2, 0.25);
  addFlangePair(inletPipeGroup, mats, new THREE.Vector3(-2.75, 5.18, 0.08), Math.PI / 2, 0.25);
  addFlangePair(inletPipeGroup, mats, new THREE.Vector3(-1.85, 5.18, 0.08), Math.PI / 2, 0.25);
  addElbow90(inletPipeGroup, mats, new THREE.Vector3(-0.62, 4.76, 0.08), 0, 0, 0, 0.16, 0.42);
  addPipeSupport(inletPipeGroup, mats, new THREE.Vector3(-5.65, 5.18, 0.08), 0.24, 0.16, "x");

  addFlangePair(inletPipeGroup, mats, new THREE.Vector3(tankX, 4.68, 0.08), 0, 0.29);

  const nozzleCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.28, 0.18, 24),
    mats.matDarkSteel
  );
  nozzleCollar.position.set(tankX, 4.56, 0.08);
  inletPipeGroup.add(nozzleCollar);

  const clampBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.24), mats.matDarkSteel);
  clampBracket.position.set(-1.35, 4.78, 0.08);
  clampBracket.castShadow = true;
  const clampFoot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.34), mats.matBrushedSteel);
  clampFoot.position.set(-1.35, 4.44, 0.08);
  inletPipeGroup.add(clampBracket, clampFoot);

  const clampCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.18, 20),
    mats.matPipeClamp
  );
  clampCollar.rotation.z = Math.PI / 2;
  clampCollar.position.set(-1.35, 5.18, 0.08);
  inletPipeGroup.add(clampCollar);

  anchors.inlet.position.set(-3.45, 5.55, 0.08);
  inletPipeGroup.add(anchors.inlet);

  // Electrical MCC / VFD & S7-1500 Control Cabinet + Galvanized Cable Tray & Conduits
  const mccGroup = new THREE.Group();
  mccGroup.position.set(-4.15, 0.24, -1.42);
  machineRoot.add(mccGroup);
  addContactShadow(mccGroup, mats.matContactShadow, 0, 0.003, 0, 1.38, 0.84, 0.36);

  const mccPlinth = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.58), mats.matDarkSteel);
  mccPlinth.position.y = 0.07;
  const mccBody = new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.74, 0.54), mats.matPowderCoat);
  mccBody.position.y = 1.01;
  mccBody.castShadow = true;
  mccBody.receiveShadow = true;
  const mccGasketFrame = new THREE.Mesh(new THREE.BoxGeometry(1.005, 1.585, 0.02), mats.matRubberSeal);
  mccGasketFrame.position.set(0, 1.02, 0.262);
  const mccDoor = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.56, 0.038), mats.matPowderCoat);
  mccDoor.position.set(0, 1.02, 0.278);
  const mccPlacard = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.09, 0.012), mats.matDarkSteel);
  mccPlacard.position.set(0, 1.72, 0.3);
  const mccScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.35),
    new THREE.MeshBasicMaterial({ map: mats.vfdScreenTex })
  );
  mccScreen.position.set(-0.1, 1.34, 0.3);
  const mccDiscPlate = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.02), mats.matSafetyYellow);
  mccDiscPlate.position.set(0.32, 1.34, 0.298);
  const mccDiscHandle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.05), mats.matValveRed);
  mccDiscHandle.position.set(0.32, 1.34, 0.32);

  const mccEstopCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.018, 16),
    mats.matSafetyYellow
  );
  mccEstopCollar.rotation.x = Math.PI / 2;
  mccEstopCollar.position.set(0.32, 1.02, 0.3);
  const mccEstopBtn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.036, 0.045, 16),
    mats.matValveRed
  );
  mccEstopBtn.rotation.x = Math.PI / 2;
  mccEstopBtn.position.set(0.32, 1.02, 0.325);

  const mccLampRunMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const mccLampWarnMat = new THREE.MeshBasicMaterial({ color: 0x3a3a22 });
  const mccLampFaultMat = new THREE.MeshBasicMaterial({ color: 0x3d1c1c });
  const mccLampRun = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mccLampRunMat);
  mccLampRun.position.set(-0.24, 1.02, 0.302);
  const mccLampWarn = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mccLampWarnMat);
  mccLampWarn.position.set(-0.08, 1.02, 0.302);
  const mccLampFault = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), mccLampFaultMat);
  mccLampFault.position.set(0.08, 1.02, 0.302);

  const mccLatch = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.03), mats.matDarkSteel);
  mccLatch.position.set(0.42, 0.96, 0.302);
  const mccTopHub = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.065, 0.08, 12),
    mats.matGalvanized
  );
  mccTopHub.position.set(0.24, 1.9, -0.14);
  mccGroup.add(
    mccPlinth,
    mccBody,
    mccGasketFrame,
    mccDoor,
    mccPlacard,
    mccScreen,
    mccDiscPlate,
    mccDiscHandle,
    mccEstopCollar,
    mccEstopBtn,
    mccLampRun,
    mccLampWarn,
    mccLampFault,
    mccLatch,
    mccTopHub
  );

  [0.48, 1.02, 1.56].forEach((hy) => {
    const hinge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.075, 10),
      mats.matDarkSteel
    );
    hinge.position.set(-0.495, hy, 0.285);
    mccGroup.add(hinge);
  });
  for (let lv = 0; lv < 5; lv++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 0.014), mats.matDarkSteel);
    louver.position.set(-0.18, 0.56 + lv * 0.048, 0.3);
    mccGroup.add(louver);
  }

  const trayGroup = new THREE.Group();
  machineRoot.add(trayGroup);
  const TRAY_Y = 1.88;
  const TRAY_Z = -1.92;
  const trayBase = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.024, 0.24), mats.matGalvanized);
  trayBase.position.set(-0.1, TRAY_Y, TRAY_Z);
  trayBase.castShadow = true;
  const trayRailF = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.08, 0.018), mats.matGalvanized);
  trayRailF.position.set(-0.1, TRAY_Y + 0.036, TRAY_Z + 0.115);
  const trayRailB = trayRailF.clone();
  trayRailB.position.z = TRAY_Z - 0.115;
  trayGroup.add(trayBase, trayRailF, trayRailB);

  [-4.25, -1.65, 1.25, 4.05].forEach((tx) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, TRAY_Y - 0.24, 0.08), mats.matGalvanized);
    post.position.set(tx, 0.24 + (TRAY_Y - 0.24) * 0.5, TRAY_Z);
    post.castShadow = true;
    const postFoot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.04, 0.24), mats.matDarkSteel);
    postFoot.position.set(tx, 0.26, TRAY_Z);
    const cantilever = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.32), mats.matGalvanized);
    cantilever.position.set(tx, TRAY_Y - 0.04, TRAY_Z);
    addContactShadow(trayGroup, mats.matContactShadow, tx, 0.242, TRAY_Z, 0.42, 0.42, 0.28);
    trayGroup.add(post, postFoot, cantilever);
  });

  function addConduitRun(points: Array<[number, number, number]>, radius = 0.022): THREE.Mesh {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const mesh = new THREE.Mesh(
      new THREE.TubeGeometry(curve, Math.max(16, points.length * 8), radius, 8, false),
      mats.matGalvanized
    );
    mesh.castShadow = true;
    machineRoot.add(mesh);
    return mesh;
  }

  addConduitRun(
    [
      [-3.91, 2.14, -1.56],
      [-3.91, 2.18, -1.92],
      [-3.91, TRAY_Y + 0.02, -1.92],
    ],
    0.028
  );

  const motorConduitCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-4.15, 0.42, -1.14),
    new THREE.Vector3(-4.15, 0.32, -0.58),
    new THREE.Vector3(motorX, 0.32, -0.48),
    new THREE.Vector3(motorX, 1.37, -0.22),
    new THREE.Vector3(motorX, 1.37, baseZ - 0.19),
  ]);
  const motorConduit = new THREE.Mesh(
    new THREE.TubeGeometry(motorConduitCurve, 28, 0.032, 10, false),
    mats.matDarkSteel
  );
  machineRoot.add(motorConduit);

  addConduitRun(
    [
      [-3.45, TRAY_Y, TRAY_Z],
      [-3.45, 5.6, TRAY_Z],
      [-3.45, 5.6, -0.04],
    ],
    0.022
  );
  addConduitRun(
    [
      [-2.01, TRAY_Y, TRAY_Z],
      [-2.01, 5.74, TRAY_Z],
      [-2.01, 5.74, -0.02],
    ],
    0.022
  );
  addConduitRun(
    [
      [0.26, TRAY_Y, TRAY_Z],
      [0.26, 4.78, TRAY_Z],
      [0.26, 4.78, 0.56],
    ],
    0.022
  );
  addConduitRun(
    [
      [0.86, TRAY_Y, TRAY_Z],
      [0.86, levelZeroY + fullWaterHeight * 0.85, TRAY_Z],
      [0.86, levelZeroY + fullWaterHeight * 0.85, 1.06],
    ],
    0.018
  );
  addConduitRun(
    [
      [0.86, levelZeroY + fullWaterHeight * 0.85, 0.92],
      [0.86, levelZeroY + fullWaterHeight * 0.15, 0.92],
      [0.86, levelZeroY + fullWaterHeight * 0.15, 1.06],
    ],
    0.016
  );
  addConduitRun(
    [
      [2.79, TRAY_Y, TRAY_Z],
      [2.79, 3.21, TRAY_Z],
      [2.79, 3.21, -0.105],
    ],
    0.022
  );
  addConduitRun(
    [
      [3.92, TRAY_Y, TRAY_Z],
      [3.92, 3.07, TRAY_Z],
      [3.92, 3.07, -0.115],
    ],
    0.022
  );

  anchors.mcc.position.set(0, 1.92, 0.2);
  mccGroup.add(anchors.mcc);

  // Outlet Piping, Bypass Loop, Delivery Riser & FCV-102
  const outletPipeGroup = new THREE.Group();
  machineRoot.add(outletPipeGroup);

  const outletMain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 4.28, 22),
    mats.matBrushedSteel
  );
  outletMain.rotation.z = Math.PI / 2;
  outletMain.position.set(3.51, 2.65, 0);
  outletMain.castShadow = true;
  outletPipeGroup.add(outletMain);

  addFlangePair(outletPipeGroup, mats, new THREE.Vector3(1.37, 2.65, 0), Math.PI / 2, 0.25);
  const hv102 = buildIsolationValve(
    outletPipeGroup,
    mats,
    new THREE.Vector3(1.8, 2.65, 0),
    false,
    mats.matValveRed
  );
  addFlangePair(outletPipeGroup, mats, new THREE.Vector3(2.15, 2.65, 0), Math.PI / 2, 0.24);
  addFlangePair(outletPipeGroup, mats, new THREE.Vector3(2.95, 2.65, 0), Math.PI / 2, 0.24);

  const teeCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.19, 0.19, 0.34, 20),
    mats.matDarkSteel
  );
  teeCollar.rotation.z = Math.PI / 2;
  teeCollar.position.set(3.4, 2.65, 0);
  outletPipeGroup.add(teeCollar);
  addPipeCoupling(outletPipeGroup, mats, new THREE.Vector3(3.18, 2.65, 0), 0.16, "x");
  const ft102Ctrl = buildFlowMeter(outletPipeGroup, mats, new THREE.Vector3(3.92, 2.65, 0));
  const pt103Gauge = buildPressureGauge(outletPipeGroup, mats, new THREE.Vector3(4.56, 2.78, 0), 0);
  addFlangePair(outletPipeGroup, mats, new THREE.Vector3(5.05, 2.65, 0), Math.PI / 2, 0.25);

  addElbow90(outletPipeGroup, mats, new THREE.Vector3(5.65, 2.37, 0), 0, 0, 0, 0.16, 0.28);
  const outletDropPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 2.13, 20),
    mats.matBrushedSteel
  );
  outletDropPipe.position.set(5.93, 1.305, 0);
  outletDropPipe.castShadow = true;
  const deliveryPier = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.24, 0.68), mats.matPadConcrete);
  deliveryPier.position.set(5.93, 0.12, 0);
  deliveryPier.receiveShadow = true;
  addContactShadow(outletPipeGroup, mats.matContactShadow, 5.93, 0.003, 0, 0.92, 0.92, 0.38);
  const deliveryFloorFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20),
    mats.matDarkSteel
  );
  deliveryFloorFlange.position.set(5.93, 0.265, 0);
  outletPipeGroup.add(outletDropPipe, deliveryPier, deliveryFloorFlange);

  const recircCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(3.4, 2.65, 0),
    new THREE.Vector3(3.4, 1.1, 0),
    new THREE.Vector3(3.2, 0.9, 0),
    new THREE.Vector3(1.36, 0.9, 0),
  ]);
  const recircMesh = new THREE.Mesh(
    new THREE.TubeGeometry(recircCurve, 32, 0.14, 18, false),
    mats.matBrushedSteel
  );
  recircMesh.castShadow = true;
  outletPipeGroup.add(recircMesh);

  const hv103 = buildIsolationValve(
    outletPipeGroup,
    mats,
    new THREE.Vector3(3.4, 1.78, 0),
    true,
    mats.matSafetyYellow
  );
  addElbow90(outletPipeGroup, mats, new THREE.Vector3(3.18, 1.12, 0), 0, 0, -Math.PI / 2, 0.14, 0.22);
  addPipeCoupling(outletPipeGroup, mats, new THREE.Vector3(2.15, 0.9, 0), 0.14, "x");
  addFlangePair(outletPipeGroup, mats, new THREE.Vector3(1.38, 0.9, 0), Math.PI / 2, 0.23);

  const saddlePost = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.56, 0.34), mats.matMotorBlue);
  saddlePost.position.set(2.53, 0.52, 0);
  saddlePost.castShadow = true;
  const saddleBase = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.48), mats.matMotorBlue);
  saddleBase.position.set(2.53, 0.28, 0);
  addContactShadow(outletPipeGroup, mats.matContactShadow, 2.53, 0.242, 0, 0.72, 0.64, 0.3);
  const saddleUBolt = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.018, 8, 18), mats.matPipeClamp);
  saddleUBolt.rotation.y = Math.PI / 2;
  saddleUBolt.position.set(2.53, 0.9, 0);
  outletPipeGroup.add(saddlePost, saddleBase, saddleUBolt);

  const rightStanchion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.28, 0.14), mats.matDarkSteel);
  rightStanchion.position.set(4.25, 1.38, 0);
  rightStanchion.castShadow = true;
  const rightStanchionFoot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.42), mats.matDarkSteel);
  rightStanchionFoot.position.set(4.25, 0.28, 0);
  addContactShadow(outletPipeGroup, mats.matContactShadow, 4.25, 0.242, 0, 0.62, 0.62, 0.3);
  const rightUBolt = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.018, 8, 18), mats.matPipeClamp);
  rightUBolt.rotation.y = Math.PI / 2;
  rightUBolt.position.set(4.25, 2.65, 0);
  outletPipeGroup.add(rightStanchion, rightStanchionFoot, rightUBolt);

  anchors.outlet.position.set(4.1, 2.65, 0);
  outletPipeGroup.add(anchors.outlet);

  const fcv102Ctrl = buildControlValve(machineRoot, mats, new THREE.Vector3(2.55, 2.65, 0), true);
  anchors.valve.position.set(0, 0.72, 0);
  fcv102Ctrl.group.add(anchors.valve);

  // Animated Pipe Flow Chevrons
  const chevronShape = new THREE.Shape();
  chevronShape.moveTo(-0.08, -0.07);
  chevronShape.lineTo(0.06, 0);
  chevronShape.lineTo(-0.08, 0.07);
  chevronShape.lineTo(-0.03, 0);
  chevronShape.closePath();
  const chevronGeo = new THREE.ExtrudeGeometry(chevronShape, { depth: 0.03, bevelEnabled: false });
  chevronGeo.center();

  const chevronInletCount = 8;
  const chevronOutletCount = 8;
  const chevronRecircCount = 6;
  const chevronInst = new THREE.InstancedMesh(
    chevronGeo,
    mats.matChevron,
    chevronInletCount + chevronOutletCount + chevronRecircCount
  );
  chevronInst.frustumCulled = false;
  machineRoot.add(chevronInst);

  return {
    hv100,
    ft101Ctrl,
    fcv101Ctrl,
    hv102,
    fcv102Ctrl,
    valveHandwheelGroup: fcv102Ctrl.handwheel,
    ft102Ctrl,
    pt103Gauge,
    hv103,
    mccLampRunMat,
    mccLampWarnMat,
    mccLampFaultMat,
    chevronInst,
    chevronInletCount,
    chevronOutletCount,
    chevronRecircCount,
  };
}
