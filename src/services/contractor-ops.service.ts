import { appendPhotoTimes } from "@/lib/photo-meta";
import type { DeliveryNoteOCRResult } from "@/interfaces/contractor";
import { ApiError, type ListQuery, type Paginated } from "@/interfaces/api";
import type { MaterialPriceChange } from "@/interfaces/material-price";
import {
  exportBody,
  exportQuery,
  type ExportRequest,
} from "@/services/contractor.service";
import type {
  ArchiveOutgoingKind,
  ArchiveQueueDetail,
  ArchiveQueuePage,
  ArchiveQueueRow,
  PackageClaimScope,
  CategoryGroup,
  CompanyCategoriesAdded,
  CompanyCategory,
  CompanyCategoryKind,
  CompanyMaterialPayload,
  ArchiveRecordKind,
  CategoryRecordKind,
  CategoryRecordPage,
  CategoryRecordStage,
  CategorySummary,
  ConstructionPhase,
  DisposalEvidence,
  DisposalEvidenceKind,
  DisposalRequest,
  DisposalAnomalyKind,
  DisposalSiteEvidenceKind,
  DisposalTotals,
  ExternalDisposalTask,
  EquipmentMovement,
  EquipmentSummary,
  EquipmentSupplierCounts,
  EquipmentName,
  EquipmentPayload,
  FieldTask,
  FieldTaskPayload,
  MaterialIssueListRow,
  MaterialIssueOptions,
  MaterialIssueStatement,
  MaterialIssueTotals,
  MaterialOutgoing,
  MaterialOutgoingKind,
  MyTaskRow,
  PersonOption,
  ProjectCategory,
  ProjectCategoryPayload,
  ProjectResponsibility,
  SiteEquipment,
  SiteProgressRecord,
  ClaimCandidatePage,
  ClaimDetail,
  ClaimKind,
  ClaimPaymentState,
  ClaimRow,
  ClaimState,
  EvidencePackageDetail,
  EvidencePackageRow,
  PackageLinkResult,
  PackRecordRef,
  PackStatus,
  RecordPackageRow,
  PackageRecordParts,
  PackageClaimHistory,
  PackageSelection,
  PackageState,
  PackagePart,
  PackageEvent,
  PackageMessage,
  PackageRecipient,
  PackageThreadPeople,
  PackageThreadRow,
  PackageRound,
  PackageType,
  RecipientKind,
  RecipientPurpose,
  DisposalClearanceKind,
} from "@/interfaces/contractor-ops";
import type { CategoryModuleKey } from "@/lib/category-modules";
import type { ChatRecordKind, ConversationClosed } from "@/lib/record-chat";
import { everyPage } from "@/lib/report-menu";
import { api, download, fetchAsFile, fetchObjectUrl, toastSuccess } from "@/services/api-client";

export const getProjectCategories = (query: ListQuery) =>
  api.list<ProjectCategory>("/api/project-categories/get_categories/", query);
export const createProjectCategory = async (payload: ProjectCategoryPayload) => {
  const row = await api.post<ProjectCategory>("/api/project-categories/create_category/", payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
};
/** One change of a material's budget (JB262, QA1 audit #24): who, when, what it was and became. */
export interface BudgetHistoryRow {
  id: string;
  at: string;
  by: string;
  before: BudgetSide;
  after: BudgetSide;
}
export interface BudgetSide {
  tracks_spend?: boolean | null;
  /** Money: `null` for a reader without 金额查看. */
  budget_amount?: string | null;
  budget_alert_percentages?: number[] | string | null;
  budget_alert_amounts?: Array<number | string> | string | null;
}
export const getBudgetHistory = (id: string) =>
  api.get<{ material: string; name: string; rows: BudgetHistoryRow[] }>(
    `/api/project-categories/${id}/budget_history/`,
  );
export const updateProjectCategory = async (id: string, payload: Partial<ProjectCategoryPayload>) => {
  const row = await api.patch<ProjectCategory>(`/api/project-categories/${id}/update_category/`, payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
};
/** 分类组 (I11): one project's groups, system ones first by order. */
export const getCategoryGroups = (query: { project: string; module?: string; is_active?: boolean }) =>
  api.get<{ results: CategoryGroup[]; count: number }>("/api/category-groups/get_groups/", query);
export const createCategoryGroup = async (payload: {
  project: string;
  name: string;
  module: CategoryGroup["module"];
}) => {
  const row = await api.post<CategoryGroup>("/api/category-groups/create_group/", payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
};
export const updateCategoryGroup = async (
  id: string,
  payload: Partial<Pick<CategoryGroup, "name" | "sort_order" | "is_active">>,
  { quiet = false }: { quiet?: boolean } = {},
) => {
  const row = await api.post<CategoryGroup>(`/api/category-groups/${id}/update_group/`, payload);
  if (!quiet) toastSuccess("contractorOps.toast.saved");
  return row;
};
export const deleteCategoryGroup = async (id: string) => {
  await api.delete(`/api/category-groups/${id}/delete_group/`);
  toastSuccess("contractorOps.toast.removed");
};

/** 「公司通用分类」 (JB103): the company's own list - no project asked for. */
export const getCompanyCategories = (kind: CompanyCategoryKind) =>
  api.get<{ results: CompanyCategory[]; count: number }>("/api/company-categories/get_categories/", {
    kind,
  });
export const createCompanyCategory = async (payload: {
  kind: CompanyCategoryKind;
  name: string;
  /** 中文名称 / 英文名称 (JB323): at least one. */
  name_zh?: string;
  name_en?: string;
  description?: string;
  default_unit?: string;
  form_style?: CompanyCategory["form_style"];
  /** A material, for a specification under it. */
  parent?: string;
}) => {
  const row = await api.post<CompanyCategory>("/api/company-categories/create_category/", payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
};
export const updateCompanyCategory = async (
  id: string,
  payload: Partial<
    Pick<
      CompanyCategory,
      "name" | "name_zh" | "name_en" | "description" | "default_unit" | "form_style" | "is_active" | "sort_order"
    >
  >,
  { quiet = false }: { quiet?: boolean } = {},
) => {
  const row = await api.post<CompanyCategory>(`/api/company-categories/${id}/update_category/`, payload);
  if (!quiet) toastSuccess("contractorOps.toast.saved");
  return row;
};
export const deleteCompanyCategory = async (id: string) => {
  await api.delete(`/api/company-categories/${id}/delete_category/`);
  toastSuccess("contractorOps.toast.removed");
};
/**
 * A company material saved whole (JB181): its specifications, each row's
 * suppliers and price, in one request. With a price in it the server asks for
 * the sign-off PIN, and the PIN dialog opens by itself.
 */
export const saveCompanyMaterial = async (payload: CompanyMaterialPayload) => {
  const row = await api.post<CompanyCategory & { prices_set: number }>(
    "/api/company-categories/save_material/",
    payload,
  );
  toastSuccess("contractorOps.toast.saved");
  return row;
};
/** 价格历史 of a company material or specification, newest first (JB181). */
export const getCompanyPriceHistory = (category: string) =>
  api.get<{ category: string; name: string; results: MaterialPriceChange[] }>(
    "/api/company-categories/get_price_history/",
    { category },
  );
/** 「加到现有项目」: only what each project is missing, by name. */
export const addCompanyCategoriesToProjects = (project?: string) =>
  api.post<CompanyCategoriesAdded>(
    "/api/company-categories/add_to_projects/",
    project ? { project } : {},
  );

export const deleteProjectCategory = async (id: string) => {
  await api.delete(`/api/project-categories/${id}/delete_category/`);
  toastSuccess("contractorOps.toast.removed");
};

export async function createCategoryFieldSubmission(payload: {
  category: string;
  project: string;
  note?: string;
  captured_at: string;
  latitude: string;
  longitude: string;
  accuracy_m?: string;
  device_id: string;
  client_event_id: string;
  photos: File[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "category" || key === "photos") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  return api.post<FieldTask>(
    `/api/project-categories/${payload.category}/submit_evidence/`,
    data,
    { silent: true },
  );
}

export const getProjectResponsibilities = (query: ListQuery) =>
  api.list<ProjectResponsibility>("/api/project-team/get_responsibilities/", query);
export const createProjectResponsibility = (payload: Omit<ProjectResponsibility, "id" | "user_name" | "user_phone" | "created_at" | "updated_at">) =>
  api.post<ProjectResponsibility>("/api/project-team/create_responsibility/", payload);
export const updateProjectResponsibility = (
  id: string,
  payload: Partial<Pick<ProjectResponsibility, "responsibility" | "is_primary" | "can_confirm_progress" | "is_active">>,
) => api.patch<ProjectResponsibility>(`/api/project-team/${id}/update_responsibility/`, payload);
export const deleteProjectResponsibility = (id: string) =>
  api.delete(`/api/project-team/${id}/delete_responsibility/`);

export const getFieldTasks = (query: ListQuery = {}) =>
  api.list<FieldTask>("/api/field-tasks/get_tasks/", query);
/** One person 派发现场任务 offers (JB130): the project's, or head office. */
export interface TaskPerson {
  id: string;
  full_name: string;
  head_office: boolean;
  is_field_staff: boolean;
}
/** 「现场人员」 on 派发现场任务: the project's people, then head office (JB130). */
export const getTaskPeople = (project: string) =>
  api.get<TaskPerson[]>("/api/field-tasks/task_people/", { project });
export const getFieldTask = (id: string) =>
  api.get<FieldTask>(`/api/field-tasks/${id}/get_task/`);
export const createFieldTask = async (payload: FieldTaskPayload) => {
  const references = payload.references ?? [];
  let body: FieldTaskPayload | FormData = payload;
  if (references.length) {
    const data = new FormData();
    for (const [key, value] of Object.entries(payload)) {
      if (key === "references" || value === undefined || value === null || value === "") continue;
      data.append(key, String(value));
    }
    references.forEach((file) => data.append("references", file));
    body = data;
  }
  const row = await api.post<FieldTask>("/api/field-tasks/create_task/", body);
  toastSuccess("contractorOps.toast.taskAssigned");
  return row;
};
/**
 * Correct a task that has not been worked yet.
 *
 * Refused with 409 once the task is anything but open or returned - from the
 * moment someone starts walking the site, the instructions they were given
 * are what the evidence answers to, and editing them afterwards would make
 * the photos look like a reply to a question nobody was asked. The console
 * offers the control only in those two states.
 */
/** JB25: the trash can on a task nobody has started - PIN, total. */
export const deleteFieldTask = async (id: string) => {
  await api.delete(`/api/field-tasks/${id}/delete_task/`);
  toastSuccess("draftRecords.deleted");
};

export const updateFieldTask = async (
  id: string,
  payload: Partial<Omit<FieldTaskPayload, "project" | "references" | "client_event_id">>,
) => {
  const row = await api.patch<FieldTask>(`/api/field-tasks/${id}/update_task/`, payload);
  toastSuccess("contractorOps.toast.taskUpdated");
  return row;
};

/**
 * Hand a drawing or a photo to whoever is doing the work.
 *
 * A separate endpoint rather than part of the edit, because it is additive:
 * references already sent stay, and the same 409 applies once the task has
 * left the open or returned state.
 */
export const addFieldTaskReferences = async (id: string, files: File[]) => {
  const data = new FormData();
  files.forEach((file) => data.append("references", file));
  const row = await api.post<FieldTask>(`/api/field-tasks/${id}/add_reference/`, data);
  toastSuccess("contractorOps.toast.referenceAdded");
  return row;
};

/** 我的任务 / My Tasks (I1, ID14): what is waiting on me, both modules. */
export function getMyTasks(project?: string): Promise<{ count: number; results: MyTaskRow[] }> {
  return api.get<{ count: number; results: MyTaskRow[] }>("/api/my-tasks/get_tasks/", {
    project: project || undefined,
  });
}

/** Who the 现场任务 负责人 filter offers: everybody holding a task I can see. */
export function getFieldTaskAssignees(project?: string): Promise<PersonOption[]> {
  return api.get<PersonOption[]>("/api/field-tasks/assignee_options/", {
    project: project || undefined,
  });
}

export const transitionFieldTask = async (id: string, status: FieldTask["status"], note = "") => {
  const row = await api.post<FieldTask>(`/api/field-tasks/${id}/transition_task/`, { status, note });
  toastSuccess("contractorOps.toast.taskUpdated");
  return row;
};
export const addFieldTaskPhoto = async (
  id: string,
  file: File,
  metadata: { caption?: string; captured_at: string; latitude?: string; longitude?: string; accuracy_m?: string; device_id?: string; client_event_id: string },
) => {
  const data = new FormData();
  data.append("image", file);
  for (const [key, value] of Object.entries(metadata)) if (value) data.append(key, value);
  return api.post<FieldTask>(`/api/field-tasks/${id}/add_photo/`, data);
};

export async function createConsultantFieldSubmission(payload: {
  project: string;
  category?: string;
  note?: string;
  application_category: string;
  description: string;
  work_location?: string;
  captured_at: string;
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
  device_id?: string;
  client_event_id: string;
  field_task?: string;
  photos: File[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "photos") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  return api.post<FieldTask>(
    "/api/field-tasks/create_consultant_submission/",
    data,
    { silent: true },
  );
}

/**
 * Put a category where it belongs in the list.
 *
 * The whole run is sent at once because the API checks every row before it
 * writes any: a reorder that half applied would leave two categories claiming
 * the same place, which reads on screen as an arbitrary order rather than a
 * failure.
 */
export const reorderProjectCategories = async (
  items: Array<{ id: string; sort_order: number }>,
) => {
  await api.post("/api/project-categories/reorder_categories/", { items });
  toastSuccess("contractorOps.toast.orderSaved");
};

export const getSiteEquipment = (query: ListQuery = {}) =>
  api.list<SiteEquipment>("/api/site-equipment/get_equipment/", query);
/** One machine's profile - for the office completing a 「新设备」 (C8). */
export const getSiteEquipmentItem = (id: string) =>
  api.get<SiteEquipment>(`/api/site-equipment/${id}/get_equipment_item/`);
/**
 * 登记设备. The number is the system's (JB96, 客户 11-03 第 5 点 「正式保存时确认
 * 编号」): the toast says the one the machine was saved under, which is the
 * one the form showed unless somebody registered a machine meanwhile.
 */
export const createSiteEquipment = async (payload: EquipmentPayload) => {
  const row = await api.post<SiteEquipment>("/api/site-equipment/create_equipment/", payload);
  toastSuccess("contractorOps.toast.equipmentRegistered", { no: row.site_no || row.code });
  return row;
};

/** 「设备名称」 (JB96): the company's list, shared by all its projects. */
export async function getEquipmentNames(
  project?: string,
  { includeInactive = false }: { includeInactive?: boolean } = {},
): Promise<EquipmentName[]> {
  const data = await api.get<{ results: EquipmentName[] }>(
    "/api/site-equipment/get_equipment_names/",
    {
      ...(project ? { project } : {}),
      // 「公司通用分类」 lists the switched-off names too, to switch back on.
      ...(includeInactive ? { include_inactive: "true" } : {}),
    },
  );
  return data.results;
}

/** Rename a 「设备名称」 or switch it off (JB103, 「公司通用分类」). */
export const updateEquipmentName = async (
  id: string,
  payload: Partial<Pick<EquipmentName, "name" | "is_active">>,
) => {
  const row = await api.post<EquipmentName>("/api/site-equipment/update_equipment_name/", { id, ...payload });
  toastSuccess("contractorOps.toast.saved");
  return row;
};

/** 「新增设备名称」: a name already on the list comes back as that name. */
export function createEquipmentName(name: string, project?: string): Promise<EquipmentName> {
  return api.post<EquipmentName>(
    "/api/site-equipment/create_equipment_name/",
    { name, ...(project ? { project } : {}) },
    { silent: true },
  );
}

/** The number 登记设备 shows when it opens (JB96, 客户 11-03 第 5 点); only shown. */
export async function getNextEquipmentNo(project: string): Promise<string> {
  const data = await api.get<{ number: string }>("/api/site-equipment/next_equipment_no/", { project });
  return data.number;
}
/**
 * Correct an equipment record.
 *
 * The movements already logged against it are untouched - this is the plate
 * and the serial number on the register, not the history of what went in and
 * out. Retiring a machine is `is_active`, which stops it being offered on a
 * new movement without hiding the ones already recorded.
 */
export const updateSiteEquipment = async (
  id: string,
  payload: Partial<Omit<EquipmentPayload, "project">>,
) => {
  const row = await api.patch<SiteEquipment>(
    `/api/site-equipment/${id}/update_equipment/`,
    payload,
  );
  toastSuccess("contractorOps.toast.saved");
  return row;
};

/** The office's 【上传文件】 onto the machine's own record (T-298). */
export async function addEquipmentPhotos(id: string, files: File[], caption = "") {
  const data = new FormData();
  files.forEach((file) => data.append("photos", file));
  if (caption) data.append("caption", caption);
  const row = await api.post<SiteEquipment>(`/api/site-equipment/${id}/add_equipment_photos/`, data);
  toastSuccess("contractorOps.toast.photoAdded");
  return row;
}

/** …and onto one entry or exit (T-301, D-209). */
export async function addEquipmentMovementPhotos(movementId: string, files: File[]) {
  const data = new FormData();
  data.append("movement", movementId);
  files.forEach((file) => data.append("photos", file));
  const row = await api.post<EquipmentMovement>("/api/site-equipment/add_movement_photos/", data);
  toastSuccess("contractorOps.toast.photoAdded");
  return row;
}

export const getEquipmentMovements = (query: ListQuery = {}) =>
  api.list<EquipmentMovement>("/api/site-equipment/get_movements/", query);
export function exportEquipmentMovements(request: ExportRequest): Promise<void> {
  return download("/api/site-equipment/export_movements/", {
    method: "POST",
    query: exportQuery(request),
    // Shared body, so the per-unit totals the screen asks for reach the PDF.
    body: exportBody(request),
    fallbackFilename: `equipment-movements.${request.format}`,
  });
}
export const getEquipmentSummary = (project?: string) =>
  api.get<EquipmentSummary>(
    "/api/site-equipment/get_summary/",
    project ? { project } : undefined,
  );
/** 设备清单 (I36): on site and total per supplier, for the register's filters. */
export const getEquipmentSupplierCounts = (query: ListQuery) =>
  api.get<EquipmentSupplierCounts>("/api/site-equipment/get_supplier_counts/", query);
export async function ocrEquipmentDeliveryNote(project: string, image: File, signal?: AbortSignal) {
  const data = new FormData();
  data.append("project", project);
  data.append("image", image);
  // The same result as 材料进场's read (receiving.ocr.read_delivery_note).
  return api.post<DeliveryNoteOCRResult>("/api/site-equipment/ocr_delivery_note/", data, {
    silent: true,
    signal,
  });
}
/** What the phone sends for one movement recorded on site (C8, F3, Q27). */
export interface OnSiteMovementPayload {
  project: string;
  /** Empty for a 「新设备」, which sends `equipment_name` instead (entry only). */
  equipment?: string;
  equipment_name?: string;
  /**
   * A 「新设备」's plate, optional. One already on file for this project is
   * that machine coming back: the server files the entry on it (2026-10-07).
   */
  registration_no?: string;
  supplier?: string;
  delivery_note_no: string;
  vehicle_plate?: string;
  /** An entry's remark, or why the machine is going out (optional, Q27). */
  notes?: string;
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
  ocr_confirmed?: boolean;
  ocr_proof?: string;
  field_task?: string;
  original_occurred_at: string;
  client_event_id: string;
  photos: File[];
  delivery_note_photo?: File;
  receiver_signature?: File;
  supplier_signature?: File;
}

function onSiteMovementForm(payload: OnSiteMovementPayload) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (
      key === "photos" ||
      key === "delivery_note_photo" ||
      key === "receiver_signature" ||
      key === "supplier_signature"
    ) continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  if (payload.delivery_note_photo) data.append("delivery_note_photo", payload.delivery_note_photo);
  if (payload.receiver_signature) data.append("receiver_signature", payload.receiver_signature);
  if (payload.supplier_signature) data.append("supplier_signature", payload.supplier_signature);
  return data;
}

/**
 * 设备进场 in one step (2026-10 X2, C8, F3): the machine (or a 「新设备」's
 * name), photos, DO number, the scanned supplier, both signatures and GPS.
 * No quantity or unit - one entry is one machine. The office then accepts it.
 */
export async function recordEquipmentEntry(payload: OnSiteMovementPayload) {
  const row = await api.post<EquipmentMovement>(
    "/api/site-equipment/record_entry/",
    onSiteMovementForm(payload),
    { silent: true },
  );
  toastSuccess("contractorOps.toast.entrySubmitted");
  return row;
}

/**
 * A one-step 设备退场 a phone queued before 2026-10 I13, sent now that it is
 * online. Nothing new sends it: the server files it as an exit application
 * (PENDING) with all its evidence, never as an exit (ID30).
 */
export async function recordEquipmentExit(payload: OnSiteMovementPayload) {
  const row = await api.post<EquipmentMovement>(
    "/api/site-equipment/record_exit/",
    onSiteMovementForm(payload),
    { silent: true },
  );
  toastSuccess("contractorOps.toast.exitApplied");
  return row;
}

/** 设备退场申请 (2026-10 I13 step 1): a machine on site, why, a photo. */
export interface ExitApplicationPayload {
  project: string;
  equipment: string;
  /** Why the machine is going out (required). */
  notes: string;
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
  field_task?: string;
  original_occurred_at: string;
  client_event_id: string;
  photos: File[];
}

export async function applyEquipmentExit(payload: ExitApplicationPayload) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "photos") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  const row = await api.post<EquipmentMovement>("/api/site-equipment/apply_exit/", data, {
    silent: true,
  });
  toastSuccess("contractorOps.toast.exitApplied");
  return row;
}

/**
 * The Return Note the office approves an exit on (I13 step 2) - the same
 * note, fields and rules as material's (`fillReturnNote`).
 */
export async function fillEquipmentExitReturnNote(
  id: string,
  payload: Parameters<typeof fillReturnNote>[1],
) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === "") continue;
    data.append(key, value instanceof File ? value : String(value));
  }
  const row = await api.post<EquipmentMovement>(
    `/api/site-equipment/${id}/fill_exit_return_note/`,
    data,
  );
  toastSuccess("contractorOps.toast.returnNoteSaved");
  return row;
}

