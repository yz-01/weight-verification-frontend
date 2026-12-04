import type { ListQuery, Paginated } from "@/interfaces/api";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";
import type {
  ApplicationAttachment,
  ApprovalCredential,
  ApplicationTemplate,
  ApplicationTemplatePayload,
  ApplicationTemplateVersion,
  ApplicationVerification,
  ConsultantApplication,
  ConsultantDashboardData,
  ConsultantApplicationPayload,
  ConsultantFormChoice,
  ConsultantFormTemplate,
  ConsultantFormTemplateVersion,
  ConsultantAccountPayload,
  ConsultantGrantPayload,
  ConsultantGrantOption,
  ConsultantOrganizationOption,
  ConsultantOrganizationMember,
  ConsultantOrganizationPayload,
  ConsultantProjectAccessGrant,
  ConsultantWorkflow,
  ConsultantWorkflowStep,
  EvidenceCandidate,
  EvidenceFilterOptions,
  OpenConsultant,
  ProjectApplicationOption,
  ProjectOptionCategory,
  RemedialItem,
  WorkflowReviewerKind,
  WorkflowReviewerChoices,
} from "@/interfaces/consultant-workflow";
import type { ReceiptConsultantApproval } from "@/interfaces/contractor";
import type { DocumentSystemFileInfo } from "@/interfaces/document-workflow";

/** One 文件管理 file a consultant application may take (J22). */
export interface ApplicationDocumentCandidate {
  id: string;
  document_no: string;
  title: string;
  category_name: string;
  subcategory_name: string;
  latest_version: { id: string; original_name: string } | null;
  system_files: DocumentSystemFileInfo[];
}
import { uploadEach, type BatchResult } from "@/lib/attachment-batch";
import { api, download, fetchAsFile, fetchObjectUrl, toastSuccess } from "@/services/api-client";
import type { PinIdentity } from "@/services/sign-off.service";

export const getApplicationOptions = (
  project: string,
  category?: ProjectOptionCategory,
  /**
   * `"false"`: the switched-off options too (JB203-3) - only 「表单选项」 asks,
   * so 「可选」 can be turned back on. Every picker leaves it out.
   */
  active?: "false",
) =>
  api.list<ProjectApplicationOption>(
    "/api/consultant-application-options/get_options/",
    { project, category, page_size: 200, ...(active ? { active } : {}) },
  );

export const createApplicationOption = async (payload: {
  project: string;
  category: ProjectOptionCategory;
  code: string;
  label: string;
  is_active: boolean;
  sort_order: number;
}) => {
  const row = await api.post<ProjectApplicationOption>(
    "/api/consultant-application-options/create_option/",
    payload,
  );
  toastSuccess("consultantWorkflow.toast.optionSaved");
  return row;
};

/**
 * Correct an option already in the list.
 *
 * The list is seeded once per project and then added to from the application
 * form, so a mistyped label survives every application filed after it. This
 * is the only way to fix one, and turning an option off is how a retired one
 * stops being offered without rewriting what was filed under it.
 */
