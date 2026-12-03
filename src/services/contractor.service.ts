/** The contractor console's API surface.

One module for the whole console because its four resources are one workflow:
a project holds suppliers' dockets, a docket opens a receipt, and waste leaves
against the same project. Splitting them would mean four files that are only
ever imported together.
*/

import type { ListQuery, Paginated } from "@/interfaces/api";
import type { UserRow } from "@/interfaces/auth";
import type {
  DispatchSummary,
  MaterialReceipt,
  MaterialReceiptDetail,
  ReceiptConsultantApproval,
  MySubmissionDetail,
  MySubmissionRow,
  MySubmissionsPage,
  MaterialReceiptPayload,
  PhotoKind,
  Project,
  ProjectAssignment,
  ProjectManagerChoice,
  ProjectPayload,
  ProjectQuota,
  ProjectStatistics,
  ProjectStatisticsPeriod,
  ReceiptPhoto,
  ReceiptSummary,
  Supplier,
  SupplierPayload,
  SupplierQRCode,
  DeliveryNoteOCRResult,
  DispatchPhoto,
  DispatchPhotoKind,
  DeliveryNote,
  DeliveryNotePublic,
  WasteDispatch,
  WasteDispatchDetail,
} from "@/interfaces/contractor";
import type { MaterialOutgoing } from "@/interfaces/contractor-ops";
import type { DeliverySampleDraft } from "@/interfaces/material-sample";
import type { QRCodeIssue } from "@/interfaces/qrcode";
import { appendDeliverySamples } from "@/services/material-sample.service";
import { api, download, toastSuccess } from "@/services/api-client";

/** One column in an export, worded by the caller. */
export interface ExportColumn {
  key: string;
  label: string;
  /** Translations for the codes inside the column, e.g. `TONNE` → `吨`. */
  values?: Record<string, string>;
}

export type ExportFormat = "xlsx" | "pdf";

/**
 * Cumulative totals printed under an export, one row per unit.
 *
 * Never one number across units: a delivery note is in tonnes, a pour is in
 * cubic metres, and a figure that adds them is meaningless in a way that
 * looks exactly like a figure that is not. `note` says so on the page, so the
 * absent grand total reads as a decision rather than an omission.
 */
export interface ExportSummary {
  /**
   * `material`: the net quantity per material, specification and unit -
   * received, returned, net (B09). Only the receipts export reads it.
   */
  /**
   * `material_cumulative`: the material quantity report's closing
   * 「累计总数量」 - per material, specification and unit: the period, the
   * running total from the first delivery, and the deliveries (E5).
   */
  /**
   * `material_unit` (JB232, 客户 11-20 事项 4): a material list's totals per
   * material + specification + unit - 材料 / 规格 / 单位 / 累计数量 / 笔数.
   * Only identical name, specification and unit add up. `unit` alone is for
   * equipment and waste, which are not materials; a material list's server
   * never answers it.
   */
  /**
   * `material_cost` (JB256, 客户 11-24b 事项 3): 材料成本报表's closing block -
   * per material + specification + unit its 累计数量, 收货次数 and 金额, then
   * one 总金额 line; the page's 「按材料统计成本」 and 「采购成本」.
   */
  groupBy: "unit" | "material" | "material_cumulative" | "material_unit" | "material_cost";
  /** `material_cost`: the 金额 heading and the 总金额 line's words. */
  amountLabel?: string;
  totalLabel?: string;
  /** `material_unit`: the words of an empty specification and an empty unit. */
  noSpecLabel?: string;
  noUnitLabel?: string;
  title: string;
  unitLabel: string;
  quantityLabel: string;
  /** Opt-in second figure. Waste needs it for ESG base data (D-219). */
  countLabel?: string;
  note?: string;
  materialLabel?: string;
  specificationLabel?: string;
  receivedLabel?: string;
  returnedLabel?: string;
  netLabel?: string;
  cumulativeLabel?: string;
}

export interface ExportRequest {
  format: ExportFormat;
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  emptyLabel?: string;
  summary?: ExportSummary;
  /** The list query on screen, so the file matches what was being looked at. */
  query: ListQuery;
  /**
   * A report page's PDF (JB48): the table becomes the contents, and each
   * record's complete evidence pages follow it. Ignored for a spreadsheet.
   */
  completeEvidence?: boolean;
  /** The report page, for a background report's 「重新导出」 (JB48). */
  returnTo?: string;
  /**
   * The report centre's report this export is (JB178): 材料数量报表 /
   * 材料成本报表 are kept in 「报表导出历史」 by the server. Left out, the
   * file is the module's plain list export.
   */
  reportType?: "material_quantity" | "material_cost";
  /**
   * 「不包含照片」 (JB256): `false` leaves every photograph out - no photo under
   * a row, no evidence pages. Left out, the file is as it always was.
   */
  includePhotos?: boolean;
}

/**
 * The request body every export sends. Exported so each module's export uses
 * this one function.
 *
 * It used to be private to this file, and the equipment and waste exports each
 * built their own body - without `summary`. Their screens assembled the
 * per-unit totals Lucas asked for (「每个单位不一样所以要在 pdf 里面写清楚对应
 * 单位的累计数量」) and the request threw them away, so the totals printed on
 * receipts only. A copy of a body is a copy that forgets a field.
 */