/** Approve an exit application (Return Note filled first), or return it with a reason. */
export async function reviewEquipmentExitApplication(
  id: string,
  decision: "APPROVED" | "RETURNED",
  reason = "",
) {
  const row = await api.post<EquipmentMovement>(
    `/api/site-equipment/${id}/review_exit_application/`,
    { decision, reason },
  );
  toastSuccess("contractorOps.toast.exitApplicationReviewed");
  return row;
}

/**
 * 【提交总部审批】 on an exit application (JB373, 客户 12-07 事项22、26): the same
 * application becomes 「待总部审批」 and head office's approvers are told.
 */
export async function submitEquipmentExitToHeadOffice(id: string, note = "") {
  const row = await api.post<EquipmentMovement>(`/api/site-equipment/${id}/submit_to_head_office/`, { note });
  toastSuccess("jb369.toast.submitted");
  return row;
}

/**
 * 现场实际退场 of an approved exit (I13 step 3): photos, DO, this machine's QR
 * as scanned (`scanned_equipment`, checked again on the server), the
 * supplier's QR if any, both signatures and GPS.
 */
export interface ExitHandoverPayload {
  /** The approved exit. */
  movement: string;
  scanned_equipment: string;
  /** The number was typed (「二维码坏了 / 还没有贴？输入编号」), not scanned. */
  equipment_typed?: boolean;
  delivery_note_no: string;
  supplier?: string;
  vehicle_plate?: string;
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
  ocr_confirmed?: boolean;
  ocr_proof?: string;
  original_occurred_at: string;
  client_event_id: string;
  photos: File[];
  delivery_note_photo?: File;
  receiver_signature?: File;
  supplier_signature?: File;
}

export async function recordEquipmentExitHandover(payload: ExitHandoverPayload) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (
      key === "movement" ||
      key === "photos" ||
      key === "delivery_note_photo" ||
      key === "receiver_signature" ||
      key === "supplier_signature"
    ) continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  if (payload.delivery_note_photo) data.append("delivery_note_photo", payload.delivery_note_photo);
  if (payload.receiver_signature) data.append("receiver_signature", payload.receiver_signature);
  if (payload.supplier_signature) data.append("supplier_signature", payload.supplier_signature);
  const row = await api.post<EquipmentMovement>(
    `/api/site-equipment/${payload.movement}/record_exit_handover/`,
    data,
    { silent: true },
  );
  toastSuccess("contractorOps.toast.exitSubmitted");
  return row;
}

/** The machine's QR code as an image the page can show (I24); the caller revokes it. */
export const equipmentQrObjectUrl = (id: string) =>
  fetchObjectUrl(`/api/site-equipment/${id}/get_equipment_qr/`, { silent: true });

/** The machine's QR code saved as a PNG. */
export const downloadEquipmentQr = (id: string, name: string) =>
  download(`/api/site-equipment/${id}/get_equipment_qr/`, {
    fallbackFilename: `equipment-qr-${(name || "machine").replace(/[\\/:*?"<>|\s]+/g, "-")}.png`,
  });

/**
 * A4 stickers - eight a page: QR, big number, name, supplier, project - for
 * the machines ticked on 设备清单 (one or many), to print and hand to the
 * supplier (ID59). As a `File`, for 预览 · 打印 · 导出 · 发送.
 */
export const equipmentQrStickers = (ids: string[]) =>
  fetchAsFile("/api/site-equipment/print_equipment_qr/", {
    method: "POST",
    body: { equipment: ids },
    fallbackFilename: "equipment-qr.pdf",
  });

/**
 * The machine a scanned code names on `project` (I24, ID60). Refused with
 * `equipment_other_project` (carrying the project's name) for a machine of
 * another site, and `equipment_scan_unknown` for anything else; the caller
 * words the refusal, so nothing is toasted.
 */
export const lookupEquipmentByScan = (code: string, project: string) =>
  api.get<SiteEquipment>(
    "/api/site-equipment/lookup_equipment_by_scan/",
    { code, project },
    { silent: true },
  );

/**
 * Make a sub class - and its major class, when `major_name` is new - while
 * accepting a machine (Lucas 2026-10-07: the office files the machine when it
 * arrives, not in advance). A name already there is reused.
 */
