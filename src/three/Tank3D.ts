import * as THREE from "three";
import {
  addContactShadow,
  createGaugeScaleTexture,
  type MaterialRegistry,
} from "./materials.ts";
import type { SceneAnchors } from "./SceneManager.ts";
import {
  buildLevelSwitch,
  buildPressureGauge,
  type LevelSwitchHandle,
  type PressureGaugeHandle,
} from "./Instrument3D.ts";
import {
  addConcentricReducer,
  addElbow90,
  addPipeCoupling,
  addPipeSupport,
} from "./PipeNetwork3D.ts";

export const TANK_3D_CONSTANTS = {
  TANK_X: -0.2,
  TANK_Z: 0.0,
  TANK_R_OUT: 1.5,
  TANK_R_IN: 1.42,
  TANK_BOT_Y: 0.56,
  TANK_TOP_Y: 4.36,
  TANK_H: 4.36 - 0.56,
  LEVEL_ZERO_Y: 0.68,
  FULL_WATER_HEIGHT: 3.4,
  CUT_HALF_ANGLE: 0.72,
} as const;

export interface Tank3DHandle {
  tankCenterGroup: THREE.Group;
  gaugeX: number;
  gaugeZ: number;
  levelMarker: THREE.Mesh;
  sightGlassWaterMesh: THREE.Mesh;
  lt101LedMat: THREE.MeshBasicMaterial;
  lshSwitch: LevelSwitchHandle;
  lslSwitch: LevelSwitchHandle;
  pt101Gauge: PressureGaugeHandle;
  tt101LedMat: THREE.MeshBasicMaterial;
  drainLeverGroup: THREE.Group;
  drainLedMat: THREE.MeshBasicMaterial;
  drainStreamMesh: THREE.Mesh;
  updateGaugeScaleTexture: (maxLevelM: number, maxCapacityL: number) => void;
}