export function exportBody(request: ExportRequest) {
  return {
    format: request.format,
    title: request.title,
    subtitle: request.subtitle ?? "",
    empty_label: request.emptyLabel ?? "",
    columns: request.columns,
    ...(request.completeEvidence ? { complete_evidence: true } : {}),
    ...(request.returnTo ? { return_to: request.returnTo } : {}),
    ...(request.reportType ? { report_type: request.reportType } : {}),
    ...(request.includePhotos === false ? { include_photos: false } : {}),
    ...(request.summary
      ? {
          summary: {
            group_by: request.summary.groupBy,
            title: request.summary.title,
            unit_label: request.summary.unitLabel,
            quantity_label: request.summary.quantityLabel,
            ...(request.summary.countLabel
              ? { count_label: request.summary.countLabel }
              : {}),
            ...(request.summary.note ? { note: request.summary.note } : {}),
            ...(request.summary.groupBy === "material"
              ? {
                  material_label: request.summary.materialLabel ?? "",
                  specification_label: request.summary.specificationLabel ?? "",
                  received_label: request.summary.receivedLabel ?? "",
                  returned_label: request.summary.returnedLabel ?? "",
                  net_label: request.summary.netLabel ?? "",
                }
              : {}),
            ...(request.summary.groupBy === "material_cumulative"
              ? {
                  material_label: request.summary.materialLabel ?? "",
                  specification_label: request.summary.specificationLabel ?? "",
                  cumulative_label: request.summary.cumulativeLabel ?? "",
                }
              : {}),
            ...(request.summary.groupBy === "material_cost"
              ? {
                  material_label: request.summary.materialLabel ?? "",
                  specification_label: request.summary.specificationLabel ?? "",
                  amount_label: request.summary.amountLabel ?? "",
                  total_label: request.summary.totalLabel ?? "",
                }
              : {}),
            ...(request.summary.groupBy === "material_unit"
              ? {
                  material_label: request.summary.materialLabel ?? "",
                  specification_label: request.summary.specificationLabel ?? "",
                  no_spec_label: request.summary.noSpecLabel ?? "",
                  no_unit_label: request.summary.noUnitLabel ?? "",
                }
              : {}),
          },
        }
      : {}),
  };
}

/**
 * The totals block every material list prints under its rows (JB232): per
 * material + specification + unit, worded from `exportTotals`. One place, so
 * 材料退场, 材料出场 and the receipts' other tabs say the same thing.
 * `t` is the root translator; `unitLabel` the list's own 单位 heading.
 */
export function materialUnitSummary(
  t: (key: string) => string,
  unitLabel: string,
): ExportSummary {
  return {
    groupBy: "material_unit",
    title: t("exportTotals.materialTitle"),
    materialLabel: t("exportTotals.material"),
    specificationLabel: t("exportTotals.specification"),
    unitLabel,
    quantityLabel: t("exportTotals.quantity"),
    countLabel: t("exportTotals.records"),
    noSpecLabel: t("exportTotals.noSpec"),
    noUnitLabel: t("exportTotals.noUnit"),
    note: t("exportTotals.materialNote"),
  };
}

/** Page and page size are meaningless in an export: the file is the whole set. */
export function exportQuery({ query }: ExportRequest): ListQuery {
  const { page, page_size, ...rest } = query;
  void page;
  void page_size;
  return rest;
}

export function getProjects(query: ListQuery): Promise<Paginated<Project>> {
  return api.list<Project>("/api/projects/get_projects/", query);
}

export function getProject(id: string): Promise<Project> {
  return api.get<Project>(`/api/projects/${id}/get_project/`);
}

export function getProjectStatistics(
  id: string,
  period: ProjectStatisticsPeriod,
): Promise<ProjectStatistics> {
  return api.get<ProjectStatistics>(`/api/projects/${id}/get_statistics/`, {
    period,
  });
}

/** The plan's project allowance, and the radius a new project starts at (JB100). */
export function getProjectQuota(): Promise<ProjectQuota> {
  return api.get<ProjectQuota>("/api/projects/get_project_quota/");
}

export async function createProject(payload: ProjectPayload): Promise<Project> {
  const project = await api.post<Project>(
    "/api/projects/create_project/",
    payload,
  );
  toastSuccess("projects.toast.created");
  return project;
}

export async function updateProject(
  id: string,
  payload: Partial<ProjectPayload>,
): Promise<Project> {
  const project = await api.patch<Project>(
    `/api/projects/${id}/update_project/`,
    payload,
  );
  toastSuccess("projects.toast.updated");
  return project;
}

export async function suspendProject(id: string): Promise<Project> {
  const project = await api.delete<Project>(`/api/projects/${id}/delete_project/`);
  toastSuccess("projects.toast.suspended");
  return project;
}

export function getProjectAssignments(
  id: string,
): Promise<{ results: ProjectAssignment[]; count: number }> {
  return api.get<{ results: ProjectAssignment[]; count: number }>(
    `/api/projects/${id}/get_assignments/`,
  );
}

