import dns from "node:dns/promises";
import net from "node:net";
import type {
  PlcConfig,
  PlcProtocol,
  PlcTagRuntime,
  PlcTagSpec,
  TargetEnvironment,
} from "../src/shared/types/plc.ts";

export class GatewayHttpError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  code: string,
  message: string,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new GatewayHttpError(504, code, message));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function isForbiddenIp(ip: string): boolean {
  const norm = ip.trim().toLowerCase();
  if (!norm) return true;
  if (norm === "0.0.0.0" || norm === "::" || norm === "::0") return true;
  if (norm.startsWith("169.254.") || norm.startsWith("::ffff:169.254.")) return true;
  if (norm.startsWith("fe80:") || norm.startsWith("ff")) return true;
  if (norm.startsWith("::ffff:0.0.0.0")) return true;
  return false;
}

export async function validateEndpointHost(hostRaw: string): Promise<string> {
  const host = String(hostRaw || "").trim();
  if (!host || host.length > 253 || /[\s/?#@\\]/.test(host)) {
    throw new GatewayHttpError(400, "INVALID_HOST", "Invalid PLC host or IP address");
  }
  const cleanHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  const ipVer = net.isIP(cleanHost);
  if (ipVer !== 0) {
    if (isForbiddenIp(cleanHost)) {
      throw new GatewayHttpError(
        400,
        "FORBIDDEN_HOST",
        `Target IP ${cleanHost} is blocked by network safety policy`,
      );
    }
    return cleanHost;
  }
  if (!/^[a-zA-Z0-9.-]+$/.test(cleanHost)) {
    throw new GatewayHttpError(400, "INVALID_HOST", "Hostname contains invalid characters");
  }
  try {
    const records = await dns.lookup(cleanHost, { all: true });
    if (!records.length) {
      throw new GatewayHttpError(400, "HOST_UNRESOLVED", `Could not resolve host ${cleanHost}`);
    }
    for (const rec of records) {
      if (isForbiddenIp(rec.address)) {
        throw new GatewayHttpError(
          400,
          "FORBIDDEN_HOST",
          `Resolved address for ${cleanHost} is blocked by safety policy`,
        );
      }
    }
  } catch (err) {
    if (err instanceof GatewayHttpError) throw err;
    throw new GatewayHttpError(
      400,
      "HOST_UNRESOLVED",
      `Failed to resolve PLC hostname ${cleanHost}`,
    );
  }
  return cleanHost;
}

export async function validatePlcConfigUpdate(
  current: PlcConfig,
  partial: Record<string, unknown>,
): Promise<PlcConfig> {
  const nextProtocol: PlcProtocol =
    partial.protocol === "OPC_UA"
      ? "OPC_UA"
      : partial.protocol === "S7_RFC1006"
        ? "S7_RFC1006"
        : current.protocol;

  let nextHost = current.host;
  if (partial.host !== undefined) {
    nextHost = await validateEndpointHost(String(partial.host));
  }

  let nextPort = current.port;
  if (partial.port !== undefined) {
    const p = Number(partial.port);
    if (!Number.isInteger(p) || p < 1 || p > 65535) {
      throw new GatewayHttpError(400, "INVALID_PORT", "TCP port must be between 1 and 65535");
    }
    nextPort = p;
  }

  let nextRack = current.rack;
  if (partial.rack !== undefined) {
    const r = Number(partial.rack);
    if (!Number.isInteger(r) || r < 0 || r > 7) {
      throw new GatewayHttpError(400, "INVALID_RACK", "S7 rack must be integer 0..7");
    }
    nextRack = r;
  }

  let nextSlot = current.slot;
  if (partial.slot !== undefined) {
    const s = Number(partial.slot);
    if (!Number.isInteger(s) || s < 0 || s > 31) {
      throw new GatewayHttpError(400, "INVALID_SLOT", "S7 slot must be integer 0..31");
    }
    nextSlot = s;
  }

  let nextOpcua = current.opcuaEndpoint;
  if (partial.opcuaEndpoint !== undefined) {
    const rawEp = String(partial.opcuaEndpoint).trim();
    let parsed: URL;
    try {
      parsed = new URL(rawEp);
    } catch {
      throw new GatewayHttpError(400, "INVALID_ENDPOINT", "Malformed OPC UA endpoint URL");
    }
    if (parsed.protocol !== "opc.tcp:") {
      throw new GatewayHttpError(
        400,
        "INVALID_ENDPOINT",
        "OPC UA endpoint must start with opc.tcp://",
      );
    }
    await validateEndpointHost(parsed.hostname);
    if (parsed.port) {
      const epPort = Number(parsed.port);
      if (!Number.isInteger(epPort) || epPort < 1 || epPort > 65535) {
        throw new GatewayHttpError(400, "INVALID_PORT", "Invalid port in OPC UA endpoint");
      }
    }
    nextOpcua = rawEp;
  }

  let nextTimeout = current.timeoutMs;
  if (partial.timeoutMs !== undefined) {
    const t = Number(partial.timeoutMs);
    if (!Number.isFinite(t) || t < 300 || t > 15000) {
      throw new GatewayHttpError(
        400,
        "INVALID_TIMEOUT",
        "Timeout must be between 300 ms and 15000 ms",
      );
    }
    nextTimeout = Math.round(t);
  }

  let nextPoll = current.pollIntervalMs;
  if (partial.pollIntervalMs !== undefined) {
    const p = Number(partial.pollIntervalMs);
    if (!Number.isFinite(p) || p < 200 || p > 10000) {
      throw new GatewayHttpError(
        400,
        "INVALID_POLL_INTERVAL",
        "Poll interval must be between 200 ms and 10000 ms",
      );
    }
    nextPoll = Math.round(p);
  }

  const nextEnv: TargetEnvironment =
    partial.targetEnvironment === "PRODUCTION_PLC"
      ? "PRODUCTION_PLC"
      : partial.targetEnvironment === "SIMULATOR_TESTBENCH"
        ? "SIMULATOR_TESTBENCH"
        : current.targetEnvironment;

  return {
    protocol: nextProtocol,
    host: nextHost,
    port: nextPort,
    rack: nextRack,
    slot: nextSlot,
    opcuaEndpoint: nextOpcua,
    timeoutMs: nextTimeout,
    pollIntervalMs: nextPoll,
    targetEnvironment: nextEnv,
  };
}

export function checkWriteInterlocks(
  tags: Record<string, PlcTagRuntime>,
  spec: PlcTagSpec,
  nextVal: boolean | number | string,
): void {
  if (spec.tag === "DB1_System.EmergencyStop") {
    throw new GatewayHttpError(
      403,
      "READ_ONLY_SAFETY_INPUT",
      "Emergency Stop is a hardwired safety INPUT and cannot be overridden or reset via SCADA writes",
    );
  }
  if (spec.tag === "DB1_Cmd.AlarmReset") {
    return;
  }
  const eStop = tags["DB1_System.EmergencyStop"]?.value === true;
  const lsl = tags["DB1_Alarms.LowSwitch_LSL"]?.value === true;
  const lsh = tags["DB1_Alarms.HighSwitch_LSH"]?.value === true;
  const suctionOpen =
    tags["DB1_Valve.SuctionIsoOpen"]?.value === null
      ? true
      : tags["DB1_Valve.SuctionIsoOpen"]?.value === true;

  const startsPump =
    (spec.tag === "DB1_Cmd.PumpStart" && nextVal === true) ||
    (spec.tag === "DB1_Pump.Running" && nextVal === true);
  const opensInlet =
    (spec.tag === "DB1_Cmd.InletValveOpen" && nextVal === true) ||
    (spec.tag === "DB1_Valve.InletIsoOpen" && nextVal === true) ||
    (spec.tag === "DB1_Valve.InletOpening_pct" && Number(nextVal) > 0);
  const opensOutlet =
    (spec.tag === "DB1_Cmd.OutletValveOpen" && nextVal === true) ||
    (spec.tag === "DB1_Valve.OutletOpen" && nextVal === true) ||
    (spec.tag === "DB1_Cmd.ControlValveSetpoint_pct" && Number(nextVal) > 0);

  if (eStop && (startsPump || opensInlet || opensOutlet)) {
    throw new GatewayHttpError(
      423,
      "INTERLOCK_ESTOP",
      "Safety Interlock: Hardwired Emergency Stop is active — actuators blocked",
    );
  }
  if (startsPump && (lsl || !suctionOpen)) {
    throw new GatewayHttpError(
      423,
      "INTERLOCK_LOW_SUCTION",
      "Safety Interlock: Cannot start pump while LSL-101 is tripped or HV-101 suction valve is shut",
    );
  }
  if (opensInlet && lsh) {
    throw new GatewayHttpError(
      423,
      "INTERLOCK_HIGH_LEVEL",
      "Safety Interlock: High-level switch LSH-101 active — inlet opening blocked",
    );
  }
}

export function normalizeDriverError(err: unknown, fallbackMsg: string): GatewayHttpError {
  if (err instanceof GatewayHttpError) return err;
  const msg = err instanceof Error ? err.message : String(err || fallbackMsg);
  const codeMatch =
    /(ECONNREFUSED|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ECONNRESET|EPIPE|TIMEOUT)/i.exec(msg);
  const code = codeMatch ? codeMatch[1].toUpperCase() : "PLC_COMM_ERROR";
  const status = code === "TIMEOUT" || code === "ETIMEDOUT" ? 504 : 502;
  return new GatewayHttpError(status, code, msg || fallbackMsg);
}