export function buildTank3D(
  machineRoot: THREE.Group,
  mats: MaterialRegistry,
  anchors: SceneAnchors
): Tank3DHandle {
  const {
    TANK_X,
    TANK_Z,
    TANK_R_OUT,
    TANK_R_IN,
    TANK_BOT_Y,
    TANK_TOP_Y,
    TANK_H,
    LEVEL_ZERO_Y,
    FULL_WATER_HEIGHT,
    CUT_HALF_ANGLE,
  } = TANK_3D_CONSTANTS;

  const tankCenterGroup = new THREE.Group();
  tankCenterGroup.position.set(TANK_X, 0, TANK_Z);
  machineRoot.add(tankCenterGroup);

  for (let i = 0; i < 4; i++) {
    const ang = Math.PI * 0.25 + (i * Math.PI) / 2;
    const fx = Math.sin(ang) * 1.28;
    const fz = Math.cos(ang) * 1.28;
    const legGroup = new THREE.Group();
    legGroup.position.set(fx, 0, fz);
    legGroup.rotation.y = ang;
    addContactShadow(tankCenterGroup, mats.matContactShadow, fx, 0.242, fz, 0.62, 0.62, 0.34);

    const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.032, 0.42), mats.matDarkSteel);
    basePlate.position.y = 0.256;
    basePlate.receiveShadow = true;
    const legCol = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.36, 0.24), mats.matDarkSteel);
    legCol.position.y = 0.44;
    legCol.castShadow = true;
    const gusset = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.28), mats.matPaintedSteel);
    gusset.position.set(0, 0.42, -0.1);
    gusset.rotation.x = 0.42;
    const flangeCap = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.3), mats.matBrushedSteel);
    flangeCap.position.y = 0.6;
    legGroup.add(basePlate, legCol, gusset, flangeCap);

    [
      [-0.14, -0.14],
      [0.14, -0.14],
      [-0.14, 0.14],
      [0.14, 0.14],
    ].forEach(([bx, bz]) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.065, 6), mats.matBrushedSteel);
      b.position.set(bx, 0.278, bz);
      legGroup.add(b);
    });
    tankCenterGroup.add(legGroup);
  }

  const tankFloor = new THREE.Mesh(
    new THREE.CylinderGeometry(TANK_R_OUT, TANK_R_OUT, 0.14, 48),
    mats.matBrushedSteel
  );
  tankFloor.position.y = TANK_BOT_Y + 0.05;
  tankFloor.castShadow = true;
  tankFloor.receiveShadow = true;
  tankCenterGroup.add(tankFloor);

  const botFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(TANK_R_OUT + 0.09, TANK_R_OUT + 0.09, 0.1, 48),
    mats.matBrushedSteel
  );
  botFlange.position.y = TANK_BOT_Y + 0.06;
  tankCenterGroup.add(botFlange);

  const shellStart = CUT_HALF_ANGLE;
  const shellLen = Math.PI * 2 - CUT_HALF_ANGLE * 2;

  const outerShell = new THREE.Mesh(
    new THREE.CylinderGeometry(TANK_R_OUT, TANK_R_OUT, TANK_H, 56, 1, true, shellStart, shellLen),
    mats.matBrushedSteel
  );
  outerShell.position.y = TANK_BOT_Y + TANK_H / 2;
  outerShell.castShadow = true;
  outerShell.receiveShadow = true;
  tankCenterGroup.add(outerShell);

  const innerShellGeo = new THREE.CylinderGeometry(
    TANK_R_IN,
    TANK_R_IN,
    TANK_H,
    56,
    1,
    true,
    shellStart,
    shellLen
  );
  const matTankInnerBack = mats.matTankInterior.clone();
  matTankInnerBack.side = THREE.BackSide;
  const innerShell = new THREE.Mesh(innerShellGeo, matTankInnerBack);
  innerShell.position.y = TANK_BOT_Y + TANK_H / 2;
  innerShell.receiveShadow = true;
  tankCenterGroup.add(innerShell);

  const wallThick = TANK_R_OUT - TANK_R_IN;
  const edgeGeo = new THREE.BoxGeometry(wallThick, TANK_H, 0.032);
  [-CUT_HALF_ANGLE, CUT_HALF_ANGLE].forEach((theta) => {
    const edge = new THREE.Mesh(edgeGeo, mats.matCutawayTrim);
    const midR = (TANK_R_OUT + TANK_R_IN) / 2;
    edge.position.set(Math.sin(theta) * midR, TANK_BOT_Y + TANK_H / 2, Math.cos(theta) * midR);
    edge.rotation.y = theta + Math.PI / 2;
    tankCenterGroup.add(edge);
  });

  [1.76, 3.16].forEach((ry) => {
    const stiffener = new THREE.Mesh(
      new THREE.CylinderGeometry(
        TANK_R_OUT + 0.036,
        TANK_R_OUT + 0.036,
        0.072,
        56,
        1,
        true,
        shellStart,
        shellLen
      ),
      mats.matBrushedSteel
    );
    stiffener.position.y = ry;
    stiffener.castShadow = true;
    tankCenterGroup.add(stiffener);
  });

  const topFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(TANK_R_OUT + 0.09, TANK_R_OUT + 0.09, 0.1, 48),
    mats.matBrushedSteel
  );
  topFlange.position.y = TANK_TOP_Y - 0.03;
  tankCenterGroup.add(topFlange);

  const boltGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.14, 6);
  const boltInst = new THREE.InstancedMesh(boltGeo, mats.matDarkSteel, 48);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = TANK_R_OUT + 0.045;
    dummy.position.set(Math.sin(a) * r, TANK_TOP_Y - 0.02, Math.cos(a) * r);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    boltInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(Math.sin(a) * r, TANK_BOT_Y + 0.07, Math.cos(a) * r);
    dummy.updateMatrix();
    boltInst.setMatrixAt(i + 24, dummy.matrix);
  }
  boltInst.instanceMatrix.needsUpdate = true;
  boltInst.computeBoundingSphere();
  tankCenterGroup.add(boltInst);

  const topPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(TANK_R_OUT + 0.04, TANK_R_OUT + 0.04, 0.09, 48),
    mats.matBrushedSteel
  );
  topPlate.position.y = TANK_TOP_Y + 0.04;
  topPlate.castShadow = true;
  tankCenterGroup.add(topPlate);

  const centerRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.24, 36), mats.matBrushedSteel);
  centerRiser.position.y = TANK_TOP_Y + 0.18;
  tankCenterGroup.add(centerRiser);

  const centerRiserRim = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.045, 12, 36), mats.matBrushedSteel);
  centerRiserRim.rotation.x = Math.PI / 2;
  centerRiserRim.position.y = TANK_TOP_Y + 0.3;
  tankCenterGroup.add(centerRiserRim);

  const sidePort = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 24), mats.matBrushedSteel);
  sidePort.position.set(0.88, TANK_TOP_Y + 0.16, 0.32);
  tankCenterGroup.add(sidePort);

  const sidePortGasket = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.022, 24), mats.matRubberSeal);
  sidePortGasket.position.set(0.88, TANK_TOP_Y + 0.27, 0.32);
  tankCenterGroup.add(sidePortGasket);

  const sidePortCap = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 24), mats.matDarkSteel);
  sidePortCap.position.set(0.88, TANK_TOP_Y + 0.3, 0.32);
  tankCenterGroup.add(sidePortCap);

  const manwayHinge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.14), mats.matDarkSteel);
  manwayHinge.position.set(0.88, TANK_TOP_Y + 0.29, -0.02);
  tankCenterGroup.add(manwayHinge);
  for (let mb = 0; mb < 6; mb++) {
    const mAng = (mb / 6) * Math.PI * 2;
    const mBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.09, 6), mats.matBrushedSteel);
    mBolt.position.set(0.88 + Math.cos(mAng) * 0.31, TANK_TOP_Y + 0.3, 0.32 + Math.sin(mAng) * 0.31);
    tankCenterGroup.add(mBolt);
  }

  [-1.24, 1.24].forEach((lx) => {
    const lugPlate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.14), mats.matBrushedSteel);
    lugPlate.position.set(lx, TANK_TOP_Y + 0.14, -0.32);
    const lugEye = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 16), mats.matBrushedSteel);
    lugEye.rotation.y = Math.PI / 2;
    lugEye.position.set(lx, TANK_TOP_Y + 0.22, -0.32);
    tankCenterGroup.add(lugPlate, lugEye);
  });

  const ventCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.82, TANK_TOP_Y + 0.06, -0.38),
    new THREE.Vector3(-0.82, TANK_TOP_Y + 0.44, -0.38),
    new THREE.Vector3(-0.96, TANK_TOP_Y + 0.56, -0.38),
    new THREE.Vector3(-1.08, TANK_TOP_Y + 0.44, -0.38),
  ]);
  const ventPipe = new THREE.Mesh(new THREE.TubeGeometry(ventCurve, 20, 0.052, 14, false), mats.matBrushedSteel);
  const ventFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), mats.matBrushedSteel);
  ventFlange.position.set(-0.82, TANK_TOP_Y + 0.09, -0.38);
  const ventScreen = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.05, 14), mats.matDarkSteel);
  ventScreen.position.set(-1.08, TANK_TOP_Y + 0.42, -0.38);
  tankCenterGroup.add(ventPipe, ventFlange, ventScreen);

  anchors.tankTop.position.set(0.15, TANK_TOP_Y + 0.3, 0.85);
  tankCenterGroup.add(anchors.tankTop);

  // LT-101 Radar Level Transmitter
  const ltGroup = new THREE.Group();
  ltGroup.position.set(0.46, TANK_TOP_Y + 0.08, 0.56);
  tankCenterGroup.add(ltGroup);
  const ltFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18), mats.matBrushedSteel);
  const ltNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.24, 14), mats.matDarkSteel);
  ltNeck.position.y = 0.16;
  const ltHead = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 18), mats.matValveActuatorBlue);
  ltHead.rotation.z = Math.PI / 2;
  ltHead.position.y = 0.34;
  const ltDisplay = new THREE.Mesh(new THREE.CircleGeometry(0.085, 18), new THREE.MeshBasicMaterial({ color: 0x0b253e }));
  ltDisplay.position.set(0.112, 0.34, 0);
  ltDisplay.rotation.y = Math.PI / 2;
  const ltProbe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, FULL_WATER_HEIGHT + 0.22, 10),
    mats.matBrushedSteel
  );
  ltProbe.position.y = -((FULL_WATER_HEIGHT + 0.22) * 0.5);
  const lt101LedMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const lt101Led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), lt101LedMat);
  lt101Led.position.set(0, 0.455, 0.08);
  ltGroup.add(ltFlange, ltNeck, ltHead, ltDisplay, ltProbe, lt101Led);
  anchors.lt101.position.set(0, 0.42, 0);
  ltGroup.add(anchors.lt101);

  // Dynamic Graduation Scale
  let gaugeTex = createGaugeScaleTexture(mats.maxAniso, 4.0, 4000);
  const gaugeX = Math.sin(-CUT_HALF_ANGLE + 0.16) * (TANK_R_IN - 0.03);
  const gaugeZ = Math.cos(-CUT_HALF_ANGLE + 0.16) * (TANK_R_IN - 0.03);
  const gaugeMat = new THREE.MeshBasicMaterial({
    map: gaugeTex,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const gaugePlaneHeight = FULL_WATER_HEIGHT / ((972 - 56) / 1024);
  const gaugePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.74, gaugePlaneHeight), gaugeMat);
  gaugePlane.position.set(
    gaugeX + 0.3,
    LEVEL_ZERO_Y + FULL_WATER_HEIGHT * 0.5 + (2 / 1024) * gaugePlaneHeight,
    gaugeZ + 0.02
  );
  gaugePlane.rotation.y = -0.22;
  gaugePlane.renderOrder = 4;
  tankCenterGroup.add(gaugePlane);

  let lastRenderedMaxLevel = 4.0;
  let lastRenderedMaxCap = 4000;
  function updateGaugeScaleTexture(maxLevelM: number, maxCapacityL: number): void {
    if (!Number.isFinite(maxLevelM) || !Number.isFinite(maxCapacityL)) return;
    if (Math.abs(maxLevelM - lastRenderedMaxLevel) < 0.001 && Math.round(maxCapacityL) === lastRenderedMaxCap) {
      return;
    }
    lastRenderedMaxLevel = maxLevelM;
    lastRenderedMaxCap = Math.round(maxCapacityL);
    const nextTex = createGaugeScaleTexture(mats.maxAniso, maxLevelM, lastRenderedMaxCap);
    gaugeMat.map = nextTex;
    gaugeMat.needsUpdate = true;
    gaugeTex.dispose();
    gaugeTex = nextTex;
  }

  const levelMarker = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.035, 0.04),
    new THREE.MeshBasicMaterial({ color: 0x37d4ff })
  );
  levelMarker.position.set(gaugeX + 0.06, LEVEL_ZERO_Y + 2.42, gaugeZ + 0.05);
  levelMarker.rotation.y = -0.22;
  tankCenterGroup.add(levelMarker);

  // Internal Suction Bellmouth, Vortex Breaker, Inlet Diffuser & Recirc Nozzle
  const suctionBellmouth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.21, 0.14, 20),
    mats.matBrushedSteel
  );
  suctionBellmouth.rotation.z = Math.PI / 2;
  suctionBellmouth.position.set(-TANK_R_IN + 0.07, 0.88, 0.15);
  tankCenterGroup.add(suctionBellmouth);

  const vbPlate1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 0.016), mats.matBrushedSteel);
  vbPlate1.position.set(-TANK_R_IN + 0.11, 0.88, 0.15);
  const vbPlate2 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.016, 0.26), mats.matBrushedSteel);
  vbPlate2.position.set(-TANK_R_IN + 0.11, 0.88, 0.15);
  tankCenterGroup.add(vbPlate1, vbPlate2);

  const inletDiffuserRing = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 10, 24), mats.matBrushedSteel);
  inletDiffuserRing.rotation.x = Math.PI / 2;
  inletDiffuserRing.position.set(0.0, TANK_TOP_Y - 0.03, 0.08);
  tankCenterGroup.add(inletDiffuserRing);

  const recircNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.165, 0.24, 18), mats.matBrushedSteel);
  recircNozzle.rotation.z = -Math.PI / 2;
  recircNozzle.position.set(TANK_R_IN + 0.02, 0.9, 0.0);
  tankCenterGroup.add(recircNozzle);

  // External Armored Borosilicate Sight-Glass Level Column
  const sgTheta = -CUT_HALF_ANGLE - 0.16;
  const sgSin = Math.sin(sgTheta);
  const sgCos = Math.cos(sgTheta);
  const sgGroup = new THREE.Group();
  tankCenterGroup.add(sgGroup);
  const sgSpanH = FULL_WATER_HEIGHT;
  const sgColR = TANK_R_OUT + 0.19;

  [LEVEL_ZERO_Y, LEVEL_ZERO_Y + sgSpanH].forEach((armY) => {
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.08, 14), mats.matBrushedSteel);
    boss.rotation.x = Math.PI / 2;
    boss.position.set(sgSin * (TANK_R_OUT + 0.02), armY, sgCos * (TANK_R_OUT + 0.02));
    boss.rotation.y = sgTheta;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 12), mats.matBrass);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(sgSin * (TANK_R_OUT + 0.1), armY, sgCos * (TANK_R_OUT + 0.1));
    arm.rotation.y = sgTheta;
    const petcock = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.025), mats.matValveRed);
    petcock.position.set(sgSin * (TANK_R_OUT + 0.14), armY + 0.045, sgCos * (TANK_R_OUT + 0.14));
    const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 14), mats.matBrass);
    endCap.position.set(sgSin * sgColR, armY, sgCos * sgColR);
    sgGroup.add(boss, arm, petcock, endCap);
  });

  const sightGlassTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.036, sgSpanH + 0.04, 16, 1, true),
    mats.matIndustrialGlass
  );
  sightGlassTube.position.set(sgSin * sgColR, LEVEL_ZERO_Y + sgSpanH * 0.5, sgCos * sgColR);
  sightGlassTube.renderOrder = 4;
  sgGroup.add(sightGlassTube);

  const sgTanX = sgCos;
  const sgTanZ = -sgSin;
  [-0.058, 0.058].forEach((off) => {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, sgSpanH + 0.06, 8), mats.matBrushedSteel);
    rod.position.set(sgSin * sgColR + sgTanX * off, LEVEL_ZERO_Y + sgSpanH * 0.5, sgCos * sgColR + sgTanZ * off);
    sgGroup.add(rod);
  });

  const sgWaterGeo = new THREE.CylinderGeometry(0.024, 0.024, 1.0, 14);
  sgWaterGeo.translate(0, 0.5, 0);
  const sightGlassWaterMesh = new THREE.Mesh(
    sgWaterGeo,
    new THREE.MeshPhysicalMaterial({
      color: 0x1eb0ff,
      emissive: 0x0a66b8,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
    })
  );
  sightGlassWaterMesh.position.set(sgSin * sgColR, LEVEL_ZERO_Y, sgCos * sgColR);
  sightGlassWaterMesh.renderOrder = 3;
  sgGroup.add(sightGlassWaterMesh);

  // Tank Side Instrumentation: LSH-101, LSL-101, PT-101, TT-101
  const lshSwitch = buildLevelSwitch(
    tankCenterGroup,
    mats,
    TANK_R_OUT,
    0.79,
    LEVEL_ZERO_Y + FULL_WATER_HEIGHT * 0.85
  );
  anchors.lsh101.position.set(0, 0.08, 0.18);
  lshSwitch.group.add(anchors.lsh101);

  const lslSwitch = buildLevelSwitch(
    tankCenterGroup,
    mats,
    TANK_R_OUT,
    0.79,
    LEVEL_ZERO_Y + FULL_WATER_HEIGHT * 0.15
  );
  anchors.lsl101.position.set(0, 0.08, 0.18);
  lslSwitch.group.add(anchors.lsl101);

  const pt101Mount = new THREE.Group();
  const pt101Theta = 0.88;
  pt101Mount.position.set(Math.sin(pt101Theta) * TANK_R_OUT, 0.78, Math.cos(pt101Theta) * TANK_R_OUT);
  tankCenterGroup.add(pt101Mount);
  const pt101Tap = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 14), mats.matBrushedSteel);
  pt101Tap.rotation.z = Math.PI / 2;
  pt101Tap.position.x = 0.1;
  pt101Mount.add(pt101Tap);
  const pt101Gauge = buildPressureGauge(pt101Mount, mats, new THREE.Vector3(0.2, 0.02, 0), 0.22);
  anchors.pt101.position.set(0.2, 0.36, 0);
  pt101Mount.add(anchors.pt101);

  const tt101Group = new THREE.Group();
  const ttTheta = -0.84;
  tt101Group.position.set(Math.sin(ttTheta) * TANK_R_OUT, 1.38, Math.cos(ttTheta) * TANK_R_OUT);
  tt101Group.rotation.y = ttTheta;
  const ttBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 14), mats.matBrushedSteel);
  ttBoss.rotation.x = Math.PI / 2;
  const ttProbe = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.28, 10), mats.matBrushedSteel);
  ttProbe.rotation.x = Math.PI / 2;
  ttProbe.position.z = -0.14;
  const ttHead = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.14, 16), mats.matValveRed);
  ttHead.position.set(0, 0.1, 0.12);
  const tt101LedMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const tt101Led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), tt101LedMat);
  tt101Led.position.set(0, 0.175, 0.16);
  tt101Group.add(ttBoss, ttProbe, ttHead, tt101Led);
  tankCenterGroup.add(tt101Group);
  anchors.tt101.position.set(0, 0.18, 0.12);
  tt101Group.add(anchors.tt101);

  // Bottom Drain Connection (DV-101)
  const drainGroup = new THREE.Group();
  drainGroup.position.set(0.76, 0.64, 1.34);
  tankCenterGroup.add(drainGroup);
  addConcentricReducer(drainGroup, mats, new THREE.Vector3(0, 0, -0.02), 0.095, 0.065, 0.14, "z");
  addPipeCoupling(drainGroup, mats, new THREE.Vector3(0, 0, 0.12), 0.065, "z");
  const drainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -0.08),
    new THREE.Vector3(0, 0, 0.56),
    new THREE.Vector3(0, 0, 1.24),
    new THREE.Vector3(0, -0.08, 1.32),
    new THREE.Vector3(0, -0.52, 1.32),
  ]);
  const drainPipe = new THREE.Mesh(new THREE.TubeGeometry(drainCurve, 26, 0.062, 14, false), mats.matBrushedSteel);
  drainPipe.castShadow = true;
  drainGroup.add(drainPipe);
  addPipeSupport(drainGroup, mats, new THREE.Vector3(0, 0, 0.66), -0.4, 0.062, "z");
  addElbow90(drainGroup, mats, new THREE.Vector3(0, -0.08, 1.24), 0, -Math.PI / 2, 0, 0.062, 0.08);
  const drainNozzleFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.032, 14),
    mats.matBrushedSteel
  );
  drainNozzleFlange.position.set(0, -0.52, 1.32);
  drainGroup.add(drainNozzleFlange);

  const drainValveBody = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.14, 16), mats.matBrass);
  drainValveBody.rotation.x = Math.PI / 2;
  drainValveBody.position.set(0, 0, 0.34);
  drainGroup.add(drainValveBody);
  const drainLeverGroup = new THREE.Group();
  drainLeverGroup.position.set(0, 0.1, 0.34);
  const drainLever = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, 0.032), mats.matSafetyYellow);
  drainLever.position.x = 0.08;
  drainLeverGroup.add(drainLever);
  drainGroup.add(drainLeverGroup);
  const drainLedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const drainLed = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), drainLedMat);
  drainLed.position.set(0.11, 0.09, 0.34);
  drainGroup.add(drainLed);
  const drainStreamMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.12, 12), mats.matPourStream);
  drainStreamMesh.position.set(0, -0.57, 1.32);
  drainStreamMesh.visible = false;
  drainGroup.add(drainStreamMesh);
  anchors.drain.position.set(0, 0.16, 0.36);
  drainGroup.add(anchors.drain);

  return {
    tankCenterGroup,
    gaugeX,
    gaugeZ,
    levelMarker,
    sightGlassWaterMesh,
    lt101LedMat,
    lshSwitch,
    lslSwitch,
    pt101Gauge,
    tt101LedMat,
    drainLeverGroup,
    drainLedMat,
    drainStreamMesh,
    updateGaugeScaleTexture,
  };
}
