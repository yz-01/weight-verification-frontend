import type { ListQuery } from "@/interfaces/api";
import type {
  CompanyBranch,
  ContractorCompanyProfile,
  ContractorSiteSettings,
  EmergencyList,
  GateIncident,
  GateIncidentDetail,
  GateIncidentPayload,
  GateMemberOption,
  GatePassCheck,
  GatePassDetail,
  GatePhotoDraft,
  GateSummary,
  SiteAccessCredential,
  SiteAccessCredentialPayload,
  SiteAccessEvent,
  SiteAccessPass,
  SiteAccessPassPayload,
  SiteGeofence,
  SiteGeofencePayload,
  SiteLocationPolicy,
  ThirdPartyAccessEvent,
  VisitorArrival,
  VisitorHostOption,
  VisitorRecord,
  ExpiredVisitorPhotos,
} from "@/interfaces/site-access";
import type { CompanyBankAccount, CompanyBankAccountPayload } from "@/interfaces/company";
import type { GateUpload, WallRecord } from "@/lib/gate-photo-wall";
import { api, download, fetchObjectUrl, toastSuccess } from "@/services/api-client";
import {
  exportBody,
  exportQuery,
  type ExportRequest,
} from "@/services/contractor.service";

export const getSiteGeofences = (query: ListQuery = {}) =>
  api.list<SiteGeofence>("/api/site-geofences/get_geofences/", query);

export async function createSiteGeofence(payload: SiteGeofencePayload) {
  const row = await api.post<SiteGeofence>("/api/site-geofences/create_geofence/", payload);
  toastSuccess("siteControl.toast.geofenceSaved");
  return row;
}

export async function updateSiteGeofence(id: string, payload: Partial<SiteGeofencePayload>) {
  const row = await api.patch<SiteGeofence>(`/api/site-geofences/${id}/update_geofence/`, payload);
  toastSuccess("siteControl.toast.geofenceSaved");
  return row;
}

export async function deleteSiteGeofence(id: string) {
  await api.delete(`/api/site-geofences/${id}/delete_geofence/`);
  toastSuccess("siteControl.toast.geofenceRemoved");
}

export const getCompanyBranches = (query: ListQuery = {}) =>
  api.list<CompanyBranch>("/api/company-branches/get_branches/", query);

export async function createCompanyBranch(payload: Omit<CompanyBranch, "id" | "created_at" | "updated_at">) {
  const row = await api.post<CompanyBranch>("/api/company-branches/create_branch/", payload);
  toastSuccess("siteControl.toast.branchSaved");
  return row;
}

export async function updateCompanyBranch(id: string, payload: Partial<CompanyBranch>) {
  const row = await api.patch<CompanyBranch>(`/api/company-branches/${id}/update_branch/`, payload);
  toastSuccess("siteControl.toast.branchSaved");
  return row;
}

export async function deleteCompanyBranch(id: string) {
  await api.delete(`/api/company-branches/${id}/delete_branch/`);
  toastSuccess("siteControl.toast.branchRemoved");
}

export const getContractorSiteSettings = () =>
  api.get<ContractorSiteSettings>("/api/contractor-site-settings/get_settings/");

/**
 * The 顾问项目默认权限 a new consultant grant starts from (JB203-9), on their
 * own (JB239): 顾问权限管理 reads them without opening 公司设置, which now asks
 * for the sign-off PIN.
 */
export const getConsultantDefaults = () =>
  api.get<
    Pick<
      ContractorSiteSettings,
      "default_consultant_modules" | "default_consultant_permissions" | "default_consultant_sub_modules"
    >
  >("/api/contractor-site-settings/get_consultant_defaults/");

export const getContractorCompanyProfile = () =>
  api.get<ContractorCompanyProfile>(
    "/api/contractor-site-settings/get_company_profile/",
  );

/**
 * 「正式文件样板预览」 (JB162, 客户 11-10 第十一批 第 6 点): an A4 sample headed by
 * the company's own letterhead, drawn by the same code as every exported PDF.
 * `png` is page 1 as a picture for the settings page, `pdf` the file itself.
 * Only ever the caller's own company. The caller revokes the URL.
 */
export const letterheadPreviewObjectUrl = (output: "png" | "pdf", language: string) =>
  fetchObjectUrl("/api/contractor-site-settings/get_letterhead_preview/", {
    query: { output, language },
    silent: true,
  });

