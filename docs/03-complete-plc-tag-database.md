# 03 — Complete PLC Tag Database (163 Tags)

This document lists **every tag (`163` total)** exposed by `DB1` (`WaterTank_DB1`) and monitored read-only by the Node.js gateway and Web HMI.

- **Data Block**: `DB1` (Non-optimized / Standard access)
- **Protocols**: S7 RFC1006 (`nodes7`) & OPC UA (`ns=3;s="..."`)
- **HMI Access**: `RO` (Read-Only monitor — PLC is master controller)

## Category Summary

| Category | Tag Count | Purpose |
| :--- | :---: | :--- |
| Category A — System Control (`A_SYS_CTRL`) | **15** | Master start/stop/reset commands, operating mode, and system enable/ready/running/stopped/fault status tags evaluated in TIA Portal. |
| Category B — Water Tank Process (`B_TANK_PROC`) | **71** | Tank geometry, live water level, volume, hydraulic flows, pressures, temperatures, pump/valve telemetry, transmitter chains (`LT-101`, `FT-101`, `FT-102`, `PT-101..103`, `TT-101`), thermal energy balance, and tank level alarms/switches (`HH/H/L/LL`, `LSH`, `LSL`). |
| Category C — Process Statistics (`C_STATISTICS`) | **10** | PLC-calculated runtime counters, start/stop cycle counters, totalized water filled/discharged, current filling/emptying rates, and min/max level extremes. |
| Category D — Alarms & Diagnostics (`D_ALARMS_DIAG`) | **24** | Active alarm flags, alarm code/description/timestamp, process/sensor/valve/dry-run/overpressure/dead-head faults, hardwired E-Stop, and communication diagnostic code. |
| Category E — Animation & Visualization (`E_ANIM_VIS`) | **38** | Visualization-gating signals emitted by the PLC (`AnimationEnable`, inlet/outlet animation states, filling percentage, pump/valve/process state strings). |
| Category F — Communication & System Diagnostics (`F_COMM_DIAG`) | **5** | Watchdog heartbeat counter (`DB1_Comm.Heartbeat`), PLC operating mode (`RUN`/`STOP`), communication status, scan cycle time (`ms`), and last valid process update timestamp. |
| **Total** | **163** | Complete Water Tank Monitoring & Diagnostics Contract |

---

## Category A — System Control (`A_SYS_CTRL`) (15 tags)

