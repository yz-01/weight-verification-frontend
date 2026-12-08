import type { ListPriceOnDay, MaterialSpec } from "@/interfaces/contractor-ops";
import type { RecordedBy } from "@/interfaces/recorder";

/**
 * MR / Other Request (C01–C07). Endpoints in
 * `contractor_ops/material_requests.py`.
 */
export type MaterialRequestType = "MATERIAL" | "OTHER";

/** Pending, then one of two ends. Returned is finished, never "waiting" (Q1). */
export type MaterialRequestStatus = "SUBMITTED" | "APPROVED" | "RETURNED";
/** The status a request shows: 「待总部审批」 besides the stored ones (JB367). */
export type MaterialRequestShownStatus = MaterialRequestStatus | "PENDING_HQ";

export const MATERIAL_REQUEST_STATUSES: readonly MaterialRequestStatus[] = [
  "SUBMITTED",
  "APPROVED",
  "RETURNED",
];

/**
 * What became of an approved request (JB231, 客户 11-20 事项 3: 「审批与事项完成
 * 分开」): 待执行, 处理中, 已完成. Empty while pending and on a returned one.
 */
export type MaterialRequestExecutionStatus = "PENDING" | "IN_PROGRESS" | "COMPLETED";

export const MATERIAL_REQUEST_EXECUTION_STATUSES: readonly MaterialRequestExecutionStatus[] = [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
];

/** The list's 执行状态 filter: the three, and `OPEN` - 「已批准未完成」 (head office's line). */
export const MATERIAL_REQUEST_EXECUTION_FILTERS = ["OPEN", ...MATERIAL_REQUEST_EXECUTION_STATUSES] as const;

export interface MaterialRequestAttachment {
  id: string;
  file: string;
  original_name: string;
  content_type: string;
  size_bytes: number;
  uploaded_at: string;
  is_image: boolean;
  /**
   * A picture's watermarked copy - what a full-size view shows (Q30.1).
   * Null for a PDF or other file, and for a picture whose stamp could not be
   * made (never shown unstamped).
   */
  watermarked?: string | null;
}

/**
 * One row of a request's history: approved, returned, or taken over by
 * another approver while it waited (`REASSIGNED`, D2 「改派」).
 */
export interface MaterialRequestDecision {
  id: string;
  /** ``FORWARDED``: the project manager sent it on to head office (I12, ID29). */
  decision: Exclude<MaterialRequestStatus, "SUBMITTED"> | "REASSIGNED" | "FORWARDED";
  note: string;
  /** On `REASSIGNED`: who took it over. */
  decided_by_name: string | null;
  decided_at: string;
  /**
   * On `REASSIGNED`: who had it before (empty for a request from before D2).
   * On a 「总部代批」 approve / return: the project manager it was decided for.
   */
  previous_reviewer_name: string | null;
  /** 「总部代批」 (JB206-13): head office decided it for an away project manager. */
  on_behalf?: boolean;
}

/**
 * One of a project's request types (I16, ID36): 材料申请, 设备申请 ... and what
 * the project adds. The form it uses is one of two - never one per type.
 */
export interface RequestType {
  id: string;
  project: string;
  code: string;
  /** The stored name - what the management form edits and the filters send. */
  name: string;
  /** The name in the reader's language (JB293 QA): 「Material Request」 in English. */
  display_name?: string;
  description: string;
  form_style: RequestFormStyle;
  /** 材料申请 / 其他申请: renamed, never switched off or removed. */
  is_fixed: boolean;
  is_active: boolean;
  sort_order: number;
  /** How many requests use it - a used type is switched off, not removed. */
  request_count: number;
}

/** 材料明细 (material, spec, quantity) or 简单申请表 (subject, content, files). */
export type RequestFormStyle = "MATERIAL" | "GENERAL";