export async function addEquipmentClass(payload: {
  project: string;
  major?: string;
  major_name?: string;
  name: string;
}) {
  const row = await api.post<ProjectCategory>("/api/site-equipment/add_equipment_class/", payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
}

/** The office accepts an entry recorded on site, or rejects it with a reason (C8). */
export async function reviewEquipmentEntry(
  id: string,
  decision: "ACCEPTED" | "REJECTED",
  reason = "",
) {
  const row = await api.post<EquipmentMovement>(
    `/api/site-equipment/${id}/review_entry/`,
    { decision, reason },
  );
  toastSuccess("contractorOps.toast.entryReviewed");
  return row;
}

/**
 * The office accepts an exit recorded on site - the machine is then off site
 * - or rejects it with a reason, and it stays on site (Q27).
 */
export async function reviewEquipmentExit(
  id: string,
  decision: "ACCEPTED" | "REJECTED",
  reason = "",
) {
  const row = await api.post<EquipmentMovement>(
    `/api/site-equipment/${id}/review_exit/`,
    { decision, reason },
  );
  toastSuccess("contractorOps.toast.entryReviewed");
  return row;
}

/**
 * 「直接交接」 of an application made before the one-step flow (X2, Q27):
 * photos and both signatures; it then waits for the office's acceptance.
 */
export async function recordEquipmentMovement(payload: {
  project: string; equipment: string; direction: "ENTRY" | "EXIT"; delivery_note_no?: string;
  movement?: string; receiver_signature?: File; supplier_signature?: File;
  vehicle_plate?: string; operator_name: string; latitude?: string; longitude?: string;
  accuracy_m?: string; notes?: string; quantity?: string;
  unit?: "UNIT" | "PIECE" | "SET" | "LOAD" | "TONNE" | "KG" | "M3" | "OTHER";
  ocr_confirmed?: boolean;
  /** The phone's signed DO read; the server keeps it rather than reading again (A9). */
  ocr_proof?: string;
  field_task?: string;
  delivery_note_photo?: File; original_occurred_at: string; client_event_id: string; photos: File[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (
      key === "photos" ||
      key === "delivery_note_photo" ||
      key === "receiver_signature" ||
      key === "supplier_signature"
    ) continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  if (payload.delivery_note_photo) {
    data.append("delivery_note_photo", payload.delivery_note_photo);
  }
  if (payload.receiver_signature) data.append("receiver_signature", payload.receiver_signature);
  if (payload.supplier_signature) data.append("supplier_signature", payload.supplier_signature);
  const row = await api.post<EquipmentMovement>(
    "/api/site-equipment/record_movement/",
    data,
    { silent: true },
  );
  toastSuccess("contractorOps.toast.movementSaved");
  return row;
}

const PHASE_PAGE = 100;
/**
 * A project's 施工分类. Asked for more than one page (`page_size` over the
 * server's 100), every page is read: the 施工分类 tab, the 施工分类 pickers and
 * 确认进度's 「关联现场进度」 filter (JB271) stopped at the first 100, so the
 * newest 施工分类 of a big project could not be chosen at all (QA2).
 */
export const getConstructionPhases = (query: ListQuery = {}) => {
  const url = "/api/site-progress/get_phases/";
  if (query.page || !query.page_size || query.page_size <= PHASE_PAGE) {
    return api.list<ConstructionPhase>(url, query);
  }
  return everyPage((page) => api.list<ConstructionPhase>(url, { ...query, page, page_size: PHASE_PAGE }));
};
/** `code` left out: the server makes the next PH-NNN (H14, HD3). */
export const createConstructionPhase = async (payload: { project: string; code?: string; name: string; description?: string; sort_order?: number; planned_weight?: string }) => {
  const row = await api.post<ConstructionPhase>("/api/site-progress/create_phase/", payload);
  toastSuccess("contractorOps.toast.saved");
  return row;
};
/**
 * Correct a construction phase.
 *
 * Phases are typed in once and lived with for the length of the job, so a
 * mistyped code or a revised progress weight had to be worked around rather
 * than fixed - the backend has accepted this since the module was written and
 * no screen called it (F-101). Deactivating rather than deleting is the way
 * out of a phase nobody wants, because progress records point at it.
 */
export const updateConstructionPhase = async (
  id: string,
  payload: Partial<{
    code: string;
    name: string;
    description: string;
    sort_order: number;
    planned_weight: string;
    is_active: boolean;
  }>,
) => {
  const row = await api.patch<ConstructionPhase>(
    `/api/site-progress/${id}/update_phase/`,
    payload,
  );
  toastSuccess("contractorOps.toast.phaseSaved");
  return row;
};

/**
 * Remove a construction phase (T-384, D-264).
 *
 * The server refuses while progress records still point at the phase and says
 * which; the caller shows that sentence. Mirrors `deleteProjectCategory`.
 */
export const deleteConstructionPhase = async (id: string) => {
  await api.delete(`/api/site-progress/${id}/delete_phase/`);
  toastSuccess("contractorOps.toast.removed");
};

/** The office's 【备注】 on a progress record (T-359, D-225). */
export async function addProgressRemark(id: string, body: string) {
  const row = await api.post<SiteProgressRecord>(`/api/site-progress/${id}/add_remark/`, { body });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

/**
 * The office corrects a progress record's 实际完成比例 (2026-10-09).
 *
 * Only the figure changes; the reason is required and the server keeps every
 * change (old → new, who, when, why). Works on an archived record too.
 */
export async function correctProgressPercent(id: string, percent: string, reason: string) {
  const row = await api.post<SiteProgressRecord>(`/api/site-progress/${id}/correct_percent/`, {
    percent_complete: percent,
    reason,
  });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

/** The office's 【上传】 onto a progress record (T-359, D-225). */
export async function addProgressPhotos(id: string, files: File[]) {
  const data = new FormData();
  files.forEach((file) => data.append("photos", file));
  const row = await api.post<SiteProgressRecord>(`/api/site-progress/${id}/add_photos/`, data);
  toastSuccess("contractorOps.toast.photoAdded");
  return row;
}

export const getSiteProgressRecords = (query: ListQuery = {}) =>
  api.list<SiteProgressRecord>("/api/site-progress/get_records/", query);
/**
 * Hand over the progress list as it stands on screen.
 *
 * The filters ride along as query parameters because the API exports the
 * filtered queryset, not a fresh one - so what downloads is what the person
 * was looking at, which is the only version they can vouch for.
 */
export function exportSiteProgressRecords(request: ExportRequest): Promise<void> {
  return download("/api/site-progress/export_records/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `site-progress.${request.format}`,
  });
}

export const getSiteProgressSummary = (project?: string) =>
  api.get<{
    today: number;
    month: number;
    year: number;
    total: number;
    /** With a project: Σ(phase weight × latest confirmed %) ÷ Σ weight (D-127); null with no phases. */
    weighted_progress?: string | null;
    phases_counted?: number;
    weight_total?: string;
  }>(
    "/api/site-progress/get_summary/",
    project ? { project } : undefined,
  );
export async function createSiteProgressRecord(payload: {
  project: string; category?: string; phase?: string; percent_complete?: string; description?: string;
  captured_at: string; latitude?: string; longitude?: string; client_event_id: string; photos: File[];
  field_task?: string;
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "photos") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  const row = await api.post<SiteProgressRecord>("/api/site-progress/create_record/", data);
  toastSuccess("contractorOps.toast.progressSubmitted");
  return row;
}

export const getMaterialOutgoing = (query: ListQuery = {}): Promise<Paginated<MaterialOutgoing>> =>
  api.list<MaterialOutgoing>("/api/material-outgoing/get_records/", query);
/**
 * The phone's application to send material back (2026-10 C9): a material
 * category (its unit comes with it), the quantity, the plate, the reason and
 * the photographs. The supplier is optional and no original delivery is
 * chosen (X20); `source_receipt` stays for a job queued by an older build.
 */
export async function createMaterialOutgoing(payload: {
  project: string;
  /**
   * 材料领用 (JB168): `kind` ISSUE, the machine scanned, the 领用人 typed and
   * the materials as JSON text (`lines`); a return sends none of these.
   */
  kind?: MaterialOutgoingKind;
  equipment?: string;
  recipient_name?: string;
  lines?: string;
  supplier?: string; source_receipt?: string;
  /** Whose make (2026-10 D1); the server takes the delivery's when absent. */
  manufacturer?: string;
  category?: string; material_name?: string; quantity: string; unit?: string; destination?: string;
  /** The specification (I19), and its words when 「其他」 is typed. */
  spec_category?: string; material_specification?: string;
  executor_name: string; vehicle_plate?: string; delivery_note_no?: string; reason: string;
  latitude?: string; longitude?: string; client_event_id?: string;
  field_task?: string;
  /** JB279: the MR / 其他申请 it belongs to, comma-separated ids. */
  material_requests?: string;
  photos: File[]; photo_captions?: string[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "photos" || key === "photo_captions") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo, index) => {
    data.append("photos", photo);
    const caption = payload.photo_captions?.[index];
    if (caption) data.append(`photo_caption_${index}`, caption);
  });
  // When each was taken, so a queued application is not dated at sync.
  appendPhotoTimes(data, payload.photos);
  const row = await api.post<MaterialOutgoing>(
    "/api/material-outgoing/create_record/",
    data,
  );
  toastSuccess(
    payload.kind === "ISSUE" ? "contractorOps.toast.issueSubmitted" : "contractorOps.toast.outgoingSubmitted",
    payload.kind === "ISSUE" ? { reference: row.reference_no } : undefined,
  );
  return row;
}

/** 「材料领用」 in the office's 材料出场 (JB168): one row per material. */
export const getMaterialIssueLines = (query: ListQuery = {}) =>
  api.list<MaterialIssueListRow>("/api/material-outgoing/get_issue_lines/", query);

/** The choices of the 材料领用 list's filters (材料名称, 所属公司, 设备编号, 领用人). */
export const getMaterialIssueOptions = (project?: string) =>
  api.get<MaterialIssueOptions>("/api/material-outgoing/get_issue_options/", { project });

/**
 * The 材料领用 list's 自动汇总 (JB171): the list's own filters, every page -
 * 领用数量 per unit and 总金额 of what was handed over.
 */
export const getMaterialIssueTotals = (filters: ListQuery = {}) =>
  api.get<MaterialIssueTotals>("/api/material-outgoing/get_issue_totals/", filters);

/**
 * 「批量预览」 (JB171): the 材料领用结账单 for the list's filters, every line
 * handed over. Silent: the preview says why it could not be made (too many
 * lines: 「请把日期范围缩小一点再试」).
 */
export const getMaterialIssueStatement = (filters: ListQuery = {}) =>
  api.get<MaterialIssueStatement>("/api/material-outgoing/get_issue_statement/", filters, { silent: true });

/**
 * The same statement as the one PDF (A4 横向) that 打印 and 导出 PDF both use,
 * so the paper and the file are the same. The filters go as the list sends
 * them, in the address and in the body alike.
 */
export const exportMaterialIssueStatement = (filters: ListQuery = {}) =>
  fetchAsFile("/api/material-outgoing/export_issue_statement/", {
    method: "POST",
    query: filters,
    body: filters,
    fallbackFilename: "material-issue-statement.pdf",
  });
/** One application with its photographs split by step (T-358). */
export const getMaterialOutgoingRecord = (id: string) =>
  api.get<MaterialOutgoing>(`/api/material-outgoing/${id}/get_record/`);

/** The list as PDF or spreadsheet, with per-unit totals at the foot (T-358). */
export function exportMaterialOutgoing(request: ExportRequest): Promise<void> {
  return download("/api/material-outgoing/export_records/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `material-outgoing.${request.format}`,
  });
}

/**
 * 材料数量报表 → 材料退场 / 退货 (J36): the returns that left site, narrowed
 * like the report's deliveries.
 */
export function getMaterialReportReturns(
  query: ListQuery,
): Promise<Paginated<MaterialOutgoing>> {
  return api.list<MaterialOutgoing>("/api/material-outgoing/get_report_returns/", query);
}

/** The same returns as a file, ending with each material's returned total. */
export function exportMaterialReportReturns(request: ExportRequest): Promise<void> {
  return download("/api/material-outgoing/export_report_returns/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `material-returns.${request.format}`,
  });
}

/**
 * The material actually leaving, on the same record (2026-10 C9).
 *
 * Photographs, what actually left, the plate, the DO, the supplier (scanned
 * or as the office named it) and both signatures. It then waits for the
 * office's confirmation (PROCESSED, 待后台确认).
 */
export async function returnMaterialOutgoingProcessing(
  id: string,
  payload: {
    photos: File[];
    note?: string;
    latitude?: string;
    longitude?: string;
    /** What actually left, and both sides' signatures as it went. */
    returned_quantity: string;
    /**
     * 材料领用 (JB168): each line's 实际领用数量 as JSON text,
     * `[{line, issued_quantity}]`; the signatures are 发料负责人 and 领用人.
     */
    issued?: string;
    site_signature: File;
    supplier_signature: File;
    vehicle_plate?: string;
    delivery_note_no?: string;
    /** As confirmed at the exit - scanned, or chosen. */
    supplier?: string;
    /** The material category, when what left is not what was applied for. */
    category?: string;
    /** One per exit, the same on every try (Q29.3): a replay is not a second exit. */
    client_event_id?: string;
  },
) {
  const data = new FormData();
  payload.photos.forEach((file) => data.append("photos", file));
  appendPhotoTimes(data, payload.photos);
  if (payload.client_event_id) data.append("client_event_id", payload.client_event_id);
  data.append("returned_quantity", payload.returned_quantity);
  if (payload.issued) data.append("issued", payload.issued);
  data.append("site_signature", payload.site_signature);
  data.append("supplier_signature", payload.supplier_signature);
  for (const key of ["vehicle_plate", "delivery_note_no", "supplier", "category"] as const) {
    if (payload[key]) data.append(key, payload[key] as string);
  }
  if (payload.note) data.append("note", payload.note);
  if (payload.latitude) data.append("latitude", payload.latitude);
  if (payload.longitude) data.append("longitude", payload.longitude);
  const row = await api.post<MaterialOutgoing>(
    `/api/material-outgoing/${id}/return_processing/`,
    data,
  );
  toastSuccess(payload.issued ? "contractorOps.toast.issueHandedOver" : "contractorOps.toast.outgoingProcessed");
  return row;
}

/** 【上传文件】 on the office side (T-358), as a material receipt has. */
export async function addMaterialOutgoingPhotos(id: string, files: File[]) {
  const data = new FormData();
  files.forEach((file) => data.append("photos", file));
  const row = await api.post<MaterialOutgoing>(
    `/api/material-outgoing/${id}/add_photos/`,
    data,
  );
  toastSuccess("contractorOps.toast.saved");
  return row;
}

/**
 * The office's Return Note (2026-10 C9): what the approval is made on.
 * The approver's signature is required the first time and kept after.
 */
export async function fillReturnNote(
  id: string,
  payload: {
    material: string;
    delivery_note_no?: string;
    supplier?: string;
    quantity: string;
    unit?: string;
    reason: string;
    approver_name?: string;
    approver_signature?: File;
  },
) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === "") continue;
    data.append(key, value instanceof File ? value : String(value));
  }
  const row = await api.post<MaterialOutgoing>(
    `/api/material-outgoing/${id}/fill_return_note/`,
    data,
  );
  toastSuccess("contractorOps.toast.returnNoteSaved");
  return row;
}