export async function archiveProject(id: string): Promise<Project> {
  const project = await api.post<Project>(
    `/api/projects/${id}/archive_project/`,
    { confirm: true },
  );
  toastSuccess("projects.toast.archived");
  return project;
}

export function getProjectQr(id: string): Promise<QRCodeIssue | null> {
  return api.get<QRCodeIssue | null>(`/api/projects/${id}/get_project_qr/`);
}

export async function setProjectQrStatus(
  id: string,
  status: "ACTIVE" | "DISABLED",
  note = "",
): Promise<QRCodeIssue> {
  const code = await api.post<QRCodeIssue>(
    `/api/projects/${id}/set_project_qr_status/`,
    { status, note },
  );
  toastSuccess("projects.toast.qrStatusUpdated");
  return code;
}

export async function regenerateProjectQr(
  id: string,
  note: string,
): Promise<QRCodeIssue> {
  const code = await api.post<QRCodeIssue>(
    `/api/projects/${id}/regenerate_project_qr/`,
    { confirm: true, note },
  );
  toastSuccess("projects.toast.qrRegenerated");
  return code;
}

export function exportProjects(request: ExportRequest): Promise<void> {
  return download("/api/projects/export_projects/", {
    method: "POST",
    body: exportBody(request),
    query: exportQuery(request),
    fallbackFilename: `projects.${request.format}`,
  });
}

/** The company's office people 「项目经理」 offers (JB109). */
export function getProjectManagerChoices(): Promise<ProjectManagerChoice[]> {
  return api.get<ProjectManagerChoice[]>("/api/projects/get_manager_choices/");
}

/**
 * A person 添加人员 offers. `on_other_project`: a phone account still on
 * another open project - shown, but it cannot be added until the old project
 * lets it go (JB148, one project at a time).
 */
export interface AssignableUser extends UserRow {
  on_other_project?: boolean;
}

export function getAssignableProjectUsers(
  id: string,
): Promise<Paginated<AssignableUser>> {
  return api.list<AssignableUser>(
    `/api/projects/${id}/get_assignable_users/`,
    { page_size: 100, sort_by: "full_name" },
  );
}

export async function assignUserToProject(
  id: string,
  userId: string,
): Promise<ProjectAssignment> {
  const assignment = await api.post<ProjectAssignment>(
    `/api/projects/${id}/assign_user/`,
    { user: userId },
  );
  toastSuccess("projects.toast.assigned");
  return assignment;
}

export async function unassignUserFromProject(
  id: string,
  userId: string,
): Promise<void> {
  await api.post(`/api/projects/${id}/unassign_user/`, { user: userId });
  toastSuccess("projects.toast.unassigned");
}

export function getSuppliers(query: ListQuery): Promise<Paginated<Supplier>> {
  return api.list<Supplier>("/api/suppliers/get_suppliers/", query);
}

export function getSupplier(id: string): Promise<Supplier> {
  return api.get<Supplier>(`/api/suppliers/${id}/get_supplier/`);
}

export async function createSupplier(
  payload: SupplierPayload,
): Promise<Supplier> {
  const supplier = await api.post<Supplier>(
    "/api/suppliers/create_supplier/",
    payload,
  );
  toastSuccess("suppliers.toast.created");
  return supplier;
}

export async function updateSupplier(
  id: string,
  payload: Partial<SupplierPayload>,
): Promise<Supplier> {
  const supplier = await api.patch<Supplier>(
    `/api/suppliers/${id}/update_supplier/`,
    payload,
  );
  toastSuccess("suppliers.toast.updated");
  return supplier;
}

export async function deleteSupplier(id: string): Promise<void> {
  await api.delete(`/api/suppliers/${id}/delete_supplier/`);
  toastSuccess("suppliers.toast.removed");
}

export function getQRCodes(query: ListQuery): Promise<Paginated<SupplierQRCode>> {
  return api.list<SupplierQRCode>("/api/supplier-qr-codes/get_qr_codes/", query);
}

export function getDeliveryNotes(query: ListQuery = {}): Promise<Paginated<DeliveryNote>> {
  return api.list<DeliveryNote>("/api/delivery-notes/get_notes/", query);
}

export function getDeliveryNote(id: string): Promise<DeliveryNote> {
  return api.get<DeliveryNote>(`/api/delivery-notes/${id}/get_note/`);
}

export async function issueDeliveryNote(payload: {
  project: string;
  supplier: string;
  vehicle_plate: string;
  driver_name: string;
  material_name: string;
  expected_quantity: string;
  unit: string;
  expected_delivery_at: string;
  notes?: string;
  category?: string;
}): Promise<DeliveryNote> {
  const note = await api.post<DeliveryNote>("/api/delivery-notes/issue_note/", payload, { silent: true });
  toastSuccess("qrCodes.toast.created");
  return note;
}

export async function closeDeliveryNote(id: string): Promise<DeliveryNote> {
  const note = await api.post<DeliveryNote>(`/api/delivery-notes/${id}/close_note/`, {});
  toastSuccess("qrCodes.toast.closed");
  return note;
}

export async function cancelDeliveryNote(id: string, reason: string): Promise<DeliveryNote> {
  return api.post<DeliveryNote>(`/api/delivery-notes/${id}/cancel_note/`, { reason });
}

