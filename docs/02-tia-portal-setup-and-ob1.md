# 02 — TIA Portal Setup, DB1 Memory Layout & OB1 / SCL Program

This guide walks through configuring a **Siemens SIMATIC S7-1500** (physical CPU or **PLCSIM Advanced**) in **TIA Portal** so the Node.js gateway and Web HMI can monitor all **163 `DB1` tags** reliably.

---

## 1. TIA Portal Hardware & Protocol Configuration

### Step 1: Permit PUT/GET Communication (for S7 RFC1006 on TCP 102)
1. Open **Device Configuration** -> select the S7-1500 CPU -> **Properties**.
2. Go to **Protection & Security -> Connection mechanisms**.
3. Enable **"Permit access with PUT/GET communication from remote partner"**.

### Step 2: Enable OPC UA Server (Optional Alternative on TCP 4840)
1. Under CPU **Properties -> OPC UA -> Server -> General**, enable **Activate OPC UA server**.
2. Confirm endpoint `opc.tcp://<PLC_IP>:4840` and Security Policy **None** (for local lab testing) or configured certificates.
3. Ensure `DB1` tags have **"Accessible from HMI/OPC UA"** checked.

### Step 3: Disable Optimized Block Access on `DB1`
> **CRITICAL**: `nodes7` (S7 RFC1006) reads absolute byte/bit offsets (`DB1.DBD0`, `DB1.DBX604.0`, etc.). Optimized DBs hide absolute offsets and will cause read errors or shifted values.

1. Right-click `DB1` (`WaterTank_DB1`) in **Program blocks** -> **Properties -> Attributes**.
2. **Uncheck** `"Optimized block access"`.
3. Click **Compile** on `DB1` so TIA Portal assigns the exact static byte offsets shown in [03-complete-plc-tag-database.md](./03-complete-plc-tag-database.md).

---

## 2. S7 `STRING[N]` Sizing Rule (`N + 2` Bytes)

In Siemens S7 `DB1`, every `STRING[N]` reserves **`N + 2` bytes**:
- **Byte 0**: Declared maximum string length `N`
- **Byte 1**: Current actual character length (`0..N`)
- **Bytes 2 .. N+1**: ASCII characters

For example, `DB1_Pump.State` (`STRING[16]` at `DB1.DBB586`) occupies **18 bytes** (`586..603`), which is why `DB1_Ctrl.StartCmd` starts cleanly at byte **`604.0`** (`DB1.DBX604.0`) with zero memory overlap!

---

## 3. Recommended TIA Portal Block Structure

| Block | Type | Purpose |
| :--- | :--- | :--- |
| `DB1` (`WaterTank_DB1`) | Global DB (Non-optimized) | Houses all 163 tags across structs `DB1_Tank`, `DB1_Flow`, `DB1_Pump`, `DB1_Valve`, `DB1_Sensors`, `DB1_Thermal`, `DB1_Alarms`, `DB1_Cmd`, `DB1_System`, `DB1_Ctrl`, `DB1_Stats`, `DB1_Diag`, `DB1_Anim`, `DB1_Comm` |
| `FB_WaterTankControl` | Function Block (SCL) | Evaluates Start/Stop/Reset latch, safety interlocks, pump/valve state machine, tank physics, statistics, alarms, animation tags, and scan diagnostics |
| `OB1` (`Main`) | Organization Block | Calls `FB_WaterTankControl` every scan cycle and updates `DB1_Comm.Heartbeat` / `ScanCycle_ms` |
| `OB100` (`Startup`) | Startup OB | Initializes safe defaults (`SystemStopped := TRUE`, `AnimationEnable := FALSE`, `MaxLevel_m := 4.0`, `MaxCapacity_L := 4000`, `RatedSpeed_rpm := 1450`) |

---

## 4. Reference TIA Portal SCL Logic (`FB_WaterTankControl`)

Below is an educational SCL template showing how TIA Portal drives `DB1` as the single master controller:

