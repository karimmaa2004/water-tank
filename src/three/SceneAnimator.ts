import * as THREE from "three";
import type { SensorChannel, SensorsMap, SensorsSummary, ValveMap } from "../shared/types/hydraulic.ts";
import type { CameraManager, CameraSimulationState } from "./CameraManager.ts";
import { sensorQualityColorHex } from "./Instrument3D.ts";
import type { PipeNetworkHandles } from "./PipeNetwork3D.ts";
import type { Pump3DHandle } from "./Pump3D.ts";
import type { SceneContext } from "./SceneManager.ts";
import type { Tank3DHandle } from "./Tank3D.ts";
import { valveStateColorHex, type IsolationValveHandle } from "./Valve3D.ts";
import type { WaterEffectsHandle } from "./WaterEffects.ts";

export interface Scene3DUpdateInput {
  dt: number;
  elapsedSec: number;
  shaftAngle: number;
  flowPhase: number;
  bubblePhase: number;
  speedRatio: number;
  operatingState: string;
  levelFracCur: number;
  curInlet: number;
  curOutlet: number;
  curRecirc: number;
  curDrainFlow: number;
  inletVelMs: number;
  outletVelMs: number;
  netLmin: number | null;
  hasPrime: boolean;
  valvesList: ValveMap;
  sensors: SensorsMap;
  sensorsSummary: SensorsSummary;
  alarms: {
    HighLevel: boolean;
    LowLevel: boolean;
    HighSwitch_LSH: boolean;
    LowSwitch_LSL: boolean;
    DeadHead: boolean;
    DryRun: boolean;
    OverPressure: boolean;
    ValveFault: boolean;
  };
  cameraMode: "AUTO" | "MANUAL";
  camState: CameraSimulationState;
}

export interface SceneAnimator {
  update3D: (input: Scene3DUpdateInput) => void;
  render: () => void;
  compile: () => void;
  afterDraw: (cb: () => void, setTimerId: (id: number) => void) => void;
  dispose: () => void;
}

// Zero-GC reusable scratch objects
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _axisZ = new THREE.Vector3(0, 0, 1);

const PUMP_LED_COLORS: Record<string, number> = {
  RUNNING: 0x16c749,
  STARTING: 0x29b6f6,
  STOPPING: 0xf59e0b,
  OFF: 0x475569,
  FAULT: 0xef4444,
};

function applyIsolationValveAnim(
  ctrl: IsolationValveHandle,
  valve: { openingFrac: number; fault?: boolean; state: string },
): void {
  ctrl.wheel.rotation.y = (1 - valve.openingFrac) * Math.PI * 1.5;
  ctrl.stem.position.y = ctrl.baseStemY + valve.openingFrac * 0.14;
  ctrl.ledMat.color.setHex(valveStateColorHex(valve));
}

function lcdBarColorHex(sensor: SensorChannel): number {
  if (sensor.quality === "BAD") return 0xef4444;
  if (sensor.quality === "UNCERTAIN") return 0xf59e0b;
  return 0x38d0ff;
}

function gaugeNeedleRotZ(sensor: SensorChannel): number {
  const val = sensor.sensorValue ?? 0;
  return Math.PI * 0.75 - Math.max(-0.08, Math.min(1.08, val / 4.0)) * Math.PI * 1.5;
}

