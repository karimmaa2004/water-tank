import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  addContactShadow,
  createMaterialRegistry,
  type MaterialRegistry,
} from "./materials.ts";

export interface SceneAnchors {
  inlet: THREE.Object3D;
  level: THREE.Object3D;
  pump: THREE.Object3D;
  valve: THREE.Object3D;
  outlet: THREE.Object3D;
  tankTop: THREE.Object3D;
  skid: THREE.Object3D;
  lt101: THREE.Object3D;
  lsh101: THREE.Object3D;
  lsl101: THREE.Object3D;
  pt101: THREE.Object3D;
  tt101: THREE.Object3D;
  drain: THREE.Object3D;
  mcc: THREE.Object3D;
}

export interface SceneContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  tankGlowLight: THREE.PointLight;
  mats: MaterialRegistry;
  machineRoot: THREE.Group;
  anchors: SceneAnchors;
}

export function createSceneContext(
  canvas: HTMLCanvasElement,
  isSoftwareGl: boolean
): SceneContext {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xadb8c4);
  scene.fog = new THREE.Fog(0xadb8c4, 15, 38);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(
    30,
    window.innerWidth / window.innerHeight,
    0.1,
    100
  );
  camera.position.set(0.15, 3.85, 12.5);

  const hemiLight = new THREE.HemisphereLight(0xf1f7ff, 0x62707d, 0.98);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.35);
  keyLight.position.set(7.8, 12.0, 8.8);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 32;
  keyLight.shadow.camera.left = -8.5;
  keyLight.shadow.camera.right = 8.5;
  keyLight.shadow.camera.top = 7.5;
  keyLight.shadow.camera.bottom = -4.5;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xd7ecff, 0.92);
  fillLight.position.set(-8.0, 5.2, 9.2);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xbbe0ff, 1.25);
  rimLight.position.set(-8.5, 7.8, -6.8);
  scene.add(rimLight);

  const tankGlowLight = new THREE.PointLight(0x1fc8ff, 4.8, 7.5, 1.35);
  tankGlowLight.position.set(-0.2, 2.0, 0.45);
  scene.add(tankGlowLight);

  const mats = createMaterialRegistry(
    renderer.capabilities.getMaxAnisotropy(),
    isSoftwareGl
  );

  // Industrial Warehouse Bay, Drainage Trench & High-Bay Fixtures
  const hallGroup = new THREE.Group();
  scene.add(hallGroup);

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(72, 48),
    new THREE.MeshStandardMaterial({
      color: 0xc2cbd4,
      map: mats.floorTex,
      bumpMap: mats.floorTex,
      bumpScale: 0.006,
      metalness: 0.14,
      roughness: 0.42,
    })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  hallGroup.add(floorMesh);

  const hazardMat = new THREE.MeshStandardMaterial({
    color: 0xdba31c,
    roughness: 0.48,
    metalness: 0.1,
  });
  const hzFront = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.004, 0.08), hazardMat);
  hzFront.position.set(-0.2, 0.002, 2.98);
  const hzBack = hzFront.clone();
  hzBack.position.z = -2.68;
  const hzLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.004, 5.74), hazardMat);
  hzLeft.position.set(-5.71, 0.002, 0.15);
  const hzRight = hzLeft.clone();
  hzRight.position.x = 5.31;
  hallGroup.add(hzFront, hzBack, hzLeft, hzRight);

  const trenchGroup = new THREE.Group();
  trenchGroup.position.set(-0.2, 0, 2.66);
  hallGroup.add(trenchGroup);

  const trenchWell = new THREE.Mesh(
    new THREE.BoxGeometry(10.6, 0.012, 0.34),
    new THREE.MeshStandardMaterial({ color: 0x16202a, roughness: 0.35, metalness: 0.25 })
  );
  trenchWell.position.set(0, 0.006, 0);
  trenchWell.receiveShadow = true;
  trenchGroup.add(trenchWell);

  [-0.185, 0.185].forEach((tz) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(10.7, 0.028, 0.036), mats.matGalvanized);
    rail.position.set(0, 0.014, tz);
    rail.receiveShadow = true;
    trenchGroup.add(rail);
  });
  [-5.33, 5.33].forEach((tx) => {
    const endCap = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.028, 0.4), mats.matGalvanized);
    endCap.position.set(tx, 0.014, 0);
    trenchGroup.add(endCap);
  });

  const grateCount = 44;
  const grateGeo = new THREE.BoxGeometry(0.055, 0.014, 0.33);
  const grateInst = new THREE.InstancedMesh(grateGeo, mats.matGalvanized, grateCount);
  grateInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let gi = 0; gi < grateCount; gi++) {
    dummy.position.set(-5.16 + (gi / (grateCount - 1)) * 10.32, 0.021, 0);
    dummy.updateMatrix();
    grateInst.setMatrixAt(gi, dummy.matrix);
  }
  grateInst.instanceMatrix.needsUpdate = true;
  grateInst.computeBoundingSphere();
  trenchGroup.add(grateInst);

  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(72, 18),
    new THREE.MeshStandardMaterial({ color: 0x9aa6b3, roughness: 0.85, metalness: 0.08 })
  );
  backWall.position.set(0, 9, -14.5);
  hallGroup.add(backWall);

  const colGeo = new THREE.BoxGeometry(0.42, 13.5, 0.55);
  const colMat = new THREE.MeshStandardMaterial({ color: 0x5c6874, metalness: 0.48, roughness: 0.52 });
  const trussMat = new THREE.MeshStandardMaterial({ color: 0x4f5a66, metalness: 0.55, roughness: 0.48 });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });

  for (let ix = -3; ix <= 3; ix++) {
    const x = ix * 6.5;
    const col = new THREE.Mesh(colGeo, colMat);
    col.position.set(x, 6.75, -13.2);
    hallGroup.add(col);
    const colFoot = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.78), mats.matPadConcrete);
    colFoot.position.set(x, 0.07, -13.2);
    hallGroup.add(colFoot);

    const ceilingBeam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.45, 22), trussMat);
    ceilingBeam.position.set(x, 11.4, -3.5);
    hallGroup.add(ceilingBeam);
  }

  for (let iz = 0; iz < 3; iz++) {
    const z = -10.5 + iz * 4.5;
    const crossGirder = new THREE.Mesh(new THREE.BoxGeometry(44, 0.35, 0.32), trussMat);
    crossGirder.position.set(0, 11.1, z);
    hallGroup.add(crossGirder);

    for (let lx = -2; lx <= 2; lx++) {
      const fx = lx * 4.8;
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.09, 0.72), trussMat);
      shroud.position.set(fx, 10.88, z);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.04, 0.62), ledMat);
      panel.position.set(fx, 10.82, z);
      const rodL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8), mats.matGalvanized);
      rodL.position.set(fx - 0.65, 11.0, z);
      const rodR = rodL.clone();
      rodR.position.x = fx + 0.65;
      hallGroup.add(shroud, panel, rodL, rodR);
    }
  }

  const bayDoorMat = new THREE.MeshStandardMaterial({ color: 0x828e9b, metalness: 0.3, roughness: 0.65 });
  for (let bx = -2; bx <= 2; bx++) {
    if (bx === 0) continue;
    const door = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.4, 0.16), bayDoorMat);
    door.position.set(bx * 6.5, 2.7, -14.35);
    hallGroup.add(door);
  }

  const rackPositions: Array<[number, number]> = [
    [-10.5, -10.2],
    [9.8, -10.4],
  ];
  rackPositions.forEach(([rx, rz]) => {
    const bollardBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 14), mats.matDarkSteel);
    bollardBase.position.set(rx, 0.02, rz);
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.3, 14), mats.matSafetyYellow);
    bollard.position.set(rx, 0.67, rz);
    addContactShadow(hallGroup, mats.matContactShadow, rx, 0.003, rz, 0.65, 0.65, 0.36);
    hallGroup.add(bollardBase, bollard);
    const rackPost = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.8, 1.1), colMat);
    rackPost.position.set(rx + (rx < 0 ? -1.4 : 1.4), 1.9, rz - 1.5);
    addContactShadow(
      hallGroup,
      mats.matContactShadow,
      rx + (rx < 0 ? -1.4 : 1.4),
      0.003,
      rz - 1.5,
      3.1,
      1.7,
      0.34
    );
    hallGroup.add(rackPost);
  });

  // Machine Root & 3D World Anchors
  const machineRoot = new THREE.Group();
  scene.add(machineRoot);

  const anchors: SceneAnchors = {
    inlet: new THREE.Object3D(),
    level: new THREE.Object3D(),
    pump: new THREE.Object3D(),
    valve: new THREE.Object3D(),
    outlet: new THREE.Object3D(),
    tankTop: new THREE.Object3D(),
    skid: new THREE.Object3D(),
    lt101: new THREE.Object3D(),
    lsh101: new THREE.Object3D(),
    lsl101: new THREE.Object3D(),
    pt101: new THREE.Object3D(),
    tt101: new THREE.Object3D(),
    drain: new THREE.Object3D(),
    mcc: new THREE.Object3D(),
  };

  // Concrete Equipment Foundation Plinth & Structural Steel I-Beam Skid
  const skidGroup = new THREE.Group();
  machineRoot.add(skidGroup);

  addContactShadow(skidGroup, mats.matContactShadow, -0.2, 0.003, 0, 10.6, 5.5, 0.45);

  const concretePad = new THREE.Mesh(new THREE.BoxGeometry(9.85, 0.08, 4.78), mats.matPadConcrete);
  concretePad.position.set(-0.2, 0.04, 0);
  concretePad.castShadow = true;
  concretePad.receiveShadow = true;
  skidGroup.add(concretePad);

  const concreteCap = new THREE.Mesh(new THREE.BoxGeometry(9.72, 0.025, 4.66), mats.matPadConcrete);
  concreteCap.position.set(-0.2, 0.092, 0);
  concreteCap.receiveShadow = true;
  skidGroup.add(concreteCap);

  const railFront = new THREE.Mesh(new THREE.BoxGeometry(9.46, 0.1, 0.14), mats.matPaintedSteel);
  railFront.position.set(-0.2, 0.15, 2.13);
  railFront.castShadow = true;
  railFront.receiveShadow = true;
  const railBack = railFront.clone();
  railBack.position.z = -2.13;
  const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 4.4), mats.matPaintedSteel);
  railLeft.position.set(-4.86, 0.15, 0);
  railLeft.castShadow = true;
  const railRight = railLeft.clone();
  railRight.position.x = 4.46;
  skidGroup.add(railFront, railBack, railLeft, railRight);

  [-4.15, -3.22, -2.25, -1.05, 0.65, 2.53, 4.15].forEach((cx) => {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.095, 4.18), mats.matPaintedSteel);
    cross.position.set(cx, 0.15, 0);
    skidGroup.add(cross);
  });

  const skidBase = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.045, 4.4), mats.matSkidConcreteSteel);
  skidBase.position.set(-0.2, 0.2175, 0);
  skidBase.castShadow = true;
  skidBase.receiveShadow = true;
  skidGroup.add(skidBase);

  const skidTrim = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.04, 4.5), mats.matPaintedSteel);
  skidTrim.position.set(-0.2, 0.22, 0);
  skidGroup.add(skidTrim);

  const yellowEdgeFront = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.055, 0.11), mats.matSafetyYellow);
  yellowEdgeFront.position.set(3.2, 0.23, 2.21);
  skidGroup.add(yellowEdgeFront);

  const yellowEdgeRight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 4.5), mats.matSafetyYellow);
  yellowEdgeRight.position.set(4.51, 0.23, 0);
  skidGroup.add(yellowEdgeRight);

  const skidAnchorPositions: Array<[number, number]> = [
    [-4.75, 2.26], [-2.55, 2.26], [-0.2, 2.26], [2.15, 2.26], [4.35, 2.26],
    [-4.75, -2.26], [-2.55, -2.26], [-0.2, -2.26], [2.15, -2.26], [4.35, -2.26],
  ];
  const clipPlateGeo = new THREE.BoxGeometry(0.2, 0.03, 0.18);
  const clipBoltGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.075, 6);
  const clipInst = new THREE.InstancedMesh(clipPlateGeo, mats.matGalvanized, skidAnchorPositions.length);
  const clipBoltInst = new THREE.InstancedMesh(clipBoltGeo, mats.matBrushedSteel, skidAnchorPositions.length);
  skidAnchorPositions.forEach(([ax, az], idx) => {
    dummy.position.set(ax, 0.115, az);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    clipInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(ax, 0.14, az);
    dummy.updateMatrix();
    clipBoltInst.setMatrixAt(idx, dummy.matrix);
  });
  clipInst.instanceMatrix.needsUpdate = true;
  clipBoltInst.instanceMatrix.needsUpdate = true;
  skidGroup.add(clipInst, clipBoltInst);

  anchors.skid.position.set(2.35, 0.24, 2.15);
  skidGroup.add(anchors.skid);

  return {
    renderer,
    scene,
    camera,
    tankGlowLight,
    mats,
    machineRoot,
    anchors,
  };
}
