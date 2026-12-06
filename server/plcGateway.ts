import crypto from "node:crypto";
import type NodeS7 from "nodes7";
import type { ClientSession, OPCUAClient } from "node-opcua-client";
import type {
  PlcAuthPublicState,
  PlcCommState,
  PlcConfig,
  PlcDiagnostics,
  PlcOperatingMode,
  PlcProtocol,
  PlcStatusSnapshot,
  PlcTagQuality,
  PlcTagRuntime,
  TargetEnvironment,
} from "../src/shared/types/plc.ts";
import { PLC_TAG_MAP, PLC_TAG_SPECS, validateTagWrite } from "./plcTagMap.ts";
import {
  GatewayHttpError,
  checkWriteInterlocks,
  normalizeDriverError,
  validateEndpointHost,
  validatePlcConfigUpdate,
} from "./plcValidators.ts";
import {
  closeS7Driver,
  connectS7Driver,
  pollS7Driver,
  writeS7Driver,
} from "./drivers/s7Driver.ts";
import {
  closeOpcUaDriver,
  connectOpcUaDriver,
  pollOpcUaDriver,
  writeOpcUaDriver,
} from "./drivers/opcuaDriver.ts";

export { GatewayHttpError };
export type {
  PlcAuthPublicState,
  PlcCommState,
  PlcConfig,
  PlcDiagnostics,
  PlcOperatingMode,
  PlcProtocol,
  PlcStatusSnapshot,
  PlcTagRuntime,
  TargetEnvironment,
};

export class PlcGatewayManager {
  mode: PlcOperatingMode;
  commState: PlcCommState;
  config: PlcConfig;
  diagnostics: PlcDiagnostics;
  tags: Record<string, PlcTagRuntime>;

  private operatorName: string | null;
  private authorizedAt: string | null;
  private testVerified: boolean;
  private riskAcknowledged: boolean;
  private activeTokens: Map<string, { operator: string; createdAt: number }>;

  private s7Conn: NodeS7 | null;
  private opcuaClient: OPCUAClient | null;
  private opcuaSession: ClientSession | null;
  private pollTimer: ReturnType<typeof setTimeout> | null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null;
  private autoReconnect: boolean;
  private pollInFlight: boolean;
  private writeInFlight: boolean;
  private consecutiveFailures: number;
  private rttSamples: number[];
  private connectionGeneration: number;
  private statusListeners: Set<(snapshot: PlcStatusSnapshot) => void>;

  constructor() {
    this.mode = "SIMULATION";
    this.commState = "SIMULATION";
    this.config = {
      protocol: "S7_RFC1006",
      host: "192.168.101.23",
      port: 102,
      rack: 0,
      slot: 1,
      opcuaEndpoint: "opc.tcp://192.168.101.23:4840",
      timeoutMs: 3000,
      pollIntervalMs: 500,
      targetEnvironment: "SIMULATOR_TESTBENCH",
    };
    this.diagnostics = {
      rttMs: null,
      avgRttMs: null,
      readSuccessCount: 0,
      readFailureCount: 0,
      writeSuccessCount: 0,
      writeFailureCount: 0,
      timeoutCount: 0,
      reconnectAttempts: 0,
      nextReconnectAt: null,
      connectedSince: null,
      lastPollAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
    };

    this.operatorName = null;
    this.authorizedAt = null;
    this.testVerified = false;
    this.riskAcknowledged = false;
    this.activeTokens = new Map();

    this.s7Conn = null;
    this.opcuaClient = null;
    this.opcuaSession = null;
    this.pollTimer = null;
    this.reconnectTimer = null;
    this.autoReconnect = false;
    this.pollInFlight = false;
    this.writeInFlight = false;
    this.consecutiveFailures = 0;
    this.rttSamples = [];
    this.connectionGeneration = 0;
    this.statusListeners = new Set();

    this.tags = {};
    this.resetTagsForMode("SIMULATED", "SIM_LOCAL");
  }