export function createSceneAnimator(deps: {
  sceneCtx: SceneContext;
  cameraManager: CameraManager;
  tank3d: Tank3DHandle;
  pump3d: Pump3DHandle;
  pipeNet: PipeNetworkHandles;
  waterEffects: WaterEffectsHandle;
}): SceneAnimator {
  const { sceneCtx, cameraManager, tank3d, pump3d, pipeNet, waterEffects } = deps;
  const { renderer, scene, camera } = sceneCtx;

  function update3D(input: Scene3DUpdateInput): void {
    const {
      dt,
      elapsedSec,
      shaftAngle,
      flowPhase,
      bubblePhase,
      speedRatio,
      operatingState,
      levelFracCur,
      curInlet,
      curOutlet,
      curRecirc,
      curDrainFlow,
      inletVelMs,
      outletVelMs,
      netLmin,
      hasPrime,
      valvesList,
      sensors,
      sensorsSummary,
      alarms,
      cameraMode,
      camState,
    } = input;

    // 1. Pump drive shaft, impeller, fan & structural vibration
    const isSpinning = speedRatio > 0.005;
    const vibAmp =
      operatingState === "FAULT"
        ? 0.0042 * Math.max(0.2, speedRatio)
        : operatingState === "STARTING" || operatingState === "STOPPING"
          ? 0.004 * speedRatio
          : 0.0024 * speedRatio * speedRatio;
    const vibY = isSpinning ? Math.sin(elapsedSec * (28 + 34 * speedRatio)) * vibAmp : 0;
    const vibZ = isSpinning ? Math.cos(elapsedSec * (22 + 29 * speedRatio)) * vibAmp * 0.6 : 0;
    pump3d.pumpGroup.position.set(0, vibY, vibZ);
    pump3d.pumpShaftGroup.rotation.x = shaftAngle;

    // 2. Functional industrial valves animated strictly from engine valve states
    applyIsolationValveAnim(pipeNet.hv100, valvesList.hv100);
    applyIsolationValveAnim(pump3d.hv101, valvesList.hv101);
    applyIsolationValveAnim(pipeNet.hv102, valvesList.hv102);
    applyIsolationValveAnim(pipeNet.hv103, valvesList.hv103);

    pipeNet.fcv101Ctrl.stem.position.y = 0.28 + valvesList.fcv101.openingFrac * 0.16;
    pipeNet.fcv101Ctrl.indicator.position.y = 0.26 + valvesList.fcv101.openingFrac * 0.17;
    pipeNet.fcv101Ctrl.statusRingMat.color.setHex(valveStateColorHex(valvesList.fcv101));

    pipeNet.fcv102Ctrl.stem.position.y = 0.28 + valvesList.fcv102.openingFrac * 0.16;
    pipeNet.fcv102Ctrl.indicator.position.y = 0.26 + valvesList.fcv102.openingFrac * 0.17;
    pipeNet.fcv102Ctrl.statusRingMat.color.setHex(valveStateColorHex(valvesList.fcv102));
    if (pipeNet.valveHandwheelGroup) {
      pipeNet.valveHandwheelGroup.rotation.y = (1 - valvesList.fcv102.openingFrac) * Math.PI * 1.4;
    }

    tank3d.drainLeverGroup.rotation.y = valvesList.dv101.openingFrac * (Math.PI * 0.5);
    tank3d.drainLedMat.color.setHex(valveStateColorHex(valvesList.dv101));
    tank3d.drainStreamMesh.visible = curDrainFlow > 0.5;
    if (tank3d.drainStreamMesh.visible) {
      const drainNorm = Math.min(1.2, curDrainFlow / 45);
      tank3d.drainStreamMesh.scale.set(0.6 + 0.4 * drainNorm, 1, 0.6 + 0.4 * drainNorm);
    }

    // 3. Level switches LSH-101 / LSL-101
    tank3d.lshSwitch.ledMat.color.setHex(alarms.HighSwitch_LSH ? 0xf59e0b : 0x16c749);
    tank3d.lslSwitch.ledMat.color.setHex(alarms.LowSwitch_LSL ? 0xf59e0b : 0x16c749);

    // 4. Transmitters & Bourdon gauges
    tank3d.lt101LedMat.color.setHex(sensorQualityColorHex(sensors.lt101));
    pipeNet.ft101Ctrl.ledMat.color.setHex(sensorQualityColorHex(sensors.ft101));
    pipeNet.ft101Ctrl.lcdBar.scale.x = Math.max(0.05, Math.min(1.18, (sensors.ft101.sensorValue ?? 0) / 220));
    pipeNet.ft101Ctrl.lcdBarMat.color.setHex(lcdBarColorHex(sensors.ft101));

    pipeNet.ft102Ctrl.ledMat.color.setHex(sensorQualityColorHex(sensors.ft102));
    pipeNet.ft102Ctrl.lcdBar.scale.x = Math.max(0.05, Math.min(1.18, (sensors.ft102.sensorValue ?? 0) / 220));
    pipeNet.ft102Ctrl.lcdBarMat.color.setHex(lcdBarColorHex(sensors.ft102));

    tank3d.tt101LedMat.color.setHex(sensorQualityColorHex(sensors.tt101));

    tank3d.pt101Gauge.ledMat.color.setHex(sensorQualityColorHex(sensors.pt101));
    pump3d.pt102Gauge.ledMat.color.setHex(sensorQualityColorHex(sensors.pt102));
    pipeNet.pt103Gauge.ledMat.color.setHex(sensorQualityColorHex(sensors.pt103));
    tank3d.pt101Gauge.needle.rotation.z = gaugeNeedleRotZ(sensors.pt101);
    pump3d.pt102Gauge.needle.rotation.z = gaugeNeedleRotZ(sensors.pt102);
    pipeNet.pt103Gauge.needle.rotation.z = gaugeNeedleRotZ(sensors.pt103);

    // 5. Motor local LED & MCC-101 cabinet status lamps
    pump3d.pumpLocalLedMat.color.setHex(PUMP_LED_COLORS[operatingState] ?? 0x475569);

    const hasWarn =
      alarms.HighLevel ||
      alarms.LowLevel ||
      alarms.DeadHead ||
      operatingState === "STOPPING" ||
      sensorsSummary.uncertainCount > 0;
    const hasFault =
      operatingState === "FAULT" ||
      alarms.DryRun ||
      alarms.OverPressure ||
      alarms.ValveFault ||
      sensorsSummary.badCount > 0;

    pipeNet.mccLampRunMat.color.setHex(
      operatingState === "RUNNING" || operatingState === "STARTING" ? 0x16c749 : 0x173a22,
    );
    pipeNet.mccLampWarnMat.color.setHex(hasWarn ? 0xf59e0b : 0x3a321a);
    pipeNet.mccLampFaultMat.color.setHex(hasFault ? 0xef4444 : 0x3d1c1c);

    // 6. Tank water level, dynamic waves, plunging jet, bubbles & streamlines
    waterEffects.updateWaterEffects({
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
      hasPrime,
      bubblePhase,
    });

    // 7. Instanced pipe flow chevrons
    const inletSpeed = curInlet / 120;
    const outletSpeed = curOutlet / 110;
    const recircSpeed = curRecirc / 25;
    const recircFlowing = curRecirc > 0.4;
    let idx = 0;

    for (let i = 0; i < pipeNet.chevronInletCount; i++) {
      const u = (i / pipeNet.chevronInletCount + flowPhase * Math.max(0, inletSpeed)) % 1;
      _pos.set(-5.8 + u * 4.4, 5.18, 0.28);
      _quat.identity();
      _scale.setScalar(inletSpeed > 0.04 ? 1.12 : 0.001);
      _mat4.compose(_pos, _quat, _scale);
      pipeNet.chevronInst.setMatrixAt(idx++, _mat4);
    }

    for (let i = 0; i < pipeNet.chevronOutletCount; i++) {
      const u = (i / pipeNet.chevronOutletCount + flowPhase * Math.max(0, outletSpeed)) % 1;
      _pos.set(1.4 + u * 4.3, 2.65, 0.28);
      _quat.identity();
      _scale.setScalar(outletSpeed > 0.04 ? 1.12 : 0.001);
      _mat4.compose(_pos, _quat, _scale);
      pipeNet.chevronInst.setMatrixAt(idx++, _mat4);
    }

    for (let i = 0; i < pipeNet.chevronRecircCount; i++) {
      const u = (i / pipeNet.chevronRecircCount + flowPhase * Math.max(0, recircSpeed)) % 1;
      _pos.set(3.15 - u * 1.75, 0.9, 0.25);
      _quat.setFromAxisAngle(_axisZ, Math.PI);
      _scale.setScalar(recircFlowing ? 0.92 : 0.001);
      _mat4.compose(_pos, _quat, _scale);
      pipeNet.chevronInst.setMatrixAt(idx++, _mat4);
    }
    pipeNet.chevronInst.instanceMatrix.needsUpdate = true;

    // 8. Camera damping / preset transitions
    cameraManager.updateCamera(dt, elapsedSec, cameraMode, camState);
  }

  function render(): void {
    renderer.render(scene, camera);
  }

  function compile(): void {
    renderer.compile(scene, camera);
  }

  function afterDraw(cb: () => void, setTimerId: (id: number) => void): void {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === "function") {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          setTimerId(window.setTimeout(poll, 5));
        } else {
          if (sync) gl.deleteSync(sync);
          setTimerId(window.setTimeout(cb, 80));
        }
      };
      setTimerId(window.setTimeout(poll, 5));
    } else {
      setTimerId(window.setTimeout(cb, 80));
    }
  }

  function dispose(): void {
    renderer.dispose();
  }

  return { update3D, render, compile, afterDraw, dispose };
}