export const reviewMaterialOutgoing = async (id: string, status: MaterialOutgoing["status"], note = "") => {
  const row = await api.post<MaterialOutgoing>(`/api/material-outgoing/${id}/review_record/`, { status, note });
  toastSuccess("contractorOps.toast.outgoingReviewed");
  return row;
};

/**
 * 【提交总部审批】 (JB371, 客户 12-07 事项24): the same 材料出场 becomes 「待总部审批」
 * and head office's approvers are told; head office approves it on this page.
 */
export const submitMaterialOutgoingToHeadOffice = async (id: string, note = "") => {
  const row = await api.post<MaterialOutgoing>(`/api/material-outgoing/${id}/submit_to_head_office/`, { note });
  toastSuccess("jb369.toast.submitted");
  return row;
};

export const getDisposalRequests = (query: ListQuery = {}): Promise<Paginated<DisposalRequest>> =>
  api.list<DisposalRequest>("/api/site-disposals/get_requests/", query);

/** 工地清运 as PDF or spreadsheet, with the list's filters (T-361). */
export function exportDisposalRequests(request: ExportRequest): Promise<void> {
  return download("/api/site-disposals/export_requests/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `site-disposals.${request.format}`,
  });
}

export const getDisposalRequest = (id: string) =>
  api.get<DisposalRequest>(`/api/site-disposals/${id}/get_request/`);

export async function createDisposalRequest(payload: {
  project: string;
  category?: string;
  waste_description: string;
  location_description: string;
  estimated_volume_m3?: string;
  estimated_weight_kg?: string;
  preferred_at?: string;
  request_note?: string;
  /** 「预计车次」 (X11): how many lorries the site expects. */
  planned_trips?: string;
  /** 垃圾清运 or 废料处理 (JB248): the button the job was raised from. */
  clearance_kind?: DisposalClearanceKind;
  captured_at: string;
  /** Absent: offline with no GPS fix (Lucas 2026-10-23); both or neither. */
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
  client_event_id: string;
  field_task?: string;
  photos: File[];
}) {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (key === "photos") continue;
    if (value !== undefined && value !== "") data.append(key, String(value));
  }
  payload.photos.forEach((photo) => data.append("photos", photo));
  const row = await api.post<DisposalRequest>("/api/site-disposals/create_request/", data);
  toastSuccess("siteDisposal.toast.requested");
  return row;
}

/**
 * Approve or reject a disposal request.
 *
 * Approving also mints the temporary link and returns it **once** (D-217):
 * 「清运申请批准后临时链接发给**申请人**，由申请人通过 WhatsApp 转给司机。」
 * Only the hash is stored, so this response is the single chance to copy it -
 * which is why the dialog shows it instead of closing on success.
 */
export async function reviewDisposalRequest(
  id: string,
  decision: "APPROVED" | "REJECTED",
  note = "",
  plannedTrips?: number,
) {
  const row = await api.post<
    DisposalRequest & { external_url?: string; external_link_due_hours?: number }
  >(`/api/site-disposals/${id}/review_request/`, {
    decision,
    note,
    // Approval makes this many lorries (X11); the site's number otherwise.
    ...(decision === "APPROVED" && plannedTrips ? { planned_trips: plannedTrips } : {}),
  });
  toastSuccess("siteDisposal.toast.reviewed");
  return row;
}

/**
 * 【提交总部审批】 (JB363, 客户 12-07 事项 19 / 23): the same job becomes
 * 「待总部审批」 and head office is told; it decides with `reviewDisposalRequest`.
 */
export async function submitDisposalToHeadOffice(id: string, note = "") {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/submit_to_head_office/`, { note });
  toastSuccess("jb363.submit.done");
  return row;
}

export async function assignDisposalCollector(
  id: string,
  payload: {
    /** The clearance company, from the supplier list (I27, ID65). */
    collector_supplier: string;
    /** Its name, sent too so a server from before I27 still takes the request. */
    collector_company_name: string;
    collector_contact_name: string;
    collector_phone: string;
    collector_email?: string;
    expires_at: string;
  },
) {
  const row = await api.post<DisposalRequest & { external_url: string; external_token: string }>(
    `/api/site-disposals/${id}/assign_collector/`,
    payload,
  );
  toastSuccess("siteDisposal.toast.assigned");
  return row;
}

export async function assignDisposalInternal(
  id: string,
  payload: { assigned_staff: string; due_at?: string },
) {
  const row = await api.post<DisposalRequest>(
    `/api/site-disposals/${id}/assign_internal/`,
    payload,
  );
  toastSuccess("siteDisposal.toast.assignedInternal");
  return row;
}

export async function regenerateDisposalExternalLink(
  id: string,
  expiresAt: string,
) {
  const row = await api.post<DisposalRequest & { external_url: string; external_token: string }>(
    `/api/site-disposals/${id}/regenerate_external_link/`,
    { expires_at: expiresAt },
  );
  toastSuccess("siteDisposal.toast.linkRegenerated");
  return row;
}

/** 【停用链接】 (JB391, 客户 12-09: 「目前手机端的外部链接也无法撤除」). */
export async function revokeDisposalExternalLink(id: string) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/revoke_external_link/`, {});
  toastSuccess("jb391.revoke.done");
  return row;
}

export const getInternalDisposalTask = (id: string) =>
  api.get<DisposalRequest>(`/api/site-disposals/${id}/execute_internal/`);

export const startInternalDisposalTask = (
  id: string,
  location: { latitude: string; longitude: string; accuracy_m?: string },
) => api.post<DisposalRequest>(`/api/site-disposals/${id}/execute_internal/`, {
  operation: "start",
  ...location,
});

export const addInternalDisposalEvidence = (
  id: string,
  payload: {
    kind: Exclude<DisposalEvidenceKind, "REQUEST" | "CONFIRMATION">;
    image: File;
    note?: string;
    latitude: string;
    longitude: string;
    accuracy_m?: string;
    client_event_id: string;
  },
) => {
  const data = new FormData();
  data.append("operation", "add_evidence");
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== "") {
      data.append(key, value instanceof File ? value : String(value));
    }
  }
  return api.post<{
    evidence: DisposalEvidence;
    ocr: Record<string, unknown> | null;
    ocr_status: DisposalRequest["ocr_status"];
  }>(`/api/site-disposals/${id}/execute_internal/`, data);
};

/** One lorry's proof, weight and DO (X11), and its plate if typed (I27): the office then checks it. */
export const submitInternalDisposalTask = (
  id: string,
  payload: { actual_weight_kg: string; disposal_do_no: string; vehicle_plate?: string; note?: string },
) => api.post<DisposalRequest>(`/api/site-disposals/${id}/execute_internal/`, {
  operation: "submit",
  ...payload,
});

/** The office checks one lorry load (X11). The last one completes the job. */
export async function acceptDisposalTrip(id: string, trip: string) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/accept_trip/`, { trip });
  toastSuccess("siteDisposal.toast.tripAccepted");
  return row;
}

/**
 * Correct one load's weight and/or DO number, with a reason (Q29.7).
 *
 * A blank value leaves that one as it is. The server keeps the original and
 * every change; the load shows the current value.
 */
export async function correctDisposalTrip(
  id: string,
  trip: string,
  correction: { weight_kg?: string; do_no?: string; vehicle_plate?: string; reason: string },
) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/correct_trip/`, { trip, ...correction });
  toastSuccess("siteDisposal.toast.tripCorrected");
  return row;
}

/**
 * 【补录数字】 while the job runs (JB286, 客户 11-26 事项 27): the numbers each
 * sent lorry's driver left blank - weight, DO number, plate. Blanks only; a
 * recorded number is put right with 【更正】.
 */
export async function fillDisposalTripNumbers(
  id: string,
  trips: Array<{ trip: string; weight_kg?: string; do_no?: string; vehicle_plate?: string }>,
) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/fill_trip_numbers/`, { trips });
  toastSuccess("jb286.saved");
  return row;
}

/**
 * Name or change the job's clearance company (I27, ID65), any time after
 * approval - a job the driver started from the forwarded link, or one being
 * settled after it finished. Replacing a company already named needs a reason.
 */
export async function setDisposalSupplier(
  id: string,
  payload: { collector_supplier: string; reason?: string },
) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/set_supplier/`, payload);
  toastSuccess("siteDisposal.toast.supplierSet");
  return row;
}

/** 「加一车」 (X11): one more lorry after the last. */
export async function addDisposalTrip(id: string) {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/add_trip/`, {});
  toastSuccess("siteDisposal.toast.tripAdded");
  return row;
}

/**
 * End the job early (X11): lorries not yet sent are dropped and the driver's
 * link closes; loads already sent still wait for their check. Armed by a
 * switch on the screen, never a confirm dialog (spec rule 8).
 */
export async function endDisposalEarly(id: string, note = "") {
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/end_early/`, { note });
  toastSuccess("siteDisposal.toast.endedEarly");
  return row;
}

/**
 * The office fills in weight, trips and DO number after the job (D06).
 *
 * The outside driver types none of them (D-116) and E04 removed the office
 * confirmation they used to be typed on. Blank entries are left out: the
 * server reads "absent" as "leave what is there", and every change it makes
 * is appended to the timeline with the old value.
 */
export async function recordDisposalNumbers(
  id: string,
  numbers: { actual_weight_kg?: string; trip_count?: string; disposal_do_no?: string },
) {
  const body = Object.fromEntries(
    Object.entries(numbers).filter(([, value]) => value !== undefined && String(value).trim() !== ""),
  );
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/record_numbers/`, body);
  toastSuccess("siteDisposal.toast.numbersRecorded");
  return row;
}

/**
 * The site's photographs of the load leaving: vehicle exit, Gate Pass (C08).
 * At most four per submission, any mix of the two, note optional.
 */
export async function addDisposalSiteEvidence(
  id: string,
  payload: {
    photos: Array<{ file: File; kind: DisposalSiteEvidenceKind }>;
    note?: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    client_event_id: string;
  },
) {
  const data = new FormData();
  for (const photo of payload.photos) {
    data.append("photos", photo.file);
    data.append("kinds", photo.kind);
  }
  for (const key of ["note", "latitude", "longitude", "accuracy_m", "client_event_id"] as const) {
    const value = payload[key];
    if (value) data.append(key, value);
  }
  data.append("captured_at", new Date().toISOString());
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/add_site_evidence/`, data);
  toastSuccess("siteDisposal.toast.siteEvidence");
  return row;
}

/**
 * 【填写车牌和签名】 (JB290, 客户 11-27d): the next lorry's plate, the driver's
 * name and signature, the site person-in-charge's name and signature - all
 * required before the gate photographs and releases that lorry. The server
 * picks the lorry (the first not yet released) and answers the whole job.
 */
