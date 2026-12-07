/**
 * The MR form's refusals, field by field (JB367-2, 客户 12-07 事项20 第 2 点).
 *
 * 图29: a project manager filled every red-star field of 新建申请 and read
 * only 「Complete the request before submitting.」 - in English, at the bottom
 * and in a toast, naming nothing. The server refused a line field
 * (`lines.0.spec_category`) the form never showed. Now `create_request` /
 * `update_request` refuse with `material_request_incomplete` and every field
 * carries its own code (`contractor_ops/material_requests.py`):
 *
 * - `MATERIAL_REQUEST_FIELD_CODES` - those codes; the api client words them
 *   from `errors.field.<code>` in the reader's language (catalogue wins);
 * - `requestErrorTargets` - which box of the form each refused key belongs
 *   to, in the form's order (so the first one is scrolled to and the toast
 *   lists them as the reader sees them).
 *
 * Plain functions, no React, so vitest holds the rules.
 */

/** Every field code the server's MR form refusals carry (``mr_*`` + the shared one). */
export const MATERIAL_REQUEST_FIELD_CODES = [
  "lines_required",
  "mr_not_set_up",
  "mr_spec_required",
  "mr_unit_required",
  "mr_unit_not_listed",
  "mr_unit_follows_spec",
  "mr_lines_too_many",
  "mr_line_invalid",
  "mr_quantity_rule",
  "mr_material_required",
  "mr_supplier_not_listed",
  "mr_manufacturer_not_listed",
  "mr_project_required",
  "mr_type_not_listed",
  "mr_subject_too_long",
  "mr_subject_required",
  "mr_content_or_file",
  "mr_text_too_long",
  "mr_file_or_remark",
  "mr_file_kind",
  "mr_reviewer_required",
  "mr_manager_first",
  "mr_reviewer_not_eligible",
  "mr_too_many_files",
  "mr_file_too_big",
  "mr_file_not_on_request",
] as const;

/** The refusal whose field errors the form shows beside each field. */
export const MATERIAL_REQUEST_INCOMPLETE = "material_request_incomplete";

/** A box of the request form (the single form, or the office form's lines). */
export type RequestFormField =
  | "project"
  | "requestType"
  | "assignedReviewer"
  | "lines"
  | "material"
  | "specification"
  | "materialName"
  | "specificationName"
  | "quantity"
  | "unit"
  | "manufacturer"
  | "supplier"
  | "subject"
  | "content"
  | "remark"
  | "attachments";

/** A box of one material line (`MaterialLinesEditor`). */
export type RequestLineField = "material" | "specification" | "materialName" | "specificationName" | "quantity" | "unit";

export interface RequestErrorTarget {
  /** The server's key: `unit`, `lines.0.unit`, `lines`. */
  key: string;
  field: RequestFormField;
  /** A line's place, from 0, for `lines.<n>` / `lines.<n>.<field>`. */
  line?: number;
  /** The line's box; `null` for the line as a whole (`lines.<n>`). */
  lineField?: RequestLineField | null;
  /** Already in the reader's language (the api client worded it). */
  message: string;
}

const FIELDS: Record<string, RequestFormField> = {
  project: "project",
  request_kind: "requestType",
  request_type: "requestType",
  assigned_reviewer: "assignedReviewer",
  lines: "lines",
  category: "material",
  spec_category: "specification",
  material_name: "materialName",
  specification: "specificationName",
  quantity: "quantity",
  unit: "unit",
  manufacturer: "manufacturer",
  suppliers: "supplier",
  supplier: "supplier",
  subject: "subject",
  content: "content",
  remark: "remark",
  attachments: "attachments",
  remove_attachments: "attachments",
};

const LINE_FIELDS: Record<string, RequestLineField> = {
  category: "material",
  spec_category: "specification",
  material_name: "materialName",
  specification: "specificationName",
  quantity: "quantity",
  unit: "unit",
};