export async function voidDeliveryNote(id: string, reason: string): Promise<DeliveryNote> {
  return api.post<DeliveryNote>(`/api/delivery-notes/${id}/void_note/`, { reason });
}

export function getPublicDeliveryNote(token: string): Promise<DeliveryNotePublic> {
  return api.get<DeliveryNotePublic>(`/api/delivery-note-task/${encodeURIComponent(token)}/`, undefined, { auth: false, silent: true });
}

export function recordPublicDeliveryArrival(token: string, location: { latitude: string; longitude: string; location_accuracy_m?: string }): Promise<DeliveryNotePublic> {
  return api.post<DeliveryNotePublic>(`/api/delivery-note-task/${encodeURIComponent(token)}/`, { operation: "arrive", ...location }, { auth: false, silent: true });
}

export async function uploadPublicDeliveryEvidence(token: string, payload: { kind: string; image: File; latitude: string; longitude: string; device_id?: string; client_event_id: string; caption?: string }): Promise<DeliveryNotePublic> {
  const data = new FormData();
  data.append("operation", "add_evidence");
  for (const [key, value] of Object.entries(payload)) {
    if (key === "image" || value === undefined || value === "") continue;
    data.append(key, String(value));
  }
  data.append("image", payload.image);
  return api.post<DeliveryNotePublic>(`/api/delivery-note-task/${encodeURIComponent(token)}/`, data, { auth: false, silent: true });
}

export async function completePublicDeliveryNote(token: string, payload: {
  decision: "RECEIVED" | "REJECTED";
  actual_quantity: string;
  receiver_name: string;
  receiver_signature: File;
  rejection_reason?: string;
  note?: string;
  latitude: string;
  longitude: string;
  location_accuracy_m?: string;
}): Promise<DeliveryNotePublic> {
  const data = new FormData();
  data.append("operation", "complete");
  for (const [key, value] of Object.entries(payload)) {
    if (key === "receiver_signature" || value === undefined || value === "") continue;
    data.append(key, String(value));
  }
  data.append("receiver_signature", payload.receiver_signature);
  return api.post<DeliveryNotePublic>(`/api/delivery-note-task/${encodeURIComponent(token)}/`, data, { auth: false, silent: true });
}

export async function createQRCode(payload: {
  project: string;
  supplier: string;
}): Promise<SupplierQRCode> {
  const code = await api.post<SupplierQRCode>(
    "/api/supplier-qr-codes/create_qr_code/",
    payload,
  );
  toastSuccess("qrCodes.toast.created");
  return code;
}

/**
 * Stop a printed docket working.
 *
 * Revoked, not deleted: receipts already taken against it keep their
 * reference, so an auditor can still see which docket produced which delivery.
 */
export async function revokeQRCode(id: string, reason: string): Promise<void> {
  await api.post(`/api/supplier-qr-codes/${id}/revoke_qr_code/`, { reason });
  toastSuccess("qrCodes.toast.revoked");
}

export function scanQRCode(token: string): Promise<SupplierQRCode> {
  return api.post<SupplierQRCode>("/api/supplier-qr-codes/scan_qr_code/", {
    token,
  });
}

/**
 * Resolve a supplier's own printed QR code.
 *
 * Two different codes get printed on a site. A *docket* names one delivery and
 * carries the project and the supplier with it; a *supplier* code is the
 * company's own card and names only the supplier. The scanner understood the
 * first and answered "not recognised" to the second, which reads as a broken
 * code rather than the wrong lookup (F-101).
 */
export function scanSupplierQr(token: string, project?: string): Promise<Supplier> {
  // With the project the scan is on: a supplier not on its 「可用供应商」 is
  // refused there and then (JB115).
  return api.post<Supplier>(
    "/api/suppliers/scan_supplier_qr/",
    project ? { token, project } : { token },
    { silent: true },
  );
}

// -- 每个项目的「可用供应商」 (JB115, 客户 11-06 第二轮事项 2 第 2 点) ------------

export interface ProjectSupplierRow {
  id: string;
  project: string;
  project_code: string;
  project_name: string;
  supplier: string;
  supplier_code: string;
  supplier_name: string;
  company_types: string[];
  is_active: boolean;
  added_at: string;
  added_by_name: string;
}

/** A project's suppliers, or (``supplier``) the projects a supplier is on. */
export function getProjectSuppliers(
  query: { project: string } | { supplier: string },
): Promise<{ results: ProjectSupplierRow[]; count: number }> {
  return api.get("/api/project-suppliers/get_project_suppliers/", query);
}

/** 从总部名单选: put suppliers from head office's list on a project. */
export async function addProjectSuppliers(project: string, suppliers: string[]): Promise<void> {
  await api.post("/api/project-suppliers/add_suppliers/", { project, suppliers });
  toastSuccess("projectSuppliers.toast.added");
}

export async function removeProjectSupplier(id: string): Promise<void> {
  await api.post(`/api/project-suppliers/${id}/remove_supplier/`, {});
  toastSuccess("projectSuppliers.toast.removed");
}

export function getReceipts(
  query: ListQuery,
): Promise<Paginated<MaterialReceipt>> {
  return api.list<MaterialReceipt>("/api/receipts/get_receipts/", query);
}