export const updateApplicationOption = async (
  id: string,
  payload: Partial<Pick<ProjectApplicationOption, "label" | "is_active" | "sort_order">>,
) => {
  const row = await api.patch<ProjectApplicationOption>(
    `/api/consultant-application-options/${id}/update_option/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.optionSaved");
  return row;
};

export const getConsultantWorkflows = (query: ListQuery = {}) =>
  api.list<ConsultantWorkflow>("/api/consultant-workflows/get_workflows/", query);

export const getApplicationTemplates = (query: ListQuery = {}) =>
  api.list<ApplicationTemplate>(
    "/api/consultant-application-templates/get_templates/",
    query,
  );

export const createApplicationTemplate = async (
  payload: ApplicationTemplatePayload,
) => {
  const row = await api.post<ApplicationTemplate>(
    "/api/consultant-application-templates/create_template/",
    payload,
  );
  toastSuccess("consultantWorkflow.toast.templateSaved");
  return row;
};

export const createApplicationTemplateVersion = async (
  id: string,
  payload: Pick<ApplicationTemplatePayload, "field_schema" | "required_attachment_codes" | "report_mapping" | "change_note">,
) => {
  const row = await api.post<ApplicationTemplateVersion>(
    `/api/consultant-application-templates/${id}/create_version/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.templateVersionSaved");
  return row;
};

/**
 * Edit a template's own details - not its form.
 *
 * The fields applicants fill in are versioned separately, because changing
 * them would change what an already-filed application meant. Everything here
 * is the label on the outside: name, description, numbering, whether it is
 * still offered.
 */
export const updateApplicationTemplate = async (
  id: string,
  payload: Partial<Omit<ApplicationTemplatePayload, "project" | "field_schema" | "required_attachment_codes" | "report_mapping" | "change_note">> & {
    is_active?: boolean;
  },
) => {
  const row = await api.patch<ApplicationTemplate>(
    `/api/consultant-application-templates/${id}/update_template/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.templateSaved");
  return row;
};

export const createConsultantWorkflow = async (payload: {
  project: string;
  name: string;
  application_type: string | null;
  description: string;
  is_default: boolean;
  is_active: boolean;
}) => {
  const row = await api.post<ConsultantWorkflow>(
    "/api/consultant-workflows/create_workflow/",
    payload,
  );
  toastSuccess("consultantWorkflow.toast.workflowSaved");
  return row;
};

/**
 * Edit a workflow's own details.
 *
 * ``application_type`` is only accepted while nothing has been filed against
 * the workflow - the API answers 409 once something has, because the
 * applications already filed would otherwise describe a route that never
 * existed. The console reads ``has_applications`` and leaves the field out.
 */
export const updateConsultantWorkflow = async (
  id: string,
  payload: Partial<
    Pick<
      ConsultantWorkflow,
      "name" | "description" | "is_default" | "is_active" | "application_type"
    >
  >,
) => {
  const row = await api.patch<ConsultantWorkflow>(
    `/api/consultant-workflows/${id}/update_workflow/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.workflowSaved");
  return row;
};

export const addConsultantWorkflowStep = async (
  workflowId: string,
  payload: {
    sequence: number;
    name: string;
    reviewer_kind: WorkflowReviewerKind;
    reviewer_user?: string | null;
    reviewer_role?: string | null;
    requires_signature: boolean;
    requires_stamp: boolean;
  },
) => {
  const row = await api.post<ConsultantWorkflowStep>(
    `/api/consultant-workflows/${workflowId}/add_step/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.stepSaved");
  return row;
};

/**
 * Edit one step of an approval route.
 *
 * Refused with 409 once any application on this workflow has been submitted:
 * from that point the route is part of the record. ``steps_locked`` says so
 * ahead of time, and the console leaves the control out rather than offer a
 * button that always fails.
 */
export const updateConsultantWorkflowStep = async (
  workflowId: string,
  stepId: string,
  payload: Partial<ConsultantWorkflowStep>,
) => {
  const row = await api.patch<ConsultantWorkflowStep>(
    `/api/consultant-workflows/${workflowId}/update_step/`,
    { ...payload, step: stepId },
  );
  toastSuccess("consultantWorkflow.toast.stepSaved");
  return row;
};

export const deleteConsultantWorkflowStep = async (
  workflowId: string,
  stepId: string,
) => {
  await api.post(`/api/consultant-workflows/${workflowId}/delete_step/`, {
    step: stepId,
  });
  toastSuccess("consultantWorkflow.toast.stepRemoved");
};

export const getConsultantApplications = (
  query: ListQuery = {},
): Promise<Paginated<ConsultantApplication>> =>
  api.list<ConsultantApplication>(
    "/api/consultant-applications/get_applications/",
    query,
  );

/** The 申请类型 filter's choices (JB311): the types the reader's own applications use. */
export const getApplicationTypeChoices = (project?: string) =>
  api.get<{ results: Array<{ code: string; label: string }> }>(
    "/api/consultant-applications/get_type_choices/",
    project ? { project } : undefined,
  );

export const getConsultantDashboard = (project?: string) =>
  api.get<ConsultantDashboardData>(
    "/api/consultant-applications/get_dashboard/",
    project ? { project } : undefined,
  );

export const getConsultantApplication = (id: string) =>
  api.get<ConsultantApplication>(
    `/api/consultant-applications/${id}/get_application/`,
  );

export const createConsultantApplication = async (
  payload: ConsultantApplicationPayload,
) => {
  const row = await api.post<ConsultantApplication>(
    "/api/consultant-applications/create_application/",
    payload,
  );
  toastSuccess("consultantWorkflow.toast.draftSaved");
  return row;
};

export const updateConsultantApplication = async (
  id: string,
  payload: Partial<ConsultantApplicationPayload>,
) => {
  const row = await api.patch<ConsultantApplication>(
    `/api/consultant-applications/${id}/update_application/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.draftSaved");
  return row;
};

/**
 * 「A4 预览」 (JB163, 客户 11-10 晚上 第十一批 第二段): which application the
 * preview draws. `saved` is an application as it is (a draft too); `draft` a
 * draft with the edits still on screen; `new` one still being filled in. The
 * last two are posted exactly as the save would post them and are never
 * saved by the preview.
 */
export type ApplicationFormPreviewSource =
  | { kind: "saved"; id: string }
  | { kind: "draft"; id: string; payload: Partial<ConsultantApplicationPayload> }
  | { kind: "new"; payload: ConsultantApplicationPayload };

/** What the preview needs to lay its pages out (`?output=json`). */
export interface ApplicationFormPreviewInfo {
  application_no: string;
  /** Not saved yet: the number the draft gets if saved now. */
  number_provisional: boolean;
  status: string;
  application_type_code: string;
  /** Every page of the preview PDF. */
  pages: number;
  /** The application form's own pages (the form is one A4 page). */
  form_pages: number;
  /** B, the consultant's own form, after the application form - or null. */
  consultant_form: {
    name: string;
    version: number;
    file_name: string;
    /** FILLED: the filled-in form uploaded; BLANK: the blank one, not filled in yet. */
    source: "FILLED" | "BLANK";
    pages: number;
  } | null;
}

export const getApplicationFormPreviewInfo = (source: ApplicationFormPreviewSource) => {
  const query = { output: "json" };
  if (source.kind === "saved") {
    return api.get<ApplicationFormPreviewInfo>(
      `/api/consultant-applications/${source.id}/form_preview/`,
      query,
      { silent: true },
    );
  }
  if (source.kind === "draft") {
    return api.post<ApplicationFormPreviewInfo>(
      `/api/consultant-applications/${source.id}/preview_draft_form/`,
      source.payload,
      { query, silent: true },
    );
  }
  return api.post<ApplicationFormPreviewInfo>(
    "/api/consultant-applications/preview_new_form/",
    source.payload,
    { query, silent: true },
  );
};

/**
 * One page of the preview as a picture (`png`, from page 1) - an in-page PDF
 * does not show on an iPhone - or the PDF itself. The caller revokes the URL.
 */
export const applicationFormPreviewObjectUrl = (
  source: ApplicationFormPreviewSource,
  output: "png" | "pdf",
  page = 1,
) => {
  const query = output === "png" ? { output, page } : { output };
  if (source.kind === "saved") {
    return fetchObjectUrl(`/api/consultant-applications/${source.id}/form_preview/`, {
      query,
      silent: true,
    });
  }
  if (source.kind === "draft") {
    return fetchObjectUrl(`/api/consultant-applications/${source.id}/preview_draft_form/`, {
      method: "POST",
      body: source.payload,
      query,
      silent: true,
    });
  }
  return fetchObjectUrl("/api/consultant-applications/preview_new_form/", {
    method: "POST",
    body: source.payload,
    query,
    silent: true,
  });
};

/** JB25: 【确认归档】 on a draft - locked from now on, and only then sent. */
export const confirmConsultantApplication = async (id: string) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/confirm_application/`,
    {},
  );
  toastSuccess("draftRecords.archivedToast");
  return row;
};

/** JB25: the trash can on a draft before 确认归档 - PIN, total. */
export const deleteConsultantApplication = async (id: string) => {
  await api.delete(`/api/consultant-applications/${id}/delete_application/`);
  toastSuccess("draftRecords.deleted");
};

export const submitConsultantApplication = async (id: string) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/submit_application/`,
    {},
  );
  toastSuccess("consultantWorkflow.toast.submitted");
  return row;
};

export const receiveConsultantApplication = async (id: string) =>
  api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/receive_application/`,
    {},
  ).then((row) => {
    toastSuccess("consultantWorkflow.toast.received");
    return row;
  });

export const acknowledgeConsultantApplication = async (id: string) =>
  api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/acknowledge_application/`,
    {},
  ).then((row) => {
    toastSuccess("consultantWorkflow.toast.acknowledged");
    return row;
  });

