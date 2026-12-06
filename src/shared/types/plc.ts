export type PlcDataType = "BOOL" | "INT" | "DINT" | "REAL" | "STRING";
export type PlcDirection = "INPUT" | "OUTPUT" | "INOUT";
export type PlcTagGroup = "TANK" | "FLOW" | "ACT" | "CMD" | "SENS" | "THERM" | "ALARM" | "STATS" | "ANIM" | "COMM";
export type PlcTagCategory =
  | "A_SYS_CTRL"
  | "B_TANK_PROC"
  | "C_STATISTICS"
  | "D_ALARMS_DIAG"
  | "E_ANIM_VIS"
  | "F_COMM_DIAG";
export type PlcTagQuality = "GOOD" | "UNCERTAIN" | "BAD" | "SIMULATED";

export interface PlcTagSpec {
  tag: string;
  s7Addr: string;
  nodes7Addr: string;
  opcuaNodeId: string;
  type: PlcDataType;
  stringMaxLen?: number;
  direction: PlcDirection;
  unit: string;
  group: PlcTagGroup;
  category: PlcTagCategory;
  writable: boolean;
  requiresConfirmation?: boolean;
  min?: number;
  max?: number;
  step?: number;
  allowedValues?: readonly string[];
  description: string;
  defaultValue: boolean | number | string;
}

export interface ValidationResult {
  ok: boolean;
  value?: boolean | number | string;
  error?: string;
}

export type PlcOperatingMode = "REAL_PLC" | "SIMULATION";
export type PlcCommState =
  | "SIMULATION"
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING"
  | "COMM_FAULT";
export type PlcProtocol = "S7_RFC1006" | "OPC_UA";
export type TargetEnvironment = "SIMULATOR_TESTBENCH" | "PRODUCTION_PLC";

export interface PlcConfig {
  protocol: PlcProtocol;
  host: string;
  port: number;
  rack: number;
  slot: number;
  opcuaEndpoint: string;
  timeoutMs: number;
  pollIntervalMs: number;
  targetEnvironment: TargetEnvironment;
}

export interface PlcDiagnostics {
  rttMs: number | null;
  avgRttMs: number | null;
  readSuccessCount: number;
  readFailureCount: number;
  writeSuccessCount: number;
  writeFailureCount: number;
  timeoutCount: number;
  reconnectAttempts: number;
  nextReconnectAt: string | null;
  connectedSince: string | null;
  lastPollAt: string | null;
  lastValidProcessUpdate: string | null;
  heartbeatValue: number | null;
  heartbeatHealthy: boolean;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
}

export interface PlcTagRuntime {
  tag: string;
  s7Addr: string;
  opcuaNodeId: string;
  type: PlcDataType;
  direction: PlcDirection;
  unit: string;
  category: PlcTagCategory;
  writable: boolean;
  requiresConfirmation: boolean;
  value: boolean | number | string | null;
  quality: PlcTagQuality;
  lastUpdate: string | null;
  commStatus: string;
}

export interface PlcAuthPublicState {
  authorized: boolean;
  requiresPasscode: boolean;
  operator: string | null;
  authorizedAt: string | null;
  testVerified: boolean;
  riskAcknowledged: boolean;
}

export interface PlcStatusSnapshot {
  mode: PlcOperatingMode;
  commState: PlcCommState;
  hardwareConnected: boolean;
  plcMasterOnly: boolean;
  config: PlcConfig;
  auth: PlcAuthPublicState;
  diagnostics: PlcDiagnostics;
  tags: Record<string, PlcTagRuntime>;
  timestamp: string;
}

export interface TagMetaEntry {
  quality: PlcTagQuality;
  lastUpdate: string | null;
  commStatus: string;
}