  onStatusChange(listener: (snapshot: PlcStatusSnapshot) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private emitStatusChange(): void {
    if (this.statusListeners.size === 0) return;
    const snap = this.getStatus(null);
    for (const listener of this.statusListeners) {
      try {
        listener(snap);
      } catch {
        /* ignore subscriber callback errors */
      }
    }
  }

  private resetTagsForMode(quality: PlcTagQuality, commStatus: string): void {
    const nowIso = quality === "SIMULATED" ? new Date().toISOString() : null;
    for (const spec of PLC_TAG_SPECS) {
      this.tags[spec.tag] = {
        tag: spec.tag,
        s7Addr: spec.s7Addr,
        opcuaNodeId: spec.opcuaNodeId,
        type: spec.type,
        direction: spec.direction,
        unit: spec.unit,
        writable: spec.writable,
        requiresConfirmation: Boolean(spec.requiresConfirmation),
        value: quality === "SIMULATED" ? spec.defaultValue : null,
        quality,
        lastUpdate: nowIso,
        commStatus,
      };
    }
  }

  private markAllRealTagsBad(commStatus: string): void {
    for (const spec of PLC_TAG_SPECS) {
      const existing = this.tags[spec.tag];
      if (!existing) continue;
      existing.quality = "BAD";
      existing.commStatus = commStatus;
    }
  }

  getRequiresPasscode(): boolean {
    return Boolean(
      process.env.PLC_CONTROL_PASSCODE && process.env.PLC_CONTROL_PASSCODE.trim().length > 0,
    );
  }

  private verifyPasscode(supplied: unknown): boolean {
    const expected = process.env.PLC_CONTROL_PASSCODE?.trim() ?? "";
    if (!expected) return true;
    const candidate = typeof supplied === "string" ? supplied : "";
    const key = crypto.createHash("sha256").update("water-tank-scada-passcode-check").digest();
    const expectedMac = crypto.createHmac("sha256", key).update(expected).digest();
    const candidateMac = crypto.createHmac("sha256", key).update(candidate).digest();
    return crypto.timingSafeEqual(expectedMac, candidateMac);
  }

  isAuthorizedToken(token: string | null | undefined): boolean {
    if (!token) return false;
    return this.activeTokens.has(token);
  }

  requireAuthorized(token: string | null | undefined): void {
    if (!this.isAuthorizedToken(token)) {
      throw new GatewayHttpError(
        401,
        "UNAUTHORIZED",
        "Operator PLC authorization required before configuring or connecting hardware",
      );
    }
  }

  authorize(input: {
    operator?: unknown;
    passcode?: unknown;
    testVerified?: unknown;
    riskAcknowledged?: unknown;
  }): { token: string; auth: PlcAuthPublicState } {
    const operator = typeof input.operator === "string" ? input.operator.trim() : "";
    if (operator.length < 2 || operator.length > 48 || !/^[a-zA-Z0-9 _.-]+$/.test(operator)) {
      throw new GatewayHttpError(
        400,
        "INVALID_OPERATOR",
        "Operator identifier must be 2-48 alphanumeric characters",
      );
    }
    if (input.testVerified !== true) {
      throw new GatewayHttpError(
        400,
        "VERIFICATION_REQUIRED",
        "Confirm simulator/test-bench verification before authorizing PLC link control",
      );
    }
    if (input.riskAcknowledged !== true) {
      throw new GatewayHttpError(
        400,
        "RISK_ACK_REQUIRED",
        "Acknowledge live PLC read/write operational responsibility before authorizing",
      );
    }
    if (!this.verifyPasscode(input.passcode)) {
      throw new GatewayHttpError(403, "INVALID_PASSCODE", "Invalid PLC control passcode");
    }

    const token = crypto.randomBytes(32).toString("hex");
    if (this.activeTokens.size >= 8) {
      const oldestKey = this.activeTokens.keys().next().value;
      if (oldestKey) this.activeTokens.delete(oldestKey);
    }
    this.activeTokens.set(token, { operator, createdAt: Date.now() });
    this.operatorName = operator;
    this.authorizedAt = new Date().toISOString();
    this.testVerified = true;
    this.riskAcknowledged = true;
    this.emitStatusChange();

    return { token, auth: this.getAuthState(token) };
  }

  async revoke(token?: string | null): Promise<void> {
    if (token) {
      this.activeTokens.delete(token);
    } else {
      this.activeTokens.clear();
    }
    if (this.activeTokens.size === 0) {
      this.operatorName = null;
      this.authorizedAt = null;
      this.testVerified = false;
      this.riskAcknowledged = false;
      await this.disconnect();
      this.mode = "SIMULATION";
      this.commState = "SIMULATION";
      this.resetTagsForMode("SIMULATED", "SIM_LOCAL");
    }
    this.emitStatusChange();
  }

  getAuthState(token?: string | null): PlcAuthPublicState {
    const hasSession = token ? this.activeTokens.has(token) : this.activeTokens.size > 0;
    return {
      authorized: hasSession,
      requiresPasscode: this.getRequiresPasscode(),
      operator: hasSession ? this.operatorName : null,
      authorizedAt: hasSession ? this.authorizedAt : null,
      testVerified: hasSession && this.testVerified,
      riskAcknowledged: hasSession && this.riskAcknowledged,
    };
  }

  getStatus(token?: string | null): PlcStatusSnapshot {
    const hardwareConnected = this.mode === "REAL_PLC" && this.commState === "CONNECTED";
    return {
      mode: this.mode,
      commState: this.commState,
      hardwareConnected,
      config: { ...this.config },
      auth: this.getAuthState(token),
      diagnostics: { ...this.diagnostics },
      tags: this.tags,
      timestamp: new Date().toISOString(),
    };
  }

  async updateConfig(partial: Record<string, unknown>): Promise<PlcConfig> {
    this.config = await validatePlcConfigUpdate(this.config, partial);
    this.emitStatusChange();
    return { ...this.config };
  }

  async setMode(nextMode: PlcOperatingMode, confirmed: boolean): Promise<void> {
    if (nextMode !== "SIMULATION" && nextMode !== "REAL_PLC") {
      throw new GatewayHttpError(400, "INVALID_MODE", "Mode must be SIMULATION or REAL_PLC");
    }
    if (nextMode === "REAL_PLC" && !confirmed) {
      throw new GatewayHttpError(
        409,
        "CONFIRMATION_REQUIRED",
        "Explicit operator confirmation required before entering Real PLC Mode",
      );
    }

    if (nextMode === "SIMULATION") {
      await this.disconnect();
      this.mode = "SIMULATION";
      this.commState = "SIMULATION";
      this.resetTagsForMode("SIMULATED", "SIM_LOCAL");
      this.emitStatusChange();
      return;
    }

    this.mode = "REAL_PLC";
    if (this.commState !== "CONNECTED") {
      this.commState = "DISCONNECTED";
      this.resetTagsForMode("BAD", "DISCONNECTED");
    }
    this.emitStatusChange();
  }

  private clearTimers(): void {
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private async closeDrivers(): Promise<void> {
    const s7 = this.s7Conn;
    this.s7Conn = null;
    await closeS7Driver(s7);

    const session = this.opcuaSession;
    const client = this.opcuaClient;
    this.opcuaSession = null;
    this.opcuaClient = null;
    await closeOpcUaDriver(session, client);
  }

  async disconnect(): Promise<void> {
    this.connectionGeneration += 1;
    this.autoReconnect = false;
    this.pollInFlight = false;
    this.writeInFlight = false;
    this.clearTimers();
    await this.closeDrivers();
    this.diagnostics.connectedSince = null;
    this.diagnostics.nextReconnectAt = null;
    this.diagnostics.rttMs = null;
    if (this.mode === "REAL_PLC") {
      this.commState = "DISCONNECTED";
      this.markAllRealTagsBad("DISCONNECTED");
    } else {
      this.commState = "SIMULATION";
    }
    this.emitStatusChange();
  }

  async connect(confirmed: boolean): Promise<PlcStatusSnapshot> {
    if (!confirmed) {
      throw new GatewayHttpError(
        409,
        "CONFIRMATION_REQUIRED",
        "Confirm hardware connection target before initiating live PLC link",
      );
    }

    await validateEndpointHost(this.config.host);
    if (this.config.protocol === "OPC_UA") {
      const parsed = new URL(this.config.opcuaEndpoint);
      if (parsed.protocol !== "opc.tcp:") {
        throw new GatewayHttpError(400, "INVALID_ENDPOINT", "Invalid OPC UA endpoint protocol");
      }
      await validateEndpointHost(parsed.hostname);
    }

    await this.disconnect();

    this.mode = "REAL_PLC";
    this.commState = "CONNECTING";
    this.autoReconnect = true;
    this.consecutiveFailures = 0;
    this.diagnostics.reconnectAttempts = 0;
    this.diagnostics.nextReconnectAt = null;
    this.diagnostics.lastErrorCode = null;
    this.diagnostics.lastErrorMessage = null;
    this.resetTagsForMode("BAD", "CONNECTING");
    this.emitStatusChange();

    const gen = ++this.connectionGeneration;
    try {
      await this.establishAndVerifyLink(gen);
      this.scheduleNextPoll(gen);
      this.emitStatusChange();
      return this.getStatus();
    } catch (err) {
      this.autoReconnect = false;
      this.clearTimers();
      await this.closeDrivers();
      const gwErr = normalizeDriverError(err, "PLC connection failed");
      this.commState = "COMM_FAULT";
      this.diagnostics.lastErrorCode = gwErr.code;
      this.diagnostics.lastErrorMessage = gwErr.message;
      if (gwErr.code === "TIMEOUT") {
        this.diagnostics.timeoutCount += 1;
      }
      this.diagnostics.readFailureCount += 1;
      this.markAllRealTagsBad(gwErr.code);
      this.emitStatusChange();
      throw gwErr;
    }
  }

  private async establishAndVerifyLink(gen: number): Promise<void> {
    const isSuperseded = () => gen !== this.connectionGeneration;
    if (this.config.protocol === "S7_RFC1006") {
      this.s7Conn = await connectS7Driver(this.config, isSuperseded);
    } else {
      const { client, session } = await connectOpcUaDriver(this.config, isSuperseded);
      this.opcuaClient = client;
      this.opcuaSession = session;
    }

    const ok = await this.performPollOnce(gen, true);
    if (!ok) {
      throw new GatewayHttpError(
        502,
        this.diagnostics.lastErrorCode || "READ_FAILED",
        this.diagnostics.lastErrorMessage || "Initial PLC tag verification read failed",
      );
    }

    this.commState = "CONNECTED";
    this.diagnostics.connectedSince = new Date().toISOString();
    this.diagnostics.nextReconnectAt = null;
    this.consecutiveFailures = 0;
  }

  private recordRtt(rttMs: number): void {
    this.diagnostics.rttMs = rttMs;
    this.rttSamples.push(rttMs);
    if (this.rttSamples.length > 20) this.rttSamples.shift();
    const sum = this.rttSamples.reduce((a, b) => a + b, 0);
    this.diagnostics.avgRttMs = Math.round(sum / this.rttSamples.length);
  }

  private async performPollOnce(gen: number, throwOnFailure = false): Promise<boolean> {
    if (gen !== this.connectionGeneration || this.mode !== "REAL_PLC") return false;
    if (this.pollInFlight) return true;
    this.pollInFlight = true;

    const t0 = Date.now();
    const isSuperseded = () => gen !== this.connectionGeneration;
    try {
      let pollRes: { validTagCount: number; nowIso: string } | null = null;
      if (this.config.protocol === "S7_RFC1006") {
        const conn = this.s7Conn;
        if (!conn) throw new GatewayHttpError(503, "NOT_CONNECTED", "S7 driver not initialized");
        pollRes = await pollS7Driver(conn, this.config, this.tags, isSuperseded);
      } else {
        const session = this.opcuaSession;
        if (!session) {
          throw new GatewayHttpError(503, "NOT_CONNECTED", "OPC UA session not initialized");
        }
        pollRes = await pollOpcUaDriver(session, this.config, this.tags, isSuperseded);
      }

      if (!pollRes) return false;

      this.recordRtt(Math.max(1, Date.now() - t0));
      this.diagnostics.readSuccessCount += 1;
      this.diagnostics.lastPollAt = pollRes.nowIso;
      this.diagnostics.lastErrorCode = null;
      this.diagnostics.lastErrorMessage = null;
      this.consecutiveFailures = 0;
      if (this.commState !== "CONNECTED") {
        this.commState = "CONNECTED";
        if (!this.diagnostics.connectedSince) this.diagnostics.connectedSince = pollRes.nowIso;
      }
      this.emitStatusChange();
      return true;
    } catch (err) {
      const gwErr = normalizeDriverError(err, "PLC read poll error");
      this.diagnostics.readFailureCount += 1;
      if (gwErr.code === "TIMEOUT") this.diagnostics.timeoutCount += 1;
      this.diagnostics.lastErrorCode = gwErr.code;
      this.diagnostics.lastErrorMessage = gwErr.message;
      this.consecutiveFailures += 1;

      if (throwOnFailure) throw gwErr;

      if (this.consecutiveFailures >= 2) {
        this.commState = this.autoReconnect ? "RECONNECTING" : "COMM_FAULT";
        this.markAllRealTagsBad(gwErr.code);
        this.scheduleReconnect(gen);
        this.emitStatusChange();
        return false;
      } else {
        this.markAllRealTagsBad(gwErr.code);
        this.emitStatusChange();
      }
      return false;
    } finally {
      this.pollInFlight = false;
    }
  }

  private scheduleNextPoll(gen: number): void {
    if (gen !== this.connectionGeneration || this.mode !== "REAL_PLC") return;
    if (this.commState !== "CONNECTED") return;
    this.pollTimer = setTimeout(async () => {
      if (gen !== this.connectionGeneration || this.mode !== "REAL_PLC") return;
      const ok = await this.performPollOnce(gen, false);
      if (gen === this.connectionGeneration && this.commState === "CONNECTED") {
        this.scheduleNextPoll(gen);
      } else if (!ok && this.commState === "RECONNECTING") {
        // Reconnect scheduled inside performPollOnce
      }
    }, this.config.pollIntervalMs);
  }

  private scheduleReconnect(gen: number): void {
    if (!this.autoReconnect || gen !== this.connectionGeneration || this.mode !== "REAL_PLC") {
      return;
    }
    if (this.reconnectTimer) return;
    this.clearTimers();

    const backoffTable = [2000, 4000, 8000, 15000];
    const delay = backoffTable[Math.min(this.diagnostics.reconnectAttempts, backoffTable.length - 1)];
    this.diagnostics.reconnectAttempts += 1;
    this.diagnostics.nextReconnectAt = new Date(Date.now() + delay).toISOString();
    this.diagnostics.connectedSince = null;

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (!this.autoReconnect || gen !== this.connectionGeneration || this.mode !== "REAL_PLC") {
        return;
      }
      this.commState = "RECONNECTING";
      this.emitStatusChange();
      await this.closeDrivers();
      if (gen !== this.connectionGeneration || this.mode !== "REAL_PLC") return;

      try {
        await this.establishAndVerifyLink(gen);
        this.diagnostics.reconnectAttempts = 0;
        this.diagnostics.nextReconnectAt = null;
        this.scheduleNextPoll(gen);
        this.emitStatusChange();
      } catch (err) {
        const gwErr = normalizeDriverError(err, "Reconnect attempt failed");
        this.diagnostics.lastErrorCode = gwErr.code;
        this.diagnostics.lastErrorMessage = gwErr.message;
        if (gwErr.code === "TIMEOUT") this.diagnostics.timeoutCount += 1;
        this.markAllRealTagsBad(gwErr.code);
        this.scheduleReconnect(gen);
        this.emitStatusChange();
      }
    }, delay);
  }