/**
 * One delivery or return behind a net line (2026-10 C11): the paper it came
 * or went with, and who brought it.
 */
export interface MaterialNetTotalItem {
  kind: "DELIVERY" | "RETURN" | "RETURN_RECEIPT" | "REJECTED";
  id: string;
  reference: string;
  date: string;
  quantity: string;
  unit: string;
  delivery_note_no: string;
  vehicle_plate: string;
  supplier_name: string;
  manufacturer_name: string;
  return_note_no: string;
}

/** One line of 材料管理's totals (B09, C11). Quantities arrive as strings. */
export interface MaterialNetTotalRow {
  project: string;
  project_name: string;
  /** Grouped by supplier since 2026-10 C11; empty when none was named. */
  supplier: string;
  supplier_name: string;
  /**
   * The supplier's finished returns not yet checked, all time (C10's badge
   * count, audit #23; JB188: only the unchecked ones).
   */
  supplier_return_count?: number;
  material_name: string;
  material_specification: string;
  /** 「未填规格」 (J39): no specification on a material that has them. */
  needs_spec?: boolean;
  unit: string;
  received: string;
  rejected: string;
  returned: string;
  net: string;
  deliveries: number;
  /** The returns behind `returned` (2026-10-09). */
  return_count?: number;
  /**
   * Of them, the ones not yet checked (JB188, Lucas 11-13 决定 1): the yellow
   * 「有退货资料」 on the line when above 0. The quantities count them all.
   */
  unchecked_return_count?: number;
  items?: MaterialNetTotalItem[];
}

/**
 * One row of a net line's drill-down (2026-10-09): the delivery or return
 * with its photograph (E3) and, for a return, its whole 材料出场 record -
 * reason, Return Note, approval, photographs and signatures.
 */
export interface MaterialNetBreakdownItem extends MaterialNetTotalItem {
  project_name: string;
  cover_photo_url?: string | null;
  photo_count?: number;
  /** A return's own record; absent for a return typed 退场 before 10-02. */
  outgoing?: MaterialOutgoing | null;
}

/**
 * What one 累计净数量 line is made of. The server finds the line among the
 * totals' own lines, with the same filters, so `deliveries` add up to
 * `received` and `returns` to `returned`; `rejected` never counted.
 */
export interface MaterialNetBreakdown {
  line: Omit<MaterialNetTotalRow, "items"> | null;
  deliveries: MaterialNetBreakdownItem[];
  rejected: MaterialNetBreakdownItem[];
  returns: MaterialNetBreakdownItem[];
}

/** The key of one 累计净数量 line, as `get_net_breakdown` names it. */
export function netLineKey(row: MaterialNetTotalRow): Record<string, string> {
  return {
    line_project: row.project,
    line_supplier: row.supplier,
    line_material_name: row.material_name,
    line_material_specification: row.material_specification ?? "",
    line_unit: row.unit,
  };
}

/** The records behind one 累计净数量 line (2026-10-09), under the page's filters. */
export function getReceiptNetBreakdown(
  query: Record<string, string>,
  row: MaterialNetTotalRow,
): Promise<MaterialNetBreakdown> {
  return api.get<MaterialNetBreakdown>("/api/receipts/get_net_breakdown/", {
    ...query,
    ...netLineKey(row),
  });
}

/**
 * 累计净数量 as PDF or spreadsheet (2026-10 C11): the server reads the same
 * lines the screen shows, with the same filters, so the file and the screen
 * never disagree.
 */
export function exportReceiptNetTotals(request: ExportRequest): Promise<void> {
  return download("/api/receipts/export_net_totals/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `net-totals.${request.format}`,
  });
}

/**
 * Every finished return to one supplier (2026-10 C10): what the
 * 「有退场资料」 badge opens.
 */
export function getSupplierReturns(
  id: string,
  filters: { project?: string; date_from?: string; date_to?: string } = {},
): Promise<{
  supplier: string;
  supplier_name: string;
  count: number;
  /** All that match; the list stops at `limit` (audit #24). */
  total?: number;
  limit?: number;
  truncated?: boolean;
  results: MaterialOutgoing[];
}> {
  const query = Object.fromEntries(
    Object.entries(filters).filter(([, value]) => Boolean(value)),
  );
  return api.get(`/api/suppliers/${id}/returns/`, query);
}

/** Net per project, material, specification and unit (B09). */
export function getReceiptNetTotals(
  query: ListQuery,
): Promise<{ results: MaterialNetTotalRow[] }> {
  return api.get<{ results: MaterialNetTotalRow[] }>(
    "/api/receipts/get_net_totals/",
    query,
  );
}


export function getReceipt(id: string): Promise<MaterialReceiptDetail> {
  return api.get<MaterialReceiptDetail>(`/api/receipts/${id}/get_receipt/`);
}

/** 「顾问审批记录」 of a delivery (JB270): read from 关联现场证据, never linked by hand. */
export async function getReceiptConsultantApprovals(id: string): Promise<ReceiptConsultantApproval[]> {
  const data = await api.get<{ results: ReceiptConsultantApproval[] }>(
    `/api/receipts/${id}/consultant_approvals/`,
  );
  return data.results;
}