/** A material with its specifications, as the MR form offers them (I19). */
export interface CatalogueMaterial {
  id: string;
  code: string;
  /** In the reader's language; both names too (JB293). */
  name: string;
  name_zh?: string;
  name_en?: string;
  is_fixed: boolean;
  /** 「其他材料」: the one material whose name is typed (J14-3). */
  is_other?: boolean;
  default_unit: string;
  default_unit_label: string | null;
  specs: MaterialSpec[];
  /** The material's own price on a delivery's day (JB275); see `MaterialSpec.list_price`. */
  list_price?: ListPriceOnDay | null;
  list_price_later?: ListPriceOnDay | null;
}

export interface MaterialCatalogue {
  materials: CatalogueMaterial[];
  /** The company's switched-on units, for a 「其他」 specification. */
  units: { code: string; label: string | null }[];
  /** Whether the reader may add a missing material (「前往分类管理」). */
  can_manage_categories: boolean;
}

/** One material of a request (J35). */
export interface MaterialRequestLine {
  id: string | null;
  position: number;
  category: string | null;
  category_code: string | null;
  spec_category: string | null;
  material_name: string;
  specification: string;
  quantity: string | null;
  unit: string;
}

/** One of an MR's suppliers (JB292). */
export interface MaterialRequestSupplier {
  id: string;
  name: string;
  /** Returns not yet checked - the 「有退货资料」 mark. */
  completed_return_count?: number;
}

/** How several supplier names are joined (INT39 QA, Lucas B): 「、」 in Chinese, ", " in English / Malay - as the MR PDF. */
export function supplierJoiner(locale?: string): string {
  return !locale || locale.startsWith("zh") ? "、" : ", ";
}

/** 「A、B」 (Chinese) / "A, B" (English, Malay), or `""` when the MR names no supplier (JB292). */
export function supplierNames(row: Pick<MaterialRequest, "suppliers" | "supplier_name">, locale?: string): string {
  const names = (row.suppliers ?? []).map((supplier) => supplier.name).filter(Boolean);
  return names.length ? names.join(supplierJoiner(locale)) : (row.supplier_name ?? "");
}