  async writeTag(input: {
    tag?: unknown;
    value?: unknown;
    confirmed?: unknown;
  }): Promise<{ tag: string; value: boolean | number | string; rttMs: number }> {
    const tagName = typeof input.tag === "string" ? input.tag.trim() : "";
    const spec = PLC_TAG_MAP.get(tagName);
    if (!spec) {
      throw new GatewayHttpError(404, "UNKNOWN_TAG", `Unknown PLC symbolic tag: ${tagName}`);
    }
    if (!spec.writable) {
      throw new GatewayHttpError(
        403,
        spec.tag === "DB1_System.EmergencyStop" ? "READ_ONLY_SAFETY_INPUT" : "READ_ONLY_INPUT_TAG",
        `Tag ${spec.tag} is a read-only ${spec.direction} tag and cannot be written from SCADA`,
      );
    }

    const validation = validateTagWrite(spec, input.value);
    if (!validation.ok || validation.value === undefined) {
      throw new GatewayHttpError(400, "INVALID_TAG_VALUE", validation.error || "Invalid tag value");
    }

    if (spec.requiresConfirmation && input.confirmed !== true) {
      throw new GatewayHttpError(
        409,
        "CONFIRMATION_REQUIRED",
        `Explicit confirmation required before writing output tag ${spec.tag}`,
      );
    }

    if (this.mode !== "REAL_PLC") {
      throw new GatewayHttpError(
        409,
        "SIMULATION_MODE",
        "Gateway is in Simulation Mode; switch to Real PLC Mode and connect to write hardware outputs",
      );
    }

    if (this.commState !== "CONNECTED") {
      throw new GatewayHttpError(
        503,
        "PLC_OFFLINE",
        `Cannot write ${spec.tag} while PLC communication state is ${this.commState}`,
      );
    }

    checkWriteInterlocks(this.tags, spec, validation.value);

    if (this.writeInFlight) {
      throw new GatewayHttpError(
        429,
        "WRITE_BUSY",
        "A PLC write transaction is already in progress",
      );
    }

    this.writeInFlight = true;
    const t0 = Date.now();
    try {
      if (this.config.protocol === "S7_RFC1006") {
        const conn = this.s7Conn;
        if (!conn) throw new GatewayHttpError(503, "NOT_CONNECTED", "S7 connection unavailable");
        await writeS7Driver(conn, spec, validation.value, this.config.timeoutMs);
      } else {
        const session = this.opcuaSession;
        if (!session) throw new GatewayHttpError(503, "NOT_CONNECTED", "OPC UA session unavailable");
        await writeOpcUaDriver(session, spec, validation.value, this.config.timeoutMs);
      }

      const rttMs = Math.max(1, Date.now() - t0);
      this.recordRtt(rttMs);
      this.diagnostics.writeSuccessCount += 1;
      const nowIso = new Date().toISOString();
      if (this.tags[spec.tag]) {
        this.tags[spec.tag].value = validation.value;
        this.tags[spec.tag].quality = "GOOD";
        this.tags[spec.tag].lastUpdate = nowIso;
        this.tags[spec.tag].commStatus = "WRITE_OK";
      }
      this.emitStatusChange();
      return { tag: spec.tag, value: validation.value, rttMs };
    } catch (err) {
      const gwErr = normalizeDriverError(err, `Failed writing ${spec.tag}`);
      this.diagnostics.writeFailureCount += 1;
      if (gwErr.code === "TIMEOUT") this.diagnostics.timeoutCount += 1;
      this.diagnostics.lastErrorCode = gwErr.code;
      this.diagnostics.lastErrorMessage = gwErr.message;
      if (this.tags[spec.tag]) {
        this.tags[spec.tag].quality = "BAD";
        this.tags[spec.tag].commStatus = gwErr.code;
      }
      this.emitStatusChange();
      throw gwErr;
    } finally {
      this.writeInFlight = false;
    }
  }

  resetDiagnostics(): PlcDiagnostics {
    this.rttSamples = [];
    this.diagnostics.rttMs = null;
    this.diagnostics.avgRttMs = null;
    this.diagnostics.readSuccessCount = 0;
    this.diagnostics.readFailureCount = 0;
    this.diagnostics.writeSuccessCount = 0;
    this.diagnostics.writeFailureCount = 0;
    this.diagnostics.timeoutCount = 0;
    this.diagnostics.reconnectAttempts = 0;
    this.diagnostics.lastErrorCode = null;
    this.diagnostics.lastErrorMessage = null;
    this.emitStatusChange();
    return { ...this.diagnostics };
  }
}
