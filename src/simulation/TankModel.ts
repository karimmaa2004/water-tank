import type {
  HydraulicEngineConfig,
  SensorsMap,
  TankState,
  ThermalState,
} from "../shared/types/hydraulic.ts";

export function createInitialTankState(cfg: HydraulicEngineConfig): TankState {
  const maxLevelM = Math.max(0.5, Number(cfg.maxLevelM ?? 4.0));
  const minLevelM = Math.max(
    0.02,
    Math.min(maxLevelM * 0.25, Number(cfg.minLevelM ?? 0.08)),
  );
  const heightM = Math.max(maxLevelM + 0.1, Number(cfg.heightM ?? maxLevelM + 0.2));

  let radiusM: number;
  if (Number.isFinite(cfg.radiusM) && (cfg.radiusM as number) > 0.05) {
    radiusM = cfg.radiusM as number;
  } else if (Number.isFinite(cfg.diameterM) && (cfg.diameterM as number) > 0.1) {
    radiusM = (cfg.diameterM as number) * 0.5;
  } else {
    const capL = Math.max(500, Number(cfg.maxCapacityL ?? 4000));
    radiusM = Math.sqrt(capL / 1000 / (Math.PI * maxLevelM));
  }

  const diameterM = radiusM * 2;
  const areaM2 = Math.PI * radiusM * radiusM;
  const maxVolumeM3 = areaM2 * maxLevelM;
  const minVolumeM3 = areaM2 * minLevelM;

  const initialLevelM = Math.max(
    0,
    Math.min(maxLevelM, Number(cfg.initialLevelM ?? 2.85)),
  );
  const initialVolumeM3 = areaM2 * initialLevelM;

  return {
    diameterM,
    radiusM,
    heightM,
    areaM2,
    maxLevelM,
    minLevelM,
    maxVolumeM3,
    minVolumeM3,
    maxCapacityL: Math.round(maxVolumeM3 * 1000),
    minCapacityL: Math.round(minVolumeM3 * 1000),
    initialLevelM,
    initialVolumeM3,
    levelM: initialLevelM,
    volumeM3: initialVolumeM3,
    volumeL: initialVolumeM3 * 1000,
    levelPct: (initialLevelM / maxLevelM) * 100,
  };
}

export function calculateTankVolume(tank: TankState, levelM = tank.levelM): number {
  const r = tank.radiusM;
  const h = Math.max(0, Math.min(tank.maxLevelM, levelM));
  const volM3 = Math.PI * r * r * h;
  tank.volumeM3 = volM3;
  tank.volumeL = volM3 * 1000;
  return volM3;
}

export function calculateWaterLevel(tank: TankState, volumeM3 = tank.volumeM3): number {
  const area = Math.PI * tank.radiusM * tank.radiusM;
  const clampedVol = Math.max(0, Math.min(tank.maxVolumeM3, volumeM3));
  const h = clampedVol / area;
  tank.volumeM3 = clampedVol;
  tank.volumeL = clampedVol * 1000;
  tank.levelM = h;
  tank.levelPct = (h / tank.maxLevelM) * 100;
  return h;
}

export function updateTankCapacity(
  tank: TankState,
  nextCapL: number,
  thermal?: ThermalState,
): void {
  const oldVolM3 = tank.volumeM3;
  const clampedCapL = Math.max(500, Math.min(50000, Math.round(nextCapL)));
  const nextMaxVolM3 = clampedCapL / 1000;
  const nextArea = nextMaxVolM3 / tank.maxLevelM;
  const nextRadius = Math.sqrt(nextArea / Math.PI);
  tank.radiusM = nextRadius;
  tank.diameterM = nextRadius * 2;
  tank.areaM2 = nextArea;
  tank.maxVolumeM3 = nextMaxVolM3;
  tank.minVolumeM3 = nextArea * tank.minLevelM;
  tank.maxCapacityL = clampedCapL;
  tank.minCapacityL = Math.round(tank.minVolumeM3 * 1000);
  tank.volumeM3 = Math.min(nextMaxVolM3, oldVolM3);
  calculateWaterLevel(tank, tank.volumeM3);
  if (thermal) {
    thermal.tankWallAreaM2 =
      2 * Math.PI * tank.radiusM * tank.heightM + 2 * Math.PI * tank.radiusM * tank.radiusM;
  }
}

export function updateTankMaxLevel(
  tank: TankState,
  nextMaxLevelM: number,
  sensors?: SensorsMap | null,
  thermal?: ThermalState,
): void {
  const clampedMax = Math.max(1.0, Math.min(10.0, nextMaxLevelM));
  tank.maxLevelM = clampedMax;
  tank.heightM = clampedMax + 0.2;
  tank.minLevelM = Math.min(tank.minLevelM, clampedMax * 0.2);
  tank.maxVolumeM3 = tank.areaM2 * clampedMax;
  tank.minVolumeM3 = tank.areaM2 * tank.minLevelM;
  tank.maxCapacityL = Math.round(tank.maxVolumeM3 * 1000);
  tank.minCapacityL = Math.round(tank.minVolumeM3 * 1000);
  calculateWaterLevel(tank, Math.min(tank.maxVolumeM3, tank.volumeM3));
  if (sensors?.lt101) {
    sensors.lt101.rangeMax = clampedMax;
  }
  if (thermal) {
    thermal.tankWallAreaM2 =
      2 * Math.PI * tank.radiusM * tank.heightM + 2 * Math.PI * tank.radiusM * tank.radiusM;
  }
}
