import {
  SENSOR_FAULT_MODES,
  VALVE_CHARACTERISTICS,
} from "../shared/constants.ts";
import { formatTagTimestamp } from "../shared/plc/tagSchema.ts";
import type { PlcTagSpec, TagMetaEntry } from "../shared/types/plc.ts";
import { formatTiaNumeric } from "../plc/plcStateStore.ts";
import type { ScadaDomRefs } from "./domRefs.ts";
import type { ScadaSimState } from "./scadaState.ts";

export interface TiaDrawerDeps {
  dom: ScadaDomRefs;
  sim: ScadaSimState;
  tagSchema: readonly PlcTagSpec[];
  tagMeta: Map<string, TagMetaEntry>;
  getTiaTag: (tagName: string) => unknown;
  setTiaTag: (tagName: string, value: unknown) => boolean;
  isRealPlcMode: () => boolean;
  isHardwareConnected: () => boolean;
}

export interface TiaDrawerController {
  buildTiaTable: () => void;
  updateTiaTableValues: () => void;
  toggleTiaDrawer: (forceOpen?: boolean) => void;
}

type TiaEditControl =
  | { kind: "bool" | "cam"; el: HTMLButtonElement }
  | { kind: "select"; el: HTMLSelectElement }
  | { kind: "number"; el: HTMLInputElement };

