import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CAMERA_PRESETS, type CameraViewId } from "../shared/constants.ts";

export interface CameraSimulationState {
  cameraView: CameraViewId;
  cameraTransitionActive: boolean;
  cameraNeedsSync: boolean;
}

export interface CameraManager {
  controls: OrbitControls;
  updateCamera: (
    dt: number,
    elapsedSec: number,
    cameraMode: "AUTO" | "MANUAL",
    camState: CameraSimulationState
  ) => void;
  resize: (width: number, height: number) => void;
  setEnabled: (enabled: boolean) => void;
}

export function createCameraManager(
  renderer: THREE.WebGLRenderer,
  camera: THREE.PerspectiveCamera,
  isSoftwareGl: boolean,
  onUserOrbitStart: () => void
): CameraManager {
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.minDistance = 2.1;
  controls.maxDistance = 26;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(-0.2, 2.35, 0);

  controls.addEventListener("start", onUserOrbitStart);

  const camTargetVec = new THREE.Vector3();
  const camPosVec = new THREE.Vector3();

  function updateCamera(
    dt: number,
    elapsedSec: number,
    cameraMode: "AUTO" | "MANUAL",
    camState: CameraSimulationState
  ): void {
    if (cameraMode === "AUTO") {
      const az = Math.sin(elapsedSec * 0.22) * 0.14;
      const el = 0.12 + Math.cos(elapsedSec * 0.17) * 0.025;
      const dist = 12.2;
      camTargetVec.set(-0.2, 2.35, 0);
      const cosEl = Math.cos(el);
      camPosVec.set(
        -0.2 + Math.sin(az) * cosEl * dist,
        2.35 + Math.sin(el) * dist,
        Math.cos(az) * cosEl * dist
      );
      if (camState.cameraNeedsSync) {
        controls.target.copy(camTargetVec);
        camera.position.copy(camPosVec);
        camState.cameraNeedsSync = false;
      } else {
        const camLambda = isSoftwareGl ? 10 : 5.0;
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camTargetVec.x, camLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camTargetVec.y, camLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camTargetVec.z, camLambda, dt);
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camPosVec.x, camLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camPosVec.y, camLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camPosVec.z, camLambda, dt);
      }
    } else if (camState.cameraTransitionActive) {
      const preset = CAMERA_PRESETS[camState.cameraView];
      if (preset && preset.pos && preset.target) {
        camPosVec.set(preset.pos[0], preset.pos[1], preset.pos[2]);
        camTargetVec.set(preset.target[0], preset.target[1], preset.target[2]);
        const camLambda = isSoftwareGl ? 12 : 6.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, camPosVec.x, camLambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, camPosVec.y, camLambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, camPosVec.z, camLambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, camTargetVec.x, camLambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, camTargetVec.y, camLambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, camTargetVec.z, camLambda, dt);
        if (
          camera.position.distanceToSquared(camPosVec) < 0.0004 &&
          controls.target.distanceToSquared(camTargetVec) < 0.0004
        ) {
          camera.position.copy(camPosVec);
          controls.target.copy(camTargetVec);
          camState.cameraTransitionActive = false;
        }
      } else {
        camState.cameraTransitionActive = false;
      }
    }
    controls.update();
  }

  function resize(width: number, height: number): void {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
  }

  function setEnabled(enabled: boolean): void {
    controls.enabled = enabled;
  }

  return { controls, updateCamera, resize, setEnabled };
}
