import "dotenv/config";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { Server as SocketIOServer } from "socket.io";
import { createServer as createViteServer } from "vite";
import { GatewayHttpError, PlcGatewayManager } from "./server/plcGateway.ts";
import { PLC_TAG_SPECS, generateTagMappingMarkdown } from "./server/plcTagMap.ts";
import {
  HistorianStore,
  evaluateRealPlcAlarms,
  type ActiveAlarmSpec,
} from "./server/historianStore.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createPlcScadaApp(
  gateway = new PlcGatewayManager(),
  historian = new HistorianStore(),
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "64kb" }));

  let io: SocketIOServer | null = null;
  let lastRealAlarmSyncMs = 0;

  const extractBearer = (req: Request): string | null => {
    const auth = req.headers.authorization;
    if (typeof auth === "string" && auth.startsWith("Bearer ")) {
      return auth.slice(7).trim();
    }
    return null;
  };

  const requireAuthInRealMode = (req: Request): string => {
    const token = extractBearer(req);
    if (gateway.mode === "REAL_PLC") {
      gateway.requireAuthorized(token);
      return gateway.getAuthState(token).operator || "OPERATOR";
    }
    if (token && gateway.isAuthorizedToken(token)) {
      return gateway.getAuthState(token).operator || "OPERATOR";
    }
    return "SIM_OPERATOR";
  };

  const asyncRoute =
    (handler: (req: Request, res: Response) => Promise<void> | void) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve(handler(req, res)).catch(next);
    };

  const bindSocketIo = (socketServer: SocketIOServer) => {
    io = socketServer;

    io.on("connection", (socket) => {
      socket.emit("plc:status", gateway.getStatus(null));
      socket.emit("historian:init", {
        trends: historian.getTrends(),
        alarms: historian.getAlarmState(),
      });

      socket.on("sim:telemetry", (rawPayload: unknown) => {
        // Strictly ignore simulation telemetry when gateway is in REAL_PLC mode
        if (gateway.mode !== "SIMULATION") return;
        if (!rawPayload || typeof rawPayload !== "object") return;
        const p = rawPayload as Record<string, unknown>;

        const trendSample = historian.recordTrend({
          levelPct: p.levelPct,
          levelM: p.levelM,
          inletLmin: p.inletLmin,
          outletLmin: p.outletLmin,
          pressureBar: p.pressureBar,
          tempC: p.tempC,
          mode: "SIMULATION",
          quality:
            p.quality === "GOOD" ||
            p.quality === "UNCERTAIN" ||
            p.quality === "BAD"
              ? p.quality
              : "SIMULATED",
        });

        if (trendSample && io) {
          io.emit("historian:trend", trendSample);
        }

        if (Array.isArray(p.activeAlarms)) {
          const specs: ActiveAlarmSpec[] = p.activeAlarms
            .slice(0, 20)
            .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
            .map((item) => ({
              code: String(item.code || "ALARM"),
              title: String(item.title || item.code || "Alarm"),
              severity:
                item.severity === "CRITICAL" ||
                item.severity === "HIGH" ||
                item.severity === "MEDIUM" ||
                item.severity === "INFO"
                  ? item.severity
                  : "MEDIUM",
              tag: String(item.tag || "SIM"),
              message: String(item.message || ""),
            }));

          const reconciled = historian.reconcileAlarms(specs, "SIMULATION");
          if (reconciled.changed && io) {
            io.emit("historian:alarms", reconciled.state);
          }
        }
      });
    });

    gateway.onStatusChange((snap) => {
      if (io) {
        io.emit("plc:status", snap);
      }

      if (snap.mode === "REAL_PLC") {
        const hwConnected = snap.commState === "CONNECTED";
        const lvTag = snap.tags["DB1_Tank.WaterLevel_m"];
        const lvPctTag = snap.tags["DB1_Tank.WaterLevel_pct"];
        const inTag = snap.tags["DB1_Flow.Inlet_Lmin"];
        const outTag = snap.tags["DB1_Flow.Outlet_Lmin"];
        const pTag = snap.tags["DB1_Flow.Pressure_bar"];
        const tTag = snap.tags["DB1_Flow.Temp_C"];

        const anyBad =
          !hwConnected ||
          lvTag?.quality === "BAD" ||
          inTag?.quality === "BAD" ||
          outTag?.quality === "BAD";

        const sample = historian.recordTrend({
          levelPct: hwConnected && lvPctTag?.quality !== "BAD" ? lvPctTag?.value : null,
          levelM: hwConnected && lvTag?.quality !== "BAD" ? lvTag?.value : null,
          inletLmin: hwConnected && inTag?.quality !== "BAD" ? inTag?.value : null,
          outletLmin: hwConnected && outTag?.quality !== "BAD" ? outTag?.value : null,
          pressureBar: hwConnected && pTag?.quality !== "BAD" ? pTag?.value : null,
          tempC: hwConnected && tTag?.quality !== "BAD" ? tTag?.value : null,
          mode: "REAL_PLC",
          quality: anyBad ? "BAD" : "GOOD",
        });

        if (sample && io) {
          io.emit("historian:trend", sample);
        }

        const nowMs = Date.now();
        if (nowMs - lastRealAlarmSyncMs >= 400 || !hwConnected) {
          lastRealAlarmSyncMs = nowMs;
          const activeSpecs = evaluateRealPlcAlarms(snap);
          const reconciled = historian.reconcileAlarms(activeSpecs, "REAL_PLC");
          if (reconciled.changed && io) {
            io.emit("historian:alarms", reconciled.state);
          }
        }
      }
    });
  };

  // --- PLC Gateway Routes ---
  app.get(
    "/api/plc/status",
    asyncRoute((req, res) => {
      const token = extractBearer(req);
      res.json(gateway.getStatus(token));
    }),
  );

  app.get(
    "/api/plc/mapping",
    asyncRoute((req, res) => {
      if (req.query.format === "md" || req.query.format === "markdown") {
        res.setHeader("Content-Type", "text/markdown; charset=utf-8");
        res.setHeader(
          "Content-Disposition",
          'attachment; filename="PLC_TAG_MAPPING.md"',
        );
        res.send(generateTagMappingMarkdown());
        return;
      }
      res.json({
        controller: "SIMATIC S7-1500 / OPC UA",
        dataBlock: "DB1 (Standard / Non-optimized)",
        tagCount: PLC_TAG_SPECS.length,
        tags: PLC_TAG_SPECS,
      });
    }),
  );

  app.post(
    "/api/plc/authorize",
    asyncRoute((req, res) => {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = gateway.authorize({
        operator: body.operator,
        passcode: body.passcode,
        testVerified: body.testVerified,
        riskAcknowledged: body.riskAcknowledged,
      });
      res.json(result);
    }),
  );

  app.post(
    "/api/plc/revoke",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      await gateway.revoke(token);
      res.json({ ok: true, status: gateway.getStatus(null) });
    }),
  );

  app.post(
    "/api/plc/config",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      const body = (req.body || {}) as Record<string, unknown>;
      const config = await gateway.updateConfig(body);
      res.json({ ok: true, config, status: gateway.getStatus(token) });
    }),
  );

  app.post(
    "/api/plc/mode",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      const body = (req.body || {}) as Record<string, unknown>;
      const mode =
        body.mode === "REAL_PLC"
          ? "REAL_PLC"
          : body.mode === "SIMULATION"
            ? "SIMULATION"
            : null;
      if (!mode) {
        throw new GatewayHttpError(400, "INVALID_MODE", "Mode must be SIMULATION or REAL_PLC");
      }
      await gateway.setMode(mode, body.confirmed === true);
      res.json({ ok: true, status: gateway.getStatus(token) });
    }),
  );

  app.post(
    "/api/plc/connect",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      const body = (req.body || {}) as Record<string, unknown>;
      if (body.config && typeof body.config === "object") {
        await gateway.updateConfig(body.config as Record<string, unknown>);
      }
      const status = await gateway.connect(body.confirmed === true);
      res.json({ ok: true, status });
    }),
  );

  app.post(
    "/api/plc/disconnect",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      await gateway.disconnect();
      res.json({ ok: true, status: gateway.getStatus(token) });
    }),
  );

  app.post(
    "/api/plc/write",
    asyncRoute(async (req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      const body = (req.body || {}) as Record<string, unknown>;
      const result = await gateway.writeTag({
        tag: body.tag,
        value: body.value,
        confirmed: body.confirmed,
      });
      res.json({ ok: true, write: result, status: gateway.getStatus(token) });
    }),
  );

  app.post(
    "/api/plc/reset-diagnostics",
    asyncRoute((req, res) => {
      const token = extractBearer(req);
      gateway.requireAuthorized(token);
      const diagnostics = gateway.resetDiagnostics();
      res.json({ ok: true, diagnostics, status: gateway.getStatus(token) });
    }),
  );

  // --- Persistent Trend & ISA-18.2 Alarm Historian Routes ---
  app.get(
    "/api/historian/state",
    asyncRoute((req, res) => {
      const winSec = req.query.windowSec ? Number(req.query.windowSec) : undefined;
      res.json({
        ok: true,
        trends: historian.getTrends(winSec),
        alarms: historian.getAlarmState(),
      });
    }),
  );

  app.get(
    "/api/historian/export.csv",
    asyncRoute((req, res) => {
      const winSec = req.query.windowSec ? Number(req.query.windowSec) : undefined;
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="scada_trend_historian.csv"',
      );
      res.send(historian.toCsv(winSec));
    }),
  );

  app.post(
    "/api/historian/alarms/ack",
    asyncRoute((req, res) => {
      const operator = requireAuthInRealMode(req);
      const body = (req.body || {}) as Record<string, unknown>;
      const alarmId =
        typeof body.alarmId === "string" && body.alarmId.trim()
          ? body.alarmId.trim()
          : "ALL";
      const result = historian.acknowledge(alarmId, operator);
      if (io) {
        io.emit("historian:alarms", result.state);
      }
      res.json({ ok: true, count: result.count, alarms: result.state });
    }),
  );

  app.post(
    "/api/historian/alarms/reset-log",
    asyncRoute((req, res) => {
      requireAuthInRealMode(req);
      const state = historian.clearResolvedHistory();
      if (io) {
        io.emit("historian:alarms", state);
      }
      res.json({ ok: true, alarms: state });
    }),
  );

  app.post(
    "/api/historian/trends/clear",
    asyncRoute((req, res) => {
      requireAuthInRealMode(req);
      const trends = historian.clearTrends();
      if (io) {
        io.emit("historian:init", {
          trends,
          alarms: historian.getAlarmState(),
        });
      }
      res.json({ ok: true, trends });
    }),
  );

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GatewayHttpError) {
      res.status(err.statusCode).json({
        ok: false,
        code: err.code,
        error: err.message,
      });
      return;
    }
    const message = err instanceof Error ? err.message : "Unexpected PLC gateway error";
    res.status(500).json({
      ok: false,
      code: "INTERNAL_ERROR",
      error: message,
    });
  });

  return { app, gateway, historian, bindSocketIo };
}

async function startServer() {
  const { app, gateway, historian, bindSocketIo } = createPlcScadaApp();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === "production";

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    serveClient: true,
    cors: { origin: false },
  });
  bindSocketIo(io);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  httpServer.listen(port, "0.0.0.0", () => {
    console.log(
      `Water Tank SCADA, Socket.IO & PLC Gateway listening on http://0.0.0.0:${port}`,
    );
  });

  const shutdown = async () => {
    historian.flushSync();
    await gateway.disconnect().catch(() => {});
    io.close();
    httpServer.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

const isEntryPoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isEntryPoint) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
