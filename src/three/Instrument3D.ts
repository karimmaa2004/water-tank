import * as THREE from "three";
import type { MaterialRegistry } from "./materials.ts";

export interface SensorQualityLike {
  quality: string;
}

export interface FlowMeterHandle {
  group: THREE.Group;
  lcdBar: THREE.Mesh;
  lcdBarMat: THREE.MeshBasicMaterial;
  ledMat: THREE.MeshBasicMaterial;
}

export interface PressureGaugeHandle {
  group: THREE.Group;
  needle: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
}

export interface LevelSwitchHandle {
  group: THREE.Group;
  ledMat: THREE.MeshBasicMaterial;
}

export function sensorQualityColorHex(sensor: SensorQualityLike | null | undefined): number {
  if (!sensor || sensor.quality === "GOOD") return 0x16c749;
  return sensor.quality === "BAD" ? 0xef4444 : 0xf59e0b;
}

export function buildFlowMeter(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3
): FlowMeterHandle {
  const g = new THREE.Group();
  g.position.copy(pos);

  const spool = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.38, 22), mats.matMotorBlue);
  spool.rotation.z = Math.PI / 2;

  [-0.195, 0.195].forEach((fx) => {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, 0.038, 22), mats.matBrushedSteel);
    fl.rotation.z = Math.PI / 2;
    fl.position.x = fx;
    const gk = new THREE.Mesh(new THREE.CylinderGeometry(0.258, 0.258, 0.012, 22), mats.matGasketEPDM);
    gk.rotation.z = Math.PI / 2;
    gk.position.x = fx + (fx > 0 ? 0.02 : -0.02);
    g.add(fl, gk);
  });

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.22, 12), mats.matDarkSteel);
  neck.position.y = 0.26;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.2), mats.matDarkSteel);
  head.position.y = 0.42;

  const gland = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.06, 10), mats.matBrass);
  gland.rotation.x = Math.PI / 2;
  gland.position.set(0, 0.42, -0.115);

  const lcd = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x0b3556 })
  );
  lcd.position.set(0, 0.42, 0.102);

  const lcdBarMat = new THREE.MeshBasicMaterial({ color: 0x38d0ff });
  const lcdBar = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.03), lcdBarMat);
  lcdBar.position.set(0, 0.44, 0.104);

  const ledMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8), ledMat);
  led.position.set(0.105, 0.51, 0.085);

  g.add(spool, neck, head, gland, lcd, lcdBar, led);
  parent.add(g);
  return { group: g, lcdBar, lcdBarMat, ledMat };
}

export function buildPressureGauge(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  rotY = 0
): PressureGaugeHandle {
  const g = new THREE.Group();
  g.position.copy(pos);
  g.rotation.y = rotY;

  const rootValve = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.065, 6), mats.matBrass);
  rootValve.position.y = 0.032;
  const rootHandle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.022, 0.022), mats.matSafetyYellow);
  rootHandle.position.set(0.035, 0.045, 0);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.2, 12), mats.matDarkSteel);
  stem.position.y = 0.14;
  const siphonLoop = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.014, 8, 16), mats.matBrushedSteel);
  siphonLoop.position.set(0.042, 0.14, 0);

  const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.082, 24), mats.matBrushedSteel);
  casing.rotation.x = Math.PI / 2;
  casing.position.y = 0.34;
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.016, 10, 26), mats.matBrushedSteel);
  bezel.position.set(0, 0.34, 0.044);

  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.15, 24),
    new THREE.MeshBasicMaterial({ map: mats.dialTex })
  );
  face.position.set(0, 0.34, 0.042);

  const needlePivot = new THREE.Group();
  needlePivot.position.set(0, 0.34, 0.046);
  const needle = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.11, 0.008),
    new THREE.MeshBasicMaterial({ color: 0xd32f2f })
  );
  needle.position.y = 0.042;
  needlePivot.add(needle);

  const glassLens = new THREE.Mesh(new THREE.CircleGeometry(0.155, 24), mats.matIndustrialGlass);
  glassLens.position.set(0, 0.34, 0.053);
  glassLens.renderOrder = 4;

  const ledMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), ledMat);
  led.position.set(0.13, 0.47, 0.04);

  g.add(rootValve, rootHandle, stem, siphonLoop, casing, bezel, face, needlePivot, glassLens, led);
  parent.add(g);
  return { group: g, needle: needlePivot, ledMat };
}

export function buildLevelSwitch(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  tankRadiusOut: number,
  theta: number,
  yPos: number
): LevelSwitchHandle {
  const g = new THREE.Group();
  g.position.set(Math.sin(theta) * tankRadiusOut, yPos, Math.cos(theta) * tankRadiusOut);
  g.rotation.y = theta;

  const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.12, 16), mats.matBrushedSteel);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = 0.04;

  const probe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 10), mats.matBrushedSteel);
  probe.rotation.x = Math.PI / 2;
  probe.position.z = -0.11;

  const box = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.15, 16), mats.matDarkSteel);
  box.rotation.x = Math.PI / 2;
  box.position.z = 0.16;

  const ledMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), ledMat);
  led.position.set(0, 0.06, 0.17);

  g.add(boss, probe, box, led);
  parent.add(g);
  return { group: g, ledMat };
}
