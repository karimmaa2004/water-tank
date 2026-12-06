import type { CameraViewId } from "../shared/constants.ts";
import type { SensorId } from "../shared/types/hydraulic.ts";

export type ViewportMode = "3D" | "2D";

export interface ScadaSimState {
  fullLabels: boolean;
  hudVisible: boolean;
  leftBarVisible: boolean;
  bottomPanelsVisible: boolean;
  audioEnabled: boolean;
  viewMode: ViewportMode;
  cameraNeedsSync: boolean;
  cameraView: CameraViewId;
  cameraTransitionActive: boolean;
  inletSetpointLmin: number;
  timeScale: number;
  curPump: number;
  curValve: number;
  curInletValve: number;
  curHv100: number;
  curHv101: number;
  curHv102: number;
  curHv103: number;
  curDrain: number;
  curLevelM: number;
  curInlet: number;
  curOutlet: number;
  curRecirc: number;
  curDrainFlow: number;
  curTempC: number | null;
  selectedSensorId: SensorId;
  flowPhase: number;
  bubblePhase: number;
  shaftAngle: number;
  activeTagFilter: string;
}

export function createInitialScadaState(): ScadaSimState {
  return {
    fullLabels: false,
    hudVisible: true,
    leftBarVisible: true,
    bottomPanelsVisible: true,
    audioEnabled: false,
    viewMode: "3D",
    cameraNeedsSync: true,
    cameraView: "operator",
    cameraTransitionActive: false,
    inletSetpointLmin: 122,
    timeScale: 10,
    curPump: 1,
    curValve: 0.82,
    curInletValve: 0.6,
    curHv100: 1,
    curHv101: 1,
    curHv102: 1,
    curHv103: 0.2,
    curDrain: 0,
    curLevelM: 2.85,
    curInlet: 122,
    curOutlet: 115,
    curRecirc: 18,
    curDrainFlow: 0,
    curTempC: 22.5,
    selectedSensorId: "lt101",
    flowPhase: 0,
    bubblePhase: 0,
    shaftAngle: 0,
    activeTagFilter: "ALL",
  };
}
