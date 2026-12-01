/**
 * The shared 「改正」 (I30, ID70): the office corrects whitelisted values of a
 * site record; the old values, who, when and why are kept.
 */

/** The kinds whose detail offers the 【改正】 dialog. */
export type CorrectableKind =
  | "EQUIPMENT_MOVEMENT"
  | "MATERIAL_OUTGOING"
  | "WASTE_OUTGOING"
  | "PROGRESS"
  | "HAZARD"
  | "FIELD_TASK"
  | "SUNDRY_CLAIM"
  | "GATE_INCIDENT";

/** Kinds whose correction history can be read (their own module corrects them). */
export type CorrectionHistoryKind =
  | CorrectableKind
  | "DISPOSAL_REQUEST"
  | "MATERIAL_RECEIPT"
  | "DAILY_REPORT"
  | "EQUIPMENT_HOURS"
  // Changed after 确认归档, with the PIN (Lucas 10-30 evening: 「全部事项归档后
  // 都可以修改可是需要6位PIN，然后每次修改会保留记录」).
  | "MATERIAL_REQUEST"
  | "CONSULTANT_APPLICATION"
  | "DOCUMENT"
  | "PROGRESS_SUMMARY";

export type CorrectionFieldType = "text" | "textarea" | "decimal" | "choice" | "datetime";

export interface CorrectionOption {
  value: string;
  label: string;
  /** A specification's material (I19): offered under that material only. */
  parent?: string;
  /** 「其他」: the words are typed on the record. */
  is_other?: boolean;
  /** The unit a specification brings with it ("" when it has none). */
  unit?: string;
}

export interface CorrectionField {
  name: string;
  type: CorrectionFieldType;
  required: boolean;
  max_length: number | null;
  /** What the record holds now, as the form sends it back. */
  value: string;
  /** The same, as a reader reads it (a supplier's name). */
  display: string;
  options: CorrectionOption[] | null;
  /** Offer only the options whose `parent` is this field's value. */
  depends_on?: string;
  /** Take the unit of this field's chosen option, and lock while it has one. */
  follows?: string;
  /** Shown only while this field's chosen option is 「其他」. */
  only_for_other?: string;
  /** Archived and already filled: shown, not changed (Lucas 10-30). */
  locked?: boolean;
  /** Decimals the number takes (an issue line's 单价: 2, its 数量: 3). */
  places?: number;
  /**
   * The 材料领用 line a `line_price:<id>` field prices (JB171) or a
   * `line_quantity:<id>` field counts (JB182): the window names it 「1. Diesel
   * 单价（RM / Liter）」 / 「1. Diesel 领用数量（Liter）」 and shows 数量 × 单价 = 金额.
   */
  line?: CorrectionLine;
  /** Which figure of its `line` the field is; a field without it is the 单价. */
  line_part?: "price" | "quantity";
}

/** One 材料领用 line, as its 单价 field in the 改正 window carries it (JB171). */
export interface CorrectionLine {
  id: string;
  position: number;
  material_name: string;
  material_specification: string;
  unit: string;
  quantity: string;
  issued_quantity: string | null;
}

export interface CorrectionForm {
  kind: CorrectableKind;
  record: string;
  reference: string;
  /** Why it cannot be corrected now - archived, project closed, decided. */
  blocked: { reason: string; message: string } | null;
  /** Confirmed and archived: only a blank field may be filled in (Lucas 10-30). */
  archived?: boolean;
  /**
   * An archived return (JB169, 客户 11-11): every change - a blank filled in
   * too - asks why and the PIN, and is kept in 修改记录.
   */
  every_change_signed?: boolean;
  fields: CorrectionField[];
}

export type CorrectionSource = "CORRECTION" | "RETURN_NOTE" | "EDIT" | "MODULE";

export interface RecordCorrectionEntry {
  id: string;
  /** The rows one save wrote share it. */
  batch: string;
  source: CorrectionSource;
  field: string;
  /** Which part of the record, where it has several (a lorry: 「#2」). */
  item_label: string;
  value_from: string;
  value_to: string;
  reason: string;
  corrected_by_name: string;
  created_at: string;
  /**
   * JB316 (客户 11-30 事项 6): 「补填」 - a blank, or the phone's 「其他材料」 left
   * untyped, filled in - rather than 「更正」 of a value the record held.
   */
  filled?: boolean;
}

export interface RecordCorrectionHistory {
  kind: CorrectionHistoryKind;
  record: string;
  corrections: RecordCorrectionEntry[];
  /** JB316: whether the record wears the gold 「已修改」 (not for 补填 alone). */
  was_corrected?: boolean;
}

export interface CorrectRecordResult {
  corrections: RecordCorrectionEntry[];
  form: CorrectionForm;
}