export async function signDisposalLorry(
  id: string,
  payload: {
    vehicle_plate: string;
    driver_name: string;
    driver_signature: File;
    site_signer_name: string;
    site_signature: File;
    client_event_id: string;
  },
) {
  const data = new FormData();
  data.append("vehicle_plate", payload.vehicle_plate);
  data.append("driver_name", payload.driver_name);
  data.append("driver_signature", payload.driver_signature);
  data.append("site_signer_name", payload.site_signer_name);
  data.append("site_signature", payload.site_signature);
  data.append("client_event_id", payload.client_event_id);
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/sign_lorry/`, data);
  toastSuccess("jb290.toastSigned");
  return row;
}

/**
 * 【车辆出场：拍照、车牌和签名】 (JB439, 客户 12-19 事项 1): 「拍照、填写车牌、备注、
 * 司机及工地负责人签名，全部在同一个页面完成，一次性提交后台」. The next lorry's
 * exit photos (up to four), note and GPS with its plate and both signatures -
 * saved together or not at all. Refused once the 出门条 is approved and that
 * lorry's data is in (`disposal_lorry_exit_locked`).
 */
export async function submitDisposalLorryExit(
  id: string,
  payload: {
    photos: Array<{ file: File; kind: DisposalSiteEvidenceKind }>;
    note?: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    vehicle_plate: string;
    driver_name: string;
    driver_signature: File;
    site_signer_name: string;
    site_signature: File;
    client_event_id: string;
  },
) {
  const data = new FormData();
  for (const photo of payload.photos) {
    data.append("photos", photo.file);
    data.append("kinds", photo.kind);
  }
  for (const key of ["note", "latitude", "longitude", "accuracy_m", "vehicle_plate", "driver_name", "site_signer_name", "client_event_id"] as const) {
    const value = payload[key];
    if (value) data.append(key, value);
  }
  data.append("driver_signature", payload.driver_signature);
  data.append("site_signature", payload.site_signature);
  data.append("captured_at", new Date().toISOString());
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/submit_lorry_exit/`, data);
  toastSuccess("jb439.toastSent");
  return row;
}

/**
 * Report a problem on a running disposal job, with its photographs (JB149).
 *
 * 客户 11-10 事项 6: 「如果是车辆异常，必须注明第几车…每笔异常最少上传2张照片」.
 * A vehicle problem names its lorry (`trip`); the plate is optional - the
 * server keeps the lorry's (or the job's) when none is typed.
 */
export async function reportDisposalAnomaly(
  id: string,
  payload: {
    kind: DisposalAnomalyKind;
    trip?: string;
    vehicle_plate?: string;
    reason: string;
    photos: File[];
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    client_event_id: string;
  },
) {
  const data = new FormData();
  for (const file of payload.photos) data.append("photos", file);
  for (const key of ["kind", "trip", "vehicle_plate", "reason", "latitude", "longitude", "accuracy_m", "client_event_id"] as const) {
    const value = payload[key];
    if (value) data.append(key, value);
  }
  data.append("captured_at", new Date().toISOString());
  const row = await api.post<DisposalRequest>(`/api/site-disposals/${id}/report_anomaly/`, data);
  toastSuccess("siteDisposal.toast.anomalyReported");
  return row;
}

/** 原工地清运's own records, trips and weight (D06) - never summed with orders. */
export const getDisposalTotals = (query: ListQuery = {}) =>
  api.get<DisposalTotals>("/api/site-disposals/get_totals/", query);

export async function cancelDisposalRequest(id: string, reason: string) {
  const row = await api.post<DisposalRequest>(
    `/api/site-disposals/${id}/cancel_request/`,
    { reason },
  );
  toastSuccess("siteDisposal.toast.cancelled");
  return row;
}

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/$/, "");

async function externalDisposalFetch<T>(token: string, body?: FormData | Record<string, unknown>): Promise<T> {
  const response = await fetch(
    `${API_BASE_URL}/api/external-disposal-task/${encodeURIComponent(token)}/`,
    body === undefined
      ? undefined
      : {
          method: "POST",
          headers: body instanceof FormData ? undefined : { "Content-Type": "application/json" },
          body: body instanceof FormData ? body : JSON.stringify(body),
        },
  );
  let envelope: { success: boolean; data?: T; message?: string; code?: string };
  try {
    envelope = await response.json();
  } catch {
    envelope = { success: false };
  }
  if (!response.ok || !envelope.success || envelope.data === undefined) {
    // The same shape as every other failure in the app (FABLE_AUDIT_B4 #9):
    // the code is what the driver's page words in the driver's language; the
    // server's English is only the fallback text.
    throw new ApiError(envelope.message || "external_disposal_failed", response.status, {}, envelope.code ?? "");
  }
  return envelope.data;
}

export const getExternalDisposalTask = (token: string) =>
  externalDisposalFetch<ExternalDisposalTask>(token);

export const startExternalDisposalTask = (token: string) =>
  externalDisposalFetch<ExternalDisposalTask>(token, { operation: "start" });

export const addExternalDisposalEvidence = (
  token: string,
  payload: {
    kind: Exclude<DisposalEvidenceKind, "REQUEST" | "CONFIRMATION">;
    /** JB363: which of the link's two labelled cameras took it. */
    slot?: HaulerPhotoSlot;
    /** JB382 (客户 12-07 事项 35): the sender's 手机号码 - required by the server. */
    submitter_phone: string;
    image: File;
    note?: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    client_event_id: string;
  },
) => {
  const data = new FormData();
  data.append("operation", "add_evidence");
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== "") data.append(key, value instanceof File ? value : String(value));
  }
  return externalDisposalFetch<{ evidence: DisposalEvidence; ocr: Record<string, unknown> | null; ocr_status: DisposalRequest["ocr_status"] }>(token, data);
};

/**
 * 车辆出场 / Gate Pass from the outside company's phone (JB285, 客户 11-26
 * 事项 26: 「手机端也没有拍照正式出厂证据」): one photograph a time, on the
 * lorry being sent; what the 出门条's signature waits for.
 */
export const addExternalDisposalSiteEvidence = (
  token: string,
  payload: {
    kind: DisposalSiteEvidenceKind;
    /** JB382: the sender's 手机号码 - required by the server. */
    submitter_phone: string;
    image: File;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    client_event_id: string;
  },
) => {
  const data = new FormData();
  data.append("operation", "add_site_evidence");
  for (const [key, value] of Object.entries(payload)) {
    if (value !== undefined && value !== "") data.append(key, value instanceof File ? value : String(value));
  }
  return externalDisposalFetch<{ evidence: DisposalEvidence }>(token, data);
};

/**
 * JB391 (Lucas 12-09: B): the driver deletes a photo he took through this link,
 * on the lorry not yet sent. Kept on the server as deleted, for the history;
 * the answer is the task as it now stands.
 */
export const removeExternalDisposalEvidence = (
  token: string,
  payload: { evidence: string; submitter_phone: string },
) => externalDisposalFetch<ExternalDisposalTask>(token, { operation: "remove_evidence", ...payload });

/** JB363 (客户 12-07 事项 19 三): the link's two required photographs. */
export type HaulerPhotoSlot = "site_photo" | "receipt_photo";

export const submitExternalDisposalTask = (
  token: string,
  // JB363 (客户 12-07 事项 19 三): 「填写车辆车牌号码。填写实际重量（kg）。」 -
  // both required now (T-224 had the office type the weight afterwards);
  // the two photographs are already on the lorry. A note stays optional.
  // JB382 (客户 12-07 事项 35): and the sender's 手机号码, on the lorry too.
  payload: { plate_no: string; actual_weight_kg: string; note?: string; submitter_phone: string },
) => externalDisposalFetch<ExternalDisposalTask>(token, { operation: "submit", ...payload });

/**
 * The office's unarchived queue: nine kinds of record, one list (T-233).
 *
 * 客户：「全部都是属于未归档需要查看了之后才可以归档，总栏目里面是放所有归档的东西」.
 * "Unarchived" is per person - this account has not opened it yet - so two
 * readers of the same site see two different queues, which is the whole point
 * (D-106, D-063).
 *
 * `state` picks which half: the waiting one, or what this reader has already
 * been through.
 */
export function getArchiveQueue(query: {
  state?: "pending" | "archived";
  /** 「未归档」 / 「已归档」 (T-391); left out for both. */
  closure?: "open" | "closed";
  kind?: ArchiveRecordKind;
  /**
   * MO — 供应商退货 (`RETURN`) or MIN — 材料领用 (`ISSUE`), only while
   * `kind` is 材料出场 (JB177); left out for both.
   */
  outgoing?: ArchiveOutgoingKind;
  project?: string;
  /**
   * 「等你处理」 (B8): only what waits for this reader's 【确认】 - the
   * dashboard card's full list. `state` and `closure` do not apply.
   */
  waiting?: "1";
  page?: number;
  page_size?: number;
}): Promise<ArchiveQueuePage> {
  return api.get<ArchiveQueuePage>("/api/archive-queue/get_queue/", query);
}

/** One queue row, opened: its fields and its photographs. */
export function getArchiveRecord(
  kind: ArchiveRecordKind,
  id: string,
): Promise<ArchiveQueueDetail> {
  return api.get<ArchiveQueueDetail>("/api/archive-queue/get_record/", {
    kind,
    id,
  });
}

/**
 * 「已看」 for the person asking, and for nobody else (D-063).
 *
 * Sent when this reader opens a row in 现场记录中心 (2026-10 C4: the sheet is
 * read-only, so there is no 「我看过了」 button any more - opening it is the
 * look). A POST the screen sends on a click rather than a side effect of the
 * GET: a GET that changed what the next reader sees is one a refresh or a
 * link preview could fire on somebody's behalf. Silent: a mark is not
 * something the reader asked to be told about, and the 未看 / 已看 column
 * shows it.
 */
export function markRecordsSeen(
  records: { kind: ArchiveRecordKind; id: string }[],
): Promise<{ marked: number; matched: number }> {
  return api.post<{ marked: number; matched: number }>(
    "/api/archive-queue/mark_records_seen/",
    { records },
    { silent: true },
  );
}

/**
 * The records filed in one Category Management column (T-396, D-276).
 *
 * Lucas: 「栏目管理里点一个栏目，同一页弹出这个栏目里的全部记录」. `module` is one
 * of the twelve keys in `category-modules.ts`; `category` is the id of the row
 * that module's table shows. Newest first; only what this account may read.
 */
export function getCategoryRecords(query: {
  module: CategoryModuleKey;
  category: string;
  page?: number;
  page_size?: number;
  /** 2026-10 B3: narrowed by supplier, date range and the search box. */
  supplier?: string;
  /** 2026-10 D1: by whose make (material only). */
  manufacturer?: string;
  date_from?: string;
  date_to?: string;
  search?: string;
  /** J7-5: one specification of the material. */
  spec_category?: string;
  /** J34-6: one tab - 待处理, 已完成 or 已退回. */
  stage?: CategoryRecordStage;
}): Promise<CategoryRecordPage> {
  return api.get<CategoryRecordPage>("/api/category-records/", query);
}

/** The figures above a column's records (J34-6, 图 6), unfiltered. */
export function getCategorySummary(query: {
  module: CategoryModuleKey;
  category: string;
}): Promise<CategorySummary> {
  return api.get<CategorySummary>("/api/category-records/get_summary/", query);
}

/**
 * One row of a column's list, opened, in the archive queue's detail shape.
 *
 * Its own door rather than `getArchiveRecord`, which serves finished records
 * only - and a column holds the open hazard and the pending delivery too.
 */
export function getCategoryRecord(
  kind: CategoryRecordKind,
  id: string,
): Promise<ArchiveQueueDetail<CategoryRecordKind>> {
  return api.get<ArchiveQueueDetail<CategoryRecordKind>>(
    "/api/category-records/get_record/",
    { kind, id },
  );
}

/* -------------------------------------------------------------------------
 * Multi Engine (T-235)
 *
 * Two sets of calls on purpose (D-151): the contractor builds packages, the
 * consultant reviews the ones that were sent. They are different endpoints
 * behind different permissions, so they are different functions here too -
 * one function with a role flag is how a draft eventually reaches an outside
 * reviewer.
 * ---------------------------------------------------------------------- */

export const getEvidencePackages = (
  query: ListQuery & {
    project?: string;
    state?: PackageState;
    /** HD17: one of the six package types. */
    type?: PackageType;
    /** 收到的资料包 (J30-1): sent to head office in the system. */
    received?: 1;
    created_by?: string;
    from?: string;
    to?: string;
    /** JB52: a Progress Claim's month (`YYYY-MM`), category, subcontractor. */
    period?: string;
    claim_category?: string;
    subcontractor?: string;
    /** An old CLM- claim: its package. */
    claim?: string;
    /** JB298: Progress Claim's 待核对 / 已核对 / 已结算 tab. */
    settle_state?: "PENDING" | "CHECKED" | "SETTLED";
  },
) =>
  api.list<EvidencePackageRow>(
    "/api/evidence-packages/get_packages/",
    query,
  );