export const reviewConsultantApplication = async (
  id: string,
  payload: {
    decision: "APPROVE" | "APPROVE_WITH_REMEDIAL" | "REJECT" | "REVISE_RESUBMIT";
    remarks: string;
    /** Required for the e-signature; for a signed form when one is set up. */
    approval_pin?: string;
    /**
     * B, the consultant's own form (2026-10-10): `SIGNED_FORM` signs with
     * the uploaded `signed_form` instead of the e-signature.
     */
    signing?: "ESIGNATURE" | "SIGNED_FORM";
    signed_form?: File | null;
    /**
     * JB200: 「批准并要求整改」 lists the work in the decision, so the signed
     * final report prints it. Only with that decision.
     */
    remedial_items?: { description: string; due_on: string | null }[];
  },
) => {
  const { signed_form: signedForm, ...fields } = payload;
  let body: unknown = fields;
  if (signedForm) {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined || value === "") continue;
      // A list travels as one JSON value in a form post (JB200).
      data.append(key, Array.isArray(value) ? JSON.stringify(value) : value);
    }
    data.append("signed_form", signedForm);
    body = data;
  }
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/act/`,
    body,
  );
  toastSuccess("consultantWorkflow.toast.decisionSaved");
  return row;
};

export const createApplicationRevision = async (id: string) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/create_revision/`,
    {},
  );
  toastSuccess("consultantWorkflow.toast.revisionCreated");
  return row;
};