export interface MaterialRequest extends RecordedBy {
  /** The number before I6 renumbered it (「旧编号」); empty on a newer record. */
  legacy_no?: string;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  request_no: string;
  request_type: MaterialRequestType;
  /** The project's request type (I16); null on a request no type could take. */
  request_kind: string | null;
  request_kind_name: string | null;
  request_kind_form_style: RequestFormStyle | null;
  /** 申请事项 / 申请内容 - the simple form (ID48). */
  subject: string;
  content: string;
  /** The material and specification from the material data (I19). */
  category: string | null;
  spec_category: string | null;
  /** 材料编号 (I19-15): the linked category's code; null for a request with no material. */
  category_code?: string | null;
  /** 「N 种材料」 and each material, line 1 first (J35). */
  line_count?: number;
  lines?: MaterialRequestLine[];
  status: MaterialRequestStatus;
  project: string;
  project_name: string;
  project_code: string;
  material_name: string;
  specification: string;
  quantity: string | null;
  unit: string;
  remark: string;
  /**
   * 供应商 (JB292, 客户 11-27f): none, one or several - optional, also on
   * approval. An MR is not a purchase order; the actual supplier is the
   * delivery's (MI). Each with the count behind its 「有退货资料」 mark.
   */
  suppliers?: MaterialRequestSupplier[];
  /** The same names as one text 「A、B」, `""` when none (list column key, export). */
  supplier_name?: string | null;
  /** 业主指定厂商 (2026-10 D1, D2; optional). */
  manufacturer?: string | null;
  manufacturer_name?: string | null;
  submitted_by: string | null;
  submitted_by_name: string | null;
  submitted_at: string;
  /** 「提交给」 (D2): the one person who approves it. Empty on requests from before D2. */
  assigned_reviewer: string | null;
  assigned_reviewer_name: string | null;
  /** 「待项目经理确认」 (I12, ID29): with the project manager, not head office yet. */
  awaiting_manager?: boolean;
  /**
   * Whether the person it waits on can still act; `false` at the project
   * manager's stage lets head office decide it for him (JB206-13). Null when
   * it names nobody.
   */
  assigned_reviewer_active?: boolean | null;
  /**
   * 「待总部审批」 (JB367, 客户 12-07 事项23): `PENDING_HQ` once the project
   * manager pressed 【提交总部审批】, the stored `status` otherwise.
   */
  shown_status?: MaterialRequestShownStatus;
  /** What the reader may press at the project's stage (detail only; JB367). */
  may_submit_to_head_office?: boolean;
  may_approve?: boolean;
  /** Why 【批准】 is greyed: an error code worded under `errors.api`. */
  approve_blocked_reason?: string | null;
  /** Who pressed 【提交总部审批】 and when. */
  submitted_to_head_office_by_name?: string | null;
  submitted_to_head_office_at?: string | null;
  /** At the manager's stage: why the manager it was sent to cannot act any more. */
  assigned_reviewer_gone?: "inactive" | "off_project" | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string;
  attachments: MaterialRequestAttachment[];
  attachment_count: number;
  decisions: MaterialRequestDecision[];
  created_at: string;
  /** 执行状态 (JB231): "" while pending or returned. */
  execution_status?: MaterialRequestExecutionStatus | "";
  execution_started_at?: string | null;
  execution_started_by_name?: string | null;
  /** 「确认完成」: who and when, and his optional note. */
  completed_at?: string | null;
  completed_by_name?: string | null;
  completion_note?: string;
  /** The 24-hour follow-up: when the last went out and how many have. */
  reminded_at?: string | null;
  reminder_count?: number;
  reminder_hours?: number;
  /** The detail only: who carries it out, and whether the reader is one of them. */
  execution_manager_names?: string[];
  /** False when the approver stands in for a project with no project manager. */
  execution_by_project_manager?: boolean | null;
  can_execute?: boolean;
  /**
   * JB253 (客户 11-24 事项 4): a material request (MR) is not confirmed by hand -
   * its execution follows the deliveries signed for. True on every MR.
   */
  execution_automatic?: boolean;
  /** Set when the deliveries completed it (no 确认完成人). */
  completed_automatically?: boolean;
  /** The detail of an approved MR: each line's 「已收 x / 批准 y」. */
  execution_lines?: MaterialRequestExecutionLine[] | null;
}

/** One line of an approved MR against what was signed for (JB253). */
export interface MaterialRequestExecutionLine {
  position: number;
  material_name: string;
  specification: string;
  unit: string;
  approved_quantity: string;
  received_quantity: string;
  /**
   * JB316 (coordinator 11-30): of `received_quantity`, what came from
   * deliveries before linking existed, counted by material - not a link.
   */
  legacy_quantity?: string;
  /**
   * JB349 (客户 12-07 事项 2): where the line stands against its material's
   * 允许偏差 - received in full once `received ≥ lower_bound`; the figures
   * stay as received (「保留实际收货数量及超量、不足的差额」).
   */
  tolerance_percent?: string;
  lower_bound?: string;
  upper_bound?: string;
  /** received − approved, signed: 「-1.500」 short, 「1.000」 over. */
  difference?: string;
  within_tolerance?: boolean;
  line_complete?: boolean;
  over_tolerance?: boolean;
}

/** One group of the totals (C04): approved and pending are never added. */
export interface MaterialRequestTotal {
  project: string;
  project_code: string;
  project_name: string;
  material_name: string;
  specification: string;
  unit: string;
  approved_quantity: string;
  pending_quantity: string;
  approved_count: number;
  pending_count: number;
  returned_count: number;
  /**
   * JB243 (客户 11-23 事项 15): MI 现场实际已签收, RN 实际退货 and 尚未收货 =
   * 已批准 − MI (whole project, never below 0; the excess is
   * `over_received_quantity`). `null` for a reader who cannot see deliveries.
   * MI and RN follow the supplier filter; the MR figures never do.
   */
  mi_quantity: string | null;
  mi_count: number | null;
  rn_quantity: string | null;
  rn_count: number | null;
  outstanding_quantity: string | null;
  over_received_quantity: string | null;
  /**
   * JB338 (客户 12-03 事项 19): deliveries still waiting for 验收 - shown as
   * 「另有 x 待验收」 under MI, never counted. `null` as MI.
   */
  mi_pending_quantity?: string | null;
  mi_pending_count?: number | null;
}

