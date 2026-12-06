import {
  AttributeIds,
  DataType,
  OPCUAClient,
  StatusCodes,
} from "node-opcua-client";
import type { ClientSession } from "node-opcua-client";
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

export interface OpcUaDriverConnection {
  client: OPCUAClient;
  session: ClientSession;
}

export async function connectOpcUaDriver(
  config: PlcConfig,
  isSuperseded: () => boolean,
): Promise<OpcUaDriverConnection> {
  const client = OPCUAClient.create({
    applicationName: "WaterTankSCADAGateway",
    endpointMustExist: false,
    connectionStrategy: {
      initialDelay: 250,
      maxRetry: 0,
    },
    requestedSessionTimeout: Math.max(10000, config.timeoutMs * 3),
  });

  await withTimeout(
    client.connect(config.opcuaEndpoint),
    config.timeoutMs + 250,
    "TIMEOUT",
    `OPC UA connection timed out at ${config.opcuaEndpoint}`,
  );

  if (isSuperseded()) {
    await client.disconnect().catch(() => {});
    throw new GatewayHttpError(409, "ABORTED", "Connection superseded");
  }

  const session = await withTimeout(
    client.createSession(),
    config.timeoutMs,
    "TIMEOUT",
    "OPC UA session creation timed out",
  );

  if (isSuperseded()) {
    await session.close().catch(() => {});
    await client.disconnect().catch(() => {});
    throw new GatewayHttpError(409, "ABORTED", "Connection superseded");
  }

  return { client, session };
}

export async function pollOpcUaDriver(
  session: ClientSession,
  config: PlcConfig,
  tags: Record<string, PlcTagRuntime>,
  isSuperseded: () => boolean,
): Promise<{ validTagCount: number; nowIso: string } | null> {
  const chunkSize = 50;
  const dataValues = [];
  for (let offset = 0; offset < REAL_PLC_CORE_TAGS.length; offset += chunkSize) {
    const chunkTags = REAL_PLC_CORE_TAGS.slice(offset, offset + chunkSize);
    const nodesToRead = chunkTags.map((tagName) => ({
      nodeId: PLC_TAG_MAP.get(tagName)!.opcuaNodeId,
      attributeId: AttributeIds.Value,
    }));

    const chunkValues = await withTimeout(
      session.read(nodesToRead, 0),
      config.timeoutMs,
      "TIMEOUT",
      `OPC UA read timeout after ${config.timeoutMs} ms`,
    );

    if (isSuperseded()) return null;
    dataValues.push(...chunkValues);
  }

  const nowIso = new Date().toISOString();
  let validTagCount = 0;

  for (let i = 0; i < REAL_PLC_CORE_TAGS.length; i++) {
    const tagName = REAL_PLC_CORE_TAGS[i];
    const spec = PLC_TAG_MAP.get(tagName);
    const runtime = tags[tagName];
    const dv = dataValues[i];
    if (!spec || !runtime || !dv) continue;

    const statusCode = dv.statusCode;
    const severityBits = (statusCode.value >>> 30) & 0x3;
    const isGood = statusCode.equals(StatusCodes.Good) || severityBits === 0;
    const isUncertain = severityBits === 1;
    const rawVal = dv.value?.value;
    const validated = validateOpcUaType(spec, rawVal);

    if ((isGood || isUncertain) && validated !== null) {
      runtime.value = validated;
      runtime.quality = isGood ? "GOOD" : "UNCERTAIN";
      runtime.lastUpdate = dv.sourceTimestamp ? dv.sourceTimestamp.toISOString() : nowIso;
      runtime.commStatus = isGood ? "OK" : statusCode.name || "UNCERTAIN";
      validTagCount += 1;
    } else {
      runtime.quality = "BAD";
      runtime.commStatus = statusCode.name || "BAD_QUALITY";
    }
  }

  if (validTagCount === 0) {
    throw new GatewayHttpError(
      502,
      "OPCUA_READ_BAD",
      "All OPC UA nodes returned Bad status or invalid types",
    );
  }

  return { validTagCount, nowIso };
}

export async function writeOpcUaDriver(
  session: ClientSession,
  spec: PlcTagSpec,
  value: boolean | number | string,
  timeoutMs: number,
): Promise<void> {
  const opcType =
    spec.type === "BOOL"
      ? DataType.Boolean
      : spec.type === "INT"
        ? DataType.Int16
        : spec.type === "DINT"
          ? DataType.Int32
          : spec.type === "REAL"
            ? DataType.Float
            : DataType.String;

  const results = await withTimeout(
    session.write([
      {
        nodeId: spec.opcuaNodeId,
        attributeId: AttributeIds.Value,
        value: {
          value: {
            dataType: opcType,
            value,
          },
        },
      },
    ]),
    timeoutMs,
    "TIMEOUT",
    `OPC UA write timeout for ${spec.tag}`,
  );

  const st = results?.[0];
  if (!st || !st.equals(StatusCodes.Good)) {
    throw new GatewayHttpError(
      502,
      "OPCUA_WRITE_REJECTED",
      `OPC UA write failed for ${spec.tag}: ${st ? st.toString() : "Unknown status"}`,
    );
  }
}

export async function closeOpcUaDriver(
  session: ClientSession | null,
  client: OPCUAClient | null,
): Promise<void> {
  if (session) {
    try {
      await Promise.race([
        session.close(),
        new Promise<void>((r) => setTimeout(r, 500)),
      ]);
    } catch {
      /* ignore session close errors */
    }
  }

  if (client) {
    try {
      await Promise.race([
        client.disconnect(),
        new Promise<void>((r) => setTimeout(r, 500)),
      ]);
    } catch {
      /* ignore client disconnect errors */
    }
  }
}
