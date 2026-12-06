import * as THREE from "three";
import type { MaterialRegistry } from "./materials.ts";
import type { SceneAnchors } from "./SceneManager.ts";
import { TANK_3D_CONSTANTS } from "./Tank3D.ts";

export interface WaterUpdateInput {
  dt: number;
  elapsedSec: number;
  levelFracCur: number;
  curInlet: number;
  curOutlet: number;
  curDrainFlow: number;
  inletVelMs: number;
  outletVelMs: number;
  netLmin: number | null;
  speedRatio: number;
  hasPrime: boolean;
  bubblePhase: number;
}

export interface WaterEffectsHandle {
  updateWaterEffects: (input: WaterUpdateInput) => void;
}

export function buildWaterEffects(
  tankCenterGroup: THREE.Group,
  mats: MaterialRegistry,
  anchors: SceneAnchors,
  tankGlowLight: THREE.PointLight,
  sightGlassWaterMesh: THREE.Mesh,
  levelMarker: THREE.Mesh,
  gaugeX: number,
  gaugeZ: number,
  isSoftwareGl: boolean
): WaterEffectsHandle {
  const { TANK_R_IN, LEVEL_ZERO_Y, FULL_WATER_HEIGHT } = TANK_3D_CONSTANTS;
  const POUR_TOP_Y = 4.38;
  const POUR_BASE_Y = 2.4;

  const waterGroup = new THREE.Group();
  tankCenterGroup.add(waterGroup);

  const waterCylGeo = new THREE.CylinderGeometry(TANK_R_IN - 0.018, TANK_R_IN - 0.018, 1.0, 48, 1, true);
  waterCylGeo.translate(0, 0.5, 0);
  const waterColumn = new THREE.Mesh(waterCylGeo, mats.matWaterBody);
  waterColumn.position.y = LEVEL_ZERO_Y;
  waterColumn.renderOrder = 2;
  waterGroup.add(waterColumn);

  const waterCoreGeo = new THREE.CylinderGeometry(TANK_R_IN * 0.7, TANK_R_IN * 0.7, 1.0, 32, 1, true);
  waterCoreGeo.translate(0, 0.5, 0);
  const waterCore = new THREE.Mesh(waterCoreGeo, mats.matWaterCore);
  waterCore.position.y = LEVEL_ZERO_Y;
  waterCore.renderOrder = 1;
  waterGroup.add(waterCore);

  const surfSegs = isSoftwareGl ? 24 : 34;
  const surfGeo = new THREE.PlaneGeometry(2.76, 2.76, surfSegs, surfSegs);
  surfGeo.rotateX(-Math.PI / 2);
  const surfPos = surfGeo.attributes.position;
  const surfKeep: Array<{ x: number; z: number; r: number }> = [];
  const surfRadiusMax = TANK_R_IN - 0.022;
  for (let i = 0; i < surfPos.count; i++) {
    const vx = surfPos.getX(i);
    const vz = surfPos.getZ(i);
    const d = Math.hypot(vx, vz);
    if (d > surfRadiusMax) {
      const clampScale = surfRadiusMax / d;
      surfPos.setX(i, vx * clampScale);
      surfPos.setZ(i, vz * clampScale);
    }
    surfKeep.push({
      x: surfPos.getX(i),
      z: surfPos.getZ(i),
      r: Math.min(surfRadiusMax, d),
    });
  }
  surfGeo.computeVertexNormals();
  const waterSurface = new THREE.Mesh(surfGeo, mats.matWaterSurface);
  waterSurface.renderOrder = 3;
  waterGroup.add(waterSurface);

  const meniscusRing = new THREE.Mesh(new THREE.TorusGeometry(TANK_R_IN - 0.024, 0.016, 10, 56), mats.matMeniscus);
  meniscusRing.rotation.x = Math.PI / 2;
  meniscusRing.position.y = LEVEL_ZERO_Y + 2.42;
  meniscusRing.renderOrder = 3;
  waterGroup.add(meniscusRing);

  anchors.level.position.set(gaugeX, LEVEL_ZERO_Y + 2.42, gaugeZ + 0.05);
  waterGroup.add(anchors.level);

  const pourCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, POUR_TOP_Y, 0.08),
    new THREE.Vector3(0.01, 3.85, 0.08),
    new THREE.Vector3(0.02, 3.1, 0.08),
    new THREE.Vector3(0.02, POUR_BASE_Y, 0.08),
  ]);
  const pourGeo = new THREE.TubeGeometry(pourCurve, 24, 0.11, 14, false);
  const pourMesh = new THREE.Mesh(pourGeo, mats.matPourStream);
  pourMesh.renderOrder = 4;
  tankCenterGroup.add(pourMesh);

  const splashRing = new THREE.Mesh(
    new THREE.RingGeometry(0.11, 0.28, 28),
    new THREE.MeshBasicMaterial({
      color: 0xd4f6ff,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  splashRing.rotation.x = -Math.PI / 2;
  splashRing.position.set(0.02, LEVEL_ZERO_Y + 2.4, 0.08);
  splashRing.renderOrder = 4;
  tankCenterGroup.add(splashRing);

  const splashRingOuter = new THREE.Mesh(
    new THREE.RingGeometry(0.28, 0.42, 28),
    new THREE.MeshBasicMaterial({
      color: 0x7ce0ff,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  splashRingOuter.rotation.x = -Math.PI / 2;
  splashRingOuter.position.set(0.02, LEVEL_ZERO_Y + 2.4, 0.08);
  splashRingOuter.renderOrder = 4;
  tankCenterGroup.add(splashRingOuter);

  const outletVortexRing = new THREE.Mesh(
    new THREE.RingGeometry(0.08, 0.22, 24),
    new THREE.MeshBasicMaterial({
      color: 0xa5ecff,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  outletVortexRing.rotation.x = -Math.PI / 2;
  outletVortexRing.position.set(-0.92, LEVEL_ZERO_Y + 2.4, 0.14);
  outletVortexRing.renderOrder = 4;
  tankCenterGroup.add(outletVortexRing);

  const INLET_BUBBLE_COUNT = 22;
  const bubbleGeo = new THREE.SphereGeometry(0.022, 8, 8);
  const bubbleMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8fbff,
    emissive: 0x4fd2ff,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.02,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const inletBubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, INLET_BUBBLE_COUNT);
  inletBubbleInst.frustumCulled = false;
  inletBubbleInst.renderOrder = 3;
  waterGroup.add(inletBubbleInst);

  const inletBubbleSeeds = Array.from({ length: INLET_BUBBLE_COUNT }, (_, i) => {
    const s1 = ((i * 61 + 13) % 100) / 100;
    const s2 = ((i * 37 + 23) % 100) / 100;
    const s3 = ((i * 89 + 5) % 100) / 100;
    const r = 0.06 + s1 * 0.36;
    const theta = s2 * Math.PI * 2;
    return {
      dx: Math.cos(theta) * r,
      dz: Math.sin(theta) * r + 0.08,
      phase: s3,
      speed: 0.55 + s1 * 0.45,
      depthFrac: 0.25 + s2 * 0.55,
      scale: 0.42 + s1 * 0.52,
    };
  });

  const BUBBLE_COUNT = 22;
  const bubbleInst = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_COUNT);
  bubbleInst.frustumCulled = false;
  bubbleInst.renderOrder = 3;
  waterGroup.add(bubbleInst);

  const bubbleSeeds = Array.from({ length: BUBBLE_COUNT }, (_, i) => {
    const s1 = ((i * 73 + 19) % 100) / 100;
    const s2 = ((i * 41 + 7) % 100) / 100;
    const s3 = ((i * 97 + 31) % 100) / 100;
    const r = (0.15 + Math.sqrt(s1) * 0.72) * (TANK_R_IN - 0.25);
    const theta = s2 * Math.PI * 2;
    return {
      baseX: Math.sin(theta) * r * 0.78 + 0.14,
      baseZ: Math.cos(theta) * r * 0.72 + 0.1,
      phase: s3,
      speed: 0.12 + s1 * 0.14,
      scale: 0.4 + s2 * 0.5,
      wobbleFreq: 1.5 + s3 * 1.4,
    };
  });

  const SUCTION_TRACER_COUNT = 18;
  const tracerGeo = new THREE.SphereGeometry(0.02, 6, 6);
  const tracerMat = new THREE.MeshBasicMaterial({
    color: 0xc2f5ff,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const suctionStreamInst = new THREE.InstancedMesh(tracerGeo, tracerMat, SUCTION_TRACER_COUNT);
  suctionStreamInst.frustumCulled = false;
  suctionStreamInst.renderOrder = 3;
  waterGroup.add(suctionStreamInst);

  const suctionSeeds = Array.from({ length: SUCTION_TRACER_COUNT }, (_, i) => {
    const s1 = ((i * 53 + 11) % 100) / 100;
    const s2 = ((i * 83 + 29) % 100) / 100;
    const angle = (s1 - 0.5) * 1.65;
    const elev = (s2 - 0.42) * 0.75;
    return {
      phase: (i / SUCTION_TRACER_COUNT + s1 * 0.15) % 1,
      startX: -0.25 + s1 * 0.55,
      startY: 1.05 + elev,
      startZ: 0.15 + Math.sin(angle) * 0.65,
      speed: 0.65 + s2 * 0.45,
      scale: 0.7 + s1 * 0.5,
    };
  });

  // Zero-GC scratch objects
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const mat4 = new THREE.Matrix4();

  function updateWaterEffects(input: WaterUpdateInput): void {
    const {
      dt,
      elapsedSec,
      levelFracCur,
      curInlet,
      curOutlet,
      curDrainFlow,
      inletVelMs,
      outletVelMs,
      netLmin,
      speedRatio,
      bubblePhase,
    } = input;

    const waterH = levelFracCur * FULL_WATER_HEIGHT;
    const waterTopY = LEVEL_ZERO_Y + waterH;
    const hasWater = waterH > 0.004;

    waterColumn.visible = hasWater;
    waterColumn.scale.y = Math.max(0.005, waterH - 0.008);
    waterCore.visible = waterH > 0.015;
    waterCore.scale.y = Math.max(0.005, waterH - 0.02);
    sightGlassWaterMesh.visible = hasWater;
    sightGlassWaterMesh.scale.y = Math.max(0.005, waterH);
    waterSurface.visible = waterH > 0.002;
    waterSurface.position.y = waterTopY;
    meniscusRing.visible = hasWater;
    meniscusRing.position.y = waterTopY + 0.006;

    levelMarker.position.y = waterTopY;
    anchors.level.position.y = waterTopY;
    tankGlowLight.position.y = LEVEL_ZERO_Y + Math.max(0.1, waterH) * 0.55;
    tankGlowLight.intensity = hasWater ? 3.2 + levelFracCur * 2.8 : 0.6;

    const inletNorm = Math.min(1.3, curInlet / 120);
    const outletNorm = Math.min(1.3, curOutlet / 110);
    const drainNorm = Math.min(1.2, curDrainFlow / 45);
    const sPos = waterSurface.geometry.attributes.position;
    const pourAmp = (inletNorm > 0.02 ? 0.006 + inletNorm * 0.024 : 0.002) + ((netLmin ?? 0) > 1 ? 0.004 : 0);
    const drawDepth = (outletNorm * 0.022 + drainNorm * 0.012) * Math.min(1.6, 0.55 / Math.max(0.25, levelFracCur + 0.2));
    const swirlPhase = elapsedSec * (2.6 + outletNorm * 4.5);

    for (let i = 0; i < sPos.count; i++) {
      const bx = surfKeep[i].x;
      const bz = surfKeep[i].z;
      const wallRatio = surfKeep[i].r / surfRadiusMax;
      const distInlet = Math.hypot(bx, bz - 0.08);
      const distOutlet = Math.hypot(bx + 0.92, bz - 0.14);

      const inletRipple =
        Math.sin(distInlet * 8.4 - elapsedSec * (3.5 + inletNorm * 3.8)) *
        pourAmp *
        Math.exp(-distInlet * 0.85);
      const ambientWave =
        Math.cos(bx * 3.8 + elapsedSec * 2.2) * (0.003 + 0.004 * Math.max(inletNorm, speedRatio * 0.4));
      const outletSink =
        drawDepth > 0.001
          ? -drawDepth *
            Math.exp(-distOutlet * 2.6) *
            (0.85 + 0.15 * Math.sin(swirlPhase + Math.atan2(bz - 0.14, bx + 0.92) * 2))
          : 0;
      const wallMeniscus = 0.011 * Math.pow(wallRatio, 5);
      sPos.setY(i, inletRipple + ambientWave + outletSink + wallMeniscus);
    }
    sPos.needsUpdate = true;
    waterSurface.geometry.computeVertexNormals();

    pourMesh.visible = inletNorm > 0.03 && waterTopY < POUR_TOP_Y - 0.05;
    splashRing.visible = inletNorm > 0.03 && hasWater;
    splashRingOuter.visible = inletNorm > 0.12 && hasWater;
    if (pourMesh.visible) {
      const pourSpanRatio = Math.max(0.06, (POUR_TOP_Y - waterTopY) / (POUR_TOP_Y - POUR_BASE_Y));
      pourMesh.scale.set(0.45 + 0.52 * inletNorm, pourSpanRatio, 0.45 + 0.52 * inletNorm);
      pourMesh.position.y = POUR_TOP_Y * (1 - pourSpanRatio);
      mats.pourTex.offset.y -= dt * (1.2 + inletVelMs * 1.65);
      mats.matPourStream.opacity = Math.min(0.9, 0.28 + inletNorm * 0.56);
    }
    if (splashRing.visible) {
      splashRing.position.y = waterTopY + 0.015;
      const spPulse = 0.85 + Math.sin(elapsedSec * (6.5 + inletNorm * 4)) * 0.18;
      splashRing.scale.setScalar(spPulse * Math.max(0.45, inletNorm));
      splashRingOuter.position.y = waterTopY + 0.012;
      const spOutPulse = 0.85 + ((elapsedSec * (0.9 + inletNorm * 0.8)) % 1) * 0.65;
      splashRingOuter.scale.setScalar(spOutPulse * Math.max(0.55, inletNorm));
    }

    outletVortexRing.visible = (outletNorm > 0.05 || drainNorm > 0.08) && hasWater;
    if (outletVortexRing.visible) {
      outletVortexRing.position.set(
        drainNorm > outletNorm ? 0.62 : -0.92,
        waterTopY + 0.012,
        drainNorm > outletNorm ? 0.96 : 0.14
      );
      outletVortexRing.rotation.z = -swirlPhase;
      const vScale = Math.max(
        0.4,
        Math.max(outletNorm, drainNorm) * (0.85 + 0.15 * Math.sin(elapsedSec * 6.0))
      );
      outletVortexRing.scale.setScalar(vScale);
    }

    inletBubbleInst.visible = inletNorm > 0.03 && waterH > 0.08;
    if (inletBubbleInst.visible) {
      const plungeDepth = Math.min(waterH - 0.05, 0.35 + inletNorm * 0.85);
      for (let i = 0; i < INLET_BUBBLE_COUNT; i++) {
        const s = inletBubbleSeeds[i];
        const prog = (s.phase + elapsedSec * s.speed * (0.5 + inletNorm * 0.7)) % 1;
        const by = waterTopY - plungeDepth * s.depthFrac * (1 - prog) - 0.025;
        const radialExpand = 0.65 + prog * (0.7 + inletNorm * 0.45);
        const wob = Math.sin(elapsedSec * 3.4 + i) * 0.028;
        pos.set(s.dx * radialExpand + wob, Math.max(LEVEL_ZERO_Y + 0.03, by), s.dz);
        quat.identity();
        const sc = s.scale * Math.min(1.2, 0.6 + inletNorm * 0.5) * (by > waterTopY - 0.02 ? 0.001 : 1);
        scale.setScalar(sc);
        mat4.compose(pos, quat, scale);
        inletBubbleInst.setMatrixAt(i, mat4);
      }
      inletBubbleInst.instanceMatrix.needsUpdate = true;
    }

    bubbleInst.visible = waterH > 0.06;
    if (bubbleInst.visible) {
      const bSpan = Math.max(0.06, waterH - 0.08);
      for (let i = 0; i < BUBBLE_COUNT; i++) {
        const s = bubbleSeeds[i];
        const prog = (s.phase + bubblePhase * s.speed) % 1;
        const by = LEVEL_ZERO_Y + 0.04 + prog * bSpan;
        const wob = Math.sin(elapsedSec * s.wobbleFreq + i) * 0.03;
        pos.set(s.baseX + wob, by, s.baseZ + Math.cos(elapsedSec * s.wobbleFreq + i) * 0.025);
        quat.identity();
        const sc = s.scale * (by > waterTopY - 0.03 ? 0.001 : 1);
        scale.setScalar(sc);
        mat4.compose(pos, quat, scale);
        bubbleInst.setMatrixAt(i, mat4);
      }
      bubbleInst.instanceMatrix.needsUpdate = true;
    }

    suctionStreamInst.visible = outletNorm > 0.04 && waterH > 0.08;
    if (suctionStreamInst.visible) {
      const drawVel = 0.45 + outletVelMs * 1.15;
      for (let i = 0; i < SUCTION_TRACER_COUNT; i++) {
        const s = suctionSeeds[i];
        const prog = (s.phase + elapsedSec * s.speed * drawVel) % 1;
        const ease = prog * prog;
        const tx = THREE.MathUtils.lerp(s.startX, -1.34, ease);
        const targetY = Math.min(waterTopY - 0.04, 0.88);
        const sy = Math.min(waterTopY - 0.05, s.startY);
        const ty = THREE.MathUtils.lerp(sy, targetY, ease);
        const tz = THREE.MathUtils.lerp(s.startZ, 0.15, ease);
        pos.set(tx, Math.max(LEVEL_ZERO_Y + 0.03, ty), tz);
        quat.identity();
        const fade = Math.sin(prog * Math.PI);
        scale.set(s.scale * (1.2 + ease * 1.4) * fade, s.scale * 0.7 * fade, s.scale * 0.7 * fade);
        mat4.compose(pos, quat, scale);
        suctionStreamInst.setMatrixAt(i, mat4);
      }
      suctionStreamInst.instanceMatrix.needsUpdate = true;
    }
  }

  return { updateWaterEffects };
}
