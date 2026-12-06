# Siemens S7-1500 / TIA Portal DB1, OPC UA & SCADA Historian Specification

- **Backend Drivers & Real-Time Architecture**:
  - `server.ts` — Express API + Socket.IO real-time event server (`/` + `/socket.io` on port `3000`).
  - `server/plcGateway.ts` — **Siemens S7 ISO-on-TCP (`RFC1006`, Port `102`)** via `nodes7` & **OPC UA Client (`opc.tcp://`, Port `4840`)** via `node-opcua-client`.
  - `server/plcTagMap.ts` — Non-overlapping DB1 memory map, data type & bounds validation, and strict `INPUT` read-only enforcement.
  - `server/historianStore.ts` — Persistent disk-backed ISA-18.2 alarm manager & 3,600-sample multi-channel trend historian (`data/scada_historian.json`).

- **TIA Portal DB1 Memory Rules**:
  - For **S7 RFC1006**, `DB1` must use **Standard (non-optimized) block access** and **PUT/GET communication** must be enabled in S7-1500 CPU Protection & Security settings.
  - **`INT` Sizing**: Every `INT` (16-bit signed integer) uses `DB1.DBW*` (2 bytes), e.g., `DB1.DBW12`, `DB1.DBW70`, `DB1.DBW110`. `DB1.DBD*` is reserved exclusively for 32-bit `REAL` tags.
  - **`STRING[N]` Sizing**: Every Siemens `STRING[N]` occupies **`N + 2` bytes** (`byte 0` = max length `N`, `byte 1` = actual length, `bytes 2..N+1` = ASCII characters).
    - `DB1_System.CameraMode`: `STRING[8]` at `DB1.DBB92` (bytes `92..101`)
    - `DB1_Pump.State`: `STRING[16]` at `DB1.DBB586` (bytes `586..603`, relocated out of `DBB100` to avoid overlapping `DB1.DBD102`)
    - `DB1_Valve.*State`: `STRING[16]` at `DB1.DBB150`, `DB1.DBB170`, `DB1.DBB190` (18 bytes each)
    - `DB1_Valve.*Char`: `STRING[18]` at `DB1.DBB210`, `DB1.DBB230` (20 bytes each)
    - `DB1_Sensors.*_Fault`: `STRING[18]` at `DB1.DBB284`, `320`, `356`, `384`, `416`, `448`, `484` (20 bytes each)
    - `DB1_Sensors.FaultedTags`: `STRING[38]` at `DB1.DBB504` (bytes `504..543`)

- **Operating Mode & Fail-Safe Policy**:
  - Application boots in **Simulation Mode** (`commState = "SIMULATION"`, hardware link `DISCONNECTED`). No automatic PLC connections or hardware writes run on page load.
  - Entering **Real PLC Mode** requires explicit operator authorization, endpoint confirmation, and live verified polling.
  - **No Silent Fallbacks in Real PLC Mode**: Missing or `BAD`-quality core PLC tags (`WaterLevel_m`, `MaxLevel_m`, `MaxCapacity_L`, `RatedSpeed_rpm`, flows, pressures, temperatures) are flagged explicitly as `BAD` / missing instead of substituting simulated defaults (`4.0 m`, `4000 L`, `1450 RPM`, or `0`).

- **Emergency Stop & Read-Only Input Policy**:
  - All process measurement, sensor fault, actuator fault, and alarm feedback `INPUT` tags are strictly **Read-Only (`RO`)**.
  - **`DB1_System.EmergencyStop` (`DB1.DBX91.3`)** is a strictly **Read-Only (`RO`) hardware safety loop INPUT** in Real PLC Mode and cannot be bypassed or written from SCADA software. Safety E-Stop circuits must be hardwired via safety relay / F-CPU hardware.
  - Writes to critical `OUTPUT` / `INOUT` commands (`requiresConfirmation: true`) require explicit operator confirmation and are gated by active PLC interlocks (`EmergencyStop`, `LSL-101`, `LSH-101`, `SuctionIsoOpen`) with `HTTP 423`.

---

## Core Inputs (PLC → SCADA / HMI — Strictly Read-Only `RO`)

