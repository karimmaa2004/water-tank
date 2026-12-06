import * as THREE from "three";
import type { MaterialRegistry } from "./materials.ts";

export interface ValveVisualState {
  openingFrac: number;
  fault?: boolean;
  state: string;
}

export interface IsolationValveHandle {
  group: THREE.Group;
  wheel: THREE.Group;
  stem: THREE.Mesh;
  ledMat: THREE.MeshBasicMaterial;
  baseStemY: number;
}

export interface ControlValveHandle {
  group: THREE.Group;
  stem: THREE.Mesh;
  indicator: THREE.Mesh;
  statusRingMat: THREE.MeshBasicMaterial;
  handwheel: THREE.Group | null;
}

export function valveStateColorHex(valve: ValveVisualState | null | undefined): number {
  if (!valve) return 0xef4444;
  if (valve.state === "FAULT" || valve.fault) return 0xff1744;
  if (valve.state === "OPEN") return 0x16c749;
  if (valve.state === "OPENING") return 0x29b6f6;
  if (valve.state === "CLOSING") return 0xf59e0b;
  if (valve.state === "PARTIALLY_OPEN") return 0x10b981;
  return 0xef4444;
}

export function buildIsolationValve(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  verticalPipe = false,
  wheelMat: THREE.Material = mats.matValveRed
): IsolationValveHandle {
  const g = new THREE.Group();
  g.position.copy(pos);
  if (verticalPipe) g.rotation.z = Math.PI / 2;

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.28, 18), mats.matDarkSteel);
  body.rotation.z = Math.PI / 2;

  [-0.145, 0.145].forEach((fx) => {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.036, 20), mats.matBrushedSteel);
    fl.rotation.z = Math.PI / 2;
    fl.position.x = fx;
    const gk = new THREE.Mesh(new THREE.CylinderGeometry(0.238, 0.238, 0.012, 20), mats.matGasketEPDM);
    gk.rotation.z = Math.PI / 2;
    gk.position.x = fx + (fx > 0 ? 0.02 : -0.02);
    g.add(fl, gk);
  });

  const bonnetFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.045, 16), mats.matBrushedSteel);
  bonnetFlange.position.y = 0.14;
  const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.2, 16), mats.matBrushedSteel);
  bonnet.position.y = 0.25;
  const glandNut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 6), mats.matBrass);
  glandNut.position.y = 0.36;

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.24, 12), mats.matBrushedSteel);
  stem.position.y = 0.42;

  const wheelGroup = new THREE.Group();
  wheelGroup.position.y = 0.42;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.024, 10, 22), wheelMat);
  rim.rotation.x = Math.PI / 2;
  const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.03), wheelMat);
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.32), wheelMat);
  wheelGroup.add(rim, spoke1, spoke2);

  const ledMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), ledMat);
  led.position.set(0.12, 0.22, 0.13);

  g.add(body, bonnetFlange, bonnet, glandNut, stem, wheelGroup, led);
  parent.add(g);
  return { group: g, wheel: wheelGroup, stem, ledMat, baseStemY: 0.38 };
}

export function buildControlValve(
  parent: THREE.Object3D,
  mats: MaterialRegistry,
  pos: THREE.Vector3,
  withHandwheel = false
): ControlValveHandle {
  const g = new THREE.Group();
  g.position.copy(pos);

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 18, 16), mats.matBrushedSteel);
  [-0.22, 0.22].forEach((fx) => {
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.042, 20), mats.matBrushedSteel);
    fl.rotation.z = Math.PI / 2;
    fl.position.x = fx;
    const gk = new THREE.Mesh(new THREE.CylinderGeometry(0.248, 0.248, 0.014, 20), mats.matGasketEPDM);
    gk.rotation.z = Math.PI / 2;
    gk.position.x = fx + (fx > 0 ? 0.022 : -0.022);
    g.add(fl, gk);
  });

  const bonnet = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.16, 16), mats.matDarkSteel);
  bonnet.position.y = 0.2;

  const yokeColL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.04), mats.matDarkSteel);
  yokeColL.position.set(-0.09, 0.38, 0);
  const yokeColR = yokeColL.clone();
  yokeColR.position.x = 0.09;

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.28, 12), mats.matBrushedSteel);
  stem.position.y = 0.36;

  const indicator = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.034, 0.08), mats.matSafetyYellow);
  indicator.position.y = 0.36;

  const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.26, 0.22, 20), mats.matValveActuatorBlue);
  dome.position.y = 0.58;
  dome.castShadow = true;

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5),
    mats.matValveActuatorBlue
  );
  cap.position.y = 0.69;

  const positioner = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), mats.matValveActuatorBlue);
  positioner.position.set(0.24, 0.56, 0);

  const posGland = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.06, 10), mats.matBrass);
  posGland.rotation.x = Math.PI / 2;
  posGland.position.set(0.24, 0.56, -0.105);

  const posGauge = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.028, 14), mats.matBrushedSteel);
  posGauge.rotation.x = Math.PI / 2;
  posGauge.position.set(0.24, 0.57, 0.095);

  const statusRingMat = new THREE.MeshBasicMaterial({ color: 0x16c749 });
  const statusRing = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.02, 8, 24), statusRingMat);
  statusRing.rotation.x = Math.PI / 2;
  statusRing.position.y = 0.69;

  g.add(
    body,
    bonnet,
    yokeColL,
    yokeColR,
    stem,
    indicator,
    dome,
    cap,
    positioner,
    posGland,
    posGauge,
    statusRing
  );

  let handwheel: THREE.Group | null = null;
  if (withHandwheel) {
    handwheel = new THREE.Group();
    handwheel.position.y = 0.84;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.024, 10, 22), mats.matDarkSteel);
    rim.rotation.x = Math.PI / 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.044), mats.matSafetyYellow);
    handwheel.add(rim, bar);
    g.add(handwheel);
  }

  parent.add(g);
  return { group: g, stem, indicator, statusRingMat, handwheel };
}
