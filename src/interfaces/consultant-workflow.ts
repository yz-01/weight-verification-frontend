import type { RecordedBy } from "@/interfaces/recorder";

export type ProjectOptionCategory =
  | "APPLICATION_TYPE"
  | "DISCIPLINE"
  | "WORK_TYPE"
  | "PRIORITY"
  | "ATTACHMENT_TYPE";

export interface ProjectApplicationOption {
  id: string;
  project: string;
  category: ProjectOptionCategory;
  code: string;
  label: string;
  is_default: boolean;
  is_active: boolean;
  sort_order: number;
}

export type WorkflowReviewerKind = "USER" | "ROLE" | "CONSULTANT";

export interface ConsultantWorkflowStep {
  id: string;
  workflow: string;
  project: string;
  sequence: number;
  name: string;
  reviewer_kind: WorkflowReviewerKind;
  reviewer_user: string | null;
  reviewer_user_name: string | null;
  reviewer_role: string | null;
  reviewer_role_name: string | null;
  requires_signature: boolean;
  requires_stamp: boolean;
}

export interface ConsultantWorkflow {
  id: string;
  project: string;
  project_name: string;
  name: string;
  application_type: string | null;
  application_type_label: string | null;
  description: string;
  is_default: boolean;
  is_active: boolean;
  steps: ConsultantWorkflowStep[];
  /** Something has been filed here, so the project and type are fixed. */
  has_applications: boolean;
  /** Something has been submitted, so the approval route is part of the record. */
  steps_locked: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConsultantGrantOption {
  id: string;
  organization: string;
  organization_name: string;
  consultant: string;
  consultant_name: string;
  consultant_email: string;
  project: string;
  project_name: string;
  project_code: string;
  /** JB210 (客户 11-16): the module ticks head office chose on this project. */
  modules: string[];
  /** JB225 (客户 11-19 事项 5): the ticked items of 材料管理 / 工程进度. Absent before JB225. */
  sub_modules?: string[];
  /** The three options only: 顾问申请 查看 / 审批 and 导出 (JB210). */
  permissions: string[];
  /** What the ticks and options open, for display (JB210). */
  effective_permissions?: string[];
  is_active: boolean;
  is_current: boolean;
}

/**
 * A consultant open on one of the reader's projects right now (JB176) - what
 * a project user reads on 「顾问账号与项目授权」. Only head office opens them.
 */
export interface OpenConsultant {
  project: string;
  project_code: string;
  project_name: string;
  consultant: string;
  consultant_name: string;
  consultant_email: string;
  organization_name: string;
  valid_until: string | null;
}

export interface ConsultantOrganizationOption {
  id: string;
  name: string;
  registration_no: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
  /** Printed top right on the A4 application form (2026-10 C1). */
  logo?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConsultantOrganizationPayload {
  name: string;
  registration_no?: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  address?: string;
  is_active?: boolean;
}

export interface ConsultantOrganizationMember {
  id: string;
  organization: string;
  organization_name: string;
  consultant: string;
  consultant_name: string;
  consultant_email: string;
  consultant_phone: string;
  consultant_status: "INVITED" | "ACTIVE" | "SUSPENDED";
  job_title: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ConsultantAccountPayload {
  organization: string;
  email: string;
  full_name: string;
  phone?: string;
  job_title?: string;
  language: "en" | "zh" | "zh-TW" | "ms";
}

export interface ConsultantProjectAccessGrant extends ConsultantGrantOption {
  valid_from: string;
  valid_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface ConsultantGrantPayload {
  organization: string;
  consultant: string;
  project: string;
  /** JB210: the module ticks; `permissions` carries the three options. */
  modules: string[];
  /** JB225: the ticked items of 材料管理 / 工程进度. */
  sub_modules: string[];
  permissions: string[];
  valid_from: string;
  valid_until?: string | null;
  is_active: boolean;
}

export interface WorkflowReviewerChoices {
  users: Array<{ id: string; name: string; role: string }>;
  roles: Array<{ id: string; name: string }>;
}

export type ConsultantApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "APPROVED"
  | "APPROVED_WITH_REMEDIAL"
  | "REJECTED"
  | "REVISE_RESUBMIT"
  | "ARCHIVED"
  /** JB236: the consultant accepted every remedial item - 「整改验收通过」. */
  | "REMEDIAL_ACCEPTED"
  /** JB346c: taken back by the office - its consultant lost access. */
  | "WITHDRAWN";

export interface ApplicationAttachment {
  id: string;
  category: string;
  /** ``null`` when ``api_file`` is set (JB228): see there. */
  file: string | null;
  /** JB228: for a consultant, a record's 完整证据 copy (J22) is served by the
   *  API - the record as it is now, without the builder's internal talk - so
   *  it opens through the signed-in download, never a stored link. */
  api_file?: string;
  watermarked_file?: string | null;
  original_name: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  note: string;
  created_at: string;
}

export interface ApplicationEvidenceLink {
  id: string;
  evidence: string;
  evidence_kind: string;
  evidence_file: string;
  evidence_watermarked_file: string | null;
  original_filename: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
  photographer_name: string | null;
  sha256: string;
  caption: string;
  sort_order: number;
  /** JB269 (QA2): the photo's record, named as the picker names it. */
  source_model?: string;
  record_type?: string;
  record_reference?: string;
  record_title?: string;
}

export interface ApplicationReviewStep {
  id: string;
  sequence: number;
  name: string;
  reviewer_kind: WorkflowReviewerKind;
  reviewer_user: string | null;
  reviewer_user_name: string | null;
  reviewer_role: string | null;
  reviewer_role_name: string | null;
  requires_signature: boolean;
  requires_stamp: boolean;
  status: "WAITING" | "CURRENT" | "APPROVED" | "APPROVED_WITH_REMEDIAL" | "REJECTED" | "REVISE_RESUBMIT" | "SKIPPED";
  decided_by: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
}

export interface ApplicationApprovalAction {
  id: string;
  step: string;
  step_name: string;
  step_sequence: number;
  decision: "APPROVE" | "APPROVE_WITH_REMEDIAL" | "REJECT" | "REVISE_RESUBMIT";
  remarks: string;
  acted_by: string;
  actor_name: string;
  actor_role: string;
  acted_at: string;
  /** Empty when the consultant signed by uploading their signed form (B). */
  signature_snapshot: string | null;
  stamp_snapshot: string | null;
  /** `APPROVAL_PIN`, or one of the signed-form methods (B, 2026-10-10). */
  authentication_method?: string;
}

export interface ApplicationArchiveEntry {
  id: string;
  kind: "APPLICATION" | "APPROVAL" | "FINAL_REPORT" | "CONSULTANT_FORM" | "REMEDIAL_ACCEPTANCE";
  title: string;
  /** For `CONSULTANT_FORM`: see `ConsultantFormArchiveSnapshot`. */
  snapshot?: Record<string, unknown>;
  file: string | null;
  sha256: string;
  archived_at: string;
}

export interface ApplicationRelatedRecord {
  type: string;
  type_label: string;
  record_id: string;
  reference: string;
  title: string;
  date: string | null;
  created_by_name: string;
  href: string;
  source_model: string;
  /** The linked photos that bring this record here (E6). */
  evidence_link_ids: string[];
  /** False for the application's own origin and schedule activity. */
  removable: boolean;
}

export interface ApplicationRelatedRecordGroup {
  key: string;
  label: string;
  records: ApplicationRelatedRecord[];
}

export interface ApplicationRevisionSummary {
  id: string;
  application_no: string;
  revision: number;
  status: ConsultantApplicationStatus;
  submitted_at: string | null;
  finalized_at: string | null;
  archived_at: string | null;
  final_decision: string;
  is_current: boolean;
}

/**
 * One piece of work owed after an approval given on condition.
 *
 * `is_overdue` is the server's answer, not a date comparison done here: an
 * item closed after its date is not overdue, and two screens computing that
 * rule separately is how they end up disagreeing.
 */
export interface RemedialItem {
  id: string;
  application: string;
  description: string;
  assigned_to: string | null;
  assigned_to_name: string | null;
  due_on: string | null;
  /**
   * JB236: OPEN → SUBMITTED (待顾问复核) → ACCEPTED (整改合格), or RETURNED
   * (退回继续整改) and SUBMITTED again. CLOSED: the old single step, kept on
   * items outside a remedial approval.
   */
  status: RemedialItemStatus;
  is_overdue: boolean;
  closure_note: string;
  evidence: string[];
  /** The files it was closed with, to look at (JB203W, walk F-8). */
  evidence_files?: RemedialEvidenceFile[];
  closed_at: string | null;
  closed_by: string | null;
  closed_by_name: string | null;
  /** Who listed it (JB200). */
  created_by_name: string | null;
  created_by?: string | null;
  /** JB236: every submission and review, oldest first. */
  rounds?: RemedialRound[];
  /** JB236: this reader is the one to press 整改合格 / 退回继续整改. */
  can_review?: boolean;
  /** JB236: who reviews it now (while it waits for review). */
  reviewer_names?: string[];
  created_at: string;
  updated_at: string;
}

export type RemedialItemStatus = "OPEN" | "SUBMITTED" | "RETURNED" | "ACCEPTED" | "CLOSED";

/** One submission or review of a remedial item, written once (JB236). */
export interface RemedialRound {
  id: string;
  number: number;
  event: "SUBMITTED" | "ACCEPTED" | "RETURNED";
  note: string;
  evidence_files: RemedialEvidenceFile[];
  actor: string;
  actor_name: string;
  acted_at: string;
}

/** One file a remedial item was closed with: the photo, or a document. */
export interface RemedialEvidenceFile {
  id: string;
  kind: string;
  file: string;
  watermarked_file: string | null;
  original_filename: string;
  content_type: string;
  captured_at: string | null;
}

export interface ConsultantApplication extends RecordedBy {
  /** JB346c: false while the consultant it names has no access to the project. */
  consultant_has_access?: boolean;
  /** JB346c 「撤回申请」. */
  withdrawn_at?: string | null;
  withdrawn_reason?: string;
  /** Waits for this reader's review - the sidebar counts it (2026-10-09). */
  needs_action?: boolean;
  /** The first photograph's watermarked thumbnail, or null (E3). */
  cover_photo_url?: string | null;
  /** How many photographs the record has (E3). */
  photo_count?: number;
  id: string;
  application_no: string;
  root_reference: string;
  revision: number;
  previous_revision: string | null;
  company_name: string;
  project: string;
  project_name: string;
  /** Under the short number in the list (2026-10 D4). */
  project_code?: string;
  project_address: string;
  workflow: string | null;
  workflow_name: string | null;
  template_version: string | null;
  template_name: string | null;
  template_version_number: number | null;
  template_field_schema: Array<{
    key: string;
    label: string;
    required?: boolean;
    type?: string;
  }>;
  template_required_attachment_codes: string[];
  schedule_task: string | null;
  schedule_task_name: string | null;
  schedule_task_wbs: string | null;
  source_field_task: string | null;
  source_field_task_title: string | null;
  /** Who on site raised it, and the manager who sent it on (B15). */
  source_submitted_by_name?: string | null;
  source_submitted_at?: string | null;
  forwarded_by_name?: string | null;
  forwarded_at?: string | null;
  status: ConsultantApplicationStatus;
  application_date: string;
  application_type: string;
  application_type_label: string;
  /** Decides which fields the form and the A4 page show (2026-10 C1). */
  application_type_code?: string;
  application_type_custom: string;
  /** Optional since 2026-10 (C1): the four new types need none of the three. */
  discipline: string | null;
  discipline_label: string | null;
  discipline_custom: string;
  /**
   * The other trades and activities this one inspection also covers. Both
   * customer forms tick a list; the single fields above are the primary
   * choice, which the reference number and the report header read.
   */
  additional_disciplines: string[];
  additional_discipline_labels: string[];
  additional_work_types: string[];
  additional_work_type_labels: string[];
  /** The zone the inspection window was agreed in, stamped at creation. */
  inspection_timezone: string;
  /** Work owed after a conditional approval, and how it was discharged. */
  remedial_items: RemedialItem[];
  work_type: string | null;
  work_type_label: string | null;
  work_type_custom: string;
  priority: string | null;
  priority_label: string | null;
  priority_custom: string;
  applicant_name: string;
  consultant_organization: string;
  consultant_organization_name: string;
  consultant: string;
  consultant_name: string;
  location: string;
  component: string;
  description: string;
  remarks: string;
  required_at: string | null;
  inspection_start_at: string | null;
  inspection_end_at: string | null;
  drawing_no: string;
  drawing_revision: string;
  itp_no: string;
  checklist_reference: string;
  inspection_category: "R" | "S" | "W" | "H" | "";
  custom_fields: Record<string, string>;
  submitted_at: string | null;
  received_at: string | null;
  received_by: string | null;
  received_by_name: string | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  acknowledged_by_name: string | null;
  finalized_at: string | null;
  archived_at: string | null;
  final_decision: string;
  final_remarks: string;
  final_report: string | null;
  final_report_sha256: string;
  verification_code: string;
  is_locked: boolean;
  /** JB25: the draft's 【确认归档】 - set, it may be sent, printed and exported. */
  is_confirmed?: boolean;
  confirmed_at?: string | null;
  confirmed_by_name?: string | null;
  /**
   * B, the consultant's own form (2026-10-10): the blank version chosen, or
   * null for the form MSE Trace draws (A, the default).
   */
  consultant_form_version?: string | null;
  consultant_form?: ApplicationConsultantForm | null;
  /** The filled form, and the signed final versions the consultant uploaded. */
  form_files?: ApplicationFormFile[];
  attachments: ApplicationAttachment[];
  evidence_links: ApplicationEvidenceLink[];
  review_steps: ApplicationReviewStep[];
  approval_actions: ApplicationApprovalAction[];
  archive_entries: ApplicationArchiveEntry[];
  revision_chain: ApplicationRevisionSummary[];
  related_record_groups: ApplicationRelatedRecordGroup[];
  created_at: string;
  updated_at: string;
}

export interface ConsultantDashboardRow {
  id: string;
  application_no: string;
  project: string;
  project_name: string;
  application_type: string;
  status: ConsultantApplicationStatus;
  priority: string;
  applicant_name: string;
  consultant_name: string;
  required_at: string | null;
  submitted_at: string | null;
  updated_at: string;
  current_step: string;
  latest_decision: string;
  latest_decision_at: string | null;
}

export interface ConsultantDashboardData {
  generated_at: string;
  summary: {
    pending: number;
    draft: number;
    in_approval: number;
    final_reports: number;
    archived: number;
    today: number;
    approved: number;
    returned: number;
    due_soon: number;
    /** JB236: applications with remedial results waiting for this reader's review. */
    remedial_review?: number;
  };
  pending: ConsultantDashboardRow[];
  due_soon: ConsultantDashboardRow[];
  recent_decisions: ConsultantDashboardRow[];
}

/** What the project's site evidence can be filtered by, each with its count (I40). */
export interface EvidenceFilterOptions {
  modules: { value: string; count: number }[];
  kinds: { value: string; count: number }[];
  /** `label`: the name in the reader's language (JB323); `value` is what the filter sends. */
  categories: {
    value: string;
    label?: string;
    count: number;
    subcategories: { value: string; label?: string; count: number }[];
  }[];
  uploaders: { value: string; label: string; count: number }[];
}

export interface EvidenceCandidate {
  id: string;
  kind: string;
  file: string;
  watermarked_file?: string | null;
  original_filename: string;
  captured_at: string;
  latitude: string | null;
  longitude: string | null;
  photographer_name: string | null;
  sha256: string;
  source_model: string;
  source_id: string;
  field_name?: string;
  project_name?: string | null;
  metadata?: Record<string, unknown>;
  watermark_text?: string;
  record_key: string;
  record_type: string;
  record_type_label: string;
  record_id: string;
  record_reference: string;
  record_title: string;
  record_date: string | null;
  record_uploader: string | null;
  category: string;
  subcategory: string;
  /** JB269: the material's specification(s), joined; empty elsewhere. */
  record_spec?: string;
  /** JB269: the small stamped copy for the row; null for a document. */
  thumbnail_url?: string | null;
}

export interface ConsultantApplicationPayload {
  project: string;
  workflow: string;
  template_version?: string | null;
  /** B: the consultant's own form version; null for the standard form. */
  consultant_form_version?: string | null;
  schedule_task?: string | null;
  source_field_task?: string | null;
  /**
   * The photos of `source_field_task` ticked in 「待整理现场资料」 (C1); only
   * these are linked to the new draft. Absent links all of them.
   */
  source_photos?: string[];
  application_type: string;
  application_type_custom?: string;
  discipline: string | null;
  discipline_custom?: string;
  additional_disciplines?: string[];
  additional_work_types?: string[];
  work_type: string | null;
  work_type_custom?: string;
  priority: string | null;
  priority_custom?: string;
  consultant_organization: string;
  consultant: string;
  location: string;
  component: string;
  description: string;
  remarks?: string;
  required_at?: string | null;
  inspection_start_at?: string | null;
  inspection_end_at?: string | null;
  drawing_no?: string;
  drawing_revision?: string;
  itp_no?: string;
  checklist_reference?: string;
  inspection_category?: "R" | "S" | "W" | "H" | "";
  custom_fields?: Record<string, string>;
}

export interface ApplicationTemplateVersion {
  id: string;
  template: string;
  project: string;
  version: number;
  template_snapshot: Record<string, string>;
  field_schema: Array<{ key: string; label: string; required?: boolean; type?: string }>;
  required_attachment_codes: string[];
  report_mapping: Record<string, string>;
  change_note: string;
  created_at: string;
}

export interface ApplicationTemplate {
  id: string;
  project: string;
  code: string;
  name: string;
  application_type: string | null;
  application_type_label: string | null;
  description: string;
  numbering_pattern: string;
  current_version: number;
  is_active: boolean;
  versions: ApplicationTemplateVersion[];
  created_at: string;
  updated_at: string;
}

export interface ApplicationTemplatePayload {
  project: string;
  code: string;
  name: string;
  application_type?: string | null;
  description?: string;
  numbering_pattern: string;
  field_schema?: ApplicationTemplateVersion["field_schema"];
  required_attachment_codes?: string[];
  report_mapping?: Record<string, string>;
  change_note: string;
  is_active?: boolean;
}

export interface ApprovalCredential {
  signature: string;
  stamp: string | null;
  is_active: boolean;
  /** A PIN is on file and in force: leaving the PIN empty keeps it (JB203-11). */
  has_pin?: boolean;
  created_at: string;
  updated_at: string;
}

export interface ApplicationVerification {
  application_no: string;
  revision: number;
  company_name: string;
  project_name: string;
  application_type: string;
  consultant_company: string;
  consultant_name: string;
  decision: string;
  finalized_at: string;
  sha256: string;
  verification_code: string;
}

/** B. 顾问自有表格: one uploaded blank form (2026-10-10). */
export interface ConsultantFormTemplateVersion {
  id: string;
  template: string;
  version: number;
  original_name: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  change_note: string;
  /** What the browser may show it as; null for Word / Excel (read here). */
  preview_type: string | null;
  created_by_name: string | null;
  created_at: string;
}

/** B. 顾问自有表格 in 「RFI 表格模板」: what it is bound to, and its versions. */
export interface ConsultantFormTemplate {
  id: string;
  name: string;
  /** null: every project of the company. */
  project: string | null;
  project_name: string | null;
  consultant_organization: string;
  consultant_organization_name: string;
  /** The application type's code; empty: every type. */
  application_type_code: string;
  description: string;
  current_version: number;
  is_active: boolean;
  versions: ConsultantFormTemplateVersion[];
  application_count: number;
  created_at: string;
  updated_at: string;
}

/** A consultant's own form an application may be filled in on. */
export interface ConsultantFormChoice {
  version_id: string;
  form_id: string;
  name: string;
  version: number;
  original_name: string;
  preview_type: string | null;
  for_project: boolean;
  application_type_code: string;
}

/** The consultant's own form an application is filled in on. */
export interface ApplicationConsultantForm {
  id: string;
  name: string;
  version_id: string;
  version: number;
  original_name: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  preview_type: string | null;
  /** A newer blank form exists; this application keeps its own. */
  newer_version: number | null;
}

export interface ApplicationFormFile {
  id: string;
  /** FILLED by the applicant; SIGNED, the consultant's signed final version. */
  kind: "FILLED" | "SIGNED";
  original_name: string;
  content_type: string;
  byte_size: number;
  sha256: string;
  preview_type: string | null;
  approval_action: string | null;
  uploaded_by_name: string | null;
  created_at: string;
}

/** What the archive keeps of a B application (`CONSULTANT_FORM`). */
export interface ConsultantFormArchiveSnapshot {
  form?: {
    name: string;
    version: number;
    consultant_organization: string;
    blank_form: { name: string; sha256: string };
  };
  filled_form?: { name: string; sha256: string; uploaded_by: string; uploaded_at: string | null } | null;
  final_versions?: Array<{ name: string; sha256: string; uploaded_by: string; uploaded_at: string | null }>;
  decisions?: Array<{
    step: string;
    decision: ApplicationApprovalAction["decision"];
    approver: string;
    approver_role: string;
    acted_at: string | null;
    remarks: string;
    signed_with: string;
  }>;
}