/** The order the boxes stand in on the form, top to bottom. */
const FORM_ORDER: RequestFormField[] = [
  "project",
  "requestType",
  "assignedReviewer",
  "lines",
  "material",
  "specification",
  "materialName",
  "specificationName",
  "quantity",
  "unit",
  "manufacturer",
  "supplier",
  "subject",
  "content",
  "remark",
  "attachments",
];
const LINE_ORDER: RequestLineField[] = ["material", "specification", "materialName", "specificationName", "quantity", "unit"];

/** Where each refused key goes, in the form's order; keys the form has no box for are left out. */
export function requestErrorTargets(errors: Record<string, string> | null | undefined): RequestErrorTarget[] {
  const targets: RequestErrorTarget[] = [];
  for (const [key, message] of Object.entries(errors ?? {})) {
    if (!message) continue;
    const line = /^lines\.(\d+)(?:\.([a-z_]+))?$/.exec(key);
    if (line) {
      targets.push({
        key,
        field: "lines",
        line: Number(line[1]),
        lineField: line[2] ? LINE_FIELDS[line[2]] ?? null : null,
        message,
      });
      continue;
    }
    const field = FIELDS[key];
    if (field) targets.push({ key, field, message });
  }
  const rank = (target: RequestErrorTarget) => [
    FORM_ORDER.indexOf(target.field),
    target.line ?? -1,
    target.lineField ? LINE_ORDER.indexOf(target.lineField) : -1,
  ];
  return targets.sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

/** One field's message, for a box of the form (the first of the keys that land there). */
export function requestFieldError(
  targets: readonly RequestErrorTarget[],
  ...fields: RequestFormField[]
): string | undefined {
  return targets.find((target) => target.line === undefined && fields.includes(target.field))?.message;
}

/** Line by line: ``{line: {box: message}}``, and ``line`` itself under ``""`` (`lines.<n>`). */
export function requestLineErrors(
  targets: readonly RequestErrorTarget[],
): Record<number, Partial<Record<RequestLineField | "", string>>> {
  const lines: Record<number, Partial<Record<RequestLineField | "", string>>> = {};
  for (const target of targets) {
    if (target.line === undefined) continue;
    const box = target.lineField ?? "";
    const row = (lines[target.line] ??= {});
    if (!row[box]) row[box] = target.message;
  }
  return lines;
}

/** The refused boxes' names for the toast, each once, in the form's order. */
export function requestErrorLabels(
  targets: readonly RequestErrorTarget[],
  words: {
    field: (field: RequestFormField) => string;
    line: (place: number) => string;
    lineField: (field: RequestLineField) => string;
    joinLine: (line: string, field: string) => string;
  },
): string[] {
  const labels: string[] = [];
  for (const target of targets) {
    let label: string;
    if (target.line !== undefined) {
      const line = words.line(target.line + 1);
      label = target.lineField ? words.joinLine(line, words.lineField(target.lineField)) : line;
    } else {
      label = words.field(target.field);
    }
    if (!labels.includes(label)) labels.push(label);
  }
  return labels;
}

/**
 * The refusals without the ones about ``fields`` - a box the person has
 * changed since (``"lines"`` takes every line's with it: a line added or
 * removed moves the places the server counted).
 */
export function withoutRequestErrors(
  errors: Record<string, string>,
  fields: readonly RequestFormField[],
): Record<string, string> {
  const gone = new Set(
    requestErrorTargets(errors)
      .filter((target) => fields.includes(target.field))
      .map((target) => target.key),
  );
  if (!gone.size) return errors;
  return Object.fromEntries(Object.entries(errors).filter(([key]) => !gone.has(key)));
}

/** 「、」 between names for a Chinese reader, ", " otherwise (as the supplier names). */
export function joinFieldNames(labels: readonly string[], locale: string): string {
  return labels.join(locale.startsWith("zh") ? "、" : ", ");
}