/**
 * How often a phone reports and how long a fix counts as live. `silent`: the
 * phone's location tracker reads it in the background on every page and falls
 * back to a minute, so a refusal there must not pop up (JB386, 客户 12-09 事项 3
 * 「甚至尚未执行相关操作，系统就自动弹出这个提示」).
 */
export const getSiteLocationPolicy = (options?: { silent?: boolean }) =>
  api.get<SiteLocationPolicy>("/api/contractor-site-settings/get_location_policy/", undefined, options);

/** 公司设置's 紧急联系人 / 紧急联系电话, read only (JB206-9). */
export interface EmergencyContact {
  name: string;
  phone: string;
}

/** For 紧急名单 and the guard's 门岗 page: whoever sees the gate reads it. */
export const getEmergencyContact = () =>
  api.get<EmergencyContact>("/api/contractor-site-settings/get_emergency_contact/");

export async function updateContractorSiteSettings(payload: Partial<ContractorSiteSettings>) {
  const row = await api.patch<ContractorSiteSettings>("/api/contractor-site-settings/update_settings/", payload);
  toastSuccess("siteControl.toast.settingsSaved");
  return row;
}

export async function updateContractorCompanyProfile(
  payload: Partial<ContractorCompanyProfile>,
  logo?: File | null,
  /** The company's own background (C12), shown behind its pages. */
  backgroundImage?: File | null,
  /**
   * 【移除背景图】 (JB161): the background sent empty, which the backend
   * stores as none and audits. Ignored when a new picture is sent.
   * `removeLogo` is the same for the logo (JB164: a logo could only be
   * replaced, never taken away).
   */
  options: { removeBackground?: boolean; removeLogo?: boolean } = {},
) {
  const body = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (key === "logo" || key === "background_image" || value === undefined || value === null) return;
    body.append(key, String(value));
  });
  if (logo) body.append("logo", logo);
  else if (options.removeLogo) body.append("logo", "");
  if (backgroundImage) body.append("background_image", backgroundImage);
  else if (options.removeBackground) body.append("background_image", "");
  const row = await api.patch<ContractorCompanyProfile>(
    "/api/contractor-site-settings/update_company_profile/",
    body,
  );
  toastSuccess("siteControl.toast.profileSaved");
  return row;
}

export const getOwnCompanyBankAccounts = () =>
  api.list<CompanyBankAccount>(
    "/api/contractor-site-settings/get_bank_accounts/",
    { page_size: 100 },
  );

export const createOwnCompanyBankAccount = (payload: CompanyBankAccountPayload) =>
  api.post<CompanyBankAccount>(
    "/api/contractor-site-settings/create_bank_account/",
    payload,
  );

export const updateOwnCompanyBankAccount = (
  id: string,
  payload: Partial<CompanyBankAccountPayload> & { is_active?: boolean },
) =>
  api.patch<CompanyBankAccount>(
    `/api/contractor-site-settings/${id}/update_bank_account/`,
    payload,
  );

export const setOwnPrimaryBankAccount = (id: string) =>
  api.post<CompanyBankAccount>(
    `/api/contractor-site-settings/${id}/set_primary_bank_account/`,
  );

export const deleteOwnCompanyBankAccount = (id: string) =>
  api.delete(`/api/contractor-site-settings/${id}/delete_bank_account/`);

export const getSiteAccessPasses = (query: ListQuery = {}) =>
  api.list<SiteAccessPass>("/api/site-access-passes/get_passes/", query);

export const getSiteAccessDefaults = () =>
  api.get<{
    visitor_pass_hours: number;
    /** J33-4, J33-5: the company's PDPA notice per language, and the photos' keeping time. */
    visitor_pdpa_notice?: Partial<Record<string, string>>;
    visitor_photo_retention_months?: number;
  }>("/api/site-access-passes/get_defaults/");

/** 到期访客照片 (J33-5): past their keeping time, not yet removed. */
export const getExpiredVisitorPhotos = () =>
  api.get<ExpiredVisitorPhotos>("/api/contractor-site-settings/get_expired_visitor_photos/");