export const addApplicationAttachment = async (
  id: string,
  file: File,
  category: string,
  note: string,
  quiet = false,
) => {
  const data = new FormData();
  data.append("file", file);
  data.append("category", category);
  data.append("note", note);
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/add_attachment/`,
    data,
  );
  if (!quiet) toastSuccess("consultantWorkflow.toast.attachmentAdded");
  return row;
};

/**
 * Several files of one type, one call each (I40). A refused file does not stop
 * the rest; the caller keeps only `failed` to send again (nothing saved is
 * sent twice) and refreshes whatever happened.
 */
export const addApplicationAttachments = async (
  id: string,
  files: File[],
  category: string,
  note = "",
): Promise<BatchResult<File>> => {
  const result = await uploadEach(files, (file) =>
    addApplicationAttachment(id, file, category, note, true),
  );
  if (result.saved.length) toastSuccess("consultantWorkflow.toast.attachmentAdded");
  return result;
};

export const getApplicationEvidenceCandidates = (
  project: string,
  filters: { page?: number; search?: string; date_from?: string; date_to?: string; kind?: string; module?: string; category?: string; subcategory?: string; uploader?: string } = {},
) =>
  api.list<EvidenceCandidate>(
    "/api/consultant-applications/get_evidence_candidates/",
    { project, page_size: 100, ...filters },
  );

/**
 * JB268 (客户 11-26 事项 9): the counts follow what else is chosen - the
 * module, the dates, the keyword and the uploader - so 钢筋 (8) under
 * 材料进场 means eight of 材料进场's own.
 */
export const getEvidenceFilterOptions = (
  project: string,
  filters: { module?: string; date_from?: string; date_to?: string; search?: string; uploader?: string } = {},
) =>
  api.get<EvidenceFilterOptions>("/api/consultant-applications/get_evidence_filter_options/", { project, ...filters });

/**
 * 文件管理's files on the application's own project (J22, Q22-1): listed by
 * the application, so no 查看文件 permission is needed. A file the system
 * filed (only photographs, or a whole record - JB7) comes too.
 */
export const getApplicationDocumentCandidates = (application: string, search?: string) =>
  api.get<{ results: ApplicationDocumentCandidate[]; count: number }>(
    `/api/consultant-applications/${application}/document_candidates/`,
    { search: search || undefined },
  );

export const linkApplicationDocumentAttachment = async (
  id: string,
  version: string,
  category?: string,
  note?: string,
) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/link_document_attachment/`,
    { version, category, note },
  );
  toastSuccess("consultantWorkflow.toast.attachmentAdded");
  return row;
};

