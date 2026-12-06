import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Server as SocketIOServer } from "socket.io";
import { io as ioClient } from "socket.io-client";
import { afterEach, describe, expect, it } from "vitest";
import { createPlcScadaApp } from "../../server.ts";
import { HistorianStore } from "../../server/historianStore.ts";
import { PlcGatewayManager } from "../../server/plcGateway.ts";

describe("Express SCADA & Socket.IO Integration", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn().catch(() => {});
    }
  });

  async function startTestServer() {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "scada-test-"));
    const histFile = path.join(tmpDir, "historian.json");
    const gateway = new PlcGatewayManager();
    const historian = new HistorianStore(histFile);
    const { app, bindSocketIo } = createPlcScadaApp(gateway, historian);
    const server = http.createServer(app);
    const io = new SocketIOServer(server, { path: "/socket.io" });
    bindSocketIo(io);

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    cleanups.push(async () => {
      await gateway.disconnect();
      io.close();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });

    return { baseUrl, gateway, historian };
  }

  it("serves PLC status, mapping, auth, mode switching, and write safety guards", async () => {
    const { baseUrl } = await startTestServer();

    const statusRes = await fetch(`${baseUrl}/api/plc/status`);
    expect(statusRes.status).toBe(200);
    const statusJson = await statusRes.json();
    expect(statusJson.mode).toBe("SIMULATION");
    expect(statusJson.hardwareConnected).toBe(false);

    const mapRes = await fetch(`${baseUrl}/api/plc/mapping`);
    expect(mapRes.status).toBe(200);
    const mapJson = await mapRes.json();
    expect(mapJson.tagCount).toBe(121);

    // Unauthenticated mode change must return 401
    const unauthRes = await fetch(`${baseUrl}/api/plc/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "REAL_PLC", confirmed: true }),
    });
    expect(unauthRes.status).toBe(401);

    // Authorize operator
    const authRes = await fetch(`${baseUrl}/api/plc/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operator: "TestEng",
        testVerified: true,
        riskAcknowledged: true,
      }),
    });
    expect(authRes.status).toBe(200);
    const { token } = await authRes.json();
    expect(typeof token).toBe("string");

    // Real PLC without confirmation -> 409
    const noConfRes = await fetch(`${baseUrl}/api/plc/mode`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ mode: "REAL_PLC", confirmed: false }),
    });
    expect(noConfRes.status).toBe(409);

    // Real PLC with confirmation -> 200
    const confRes = await fetch(`${baseUrl}/api/plc/mode`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ mode: "REAL_PLC", confirmed: true }),
    });
    expect(confRes.status).toBe(200);

    // Read-only EmergencyStop write -> 403
    const estopRes = await fetch(`${baseUrl}/api/plc/write`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        tag: "DB1_System.EmergencyStop",
        value: true,
        confirmed: true,
      }),
    });
    expect(estopRes.status).toBe(403);
  });

  it("handles historian telemetry in SIMULATION mode and blocks sim:telemetry in REAL_PLC mode", async () => {
    const { baseUrl, gateway, historian } = await startTestServer();
    const client = ioClient(baseUrl, { path: "/socket.io", transports: ["websocket"] });
    cleanups.push(async () => {
      client.disconnect();
    });

    await new Promise<void>((resolve) => {
      client.on("connect", () => resolve());
    });

    client.emit("sim:telemetry", {
      levelPct: 71.2,
      levelM: 2.85,
      inletLmin: 120,
      outletLmin: 115,
      pressureBar: 2.1,
      tempC: 22.5,
      quality: "SIMULATED",
      activeAlarms: [],
    });

    await new Promise((r) => setTimeout(r, 80));
    expect(historian.getTrends().length).toBeGreaterThanOrEqual(1);

    const csvRes = await fetch(`${baseUrl}/api/historian/export.csv`);
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain("Level_pct");

    await gateway.setMode("REAL_PLC", true);
    const countBefore = historian.getTrends().length;
    client.emit("sim:telemetry", {
      levelPct: 10,
      levelM: 0.4,
      inletLmin: 0,
      outletLmin: 0,
      pressureBar: 0,
      tempC: 20,
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(historian.getTrends().length).toBe(countBefore);
  });
});