/**
 * File a delivery.
 *
 * The payload deliberately carries no timestamp or operator. The backend
 * stamps both, so a device cannot file yesterday's delivery as today's.
 */
export async function createReceipt(
  payload: MaterialReceiptPayload,
): Promise<MaterialReceiptDetail> {
  const receipt = await api.post<MaterialReceiptDetail>(
    "/api/receipts/create_receipt/",
    payload,
  );
  toastSuccess("receipts.toast.created");
  return receipt;
}

export async function regenerateSupplierQr(id: string): Promise<Supplier> {
  const supplier = await api.post<Supplier>(
    `/api/suppliers/${id}/regenerate_supplier_qr/`,
    {},
  );
  toastSuccess("suppliers.toast.qrRegenerated");
  return supplier;
}

export async function setSupplierQrStatus(
  id: string,
  isActive: boolean,
): Promise<Supplier> {
  const supplier = await api.post<Supplier>(
    `/api/suppliers/${id}/set_supplier_qr_status/`,
    { is_active: isActive },
  );
  toastSuccess(isActive ? "suppliers.toast.qrEnabled" : "suppliers.toast.qrDisabled");
  return supplier;
}

export function exportSuppliers(request: ExportRequest): Promise<void> {
  return download("/api/suppliers/export_suppliers/", {
    method: "POST",
    body: exportBody(request),
    query: exportQuery(request),
    fallbackFilename: `suppliers.${request.format}`,
  });
}

export function readDeliveryNote(
  project: string,
  image: File,
  signal?: AbortSignal,
): Promise<DeliveryNoteOCRResult> {
  const data = new FormData();
  data.append("project", project);
  data.append("image", image);
  return api.post<DeliveryNoteOCRResult>(
    "/api/receipts/ocr_delivery_note/",
    data,
    { silent: true, signal },
  );
}

export async function createReceiptWithEvidence(payload: {
  receipt: MaterialReceiptPayload;
  signature?: File;
  supplierSignature?: File;
  deliveryNotePhoto?: File;
  sitePhotos: File[];
  deviceId: string;
  /** JB334 「进场时取样」: filed with the delivery, in the same request. */
  samples?: DeliverySampleDraft[];
}): Promise<MaterialReceiptDetail> {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload.receipt)) {
    if (value !== undefined && value !== null && value !== "") {
      data.append(key, String(value));
    }
  }
  if (payload.signature) data.append("signature", payload.signature);
  if (payload.supplierSignature) data.append("supplier_signature", payload.supplierSignature);
  const photos = [
    ...payload.sitePhotos.map((file, index) => ({
      file,
      kind: index === 0 ? "VEHICLE" : index === 1 ? "UNLOADING" : "OTHER",
      caption:
        index === 0
          ? "Arriving vehicle"
          : index === 1
            ? "Unloading process"
            : index === 2
              ? "Empty vehicle after unloading"
              : "Other site photo",
    })),
    ...(payload.deliveryNotePhoto
      ? [{
          file: payload.deliveryNotePhoto,
          kind: "DELIVERY_NOTE",
          caption: "Delivery Order",
        }]
      : []),
  ];
  for (const [index, photo] of photos.entries()) {
    data.append("photos", photo.file);
    data.append(`photo_kind_${index}`, photo.kind);
    data.append(`photo_caption_${index}`, photo.caption);
  }
  data.append("device_id", payload.deviceId);
  appendDeliverySamples(data, payload.samples);

  const receipt = await api.post<MaterialReceiptDetail>(
    "/api/receipts/create_receipt/",
    data,
    { silent: true },
  );

  toastSuccess("receipts.toast.created");
  return receipt;
}

/**
 * Correct a filed receipt.
 *
 * This posts a correction rather than an edit, and the difference is the whole
 * point: the original stays readable and the new record points back at it, so
 * a dispute can see both the figure that was filed and the figure that
 * replaced it. `update_receipt` and `delete_receipt` exist only to refuse -
 * this screen used to call them, so every correction failed with a 409 after
 * the form had been filled in (F-129).
 */
export async function correctReceipt(
  id: string,
  payload: Partial<MaterialReceiptPayload> & { reason: string },
): Promise<MaterialReceiptDetail> {
  const receipt = await api.post<MaterialReceiptDetail>(
    `/api/receipts/${id}/correct_receipt/`,
    payload,
  );
  toastSuccess("receipts.toast.corrected");
  return receipt;
}

/**
 * 「+ 增加材料」 (J35): the delivery's materials, saved as a whole - a line with
 * its id is that line, one without is new, a stored line left out is removed.
 * A specification or unit alone needs no PIN; anything else is signed (the
 * sign-off dialog opens on the server's request) and kept in the history.
 */
export async function saveReceiptLines(
  id: string,
  payload: { lines: unknown[]; reason: string; client_event_id?: string },
): Promise<MaterialReceiptDetail> {
  const receipt = await api.post<MaterialReceiptDetail>(`/api/receipts/${id}/save_receipt_lines/`, payload);
  toastSuccess("receipts.toast.corrected");
  return receipt;
}

