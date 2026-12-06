import { io, type Socket } from "socket.io-client";
import { PLC_TAG_MAP, formatTagTimestamp } from "../shared/plc/tagSchema.ts";
import type {
  ActiveAlarmSpec,
  HistorianAlarmState,
  TrendSample,
} from "../shared/types/hydraulic.ts";
import type {
  PlcConfig,
  PlcProtocol,
  PlcStatusSnapshot,
  TargetEnvironment,
} from "../shared/types/plc.ts";

export interface PlcGatewayDomRefs {
  plcModal: HTMLElement;
  plcModalSub: HTMLElement;
  plcSafetyBanner: HTMLElement;
  plcAuthBadge: HTMLElement;
  plcOperatorInput: HTMLInputElement;
  plcPasscodeField: HTMLElement;
  plcPasscodeInput: HTMLInputElement;
  plcEnvSelect: HTMLSelectElement;
  plcCheckVerified: HTMLInputElement;
  plcCheckRisk: HTMLInputElement;
  plcAuthorizeBtn: HTMLButtonElement;
  plcRevokeBtn: HTMLButtonElement;
  plcModeSelect: HTMLSelectElement;
  plcProtocolSelect: HTMLSelectElement;
  plcTimeoutInput: HTMLInputElement;
  plcHostInput: HTMLInputElement;
  plcPortInput: HTMLInputElement;
  plcPollInput: HTMLInputElement;
  plcRackInput: HTMLInputElement;
  plcSlotInput: HTMLInputElement;
  plcOpcuaInput: HTMLInputElement;
  plcApplyModeCfgBtn: HTMLButtonElement;
  plcConnectBtn: HTMLButtonElement;
  plcDisconnectBtn: HTMLButtonElement;
  plcResetDiagBtn: HTMLButtonElement;
  plcLastPollLabel: HTMLElement;
  diagState: HTMLElement;
  diagTransport: HTMLElement | null;
  diagRtt: HTMLElement;
  diagReads: HTMLElement;
  diagWrites: HTMLElement;
  diagTimeouts: HTMLElement;
  diagReconnects: HTMLElement;
  diagConnectedSince: HTMLElement;
  diagLastErr: HTMLElement;
  tiaFootEndpoint: HTMLElement;
  confirmCmdModal: HTMLElement;
  confirmCmdTitle: HTMLElement;
  confirmCmdSub: HTMLElement;
  confirmCmdBody: HTMLElement;
  confirmCmdTag: HTMLElement;
  confirmCmdValue: HTMLElement;
}

export interface ConfirmModalPrompt {
  title: string;
  sub: string;
  body: string;
  tag: string;
  value: string;
}

export interface SimTelemetryPayload {
  levelPct: number | null;
  levelM: number | null;
  inletLmin: number | null;
  outletLmin: number | null;
  pressureBar: number | null;
  tempC: number | null;
  quality: "SIMULATED" | "GOOD" | "UNCERTAIN" | "BAD";
  activeAlarms: ActiveAlarmSpec[];
}

export interface PlcGatewayDeps {
  dom: PlcGatewayDomRefs;
  onHistorianInit: (payload: {
    trends?: TrendSample[];
    alarms?: HistorianAlarmState;
  }) => void;
  onHistorianTrend: (sample: TrendSample) => void;
  onHistorianAlarms: (alarms: HistorianAlarmState) => void;
  onRecomputeDerivedTankTags: () => void;
  onSyncUiControls: () => void;
}

export interface PlcGatewayClient {
  snapshot: PlcStatusSnapshot;
  socketConnected: boolean;
  isRealPlcMode: () => boolean;
  isHardwareConnected: () => boolean;
  initSocket: () => void;
  emitSimTelemetry: (payload: SimTelemetryPayload) => void;
  request: <T = Record<string, unknown>>(
    path: string,
    options?: {
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
    },
  ) => Promise<T>;
  fetchStatus: () => Promise<void>;
  setBanner: (msg: string, tone?: string) => void;
  authorize: () => Promise<void>;
  revoke: () => Promise<void>;
  saveConfigAndMode: () => Promise<void>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  resetDiagnostics: () => Promise<void>;
  writeTag: (
    tag: string,
    value: boolean | number | string,
    confirmed?: boolean,
  ) => Promise<boolean>;
  openPlcModal: () => void;
  closePlcModal: () => void;
  openConfirmModal: (prompt: ConfirmModalPrompt) => Promise<boolean>;
  resolveConfirmModal: (accepted: boolean) => void;
  renderPlcModal: () => void;
}