/**
 * Several archive files at once, in one request so the sign-off PIN is asked
 * once (J22, Q22-1). A file holding a whole record brings its photographs and
 * the record's complete evidence PDF (Q22-2).
 */
export const linkApplicationDocuments = async (
  id: string,
  documents: string[],
  category?: string,
  note?: string,
) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/link_document_attachment/`,
    { documents, category, note },
  );
  toastSuccess("consultantWorkflow.toast.attachmentAdded");
  return row;
};

export const linkApplicationEvidence = async (
  id: string,
  evidenceIds: string[],
  caption: string,
) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/link_evidence/`,
    { evidence_ids: evidenceIds, caption },
  );
  toastSuccess("consultantWorkflow.toast.evidenceLinked");
  return row;
};

// E6: a draft is a draft. Everything added to it can come off again or be
// corrected; once submitted the server answers 409
// (`consultant_application_locked`).

export const removeApplicationAttachment = async (id: string, attachment: string) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/remove_attachment/`,
    { attachment },
  );
  toastSuccess("consultantWorkflow.toast.attachmentRemoved");
  return row;
};

/** Change the type or note, and/or replace the file (the old one stays in the audit log). */
export const updateApplicationAttachment = async (
  id: string,
  attachment: string,
  changes: { category: string; note: string; file?: File | null },
) => {
  const data = new FormData();
  data.append("attachment", attachment);
  data.append("category", changes.category);
  data.append("note", changes.note);
  if (changes.file) data.append("file", changes.file);
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/update_attachment/`,
    data,
  );
  toastSuccess("consultantWorkflow.toast.attachmentUpdated");
  return row;
};

/** Unlink one photo, or every photo of a related site record at once. */
export const unlinkApplicationEvidence = async (id: string, links: string[]) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/unlink_evidence/`,
    { links },
  );
  toastSuccess("consultantWorkflow.toast.evidenceUnlinked");
  return row;
};

export const updateApplicationEvidenceCaption = async (
  id: string,
  link: string,
  caption: string,
) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/update_evidence_link/`,
    { link, caption },
  );
  toastSuccess("consultantWorkflow.toast.evidenceUpdated");
  return row;
};

/** Every linked photo, once each, in the new order. */
export const reorderApplicationEvidence = async (id: string, links: string[]) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/reorder_evidence/`,
    { links },
  );
  toastSuccess("consultantWorkflow.toast.evidenceUpdated");
  return row;
};

/**
 * Rebuild an approval report that was decided but never archived.
 *
 * The decision is the act; the PDF is its record. When archiving fails - a
 * storage blip at the wrong second - the application sits decided with the
 * report row showing "pending" and nothing to press, which is the state the
 * archive panel now offers a way out of. The backend refuses unless the
 * decision is final and the report really is missing, so this cannot be used
 * to regenerate a report that already exists.
 */
export const retryApplicationFinalReport = async (id: string) => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/retry_final_report/`,
    {},
  );
  toastSuccess("consultantWorkflow.toast.reportRebuilt");
  return row;
};

/**
 * JB228 (客户 11-19: 「顾问不能查看建筑商内部的沟通记录」): a record's 完整证据
 * copy (J22) made before the 11-20 update, as a consultant is served it - the
 * record as it is now, made by the server without the builder's internal talk.
 * An API file, so it is fetched signed in; a plain link would arrive without.
 * Shown in the in-app preview (`useFileActions`), not a new tab: making it
 * takes seconds, and a tab opened after the wait is blocked (audit 11-20 F4).
 */