/** Remove them - the server asks for the administrator's sign-off PIN (J33-5). */
export async function purgeVisitorPhotos() {
  const row = await api.post<{ purged: number; id?: string }>(
    "/api/contractor-site-settings/purge_visitor_photos/",
    {},
  );
  toastSuccess("siteControl.toast.visitorPhotosRemoved");
  return row;
}

export const getSiteAccessPass = (id: string) =>
  api.get<SiteAccessPass>(`/api/site-access-passes/${id}/get_pass/`);

export async function createSiteAccessPass(payload: SiteAccessPassPayload) {
  const row = await api.post<SiteAccessPass>("/api/site-access-passes/create_pass/", payload);
  toastSuccess("siteControl.toast.passCreated");
  return row;
}

/**
 * Correct a pass before anyone reviews it.
 *
 * The backend refuses this once a pass leaves PENDING, and refuses moving a
 * pass to a different project, so the screen only offers it on a pending pass
 * and keeps the project fixed.
 */
export async function updateSiteAccessPass(
  id: string,
  payload: Partial<SiteAccessPassPayload>,
) {
  const row = await api.patch<SiteAccessPass>(
    `/api/site-access-passes/${id}/update_pass/`,
    payload,
  );
  toastSuccess("siteControl.toast.passUpdated");
  return row;
}

export async function reviewSiteAccessPass(id: string, decision: "APPROVED" | "REJECTED", note: string) {
  const row = await api.post<SiteAccessPass>(`/api/site-access-passes/${id}/review_pass/`, { decision, note });
  toastSuccess("siteControl.toast.passReviewed");
  return row;
}

export async function revokeSiteAccessPass(id: string, reason: string) {
  const row = await api.post<SiteAccessPass>(`/api/site-access-passes/${id}/revoke_pass/`, { reason });
  toastSuccess("siteControl.toast.passRevoked");
  return row;
}

/**
 * Credentials the gate hardware will present for this pass.
 *
 * Until one is registered, a card reader or plate camera has nothing to match
 * against and the gate answers every scan with "unknown credential" — so this
 * screen is what makes the hardware lane usable at all.
 */
export const getSiteAccessCredentials = (passId: string) =>
  api.get<SiteAccessCredential[]>(
    `/api/site-access-passes/${passId}/get_credentials/`,
  );

export async function registerSiteAccessCredential(
  passId: string,
  payload: SiteAccessCredentialPayload,
) {
  const row = await api.post<SiteAccessCredential>(
    `/api/site-access-passes/${passId}/register_credential/`,
    payload,
  );
  toastSuccess("siteControl.toast.credentialRegistered");
  return row;
}

export async function revokeSiteAccessCredential(
  passId: string,
  credentialId: string,
  reason: string,
) {
  const row = await api.post<SiteAccessCredential>(
    `/api/site-access-passes/${passId}/revoke_credential/`,
    { credential: credentialId, reason },
  );
  toastSuccess("siteControl.toast.credentialRevoked");
  return row;
}

/**
 * Read a scanned pass at this project's gate (HD7): the whole pass, and
 * whether it may come in or go out here - or why not. Records nothing.
 * Silent: the refusal is said on the screen, not in a toast.
 */
export const checkGatePass = (project: string, qrValue: string) =>
  api.post<GatePassCheck>(
    "/api/site-access-passes/check_gate_pass/",
    { project, qr_value: qrValue },
    { silent: true },
  );

/** Confirm Entry / Confirm Exit after reading the pass (HD7). */
export async function confirmGatePass(payload: {
  project: string;
  qr_value: string;
  direction: "ENTRY" | "EXIT";
  client_event_id: string;
  /** 放行 on this confirmed visit (I26). */
  arrival?: string;
  gate_name?: string;
  latitude?: string;
  longitude?: string;
  /** A visitor's way out, photographed (J33-2). */
  photo?: File | null;
}) {
  const { photo, ...fields } = payload;
  let body: typeof fields | FormData = fields;
  if (photo) {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== "") form.append(key, String(value));
    });
    form.append("photo", photo);
    body = form;
  }
  const row = await api.post<{ pass: GatePassDetail; event: SiteAccessEvent }>(
    "/api/site-access-passes/confirm_gate_pass/",
    body,
  );
  toastSuccess("siteControl.toast.gateRecorded");
  return row;
}

