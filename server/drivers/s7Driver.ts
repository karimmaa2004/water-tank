import NodeS7 from "nodes7";
import {
  PLC_TAG_MAP,
  REAL_PLC_CORE_TAGS,
  validateOpcUaType,
} from "../plcTagMap.ts";
import type {
  PlcConfig,
  PlcTagRuntime,
  PlcTagSpec,
} from "../../src/shared/types/plc.ts";
import { GatewayHttpError, withTimeout } from "../plcValidators.ts";

export async function connectS7Driver(
  config: PlcConfig,
  isSuperseded: () => boolean,
): Promise<NodeS7> {
  const conn = new NodeS7({ silent: true });
  conn.setTranslationCB((itemName: string) => PLC_TAG_MAP.get(itemName)?.nodes7Addr);

  await withTimeout(
    new Promise<void>((resolve, reject) => {
      let settled = false;
      conn.initiateConnection(
        {
          host: config.host,
          port: config.port,
          rack: config.rack,
          slot: config.slot,
          timeout: config.timeoutMs,
        },
        (err?: Error) => {
          if (settled) return;
          settled = true;
          if (err) reject(err);
          else resolve();
        },
      );
    }),
    config.timeoutMs + 250,
    "TIMEOUT",
    `S7 connection timed out connecting to ${config.host}:${config.port}`,
  );

  if (isSuperseded()) {
    conn.dropConnection(() => {});
    throw new GatewayHttpError(409, "ABORTED", "Connection superseded");
  }

  conn.addItems([...REAL_PLC_CORE_TAGS, "_COMMERR"]);
  return conn;
}

export async function pollS7Driver(
  conn: NodeS7,
  config: PlcConfig,
  tags: Record<string, PlcTagRuntime>,
  isSuperseded: () => boolean,
): Promise<{ validTagCount: number; nowIso: string } | null> {
  const result = await withTimeout(
    new Promise<{ err: boolean; values: Record<string, unknown> }>((resolve) => {
      conn.readAllItems((err, values) => {
        resolve({ err: Boolean(err), values: (values || {}) as Record<string, unknown> });
      });
    }),
    config.timeoutMs,
    "TIMEOUT",
    `S7 cyclic read timeout after ${config.timeoutMs} ms`,
  );

  if (isSuperseded()) return null;

  const nowIso = new Date().toISOString();
  const commErrFlag = Boolean(result.values._COMMERR);

  let validTagCount = 0;
  let badTagCount = 0;
  for (const tagName of REAL_PLC_CORE_TAGS) {
    const spec = PLC_TAG_MAP.get(tagName);
    const runtime = tags[tagName];
    if (!spec || !runtime) continue;

    const rawVal = result.values[tagName];
    const validated = validateOpcUaType(spec, rawVal);
    if (validated !== null && !commErrFlag) {
      runtime.value = validated;
      runtime.quality = "GOOD";
      runtime.lastUpdate = nowIso;
      runtime.commStatus = "OK";
      validTagCount += 1;
    } else {
      runtime.quality = "BAD";
      runtime.commStatus = commErrFlag ? "COMM_ERR" : "INVALID_DATA";
      badTagCount += 1;
    }
  }

  if (commErrFlag || validTagCount === 0) {
    throw new GatewayHttpError(
      502,
      "S7_READ_ERROR",
      result.err
        ? `PLC S7 read failed (${badTagCount}/${REAL_PLC_CORE_TAGS.length} tags bad quality)`
        : "S7 communication fault reported by PLC",
    );
  }

  return { validTagCount, nowIso };
}

export async function writeS7Driver(
  conn: NodeS7,
  spec: PlcTagSpec,
  value: boolean | number | string,
  timeoutMs: number,
): Promise<void> {
  const s7Val =
    spec.type === "REAL"
      ? Number(value)
      : spec.type === "INT" || spec.type === "DINT"
        ? Math.round(Number(value))
        : value;

  await withTimeout(
    new Promise<void>((resolve, reject) => {
      const busyCode = conn.writeItems(spec.tag, s7Val, (err: boolean) => {
        if (err) reject(new GatewayHttpError(502, "S7_WRITE_ERROR", `S7 write rejected for ${spec.tag}`));
        else resolve();
      });
      if (busyCode !== 0) {
        reject(new GatewayHttpError(429, "WRITE_BUSY", "nodes7 write queue busy"));
      }
    }),
    timeoutMs,
    "TIMEOUT",
    `S7 write timeout for ${spec.tag}`,
  );
}

export async function closeS7Driver(conn: NodeS7 | null): Promise<void> {
  if (!conn) return;
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, 400);
    try {
      conn.dropConnection(() => {
        clearTimeout(t);
        resolve();
      });
    } catch {
      clearTimeout(t);
      resolve();
    }
  });
}