export const applicationAttachmentFile = (attachment: ApplicationAttachment) =>
  fetchAsFile(attachment.api_file ?? "", {
    query: { inline: "1" },
    fallbackFilename: attachment.original_name,
  });

export const downloadApplicationFinalReport = (id: string, applicationNo: string) =>
  download(
    `/api/consultant-applications/${id}/download_final_report/`,
    { fallbackFilename: `${applicationNo}-Final-Approval-Report.pdf` },
  );

export const getApprovalCredential = () =>
  api.get<ApprovalCredential | null>(
    "/api/approval-credentials/get_credential/",
  );

export const setApprovalCredential = async (payload: {
  currentPassword: string;
  approvalPin: string;
  signature?: File;
  stamp?: File;
  /** JB239: the old PIN or the e-mailed code, when a PIN once set is replaced. */
  identity?: PinIdentity;
}) => {
  const data = new FormData();
  data.append("current_password", payload.currentPassword);
  data.append("approval_pin", payload.approvalPin);
  const identity = payload.identity ?? null;
  if (identity && "currentPin" in identity) data.append("current_pin", identity.currentPin);
  if (identity && "emailCode" in identity) data.append("email_code", identity.emailCode);
  if (payload.signature) data.append("signature", payload.signature);
  if (payload.stamp) data.append("stamp", payload.stamp);
  const row = await api.post<ApprovalCredential>(
    "/api/approval-credentials/set_credential/",
    data,
  );
  toastSuccess("consultantWorkflow.toast.credentialSaved");
  return row;
};

export const getConsultantGrants = (project: string) =>
  api.get<ConsultantGrantOption[]>(
    "/api/consultant-applications/get_consultant_choices/",
    { project },
  );

/** JB346c 「改派顾问」: the consultant it waited on lost access to the project. */
export const reassignApplicationConsultant = (id: string, consultant: string) =>
  api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/reassign_consultant/`,
    { consultant },
  );

/** JB346c 「撤回申请」, with the reason. */
export const withdrawConsultantApplication = (id: string, reason: string) =>
  api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/withdraw_application/`,
    { reason },
  );

/** JB176: the consultants open on the reader's own projects now, read-only. */
export const getOpenConsultants = () =>
  api.get<OpenConsultant[]>("/api/consultant-applications/get_open_consultants/");

export const getConsultantOrganizations = () =>
  api.list<ConsultantOrganizationOption>(
    "/api/consultant-access/get_organizations/",
    { page_size: 200 },
  );

export const createConsultantOrganization = async (
  payload: ConsultantOrganizationPayload,
) => {
  const row = await api.post<ConsultantOrganizationOption>(
    "/api/consultant-access/create_organization/",
    payload,
  );
  toastSuccess("consultantAccess.toast.organizationSaved");
  return row;
};

export const updateConsultantOrganization = async (
  id: string,
  payload: Partial<ConsultantOrganizationPayload>,
) => {
  const row = await api.patch<ConsultantOrganizationOption>(
    `/api/consultant-access/${id}/update_organization/`,
    payload,
  );
  toastSuccess("consultantAccess.toast.organizationSaved");
  return row;
};

/**
 * The consultant firm's logo, printed top right on the A4 application form
 * (2026-10 C1). `null` takes it off.
 */
export const uploadConsultantOrganizationLogo = async (id: string, file: File | null) => {
  const data = new FormData();
  if (file) data.append("logo", file);
  else data.append("clear", "true");
  return api.post<ConsultantOrganizationOption>(
    `/api/consultant-access/${id}/upload_organization_logo/`,
    data,
  );
};

export const getConsultantMembers = (query: ListQuery = {}) =>
  api.list<ConsultantOrganizationMember>(
    "/api/consultant-access/get_consultants/",
    query,
  );

export const inviteConsultantAccount = async (
  payload: ConsultantAccountPayload,
) => {
  const row = await api.post<{
    id: string;
    email: string;
    organization_id: string;
    membership_id: string;
    reused_identity: boolean;
    invitation_sent: boolean;
    invitation_url: string;
  }>("/api/consultant-access/create_consultant/", payload);
  toastSuccess("consultantAccess.toast.consultantSaved");
  return row;
};

