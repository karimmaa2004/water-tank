# 04 — Start/Stop Logic, Safety Interlocks & Troubleshooting

## 1. Start and Stop Execution Sequence

Because the Siemens TIA Portal PLC is the sole master controller, **START** and **STOP** transitions follow a deterministic hardware/PLC sequence:

### START Sequence (Triggered in TIA Portal)
1. Operator (or PLC auto sequence) sets `DB1_Ctrl.StartCmd := TRUE` in TIA Portal.
2. `FB_WaterTankControl` checks permissive conditions:
   - `DB1_Ctrl.SystemEnabled = TRUE`
   - `DB1_System.EmergencyStop = FALSE`
   - `DB1_Alarms.ProcessFault = FALSE`
   - `DB1_Valve.SuctionIsoOpen = TRUE` and `DB1_Alarms.LowSwitch_LSL = FALSE`
3. If permissive passes, the PLC sets:
   - `DB1_Ctrl.SystemRunning := TRUE`, `DB1_Ctrl.SystemStopped := FALSE`, `DB1_Ctrl.OperatingMode := 'AUTO_RUN'`
   - `DB1_Stats.TotalStartCycles += 1`
   - `DB1_Anim.AnimationEnable := TRUE`, `DB1_Anim.ProcessState := 'AUTO_RUN'`
4. Node.js polls `DB1`, validates all tags, emits `plc:status` via Socket.IO, and the Web HMI automatically starts rotating the 3D pump shaft, animating pipe flow chevrons, and updating tank water level/waves.

### STOP Sequence (Triggered in TIA Portal)
1. Operator sets `DB1_Ctrl.StopCmd := TRUE` (or a safety trip occurs).
2. The PLC executes controlled shutdown:
   - Sets `DB1_Ctrl.SystemRunning := FALSE`, `DB1_Ctrl.SystemStopped := TRUE`, `DB1_Ctrl.OperatingMode := 'STOPPED'`
   - Increments `DB1_Stats.TotalStopCycles += 1`
   - Sets `DB1_Pump.Running := FALSE`, `DB1_Pump.Speed_rpm := 0`
   - Clears `DB1_Anim.AnimationEnable := FALSE`, `WaterInletAnimState := FALSE`, `WaterOutletAnimState := FALSE`
3. Node.js forwards the stopped state to the Web HMI, which immediately halts all 3D/2D flow animations and updates the state banner to `STOPPED`.

---

## 2. Safety Interlocks & Alarm Codes

| Alarm / Interlock | Trigger Condition in PLC | Expected PLC Action | Typical `AlarmCode` |
| :--- | :--- | :--- | :--- |
| **Hardwired E-Stop** (`DB1_System.EmergencyStop`) | Physical NC loop opens (`TRUE`) | Immediate stop of pump & valves; `SystemFault := TRUE`; `SystemReady := FALSE` | `100` |
| **Dry-Run Protection** (`DB1_Alarms.DryRun`) | Pump running while `SuctionIsoOpen = FALSE` or `LowSwitch_LSL = TRUE` | Trip pump (`SystemStopped := TRUE`), latch fault until `ResetCmd` | `101` |
| **Overpressure Trip** (`DB1_Alarms.OverPressure`) | `PT-102` (`Pressure_bar`) > `MaxPressure_bar` | Trip pump, relieve recirculation if configured, latch fault | `102` |
| **High-High Level** (`DB1_Alarms.HighHighLevel`) / `LSH-101` | Tank level exceeds high-high threshold (e.g. `≥ 95%`) | Close inlet valve `HV-100` / `FCV-101` to prevent overflow | `201` |
| **Low-Low Level** (`DB1_Alarms.LowLowLevel`) / `LSL-101` | Tank level drops below low-low threshold (e.g. `≤ 5%`) | Inhibit/stop centrifugal pump to prevent cavitation | `202` |
| **Dead-Head Warning** (`DB1_Alarms.DeadHead`) | Pump running against closed outlet (`HV-102` / `FCV-102` closed) | Raise warning & monitor fluid temperature rise (`TT-101`) | `301` |
| **Valve / Sensor Fault** (`ValveFault` / `SensorFault`) | Jammed actuator or transmitter out-of-range (`< 3.6 mA` / `> 20.5 mA`) | Flag faulted tag in `DB1_Sensors.FaultedTags`; mark quality `BAD` | `302` / `303` |

---

## 3. Communication Watchdog & Failure Modes

The Node.js gateway actively monitors link health during every poll cycle:

1. **Initial Startup**:
   - Gateway starts in `mode = "REAL_PLC"`, `commState = "DISCONNECTED"`, `Quality = BAD`.
   - Animations are frozen; no simulated data is generated.
2. **TCP / Protocol Timeout or Socket Drop**:
   - After 2 consecutive poll failures, gateway transitions to `RECONNECTING` with exponential backoff (`2s -> 4s -> 8s -> 15s`), marks all 163 tags `BAD`, and freezes the Web HMI.
3. **Heartbeat Stall (`HEARTBEAT_STALL`)**:
   - Gateway tracks `DB1_Comm.Heartbeat`. If the value remains unchanged longer than `max(5000 ms, 8 × pollIntervalMs)`, `commState` becomes `COMM_FAULT` with `lastErrorCode = "HEARTBEAT_STALL"`.
4. **PLC CPU in `STOP` Mode (`PLC_STOP`)**:
   - If `DB1_Comm.PlcOperatingMode` reports `"STOP"`, gateway sets `commState = "COMM_FAULT"`, `lastErrorCode = "PLC_STOP"`, marks tags `BAD`, and freezes all process animations.

---

## 4. Commissioning & Troubleshooting Checklist

| Symptom | Root Cause | Resolution |
| :--- | :--- | :--- |
| **Web UI shows `DISCONNECTED · Quality BAD`** | Gateway has not been connected to a PLC yet | Open **PLC Connection** modal -> **Authorize** operator -> enter PLC IP/Endpoint -> **Save Config & Connect** |
| **S7 Error / Garbage REAL values** | `"Optimized block access"` is still enabled on `DB1` | Uncheck `"Optimized block access"` in TIA Portal `DB1` properties, recompile, and download to PLC |
| **Connection refused on TCP 102** | `PUT/GET` disabled or wrong Rack/Slot | Enable `Permit access with PUT/GET` in CPU Protection settings; verify Rack `0`, Slot `1` for S7-1500 (`Slot 2` for S7-300/400) |
| **`HEARTBEAT_STALL` despite TCP connected** | `DB1_Comm.Heartbeat` is not incrementing in `OB1` | Increment `DB1_Comm.Heartbeat` (`DINT`) in `OB1` or a cyclic `OB30` interrupt |
| **Values update, but 3D tank stays frozen** | `DB1_Anim.AnimationEnable = FALSE` or `DB1_Ctrl.SystemStopped = TRUE` | Activate `START` in TIA Portal so the PLC sets `SystemStopped := FALSE` and `AnimationEnable := TRUE` |
| **HTTP 403 `PLC_MASTER_ONLY` when posting `/api/plc/write` or `/api/plc/mode`** | Expected read-only safeguard | Control commands must be triggered in TIA Portal, not from browser JavaScript |
