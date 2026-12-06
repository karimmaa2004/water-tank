# Water Tank Monitoring System — PLC-Centric Learning Documentation

Welcome to the engineering documentation for the **FIG. 1 Water Tank Monitoring System**. This project is designed around a **strict PLC-Centric Master Control Architecture**:

- **Siemens TIA Portal PLC (`S7-1500` / `PLCSIM Advanced`)** is the **sole master controller** (`plcMasterOnly: true`). All Start/Stop commands, valve/pump sequencing, water tank mass balance, alarms, operating statistics, safety interlocks, and animation enable flags execute exclusively inside the PLC scan cycle (`OB1` / function blocks).
- **Node.js Gateway (`server.ts`, `server/plcGateway.ts`)** is a **strictly read-only** industrial protocol bridge (`S7 RFC1006` on TCP port `102` or `OPC UA` on TCP port `4840`). It polls `DB1`, validates data types, tracks PLC heartbeat & CPU mode, logs historical trends/alarms, and broadcasts real-time snapshots over **Socket.IO**.
- **Web HMI (`index.html`, `src/`)** is a **read-only visualization, statistics, and diagnostics client**. It renders the 3D cutaway assembly, 2D P&ID schematic, ISA-18.2 alarm banner, Category C operating statistics, and live 163-tag `DB1` inspector. Web UI buttons cannot start/stop the process or overwrite PLC tags.

---

## Documentation Index

1. **[01 — PLC-Centric Control & Monitoring Architecture](./01-plc-centric-architecture.md)**
   - Architectural layers, single-source-of-truth rules, read-only enforcement (`403 PLC_MASTER_ONLY`), startup state (`REAL_PLC` / `DISCONNECTED` / `Quality: BAD`), and communication-loss animation gating.
2. **[02 — TIA Portal Setup, DB1 Memory Layout & OB1/SCL Program](./02-tia-portal-setup-and-ob1.md)**
   - Enabling PUT/GET & OPC UA on S7-1500, creating non-optimized `DB1`, understanding `STRING[N]` (`N + 2` bytes) offsets, and full structured-control (`SCL`) reference code for `OB1` / `FB_WaterTankProcess`.
3. **[03 — Complete 163-Tag DB1 Reference Database](./03-complete-plc-tag-database.md)**
   - Every single tag required by the application organized into Categories **A through F**, including exact S7 byte/bit offsets, `nodes7` addresses, OPC UA NodeIds, IEC data types, PLC roles, and engineering units.
4. **[04 — Start/Stop Logic, Safety Interlocks & Troubleshooting](./04-start-stop-interlocks-and-troubleshooting.md)**
   - How Start/Stop works exclusively inside TIA Portal, hardware safety interlocks (`E-Stop`, `LSL-101`, `LSH-101`, `DryRun`, `OverPressure`, `DeadHead`), heartbeat watchdog (`DB1_Comm.Heartbeat`), and commissioning diagnostics.

---

## Quick Verification Checklist for Students & Engineers

| Check | Expected Behavior |
| :--- | :--- |
| Server starts with no PLC attached | Mode is `REAL_PLC`, state is `DISCONNECTED`, all 163 tags show `Quality: BAD` |
| Web HMI on initial load | 3D/2D animations are frozen; HUD displays `BAD` / `OFFLINE`; Start/Stop buttons are disabled (`READ-ONLY`) |
| `START` activated in TIA Portal (`DB1_Ctrl.StartCmd` -> `SystemRunning = TRUE`, `AnimationEnable = TRUE`) | Node.js polls updated `DB1` tags -> Socket.IO emits `plc:status` -> 3D impeller, water level, ripples, and pipe chevrons animate automatically |
| `STOP` activated in TIA Portal (`DB1_Ctrl.StopCmd` -> `SystemStopped = TRUE`, `AnimationEnable = FALSE`) | Animations halt cleanly and HMI shows `STOPPED` |
| PLC cable unplugged or CPU switched to `STOP` | Heartbeat stalls or `PlcOperatingMode = "STOP"` -> Gateway sets `COMM_FAULT`, marks all tags `BAD`, and freezes HMI animations |
