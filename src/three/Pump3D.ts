import * as THREE from "three";
import { addContactShadow, type MaterialRegistry } from "./materials.ts";
import type { SceneAnchors } from "./SceneManager.ts";
import { buildIsolationValve, type IsolationValveHandle } from "./Valve3D.ts";
import { buildPressureGauge, type PressureGaugeHandle } from "./Instrument3D.ts";
import {
  addConcentricReducer,
  addElbow90,
  addFlangePair,
  addPipeCoupling,
  addPipeSupport,
} from "./PipeNetwork3D.ts";

export const PUMP_3D_CONSTANTS = {
  MOTOR_X: -3.72,
  BASE_CENTER_X: -3.22,
  BASE_Z: 0.15,
  AXIS_Y: 0.88,
  COUPLING_X: -2.97,
  BEARING_X: -2.66,
  SEAL_X: -2.42,
  VOLUTE_X: -2.22,
} as const;

export interface Pump3DHandle {
  pumpGroup: THREE.Group;
  pumpShaftGroup: THREE.Group;
  pumpLocalLedMat: THREE.MeshBasicMaterial;
  hv101: IsolationValveHandle;
  pt102Gauge: PressureGaugeHandle;
}

export function buildPump3D(
  machineRoot: THREE.Group,
  mats: MaterialRegistry,
  anchors: SceneAnchors
): Pump3DHandle {
  const {
    MOTOR_X,
    BASE_CENTER_X,
    BASE_Z,
    AXIS_Y,
    COUPLING_X,
    BEARING_X,
    SEAL_X,
    VOLUTE_X,
  } = PUMP_3D_CONSTANTS;

  const pumpGroup = new THREE.Group();
  machineRoot.add(pumpGroup);

  // Mounting Baseplate
  const bpRailFront = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.13, 0.16), mats.matCastIron);
  bpRailFront.position.set(BASE_CENTER_X, 0.305, BASE_Z + 0.36);
  bpRailFront.castShadow = true;
  bpRailFront.receiveShadow = true;
  const bpRailBack = bpRailFront.clone();
  bpRailBack.position.z = BASE_Z - 0.36;
  const bpTopDeck = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.04, 0.84), mats.matDarkSteel);
  bpTopDeck.position.set(BASE_CENTER_X, 0.36, BASE_Z);
  bpTopDeck.castShadow = true;
  bpTopDeck.receiveShadow = true;
  pumpGroup.add(bpRailFront, bpRailBack, bpTopDeck);

  [-4.18, -3.26, -2.26].forEach((cx) => {
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.84), mats.matCastIron);
    crossBeam.position.set(cx, 0.3, BASE_Z);
    pumpGroup.add(crossBeam);
  });

  const motorPad = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.72), mats.matBrushedSteel);
  motorPad.position.set(MOTOR_X, 0.395, BASE_Z);
  const pedPad = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.44), mats.matBrushedSteel);
  pedPad.position.set(BEARING_X, 0.395, BASE_Z);
  const shimMotorL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.014, 0.18), mats.matBrushedSteel);
  shimMotorL.position.set(MOTOR_X, 0.415, BASE_Z + 0.28);
  const shimMotorR = shimMotorL.clone();
  shimMotorR.position.z = BASE_Z - 0.28;
  addContactShadow(pumpGroup, mats.matContactShadow, BASE_CENTER_X, 0.242, BASE_Z, 2.75, 1.25, 0.38);
  pumpGroup.add(motorPad, pedPad, shimMotorL, shimMotorR);

  const anchorPlateGeo = new THREE.BoxGeometry(0.16, 0.025, 0.16);
  const anchorBoltPositions: Array<[number, number, number]> = [
    [-4.32, 0.25, BASE_Z + 0.46],
    [-4.32, 0.25, BASE_Z - 0.46],
    [-2.12, 0.25, BASE_Z + 0.46],
    [-2.12, 0.25, BASE_Z - 0.46],
  ];
  anchorBoltPositions.forEach(([bx, by, bz]) => {
    const ear = new THREE.Mesh(anchorPlateGeo, mats.matDarkSteel);
    ear.position.set(bx, by, bz);
    pumpGroup.add(ear);
  });

  const fBoltLocations: Array<[number, number, number, number]> = [
    ...anchorBoltPositions.map(([x, y, z]): [number, number, number, number] => [x, y + 0.055, z, 1.35]),
    [-4.02, 0.45, BASE_Z + 0.28, 1.0],
    [-4.02, 0.45, BASE_Z - 0.28, 1.0],
    [-3.42, 0.45, BASE_Z + 0.28, 1.0],
    [-3.42, 0.45, BASE_Z - 0.28, 1.0],
    [-2.78, 0.45, BASE_Z + 0.15, 0.9],
    [-2.54, 0.45, BASE_Z + 0.15, 0.9],
    [-2.78, 0.45, BASE_Z - 0.15, 0.9],
    [-2.54, 0.45, BASE_Z - 0.15, 0.9],
  ];
  const hexBoltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.075, 6);
  const fBoltInst = new THREE.InstancedMesh(hexBoltGeo, mats.matBrushedSteel, fBoltLocations.length);
  const fDummy = new THREE.Object3D();
  fBoltLocations.forEach(([bx, by, bz, sc], idx) => {
    fDummy.position.set(bx, by, bz);
    fDummy.scale.setScalar(sc);
    fDummy.updateMatrix();
    fBoltInst.setMatrixAt(idx, fDummy.matrix);
  });
  fBoltInst.instanceMatrix.needsUpdate = true;
  fBoltInst.computeBoundingSphere();
  pumpGroup.add(fBoltInst);

  // TEFC Electric Induction Motor
  const motorBody = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.86, 32), mats.matMotorBlue);
  motorBody.rotation.z = Math.PI / 2;
  motorBody.position.set(MOTOR_X, AXIS_Y, BASE_Z);
  motorBody.castShadow = true;
  pumpGroup.add(motorBody);

  const endBellPoints = [
    new THREE.Vector2(0.08, 0.0),
    new THREE.Vector2(0.15, 0.0),
    new THREE.Vector2(0.18, 0.06),
    new THREE.Vector2(0.39, 0.09),
    new THREE.Vector2(0.42, 0.14),
    new THREE.Vector2(0.42, 0.18),
    new THREE.Vector2(0.08, 0.18),
  ];
  const endBellGeo = new THREE.LatheGeometry(endBellPoints, 28);
  const deEndBell = new THREE.Mesh(endBellGeo, mats.matMotorBlue);
  deEndBell.rotation.z = -Math.PI / 2;
  deEndBell.position.set(MOTOR_X + 0.6, AXIS_Y, BASE_Z);
  deEndBell.castShadow = true;
  const ndeEndBell = new THREE.Mesh(endBellGeo, mats.matMotorBlue);
  ndeEndBell.rotation.z = Math.PI / 2;
  ndeEndBell.position.set(MOTOR_X - 0.6, AXIS_Y, BASE_Z);
  pumpGroup.add(deEndBell, ndeEndBell);

  const finGeo = new THREE.BoxGeometry(0.82, 0.02, 0.068);
  const finAngles: number[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    if (Math.abs(Math.sin(a) - 1) < 0.12 || Math.abs(Math.sin(a) + 1) < 0.14) continue;
    finAngles.push(a);
  }
  const finInst = new THREE.InstancedMesh(finGeo, mats.matMotorBlue, finAngles.length);
  finAngles.forEach((a, idx) => {
    const rFin = 0.428;
    fDummy.position.set(MOTOR_X, AXIS_Y + Math.sin(a) * rFin, BASE_Z + Math.cos(a) * rFin);
    fDummy.rotation.set(a, 0, 0);
    fDummy.scale.setScalar(1);
    fDummy.updateMatrix();
    finInst.setMatrixAt(idx, fDummy.matrix);
  });
  finInst.instanceMatrix.needsUpdate = true;
  finInst.computeBoundingSphere();
  pumpGroup.add(finInst);

  const fanCowlRim = new THREE.Mesh(
    new THREE.CylinderGeometry(0.415, 0.415, 0.24, 28, 1, true),
    mats.matMotorBlue
  );
  fanCowlRim.rotation.z = Math.PI / 2;
  fanCowlRim.position.set(MOTOR_X - 0.56, AXIS_Y, BASE_Z);
  const fanCowlBack = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.095, 10, 28), mats.matCastIron);
  fanCowlBack.rotation.y = Math.PI / 2;
  fanCowlBack.position.set(MOTOR_X - 0.68, AXIS_Y, BASE_Z);
  pumpGroup.add(fanCowlRim, fanCowlBack);

  const mFootL = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.24, 0.18), mats.matCastIron);
  mFootL.position.set(MOTOR_X, 0.52, BASE_Z + 0.28);
  mFootL.castShadow = true;
  const mFootR = mFootL.clone();
  mFootR.position.z = BASE_Z - 0.28;
  pumpGroup.add(mFootL, mFootR);

  const termBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.34), mats.matMotorBlue);
  termBox.position.set(MOTOR_X, 1.37, BASE_Z);
  termBox.castShadow = true;
  const termLid = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.04, 0.37), mats.matCastIron);
  termLid.position.set(MOTOR_X, 1.495, BASE_Z);
  const termGland = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.09, 12), mats.matBrass);
  termGland.rotation.x = Math.PI / 2;
  termGland.position.set(MOTOR_X, 1.37, BASE_Z - 0.19);
  const pumpLocalLedMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const pumpLocalLed = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), pumpLocalLedMat);
  pumpLocalLed.position.set(MOTOR_X + 0.14, 1.38, BASE_Z + 0.175);
  const liftingLug = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 16), mats.matDarkSteel);
  liftingLug.position.set(MOTOR_X + 0.31, 1.32, BASE_Z);
  const nameplate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.28, 0.14),
    new THREE.MeshBasicMaterial({ map: mats.motorPlateTex })
  );
  nameplate.position.set(MOTOR_X, 0.88, BASE_Z + 0.422);
  pumpGroup.add(termBox, termLid, termGland, pumpLocalLed, liftingLug, nameplate);

  // Rotating Drive Train
  const pumpShaftGroup = new THREE.Group();
  pumpShaftGroup.position.set(COUPLING_X, AXIS_Y, BASE_Z);
  pumpGroup.add(pumpShaftGroup);

  const motorShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.32, 18), mats.matBrushedSteel);
  motorShaft.rotation.z = Math.PI / 2;
  motorShaft.position.x = -0.19;
  pumpShaftGroup.add(motorShaft);

  const pumpShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.78, 18), mats.matBrushedSteel);
  pumpShaft.rotation.z = Math.PI / 2;
  pumpShaft.position.x = 0.42;
  pumpShaftGroup.add(pumpShaft);

  const motorFanHub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 16), mats.matBrushedSteel);
  motorFanHub.rotation.z = Math.PI / 2;
  motorFanHub.position.x = MOTOR_X - 0.57 - COUPLING_X;
  pumpShaftGroup.add(motorFanHub);
  for (let fb = 0; fb < 6; fb++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.3, 0.018), mats.matSafetyYellow);
    blade.position.x = MOTOR_X - 0.57 - COUPLING_X;
    blade.rotation.x = (fb * Math.PI) / 3;
    blade.rotation.y = 0.25;
    pumpShaftGroup.add(blade);
  }

  const motorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.075, 18), mats.matCastIron);
  motorHub.rotation.z = Math.PI / 2;
  motorHub.position.x = -0.06;
  const pumpHub = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.075, 18), mats.matCastIron);
  pumpHub.rotation.z = Math.PI / 2;
  pumpHub.position.x = 0.06;
  const spiderRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.048, 18),
    mats.matElastomerOrange
  );
  spiderRing.rotation.z = Math.PI / 2;
  pumpShaftGroup.add(motorHub, pumpHub, spiderRing);

  for (let j = 0; j < 6; j++) {
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.042, 0.29), mats.matElastomerOrange);
    jaw.rotation.x = (j * Math.PI) / 3;
    pumpShaftGroup.add(jaw);
  }

  const guardArch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.205, 0.205, 0.26, 20, 1, true, Math.PI * 0.55, Math.PI * 1.15),
    mats.matSafetyYellow
  );
  guardArch.rotation.z = Math.PI / 2;
  guardArch.position.set(COUPLING_X, AXIS_Y, BASE_Z);
  const guardFoot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.035), mats.matSafetyYellow);
  guardFoot.position.set(COUPLING_X, 0.53, BASE_Z - 0.19);
  pumpGroup.add(guardArch, guardFoot);

  // Bearing Housing & Support Pedestal
  const bearingBody = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.165, 0.3, 22), mats.matCastIron);
  bearingBody.rotation.z = Math.PI / 2;
  bearingBody.position.set(BEARING_X, AXIS_Y, BASE_Z);
  bearingBody.castShadow = true;
  const bearingCapL = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.045, 18), mats.matDarkSteel);
  bearingCapL.rotation.z = Math.PI / 2;
  bearingCapL.position.set(BEARING_X - 0.165, AXIS_Y, BASE_Z);
  const bearingCapR = bearingCapL.clone();
  bearingCapR.position.x = BEARING_X + 0.165;
  const bearingPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.38, 0.24), mats.matCastIron);
  bearingPedestal.position.set(BEARING_X, 0.61, BASE_Z);
  bearingPedestal.castShadow = true;
  const bearingPedBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.38), mats.matCastIron);
  bearingPedBase.position.set(BEARING_X, 0.435, BASE_Z);
  const oilSight = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.03, 12), mats.matBrass);
  oilSight.rotation.x = Math.PI / 2;
  oilSight.position.set(BEARING_X, AXIS_Y - 0.06, BASE_Z + 0.16);
  const breatherCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.06, 10), mats.matBrass);
  breatherCap.position.set(BEARING_X, AXIS_Y + 0.18, BASE_Z);
  pumpGroup.add(bearingBody, bearingCapL, bearingCapR, bearingPedestal, bearingPedBase, oilSight, breatherCap);

  // Mechanical Seal & Plan-11 Flush Line
  const sealGland = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.055, 18), mats.matBrushedSteel);
  sealGland.rotation.z = Math.PI / 2;
  sealGland.position.set(SEAL_X, AXIS_Y, BASE_Z);
  const sealSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.09, 16), mats.matCastIron);
  sealSleeve.rotation.z = Math.PI / 2;
  sealSleeve.position.set(SEAL_X - 0.04, AXIS_Y, BASE_Z);
  for (let s = 0; s < 4; s++) {
    const ang = Math.PI * 0.25 + (s * Math.PI) / 2;
    const stud = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.085, 8), mats.matBrushedSteel);
    stud.rotation.z = Math.PI / 2;
    stud.position.set(SEAL_X + 0.02, AXIS_Y + Math.sin(ang) * 0.125, BASE_Z + Math.cos(ang) * 0.125);
    pumpGroup.add(stud);
  }
  const sealFlushCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(VOLUTE_X, AXIS_Y + 0.36, BASE_Z + 0.06),
    new THREE.Vector3(VOLUTE_X - 0.12, AXIS_Y + 0.32, BASE_Z + 0.14),
    new THREE.Vector3(SEAL_X, AXIS_Y + 0.2, BASE_Z + 0.12),
    new THREE.Vector3(SEAL_X, AXIS_Y + 0.12, BASE_Z + 0.06),
  ]);
  const sealFlushTube = new THREE.Mesh(
    new THREE.TubeGeometry(sealFlushCurve, 18, 0.013, 8, false),
    mats.matBrass
  );
  pumpGroup.add(sealGland, sealSleeve, sealFlushTube);

  // Spiral Volute Casing + Cutaway Sight Window
  const voluteCutHalfAng = 0.4;
  const voluteStartAng = Math.PI + voluteCutHalfAng;
  const voluteEndAng = Math.PI * 3 - voluteCutHalfAng;
  const voluteShape = new THREE.Shape();
  const voluteSteps = 44;
  for (let i = 0; i <= voluteSteps; i++) {
    const t = i / voluteSteps;
    const theta = voluteStartAng + t * (voluteEndAng - voluteStartAng);
    const r = 0.335 + t * 0.085;
    const vx = Math.cos(theta) * r;
    const vy = Math.sin(theta) * r;
    if (i === 0) voluteShape.moveTo(vx, vy);
    else voluteShape.lineTo(vx, vy);
  }
  for (let i = voluteSteps; i >= 0; i--) {
    const t = i / voluteSteps;
    const theta = voluteStartAng + t * (voluteEndAng - voluteStartAng);
    const rIn = 0.265;
    voluteShape.lineTo(Math.cos(theta) * rIn, Math.sin(theta) * rIn);
  }
  voluteShape.closePath();

  const voluteGeo = new THREE.ExtrudeGeometry(voluteShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  voluteGeo.translate(0, 0, -0.11);
  const voluteCasing = new THREE.Mesh(voluteGeo, mats.matMotorBlue);
  voluteCasing.rotation.y = Math.PI / 2;
  voluteCasing.position.set(VOLUTE_X, AXIS_Y, BASE_Z);
  voluteCasing.castShadow = true;

  const dischargeThroat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.17, 0.26, 22),
    mats.matMotorBlue
  );
  dischargeThroat.position.set(VOLUTE_X, AXIS_Y + 0.36, BASE_Z);
  dischargeThroat.castShadow = true;

  const backplate = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.045, 28), mats.matDarkSteel);
  backplate.rotation.z = Math.PI / 2;
  backplate.position.set(VOLUTE_X - 0.135, AXIS_Y, BASE_Z);
  const suctionCover = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, 0.04, 28), mats.matMotorBlue);
  suctionCover.rotation.z = Math.PI / 2;
  suctionCover.position.set(VOLUTE_X + 0.132, AXIS_Y, BASE_Z);

  const wetChamber = new THREE.Mesh(
    new THREE.CylinderGeometry(
      0.285,
      0.285,
      0.2,
      26,
      1,
      true,
      voluteCutHalfAng,
      Math.PI * 2 - voluteCutHalfAng * 2
    ),
    mats.matVoluteInterior
  );
  wetChamber.rotation.z = Math.PI / 2;
  wetChamber.position.set(VOLUTE_X, AXIS_Y, BASE_Z);

  const sightWindowGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.325, 0.325, 0.21, 22, 1, true, -voluteCutHalfAng, voluteCutHalfAng * 2),
    mats.matPumpSightGlass
  );
  sightWindowGlass.rotation.z = Math.PI / 2;
  sightWindowGlass.position.set(VOLUTE_X, AXIS_Y, BASE_Z);
  sightWindowGlass.renderOrder = 4;

  const sightRimGeo = new THREE.BoxGeometry(0.24, 0.026, 0.04);
  const sightRimTop = new THREE.Mesh(sightRimGeo, mats.matBrushedSteel);
  sightRimTop.position.set(
    VOLUTE_X,
    AXIS_Y + Math.sin(voluteCutHalfAng) * 0.33,
    BASE_Z + Math.cos(voluteCutHalfAng) * 0.33
  );
  const sightRimBot = new THREE.Mesh(sightRimGeo, mats.matBrushedSteel);
  sightRimBot.position.set(
    VOLUTE_X,
    AXIS_Y - Math.sin(voluteCutHalfAng) * 0.33,
    BASE_Z + Math.cos(voluteCutHalfAng) * 0.33
  );

  const casingDrainPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.07, 6), mats.matBrass);
  casingDrainPlug.position.set(VOLUTE_X, AXIS_Y - 0.36, BASE_Z);
  pumpGroup.add(
    voluteCasing,
    dischargeThroat,
    backplate,
    suctionCover,
    wetChamber,
    sightWindowGlass,
    sightRimTop,
    sightRimBot,
    casingDrainPlug
  );

  // Rotating 6-Vane Bronze Impeller
  const impellerXLocal = VOLUTE_X - COUPLING_X;
  const impellerShroud = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.24, 0.022, 24),
    mats.matBronzeImpeller
  );
  impellerShroud.rotation.z = Math.PI / 2;
  impellerShroud.position.x = impellerXLocal - 0.045;
  const impellerHubNose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.1, 18), mats.matBronzeImpeller);
  impellerHubNose.rotation.z = -Math.PI / 2;
  impellerHubNose.position.x = impellerXLocal + 0.03;
  pumpShaftGroup.add(impellerShroud, impellerHubNose);

  const vaneShape = new THREE.Shape();
  vaneShape.moveTo(0.06, -0.014);
  vaneShape.quadraticCurveTo(0.15, 0.055, 0.235, 0.095);
  vaneShape.lineTo(0.245, 0.072);
  vaneShape.quadraticCurveTo(0.155, 0.03, 0.065, -0.034);
  vaneShape.closePath();
  const vaneGeo = new THREE.ExtrudeGeometry(vaneShape, { depth: 0.085, bevelEnabled: false });
  for (let v = 0; v < 6; v++) {
    const vane = new THREE.Mesh(vaneGeo, mats.matBronzeImpeller);
    vane.rotation.y = Math.PI / 2;
    vane.position.x = impellerXLocal - 0.035;
    vane.rotation.x = (v * Math.PI) / 3;
    pumpShaftGroup.add(vane);
  }

  // Suction Piping, Reducer, Coupling, HV-101 & Flanges
  const suctionPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.145, 0.145, 0.56, 20),
    mats.matBrushedSteel
  );
  suctionPipe.rotation.z = Math.PI / 2;
  suctionPipe.position.set(-1.86, AXIS_Y, BASE_Z);
  pumpGroup.add(suctionPipe);

  addConcentricReducer(pumpGroup, mats, new THREE.Vector3(-1.58, AXIS_Y, BASE_Z), 0.185, 0.145, 0.18, "x");
  addPipeCoupling(pumpGroup, mats, new THREE.Vector3(-1.72, AXIS_Y, BASE_Z), 0.145, "x");
  const hv101 = buildIsolationValve(pumpGroup, mats, new THREE.Vector3(-1.86, AXIS_Y, BASE_Z), false, mats.matValveRed);
  addFlangePair(pumpGroup, mats, new THREE.Vector3(-2.02, AXIS_Y, BASE_Z), Math.PI / 2, 0.245);
  addFlangePair(pumpGroup, mats, new THREE.Vector3(-1.65, AXIS_Y, BASE_Z), Math.PI / 2, 0.255);
  addPipeSupport(pumpGroup, mats, new THREE.Vector3(-1.86, AXIS_Y, BASE_Z), 0.36, 0.145, "x");

  // Discharge Riser, Expander, Back-Loop & PT-102
  const pumpDischargeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(VOLUTE_X, 1.32, BASE_Z),
    new THREE.Vector3(VOLUTE_X, 2.45, BASE_Z),
    new THREE.Vector3(VOLUTE_X, 2.65, -0.35),
    new THREE.Vector3(-1.85, 2.65, -1.65),
    new THREE.Vector3(1.15, 2.65, -1.65),
    new THREE.Vector3(1.37, 2.65, -0.45),
    new THREE.Vector3(1.37, 2.65, 0.0),
  ]);
  const pumpDischargeMesh = new THREE.Mesh(
    new THREE.TubeGeometry(pumpDischargeCurve, 44, 0.13, 16, false),
    mats.matBrushedSteel
  );
  pumpDischargeMesh.castShadow = true;
  machineRoot.add(pumpDischargeMesh);
  addFlangePair(machineRoot, mats, new THREE.Vector3(VOLUTE_X, 1.34, BASE_Z), 0, 0.22);
  addConcentricReducer(machineRoot, mats, new THREE.Vector3(VOLUTE_X, 1.54, BASE_Z), 0.145, 0.13, 0.2, "y");
  addElbow90(machineRoot, mats, new THREE.Vector3(VOLUTE_X, 2.4, BASE_Z - 0.25), 0, Math.PI / 2, 0, 0.13, 0.25);
  addPipeCoupling(machineRoot, mats, new THREE.Vector3(-0.35, 2.65, -1.65), 0.13, "x");
  addPipeSupport(machineRoot, mats, new THREE.Vector3(-1.85, 2.65, -1.65), 0.24, 0.13, "x");
  addPipeSupport(machineRoot, mats, new THREE.Vector3(1.15, 2.65, -1.65), 0.24, 0.13, "x");
  addContactShadow(machineRoot, mats.matContactShadow, -1.85, 0.242, -1.65, 0.52, 0.52, 0.28);
  addContactShadow(machineRoot, mats.matContactShadow, 1.15, 0.242, -1.65, 0.52, 0.52, 0.28);
  const pt102Gauge = buildPressureGauge(machineRoot, mats, new THREE.Vector3(VOLUTE_X, 1.88, BASE_Z + 0.13), 0);

  anchors.pump.position.set(-3.15, 0.96, 0.25);
  pumpGroup.add(anchors.pump);

  return {
    pumpGroup,
    pumpShaftGroup,
    pumpLocalLedMat,
    hv101,
    pt102Gauge,
  };
}