| Symbolic Tag Name | S7 Address | `nodes7` Item | OPC UA NodeId | Type | Access | Unit | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DB1_Tank.WaterLevel_m` | `DB1.DBD0` | `DB1,REAL0` | `ns=3;s="DB1_Tank"."WaterLevel_m"` | `REAL` | `RO` | m | Tank water level (LT-101 / process height) |
| `DB1_Tank.WaterLevel_pct` | `DB1.DBD4` | `DB1,REAL4` | `ns=3;s="DB1_Tank"."WaterLevel_pct"` | `REAL` | `RO` | % | Tank fill percentage (0–100%) |
| `DB1_Tank.Radius_m` | `DB1.DBD16` | `DB1,REAL16` | `ns=3;s="DB1_Tank"."Radius_m"` | `REAL` | `RO` | m | Computed tank inner radius |
| `DB1_Tank.Area_m2` | `DB1.DBD20` | `DB1,REAL20` | `ns=3;s="DB1_Tank"."Area_m2"` | `REAL` | `RO` | m² | Computed tank cross-sectional area |
| `DB1_Tank.Volume_L` | `DB1.DBD24` | `DB1,REAL24` | `ns=3;s="DB1_Tank"."Volume_L"` | `REAL` | `RO` | L | Instantaneous stored water volume |
| `DB1_Tank.HydroPressure_bar` | `DB1.DBD28` | `DB1,REAL28` | `ns=3;s="DB1_Tank"."HydroPressure_bar"` | `REAL` | `RO` | bar | Hydrostatic tank bottom pressure (PT-101) |
| `DB1_Flow.Inlet_Lmin` | `DB1.DBD32` | `DB1,REAL32` | `ns=3;s="DB1_Flow"."Inlet_Lmin"` | `REAL` | `RO` | L/min | Inlet volumetric flow (FT-101) |
| `DB1_Flow.Outlet_Lmin` | `DB1.DBD36` | `DB1,REAL36` | `ns=3;s="DB1_Flow"."Outlet_Lmin"` | `REAL` | `RO` | L/min | Outlet volumetric flow (FT-102) |
| `DB1_Flow.Recirc_Lmin` | `DB1.DBD130` | `DB1,REAL130` | `ns=3;s="DB1_Flow"."Recirc_Lmin"` | `REAL` | `RO` | L/min | Recirculation bypass flow (HV-103) |
| `DB1_Flow.Drain_Lmin` | `DB1.DBD40` | `DB1,REAL40` | `ns=3;s="DB1_Flow"."Drain_Lmin"` | `REAL` | `RO` | L/min | Gravity drain flow (DV-101) |
| `DB1_Flow.SuctionPressure_bar` | `DB1.DBD134` | `DB1,REAL134` | `ns=3;s="DB1_Flow"."SuctionPressure_bar"` | `REAL` | `RO` | bar | Pump suction pressure |
| `DB1_Flow.Pressure_bar` | `DB1.DBD52` | `DB1,REAL52` | `ns=3;s="DB1_Flow"."Pressure_bar"` | `REAL` | `RO` | bar | Pump discharge line pressure (PT-102) |
| `DB1_Flow.OutletPressure_bar` | `DB1.DBD56` | `DB1,REAL56` | `ns=3;s="DB1_Flow"."OutletPressure_bar"` | `REAL` | `RO` | bar | Downstream outlet header pressure (PT-103) |
| `DB1_Flow.Temp_C` | `DB1.DBD60` | `DB1,REAL60` | `ns=3;s="DB1_Flow"."Temp_C"` | `REAL` | `RO` | °C | Process water temperature (TT-101) |
| `DB1_Flow.Density_kgm3` | `DB1.DBD64` | `DB1,REAL64` | `ns=3;s="DB1_Flow"."Density_kgm3"` | `REAL` | `RO` | kg/m³ | Temperature-compensated water density |
| `DB1_Pump.State` | `DB1.DBB586` | `DB1,S586.16` | `ns=3;s="DB1_Pump"."State"` | `STRING[16]` | `RO` | — | Pump state (`OFF`/`STARTING`/`RUNNING`/`STOPPING`/`FAULT`, bytes `586..603`) |
| `DB1_Pump.Speed_rpm` | `DB1.DBW70` | `DB1,INT70` | `ns=3;s="DB1_Pump"."Speed_rpm"` | `INT` | `RO` | RPM | Measured motor/pump speed feedback |
| `DB1_Pump.Head_m` | `DB1.DBD118` | `DB1,REAL118` | `ns=3;s="DB1_Pump"."Head_m"` | `REAL` | `RO` | m | Instantaneous pump head developed |
| `DB1_Pump.Efficiency_pct` | `DB1.DBD74` | `DB1,REAL74` | `ns=3;s="DB1_Pump"."Efficiency_pct"` | `REAL` | `RO` | % | Hydraulic efficiency |
| `DB1_Pump.Power_kW` | `DB1.DBD78` | `DB1,REAL78` | `ns=3;s="DB1_Pump"."Power_kW"` | `REAL` | `RO` | kW | Motor shaft power |
| `DB1_Valve.InletActual_pct` | `DB1.DBD138` | `DB1,REAL138` | `ns=3;s="DB1_Valve"."InletActual_pct"` | `REAL` | `RO` | % | Inlet valve position feedback (FCV-101) |
| `DB1_Valve.OutletActual_pct` | `DB1.DBD142` | `DB1,REAL142` | `ns=3;s="DB1_Valve"."OutletActual_pct"` | `REAL` | `RO` | % | Outlet valve position feedback (FCV-102) |
| `DB1_Valve.InletFault` | `DB1.DBX68.6` | `DB1,X68.6` | `ns=3;s="DB1_Valve"."InletFault"` | `BOOL` | `RO` | — | Inlet valve actuator fault feedback |
| `DB1_Valve.OutletFault` | `DB1.DBX68.7` | `DB1,X68.7` | `ns=3;s="DB1_Valve"."OutletFault"` | `BOOL` | `RO` | — | Outlet valve actuator fault feedback |
| `DB1_Valve.SuctionFault` | `DB1.DBX69.0` | `DB1,X69.0` | `ns=3;s="DB1_Valve"."SuctionFault"` | `BOOL` | `RO` | — | Suction valve actuator fault feedback |
| `DB1_Alarms.HighLevel` | `DB1.DBX90.0` | `DB1,X90.0` | `ns=3;s="DB1_Alarms"."HighLevel"` | `BOOL` | `RO` | — | High level warning alarm |
| `DB1_Alarms.LowLevel` | `DB1.DBX90.1` | `DB1,X90.1` | `ns=3;s="DB1_Alarms"."LowLevel"` | `BOOL` | `RO` | — | Low level warning alarm |
| `DB1_Alarms.HighSwitch_LSH` | `DB1.DBX90.2` | `DB1,X90.2` | `ns=3;s="DB1_Alarms"."HighSwitch_LSH"` | `BOOL` | `RO` | — | Discrete high-level switch input LSH-101 (85%) |
| `DB1_Alarms.LowSwitch_LSL` | `DB1.DBX90.3` | `DB1,X90.3` | `ns=3;s="DB1_Alarms"."LowSwitch_LSL"` | `BOOL` | `RO` | — | Discrete low-level switch input LSL-101 (15%) |
| `DB1_Alarms.DeadHead` | `DB1.DBX90.4` | `DB1,X90.4` | `ns=3;s="DB1_Alarms"."DeadHead"` | `BOOL` | `RO` | — | Pump dead-head alarm |
| `DB1_Alarms.DryRun` | `DB1.DBX90.5` | `DB1,X90.5` | `ns=3;s="DB1_Alarms"."DryRun"` | `BOOL` | `RO` | — | Low suction / dry-run trip |
| `DB1_Alarms.ProcessFault` | `DB1.DBX90.6` | `DB1,X90.6` | `ns=3;s="DB1_Alarms"."ProcessFault"` | `BOOL` | `RO` | — | Composite process fault summary |
| `DB1_Alarms.OverPressure` | `DB1.DBX91.4` | `DB1,X91.4` | `ns=3;s="DB1_Alarms"."OverPressure"` | `BOOL` | `RO` | — | Discharge overpressure trip |
| `DB1_Alarms.ValveFault` | `DB1.DBX91.5` | `DB1,X91.5` | `ns=3;s="DB1_Alarms"."ValveFault"` | `BOOL` | `RO` | — | Valve actuator fault alarm |
| `DB1_Alarms.SensorFault` | `DB1.DBX91.6` | `DB1,X91.6` | `ns=3;s="DB1_Alarms"."SensorFault"` | `BOOL` | `RO` | — | Instrumentation loop / transmitter fault |
| `DB1_System.EmergencyStop` | `DB1.DBX91.3` | `DB1,X91.3` | `ns=3;s="DB1_System"."EmergencyStop"` | `BOOL` | `RO` | — | Hardwired Emergency Stop safety loop status (`TRUE` = Active) |

---

## Core Outputs & Parameters (SCADA / HMI → PLC — `R/W`)

| Symbolic Tag Name | S7 Address | `nodes7` Item | OPC UA NodeId | Type | Direction | Unit | Confirmation | Description |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `DB1_Tank.MaxLevel_m` | `DB1.DBD8` | `DB1,REAL8` | `ns=3;s="DB1_Tank"."MaxLevel_m"` | `REAL` | `INOUT` | m | No | Maximum cylindrical tank height Hmax |
| `DB1_Tank.MaxCapacity_L` | `DB1.DBW12` | `DB1,INT12` | `ns=3;s="DB1_Tank"."MaxCapacity_L"` | `INT` | `INOUT` | L | No | Maximum tank operating capacity (L) |
| `DB1_Pump.Running` | `DB1.DBX68.0` | `DB1,X68.0` | `ns=3;s="DB1_Pump"."Running"` | `BOOL` | `INOUT` | — | Yes | Pump P-101 run feedback / legacy run bit |
| `DB1_Pump.SpeedSetpoint_pct` | `DB1.DBD102` | `DB1,REAL102` | `ns=3;s="DB1_Pump"."SpeedSetpoint_pct"` | `REAL` | `INOUT` | % | Yes | VFD speed setpoint (20–125%) |
| `DB1_Pump.RatedSpeed_rpm` | `DB1.DBW110` | `DB1,INT110` | `ns=3;s="DB1_Pump"."RatedSpeed_rpm"` | `INT` | `INOUT` | RPM | No | Pump rated synchronous speed |
| `DB1_Cmd.PumpStart` | `DB1.DBX580.0` | `DB1,X580.0` | `ns=3;s="DB1_Cmd"."PumpStart"` | `BOOL` | `OUTPUT` | — | Yes | Pump P-101 start command coil |
| `DB1_Cmd.PumpStop` | `DB1.DBX580.1` | `DB1,X580.1` | `ns=3;s="DB1_Cmd"."PumpStop"` | `BOOL` | `OUTPUT` | — | Yes | Pump P-101 stop command coil |
| `DB1_Cmd.InletValveOpen` | `DB1.DBX580.2` | `DB1,X580.2` | `ns=3;s="DB1_Cmd"."InletValveOpen"` | `BOOL` | `OUTPUT` | — | Yes | Inlet valve open command coil |
| `DB1_Cmd.OutletValveOpen` | `DB1.DBX580.3` | `DB1,X580.3` | `ns=3;s="DB1_Cmd"."OutletValveOpen"` | `BOOL` | `OUTPUT` | — | Yes | Outlet valve open command coil |
| `DB1_Cmd.ControlValveSetpoint_pct` | `DB1.DBD582` | `DB1,REAL582` | `ns=3;s="DB1_Cmd"."ControlValveSetpoint_pct"` | `REAL` | `OUTPUT` | % | Yes | Modulating control valve position setpoint (0–100%) |
| `DB1_Cmd.AlarmReset` | `DB1.DBX580.4` | `DB1,X580.4` | `ns=3;s="DB1_Cmd"."AlarmReset"` | `BOOL` | `OUTPUT` | — | Yes | Acknowledge & reset latched PLC alarms/trips |
| `DB1_Valve.InletOpening_pct` | `DB1.DBD82` | `DB1,REAL82` | `ns=3;s="DB1_Valve"."InletOpening_pct"` | `REAL` | `INOUT` | % | Yes | FCV-101 inlet modulating valve setpoint |
| `DB1_Valve.OutletOpening_pct` | `DB1.DBD86` | `DB1,REAL86` | `ns=3;s="DB1_Valve"."OutletOpening_pct"` | `REAL` | `INOUT` | % | Yes | FCV-102 outlet modulating valve setpoint |
| `DB1_Valve.RecircOpening_pct` | `DB1.DBD146` | `DB1,REAL146` | `ns=3;s="DB1_Valve"."RecircOpening_pct"` | `REAL` | `INOUT` | % | Yes | HV-103 recirculation bypass valve position |
| `DB1_Valve.OutletOpen` | `DB1.DBX68.1` | `DB1,X68.1` | `ns=3;s="DB1_Valve"."OutletOpen"` | `BOOL` | `INOUT` | — | Yes | Outlet valve open/close bit |
| `DB1_Valve.InletIsoOpen` | `DB1.DBX68.2` | `DB1,X68.2` | `ns=3;s="DB1_Valve"."InletIsoOpen"` | `BOOL` | `INOUT` | — | Yes | HV-100 inlet isolation valve |
| `DB1_Valve.SuctionIsoOpen` | `DB1.DBX68.3` | `DB1,X68.3` | `ns=3;s="DB1_Valve"."SuctionIsoOpen"` | `BOOL` | `INOUT` | — | Yes | HV-101 pump suction isolation valve |
| `DB1_Valve.OutletIsoOpen` | `DB1.DBX68.4` | `DB1,X68.4` | `ns=3;s="DB1_Valve"."OutletIsoOpen"` | `BOOL` | `INOUT` | — | Yes | HV-102 outlet isolation valve |
| `DB1_Valve.DrainOpen` | `DB1.DBX68.5` | `DB1,X68.5` | `ns=3;s="DB1_Valve"."DrainOpen"` | `BOOL` | `INOUT` | — | Yes | DV-101 tank drain valve |
| `DB1_Sensors.FT101_TotalReset` | `DB1.DBX91.0` | `DB1,X91.0` | `ns=3;s="DB1_Sensors"."FT101_TotalReset"` | `BOOL` | `OUTPUT` | — | No | Reset FT-101 volume totalizer |
| `DB1_Sensors.FT102_TotalReset` | `DB1.DBX91.1` | `DB1,X91.1` | `ns=3;s="DB1_Sensors"."FT102_TotalReset"` | `BOOL` | `OUTPUT` | — | No | Reset FT-102 volume totalizer |

---

## Real-Time Socket.IO Events & API Endpoints (`/api/plc/*`, `/api/historian/*`)

| Transport / Route | Auth | Purpose |
| :--- | :--- | :--- |
| `Socket.IO /socket.io` | Server-push (`plc:status`, `historian:init`, `historian:trend`, `historian:alarms`) | Replaces HTTP polling with live cyclic PLC snapshots, multi-channel trends, and ISA-18.2 alarm events |
| `GET /api/plc/status` | Public (sanitized) | Initial or on-demand mode, comm state, diagnostics, and tag snapshots |
| `GET /api/plc/mapping?format=md` | Public | Full DB1 / OPC UA tag schema JSON or downloadable Markdown specification |
| `POST /api/plc/authorize` | Passcode (if set) | Issues in-memory operator session token after test-bench & risk verification |
| `POST /api/plc/revoke` | Bearer Token | Revokes session, drops live PLC links, reverts cleanly to Simulation Mode |
| `POST /api/plc/config` | Bearer Token | Validates & updates S7/OPC UA host, port, rack, slot, timeouts, poll interval |
| `POST /api/plc/mode` | Bearer Token | Switches between `SIMULATION` and `REAL_PLC` (`confirmed: true` required for `REAL_PLC`) |
| `POST /api/plc/connect` | Bearer Token | Establishes real S7 RFC1006 or OPC UA connection & verifies initial read (`confirmed: true`) |
| `POST /api/plc/disconnect` | Bearer Token | Cleanly closes active S7/OPC UA sockets and marks tags offline |
| `POST /api/plc/write` | Bearer Token | Type-validated, interlock-checked PLC output write (`confirmed: true` for critical outputs) |
| `POST /api/plc/reset-diagnostics` | Bearer Token | Clears communication diagnostic counters & RTT history |
| `GET /api/historian/state` | Public | Returns persisted rolling trend buffer (up to 3,600 samples) and ISA-18.2 alarm log |
| `GET /api/historian/export.csv` | Public | Exports persisted multi-channel trend history as CSV |
| `POST /api/historian/alarms/ack` | Simulation or Bearer Token in Real PLC | Acknowledges individual or all active/RTN alarms (`ACTIVE_UNACK` → `ACTIVE_ACK`, `RTN_UNACK` → `CLEARED`) |
| `POST /api/historian/alarms/reset-log` | Simulation or Bearer Token in Real PLC | Clears resolved (`CLEARED`) alarm log history |
| `POST /api/historian/trends/clear` | Simulation or Bearer Token in Real PLC | Clears stored rolling trend points |