export const getEmergencyList = (project?: string) =>
  api.get<EmergencyList>(
    "/api/site-access-passes/get_emergency_list/",
    project ? { project } : undefined,
  );

export const exportEmergencyList = (project?: string) =>
  download("/api/site-access-passes/export_emergency_list/", {
    method: "POST",
    body: {},
    query: project ? { project } : undefined,
    fallbackFilename: "emergency-list.xlsx",
  });

export const getThirdPartyAccessEvents = (query: ListQuery = {}) =>
  api.list<ThirdPartyAccessEvent>(
    "/api/site-access-passes/get_third_party_events/",
    query,
  );

export const getGateIncidents = (query: ListQuery = {}) =>
  api.list<GateIncident>("/api/gate-incidents/get_gate_incidents/", query);

export const getGateIncident = (id: string) =>
  api.get<GateIncidentDetail>(`/api/gate-incidents/${id}/get_gate_incident/`);

/**
 * 日常拍照记录's 照片墙 (I33): the same list and filters, each row with every
 * one of its photos - small for the wall, stamped full size for the viewer.
 */
export const getGateWall = (query: ListQuery = {}) =>
  api.list<WallRecord>("/api/gate-incidents/get_gate_incidents/", {
    ...query,
    with_photos: 1,
  });

/** 日常拍照记录, one row per 「发送」 (JB35). */
export const getGateUploads = (query: ListQuery = {}) =>
  api.list<GateUpload>("/api/gate-incidents/get_gate_incidents/", {
    ...query,
    kind: "photos",
    group: "upload",
  });

/**
 * 「沟通」 on a gate record (I14, ID31): the people chosen are asked in, a
 * plain photo becomes a Gate Issue, and its conversation opens. Saying
 * something first is optional.
 */
export async function startGateConversation(id: string, members: string[], firstMessage = "") {
  const row = await api.post<GateIncidentDetail>(
    `/api/gate-incidents/${id}/start_gate_conversation/`,
    { members, ...(firstMessage.trim() ? { first_message: firstMessage.trim() } : {}) },
  );
  toastSuccess("siteControl.toast.gateConversationStarted");
  return row;
}

export const getGateMemberOptions = (project: string) =>
  api.get<GateMemberOption[]>("/api/gate-incidents/get_member_options/", {
    project,
  });

/** Gate Records (HD9) as a spreadsheet or PDF, each row with its photos. */
export function exportGateIncidents(request: ExportRequest): Promise<void> {
  return download("/api/gate-incidents/export_gate_incidents/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `gate-records.${request.format}`,
  });
}

/** The dashboards' 门岗 card (HD10). */
export const getGateSummary = (project?: string) =>
  api.get<GateSummary>(
    "/api/gate-incidents/get_gate_summary/",
    project ? { project } : undefined,
  );

/** Visitor Records (HD9): every confirmed entry and exit. */
export const getVisitorRecords = (query: ListQuery = {}) =>
  api.list<VisitorRecord>("/api/visitor-records/get_visitor_records/", query);

export function exportVisitorRecords(request: ExportRequest): Promise<void> {
  return download("/api/visitor-records/export_visitor_records/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `visitor-records.${request.format}`,
  });
}

/**
 * 「确认结束」 on a Gate Issue (HD6): the shared record closure, which the
 * server allows only to the people asked in or a site-access manager.
 */
export async function closeGateIssue(id: string, note: string) {
  const row = await api.post<unknown>("/api/record-closure/confirm_record/", {
    kind: "GATE_INCIDENT",
    record: id,
    note,
  });
  toastSuccess("siteControl.toast.gateIssueClosed");
  return row;
}

function appendGatePhotos(body: FormData, photos: GatePhotoDraft[]) {
  photos.forEach((photo) => body.append("photos", photo.file));
  body.append(
    "photo_meta",
    JSON.stringify(
      photos.map(({ captured_at, latitude, longitude, accuracy_m, client_event_id }) => ({
        captured_at,
        latitude: latitude ?? null,
        longitude: longitude ?? null,
        accuracy_m: accuracy_m ?? null,
        client_event_id,
      })),
    ),
  );
}

/**
 * One gate record (HD5): a plain photo (one photo), or a Gate Issue with its
 * photos, the guard's note and the people asked in.
 */