```scl
// ============================================================================
// FB_WaterTankControl (SCL) — Runs Exclusively Inside Siemens TIA Portal
// ============================================================================

// 1. Read Scan & Heartbeat Diagnostics (Category F)
#ScanSec := REAL_TO_LREAL(#OB1_PREV_CYCLE) / 1000.0; // e.g., 0.010 s (10 ms)
"DB1".DB1_Comm.ScanCycle_ms := INT_TO_REAL(#OB1_PREV_CYCLE);
"DB1".DB1_Comm.Heartbeat := "DB1".DB1_Comm.Heartbeat + 1;
"DB1".DB1_Comm.PlcOperatingMode := 'RUN';
"DB1".DB1_Comm.CommStatus := 'ONLINE';

// 2. Hardwired Safety & Process Interlocks (Category D / B)
"DB1".DB1_Alarms.HighHighLevel := "DB1".DB1_Tank.WaterLevel_pct >= 95.0;
"DB1".DB1_Alarms.HighLevel     := "DB1".DB1_Tank.WaterLevel_pct >= 85.0;
"DB1".DB1_Alarms.LowLevel      := "DB1".DB1_Tank.WaterLevel_pct <= 15.0;
"DB1".DB1_Alarms.LowLowLevel   := "DB1".DB1_Tank.WaterLevel_pct <= 5.0;
"DB1".DB1_Alarms.HighSwitch_LSH := "DB1".DB1_Tank.WaterLevel_pct >= 92.0;
"DB1".DB1_Alarms.LowSwitch_LSL  := "DB1".DB1_Tank.WaterLevel_pct <= 8.0;

"DB1".DB1_Alarms.DryRun :=
    "DB1".DB1_Pump.Running AND
    (NOT "DB1".DB1_Valve.SuctionIsoOpen OR "DB1".DB1_Alarms.LowSwitch_LSL);

"DB1".DB1_Alarms.OverPressure :=
    "DB1".DB1_Flow.Pressure_bar > "DB1".DB1_Pump.MaxPressure_bar;

"DB1".DB1_Alarms.ProcessFault :=
    "DB1".DB1_System.EmergencyStop OR
    "DB1".DB1_Alarms.DryRun OR
    "DB1".DB1_Alarms.OverPressure OR
    "DB1".DB1_Alarms.ValveFault OR
    "DB1".DB1_Alarms.SensorFault;

// 3. Latch / Reset Fault & Evaluate Start / Stop Commands (Category A)
IF "DB1".DB1_Ctrl.ResetCmd AND NOT "DB1".DB1_Alarms.ProcessFault THEN
    "DB1".DB1_Ctrl.SystemFault := FALSE;
ELSIF "DB1".DB1_Alarms.ProcessFault THEN
    "DB1".DB1_Ctrl.SystemFault := TRUE;
END_IF;

"DB1".DB1_Ctrl.SystemReady :=
    "DB1".DB1_Ctrl.SystemEnabled AND NOT "DB1".DB1_Ctrl.SystemFault;

// Rising-edge Start / Stop detection
IF "DB1".DB1_Ctrl.StopCmd OR "DB1".DB1_Ctrl.SystemFault OR NOT "DB1".DB1_Ctrl.SystemEnabled THEN
    "DB1".DB1_Ctrl.SystemRunning := FALSE;
    "DB1".DB1_Ctrl.SystemStopped := TRUE;
ELSIF "DB1".DB1_Ctrl.StartCmd AND "DB1".DB1_Ctrl.SystemReady AND NOT #PrevStartCmd THEN
    "DB1".DB1_Ctrl.SystemRunning := TRUE;
    "DB1".DB1_Ctrl.SystemStopped := FALSE;
    "DB1".DB1_Stats.TotalStartCycles := "DB1".DB1_Stats.TotalStartCycles + 1;
    "DB1".DB1_Stats.CurrentOperatingTime_s := 0;
END_IF;

IF #PrevRunning AND NOT "DB1".DB1_Ctrl.SystemRunning THEN
    "DB1".DB1_Stats.TotalStopCycles := "DB1".DB1_Stats.TotalStopCycles + 1;
END_IF;
#PrevStartCmd := "DB1".DB1_Ctrl.StartCmd;
#PrevRunning  := "DB1".DB1_Ctrl.SystemRunning;

// 4. Drive Actuators & Hydraulic Model When Running
IF "DB1".DB1_Ctrl.SystemRunning THEN
    "DB1".DB1_Ctrl.OperatingMode := 'AUTO_RUN';
    "DB1".DB1_Pump.Running := TRUE;
    "DB1".DB1_Pump.Speed_rpm := REAL_TO_INT(
        INT_TO_REAL("DB1".DB1_Pump.RatedSpeed_rpm) * ("DB1".DB1_Pump.SpeedSetpoint_pct / 100.0)
    );
    "DB1".DB1_Pump.State := 'RUNNING';
ELSE
    "DB1".DB1_Ctrl.OperatingMode := SEL(G := "DB1".DB1_Ctrl.SystemFault, IN0 := 'STOPPED', IN1 := 'FAULT');
    "DB1".DB1_Pump.Running := FALSE;
    "DB1".DB1_Pump.Speed_rpm := 0;
    "DB1".DB1_Pump.State := SEL(G := "DB1".DB1_Ctrl.SystemFault, IN0 := 'OFF', IN1 := 'FAULT');
END_IF;

// 5. Update Tank Status, Statistics & Animation Flags (Categories B, C, E)
"DB1".DB1_Tank.WaterInletStatus  := "DB1".DB1_Flow.Inlet_Lmin > 0.5;
"DB1".DB1_Tank.WaterOutletStatus := "DB1".DB1_Flow.Outlet_Lmin > 0.5;
"DB1".DB1_Tank.FillingStatus     := "DB1".DB1_Flow.Inlet_Lmin > ("DB1".DB1_Flow.Outlet_Lmin + 1.0);
"DB1".DB1_Tank.EmptyingStatus    := "DB1".DB1_Flow.Outlet_Lmin > ("DB1".DB1_Flow.Inlet_Lmin + 1.0);

"DB1".DB1_Stats.CurrentFillingRate_Lmin  := "DB1".DB1_Flow.Inlet_Lmin;
"DB1".DB1_Stats.CurrentEmptyingRate_Lmin := "DB1".DB1_Flow.Outlet_Lmin;
"DB1".DB1_Stats.TotalWaterFilled_L       := "DB1".DB1_Stats.TotalWaterFilled_L + ("DB1".DB1_Flow.Inlet_Lmin / 60.0) * LREAL_TO_REAL(#ScanSec);
"DB1".DB1_Stats.TotalWaterDischarged_L   := "DB1".DB1_Stats.TotalWaterDischarged_L + ("DB1".DB1_Flow.Outlet_Lmin / 60.0) * LREAL_TO_REAL(#ScanSec);

// Animation & Visualization Tags (Category E)
"DB1".DB1_Anim.AnimationEnable      := "DB1".DB1_Ctrl.SystemRunning AND NOT "DB1".DB1_Ctrl.SystemStopped;
"DB1".DB1_Anim.TankFilling_pct      := "DB1".DB1_Tank.WaterLevel_pct;
"DB1".DB1_Anim.WaterInletAnimState  := "DB1".DB1_Anim.AnimationEnable AND "DB1".DB1_Tank.WaterInletStatus;
"DB1".DB1_Anim.WaterOutletAnimState := "DB1".DB1_Anim.AnimationEnable AND "DB1".DB1_Tank.WaterOutletStatus;
"DB1".DB1_Anim.PumpStatus           := "DB1".DB1_Pump.State;
"DB1".DB1_Anim.ProcessState         := "DB1".DB1_Ctrl.OperatingMode;
```