export function createPlcGatewayClient(deps: PlcGatewayDeps): PlcGatewayClient {
  const { dom } = deps;

  let token: string | null = null; // Strictly in-memory bearer token (never stored in browser storage)
  let bannerMessage = "";
  let bannerTone = "warn";
  let socket: Socket | null = null;
  let socketConnected = false;
  let fallbackTimer: number | null = null;
  let lastSimTelemetryMs = 0;
  let lastSimAlarmSig = "";
  let confirmResolver: ((accepted: boolean) => void) | null = null;
  let syncedConfigOnce = false;

  let snapshot: PlcStatusSnapshot = {
    mode: "SIMULATION",
    commState: "SIMULATION",
    hardwareConnected: false,
    config: {
      protocol: "S7_RFC1006",
      host: "192.168.101.23",
      port: 102,
      rack: 0,
      slot: 1,
      opcuaEndpoint: "opc.tcp://192.168.101.23:4840",
      timeoutMs: 3000,
      pollIntervalMs: 500,
      targetEnvironment: "SIMULATOR_TESTBENCH",
    },
    auth: {
      authorized: false,
      requiresPasscode: false,
      operator: null,
      authorizedAt: null,
      testVerified: false,
      riskAcknowledged: false,
    },
    diagnostics: {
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
    },
    tags: {},
    timestamp: new Date().toISOString(),
  };

  function isRealPlcMode(): boolean {
    return snapshot?.mode === "REAL_PLC";
  }

  function isHardwareConnected(): boolean {
    return snapshot?.mode === "REAL_PLC" && snapshot?.commState === "CONNECTED";
  }

  function syncConfigFieldsFromSnapshot(): void {
    const c = snapshot?.config;
    if (!c) return;
    dom.plcModeSelect.value = snapshot.mode || "SIMULATION";
    dom.plcProtocolSelect.value = c.protocol || "S7_RFC1006";
    dom.plcHostInput.value = c.host || "";
    dom.plcPortInput.value = String(c.port ?? 102);
    dom.plcRackInput.value = String(c.rack ?? 0);
    dom.plcSlotInput.value = String(c.slot ?? 1);
    dom.plcOpcuaInput.value = c.opcuaEndpoint || "";
    dom.plcTimeoutInput.value = String(c.timeoutMs ?? 3000);
    dom.plcPollInput.value = String(c.pollIntervalMs ?? 500);
    dom.plcEnvSelect.value = c.targetEnvironment || "SIMULATOR_TESTBENCH";
  }

  function renderPlcModal(): void {
    const s = snapshot;
    const auth = s.auth || {
      authorized: false,
      requiresPasscode: false,
      operator: null,
    };
    const diag = s.diagnostics || {
      rttMs: null,
      avgRttMs: null,
      readSuccessCount: 0,
      readFailureCount: 0,
      writeSuccessCount: 0,
      writeFailureCount: 0,
      timeoutCount: 0,
      reconnectAttempts: 0,
      connectedSince: null,
      lastPollAt: null,
      lastErrorCode: null,
      lastErrorMessage: null,
    };
    const cfg = s.config;
    const isAuthed = Boolean(auth.authorized && token);

    dom.plcModalSub.textContent = `MODE: ${s.mode} · STATE: ${s.commState}`;
    dom.plcPasscodeField.hidden = !auth.requiresPasscode;
    dom.plcAuthBadge.textContent = isAuthed
      ? `AUTHORIZED: ${auth.operator}`
      : auth.requiresPasscode
        ? "NOT AUTHORIZED (PASSCODE REQUIRED)"
        : "NOT AUTHORIZED";

    dom.plcAuthorizeBtn.disabled = isAuthed;
    dom.plcRevokeBtn.disabled = !isAuthed;
    dom.plcApplyModeCfgBtn.disabled = !isAuthed;
    dom.plcConnectBtn.disabled = !isAuthed;
    dom.plcDisconnectBtn.disabled =
      !isAuthed || (!s.hardwareConnected && s.commState === "DISCONNECTED");
    dom.plcResetDiagBtn.disabled = !isAuthed;

    if (bannerMessage) {
      dom.plcSafetyBanner.className = `plc-banner ${bannerTone}`;
      dom.plcSafetyBanner.textContent = bannerMessage;
    } else {
      dom.plcSafetyBanner.className = "plc-banner warn";
      dom.plcSafetyBanner.textContent =
        "Safety Default: Application starts in Simulation Mode with no automatic PLC writes or socket connections. Authorize operator control and confirm target endpoints before connecting hardware.";
    }

    dom.plcLastPollLabel.textContent = `Last Poll: ${formatTagTimestamp(diag.lastPollAt)}`;
    dom.diagState.textContent = s.commState || "SIMULATION";
    if (dom.diagTransport) {
      dom.diagTransport.textContent = socketConnected ? "Socket.IO LIVE" : "HTTP Backup";
    }
    dom.diagRtt.textContent =
      diag.rttMs !== null && diag.rttMs !== undefined
        ? `${diag.rttMs} ms / avg ${diag.avgRttMs ?? diag.rttMs} ms`
        : "—";
    dom.diagReads.textContent = `${diag.readSuccessCount ?? 0} / ${diag.readFailureCount ?? 0}`;
    dom.diagWrites.textContent = `${diag.writeSuccessCount ?? 0} / ${diag.writeFailureCount ?? 0}`;
    dom.diagTimeouts.textContent = String(diag.timeoutCount ?? 0);
    dom.diagReconnects.textContent = String(diag.reconnectAttempts ?? 0);
    dom.diagConnectedSince.textContent = `Connected Since: ${formatTagTimestamp(diag.connectedSince)}`;
    dom.diagLastErr.textContent = diag.lastErrorCode
      ? `${diag.lastErrorCode}: ${diag.lastErrorMessage || ""}`
      : "NONE";

    const ep = cfg.protocol === "OPC_UA" ? cfg.opcuaEndpoint : `${cfg.host}:${cfg.port}`;
    dom.tiaFootEndpoint.textContent = `${s.mode} · ${ep} · ${s.commState}`;
  }

  function applySnapshot(snap: PlcStatusSnapshot): void {
    if (!snap || typeof snap !== "object") return;
    const prevMode = snapshot?.mode;
    const preservedAuth =
      token && snap.auth && !snap.auth.authorized ? snapshot.auth : snap.auth;
    snapshot = { ...snap, auth: preservedAuth || snap.auth };
    client.snapshot = snapshot;
    if (!syncedConfigOnce || !dom.plcModal.classList.contains("open")) {
      syncConfigFieldsFromSnapshot();
      syncedConfigOnce = true;
    }
    if (snapshot.mode === "SIMULATION" && prevMode === "REAL_PLC") {
      deps.onRecomputeDerivedTankTags();
    }
    renderPlcModal();
    deps.onSyncUiControls();
  }

  function scheduleBackupHealthPoll(): void {
    if (socketConnected) return;
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    fallbackTimer = window.setTimeout(() => {
      void fetchStatus();
    }, 8000);
  }

  async function request<T = Record<string, unknown>>(
    path: string,
    options: {
      method?: string;
      headers?: Record<string, string>;
      body?: unknown;
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = { ...(options.headers || {}) };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const resp = await fetch(path, {
      method: options.method || "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
    if (!resp.ok) {
      const err = new Error(
        typeof data.error === "string" ? data.error : `HTTP ${resp.status}`,
      ) as Error & { code?: string; status?: number };
      err.code = typeof data.code === "string" ? data.code : `HTTP_${resp.status}`;
      err.status = resp.status;
      throw err;
    }
    return data as T;
  }

  async function fetchStatus(): Promise<void> {
    try {
      const snap = await request<PlcStatusSnapshot>("/api/plc/status");
      applySnapshot(snap);
    } catch (err) {
      if (isRealPlcMode()) {
        snapshot.commState = "COMM_FAULT";
        snapshot.hardwareConnected = false;
        snapshot.diagnostics.lastErrorCode = "GATEWAY_UNREACHABLE";
        snapshot.diagnostics.lastErrorMessage =
          err instanceof Error ? err.message : "Backend PLC gateway unreachable";
        renderPlcModal();
      }
      scheduleBackupHealthPoll();
    }
  }

  function initSocket(): void {
    if (socket) {
      if (!socketConnected) scheduleBackupHealthPoll();
      return;
    }
    const sock = io({ path: "/socket.io" });
    socket = sock;

    sock.on("connect", () => {
      socketConnected = true;
      client.socketConnected = true;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      renderPlcModal();
    });

    sock.on("disconnect", () => {
      socketConnected = false;
      client.socketConnected = false;
      renderPlcModal();
      scheduleBackupHealthPoll();
    });

    sock.on("connect_error", () => {
      socketConnected = false;
      client.socketConnected = false;
      renderPlcModal();
      scheduleBackupHealthPoll();
    });

    sock.on("plc:status", (snap: PlcStatusSnapshot) => {
      applySnapshot(snap);
    });

    sock.on("historian:init", (payload: { trends?: TrendSample[]; alarms?: HistorianAlarmState }) => {
      deps.onHistorianInit(payload);
    });

    sock.on("historian:trend", (sample: TrendSample) => {
      deps.onHistorianTrend(sample);
    });

    sock.on("historian:alarms", (alarmState: HistorianAlarmState) => {
      deps.onHistorianAlarms(alarmState);
    });
  }

  function emitSimTelemetry(payload: SimTelemetryPayload): void {
    if (isRealPlcMode()) return;
    if (!socket || !socketConnected) return;
    const now = performance.now();
    const alarmSig = (payload.activeAlarms || [])
      .map((a) => `${a.code}:${a.severity}`)
      .join("|");
    const alarmChanged = alarmSig !== lastSimAlarmSig;
    if (!alarmChanged && now - lastSimTelemetryMs < 750) return;
    lastSimTelemetryMs = now;
    lastSimAlarmSig = alarmSig;
    socket.emit("sim:telemetry", payload);
  }

  function setBanner(msg: string, tone = "warn"): void {
    bannerMessage = msg;
    bannerTone = tone;
    renderPlcModal();
  }

  async function authorize(): Promise<void> {
    const operator = dom.plcOperatorInput.value.trim();
    const passcode = dom.plcPasscodeInput.value;
    const testVerified = dom.plcCheckVerified.checked;
    const riskAcknowledged = dom.plcCheckRisk.checked;
    const data = await request<{
      token: string;
      auth: { operator: string };
    }>("/api/plc/authorize", {
      method: "POST",
      body: { operator, passcode, testVerified, riskAcknowledged },
    });
    token = data.token;
    await fetchStatus();
    setBanner(
      `Operator session authorized for ${data.auth.operator}. Hardware writes remain gated by safety interlocks.`,
      "good",
    );
  }

  async function revoke(): Promise<void> {
    await request("/api/plc/revoke", { method: "POST", body: {} });
    token = null;
    dom.plcPasscodeInput.value = "";
    await fetchStatus();
    setBanner(
      "Operator authorization revoked and gateway reverted safely to Simulation Mode.",
      "warn",
    );
  }

  function collectConfigPayload(): PlcConfig {
    return {
      protocol: dom.plcProtocolSelect.value as PlcProtocol,
      host: dom.plcHostInput.value.trim(),
      port: Number(dom.plcPortInput.value),
      rack: Number(dom.plcRackInput.value),
      slot: Number(dom.plcSlotInput.value),
      opcuaEndpoint: dom.plcOpcuaInput.value.trim(),
      timeoutMs: Number(dom.plcTimeoutInput.value),
      pollIntervalMs: Number(dom.plcPollInput.value),
      targetEnvironment: dom.plcEnvSelect.value as TargetEnvironment,
    };
  }

  async function saveConfigAndMode(): Promise<void> {
    const cfg = collectConfigPayload();
    const targetMode = dom.plcModeSelect.value;
    await request("/api/plc/config", { method: "POST", body: cfg });
    if (targetMode === "REAL_PLC" && snapshot.mode !== "REAL_PLC") {
      const ok = await openConfirmModal({
        title: "Switch to Real PLC Mode",
        sub: "Authoritative Hardware State Override",
        body: "Switching to REAL_PLC disables simulated hydraulics. If PLC communication is offline or fails, all process tags will show Quality: BAD.",
        tag: "GATEWAY.MODE",
        value: `REAL_PLC (${cfg.protocol === "OPC_UA" ? cfg.opcuaEndpoint : `${cfg.host}:${cfg.port}`})`,
      });
      if (!ok) {
        dom.plcModeSelect.value = snapshot.mode;
        return;
      }
      const res = await request<{ status: PlcStatusSnapshot }>("/api/plc/mode", {
        method: "POST",
        body: { mode: "REAL_PLC", confirmed: true },
      });
      applySnapshot(res.status);
    } else if (targetMode === "SIMULATION" && snapshot.mode !== "SIMULATION") {
      const res = await request<{ status: PlcStatusSnapshot }>("/api/plc/mode", {
        method: "POST",
        body: { mode: "SIMULATION", confirmed: true },
      });
      applySnapshot(res.status);
    } else {
      await fetchStatus();
    }
    setBanner("PLC endpoint configuration saved.", "good");
  }

  async function connect(): Promise<void> {
    const cfg = collectConfigPayload();
    const targetDesc =
      cfg.protocol === "OPC_UA"
        ? cfg.opcuaEndpoint
        : `${cfg.host}:${cfg.port} (Rack ${cfg.rack}, Slot ${cfg.slot})`;
    const ok = await openConfirmModal({
      title: "Connect to PLC Hardware",
      sub: `${cfg.protocol} · ${cfg.targetEnvironment}`,
      body: `Confirm connecting to real/simulator PLC at ${targetDesc}. Simulated values will not substitute for missing PLC tags.`,
      tag: "PLC.CONNECT",
      value: targetDesc,
    });
    if (!ok) return;
    setBanner(`Connecting to ${targetDesc} with ${cfg.timeoutMs} ms timeout...`, "warn");
    const res = await request<{ status: PlcStatusSnapshot }>("/api/plc/connect", {
      method: "POST",
      body: { config: cfg, confirmed: true },
    });
    applySnapshot(res.status);
    setBanner(`Verified live PLC connection to ${targetDesc}.`, "good");
  }

  async function disconnect(): Promise<void> {
    const res = await request<{ status: PlcStatusSnapshot }>("/api/plc/disconnect", {
      method: "POST",
      body: {},
    });
    applySnapshot(res.status);
    setBanner("Hardware PLC link disconnected cleanly.", "warn");
  }

  async function resetDiagnostics(): Promise<void> {
    const res = await request<{ status: PlcStatusSnapshot }>(
      "/api/plc/reset-diagnostics",
      { method: "POST", body: {} },
    );
    applySnapshot(res.status);
  }

  async function writeTag(
    tag: string,
    value: boolean | number | string,
    confirmed = false,
  ): Promise<boolean> {
    const schema = PLC_TAG_MAP.get(tag);
    let finalConfirmed = Boolean(confirmed);
    if (!finalConfirmed && schema?.requiresConfirmation) {
      finalConfirmed = await openConfirmModal({
        title: "Confirm PLC Write Command",
        sub: `${schema.s7Addr} · ${schema.direction}`,
        body: "You are commanding a real PLC DB1 write. Hardware safety interlocks (E-Stop, LSH-101, LSL-101) remain enforced.",
        tag,
        value: String(value),
      });
      if (!finalConfirmed) return false;
    }
    const res = await request<{
      status: PlcStatusSnapshot;
      write: { rttMs: number; value: unknown };
    }>("/api/plc/write", {
      method: "POST",
      body: { tag, value, confirmed: finalConfirmed },
    });
    applySnapshot(res.status);
    setBanner(
      `Write verified (${res.write.rttMs} ms): ${tag} = ${String(res.write.value)}`,
      "good",
    );
    return true;
  }

  function openPlcModal(): void {
    syncConfigFieldsFromSnapshot();
    renderPlcModal();
    dom.plcModal.classList.add("open");
  }

  function closePlcModal(): void {
    dom.plcModal.classList.remove("open");
  }

  function openConfirmModal(prompt: ConfirmModalPrompt): Promise<boolean> {
    if (confirmResolver) {
      confirmResolver(false);
      confirmResolver = null;
    }
    dom.confirmCmdTitle.textContent = prompt.title || "Confirm PLC Output Action";
    dom.confirmCmdSub.textContent = prompt.sub || "Hardware Write Verification";
    dom.confirmCmdBody.textContent =
      prompt.body || "Confirm sending command to PLC hardware.";
    dom.confirmCmdTag.textContent = prompt.tag || "—";
    dom.confirmCmdValue.textContent = String(prompt.value ?? "—");
    dom.confirmCmdModal.classList.add("open");
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  function resolveConfirmModal(accepted: boolean): void {
    dom.confirmCmdModal.classList.remove("open");
    const fn = confirmResolver;
    confirmResolver = null;
    if (fn) fn(Boolean(accepted));
  }

  const client: PlcGatewayClient = {
    snapshot,
    socketConnected,
    isRealPlcMode,
    isHardwareConnected,
    initSocket,
    emitSimTelemetry,
    request,
    fetchStatus,
    setBanner,
    authorize,
    revoke,
    saveConfigAndMode,
    connect,
    disconnect,
    resetDiagnostics,
    writeTag,
    openPlcModal,
    closePlcModal,
    openConfirmModal,
    resolveConfirmModal,
    renderPlcModal,
  };

  return client;
}