/**
 * Everything this person has submitted, across all five modules.
 *
 * One call rather than five, because the worker's question is not "what did I
 * send through the receipts module" - it is "is my work recorded". Splitting
 * the answer across screens is how the same delivery gets photographed twice
 * (F-228).
 */
export function getMySubmissions(before?: string | null): Promise<MySubmissionsPage> {
  // `before`: the `next_before` of the page already shown - the next page
  // of older rows (client 2026-10-09 五.2). Without it, the newest page.
  return api.get<MySubmissionsPage>(
    "/api/my-submissions/get_my_submissions/",
    before ? { before } : undefined,
  );
}

/**
 * One history row, opened (T-210).
 *
 * One endpoint for all six kinds rather than six module endpoints: those
 * answer to the office's permissions, and a phone calling a different one per
 * kind is six chances to answer 403 to the person who typed the record. The
 * server scopes this by the same "rows I submitted" predicate the list uses,
 * so a row the list showed is a row this can open, and nothing else.
 */
export function getSubmissionDetail(
  kind: MySubmissionRow["kind"],
  id: string,
): Promise<MySubmissionDetail> {
  return api.get<MySubmissionDetail>(
    "/api/my-submissions/get_submission_detail/",
    { kind, id },
  );
}

/**
 * Accept or reject a delivery after somebody has looked at it.
 *
 * The endpoint has existed since T-188 with nothing calling it, which made the
 * home page's 待验收／不合格 card structurally unable to show anything but
 * PENDING - a number that cannot change is not a number.
 *
 * Rejecting requires a reason, and the server refuses without one: "rejected"
 * with no reason tells the next person on site nothing they can act on.
 *
 * Nothing here touches money. A rejected delivery is flagged and counted, but
 * `document_amount` and the payment state are left alone, because an action
 * that changes what is owed should be one a person pressed on purpose (U-028).
 */
export async function reviewReceipt(
  id: string,
  payload: { decision: "ACCEPTED" | "REJECTED"; rejection_reason?: string },
): Promise<MaterialReceiptDetail> {
  /*
   * `acceptance_status` is the key the server reads, and it is not the key
   * this function is given (F-382).
   *
   * The body used to be sent through unchanged, so every press of 验收通过 or
   * 判为不合格 reached `review_receipt` with no `acceptance_status` at all and
   * came back 400 - "Say whether the delivery is accepted or rejected" - with
   * the record still PENDING. Both buttons had been dead since the screen
   * shipped. Neither side's tests could see it: the Django tests build the
   * body themselves from the server's own contract, and nothing on this side
   * looked at the request at all.
   *
   * The server's name wins (D-175): it matches the column it writes, the
   * audit trail and a dozen existing tests, and it is already deployed. The
   * argument stays `decision` because that is what it means to the caller and
   * because the toast below reads it.
   */
  const receipt = await api.post<MaterialReceiptDetail>(
    `/api/receipts/${id}/review_receipt/`,
    {
      acceptance_status: payload.decision,
      rejection_reason: payload.rejection_reason ?? "",
    },
  );
  toastSuccess(
    payload.decision === "ACCEPTED"
      ? "receipts.toast.accepted"
      : "receipts.toast.rejected",
  );
  return receipt;
}

/**
 * Move a filed delivery into a different material column, or out of one.
 *
 * Not a correction and not an edit. The receipt is evidence that material
 * arrived - the photographs, the quantity, the signature, the time and the
 * place - and none of that changes here. The column is the contractor's own
 * filing scheme, decided afterwards and often by somebody else, which is why
 * this endpoint exists alongside an `update_receipt` that refuses everything.
 *
 * Pass `category: null` to take a delivery back out of a column. That is an
 * honest answer when nobody yet knows where it belongs, and better than
 * parking it in an arbitrary column somebody later pays against.
 *
 * The endpoint has existed since T-156 with nothing calling it: the material
 * columns screen was read-only, so a delivery filed in the wrong column still
 * could not be moved from anywhere in the product (T-162).
 */
export async function refileReceipt(
  id: string,
  payload: { category: string | null; reason?: string },
): Promise<MaterialReceiptDetail> {
  const receipt = await api.post<MaterialReceiptDetail>(
    `/api/receipts/${id}/refile_receipt/`,
    payload,
  );
  toastSuccess("materialColumns.toast.refiled");
  return receipt;
}

/**
 * Attach one photograph to a receipt that has already been filed.
 *
 * One at a time on purpose: a site on a weak signal gets the receipt in
 * immediately and the photos as they can, rather than one large upload that
 * fails as a whole. The backend falls back to the receipt's own GPS fix when
 * the browser will not give one, and refuses the photo if neither has a
 * location - evidence with no place attached is not evidence.
 */
export async function addReceiptPhoto(
  id: string,
  payload: {
    image: File;
    kind: PhotoKind;
    caption?: string;
    latitude?: string;
    longitude?: string;
  },
): Promise<ReceiptPhoto> {
  const data = new FormData();
  data.append("image", payload.image);
  data.append("kind", payload.kind);
  if (payload.caption) data.append("caption", payload.caption);
  if (payload.latitude && payload.longitude) {
    data.append("latitude", payload.latitude);
    data.append("longitude", payload.longitude);
  }
  const photo = await api.post<ReceiptPhoto>(
    `/api/receipts/${id}/add_photo/`,
    data,
  );
  toastSuccess("receipts.toast.photoAdded");
  return photo;
}

