/** Shared document archive and approval workflow contracts. */

/**
 * Where a document category or sub-category is in use (JB146, 客户 11-10
 * 事项 4): one project's own (`project` set), or head office's - on every
 * project (`all_projects`) or on `assigned_projects`.
 */
export interface DocumentTaxonomyScope {
  /** The project it belongs to; null for head office's. */
  project: string | null;
  project_name: string | null;
  /** Head office's, on every project. */
  all_projects: boolean;
  /** Head office's, on these projects (the reader's own among them). */
  assigned_projects: string[];
  assigned_project_names: string[];
  /** Whether the reader may change it: head office's is head office's. */
  can_edit: boolean;
}

export interface DocumentCategory extends DocumentTaxonomyScope {
  id: string;
  code: string;
  /** In the reader's language (JB323): the same as `display_name`. */
  name: string;
  /** 中文名称 / 英文名称 (JB323); blank on a row with its one name. */
  name_zh?: string;
  name_en?: string;
  display_name?: string;
  description: string;
  is_active: boolean;
  /** Documents filed under this category that the reader can see (D-125). */
  record_count: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentSubcategory extends DocumentTaxonomyScope {
  id: string;
  category: string;
  category_name: string;
  code: string;
  /** In the reader's language (JB323): the same as `display_name`. */
  name: string;
  /** 中文名称 / 英文名称 (JB323); blank on a row with its one name. */
  name_zh?: string;
  name_en?: string;
  display_name?: string;
  description: string;
  is_active: boolean;
  /** 「需要检验栏位」 (J12-6): documents here take inspection results. */
  needs_inspection?: boolean;
  /** Documents filed in this subcategory, for the folder list (B28). */
  record_count?: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentVersion {
  id: string;
  document: string;
  version_number: number;
  file: string;
  original_name: string;
  content_type: string;
  /** How the browser may show it (B27), or null when it can only be downloaded. */
  preview_type: string | null;
  /**
   * Its first page, small, for the list (2026-10-10): the stored picture or
   * the link that makes it. Null when there is nothing to draw (a photo is
   * drawn by the screen itself; anything else shows its type icon).
   */
  thumbnail_url?: string | null;
  byte_size: number;
  sha256: string;
  note: string;
  created_by: string | null;
  uploaded_by_name: string | null;
  created_at: string;
}

export type DocumentStatus = "ACTIVE" | "ARCHIVED";

/** The record a system file came from (E4), read past soft deletion (Q23). */
export interface SystemFileRecord {
  /** A `record-routes.ts` kind. */
  kind: string;
  id: string | null;
  /** Its number, as people say it (`RC-005`); empty when unknown. */
  reference: string;
  deleted: boolean;
}

/** What a document filed from the system shows of its file (E4). */
export interface DocumentSystemFileInfo {
  /** Which of the document's picked files (`open_system_file?file=`). */
  id?: string;
  /** The ledger row it points at (the picker greys a file already held). */
  evidence_id?: string;
  module: string;
  file_name: string;
  content_type: string;
  preview_type: string | null;
  byte_size: number;
  kind: string;
  /**
   * The watermarked copy of a photograph; a PDF's first page (2026-10-10);
   * null when there is nothing to show.
   */
  thumbnail_url: string | null;
  captured_at: string;
  record: SystemFileRecord;
}

/** One file already in the system that may be filed here (E4). */
export interface SystemFile {
  id: string;
  file_name: string;
  content_type: string;
  preview_type: string | null;
  kind: string;
  byte_size: number;
  thumbnail_url: string | null;
  module: string;
  record: SystemFileRecord;
  project: string | null;
  project_name: string | null;
  uploaded_by_name: string | null;
  captured_at: string;
  /** Already filed in the archive once. */
  filed: boolean;
}

export interface AddSystemFilesPayload {
  /** In the order picked; together they become one document (2026-10-10). */
  files: string[];
  category: string;
  subcategory?: string | null;
  keywords?: string;
  /** The document's name; the first file's name when empty. */
  title?: string;
  reference_no?: string;
  description?: string;
}

export interface DocumentRecord {
  /**
   * 「归档后锁定记录」 on for its project (JB214-3d): archived, it takes files
   * only while it holds none. Absent or false on head office's documents.
   */
  archive_locked?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  document_no: string;
  reference_no: string;
  title: string;
  description: string;
  keywords: string;
  project: string | null;
  project_name: string | null;
  category: string;
  category_name: string;
  subcategory: string | null;
  subcategory_name: string | null;
  status: DocumentStatus;
  /** Present on list/detail queries; create responses may omit the annotation. */
  version_count?: number;
  latest_version: DocumentVersion | null;
  /** E4: the first file picked from the system; null when none was. */
  system_file?: DocumentSystemFileInfo | null;
  /** How many files were picked from the system into it. */
  system_file_count?: number;
  /** How many different records its system files come from; 0 for none (JB196). */
  source_count?: number;
  /** Every file it holds: picked files plus uploaded versions (「文件数」). */
  file_count?: number;
  archived_at: string | null;
  archived_by: string | null;
  archive_reason: string;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentDetail extends DocumentRecord {
  versions: DocumentVersion[];
  /** Every file picked from the system into it, in the order picked. */
  system_files?: DocumentSystemFileInfo[];
  /** Whole records linked into it (J12), each as it is today. */
  record_links?: DocumentRecordLinkInfo[];
  /** Its subcategory takes inspection results (J12-6). */
  needs_inspection?: boolean;
  /** Every result filed with it, newest first (J12-11). */
  inspections?: InspectionInfo[];
}

/** A whole business record filed into a document (J12): linked, not copied. */
export interface DocumentRecordLinkInfo {
  id: string;
  kind: string;
  record_id: string;
  reference: string;
  detail: string;
  submitted_at: string | null;
  project_name: string;
  status_label: string;
  /** False when the record is gone, or out of this reader's reach. */
  exists: boolean;
  /**
   * JB225 (客户 11-19 事项 5): a consultant's link to a record of an item head
   * office has not ticked for him - shown as 「总部没有为您开通这一项」, never its
   * number. Absent before JB225.
   */
  not_granted?: boolean;
  /** The gold 「已修改」 (Q12-3). */
  was_corrected: boolean;
}

/** One record the 「选整条记录」 search offers (J12-2). */
export interface LinkableRecord {
  id: string;
  kind: string;
  reference: string;
  detail: string;
  project_id: string | null;
  project_name: string;
  submitted_at: string | null;
  status_label: string;
}

/** Where a new or changed row is in use (JB146); only what may be set is sent. */
export interface DocumentTaxonomyScopePayload {
  project?: string | null;
  all_projects?: boolean;
  assigned_projects?: string[];
}

export interface DocumentCategoryPayload extends DocumentTaxonomyScopePayload {
  code: string;
  name: string;
  /** 中文名称 / 英文名称 (JB323): at least one. */
  name_zh?: string;
  name_en?: string;
  description?: string;
  is_active?: boolean;
}

export interface DocumentSubcategoryPayload extends DocumentTaxonomyScopePayload {
  category: string;
  code: string;
  name: string;
  /** 中文名称 / 英文名称 (JB323): at least one. */
  name_zh?: string;
  name_en?: string;
  description?: string;
  is_active?: boolean;
  needs_inspection?: boolean;
}

/** One inspection result (J11, J12-7..J12-12): filed once, never changed. */
export interface InspectionInfo {
  id: string;
  document: string;
  document_no: string;
  target: "EQUIPMENT" | "MATERIAL";
  equipment: string | null;
  equipment_name: string;
  /** The machine's number (`site_no`, else `code`); "" for a material (JB196). */
  equipment_no?: string;
  material: string | null;
  material_name: string;
  spec: string | null;
  spec_name: string;
  receipt: string | null;
  inspection_no: string;
  inspected_on: string;
  inspector: string;
  /** Materials: the one result. Machines carry theirs on each item (JB54). */
  result?: "PASS" | "FAIL";
  report_date: string | null;
  valid_until: string | null;
  /** The report running out within 30 days, or out (Q11-3). */
  expiry: "EXPIRING" | "EXPIRED" | null;
  created_by_name: string;
  created_at: string;
  /** JB330: 备注 typed with the 设备检验 ("" for older ones). */
  note?: string;
  /** JB330: 有效 / 30 天内到期 / 已过期 / 不合格. */
  validity?: InspectionValidity;
  /** JB330: 「系统自动记录确认人及确认时间」 - who archived its document, when. */
  confirmed_by_name?: string;
  confirmed_at?: string | null;
  document_status?: string;
  /** JB334: the material sample this test report is for. */
  sample?: string | null;
  sample_no?: string;
  receipt_no?: string;
}

export type InspectionValidity = "VALID" | "EXPIRING" | "EXPIRED" | "FAIL";

/** JB330: one inspection with its document's files (设备档案's history). */
export interface InspectionWithFiles extends InspectionInfo {
  files: DocumentVersion[];
}

/** JB330 / JB334: what 【确认归档】 of a 设备检验 / 材料检测 answers. */
export interface InspectionFiled {
  document: DocumentDetail;
  inspections: InspectionWithFiles[];
}

export interface InspectionPayload {
  target: "EQUIPMENT" | "MATERIAL";
  /** Several machines, or several materials: one result each, same report.
   *  A machine carries its own 合格 / 不合格 (JB54). */
  items?: Array<{ equipment?: string; material?: string; spec?: string; receipt?: string; result?: "PASS" | "FAIL" }>;
  equipment?: string;
  material?: string;
  spec?: string;
  inspection_no: string;
  inspected_on: string;
  inspector: string;
  /** Materials: the one result. Machines carry theirs on each item (JB54). */
  result?: "PASS" | "FAIL";
  report_date?: string;
  valid_until?: string;
}

export interface DocumentPayload {
  reference_no?: string;
  title: string;
  description?: string;
  keywords?: string;
  project?: string | null;
  category: string;
  subcategory?: string | null;
}

export type ApprovalStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "APPROVED"
  | "REJECTED"
  | "RETURNED"
  | "CLOSED";

export type ApprovalActionType =
  | "SUBMIT"
  | "REVIEW"
  | "APPROVE"
  | "REJECT"
  | "RETURN"
  | "CLOSE";

export interface ApprovalAction {
  id: string;
  sequence: number;
  action: ApprovalActionType;
  from_status: ApprovalStatus;
  to_status: ApprovalStatus;
  comment: string;
  metadata: Record<string, unknown>;
  acted_by: string;
  acted_by_name: string;
  created_at: string;
}

export interface ApprovalRecord {
  id: string;
  /** Waits for this reader's decision - the sidebar counts it (2026-10-09). */
  needs_action?: boolean;
  approval_no: string;
  resource_type: string;
  resource_id: string;
  resource_label: string;
  title: string;
  description: string;
  metadata: Record<string, unknown>;
  /** The approval chain it follows; null means it runs as a single step. */
  workflow_template: string | null;
  project: string | null;
  project_name: string | null;
  status: ApprovalStatus;
  requested_by: string;
  requested_by_name: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  submitted_at: string | null;
  decided_at: string | null;
  closed_at: string | null;
  /** Present on list/detail queries; create responses may omit the annotation. */
  action_count?: number;
  created_at: string;
  updated_at: string;
}

export interface ApprovalDetail extends ApprovalRecord {
  actions: ApprovalAction[];
}

export interface ApprovalPayload {
  resource_type: string;
  resource_id: string;
  resource_label?: string;
  title: string;
  description?: string;
  metadata?: Record<string, unknown>;
  project?: string | null;
  assigned_to?: string | null;
  /** null lets the API pick the chain configured for the record type. */
  workflow_template?: string | null;
}

export interface ApprovalTransitionPayload {
  action: ApprovalActionType;
  comment?: string;
  metadata?: Record<string, unknown>;
}

export interface ApprovalHistory {
  count: number;
  results: ApprovalAction[];
}

/**
 * One rung of an approval chain.
 *
 * A step names either a specific reviewer or a role, never both. With no
 * template configured at all the backend falls back to "anyone holding the
 * review permission may approve, in one step" — which is why a chain that
 * exists only in the customer's expectations looks like it is working.
 */
export interface WorkflowStep {
  id: string;
  template: string;
  sequence: number;
  name: string;
  reviewer_user: string | null;
  reviewer_user_name: string | null;
  reviewer_role: string | null;
  reviewer_role_name: string | null;
  is_required: boolean;
  created_at: string;
  updated_at: string;
}

export interface WorkflowStepPayload {
  sequence: number;
  name: string;
  reviewer_user?: string | null;
  reviewer_role?: string | null;
  is_required?: boolean;
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  resource_type: string;
  description: string;
  project: string | null;
  project_name: string | null;
  version: number;
  is_active: boolean;
  step_count?: number;
  created_at: string;
  updated_at: string;
}

export interface WorkflowTemplateDetail extends WorkflowTemplate {
  steps: WorkflowStep[];
}

export interface WorkflowTemplatePayload {
  name: string;
  resource_type: string;
  description?: string;
  project?: string | null;
  version?: number;
  is_active?: boolean;
}
