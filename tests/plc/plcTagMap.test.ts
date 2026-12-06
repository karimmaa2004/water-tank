import { describe, expect, it } from "vitest";
import {
  PLC_TAG_MAP,
  PLC_TAG_SPECS,
  REAL_PLC_CORE_TAGS,
  generateTagMappingMarkdown,
  validateOpcUaType,
  validateTagWrite,
} from "../../server/plcTagMap.ts";
import type { PlcTagCategory } from "../../src/shared/types/plc.ts";

describe("PLC DB1 Tag Schema & Mapping (163-Tag PLC-Master Database)", () => {
  it("contains all 163 documented tags across 6 logical categories with unique names and S7 addresses", () => {
    expect(PLC_TAG_SPECS.length).toBe(163);
    const seenTags = new Set<string>();
    const seenAddrs = new Set<string>();
    const categories = new Set<PlcTagCategory>();

    for (const spec of PLC_TAG_SPECS) {
      expect(seenTags.has(spec.tag)).toBe(false);
      seenTags.add(spec.tag);
      expect(seenAddrs.has(spec.s7Addr)).toBe(false);
      seenAddrs.add(spec.s7Addr);
      expect(spec.opcuaNodeId).toContain('ns=3;s="');
      expect(spec.writable).toBe(false);
      expect(spec.requiresConfirmation).toBe(false);
      categories.add(spec.category);
    }

    expect(categories).toEqual(
      new Set<PlcTagCategory>([
        "A_SYS_CTRL",
        "B_TANK_PROC",
        "C_STATISTICS",
        "D_ALARMS_DIAG",
        "E_ANIM_VIS",
        "F_COMM_DIAG",
      ]),
    );
    expect(REAL_PLC_CORE_TAGS.every((t) => PLC_TAG_MAP.has(t))).toBe(true);
  });

  it("enforces read-only HMI access across control, tank, stats, alarms, animation, and comm tags", () => {
    const sampleTags = [
      "DB1_Ctrl.StartCmd",
      "DB1_Ctrl.StopCmd",
      "DB1_Ctrl.SystemRunning",
      "DB1_Ctrl.SystemStopped",
      "DB1_Tank.WaterLevel_m",
      "DB1_Tank.WaterLevel_pct",
      "DB1_Stats.TotalOperatingTime_s",
      "DB1_Stats.TotalStartCycles",
      "DB1_Alarms.ActiveAlarm",
      "DB1_Alarms.AlarmCode",
      "DB1_Anim.AnimationEnable",
      "DB1_Anim.TankFilling_pct",
      "DB1_Comm.Heartbeat",
      "DB1_Comm.PlcOperatingMode",
      "DB1_System.EmergencyStop",
    ];
    for (const tag of sampleTags) {
      const spec = PLC_TAG_MAP.get(tag);
      expect(spec).toBeDefined();
      expect(spec!.writable).toBe(false);
    }
  });

  it("avoids DB1 byte overlap between STRING, INT, DINT, and REAL allocations", () => {
    const pumpState = PLC_TAG_MAP.get("DB1_Pump.State")!;
    const startCmd = PLC_TAG_MAP.get("DB1_Ctrl.StartCmd")!;
    const hb = PLC_TAG_MAP.get("DB1_Comm.Heartbeat")!;
    const lastValid = PLC_TAG_MAP.get("DB1_Comm.LastValidUpdate")!;
    expect(pumpState.s7Addr).toBe("DB1.DBB586");
    expect(pumpState.stringMaxLen).toBe(16);
    expect(startCmd.s7Addr).toBe("DB1.DBX604.0");
    expect(hb.s7Addr).toBe("DB1.DBD808");
    expect(hb.type).toBe("DINT");
    expect(lastValid.s7Addr).toBe("DB1.DBB848");

    for (const spec of PLC_TAG_SPECS) {
      if (spec.type === "INT") {
        expect(spec.s7Addr.includes("DBW") || spec.s7Addr.startsWith("IW")).toBe(true);
      }
      if (spec.type === "DINT") {
        expect(spec.s7Addr.includes("DBD")).toBe(true);
      }
    }
  });

  it("rejects web writes on all read-only tags and validates OPC UA incoming BOOL, INT, DINT, REAL, and STRING types", () => {
    const cmdStart = PLC_TAG_MAP.get("DB1_Cmd.PumpStart")!;
    expect(validateTagWrite(cmdStart, true).ok).toBe(false);
    expect(validateTagWrite(cmdStart, true).error).toContain("READ-ONLY");

    const cap = PLC_TAG_MAP.get("DB1_Tank.MaxCapacity_L")!;
    expect(validateOpcUaType(cap, 4000)).toBe(4000);
    expect(validateOpcUaType(cap, 50000)).toBeNull();

    const hb = PLC_TAG_MAP.get("DB1_Comm.Heartbeat")!;
    expect(validateOpcUaType(hb, 123456)).toBe(123456);
    expect(validateOpcUaType(hb, 12.5)).toBeNull();

    const ctrlStart = PLC_TAG_MAP.get("DB1_Ctrl.StartCmd")!;
    expect(validateOpcUaType(ctrlStart, true)).toBe(true);
    expect(validateOpcUaType(ctrlStart, "bad")).toBeNull();

    const opMode = PLC_TAG_MAP.get("DB1_Ctrl.OperatingMode")!;
    expect(validateOpcUaType(opMode, "  AUTO_RUN  ")).toBe("AUTO_RUN");
  });

  it("generates complete markdown mapping documentation with all 6 categories", () => {
    const md = generateTagMappingMarkdown();
    expect(md).toContain("PLC-Centric Master Control");
    expect(md).toContain("A. System Control");
    expect(md).toContain("B. Water Tank Process");
    expect(md).toContain("C. Process Statistics");
    expect(md).toContain("D. Alarms & Diagnostics");
    expect(md).toContain("E. Animation & Visualization");
    expect(md).toContain("F. Communication & System Diagnostics");
    expect(md).toContain("DB1_Tank.WaterLevel_m");
    expect(md).toContain("DB1_Comm.Heartbeat");
  });
});