export interface DB1PlcState {
  DB1_Ctrl: {
    StartCmd: boolean;
    StopCmd: boolean;
    ResetCmd: boolean;
    SystemEnabled: boolean;
    SystemRunning: boolean;
    SystemStopped: boolean;
    SystemReady: boolean;
    SystemFault: boolean;
    OperatingMode: string;
  };
  DB1_Tank: {
    WaterLevel_m: number;
    WaterLevel_pct: number;
    MaxLevel_m: number;
    MaxCapacity_L: number;
    Radius_m: number;
    Area_m2: number;
    Volume_L: number;
    HydroPressure_bar: number;
    WaterInletStatus: boolean;
    WaterOutletStatus: boolean;
    FillingStatus: boolean;
    EmptyingStatus: boolean;
  };
  DB1_Flow: {
    Inlet_Lmin: number;
    Outlet_Lmin: number;
    Recirc_Lmin: number;
    Drain_Lmin: number;
    InletVelocity_ms: number;
    OutletVelocity_ms: number;
    SuctionPressure_bar: number;
    Pressure_bar: number;
    OutletPressure_bar: number;
    Temp_C: number;
    Density_kgm3: number;
  };
  DB1_Pump: {
    Running: boolean;
    State: string;
    SpeedSetpoint_pct: number;
    Speed_rpm: number;
    RatedPower_kW: number;
    RatedSpeed_rpm: number;
    RatedHead_m: number;
    Head_m: number;
    Efficiency_pct: number;
    Power_kW: number;
    MinSuction_bar: number;
    MaxPressure_bar: number;
  };
  DB1_Valve: {
    OutletOpen: boolean;
    InletOpening_pct: number;
    OutletOpening_pct: number;
    InletActual_pct: number;
    OutletActual_pct: number;
    RecircOpening_pct: number;
    InletIsoOpen: boolean;
    SuctionIsoOpen: boolean;
    OutletIsoOpen: boolean;
    DrainOpen: boolean;
    InletState: string;
    OutletState: string;
    RecircState: string;
    InletChar: string;
    OutletChar: string;
    InletCv: number;
    OutletCv: number;
    InletFault: boolean;
    OutletFault: boolean;
    SuctionFault: boolean;
  };
  DB1_Alarms: {
    HighLevel: boolean;
    LowLevel: boolean;
    HighHighLevel: boolean;
    LowLowLevel: boolean;
    HighSwitch_LSH: boolean;
    LowSwitch_LSL: boolean;
    DeadHead: boolean;
    DryRun: boolean;
    OverPressure: boolean;
    ValveFault: boolean;
    SensorFault: boolean;
    ProcessFault: boolean;
    ActiveAlarm: boolean;
    AlarmCode: number;
    AlarmDescription: string;
    AlarmTimestamp: string;
  };
  DB1_Stats: {
    TotalOperatingTime_s: number;
    CurrentOperatingTime_s: number;
    TotalStartCycles: number;
    TotalStopCycles: number;
    TotalWaterFilled_L: number;
    TotalWaterDischarged_L: number;
    CurrentFillingRate_Lmin: number;
    CurrentEmptyingRate_Lmin: number;
    MaxRecordedLevel_pct: number;
    MinRecordedLevel_pct: number;
  };
  DB1_Diag: {
    CommDiagCode: number;
  };
  DB1_Anim: {
    AnimationEnable: boolean;
    TankFilling_pct: number;
    WaterInletAnimState: boolean;
    WaterOutletAnimState: boolean;
    PumpStatus: string;
    ValveStatus: string;
    ProcessState: string;
  };
  DB1_Comm: {
    Heartbeat: number;
    CommStatus: string;
    PlcOperatingMode: string;
    ScanCycle_ms: number;
    LastValidUpdate: string;
  };
  DB1_Cmd: {
    PumpStart: boolean;
    PumpStop: boolean;
    InletValveOpen: boolean;
    OutletValveOpen: boolean;
    ControlValveSetpoint_pct: number;
    AlarmReset: boolean;
  };
  DB1_Sensors: {
    LT101_Phys_m: number;
    LT101_mA: number;
    LT101_IW: number;
    LT101_PLC_m: number;
    LT101_SCADA_m: number;
    LT101_Offset_m: number;
    LT101_Noise_m: number;
    LT101_Fault: string;
    FT101_Phys_Lmin: number;
    FT101_mA: number;
    FT101_IW: number;
    FT101_SCADA_Lmin: number;
    FT101_Total_L: number;
    FT101_TotalReset: boolean;
    FT101_Fault: string;
    FT102_Phys_Lmin: number;
    FT102_mA: number;
    FT102_IW: number;
    FT102_SCADA_Lmin: number;
    FT102_Total_L: number;
    FT102_TotalReset: boolean;
    FT102_Fault: string;
    PT101_Static_bar: number;
    PT101_SCADA_bar: number;
    PT101_IW: number;
    PT101_Fault: string;
    PT102_Static_bar: number;
    PT102_Dyn_bar: number;
    PT102_SCADA_bar: number;
    PT102_IW: number;
    PT102_Fault: string;
    PT103_Static_bar: number;
    PT103_Dyn_bar: number;
    PT103_SCADA_bar: number;
    PT103_IW: number;
    PT103_Fault: string;
    TT101_Phys_C: number;
    TT101_mA: number;
    TT101_IW: number;
    TT101_SCADA_C: number;
    TT101_Offset_C: number;
    TT101_Fault: string;
    AnyFault: boolean;
    FaultedTags: string;
  };
  DB1_Thermal: {
    Ambient_C: number;
    InletSupply_C: number;
    HeatLoss_Wm2K: number;
    Heater_kW: number;
    PumpHeat_kW: number;
    AmbientLoss_kW: number;
    NetHeat_kW: number;
  };
  DB1_System: {
    EmergencyStop: boolean;
    LiveFlowPhysics: boolean;
    CameraMode: string;
  };
}