export async function createGateIncident(payload: GateIncidentPayload) {
  const body = new FormData();
  const { photos, members, is_issue, ...fields } = payload;
  body.append("is_issue", is_issue ? "true" : "false");
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== "") body.append(key, value);
  });
  members.forEach((member) => body.append("members", member));
  appendGatePhotos(body, photos);
  const row = await api.post<GateIncidentDetail>(
    "/api/gate-incidents/create_gate_incident/",
    body,
  );
  toastSuccess("siteControl.toast.gateIncidentSaved");
  return row;
}

export async function addGateIncidentPhotos(
  id: string,
  photos: GatePhotoDraft[],
  fix?: { latitude: string; longitude: string; accuracy_m?: string },
) {
  const body = new FormData();
  appendGatePhotos(body, photos);
  if (fix) {
    body.append("latitude", fix.latitude);
    body.append("longitude", fix.longitude);
    if (fix.accuracy_m) body.append("accuracy_m", fix.accuracy_m);
  }
  const row = await api.post<GateIncidentDetail>(
    `/api/gate-incidents/${id}/add_photos/`,
    body,
  );
  toastSuccess("siteControl.toast.gatePhotosAdded");
  return row;
}

export async function addGateIncidentMembers(id: string, members: string[]) {
  const row = await api.post<GateIncidentDetail>(
    `/api/gate-incidents/${id}/add_members/`,
    { members },
  );
  toastSuccess("siteControl.toast.gateMembersAdded");
  return row;
}

/** 通行证 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportSiteAccessPasses(request: ExportRequest): Promise<void> {
  return download("/api/site-access-passes/export_passes/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `access-passes.${request.format}`,
  });
}

/** 闸机记录 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportDeviceEvents(request: ExportRequest): Promise<void> {
  return download("/api/site-access-passes/export_third_party_events/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `gate-device-events.${request.format}`,
  });
}

// -- 访客进场确认 (I26, ID63/ID64) -------------------------------------------

/** 接待人 to choose from: the project's people (ID64). */
export const getVisitorHostOptions = (project: string, excludeSelf = false) =>
  api.get<VisitorHostOption[]>("/api/visitor-arrivals/get_host_options/", {
    project,
    ...(excludeSelf ? { exclude_self: 1 } : {}),
  });

/** 「通知接待人」: the scanned pass, the photographs taken, and the host. */
export async function startVisitorArrival(payload: {
  project: string;
  qr_value: string;
  host?: string;
  client_event_id: string;
  photos: GatePhotoDraft[];
  latitude?: string;
  longitude?: string;
  accuracy_m?: string;
}) {
  const body = new FormData();
  const { photos, ...fields } = payload;
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== "") body.append(key, value);
  });
  appendGatePhotos(body, photos);
  const row = await api.post<VisitorArrival>("/api/visitor-arrivals/start_visitor_arrival/", body);
  toastSuccess("siteControl.toast.hostNotified");
  return row;
}

export const getVisitorArrival = (id: string) =>
  api.get<VisitorArrival>(`/api/visitor-arrivals/${id}/get_visitor_arrival/`);

/** Visitors at this project's gate now: waiting, or confirmed and not let in. */
export const getOpenVisitorArrivals = (project: string) =>
  api.get<VisitorArrival[]>("/api/visitor-arrivals/get_open_arrivals/", { project });

/** 「确认接待」 (the host, or a site-access manager on their behalf). */
export async function confirmVisitorArrival(id: string) {
  const row = await api.post<VisitorArrival>(`/api/visitor-arrivals/${id}/confirm_visitor_arrival/`, {});
  toastSuccess("siteControl.toast.visitorConfirmed");
  return row;
}

/** 「拒绝」 with the reason the guard reads at the gate. */
export async function declineVisitorArrival(id: string, reason: string) {
  const row = await api.post<VisitorArrival>(`/api/visitor-arrivals/${id}/decline_visitor_arrival/`, {
    reason,
  });
  toastSuccess("siteControl.toast.visitorDeclined");
  return row;
}

/** The guard's 「取消」: the visitor left before going in. */
export async function cancelVisitorArrival(id: string) {
  const row = await api.post<VisitorArrival>(`/api/visitor-arrivals/${id}/cancel_visitor_arrival/`, {});
  toastSuccess("siteControl.toast.visitorCancelled");
  return row;
}
