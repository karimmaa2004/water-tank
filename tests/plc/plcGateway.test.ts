import { describe, expect, it } from "vitest";
import { GatewayHttpError, PlcGatewayManager } from "../../server/plcGateway.ts";
import { checkWriteInterlocks } from "../../server/plcValidators.ts";
import { PLC_TAG_MAP } from "../../server/plcTagMap.ts";

describe("PlcGatewayManager & PLC-Master Read-Only Guards", () => {
  it("starts in REAL_PLC mode, DISCONNECTED, plcMasterOnly=true, with BAD quality tags", () => {
    const gw = new PlcGatewayManager();
    const status = gw.getStatus();
    expect(status.mode).toBe("REAL_PLC");
    expect(status.commState).toBe("DISCONNECTED");
    expect(status.hardwareConnected).toBe(false);
    expect(status.plcMasterOnly).toBe(true);
    expect(status.auth.authorized).toBe(false);
    expect(status.tags["DB1_Tank.WaterLevel_m"]?.quality).toBe("BAD");
    expect(status.tags["DB1_Tank.WaterLevel_m"]?.value).toBeNull();
    expect(status.tags["DB1_Ctrl.SystemRunning"]?.writable).toBe(false);
    expect(status.tags["DB1_Cmd.PumpStart"]?.writable).toBe(false);
  });

  it("enforces operator verification, risk acknowledgement, and passcode on authorize()", () => {
    const gw = new PlcGatewayManager();
    expect(() =>
      gw.authorize({ operator: "op1", testVerified: false, riskAcknowledged: true }),
    ).toThrow(GatewayHttpError);

    expect(() =>
      gw.authorize({ operator: "op1", testVerified: true, riskAcknowledged: false }),
    ).toThrow(GatewayHttpError);

    const res = gw.authorize({
      operator: "Engineer_1",
      testVerified: true,
      riskAcknowledged: true,
    });
    expect(res.token).toHaveLength(64);
    expect(res.auth.authorized).toBe(true);
    expect(res.auth.operator).toBe("Engineer_1");
  });

  it("blocks forbidden IPs and invalid config parameters", async () => {
    const gw = new PlcGatewayManager();
    await expect(gw.updateConfig({ host: "0.0.0.0" })).rejects.toMatchObject({
      statusCode: 400,
      code: "FORBIDDEN_HOST",
    });
    await expect(gw.updateConfig({ host: "169.254.1.10" })).rejects.toMatchObject({
      statusCode: 400,
      code: "FORBIDDEN_HOST",
    });
    await expect(gw.updateConfig({ port: 99999 })).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_PORT",
    });
    await expect(gw.updateConfig({ opcuaEndpoint: "http://127.0.0.1:4840" })).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_ENDPOINT",
    });

    const updated = await gw.updateConfig({
      protocol: "OPC_UA",
      host: "192.168.101.24",
      port: 102,
      timeoutMs: 2500,
    });
    expect(updated.protocol).toBe("OPC_UA");
    expect(updated.host).toBe("192.168.101.24");
    expect(updated.timeoutMs).toBe(2500);
  });

  it("blocks SIMULATION mode and rejects all web/gateway PLC tag writes with PLC_MASTER_ONLY", async () => {
    const gw = new PlcGatewayManager();
    await expect(gw.setMode("SIMULATION", true)).rejects.toMatchObject({
      statusCode: 403,
      code: "PLC_MASTER_ONLY",
    });

    await expect(gw.setMode("REAL_PLC", false)).rejects.toMatchObject({
      statusCode: 409,
      code: "CONFIRMATION_REQUIRED",
    });

    await expect(
      gw.writeTag({ tag: "DB1_System.EmergencyStop", value: true, confirmed: true }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "PLC_MASTER_ONLY",
    });

    await expect(
      gw.writeTag({ tag: "DB1_Tank.WaterLevel_m", value: 3.1, confirmed: true }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "PLC_MASTER_ONLY",
    });

    await expect(
      gw.writeTag({ tag: "DB1_Cmd.PumpStart", value: true, confirmed: true }),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "PLC_MASTER_ONLY",
    });

    await expect(
      gw.writeTag({ tag: "DB1_NonExistent.Tag", value: 1, confirmed: true }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "UNKNOWN_TAG",
    });
  });

  it("enforces hardwired E-Stop, LSL/suction, and LSH validator interlocks", () => {
    const gw = new PlcGatewayManager();
    gw.tags["DB1_System.EmergencyStop"].value = true;
    expect(() =>
      checkWriteInterlocks(gw.tags, PLC_TAG_MAP.get("DB1_Cmd.PumpStart")!, true),
    ).toThrow(/Emergency Stop/);

    gw.tags["DB1_System.EmergencyStop"].value = false;
    gw.tags["DB1_Alarms.LowSwitch_LSL"].value = true;
    expect(() =>
      checkWriteInterlocks(gw.tags, PLC_TAG_MAP.get("DB1_Cmd.PumpStart")!, true),
    ).toThrow(/LSL-101/);

    gw.tags["DB1_Alarms.LowSwitch_LSL"].value = false;
    gw.tags["DB1_Alarms.HighSwitch_LSH"].value = true;
    expect(() =>
      checkWriteInterlocks(gw.tags, PLC_TAG_MAP.get("DB1_Cmd.InletValveOpen")!, true),
    ).toThrow(/LSH-101/);

    expect(() =>
      checkWriteInterlocks(gw.tags, PLC_TAG_MAP.get("DB1_Cmd.AlarmReset")!, true),
    ).not.toThrow();
  });
});