export const getEvidencePackage = (id: string, round?: number) =>
  api.get<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/get_package/`,
    round ? { round: String(round) } : undefined,
  );

/** Records of one column in one project, to tick from. */
export const getPackageCandidates = (
  /**
   * `month` (`YYYY-MM`, JB52): only that month's records. `package` (JB309):
   * the package being filled - a subcontractor Progress Claim narrows to its
   * 施工分类 and 实际施工日期范围 unless `scope` is `all`, and marks the
   * records another claim holds (`claimed_by`).
   */
  query: ListQuery & { kind: ArchiveRecordKind; project: string; month?: string; package?: string; scope?: "all" },
) =>
  api.get<Paginated<ArchiveQueueRow> & { claim_scope?: PackageClaimScope }>(
    "/api/evidence-packages/get_candidates/",
    query,
  );

/** One record opened for ticking: its fields, photographs and delivery orders. */
export const getPackageRecordParts = (kind: ArchiveRecordKind, id: string) =>
  api.get<PackageRecordParts>("/api/evidence-packages/get_record_parts/", {
    kind,
    id,
  });

/** A Progress Claim's optional fields (JB52); empty strings mean "not chosen". */
export interface PackageClaimFieldsPayload {
  claim_period?: string;
  claim_kind?: string;
  claim_category?: string;
  claim_other_name?: string;
  claim_subcontractor?: string;
  /** JB309-1: a subcontractor's claim - 施工分类, 实际施工日期范围 (YYYY-MM-DD), Claim No. */
  claim_phase?: string;
  claim_work_from?: string;
  claim_work_to?: string;
  claim_ref_no?: string;
  /** JB317: 收款对象（Payee）, beside the 分包商; empty for none. */
  claim_payee?: string;
}

/**
 * JB309-3 「历史申请」 while the claim fields are typed: the same project and
 * 分包商, the same 期数 (`YYYY-MM`) or overlapping work dates; `exclude` is the
 * draft being edited.
 */
export const getPackageClaimHistory = (query: {
  project: string;
  /** The 分包商 - or, JB317, the 收款对象 of a claim with none. */
  subcontractor?: string;
  payee?: string;
  period?: string;
  work_from?: string;
  work_to?: string;
  exclude?: string;
}) => api.get<PackageClaimHistory>("/api/evidence-packages/claim_history/", query);

export async function createEvidencePackage(payload: {
  project: string;
  name: string;
  remarks?: string;
  package_type?: PackageType;
  /** JB254: 申请金额 (RM) - the server asks for the PIN when it is filled. */
  claim_amount?: string;
} & PackageClaimFieldsPayload) {
  const row = await api.post<EvidencePackageDetail>(
    "/api/evidence-packages/create_package/",
    payload,
  );
  toastSuccess("multiEngine.toast.created");
  return row;
}

export async function updateEvidencePackage(
  id: string,
  payload: {
    name?: string;
    remarks?: string;
    package_type?: PackageType;
    /** JB254: 申请金额 (RM); a change asks for the PIN. */
    claim_amount?: string;
  } & PackageClaimFieldsPayload,
) {
  const row = await api.patch<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/update_package/`,
    payload,
  );
  toastSuccess("multiEngine.toast.saved");
  return row;
}

export async function deleteEvidencePackage(id: string) {
  await api.delete(`/api/evidence-packages/${id}/delete_package/`);
  toastSuccess("multiEngine.toast.deleted");
}

export async function addPackageItems(
  id: string,
  kind: ArchiveRecordKind,
  ids: string[],
  /** What the records carry besides their fields (D12); photos only if left out. */
  include?: PackagePart[],
) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/add_items/`,
    include ? { kind, ids, include } : { kind, ids },
  );
  toastSuccess("multiEngine.toast.added", { count: ids.length });
  return row;
}

export async function updatePackageItem(
  id: string,
  item: string,
  selection: PackageSelection,
) {
  const row = await api.patch<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/update_item/`,
    { item, selection },
  );
  toastSuccess("multiEngine.toast.saved");
  return row;
}

export async function removePackageItem(id: string, item: string) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/remove_item/`,
    { item },
  );
  toastSuccess("multiEngine.toast.removed");
  return row;
}

/**
 * JB307-2 (客户 11-28j 事项 2): a file wrongly uploaded for the next round,
 * taken off before 「重新签名提交」 - like a record added for that round.
 */
export async function removePackageFile(id: string, file: string) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/remove_file/`,
    { file },
  );
  toastSuccess("jb307.fileRemoved");
  return row;
}

/*
 * Picking on a module's own list (2026-10-10, 添加资料及勾选关联优化): the
 * rows ticked there join the package being put together, whole (补充 2), and
 * every list says how often each row was packed (三 4).
 */

/**
 * Which records a pack call is about: one kind and its ids, as every
 * single-kind list has always sent, or - for a list that mixes kinds
 * (现场记录中心, JB193 「一次问 / 加入好几种」) - each record with its own kind.
 */
export type PackRecords = ArchiveRecordKind | readonly PackRecordRef[];

/** `KIND:id,KIND:id` - several kinds in one `pack_status` question (JB193). */
export function packItemsParam(records: readonly PackRecordRef[]): string {
  return records.map((row) => `${row.kind}:${row.id}`).join(",");
}

/** The body of `link_records` / `unlink_records`: `{kind, ids}`, or `{records}` for several kinds. */
export function packRecordsBody(
  records: PackRecords,
  ids: readonly string[] = [],
): { kind: ArchiveRecordKind; ids: string[] } | { records: PackRecordRef[] } {
  if (typeof records === "string") return { kind: records, ids: [...ids] };
  return { records: records.map((row) => ({ kind: row.kind, id: row.id })) };
}

/** The query of `pack_status`: `kind` + `ids`, or `items` for several kinds. */
export function packStatusQuery(
  records: PackRecords,
  ids: readonly string[],
  packageId?: string,
): Record<string, string | undefined> {
  if (typeof records === "string") {
    return { kind: records, ids: ids.join(","), package: packageId || undefined };
  }
  return { items: packItemsParam(records), package: packageId || undefined };
}

/** 「加入当前资料包」: whole records, once per package; the rest are counted. */
export async function linkPackageRecords(id: string, kind: ArchiveRecordKind, ids: string[]): Promise<PackageLinkResult>;
/** Several kinds at once (现场记录中心, JB193): `{records: [{kind, id}, …]}`. */
export async function linkPackageRecords(id: string, records: readonly PackRecordRef[]): Promise<PackageLinkResult>;
export async function linkPackageRecords(id: string, records: PackRecords, ids: string[] = []) {
  const result = await api.post<PackageLinkResult>(
    `/api/evidence-packages/${id}/link_records/`,
    packRecordsBody(records, ids),
  );
  const skipped = result.already_in + result.refused.length;
  toastSuccess(
    skipped ? "multiEngine.collect.toast.linkedSome" : "multiEngine.collect.toast.linked",
    { added: result.added, skipped },
  );
  return result;
}

type PackUnlinkResult = { removed: number; package: PackageLinkResult["package"] };

/** Untick on the list: the record leaves this draft and stops counting (三 6). */
export async function unlinkPackageRecords(id: string, kind: ArchiveRecordKind, ids: string[]): Promise<PackUnlinkResult>;
/** Several kinds at once (现场记录中心, JB193): `{records: [{kind, id}, …]}`. */
export async function unlinkPackageRecords(id: string, records: readonly PackRecordRef[]): Promise<PackUnlinkResult>;
export async function unlinkPackageRecords(id: string, records: PackRecords, ids: string[] = []) {
  const result = await api.post<PackUnlinkResult>(
    `/api/evidence-packages/${id}/unlink_records/`,
    packRecordsBody(records, ids),
  );
  toastSuccess("multiEngine.collect.toast.unlinked");
  return result;
}

/** For one page of a module's list: 「已打包 X 次」 and 「已加入当前资料包」 per row. */
export function getPackStatus(kind: ArchiveRecordKind, ids: string[], packageId?: string): Promise<PackStatus>;
/** One page mixing kinds (现场记录中心, JB193): `?items=KIND:id,…`; still keyed by id. */
export function getPackStatus(records: readonly PackRecordRef[], packageId?: string): Promise<PackStatus>;
export function getPackStatus(
  records: PackRecords,
  idsOrPackage?: string[] | string,
  packageId?: string,
): Promise<PackStatus> {
  const query =
    typeof records === "string"
      ? packStatusQuery(records, Array.isArray(idsOrPackage) ? idsOrPackage : [], packageId)
      : packStatusQuery(records, [], typeof idsOrPackage === "string" ? idsOrPackage : undefined);
  return api.get<PackStatus>("/api/evidence-packages/pack_status/", query);
}

/** Every package one record was packed into, newest first. */
export const getRecordPackages = (kind: ArchiveRecordKind, id: string) =>
  api.get<RecordPackageRow[]>("/api/evidence-packages/record_packages/", { kind, id });

export const reorderPackageItems = (id: string, items: string[]) =>
  api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/reorder_items/`,
    { items },
  );

/** JB63: records and uploaded files in one order - a file first, between or last. */
export const reorderPackageContents = (id: string, order: { kind: "item" | "file"; id: string }[]) =>
  api.post<EvidencePackageDetail>(`/api/evidence-packages/${id}/reorder_items/`, { order });

/**
 * JB63 (「打包前能够预览完整资料」): a draft's whole PDF as 确认 will make
 * it, built on request and kept nowhere.
 */
export const previewDraftPackage = (id: string, name: string) =>
  fetchAsFile(`/api/evidence-packages/${id}/preview_draft/`, {
    fallbackFilename: `${name || "package"}.pdf`,
  });

/**
 * 确认锁定 (JB252: 「项目经理完成资料打包后，必须电子签名，才能确认锁定并提交
 * 审核」): the remarks and the drawn signature; the PIN is asked on the way.
 */
export async function confirmEvidencePackage(id: string, remarks: string, signature: File) {
  const body = new FormData();
  body.append("remarks", remarks);
  body.append("signature", signature);
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/confirm_package/`,
    body,
  );
  toastSuccess("multiEngine.toast.confirmed");
  return row;
}

/** 【重新生成】 (JB331-7): the package's PDF that failed, made again in the background. */
export async function rebuildPackagePdf(id: string) {
  const row = await api.post<EvidencePackageDetail>(`/api/evidence-packages/${id}/rebuild_pdf/`, {});
  toastSuccess("jb331.rebuilding");
  return row;
}

/**
 * The merged PDF, to preview or print in the page without downloading it
 * (T-364, D-235: 「不需要先下载」). Not counted as the package having left.
 */
export const previewEvidencePackage = (id: string, name: string, round?: number) =>
  fetchAsFile(`/api/evidence-packages/${id}/download_package/`, {
    query: round ? { inline: "1", round: String(round) } : { inline: "1" },
    fallbackFilename: `${name || "package"}.pdf`,
  });

/**
 * The same stored PDF, to export or send: the server notes that it left
 * (D-148). Looking at it (`previewEvidencePackage`) is not taking it out.
 */
export const evidencePackageFile = (id: string, name: string, round?: number) =>
  fetchAsFile(`/api/evidence-packages/${id}/download_package/`, {
    query: round ? { round: String(round) } : undefined,
    fallbackFilename: `${name || "package"}.pdf`,
  });

/**
 * One record out of a package, as its own PDF (T-348).
 *
 * 客户举例：「DO 可以直接 export」. The whole bundle stays where it was; this is
 * for the case where somebody needs one delivery order and was previously
 * sending forty pages with an instruction about which one to read.
 */
export const downloadPackageItem = (
  packageId: string,
  itemId: string,
  reference: string,
) =>
  download(
    `/api/evidence-packages/${packageId}/download_item/?item=${encodeURIComponent(itemId)}`,
    { fallbackFilename: `${reference || "record"}.pdf` },
  );

/**
 * The kinds a record can be exported as its own PDF from (T-386, D-267).
 *
 * The nine the office opens a detail for. ATTENDANCE_DAY is not one: a day of
 * attendance is an aggregate with no primary key, so there is no one record to
 * print.
 */
export type ExportableRecordKind = Exclude<ArchiveRecordKind, "ATTENDANCE_DAY">;

/**
 * The same nine as a value, mirroring the backend's `archive_queue.SOURCES`.
 *
 * A column's list (T-396) also holds a delivery note, a site record, a
 * registered machine, a document and a period claim - none of which the
 * export endpoint prints, so their detail gets no button rather than one that
 * always answers "not a kind that can be exported".
 */
export const EXPORTABLE_RECORD_KINDS: readonly ExportableRecordKind[] = [
  "MATERIAL_RECEIPT",
  "MATERIAL_OUTGOING",
  "EQUIPMENT_MOVEMENT",
  "HAZARD",
  "WASTE_OUTGOING",
  "DISPOSAL_REQUEST",
  "PROGRESS",
  "CONSULTANT_APPLICATION",
  "SUNDRY_CLAIM",
];

export function isExportableKind(kind: string): kind is ExportableRecordKind {
  return (EXPORTABLE_RECORD_KINDS as readonly string[]).includes(kind);
}

/**
 * Records outside the archive queue that print as their own PDF all the same
 * (H16, HD13: 「每一个事项都有需要」). Mirrors the backend's
 * `record_pdfs.RECORD_PDFS`: the same endpoint and layout as the nine, but
 * 现场记录中心 does not list them.
 */
export const RECORD_PDF_KINDS = [
  "GATE_INCIDENT",
  "WASTE_DISPATCH",
  "EQUIPMENT_HOURS",
  "FIELD_TASK",
  "ATTENDANCE",
  "APPROVAL",
  "ACCESS_PASS",
  "INCIDENT_THREAD",
  // H16 fix round (HD13 「每一个事项都要」).
  "PROJECT",
  "SITE_EQUIPMENT",
  "SETTLEMENT",
  "WEIGH_SESSION",
  "DOCUMENT",
  "ANNOUNCEMENT",
  "ATTENDANCE_DAY",
  "DELIVERY_NOTE",
  // 访客到访 (I26): a visit's photo, host's answer, entry and exit.
  "VISITOR_ARRIVAL",
] as const;

/** Every kind `record-exports/download` prints: the nine and the rest. */
export type RecordPdfKind = ExportableRecordKind | (typeof RECORD_PDF_KINDS)[number];

/**
 * The PDF a record sheet (现场记录中心, a column's list) prints for a row of
 * `kind`, or null. A 现场记录 row is a field task and prints as one; a period
 * claim waits for Phase 4's rebuild of Claims.
 */