export function createTiaDrawerController(
  deps: TiaDrawerDeps,
): TiaDrawerController {
  const { dom, sim, tagSchema, tagMeta } = deps;

  const tiaValueCells = new Map<string, HTMLTableCellElement>();
  const tiaQualCells = new Map<string, HTMLSpanElement>();
  const tiaUpdateCells = new Map<string, HTMLTableCellElement>();
  const tiaCommCells = new Map<string, HTMLTableCellElement>();
  const tiaEditInputs = new Map<string, TiaEditControl>();

  function buildTiaTable(): void {
    dom.tiaTableBody.innerHTML = "";
    tiaValueCells.clear();
    tiaQualCells.clear();
    tiaUpdateCells.clear();
    tiaCommCells.clear();
    tiaEditInputs.clear();

    tagSchema.forEach((schema) => {
      if (
        sim.activeTagFilter !== "ALL" &&
        schema.category !== sim.activeTagFilter &&
        schema.group !== sim.activeTagFilter
      ) {
        return;
      }

      const tr = document.createElement("tr");

      const tdName = document.createElement("td");
      const nameDiv = document.createElement("div");
      nameDiv.className = "tia-tag-name";
      nameDiv.textContent = schema.tag;
      tdName.appendChild(nameDiv);

      const tdAddr = document.createElement("td");
      const s7Div = document.createElement("div");
      s7Div.className = "tia-s7-addr";
      s7Div.textContent = schema.s7Addr;
      const opcDiv = document.createElement("div");
      opcDiv.className = "tia-opc-addr";
      opcDiv.textContent = schema.opcuaNodeId;
      tdAddr.append(s7Div, opcDiv);

      const tdType = document.createElement("td");
      tdType.className = "tia-type";
      tdType.textContent = schema.stringMaxLen
        ? `${schema.type}[${schema.stringMaxLen}]`
        : schema.type;

      const tdVal = document.createElement("td");
      tiaValueCells.set(schema.tag, tdVal);

      const tdDir = document.createElement("td");
      const dirBadge = document.createElement("span");
      const dirCls =
        schema.direction === "OUTPUT"
          ? "out"
          : schema.direction === "INOUT"
            ? "inout"
            : "in";
      dirBadge.className = `dir-badge ${dirCls}`;
      dirBadge.textContent = schema.direction;
      tdDir.appendChild(dirBadge);

      const tdQual = document.createElement("td");
      const qualBadge = document.createElement("span");
      qualBadge.className = "qual-badge simulated";
      qualBadge.textContent = "SIMULATED";
      tdQual.appendChild(qualBadge);
      tiaQualCells.set(schema.tag, qualBadge);

      const tdUpd = document.createElement("td");
      tdUpd.className = "tia-ts";
      tdUpd.textContent = "—";
      tiaUpdateCells.set(schema.tag, tdUpd);

      const tdComm = document.createElement("td");
      tdComm.className = "tia-comm";
      tdComm.textContent = "SIM_LOCAL";
      tiaCommCells.set(schema.tag, tdComm);

      const tdEdit = document.createElement("td");
      if (schema.writable) {
        if (schema.type === "BOOL") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tia-edit-btn";
          btn.addEventListener("click", () => {
            deps.setTiaTag(schema.tag, !Boolean(deps.getTiaTag(schema.tag)));
          });
          tdEdit.appendChild(btn);
          tiaEditInputs.set(schema.tag, { kind: "bool", el: btn });
        } else if (schema.tag === "DB1_System.CameraMode") {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "tia-edit-btn";
          btn.addEventListener("click", () => {
            const next =
              deps.getTiaTag(schema.tag) === "AUTO" ? "MANUAL" : "AUTO";
            deps.setTiaTag(schema.tag, next);
          });
          tdEdit.appendChild(btn);
          tiaEditInputs.set(schema.tag, { kind: "cam", el: btn });
        } else if (
          schema.type === "STRING" &&
          (schema.tag === "DB1_Valve.InletChar" ||
            schema.tag === "DB1_Valve.OutletChar")
        ) {
          const sel = document.createElement("select");
          sel.className = "tia-edit-input";
          VALVE_CHARACTERISTICS.forEach((ch) => {
            const opt = document.createElement("option");
            opt.value = ch;
            opt.textContent = ch;
            sel.appendChild(opt);
          });
          sel.addEventListener("change", () => {
            deps.setTiaTag(schema.tag, sel.value);
          });
          tdEdit.appendChild(sel);
          tiaEditInputs.set(schema.tag, { kind: "select", el: sel });
        } else if (
          schema.type === "STRING" &&
          schema.tag.startsWith("DB1_Sensors.") &&
          schema.tag.endsWith("_Fault")
        ) {
          const sel = document.createElement("select");
          sel.className = "tia-edit-input";
          SENSOR_FAULT_MODES.forEach((fm) => {
            const opt = document.createElement("option");
            opt.value = fm;
            opt.textContent = fm;
            sel.appendChild(opt);
          });
          sel.addEventListener("change", () => {
            deps.setTiaTag(schema.tag, sel.value);
          });
          tdEdit.appendChild(sel);
          tiaEditInputs.set(schema.tag, { kind: "select", el: sel });
        } else {
          const inp = document.createElement("input");
          inp.type = "number";
          inp.className = "tia-edit-input";
          inp.step = String(schema.step || 1);
          inp.addEventListener("change", () => {
            deps.setTiaTag(schema.tag, Number(inp.value));
          });
          tdEdit.appendChild(inp);
          tiaEditInputs.set(schema.tag, { kind: "number", el: inp });
        }
      } else {
        const roSpan = document.createElement("span");
        roSpan.className = "tia-s7-addr";
        roSpan.textContent = `${schema.category.slice(0, 1)} · READ-ONLY`;
        tdEdit.appendChild(roSpan);
      }

      tr.append(
        tdName,
        tdAddr,
        tdType,
        tdVal,
        tdDir,
        tdQual,
        tdUpd,
        tdComm,
        tdEdit,
      );
      dom.tiaTableBody.appendChild(tr);
    });
    updateTiaTableValues();
  }

  function updateTiaTableValues(): void {
    const realMode = deps.isRealPlcMode();
    const hwConnected = deps.isHardwareConnected();

    tagSchema.forEach((schema) => {
      const cell = tiaValueCells.get(schema.tag);
      const v = deps.getTiaTag(schema.tag);
      const meta = tagMeta.get(schema.tag) || {
        quality: "SIMULATED",
        lastUpdate: null,
        commStatus: "SIM_LOCAL",
      };
      const isMissingInReal =
        realMode &&
        (v === null || v === undefined || meta.quality === "BAD");

      if (cell) {
        if (isMissingInReal && schema.tag !== "DB1_System.CameraMode") {
          cell.className = "tia-val-bad";
          cell.textContent =
            v === null || v === undefined
              ? "BAD (NO DATA)"
              : `${String(v)} [BAD]`;
        } else if (schema.type === "BOOL") {
          cell.className = v ? "tia-val-bool-true" : "tia-val-bool-false";
          cell.textContent = v ? "TRUE" : "FALSE";
        } else if (schema.type === "STRING") {
          cell.className = "tia-val-ro";
          cell.textContent = String(v ?? "—");
        } else {
          cell.className = "tia-val-ro";
          const formatted = formatTiaNumeric(schema, v);
          cell.textContent = schema.unit
            ? `${formatted} ${schema.unit}`
            : formatted;
        }
      }

      const qCell = tiaQualCells.get(schema.tag);
      if (qCell) {
        const q = String(meta.quality || "BAD").toUpperCase();
        qCell.textContent = q;
        qCell.className = `qual-badge ${
          q === "GOOD"
            ? "good"
            : q === "UNCERTAIN"
              ? "uncertain"
              : q === "SIMULATED"
                ? "simulated"
                : "bad"
        }`;
      }

      const uCell = tiaUpdateCells.get(schema.tag);
      if (uCell) {
        uCell.textContent = formatTagTimestamp(meta.lastUpdate);
      }

      const cCell = tiaCommCells.get(schema.tag);
      if (cCell) {
        cCell.textContent = meta.commStatus || "—";
      }

      const ctrl = tiaEditInputs.get(schema.tag);
      if (ctrl) {
        const disableInReal =
          realMode && !hwConnected && schema.tag !== "DB1_System.CameraMode";
        ctrl.el.disabled = disableInReal;
        if (ctrl.kind === "bool") {
          ctrl.el.textContent = v ? "SET FALSE" : "SET TRUE";
          ctrl.el.className = `tia-edit-btn ${v ? "on" : "off"}`;
        } else if (ctrl.kind === "cam") {
          ctrl.el.textContent = String(v);
          ctrl.el.className = `tia-edit-btn ${v === "AUTO" ? "on" : ""}`;
        } else if (
          ctrl.kind === "select" &&
          document.activeElement !== ctrl.el
        ) {
          if (v !== null && v !== undefined) ctrl.el.value = String(v);
        } else if (
          ctrl.kind === "number" &&
          document.activeElement !== ctrl.el
        ) {
          if (v === null || v === undefined || !Number.isFinite(Number(v))) {
            ctrl.el.value = "";
          } else {
            const decimals =
              schema.step && schema.step < 0.05
                ? 3
                : schema.tag.endsWith("_m")
                  ? 2
                  : 1;
            ctrl.el.value =
              schema.type === "INT"
                ? String(Math.round(Number(v)))
                : Number(v).toFixed(decimals);
          }
        }
      }
    });
  }

  function toggleTiaDrawer(forceOpen?: boolean): void {
    const next =
      typeof forceOpen === "boolean"
        ? forceOpen
        : !dom.tiaDrawer.classList.contains("open");
    dom.tiaDrawer.classList.toggle("open", next);
    dom.tiaMonitorBtn.classList.toggle("active", next);
    if (next) updateTiaTableValues();
  }

  return { buildTiaTable, updateTiaTableValues, toggleTiaDrawer };
}