Master start/stop/reset commands, operating mode, and system enable/ready/running/stopped/fault status tags evaluated in TIA Portal.

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Cmd.PumpStart` | `DB1.DBX580.0` | `DB1,X580.0` | `ns=3;s="DB1_Cmd"."PumpStart"` | BOOL | OUTPUT | — | RO | PLC output coil: Pump P-101 start request |
| 2 | `DB1_Cmd.PumpStop` | `DB1.DBX580.1` | `DB1,X580.1` | `ns=3;s="DB1_Cmd"."PumpStop"` | BOOL | OUTPUT | — | RO | PLC output coil: Pump P-101 stop request |
| 3 | `DB1_Cmd.InletValveOpen` | `DB1.DBX580.2` | `DB1,X580.2` | `ns=3;s="DB1_Cmd"."InletValveOpen"` | BOOL | OUTPUT | — | RO | PLC output coil: Inlet valve open command |
| 4 | `DB1_Cmd.OutletValveOpen` | `DB1.DBX580.3` | `DB1,X580.3` | `ns=3;s="DB1_Cmd"."OutletValveOpen"` | BOOL | OUTPUT | — | RO | PLC output coil: Outlet valve open command |
| 5 | `DB1_Cmd.ControlValveSetpoint_pct` | `DB1.DBD582` | `DB1,REAL582` | `ns=3;s="DB1_Cmd"."ControlValveSetpoint_pct"` | REAL | OUTPUT | % | RO | PLC analog output: Control valve position setpoint (%) |
| 6 | `DB1_Cmd.AlarmReset` | `DB1.DBX580.4` | `DB1,X580.4` | `ns=3;s="DB1_Cmd"."AlarmReset"` | BOOL | OUTPUT | — | RO | PLC output coil: Acknowledge & reset latched alarms/trips |
| 7 | `DB1_Ctrl.StartCmd` | `DB1.DBX604.0` | `DB1,X604.0` | `ns=3;s="DB1_Ctrl"."StartCmd"` | BOOL | INPUT | — | RO | PLC master start command evaluated in TIA Portal |
| 8 | `DB1_Ctrl.StopCmd` | `DB1.DBX604.1` | `DB1,X604.1` | `ns=3;s="DB1_Ctrl"."StopCmd"` | BOOL | INPUT | — | RO | PLC master stop command evaluated in TIA Portal |
| 9 | `DB1_Ctrl.ResetCmd` | `DB1.DBX604.2` | `DB1,X604.2` | `ns=3;s="DB1_Ctrl"."ResetCmd"` | BOOL | INPUT | — | RO | PLC master fault/statistics reset command |
| 10 | `DB1_Ctrl.SystemEnabled` | `DB1.DBX604.3` | `DB1,X604.3` | `ns=3;s="DB1_Ctrl"."SystemEnabled"` | BOOL | OUTPUT | — | RO | System interlocks & safety loop satisfied (PLC enabled) |
| 11 | `DB1_Ctrl.SystemRunning` | `DB1.DBX604.4` | `DB1,X604.4` | `ns=3;s="DB1_Ctrl"."SystemRunning"` | BOOL | OUTPUT | — | RO | PLC process actively running state |
| 12 | `DB1_Ctrl.SystemStopped` | `DB1.DBX604.5` | `DB1,X604.5` | `ns=3;s="DB1_Ctrl"."SystemStopped"` | BOOL | OUTPUT | — | RO | PLC process stopped state |
| 13 | `DB1_Ctrl.SystemReady` | `DB1.DBX604.6` | `DB1,X604.6` | `ns=3;s="DB1_Ctrl"."SystemReady"` | BOOL | OUTPUT | — | RO | PLC ready to accept START command |
| 14 | `DB1_Ctrl.SystemFault` | `DB1.DBX604.7` | `DB1,X604.7` | `ns=3;s="DB1_Ctrl"."SystemFault"` | BOOL | OUTPUT | — | RO | PLC latched system fault condition |
| 15 | `DB1_Ctrl.OperatingMode` | `DB1.DBB606` | `DB1,S606.12` | `ns=3;s="DB1_Ctrl"."OperatingMode"` | STRING[12] | OUTPUT | — | RO | PLC operating mode (AUTO / MANUAL / STOPPED / FAULT, bytes 606..619) |

---

## Category B — Water Tank Process (`B_TANK_PROC`) (71 tags)

Tank geometry, live water level, volume, hydraulic flows, pressures, temperatures, pump/valve telemetry, transmitter chains (`LT-101`, `FT-101`, `FT-102`, `PT-101..103`, `TT-101`), thermal energy balance, and tank level alarms/switches (`HH/H/L/LL`, `LSH`, `LSL`).

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Tank.WaterLevel_m` | `DB1.DBD0` | `DB1,REAL0` | `ns=3;s="DB1_Tank"."WaterLevel_m"` | REAL | INPUT | m | RO | Tank water level (LT-101 / process height) |
| 2 | `DB1_Tank.WaterLevel_pct` | `DB1.DBD4` | `DB1,REAL4` | `ns=3;s="DB1_Tank"."WaterLevel_pct"` | REAL | INPUT | % | RO | Tank fill percentage (0-100%) |
| 3 | `DB1_Tank.MaxLevel_m` | `DB1.DBD8` | `DB1,REAL8` | `ns=3;s="DB1_Tank"."MaxLevel_m"` | REAL | INOUT | m | RO | Maximum cylindrical tank height Hmax |
| 4 | `DB1_Tank.MaxCapacity_L` | `DB1.DBW12` | `DB1,INT12` | `ns=3;s="DB1_Tank"."MaxCapacity_L"` | INT | INOUT | L | RO | Maximum tank operating capacity in liters |
| 5 | `DB1_Tank.Radius_m` | `DB1.DBD16` | `DB1,REAL16` | `ns=3;s="DB1_Tank"."Radius_m"` | REAL | INPUT | m | RO | Computed tank inner radius |
| 6 | `DB1_Tank.Area_m2` | `DB1.DBD20` | `DB1,REAL20` | `ns=3;s="DB1_Tank"."Area_m2"` | REAL | INPUT | m² | RO | Computed tank cross-sectional area |
| 7 | `DB1_Tank.Volume_L` | `DB1.DBD24` | `DB1,REAL24` | `ns=3;s="DB1_Tank"."Volume_L"` | REAL | INPUT | L | RO | Instantaneous stored water volume |
| 8 | `DB1_Tank.HydroPressure_bar` | `DB1.DBD28` | `DB1,REAL28` | `ns=3;s="DB1_Tank"."HydroPressure_bar"` | REAL | INPUT | bar | RO | Hydrostatic tank bottom pressure (PT-101) |
| 9 | `DB1_Flow.Inlet_Lmin` | `DB1.DBD32` | `DB1,REAL32` | `ns=3;s="DB1_Flow"."Inlet_Lmin"` | REAL | INPUT | L/min | RO | Inlet volumetric flow measurement (FT-101) |
| 10 | `DB1_Flow.Outlet_Lmin` | `DB1.DBD36` | `DB1,REAL36` | `ns=3;s="DB1_Flow"."Outlet_Lmin"` | REAL | INPUT | L/min | RO | Outlet volumetric flow measurement (FT-102) |
| 11 | `DB1_Flow.Recirc_Lmin` | `DB1.DBD130` | `DB1,REAL130` | `ns=3;s="DB1_Flow"."Recirc_Lmin"` | REAL | INPUT | L/min | RO | Recirculation bypass flow rate (HV-103) |
| 12 | `DB1_Flow.Drain_Lmin` | `DB1.DBD40` | `DB1,REAL40` | `ns=3;s="DB1_Flow"."Drain_Lmin"` | REAL | INPUT | L/min | RO | Gravity drain flow rate (DV-101) |
| 13 | `DB1_Flow.InletVelocity_ms` | `DB1.DBD44` | `DB1,REAL44` | `ns=3;s="DB1_Flow"."InletVelocity_ms"` | REAL | INPUT | m/s | RO | Inlet pipe fluid velocity |
| 14 | `DB1_Flow.OutletVelocity_ms` | `DB1.DBD48` | `DB1,REAL48` | `ns=3;s="DB1_Flow"."OutletVelocity_ms"` | REAL | INPUT | m/s | RO | Outlet pipe fluid velocity |
| 15 | `DB1_Flow.SuctionPressure_bar` | `DB1.DBD134` | `DB1,REAL134` | `ns=3;s="DB1_Flow"."SuctionPressure_bar"` | REAL | INPUT | bar | RO | Pump suction pressure |
| 16 | `DB1_Flow.Pressure_bar` | `DB1.DBD52` | `DB1,REAL52` | `ns=3;s="DB1_Flow"."Pressure_bar"` | REAL | INPUT | bar | RO | Pump discharge line pressure (PT-102) |
| 17 | `DB1_Flow.OutletPressure_bar` | `DB1.DBD56` | `DB1,REAL56` | `ns=3;s="DB1_Flow"."OutletPressure_bar"` | REAL | INPUT | bar | RO | Downstream outlet header pressure (PT-103) |
| 18 | `DB1_Flow.Temp_C` | `DB1.DBD60` | `DB1,REAL60` | `ns=3;s="DB1_Flow"."Temp_C"` | REAL | INPUT | °C | RO | Process water temperature (TT-101) |
| 19 | `DB1_Flow.Density_kgm3` | `DB1.DBD64` | `DB1,REAL64` | `ns=3;s="DB1_Flow"."Density_kgm3"` | REAL | INPUT | kg/m³ | RO | Temperature-compensated water density |
| 20 | `DB1_Sensors.LT101_Phys_m` | `DB1.DBD260` | `DB1,REAL260` | `ns=3;s="DB1_Sensors"."LT101_Phys_m"` | REAL | INPUT | m | RO | LT-101 true physical tank level |
| 21 | `DB1_Sensors.LT101_mA` | `DB1.DBD264` | `DB1,REAL264` | `ns=3;s="DB1_Sensors"."LT101_mA"` | REAL | INPUT | mA | RO | LT-101 4-20 mA analog loop current |
| 22 | `DB1_Sensors.LT101_IW` | `IW64` | `PIW64` | `ns=3;s="DB1_Sensors"."LT101_IW"` | INT | INPUT | cnt | RO | S7 analog input raw counts (0..27648 / ±32768) |
| 23 | `DB1_Sensors.LT101_PLC_m` | `DB1.DBD268` | `DB1,REAL268` | `ns=3;s="DB1_Sensors"."LT101_PLC_m"` | REAL | INPUT | m | RO | PLC SCALE_X normalized level value |
| 24 | `DB1_Sensors.LT101_SCADA_m` | `DB1.DBD272` | `DB1,REAL272` | `ns=3;s="DB1_Sensors"."LT101_SCADA_m"` | REAL | INPUT | m | RO | SCADA displayed level measurement |
| 25 | `DB1_Sensors.LT101_Offset_m` | `DB1.DBD276` | `DB1,REAL276` | `ns=3;s="DB1_Sensors"."LT101_Offset_m"` | REAL | INOUT | m | RO | LT-101 zero calibration offset |
| 26 | `DB1_Sensors.LT101_Noise_m` | `DB1.DBD280` | `DB1,REAL280` | `ns=3;s="DB1_Sensors"."LT101_Noise_m"` | REAL | INOUT | m | RO | LT-101 measurement noise standard deviation |
| 27 | `DB1_Sensors.FT101_Phys_Lmin` | `DB1.DBD304` | `DB1,REAL304` | `ns=3;s="DB1_Sensors"."FT101_Phys_Lmin"` | REAL | INPUT | L/min | RO | FT-101 true physical inlet flow |
| 28 | `DB1_Sensors.FT101_mA` | `DB1.DBD308` | `DB1,REAL308` | `ns=3;s="DB1_Sensors"."FT101_mA"` | REAL | INPUT | mA | RO | FT-101 4-20 mA analog loop current |
| 29 | `DB1_Sensors.FT101_IW` | `IW66` | `PIW66` | `ns=3;s="DB1_Sensors"."FT101_IW"` | INT | INPUT | cnt | RO | FT-101 raw S7 analog input word |
| 30 | `DB1_Sensors.FT101_SCADA_Lmin` | `DB1.DBD312` | `DB1,REAL312` | `ns=3;s="DB1_Sensors"."FT101_SCADA_Lmin"` | REAL | INPUT | L/min | RO | FT-101 SCADA flow readout |
| 31 | `DB1_Sensors.FT101_Total_L` | `DB1.DBD316` | `DB1,REAL316` | `ns=3;s="DB1_Sensors"."FT101_Total_L"` | REAL | INPUT | L | RO | FT-101 cumulative inlet volume totalizer |
| 32 | `DB1_Sensors.FT101_TotalReset` | `DB1.DBX91.0` | `DB1,X91.0` | `ns=3;s="DB1_Sensors"."FT101_TotalReset"` | BOOL | OUTPUT | — | RO | Reset FT-101 totalized volume counter |
| 33 | `DB1_Sensors.FT102_Phys_Lmin` | `DB1.DBD340` | `DB1,REAL340` | `ns=3;s="DB1_Sensors"."FT102_Phys_Lmin"` | REAL | INPUT | L/min | RO | FT-102 true physical outlet flow |
| 34 | `DB1_Sensors.FT102_mA` | `DB1.DBD344` | `DB1,REAL344` | `ns=3;s="DB1_Sensors"."FT102_mA"` | REAL | INPUT | mA | RO | FT-102 4-20 mA analog loop current |
| 35 | `DB1_Sensors.FT102_IW` | `IW68` | `PIW68` | `ns=3;s="DB1_Sensors"."FT102_IW"` | INT | INPUT | cnt | RO | FT-102 raw S7 analog input word |
| 36 | `DB1_Sensors.FT102_SCADA_Lmin` | `DB1.DBD348` | `DB1,REAL348` | `ns=3;s="DB1_Sensors"."FT102_SCADA_Lmin"` | REAL | INPUT | L/min | RO | FT-102 SCADA flow readout |
| 37 | `DB1_Sensors.FT102_Total_L` | `DB1.DBD352` | `DB1,REAL352` | `ns=3;s="DB1_Sensors"."FT102_Total_L"` | REAL | INPUT | L | RO | FT-102 cumulative outlet volume totalizer |
| 38 | `DB1_Sensors.FT102_TotalReset` | `DB1.DBX91.1` | `DB1,X91.1` | `ns=3;s="DB1_Sensors"."FT102_TotalReset"` | BOOL | OUTPUT | — | RO | Reset FT-102 totalized volume counter |
| 39 | `DB1_Sensors.PT101_Static_bar` | `DB1.DBD376` | `DB1,REAL376` | `ns=3;s="DB1_Sensors"."PT101_Static_bar"` | REAL | INPUT | bar | RO | PT-101 tank static pressure |
| 40 | `DB1_Sensors.PT101_SCADA_bar` | `DB1.DBD380` | `DB1,REAL380` | `ns=3;s="DB1_Sensors"."PT101_SCADA_bar"` | REAL | INPUT | bar | RO | PT-101 SCADA reading |
| 41 | `DB1_Sensors.PT101_IW` | `IW70` | `PIW70` | `ns=3;s="DB1_Sensors"."PT101_IW"` | INT | INPUT | cnt | RO | PT-101 raw S7 analog input word |
| 42 | `DB1_Sensors.PT102_Static_bar` | `DB1.DBD404` | `DB1,REAL404` | `ns=3;s="DB1_Sensors"."PT102_Static_bar"` | REAL | INPUT | bar | RO | PT-102 pump discharge static pressure |
| 43 | `DB1_Sensors.PT102_Dyn_bar` | `DB1.DBD408` | `DB1,REAL408` | `ns=3;s="DB1_Sensors"."PT102_Dyn_bar"` | REAL | INPUT | bar | RO | PT-102 dynamic velocity pressure (0.5*rho*v^2) |
| 44 | `DB1_Sensors.PT102_SCADA_bar` | `DB1.DBD412` | `DB1,REAL412` | `ns=3;s="DB1_Sensors"."PT102_SCADA_bar"` | REAL | INPUT | bar | RO | PT-102 SCADA reading |
| 45 | `DB1_Sensors.PT102_IW` | `IW72` | `PIW72` | `ns=3;s="DB1_Sensors"."PT102_IW"` | INT | INPUT | cnt | RO | PT-102 raw S7 analog input word |
| 46 | `DB1_Sensors.PT103_Static_bar` | `DB1.DBD436` | `DB1,REAL436` | `ns=3;s="DB1_Sensors"."PT103_Static_bar"` | REAL | INPUT | bar | RO | PT-103 downstream static pressure |
| 47 | `DB1_Sensors.PT103_Dyn_bar` | `DB1.DBD440` | `DB1,REAL440` | `ns=3;s="DB1_Sensors"."PT103_Dyn_bar"` | REAL | INPUT | bar | RO | PT-103 downstream dynamic pressure |
| 48 | `DB1_Sensors.PT103_SCADA_bar` | `DB1.DBD444` | `DB1,REAL444` | `ns=3;s="DB1_Sensors"."PT103_SCADA_bar"` | REAL | INPUT | bar | RO | PT-103 SCADA reading |
| 49 | `DB1_Sensors.PT103_IW` | `IW74` | `PIW74` | `ns=3;s="DB1_Sensors"."PT103_IW"` | INT | INPUT | cnt | RO | PT-103 raw S7 analog input word |
| 50 | `DB1_Sensors.TT101_Phys_C` | `DB1.DBD468` | `DB1,REAL468` | `ns=3;s="DB1_Sensors"."TT101_Phys_C"` | REAL | INPUT | °C | RO | TT-101 true water temperature |
| 51 | `DB1_Sensors.TT101_mA` | `DB1.DBD472` | `DB1,REAL472` | `ns=3;s="DB1_Sensors"."TT101_mA"` | REAL | INPUT | mA | RO | TT-101 4-20 mA analog loop current |
| 52 | `DB1_Sensors.TT101_IW` | `IW76` | `PIW76` | `ns=3;s="DB1_Sensors"."TT101_IW"` | INT | INPUT | cnt | RO | TT-101 raw S7 analog input word |
| 53 | `DB1_Sensors.TT101_SCADA_C` | `DB1.DBD476` | `DB1,REAL476` | `ns=3;s="DB1_Sensors"."TT101_SCADA_C"` | REAL | INPUT | °C | RO | TT-101 SCADA temperature readout |
| 54 | `DB1_Sensors.TT101_Offset_C` | `DB1.DBD480` | `DB1,REAL480` | `ns=3;s="DB1_Sensors"."TT101_Offset_C"` | REAL | INOUT | °C | RO | TT-101 RTD calibration offset |
| 55 | `DB1_Thermal.Ambient_C` | `DB1.DBD544` | `DB1,REAL544` | `ns=3;s="DB1_Thermal"."Ambient_C"` | REAL | INOUT | °C | RO | Ambient plant air temperature |
| 56 | `DB1_Thermal.InletSupply_C` | `DB1.DBD548` | `DB1,REAL548` | `ns=3;s="DB1_Thermal"."InletSupply_C"` | REAL | INOUT | °C | RO | Incoming makeup water temperature |
| 57 | `DB1_Thermal.HeatLoss_Wm2K` | `DB1.DBD552` | `DB1,REAL552` | `ns=3;s="DB1_Thermal"."HeatLoss_Wm2K"` | REAL | INOUT | W/m²K | RO | Tank wall overall heat transfer coefficient U |
| 58 | `DB1_Thermal.Heater_kW` | `DB1.DBD556` | `DB1,REAL556` | `ns=3;s="DB1_Thermal"."Heater_kW"` | REAL | INOUT | kW | RO | Immersion heater power input |
| 59 | `DB1_Thermal.PumpHeat_kW` | `DB1.DBD560` | `DB1,REAL560` | `ns=3;s="DB1_Thermal"."PumpHeat_kW"` | REAL | INPUT | kW | RO | Pump thermal dissipation to fluid |
| 60 | `DB1_Thermal.AmbientLoss_kW` | `DB1.DBD564` | `DB1,REAL564` | `ns=3;s="DB1_Thermal"."AmbientLoss_kW"` | REAL | INPUT | kW | RO | Tank shell ambient heat loss |
| 61 | `DB1_Thermal.NetHeat_kW` | `DB1.DBD568` | `DB1,REAL568` | `ns=3;s="DB1_Thermal"."NetHeat_kW"` | REAL | INPUT | kW | RO | Net enthalpy balance rate |
| 62 | `DB1_Alarms.HighLevel` | `DB1.DBX90.0` | `DB1,X90.0` | `ns=3;s="DB1_Alarms"."HighLevel"` | BOOL | INPUT | — | RO | High level warning alarm |
| 63 | `DB1_Alarms.LowLevel` | `DB1.DBX90.1` | `DB1,X90.1` | `ns=3;s="DB1_Alarms"."LowLevel"` | BOOL | INPUT | — | RO | Low level warning alarm |
| 64 | `DB1_Alarms.HighSwitch_LSH` | `DB1.DBX90.2` | `DB1,X90.2` | `ns=3;s="DB1_Alarms"."HighSwitch_LSH"` | BOOL | INPUT | — | RO | Discrete high-level switch input LSH-101 (85%) |
| 65 | `DB1_Alarms.LowSwitch_LSL` | `DB1.DBX90.3` | `DB1,X90.3` | `ns=3;s="DB1_Alarms"."LowSwitch_LSL"` | BOOL | INPUT | — | RO | Discrete low-level switch input LSL-101 (15%) |
| 66 | `DB1_Tank.WaterInletStatus` | `DB1.DBX620.0` | `DB1,X620.0` | `ns=3;s="DB1_Tank"."WaterInletStatus"` | BOOL | OUTPUT | — | RO | Water inlet stream active status from PLC |
| 67 | `DB1_Tank.WaterOutletStatus` | `DB1.DBX620.1` | `DB1,X620.1` | `ns=3;s="DB1_Tank"."WaterOutletStatus"` | BOOL | OUTPUT | — | RO | Water outlet stream active status from PLC |
| 68 | `DB1_Tank.FillingStatus` | `DB1.DBX620.2` | `DB1,X620.2` | `ns=3;s="DB1_Tank"."FillingStatus"` | BOOL | OUTPUT | — | RO | Tank net water level rising (filling active) |
| 69 | `DB1_Tank.EmptyingStatus` | `DB1.DBX620.3` | `DB1,X620.3` | `ns=3;s="DB1_Tank"."EmptyingStatus"` | BOOL | OUTPUT | — | RO | Tank net water level falling (emptying active) |
| 70 | `DB1_Alarms.HighHighLevel` | `DB1.DBX620.4` | `DB1,X620.4` | `ns=3;s="DB1_Alarms"."HighHighLevel"` | BOOL | INPUT | — | RO | Critical High-High tank level alarm (HH >= 95%) |
| 71 | `DB1_Alarms.LowLowLevel` | `DB1.DBX620.5` | `DB1,X620.5` | `ns=3;s="DB1_Alarms"."LowLowLevel"` | BOOL | INPUT | — | RO | Critical Low-Low tank level alarm (LL <= 5%) |