export function recordPdfKindFor(kind: string): RecordPdfKind | null {
  if (isExportableKind(kind)) return kind;
  if (kind === "SITE_RECORD") return "FIELD_TASK";
  return (RECORD_PDF_KINDS as readonly string[]).includes(kind) ? (kind as RecordPdfKind) : null;
}

/**
 * One record as its own PDF, straight from its detail (T-386, D-267).
 *
 * 「每个模块都是一样可以单独导出」: the same layout as a package's single item
 * (`downloadPackageItem`), without first having to put the record in a
 * package. Who may see the record is the server's decision; an error comes
 * back as the usual envelope and is toasted.
 *
 * As a `File`, fetched once for 预览 · 打印 · 导出 · 发送 alike (PDF 统一操作
 * 规则, 2026-10-10), so the preview is what prints, saves and is sent.
 */
/**
 * `version` (J1-21, Q1-6): 1 is the record as first filed (修改前原单),
 * left out it is the latest, its changed fields marked 「已修改」.
 */
export const recordPdfFile = (
  kind: RecordPdfKind,
  recordId: string,
  reference: string,
  version?: number,
  /** JB220: MSE names the customer whose record it previews (`X-MSE-Company`). */
  platformCompany?: string,
) =>
  fetchAsFile("/api/record-exports/download/", {
    query: { kind, record: recordId, ...(version ? { version: String(version) } : {}) },
    // Only used when the server sends no filename. Some references are
    // labels rather than numbers (a progress record's 「phase / 40%」), so
    // the characters a filename cannot hold become dashes.
    fallbackFilename: `${(reference || "record").replace(/[\\/:*?"<>|]+/g, "-")}.pdf`,
    platformCompany,
  });

/** The same PDF, fetched to read or print in the page (D12); the caller revokes it. */
export const recordPdfObjectUrl = (kind: RecordPdfKind, recordId: string) =>
  fetchObjectUrl("/api/record-exports/download/", {
    query: { kind, record: recordId, inline: "1" },
  });

/** One consultant this package can be sent to: a current grant on its project. */
export interface PackageConsultantChoice {
  consultant: string;
  name: string;
  organization: string;
  email: string;
}

/** Exactly the consultants `send_for_review` accepts for this package. */
export const getPackageConsultantChoices = (id: string) =>
  api.get<PackageConsultantChoice[]>(
    `/api/evidence-packages/${id}/get_consultant_choices/`,
  );

/** JB309-5: one account 提交审批 may choose as the QS 或授权审核负责人. */
export interface PackageQsChoice {
  id: string;
  name: string;
  role_code: string;
  role_name: string;
}

/** JB309-5: exactly the accounts `add_recipient` accepts as this claim's QS. */
export const getPackageQsChoices = (id: string) =>
  api.get<PackageQsChoice[]>(`/api/evidence-packages/${id}/get_qs_choices/`);

export async function sendPackageForReview(id: string, consultant: string) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/send_for_review/`,
    { consultant },
  );
  toastSuccess("multiEngine.toast.sent");
  return row;
}

/** 资料包列表 as Excel or PDF, filtered as the screen is (H16, HD13). */
export function exportEvidencePackages(request: ExportRequest): Promise<void> {
  return download("/api/evidence-packages/export_packages/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `packages.${request.format}`,
  });
}

/* -- recipients, chat, timeline, rounds (batch H, H17 五 1) ---------------- */

export interface NewRecipient {
  kind: RecipientKind;
  /** A consultant's account, chosen from the list. */
  consultant?: string;
  /** Anybody else: typed in, only to address the link. */
  name?: string;
  organization?: string;
  contact?: string;
  days?: number;
  /** JB252: 提交审批 (default) or 资料传阅. */
  purpose?: RecipientPurpose;
  /** JB252: the round's signature, when the round was not signed yet. */
  signature?: File;
  /** JB309-5: the QS's account (kind QS). */
  reviewer?: string;
  /** JB309-5: head office goes with the QS, in the same send. */
  with_headquarters?: boolean;
}

/**
 * 「发送」: one more recipient. A link's full address comes back in `token`
 * this once and never again (H17 五 1).
 */
export async function addPackageRecipient(id: string, payload: NewRecipient) {
  const { signature, ...fields } = payload;
  let body: NewRecipient | FormData = fields;
  if (signature) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null) form.append(key, String(value));
    }
    form.append("signature", signature);
    body = form;
  }
  const row = await api.post<PackageRecipient>(
    `/api/evidence-packages/${id}/add_recipient/`,
    body,
  );
  toastSuccess("multiEngine.exchange.toast.sent");
  return row;
}

export const getPackageRecipients = (id: string) =>
  api.get<PackageRecipient[]>(`/api/evidence-packages/${id}/get_recipients/`);

export async function revokePackageRecipient(id: string, recipient: string) {
  const row = await api.post<PackageRecipient>(
    `/api/evidence-packages/${id}/revoke_recipient/`,
    { recipient },
  );
  toastSuccess("multiEngine.exchange.toast.revoked");
  return row;
}

export async function extendPackageRecipient(id: string, recipient: string, days: number) {
  const row = await api.post<PackageRecipient>(
    `/api/evidence-packages/${id}/extend_recipient/`,
    { recipient, days },
  );
  toastSuccess("multiEngine.exchange.toast.extended");
  return row;
}

/** A new link; the old one stops working at once. The new one is in `token`. */
export async function regeneratePackageLink(id: string, recipient: string) {
  const row = await api.post<PackageRecipient>(
    `/api/evidence-packages/${id}/regenerate_link/`,
    { recipient },
  );
  toastSuccess("multiEngine.exchange.toast.regenerated");
  return row;
}

export const getPackageMessages = (id: string, recipient: string) =>
  api.get<PackageMessage[]>(`/api/evidence-packages/${id}/get_messages/`, { recipient });

export interface NewPackageMessage {
  body: string;
  item?: string;
  attachment?: File | null;
  /**
   * JB191: the accounts ticked under 「发给谁」 on head office's thread. Left
   * out on every other thread - there nobody is chosen.
   */
  to?: string[];
}

function messageForm(payload: NewPackageMessage & { recipient?: string }) {
  const data = new FormData();
  if (payload.recipient) data.append("recipient", payload.recipient);
  // One field, the ids with commas: sent even when empty, so the server
  // knows the page asked (and says 「请先勾发给谁」 rather than guessing).
  if (payload.to) data.append("to", payload.to.join(","));
  data.append("body", payload.body);
  if (payload.item) data.append("item", payload.item);
  if (payload.attachment) data.append("attachment", payload.attachment);
  return data;
}

export const sendPackageMessage = (
  id: string,
  recipient: string,
  payload: NewPackageMessage,
) =>
  api.post<PackageMessage>(
    `/api/evidence-packages/${id}/send_message/`,
    messageForm({ ...payload, recipient }),
  );

/** A chat attachment, fetched through the package (office or consultant path). */
export const packageAttachmentFile = (path: string, name: string) =>
  fetchAsFile(path, { fallbackFilename: name || "attachment" });

export const getPackageTimeline = (id: string) =>
  api.get<PackageEvent[]>(`/api/evidence-packages/${id}/get_timeline/`);

export const getPackageRounds = (id: string) =>
  api.get<PackageRound[]>(`/api/evidence-packages/${id}/get_rounds/`);

/**
 * 「重新签名提交」 (H17 七, JB252): a new round with the returned records
 * replaced and what was added for it, the note, the drawn signature and the
 * PIN. `claimAmount` (JB254) only when it was changed.
 */
export async function resubmitPackage(
  id: string,
  items: string[],
  reason: string,
  signature: File,
  claimAmount?: string,
) {
  const body = new FormData();
  body.append("items", JSON.stringify(items));
  body.append("reason", reason);
  body.append("signature", signature);
  if (claimAmount !== undefined) body.append("claim_amount", claimAmount);
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/resubmit/`,
    body,
  );
  toastSuccess("multiEngine.exchange.toast.resubmitted");
  return row;
}

/**
 * 【重新发送】 (JB189, 客户 11-13): the same contents as a new package with the
 * next PKG number, confirmed and sent to the same recipient. Asks for the PIN
 * as 「确认」 does. The answer is the new package; `sent` is its recipient
 * row (a link's `token` in full, this once).
 */
export async function resendPackage(id: string, recipient: string, signature?: File) {
  // JB252: a 提交审批 resend is the new package's signed round 1.
  let body: { recipient: string } | FormData = { recipient };
  if (signature) {
    body = new FormData();
    body.append("recipient", recipient);
    body.append("signature", signature);
  }
  const row = await api.post<EvidencePackageDetail>(`/api/evidence-packages/${id}/resend/`, body);
  toastSuccess("multiEngine.exchange.toast.resent", { number: row.package_no });
  return row;
}

/**
 * The package conversations on 「沟通记录」 (JB189): one per package and
 * recipient this account reads; `recipient` asks for that one row only.
 */
export const getPackageThreads = (params: { project?: string; recipient?: string }) =>
  api.get<{ results: PackageThreadRow[] }>("/api/evidence-packages/package_threads/", params);

/** 「发给谁」 on one thread of a package (JB191): who may be chosen, who is ticked. */
export const getPackageThreadPeople = (id: string, recipient: string) =>
  api.get<PackageThreadPeople>(`/api/evidence-packages/${id}/thread_people/`, { recipient });

/** 往来记录 (H17 九): its own report; its digest goes on the timeline. */
export const correspondenceReportFile = (id: string, name: string, inline = false) =>
  fetchAsFile(`/api/evidence-packages/${id}/correspondence_report/`, {
    query: inline ? { inline: "1" } : undefined,
    fallbackFilename: `${name || "package"}-correspondence.pdf`,
  });

/* -- the signed review loop (JB252 / JB254) -------------------------------- */

/** One signed review: the records decided, the opinion, the money, the signature. */
export interface PackageReviewPayload {
  decisions: { item: string; decision: "ACCEPTED" | "RETURNED"; reason?: string }[];
  /** 「全部确认」: every record still waiting. */
  all?: boolean;
  opinion: string;
  approved_amount?: string;
  amount_reason?: string;
  signature: File;
  /** JB309-5: whose review this is - the QS's recipient (head office's by default). */
  recipient?: string;
}

function reviewForm(payload: PackageReviewPayload) {
  const body = new FormData();
  if (payload.recipient) body.append("recipient", payload.recipient);
  body.append("decisions", JSON.stringify(payload.decisions));
  if (payload.all) body.append("all", "true");
  body.append("opinion", payload.opinion);
  if (payload.approved_amount !== undefined) body.append("approved_amount", payload.approved_amount);
  if (payload.amount_reason) body.append("amount_reason", payload.amount_reason);
  body.append("signature", payload.signature);
  return body;
}

/** 总部（系统内） signs its review in Multi Engine (客户 11-24 事项 3 一). */
export async function reviewEvidencePackage(id: string, payload: PackageReviewPayload) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/review_package/`,
    reviewForm(payload),
  );
  toastSuccess("jb252.toast.reviewSigned");
  return row;
}

/** A consultant signs his review on 「待审阅的资料包」. */
export async function submitPackageReview(id: string, payload: PackageReviewPayload) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/package-reviews/${id}/submit_review/`,
    reviewForm(payload),
  );
  toastSuccess("jb252.toast.reviewSigned");
  return row;
}

/** 「确认完毕并归档」 (客户 11-24 事项 3 二): the PIN, then the loop is closed. */
export async function completeEvidencePackage(id: string) {
  const row = await api.post<EvidencePackageDetail>(
    `/api/evidence-packages/${id}/complete_package/`,
    {},
  );
  toastSuccess("jb252.toast.completed");
  return row;
}

/* -- the consultant's side ------------------------------------------------ */

export const getPackagesToReview = (query: ListQuery) =>
  api.list<EvidencePackageRow>(
    "/api/package-reviews/get_review_packages/",
    query,
  );

/** `open` counts an open and puts it on the timeline - the first load only. */
export const getPackageToReview = (id: string, open = false) =>
  api.get<EvidencePackageDetail>(
    `/api/package-reviews/${id}/get_review_package/`,
    open ? { open: "1" } : undefined,
    // Silent: the window says 「无法载入」 itself, and a package on another of
    // his projects moves him there instead (walk 12-04).
    { silent: true },
  );

/** 待审阅的资料包 as a file: this consultant's own state and returns (H17 六 2). */
export function exportPackagesToReview(request: ExportRequest): Promise<void> {
  return download("/api/package-reviews/export_review_packages/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `packages-to-review.${request.format}`,
  });
}

export const getReviewMessages = (id: string) =>
  api.get<PackageMessage[]>(`/api/package-reviews/${id}/get_messages/`);

/** 「留言」 on the consultant's own thread. */
export const sendReviewMessage = (id: string, payload: NewPackageMessage) =>
  api.post<PackageMessage>(`/api/package-reviews/${id}/send_message/`, messageForm(payload));

/** The round's PDF, to the consultant: a download on the timeline, never an export. */
export const reviewPackageFile = (id: string, name: string, inline = false) =>
  fetchAsFile(`/api/package-reviews/${id}/download_package/`, {
    query: inline ? { inline: "1" } : undefined,
    fallbackFilename: `${name || "package"}.pdf`,
  });

export const reviewPackageItemFile = (id: string, item: string, reference: string, inline = false) =>
  fetchAsFile(`/api/package-reviews/${id}/download_item/`, {
    query: inline ? { item, inline: "1" } : { item },
    fallbackFilename: `${reference || "record"}.pdf`,
  });