/**
 * Attach a photograph to a dispatch after it was raised.
 *
 * The load is photographed at the gate, and the gate is not always where the
 * dispatch was created - a plate shot taken two minutes later had nowhere to
 * go, because the endpoint has always existed and no screen offered it
 * (F-101).
 */
export async function addDispatchPhoto(
  id: string,
  payload: { image: File; kind: DispatchPhotoKind; caption?: string },
): Promise<DispatchPhoto> {
  const data = new FormData();
  data.append("image", payload.image);
  data.append("kind", payload.kind);
  if (payload.caption) data.append("caption", payload.caption);
  const photo = await api.post<DispatchPhoto>(
    `/api/dispatches/${id}/add_photo/`,
    data,
  );
  toastSuccess("dispatches.toast.photoAdded");
  return photo;
}

export function getReceiptSummary(query: ListQuery): Promise<ReceiptSummary> {
  return api.get<ReceiptSummary>("/api/receipts/get_summary/", query);
}

export function exportReceipts(request: ExportRequest): Promise<void> {
  return download("/api/receipts/export_receipts/", {
    method: "POST",
    body: exportBody(request),
    query: exportQuery(request),
    fallbackFilename: `receipts.${request.format}`,
  });
}

export function getDispatches(
  query: ListQuery,
): Promise<Paginated<WasteDispatch>> {
  return api.list<WasteDispatch>("/api/dispatches/get_dispatches/", query);
}

export function getDispatch(id: string): Promise<WasteDispatchDetail> {
  return api.get<WasteDispatchDetail>(`/api/dispatches/${id}/get_dispatch/`);
}

/** Record that the lorry has left. The time is the server's, not the device's. */
export async function releaseDispatch(
  id: string,
  payload: { released_by_name: string },
): Promise<WasteDispatchDetail> {
  const dispatch = await api.post<WasteDispatchDetail>(
    `/api/dispatches/${id}/release_dispatch/`,
    payload,
  );
  toastSuccess("dispatches.toast.released");
  return dispatch;
}

export async function cancelDispatch(
  id: string,
  reason: string,
): Promise<WasteDispatchDetail> {
  const dispatch = await api.post<WasteDispatchDetail>(
    `/api/dispatches/${id}/cancel_dispatch/`,
    { reason },
  );
  toastSuccess("dispatches.toast.cancelled");
  return dispatch;
}

export function getDispatchSummary(query: ListQuery): Promise<DispatchSummary> {
  return api.get<DispatchSummary>("/api/dispatches/get_summary/", query);
}

export function exportDispatches(request: ExportRequest): Promise<void> {
  return download("/api/dispatches/export_dispatches/", {
    method: "POST",
    body: exportBody(request),
    query: exportQuery(request),
    fallbackFilename: `dispatches.${request.format}`,
  });
}

/** One 累计 line's records as a file (H16): the rows its breakdown shows. */
export function exportReceiptNetBreakdown(
  request: ExportRequest,
  row: MaterialNetTotalRow,
): Promise<void> {
  return download("/api/receipts/export_net_breakdown/", {
    method: "POST",
    query: { ...exportQuery(request), ...netLineKey(row) },
    body: exportBody(request),
    fallbackFilename: `net-breakdown.${request.format}`,
  });
}

/** A project's 「项目权限」 page (JB131). */
export interface ProjectPermissionsState {
  /** 项目权限: on for everybody unless switched off for one person (JB139). */
  project_codes: string[];
  /** 总部 B: head office switches them on for one person. */
  grantable: string[];
  /** What the reader may switch: project permissions, and B for head office. */
  options: string[];
  can_grant: boolean;
  can_edit: boolean;
  /**
   * JB219 audit F1: options the reader does not hold himself - he may switch
   * them off, never on (「A组及B组权限由公司管理员自行勾选及分配」). Missing
   * from an older backend.
   */
  cannot_turn_on?: string[];
  /**
   * Everyone on the project's back-office team (JB147, 客户 11-10 事项 3) -
   * the same people as 「项目人员名单」 but the phone. `kind`: a project user
   * switched here, or a head-office (总部) account whose permissions are set in
   * 「用户管理」 and only shown here. `editable`: switched on this page.
   */
  members: {
    id: string;
    full_name: string;
    role_name: string;
    role_code?: string;
    kind: "project" | "head_office";
    status: "ACTIVE" | "INVITED" | "SUSPENDED";
    editable: boolean;
    on: string[];
  }[];
}

export function getProjectPermissions(id: string): Promise<ProjectPermissionsState> {
  return api.get<ProjectPermissionsState>(`/api/projects/${id}/get_project_permissions/`);
}

/** Switches one person's permissions on the project's page (`member` + `on`, JB139). */
export async function setProjectPermissions(
  id: string,
  body: { member: string; on: string[] },
): Promise<ProjectPermissionsState> {
  const state = await api.post<ProjectPermissionsState>(
    `/api/projects/${id}/set_project_permissions/`,
    body,
  );
  toastSuccess("projects.permissions.saved");
  return state;
}