export const getConsultantAccessGrants = (query: ListQuery = {}) =>
  api.list<ConsultantProjectAccessGrant>(
    "/api/consultant-access/get_grants/",
    query,
  );

export const createConsultantAccessGrant = async (
  payload: ConsultantGrantPayload,
) => {
  const row = await api.post<ConsultantProjectAccessGrant>(
    "/api/consultant-access/create_grant/",
    payload,
  );
  toastSuccess("consultantAccess.toast.grantSaved");
  return row;
};

export const updateConsultantAccessGrant = async (
  id: string,
  payload: Partial<ConsultantGrantPayload>,
) => {
  const row = await api.patch<ConsultantProjectAccessGrant>(
    `/api/consultant-access/${id}/update_grant/`,
    payload,
  );
  toastSuccess("consultantAccess.toast.grantSaved");
  return row;
};

export const revokeConsultantAccessGrant = async (id: string) => {
  await api.post(`/api/consultant-access/${id}/revoke_grant/`, {});
  toastSuccess("consultantAccess.toast.grantRevoked");
};

export const getWorkflowReviewerChoices = (project: string) =>
  api.get<WorkflowReviewerChoices>(
    "/api/consultant-workflows/get_reviewer_choices/",
    { project },
  );

export const addRemedialItem = async (
  application: string,
  payload: {
    description: string;
    assigned_to?: string | null;
    due_on?: string | null;
  },
): Promise<RemedialItem> => {
  const item = await api.post<RemedialItem>(
    `/api/consultant-applications/${application}/add_remedial_item/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.remedialRaised");
  return item;
};

/**
 * 「提交顾问复核」 (JB236, 客户 11-20 事项 8): the result and photos go back to
 * the consultant who raised the item. Was 「关闭这条整改」.
 */
export const submitRemedialItem = async (
  application: string,
  payload: { item: string; closure_note: string; evidence: string[] },
): Promise<RemedialItem> => {
  const item = await api.post<RemedialItem>(
    `/api/consultant-applications/${application}/submit_remedial_item/`,
    payload,
  );
  toastSuccess("consultantWorkflow.toast.remedialSubmitted");
  return item;
};

/** 「整改合格」 or 「退回继续整改」, signed with the approval PIN (JB236). */
export const reviewRemedialItem = async (
  application: string,
  payload: { item: string; decision: "ACCEPT" | "RETURN"; note: string; approval_pin: string },
): Promise<ConsultantApplication> => {
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${application}/review_remedial_item/`,
    payload,
  );
  toastSuccess(
    payload.decision === "ACCEPT"
      ? "consultantWorkflow.toast.remedialAccepted"
      : "consultantWorkflow.toast.remedialReturned",
  );
  return row;
};

/**
 * The public QR check (field audit F5, with JB203): read by anybody, signed in
 * or not. Sent with a stale office session it came back 401 and the visitor
 * was sent to the login page; without the session it never does, and the
 * page says 「找不到验证记录」 itself rather than a toast.
 */
export const verifyConsultantApplication = (code: string) =>
  api.get<ApplicationVerification>(
    `/api/consultant-applications/verify/${encodeURIComponent(code)}/`,
    undefined,
    { auth: false, silent: true },
  );

// ---- B. 顾问自有表格 (2026-10-10) ------------------------------------------
//
// The consultant's own blank form, kept in 「RFI 表格模板」 beside the standard
// templates (A). Files are fetched through the API with the session, never by
// their storage address.

export const getConsultantForms = (query: ListQuery = {}) =>
  api.list<ConsultantFormTemplate>(
    "/api/consultant-application-templates/get_consultant_forms/",
    query,
  );

export const getConsultantFormOrganizations = () =>
  api.get<Array<{ id: string; name: string }>>(
    "/api/consultant-application-templates/get_consultant_form_organizations/",
  );

/** The consultant's own forms an application on these three may use. */
export const getConsultantFormChoices = (query: {
  project: string;
  consultant_organization: string;
  application_type: string;
}) =>
  api.get<ConsultantFormChoice[]>(
    "/api/consultant-application-templates/get_consultant_form_choices/",
    query,
  );