/** JB307-1: one file the project manager uploaded into the package, as a PDF. */
export const reviewPackageSentFile = (id: string, file: string, name: string, inline = false) =>
  fetchAsFile(`/api/package-reviews/${id}/download_file/`, {
    query: inline ? { file, inline: "1" } : { file },
    fallbackFilename: `${name || "file"}.pdf`,
  });

/* -------------------------------------------------------------------------
 * Claim Engine (T-236)
 *
 * There is no consultant-side function here on purpose. A confirmed claim
 * is reviewed as its evidence package, through `getPackagesToReview` /
 * `reviewPackageItem` above (D-158) - and a returned member marks the claim
 * item on the server, so this screen learns about it by re-reading the
 * claim rather than by a second review call of its own.
 * ---------------------------------------------------------------------- */

export const getClaims = (
  query: ListQuery & {
    project?: string;
    kind?: ClaimKind;
    state?: ClaimState;
    payment_state?: ClaimPaymentState;
    period?: string;
    /** A CLAIM column (D-275); `uncategorised: "true"` asks for 未归类 instead. */
    category?: string;
    uncategorised?: "true";
  },
) => api.list<ClaimRow>("/api/claims/get_claims/", query);

export const getClaim = (id: string) =>
  api.get<ClaimDetail>(`/api/claims/${id}/get_claim/`);

/**
 * This period's candidates, and the four counts above them (D-134).
 *
 * Not `api.list`: the payload carries the counts beside the rows, and they
 * are counted over everything eligible rather than over the page - a "12
 * eligible" that changed when you turned the page would be a different
 * number with the same name.
 */
export const getClaimCandidates = (query: {
  project: string;
  kind: ClaimKind;
  claim?: string;
}) => api.get<ClaimCandidatePage>("/api/claims/get_candidates/", query);

export async function createClaim(payload: {
  project: string;
  kind: ClaimKind;
  /** `YYYY-MM`. The server stores the first of that month (D-164). */
  period: string;
  remarks?: string;
  /** I10: the project's claim category, its 「其他」 name and the subcontractor. */
  category?: string;
  other_name?: string;
  subcontractor?: string;
  /** 一般 Claim (ID50). */
  description?: string;
  amount?: string;
}) {
  const row = await api.post<ClaimDetail>("/api/claims/create_claim/", payload);
  toastSuccess("claims.toast.opened");
  return row;
}

/** A claim's category, subcontractor and description (I10). */
export async function updateClaim(
  id: string,
  payload: {
    category?: string | null;
    other_name?: string;
    subcontractor?: string | null;
    description?: string;
  },
) {
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/update_claim/`, payload);
  toastSuccess("claims.toast.saved");
  return row;
}

/** The companies marked 分包商 (I10, ID7), searched by name or code. */
export const getSubcontractorOptions = (search?: string) =>
  api.get<{ results: { id: string; code: string; name: string }[] }>(
    "/api/claims/subcontractor_options/",
    search ? { search } : {},
  );

export async function deleteClaim(id: string) {
  await api.delete(`/api/claims/${id}/delete_claim/`);
  toastSuccess("claims.toast.discarded");
}

/** 勾选后自动进入本期 - ticking is what puts a record on the claim. */
export async function selectClaimItems(id: string, ids: string[]) {
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/select_items/`, {
    ids,
  });
  // What actually went on, not what was asked for. The server refuses a
  // record that is already on a claim (D-163), and a toast that counted the
  // request would tell somebody five went on when three did.
  toastSuccess("claims.toast.selected", {
    count: ids.length - (row.refused?.length ?? 0),
  });
  return row;
}

export async function removeClaimItem(id: string, item: string) {
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/remove_item/`, {
    item,
  });
  toastSuccess("claims.toast.removed");
  return row;
}

/**
 * 第二轮确认. Claims every ticked record and raises the merged PDF.
 *
 * `include_photos` is the customer's red pen - 「不需要照片」只有必要和 DO.
 * The delivery orders are never optional: they are what the claim is made of.
 */
export async function confirmClaim(
  id: string,
  remarks: string,
  includePhotos: boolean,
) {
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/confirm_claim/`, {
    remarks,
    include_photos: includePhotos,
  });
  toastSuccess("claims.toast.confirmed");
  return row;
}

/** 进度 Claim 列表 as Excel or PDF, filtered as the screen is (H16, HD13). */
export function exportClaims(request: ExportRequest): Promise<void> {
  return download("/api/claims/export_claims/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `claims.${request.format}`,
  });
}

/** HD17: the amount a Progress Claim asks for. */
export async function setClaimAmount(id: string, amount: string) {
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/set_amount/`, { amount });
  toastSuccess("claims.toast.amount");
  return row;
}

/** HD17: a payment voucher on a Progress Claim. Write-once. */
export async function addClaimPaymentProof(
  id: string,
  payload: { file: File; amount?: string; note?: string },
) {
  const data = new FormData();
  data.append("file", payload.file);
  if (payload.amount) data.append("amount", payload.amount);
  if (payload.note) data.append("note", payload.note);
  const row = await api.post<ClaimDetail>(`/api/claims/${id}/add_payment_proof/`, data);
  toastSuccess("claims.toast.voucher");
  return row;
}

/** 收款状态. Behind its own permission code (D-136). */
export async function setClaimPayment(
  id: string,
  payload: { payment_state: ClaimPaymentState; payment_note?: string },
) {
  const row = await api.post<ClaimRow>(
    `/api/claims/${id}/set_payment/`,
    payload,
  );
  toastSuccess("claims.toast.payment");
  return row;
}

/* -------------------------------------------------------------------------
 * Record conversations (T-339 / T-340)
 *
 * One pair of calls for every module that hangs a chat off a record. A hazard
 * keeps its own pair in `site-operations.service.ts` because it keeps its own
 * store; everything else goes through here.
 * ---------------------------------------------------------------------- */

/** One message as both conversation endpoints return it. */
export interface RecordMessage {
  id: string;
  record_kind: ArchiveRecordKind;
  record_id: string;
  author: string;
  author_name: string;
  body: string;
  photo: string | null;
  watermarked_photo: string | null;
  audio: string | null;
  audio_seconds: number | null;
  attachment: string | null;
  attachment_name: string;
  sent_at: string;
  client_event_id: string;
  created_at: string;
}

export interface RecordConversation {
  kind: ArchiveRecordKind;
  record: string;
  reference: string;
  /** This reader's chat notices the read settled (see `clearedNotices`). */
  cleared_notices?: number;
  messages: RecordMessage[];
  audio_seconds_limit: number;
  /** The 「需要继续整改」 switch (ID11): a field task's confirmer, while it
   *  waits for them. */
  can_request_more_work?: boolean;
  /**
   * Non-empty once the record is finished (D-278): `"archived"` after
   * 【确认归档】, `"paid"` for a sundry claim after 【确认已付款】,
   * `"rejected"` / `"cancelled"` once its module ended it outright (a
   * delivery judged 不合格, 2026-10-10). The history stays readable; the
   * server refuses new messages with `conversation_closed`. Optional because
   * an older server omits it.
   */
  closed?: ConversationClosed;
}

export function getRecordConversation(
  kind: ChatRecordKind,
  record: string,
): Promise<RecordConversation> {
  return api.get<RecordConversation>("/api/record-chat/get_conversation/", {
    kind,
    record,
  });
}

/**
 * Say something on a record: text, voice, photo or file.
 *
 * Voice is not a convenience. The customer described part of their crew as
 * 「不识字」, so without it the conversation is unavailable to exactly the
 * people these six modules need in it (D-094).
 */
export function postRecordMessage(
  kind: ChatRecordKind,
  record: string,
  payload: {
    body?: string;
    photo?: File;
    audio?: File;
    audio_seconds?: number;
    attachment?: File;
    attachment_name?: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    client_event_id?: string;
    /** 「需要继续整改」 on (ID11): a field task goes back to its assignee. */
    needs_more_work?: boolean;
  },
): Promise<RecordMessage> {
  const data = new FormData();
  data.append("kind", kind);
  data.append("record", record);
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null || value === "") continue;
    data.append(key, value instanceof File ? value : String(value));
  }
  return api.post<RecordMessage>("/api/record-chat/post_message/", data);
}

/**
 * Whether one record has been confirmed finished, and by whom (D-234).
 *
 * The confirmer's name travels with the answer rather than being looked up,
 * because the server stores the name as it stood at confirmation: a person who
 * is later renamed or deactivated must not change what an archived record says.
 */
export interface RecordClosureState {
  kind: ArchiveRecordKind;
  record: string;
  /**
   * Whether the record's own steps are done and only this 【确认】 is left
   * (C4): a delivery once accepted, an application once finished. The same
   * rule 「等你处理」 counts by, so a page offers the button exactly when the
   * dashboard says the record is waiting for it.
   */
  ready: boolean;
  closed: boolean;
  /**
   * JB279 (客户 11-26 事项 20): a 进场 / 退场 / 领用 not linked to its MR /
   * 其他申请 yet - 「未完成关联，不允许确认归档」. The server refuses it too.
   */
  mr_link_missing?: boolean;
  /**
   * JB302 (客户 11-28e 「归档前的规格核对」): linked, but a material its MR
   * holds under another 规格 / unit still waits for the office's choice on
   * the 「关联申请」 card. On a 进场 / 退场 it is the checklist's `mr_spec`.
   */
  mr_spec_unmatched?: boolean;
  /**
   * JB337 (客户 12-03 事项 15 「完全不匹配的MR，禁止关联及归档」): linked to an MR
   * that holds none of this delivery's materials. On the checklist: `mr_no_match`.
   */
  mr_no_match?: boolean;
  /**
   * JB337 (「没有MR的实际收货，应允许通过授权确认后独立归档」): a 材料进场 with no MR
   * may be archived on its own - 「没有对应的 MR，确认独立归档」 with a reason.
   */
  standalone_allowed?: boolean;
  /** 「无 MR 独立归档 · who · when · reason」, once it was. */
  standalone?: { at: string; by_name: string; reason: string } | null;
  closure: {
    confirmed_by: string;
    confirmed_by_name: string;
    confirmed_at: string;
    note: string;
    /** JB436: archived by its submission from the phone, not by 【确认归档】. */
    automatic?: boolean;
  } | null;
  /**
   * JB276 (客户 11-26 事项 17): a 材料进场 / 材料退场 shows the client's
   * checklist - the required items still missing (`ArchiveMissingItem`), the
   * 「我已核对所有资料，确认无误。」 tick, then the PIN. Absent on other kinds.
   */
  checklist?: boolean;
  missing?: ArchiveMissingItem[];
}

/** JB276: what a 材料进场 / 材料退场 still lacks before 确认归档, in the client's order. */
export type ArchiveMissingItem =
  | "supplier"
  | "material_name"
  | "specification"
  | "unit"
  | "quantity"
  | "vehicle_plate"
  | "do_photo"
  | "do_data"
  | "return_note"
  | "photos"
  | "signatures"
  | "exit_not_confirmed"
  // Group S (事项 20) adds the MR link here; any later code still shows.
  | (string & {});

export function getRecordClosure(
  kind: ArchiveRecordKind,
  record: string,
): Promise<RecordClosureState> {
  return api.get<RecordClosureState>("/api/record-closure/get_closure/", {
    kind,
    record,
  });
}

/**
 * The final 【确认】 that archives a record (D-234).
 *
 * It checks nothing first, on purpose: 「系统不再判断沟通有没有结束、付款凭证
 * 够不够…负责人确认早了是他的操作责任」. What the system does instead is record
 * who pressed it.
 */
export function confirmRecordClosure(
  kind: ArchiveRecordKind,
  record: string,
  note?: string,
  checked?: boolean,
  /** JB337: 「没有对应的 MR，确认独立归档」 and its reason (a 材料进场 with no MR). */
  standalone?: { reason: string } | null,
): Promise<RecordClosureState> {
  return api.post<RecordClosureState>("/api/record-closure/confirm_record/", {
    kind,
    record,
    note: note ?? "",
    // JB276: 「我已核对所有资料，确认无误。」 - the server refuses without it.
    ...(checked ? { checked: true } : {}),
    ...(standalone ? { without_request: true, without_request_reason: standalone.reason } : {}),
  });
}

/** 现场任务 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportFieldTasks(request: ExportRequest): Promise<void> {
  return download("/api/field-tasks/export_tasks/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `field-tasks.${request.format}`,
  });
}

/** 现场照片 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportProgressPhotos(request: ExportRequest): Promise<void> {
  return download("/api/site-progress/export_photos/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `site-photos.${request.format}`,
  });
}

/** 施工分类 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportConstructionPhases(request: ExportRequest): Promise<void> {
  return download("/api/site-progress/export_phases/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `construction-phases.${request.format}`,
  });
}

/** 设备清单 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportEquipmentRegister(request: ExportRequest): Promise<void> {
  return download("/api/site-equipment/export_register/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `equipment-register.${request.format}`,
  });
}

/** 现场记录中心 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportArchiveQueue(request: ExportRequest): Promise<void> {
  return download("/api/archive-queue/export_queue/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `site-records.${request.format}`,
  });
}

/** 垃圾清运「全部」 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportWasteClearance(request: ExportRequest): Promise<void> {
  return download("/api/site-disposals/export_clearance/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `waste-clearance.${request.format}`,
  });
}
