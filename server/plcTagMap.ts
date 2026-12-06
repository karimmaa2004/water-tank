export {
  PLC_TAG_SPECS,
  PLC_TAG_MAP,
  CONFIRM_TAGS,
  OUTPUT_TAGS,
  REAL_PLC_CORE_TAGS,
  VALVE_CHAR_VALUES,
  SENSOR_FAULT_VALUES,
  formatTagTypeLabel,
  validateOpcUaType,
  validateTagWrite,
  generateTagMappingMarkdown,
} from "../src/shared/plc/tagSchema.ts";

export type {
  PlcDataType,
  PlcDirection,
  PlcTagGroup,
  PlcTagCategory,
  PlcTagQuality,
  PlcTagSpec,
  ValidationResult,
} from "../src/shared/types/plc.ts";