export const createConsultantForm = async (payload: {
  name: string;
  project: string | null;
  consultant_organization: string;
  application_type_code: string;
  description: string;
  change_note: string;
  file: File;
}) => {
  const data = new FormData();
  data.append("name", payload.name);
  if (payload.project) data.append("project", payload.project);
  data.append("consultant_organization", payload.consultant_organization);
  data.append("application_type_code", payload.application_type_code);
  data.append("description", payload.description);
  data.append("change_note", payload.change_note);
  data.append("file", payload.file);
  const row = await api.post<ConsultantFormTemplate>(
    "/api/consultant-application-templates/create_consultant_form/",
    data,
  );
  toastSuccess("consultantWorkflow.ownForm.toast.formSaved");
  return row;
};

export const updateConsultantForm = async (
  id: string,
  payload: Partial<
    Pick<
      ConsultantFormTemplate,
      "name" | "project" | "consultant_organization" | "application_type_code" | "description" | "is_active"
    >
  >,
) => {
  const row = await api.patch<ConsultantFormTemplate>(
    `/api/consultant-application-templates/${id}/update_consultant_form/`,
    payload,
  );
  toastSuccess("consultantWorkflow.ownForm.toast.formSaved");
  return row;
};

export const addConsultantFormVersion = async (id: string, file: File, changeNote: string) => {
  const data = new FormData();
  data.append("file", file);
  data.append("change_note", changeNote);
  const row = await api.post<ConsultantFormTemplateVersion>(
    `/api/consultant-application-templates/${id}/add_consultant_form_version/`,
    data,
  );
  toastSuccess("consultantWorkflow.ownForm.toast.versionSaved");
  return row;
};

/** One version of a blank form, to show in the page (`FilePreview`). */
export const consultantFormObjectUrl = (formId: string, versionId: string) =>
  fetchObjectUrl(
    `/api/consultant-application-templates/${formId}/download_consultant_form/`,
    { query: { version: versionId, inline: "1" } },
  );

export const downloadConsultantForm = (formId: string, versionId: string, filename: string) =>
  download(`/api/consultant-application-templates/${formId}/download_consultant_form/`, {
    query: { version: versionId },
    fallbackFilename: filename,
  });

/** The filled-in form, uploaded while the application is a draft. */
export const uploadApplicationFormFile = async (id: string, file: File) => {
  const data = new FormData();
  data.append("file", file);
  const row = await api.post<ConsultantApplication>(
    `/api/consultant-applications/${id}/upload_form_file/`,
    data,
  );
  toastSuccess("consultantWorkflow.ownForm.toast.filledUploaded");
  return row;
};

/** `{ blank: true }`: the application's blank form; else one of its form files. */
export type ApplicationFormFileRef = { blank: true } | { file: string };

function formFileQuery(ref: ApplicationFormFileRef) {
  return "blank" in ref ? { blank: "1" } : { file: ref.file };
}

export const applicationFormFileObjectUrl = (id: string, ref: ApplicationFormFileRef) =>
  fetchObjectUrl(`/api/consultant-applications/${id}/download_form_file/`, {
    query: { ...formFileQuery(ref), inline: "1" },
  });

export const downloadApplicationFormFile = (id: string, ref: ApplicationFormFileRef, filename: string) =>
  download(`/api/consultant-applications/${id}/download_form_file/`, {
    query: formFileQuery(ref),
    fallbackFilename: filename,
  });

/** 顾问申请 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportConsultantApplications(request: ExportRequest): Promise<void> {
  return download("/api/consultant-applications/export_applications/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `consultant-applications.${request.format}`,
  });
}

/** JB346: the 「顾问审批记录」 of one site record (``kind`` as the archive queue names it). */
export async function getRecordConsultantApprovals(
  kind: string,
  record: string,
): Promise<ReceiptConsultantApproval[]> {
  const data = await api.get<{ results: ReceiptConsultantApproval[] }>(
    "/api/consultant-applications/record_approvals/",
    { kind, record },
  );
  return data.results;
}
