# 01 — PLC-Centric Control & Monitoring Architecture

## 1. Core Architectural Principle

In industrial automation, **process control and safety logic must reside in the deterministic Programmable Logic Controller (PLC)**—never in browser JavaScript or a non-deterministic web server.

In this application:

```
┌──────────────────────────────────────────────────────────┐
│   Siemens TIA Portal PLC Program (Master Controller)     │
│   • Evaluates START / STOP / RESET & Operating Mode      │
│   • Executes pump & valve sequencing + interlocks        │
│   • Computes level, volume, flow, pressure, temperature  │
│   • Generates alarms (HH/H/L/LL, DryRun, OverPress, etc.)│
│   • Accumulates statistics (runtime, cycles, totals)     │
│   • Publishes animation & heartbeat tags in DB1          │
└────────────────────────────┬─────────────────────────────┘
                             │ S7 RFC1006 (Port 102) or
                             │ OPC UA (opc.tcp:// Port 4840)
                             ▼
┌──────────────────────────────────────────────────────────┐
│   Node.js Industrial Gateway (server/plcGateway.ts)      │
│   • Strictly READ-ONLY (writes blocked: 403)             │
│   • Polls all 163 DB1 tags at configured interval        │
│   • Validates IEC types (BOOL, INT, DINT, REAL, STRING)  │
│   • Detects timeouts, CPU STOP, & Heartbeat Stalls       │
│   • Records Historian trends & ISA-18.2 alarms           │
└────────────────────────────┬─────────────────────────────┘
                             │ Real-Time Socket.IO
                             │ ("plc:status", "historian:*")
                             ▼
┌──────────────────────────────────────────────────────────┐
│   Web HMI & 3D Digital Twin (index.html, src/)           │
│   • Strictly READ-ONLY monitor & diagnostic dashboard    │
│   • Animates 3D tank, pump, valves & 2D P&ID from DB1    │
│   • Displays Category A–F live tags, stats & alarms      │
│   • Freezes animations & shows BAD on comm loss / STOP   │
└──────────────────────────────────────────────────────────┘
```

---

## 2. Responsibility Boundaries

### A. Siemens TIA Portal PLC (Master Controller)
- Evaluates `DB1_Ctrl.StartCmd`, `DB1_Ctrl.StopCmd`, and `DB1_Ctrl.ResetCmd` inside `OB1` / `FB_WaterTankProcess`.
- Enforces safety interlocks (`EmergencyStop`, `HighSwitch_LSH`, `LowSwitch_LSL`, `DryRun`, `OverPressure`, `DeadHead`) before permitting actuators to run.
- Calculates tank level (`m`, `%`, `L`), flow rates, pump RPM/head/efficiency/power, and thermal energy balance.
- Computes operating statistics (`TotalOperatingTime_s`, `CurrentOperatingTime_s`, `TotalStartCycles`, `TotalStopCycles`, `TotalWaterFilled_L`, `TotalWaterDischarged_L`, `MaxRecordedLevel_pct`, `MinRecordedLevel_pct`).
- Sets `DB1_Anim.AnimationEnable`, `WaterInletAnimState`, `WaterOutletAnimState`, and `ProcessState` to drive visualization truthfully.
- Increments `DB1_Comm.Heartbeat` periodically so external monitors can verify live PLC scans.

### B. Node.js Backend (`server.ts` & `server/plcGateway.ts`)
- Boots directly into `mode: "REAL_PLC"`, `commState: "DISCONNECTED"`, `plcMasterOnly: true` with all 163 tags initialized to `value: null`, `quality: "BAD"`.
- Connects to the target PLC only after operator authorization and explicit confirmation (`POST /api/plc/authorize` -> `POST /api/plc/connect`).
- Rejects any attempt to switch back to local JS simulation (`POST /api/plc/mode` with `SIMULATION` -> `403 PLC_MASTER_ONLY`) or write process tags (`POST /api/plc/write` -> `403 PLC_MASTER_ONLY`).
- Ignores legacy `sim:telemetry` Socket.IO payloads so external clients can never inject fake process values.
- Monitors `DB1_Comm.Heartbeat` and `DB1_Comm.PlcOperatingMode`: if the heartbeat stops changing for `max(5000 ms, 8 × pollIntervalMs)` or the PLC reports `"STOP"`, transitions to `COMM_FAULT` and marks every tag `BAD`.

### C. Web Frontend (`index.html` & `src/plc/`)
- Never runs an independent start/stop loop or fallback physics engine when PLC data is unavailable.
- Disables Start/Stop/Reset, valve, pump, setpoint, and fault-injection inputs in the UI (leaving only local camera orbit/preset controls and read-only inspection drawers enabled).
- Gates 3D & 2D animation frames on:
  1. `hardwareConnected === true` (`commState === "CONNECTED"`),
  2. `DB1_Anim.AnimationEnable !== false`, and
  3. `DB1_Ctrl.SystemStopped !== true`.
- If any of these conditions fail, pipe flow chevrons, pump shaft rotation, motor vibration, surface ripples, plunging inlet stream, and micro-bubbles stop immediately, and HUD panels clearly display `Quality: BAD` / `OFFLINE`.

---

## 3. Why Read-Only HMI Matters for Education

1. **No Split-Brain State**: Students see immediately that changing a button in a browser does nothing unless the PLC logic actually allows and executes the transition.
2. **Fail-Safe Visualization**: Unplugging Ethernet or placing the S7-1500 CPU in `STOP` immediately reveals `BAD` quality across transmitters (`LT-101`, `FT-101`, `FT-102`, `PT-101..103`, `TT-101`) rather than showing stale or simulated motion.
3. **Traceable Tag Contract**: Every visual indicator maps 1-to-1 to a real `DB1` byte/bit address and OPC UA NodeId.