---

## Category C — Process Statistics (`C_STATISTICS`) (10 tags)

PLC-calculated runtime counters, start/stop cycle counters, totalized water filled/discharged, current filling/emptying rates, and min/max level extremes.

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Stats.TotalOperatingTime_s` | `DB1.DBD622` | `DB1,DINT622` | `ns=3;s="DB1_Stats"."TotalOperatingTime_s"` | DINT | OUTPUT | s | RO | Cumulative PLC runtime counter across all cycles (seconds) |
| 2 | `DB1_Stats.CurrentOperatingTime_s` | `DB1.DBD626` | `DB1,DINT626` | `ns=3;s="DB1_Stats"."CurrentOperatingTime_s"` | DINT | OUTPUT | s | RO | Elapsed operating time for active run cycle (seconds) |
| 3 | `DB1_Stats.TotalStartCycles` | `DB1.DBD630` | `DB1,DINT630` | `ns=3;s="DB1_Stats"."TotalStartCycles"` | DINT | OUTPUT | cyc | RO | Cumulative count of PLC start transitions |
| 4 | `DB1_Stats.TotalStopCycles` | `DB1.DBD634` | `DB1,DINT634` | `ns=3;s="DB1_Stats"."TotalStopCycles"` | DINT | OUTPUT | cyc | RO | Cumulative count of PLC stop transitions |
| 5 | `DB1_Stats.TotalWaterFilled_L` | `DB1.DBD638` | `DB1,REAL638` | `ns=3;s="DB1_Stats"."TotalWaterFilled_L"` | REAL | OUTPUT | L | RO | Total integrated inlet water volume filled (liters) |
| 6 | `DB1_Stats.TotalWaterDischarged_L` | `DB1.DBD642` | `DB1,REAL642` | `ns=3;s="DB1_Stats"."TotalWaterDischarged_L"` | REAL | OUTPUT | L | RO | Total integrated outlet + drain water volume discharged (liters) |
| 7 | `DB1_Stats.CurrentFillingRate_Lmin` | `DB1.DBD646` | `DB1,REAL646` | `ns=3;s="DB1_Stats"."CurrentFillingRate_Lmin"` | REAL | OUTPUT | L/min | RO | Current net positive filling rate computed in PLC |
| 8 | `DB1_Stats.CurrentEmptyingRate_Lmin` | `DB1.DBD650` | `DB1,REAL650` | `ns=3;s="DB1_Stats"."CurrentEmptyingRate_Lmin"` | REAL | OUTPUT | L/min | RO | Current net negative emptying rate computed in PLC |
| 9 | `DB1_Stats.MaxRecordedLevel_pct` | `DB1.DBD654` | `DB1,REAL654` | `ns=3;s="DB1_Stats"."MaxRecordedLevel_pct"` | REAL | OUTPUT | % | RO | Peak tank level percentage recorded by PLC |
| 10 | `DB1_Stats.MinRecordedLevel_pct` | `DB1.DBD658` | `DB1,REAL658` | `ns=3;s="DB1_Stats"."MinRecordedLevel_pct"` | REAL | OUTPUT | % | RO | Minimum tank level percentage recorded by PLC |

---

## Category D — Alarms & Diagnostics (`D_ALARMS_DIAG`) (24 tags)

Active alarm flags, alarm code/description/timestamp, process/sensor/valve/dry-run/overpressure/dead-head faults, hardwired E-Stop, and communication diagnostic code.

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Valve.InletFault` | `DB1.DBX68.6` | `DB1,X68.6` | `ns=3;s="DB1_Valve"."InletFault"` | BOOL | INPUT | — | RO | Inlet valve actuator fault feedback (PLC input) |
| 2 | `DB1_Valve.OutletFault` | `DB1.DBX68.7` | `DB1,X68.7` | `ns=3;s="DB1_Valve"."OutletFault"` | BOOL | INPUT | — | RO | Outlet valve actuator fault feedback (PLC input) |
| 3 | `DB1_Valve.SuctionFault` | `DB1.DBX69.0` | `DB1,X69.0` | `ns=3;s="DB1_Valve"."SuctionFault"` | BOOL | INPUT | — | RO | Suction valve fault feedback (PLC input) |
| 4 | `DB1_Sensors.LT101_Fault` | `DB1.DBB284` | `DB1,S284.18` | `ns=3;s="DB1_Sensors"."LT101_Fault"` | STRING[18] | INPUT | — | RO | LT-101 sensor diagnostic state (bytes 284..303) |
| 5 | `DB1_Sensors.FT101_Fault` | `DB1.DBB320` | `DB1,S320.18` | `ns=3;s="DB1_Sensors"."FT101_Fault"` | STRING[18] | INPUT | — | RO | FT-101 sensor diagnostic state (bytes 320..339) |
| 6 | `DB1_Sensors.FT102_Fault` | `DB1.DBB356` | `DB1,S356.18` | `ns=3;s="DB1_Sensors"."FT102_Fault"` | STRING[18] | INPUT | — | RO | FT-102 sensor diagnostic state (bytes 356..375) |
| 7 | `DB1_Sensors.PT101_Fault` | `DB1.DBB384` | `DB1,S384.18` | `ns=3;s="DB1_Sensors"."PT101_Fault"` | STRING[18] | INPUT | — | RO | PT-101 sensor diagnostic state (bytes 384..403) |
| 8 | `DB1_Sensors.PT102_Fault` | `DB1.DBB416` | `DB1,S416.18` | `ns=3;s="DB1_Sensors"."PT102_Fault"` | STRING[18] | INPUT | — | RO | PT-102 sensor diagnostic state (bytes 416..435) |
| 9 | `DB1_Sensors.PT103_Fault` | `DB1.DBB448` | `DB1,S448.18` | `ns=3;s="DB1_Sensors"."PT103_Fault"` | STRING[18] | INPUT | — | RO | PT-103 sensor diagnostic state (bytes 448..467) |
| 10 | `DB1_Sensors.TT101_Fault` | `DB1.DBB484` | `DB1,S484.18` | `ns=3;s="DB1_Sensors"."TT101_Fault"` | STRING[18] | INPUT | — | RO | TT-101 sensor diagnostic state (bytes 484..503) |
| 11 | `DB1_Sensors.AnyFault` | `DB1.DBX91.2` | `DB1,X91.2` | `ns=3;s="DB1_Sensors"."AnyFault"` | BOOL | INPUT | — | RO | Aggregated transmitter fault bit |
| 12 | `DB1_Sensors.FaultedTags` | `DB1.DBB504` | `DB1,S504.38` | `ns=3;s="DB1_Sensors"."FaultedTags"` | STRING[38] | INPUT | — | RO | Comma-separated active sensor faults (bytes 504..543) |
| 13 | `DB1_Alarms.DeadHead` | `DB1.DBX90.4` | `DB1,X90.4` | `ns=3;s="DB1_Alarms"."DeadHead"` | BOOL | INPUT | — | RO | Pump dead-head alarm |
| 14 | `DB1_Alarms.DryRun` | `DB1.DBX90.5` | `DB1,X90.5` | `ns=3;s="DB1_Alarms"."DryRun"` | BOOL | INPUT | — | RO | Low suction / dry-run trip |
| 15 | `DB1_Alarms.OverPressure` | `DB1.DBX91.4` | `DB1,X91.4` | `ns=3;s="DB1_Alarms"."OverPressure"` | BOOL | INPUT | — | RO | Discharge overpressure trip |
| 16 | `DB1_Alarms.ValveFault` | `DB1.DBX91.5` | `DB1,X91.5` | `ns=3;s="DB1_Alarms"."ValveFault"` | BOOL | INPUT | — | RO | Valve actuator fault alarm |
| 17 | `DB1_Alarms.SensorFault` | `DB1.DBX91.6` | `DB1,X91.6` | `ns=3;s="DB1_Alarms"."SensorFault"` | BOOL | INPUT | — | RO | Instrumentation loop / transmitter fault |
| 18 | `DB1_Alarms.ProcessFault` | `DB1.DBX90.6` | `DB1,X90.6` | `ns=3;s="DB1_Alarms"."ProcessFault"` | BOOL | INPUT | — | RO | Composite PLC process fault summary |
| 19 | `DB1_System.EmergencyStop` | `DB1.DBX91.3` | `DB1,X91.3` | `ns=3;s="DB1_System"."EmergencyStop"` | BOOL | INPUT | — | RO | Hardwired Emergency Stop safety loop status (READ-ONLY INPUT; TRUE = E-STOP ACTIVE) |
| 20 | `DB1_Alarms.ActiveAlarm` | `DB1.DBX662.0` | `DB1,X662.0` | `ns=3;s="DB1_Alarms"."ActiveAlarm"` | BOOL | OUTPUT | — | RO | Summary bit indicating at least one active PLC alarm |
| 21 | `DB1_Alarms.AlarmCode` | `DB1.DBD664` | `DB1,DINT664` | `ns=3;s="DB1_Alarms"."AlarmCode"` | DINT | OUTPUT | — | RO | Highest-priority active PLC alarm code (0 = no active alarm) |
| 22 | `DB1_Alarms.AlarmDescription` | `DB1.DBB668` | `DB1,S668.48` | `ns=3;s="DB1_Alarms"."AlarmDescription"` | STRING[48] | OUTPUT | — | RO | Active PLC alarm description text (bytes 668..717) |
| 23 | `DB1_Alarms.AlarmTimestamp` | `DB1.DBB718` | `DB1,S718.24` | `ns=3;s="DB1_Alarms"."AlarmTimestamp"` | STRING[24] | OUTPUT | — | RO | PLC-formatted alarm timestamp string (bytes 718..743) |
| 24 | `DB1_Diag.CommDiagCode` | `DB1.DBD744` | `DB1,DINT744` | `ns=3;s="DB1_Diag"."CommDiagCode"` | DINT | OUTPUT | — | RO | PLC PROFINET / communication diagnostic status code (0 = healthy) |