/** Which figure of 申请累计 a click opens (JB243). */
export type MaterialRequestTotalColumn = "approved" | "pending" | "returned" | "mi" | "rn";

/** One record behind a figure of 申请累计 (JB243): an MR, a delivery or a return. */
export interface MaterialRequestTotalRecord {
  kind: "MR" | "MI" | "RN";
  id: string;
  reference: string;
  date: string;
  quantity: string;
  unit: string;
  supplier_name: string;
  delivery_note_no: string;
  status: string;
  execution_status?: string;
  submitted_by_name?: string;
  /**
   * JB302: a delivery / return counted here by the MR it is linked to - what
   * the record itself says (「记录写：…」). Absent or null otherwise.
   */
  recorded_as?: { material_name: string; specification: string; unit: string; request_no: string } | null;
  /** JB338: an MI still waiting for 验收 is listed, not counted (`false`). */
  counted?: boolean;
  /** Where the record opens. */
  href: string;
}

export interface MaterialRequestDraft {
  project: string;
  request_type: MaterialRequestType;
  /** The project's request type (I16); decides the form on the server too. */
  request_kind?: string;
  category?: string;
  spec_category?: string;
  subject?: string;
  content?: string;
  material_name?: string;
  specification?: string;
  quantity?: string;
  unit?: string;
  remark?: string;
  /** 「提交给」 (D2): required by the server. */
  assigned_reviewer?: string;
  /** Whose make, suggested (2026-10 D1); the approver settles it. */
  manufacturer?: string;
  client_event_id?: string;
  /** Several materials (J35, desktop 「+ 增加材料」): the lines as JSON. */
  lines?: string;
  attachments: File[];
}

/** Somebody 「提交给」 may name: holds the approval permission on this project, never the applicant. */
export interface MaterialRequestReviewerOption {
  id: string;
  full_name: string;
  /**
   * Who the list is (I12, ID29): ``MANAGER`` - a site staff's request goes
   * to the project manager first; ``HEAD_OFFICE`` - straight to head office.
   */
  stage?: "MANAGER" | "HEAD_OFFICE";
}

/**
 * The quantity rule the server enforces (C02): above zero, at most three
 * decimal places since I19 (ID47) - the same as a delivery. Checked here too
 * so the form says so before sending.
 */
export function isValidRequestQuantity(value: string): boolean {
  const text = value.replace(/,/g, "").trim();
  if (!/^\d+(\.\d{1,3})?$/.test(text)) return false;
  return Number(text) > 0 && Number(text) < 1e11;
}

/**
 * What a request may carry (I16, ID49), checked by extension the same way
 * the server checks it: pictures, PDF, Word, Excel, PowerPoint, CSV / TXT,
 * DWG and ZIP.
 */
export const REQUEST_ATTACHMENT_EXTENSIONS = [
  "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp",
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "dwg", "zip",
] as const;

/** The file picker's `accept`, from the same list. */
export const REQUEST_ATTACHMENT_ACCEPT = REQUEST_ATTACHMENT_EXTENSIONS.map((ext) => `.${ext}`).join(",");

export function isAllowedRequestAttachment(name: string): boolean {
  const dot = name.lastIndexOf(".");
  if (dot < 0) return false;
  return (REQUEST_ATTACHMENT_EXTENSIONS as readonly string[]).includes(name.slice(dot + 1).toLowerCase());
}
