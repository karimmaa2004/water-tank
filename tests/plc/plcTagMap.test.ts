import { describe, expect, it } from "vitest";
import {
  PLC_TAG_MAP,
  PLC_TAG_SPECS,
  REAL_PLC_CORE_TAGS,
  generateTagMappingMarkdown,
  validateOpcUaType,
  validateTagWrite,
} from "../../server/plcTagMap.ts";

describe("PLC DB1 Tag Schema & Mapping", () => {
  it("contains all 121 documented tags with unique tag names and S7 addresses", () => {
    expect(PLC_TAG_SPECS.length).toBe(121);
    const seenTags = new Set<string>();
    const seenAddrs = new Set<string>();
    for (const spec of PLC_TAG_SPECS) {
      expect(seenTags.has(spec.tag)).toBe(false);
      seenTags.add(spec.tag);
      expect(seenAddrs.has(spec.s7Addr)).toBe(false);
      seenAddrs.add(spec.s7Addr);
      expect(spec.opcuaNodeId).toContain('ns=3;s="');
    }
    expect(REAL_PLC_CORE_TAGS.every((t) => PLC_TAG_MAP.has(t))).toBe(true);
  });

  it("keeps process measurement INPUTs and EmergencyStop strictly read-only", () => {
    const readOnlyInputs = [
      "DB1_Tank.WaterLevel_m",
      "DB1_Tank.WaterLevel_pct",
      "DB1_Flow.Inlet_Lmin",
      "DB1_Flow.Outlet_Lmin",
      "DB1_Flow.Pressure_bar",
      "DB1_Flow.Temp_C",
      "DB1_Pump.State",
      "DB1_System.EmergencyStop",
    ];
    for (const tag of readOnlyInputs) {
      const spec = PLC_TAG_MAP.get(tag);
      expect(spec).toBeDefined();
      expect(spec!.writable).toBe(false);
      expect(spec!.direction).toBe("INPUT");
    }
  });

  it("avoids DB1 byte overlap between STRING, INT, and REAL allocations", () => {
    // Verify Pump.State STRING at DBB586 doesn't collide with SpeedSetpoint_pct at DBD102
    const pumpState = PLC_TAG_MAP.get("DB1_Pump.State")!;
    const speedSp = PLC_TAG_MAP.get("DB1_Pump.SpeedSetpoint_pct")!;
    expect(pumpState.s7Addr).toBe("DB1.DBB586");
    expect(pumpState.stringMaxLen).toBe(16);
    expect(speedSp.s7Addr).toBe("DB1.DBD102");

    // Verify INT tags use DBW or IW (never DBD)
    for (const spec of PLC_TAG_SPECS) {
      if (spec.type === "INT") {
        expect(spec.s7Addr.includes("DBW") || spec.s7Addr.startsWith("IW")).toBe(true);
      }
    }
  });

  it("validates BOOL, INT, REAL, and STRING tag writes cleanly", () => {
    const cmdStart = PLC_TAG_MAP.get("DB1_Cmd.PumpStart")!;
    expect(validateTagWrite(cmdStart, true)).toEqual({ ok: true, value: true });
    expect(validateTagWrite(cmdStart, "invalid").ok).toBe(false);

    const speed = PLC_TAG_MAP.get("DB1_Pump.SpeedSetpoint_pct")!;
    expect(validateTagWrite(speed, 85)).toEqual({ ok: true, value: 85 });
    expect(validateTagWrite(speed, 999).ok).toBe(false);

    const cap = PLC_TAG_MAP.get("DB1_Tank.MaxCapacity_L")!;
    expect(validateTagWrite(cap, 4000)).toEqual({ ok: true, value: 4000 });
    expect(validateTagWrite(cap, 4000.5).ok).toBe(false);

    const inletChar = PLC_TAG_MAP.get("DB1_Valve.InletChar")!;
    expect(validateTagWrite(inletChar, "linear")).toEqual({ ok: true, value: "linear" });
    expect(validateTagWrite(inletChar, "bogus").ok).toBe(false);

    expect(validateOpcUaType(cap, 4000)).toBe(4000);
    expect(validateOpcUaType(cap, 50000)).toBeNull();
  });

  it("generates complete markdown mapping documentation", () => {
    const md = generateTagMappingMarkdown();
    expect(md).toContain("DB1_Tank.WaterLevel_m");
    expect(md).toContain("DB1_System.EmergencyStop");
  });
});