---

## Category E — Animation & Visualization (`E_ANIM_VIS`) (38 tags)

Visualization-gating signals emitted by the PLC (`AnimationEnable`, inlet/outlet animation states, filling percentage, pump/valve/process state strings).

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Pump.Running` | `DB1.DBX68.0` | `DB1,X68.0` | `ns=3;s="DB1_Pump"."Running"` | BOOL | INOUT | — | RO | Pump P-101 run feedback / legacy run bit |
| 2 | `DB1_Pump.State` | `DB1.DBB586` | `DB1,S586.16` | `ns=3;s="DB1_Pump"."State"` | STRING[16] | INPUT | — | RO | Pump state (OFF / STARTING / RUNNING / STOPPING / FAULT, bytes 586..603) |
| 3 | `DB1_Pump.SpeedSetpoint_pct` | `DB1.DBD102` | `DB1,REAL102` | `ns=3;s="DB1_Pump"."SpeedSetpoint_pct"` | REAL | INOUT | % | RO | VFD speed setpoint (%) |
| 4 | `DB1_Pump.Speed_rpm` | `DB1.DBW70` | `DB1,INT70` | `ns=3;s="DB1_Pump"."Speed_rpm"` | INT | INPUT | RPM | RO | Measured pump motor speed feedback (RPM) |
| 5 | `DB1_Pump.RatedPower_kW` | `DB1.DBD106` | `DB1,REAL106` | `ns=3;s="DB1_Pump"."RatedPower_kW"` | REAL | INOUT | kW | RO | Motor rated nameplate power |
| 6 | `DB1_Pump.RatedSpeed_rpm` | `DB1.DBW110` | `DB1,INT110` | `ns=3;s="DB1_Pump"."RatedSpeed_rpm"` | INT | INOUT | RPM | RO | Pump rated synchronous speed |
| 7 | `DB1_Pump.RatedHead_m` | `DB1.DBD114` | `DB1,REAL114` | `ns=3;s="DB1_Pump"."RatedHead_m"` | REAL | INOUT | m | RO | Pump shutoff / BEP rated head |
| 8 | `DB1_Pump.Head_m` | `DB1.DBD118` | `DB1,REAL118` | `ns=3;s="DB1_Pump"."Head_m"` | REAL | INPUT | m | RO | Instantaneous pump head developed |
| 9 | `DB1_Pump.Efficiency_pct` | `DB1.DBD74` | `DB1,REAL74` | `ns=3;s="DB1_Pump"."Efficiency_pct"` | REAL | INPUT | % | RO | Pump hydraulic efficiency |
| 10 | `DB1_Pump.Power_kW` | `DB1.DBD78` | `DB1,REAL78` | `ns=3;s="DB1_Pump"."Power_kW"` | REAL | INPUT | kW | RO | Motor shaft mechanical power |
| 11 | `DB1_Pump.MinSuction_bar` | `DB1.DBD122` | `DB1,REAL122` | `ns=3;s="DB1_Pump"."MinSuction_bar"` | REAL | INOUT | bar | RO | Minimum suction pressure interlock threshold |
| 12 | `DB1_Pump.MaxPressure_bar` | `DB1.DBD126` | `DB1,REAL126` | `ns=3;s="DB1_Pump"."MaxPressure_bar"` | REAL | INOUT | bar | RO | Overpressure trip limit |
| 13 | `DB1_Valve.OutletOpen` | `DB1.DBX68.1` | `DB1,X68.1` | `ns=3;s="DB1_Valve"."OutletOpen"` | BOOL | INOUT | — | RO | Outlet valve FCV-102 open/close command & state |
| 14 | `DB1_Valve.InletOpening_pct` | `DB1.DBD82` | `DB1,REAL82` | `ns=3;s="DB1_Valve"."InletOpening_pct"` | REAL | INOUT | % | RO | FCV-101 inlet modulating valve setpoint |
| 15 | `DB1_Valve.OutletOpening_pct` | `DB1.DBD86` | `DB1,REAL86` | `ns=3;s="DB1_Valve"."OutletOpening_pct"` | REAL | INOUT | % | RO | FCV-102 outlet modulating valve setpoint |
| 16 | `DB1_Valve.InletActual_pct` | `DB1.DBD138` | `DB1,REAL138` | `ns=3;s="DB1_Valve"."InletActual_pct"` | REAL | INPUT | % | RO | Inlet control valve position feedback |
| 17 | `DB1_Valve.OutletActual_pct` | `DB1.DBD142` | `DB1,REAL142` | `ns=3;s="DB1_Valve"."OutletActual_pct"` | REAL | INPUT | % | RO | Outlet control valve position feedback |
| 18 | `DB1_Valve.RecircOpening_pct` | `DB1.DBD146` | `DB1,REAL146` | `ns=3;s="DB1_Valve"."RecircOpening_pct"` | REAL | INOUT | % | RO | HV-103 recirculation bypass valve position |
| 19 | `DB1_Valve.InletIsoOpen` | `DB1.DBX68.2` | `DB1,X68.2` | `ns=3;s="DB1_Valve"."InletIsoOpen"` | BOOL | INOUT | — | RO | HV-100 inlet isolation valve |
| 20 | `DB1_Valve.SuctionIsoOpen` | `DB1.DBX68.3` | `DB1,X68.3` | `ns=3;s="DB1_Valve"."SuctionIsoOpen"` | BOOL | INOUT | — | RO | HV-101 pump suction isolation valve |
| 21 | `DB1_Valve.OutletIsoOpen` | `DB1.DBX68.4` | `DB1,X68.4` | `ns=3;s="DB1_Valve"."OutletIsoOpen"` | BOOL | INOUT | — | RO | HV-102 outlet isolation valve |
| 22 | `DB1_Valve.DrainOpen` | `DB1.DBX68.5` | `DB1,X68.5` | `ns=3;s="DB1_Valve"."DrainOpen"` | BOOL | INOUT | — | RO | DV-101 tank drain valve |
| 23 | `DB1_Valve.InletState` | `DB1.DBB150` | `DB1,S150.16` | `ns=3;s="DB1_Valve"."InletState"` | STRING[16] | INPUT | — | RO | Inlet valve operational state feedback (bytes 150..167) |
| 24 | `DB1_Valve.OutletState` | `DB1.DBB170` | `DB1,S170.16` | `ns=3;s="DB1_Valve"."OutletState"` | STRING[16] | INPUT | — | RO | Outlet valve operational state feedback (bytes 170..187) |
| 25 | `DB1_Valve.RecircState` | `DB1.DBB190` | `DB1,S190.16` | `ns=3;s="DB1_Valve"."RecircState"` | STRING[16] | INPUT | — | RO | Bypass valve operational state feedback (bytes 190..207) |
| 26 | `DB1_Valve.InletChar` | `DB1.DBB210` | `DB1,S210.18` | `ns=3;s="DB1_Valve"."InletChar"` | STRING[18] | INOUT | — | RO | Inlet control valve trim characteristic (bytes 210..229) |
| 27 | `DB1_Valve.OutletChar` | `DB1.DBB230` | `DB1,S230.18` | `ns=3;s="DB1_Valve"."OutletChar"` | STRING[18] | INOUT | — | RO | Outlet control valve trim characteristic (bytes 230..249) |
| 28 | `DB1_Valve.InletCv` | `DB1.DBD250` | `DB1,REAL250` | `ns=3;s="DB1_Valve"."InletCv"` | REAL | INOUT | Cv | RO | Inlet valve flow coefficient Cv |
| 29 | `DB1_Valve.OutletCv` | `DB1.DBD254` | `DB1,REAL254` | `ns=3;s="DB1_Valve"."OutletCv"` | REAL | INOUT | Cv | RO | Outlet valve flow coefficient Cv |
| 30 | `DB1_System.LiveFlowPhysics` | `DB1.DBX90.7` | `DB1,X90.7` | `ns=3;s="DB1_System"."LiveFlowPhysics"` | BOOL | INOUT | — | RO | Enable live differential mass-balance integration (Simulation mode) |
| 31 | `DB1_System.CameraMode` | `DB1.DBB92` | `DB1,S92.8` | `ns=3;s="DB1_System"."CameraMode"` | STRING[8] | INOUT | — | RO | 3D HMI inspection camera mode (bytes 92..101) |
| 32 | `DB1_Anim.AnimationEnable` | `DB1.DBX748.0` | `DB1,X748.0` | `ns=3;s="DB1_Anim"."AnimationEnable"` | BOOL | OUTPUT | — | RO | PLC permission bit enabling 3D/2D tank & flow animations |
| 33 | `DB1_Anim.WaterInletAnimState` | `DB1.DBX748.1` | `DB1,X748.1` | `ns=3;s="DB1_Anim"."WaterInletAnimState"` | BOOL | OUTPUT | — | RO | Inlet water flow stream animation active bit |
| 34 | `DB1_Anim.WaterOutletAnimState` | `DB1.DBX748.2` | `DB1,X748.2` | `ns=3;s="DB1_Anim"."WaterOutletAnimState"` | BOOL | OUTPUT | — | RO | Outlet water flow stream animation active bit |
| 35 | `DB1_Anim.TankFilling_pct` | `DB1.DBD750` | `DB1,REAL750` | `ns=3;s="DB1_Anim"."TankFilling_pct"` | REAL | OUTPUT | % | RO | PLC-governed tank fill percentage for HMI animation (0..100%) |
| 36 | `DB1_Anim.PumpStatus` | `DB1.DBB754` | `DB1,S754.16` | `ns=3;s="DB1_Anim"."PumpStatus"` | STRING[16] | OUTPUT | — | RO | PLC pump status string for HMI animation (bytes 754..771) |
| 37 | `DB1_Anim.ValveStatus` | `DB1.DBB772` | `DB1,S772.16` | `ns=3;s="DB1_Anim"."ValveStatus"` | STRING[16] | OUTPUT | — | RO | PLC composite valve status string for HMI animation (bytes 772..789) |
| 38 | `DB1_Anim.ProcessState` | `DB1.DBB790` | `DB1,S790.16` | `ns=3;s="DB1_Anim"."ProcessState"` | STRING[16] | OUTPUT | — | RO | Overall PLC process state (STOPPED / READY / RUNNING / FILLING / EMPTYING / FAULT, bytes 790..807) |

---

## Category F — Communication & System Diagnostics (`F_COMM_DIAG`) (5 tags)

Watchdog heartbeat counter (`DB1_Comm.Heartbeat`), PLC operating mode (`RUN`/`STOP`), communication status, scan cycle time (`ms`), and last valid process update timestamp.

| # | Symbolic Tag | S7 Address | `nodes7` Item | OPC UA NodeId | Type | PLC Role | Unit | Access | Description |
| ---: | :--- | :--- | :--- | :--- | :--- | :---: | :--- | :---: | :--- |
| 1 | `DB1_Comm.Heartbeat` | `DB1.DBD808` | `DB1,DINT808` | `ns=3;s="DB1_Comm"."Heartbeat"` | DINT | OUTPUT | cnt | RO | Incrementing PLC OB1/OB30 heartbeat counter for watchdog monitoring |
| 2 | `DB1_Comm.CommStatus` | `DB1.DBB812` | `DB1,S812.16` | `ns=3;s="DB1_Comm"."CommStatus"` | STRING[16] | OUTPUT | — | RO | PLC communication diagnostic status string (bytes 812..829) |
| 3 | `DB1_Comm.PlcOperatingMode` | `DB1.DBB830` | `DB1,S830.12` | `ns=3;s="DB1_Comm"."PlcOperatingMode"` | STRING[12] | OUTPUT | — | RO | PLC CPU operating mode (RUN / STOP / STARTUP / FAULT, bytes 830..843) |
| 4 | `DB1_Comm.ScanCycle_ms` | `DB1.DBD844` | `DB1,REAL844` | `ns=3;s="DB1_Comm"."ScanCycle_ms"` | REAL | OUTPUT | ms | RO | PLC OB1 last scan cycle duration (milliseconds) |
| 5 | `DB1_Comm.LastValidUpdate` | `DB1.DBB848` | `DB1,S848.24` | `ns=3;s="DB1_Comm"."LastValidUpdate"` | STRING[24] | OUTPUT | — | RO | Timestamp of last valid PLC process cycle (bytes 848..873) |
