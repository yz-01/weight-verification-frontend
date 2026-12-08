/** Attendance, progress and safety records, all scoped through a project. */

import { earliestTakenAt } from "@/lib/photo-meta";
import type { ListQuery, Paginated } from "@/interfaces/api";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";
import type {
  AttendancePayload,
  AttendancePresence,
  AttendanceRecord,
  HazardConversation,
  HazardMessage,
  IncidentStatus,
  SafetyIncident,
  SafetyIncidentPayload,
} from "@/interfaces/site-operations";
import type { PersonOption } from "@/interfaces/contractor-ops";
import type {
  IncidentReportThread,
  IncidentReportThreadPayload,
  IncidentReportMessage,
  IncidentReportMessagePayload,
  IncidentReportRecipient,
  IncidentReportThreadDetail,
} from "@/interfaces/incident-report";
import { api, download, toastSuccess } from "@/services/api-client";

function multipart(payload: Record<string, unknown>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      value.forEach((item) =>
        data.append(key, item instanceof File ? item : String(item)),
      );
    } else {
      data.append(key, value instanceof File ? value : String(value));
    }
  }
  return data;
}

export function getAttendance(
  query: ListQuery,
): Promise<Paginated<AttendanceRecord>> {
  return api.list<AttendanceRecord>("/api/attendance/get_attendance/", query);
}

/** 电子围栏／人员进场 numbers (C21), overall and per project. */
export function getAttendancePresence(project?: string): Promise<AttendancePresence> {
  return api.get<AttendancePresence>(
    "/api/attendance/get_presence/",
    project ? { project } : undefined,
  );
}

export async function clockAttendance(
  payload: AttendancePayload,
): Promise<AttendanceRecord> {
  const record = await api.post<AttendanceRecord>(
    "/api/attendance/clock/",
    multipart(payload as unknown as Record<string, unknown>),
  );
  toastSuccess("attendance.toast.recorded");
  return record;
}

export function getSafetyIncidents(
  query: ListQuery,
): Promise<Paginated<SafetyIncident>> {
  return api.list<SafetyIncident>(
    "/api/safety-incidents/get_safety_incidents/",
    query,
  );
}

export function getSafetyIncident(
  id: string,
  options: { silent?: boolean } = {},
): Promise<SafetyIncident> {
  return api.get<SafetyIncident>(
    `/api/safety-incidents/${id}/get_safety_incident/`,
    undefined,
    { silent: options.silent },
  );
}

export function exportSafetyIncidents(request: ExportRequest): Promise<void> {
  const { page, page_size, ...query } = request.query;
  void page;
  void page_size;
  return download("/api/safety-incidents/export_safety_incidents/", {
    method: "POST",
    query,
    body: {
      format: request.format,
      title: request.title,
      subtitle: request.subtitle ?? "",
      empty_label: request.emptyLabel ?? "",
      columns: request.columns,
    },
    fallbackFilename: `safety-incidents.${request.format}`,
  });
}

export async function createSafetyIncident(
  payload: SafetyIncidentPayload,
  /** Checked before the photos went (I29): sent with them, asked once. */
  signOffPin?: string,
  /**
   * Off for the office form (11-19 audit JB223 F2): its pictures come from
   * the computer, whose file dates say when a file was saved, not when the
   * hazard was seen - left empty, the server records now.
   */
  { dateFromPhotos = true }: { dateFromPhotos?: boolean } = {},
): Promise<SafetyIncident> {
  // Left empty, when it happened is when its first photo was taken - not
  // when a queued report reached the server (2026-10-09 audit). The phone's
  // photos come from the app's own camera, so their time is the shutter's.
  const occurredAt = payload.occurred_at || (dateFromPhotos ? earliestTakenAt(payload.photos ?? []) : undefined);
  const data = multipart({ ...payload, occurred_at: occurredAt } as unknown as Record<string, unknown>);
  const incident = await api.post<SafetyIncident>(
    "/api/safety-incidents/create_safety_incident/",
    data,
    signOffPin ? { signOffPin } : undefined,
  );
  toastSuccess("safety.toast.created");
  return incident;
}

export async function updateSafetyStatus(
  id: string,
  status: IncidentStatus,
  resolutionNote: string,
): Promise<SafetyIncident> {
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/update_safety_status/`,
    { status, resolution_note: resolutionNote },
  );
  toastSuccess("safety.toast.updated");
  return incident;
}

export async function assignSafetyRectification(
  id: string,
  payload: {
    responsible_person: string;
    due_at: string;
    note?: string;
  },
): Promise<SafetyIncident> {
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/assign_rectification/`,
    payload,
  );
  toastSuccess("safetyRectification.toast.assigned");
  return incident;
}

/** 调整负责人 (I2): another person fixes it while it is 待处理. */
export async function reassignSafetyRectification(
  id: string,
  payload: { responsible_person: string; due_at?: string; note?: string },
): Promise<SafetyIncident> {
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/reassign_rectification/`,
    payload,
  );
  toastSuccess("safetyRectification.toast.reassigned");
  return incident;
}

/**
 * 改事项分类 (I2): the office files an item - mostly a 「未分类」 phone report.
 * Moving an item already filed is a 「改正」 (ID77): a reason, and the server
 * asks for the sign-off PIN in the shared dialog.
 */
export async function updateSafetyCategory(
  id: string,
  category: string,
  reason = "",
): Promise<SafetyIncident> {
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/update_category/`,
    reason ? { category, reason } : { category },
  );
  toastSuccess("safetyRectification.toast.categoryChanged");
  return incident;
}

/** Who the EHS 负责人 filter offers, with or without a project chosen. */
export function getSafetyResponsibleOptions(
  query: ListQuery,
): Promise<PersonOption[]> {
  return api.get<PersonOption[]>(
    "/api/safety-incidents/responsible_options/",
    query,
  );
}

export async function submitSafetyRectification(
  id: string,
  payload: {
    images: File[];
    /** PDF / Word / Excel with the fix (I37). */
    attachments?: File[];
    note: string;
    captured_at: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    device_id?: string;
    client_event_id: string;
  },
): Promise<SafetyIncident> {
  const data = multipart(payload as unknown as Record<string, unknown>);
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/submit_rectification/`,
    data,
  );
  toastSuccess("safetyRectification.toast.submitted");
  return incident;
}

/**
 * 【整改后拍照】 (JB388, 客户 12-09 事项 5): the one who confirms it photographs
 * the fix on the same item while it waits for him. The status does not move;
 * 【确认整改完成】 is still its own press.
 */
export async function addHazardAcceptancePhotos(
  id: string,
  payload: {
    images: File[];
    note?: string;
    captured_at: string;
    latitude?: string;
    longitude?: string;
    accuracy_m?: string;
    device_id?: string;
    client_event_id: string;
  },
): Promise<SafetyIncident> {
  const data = multipart(payload as unknown as Record<string, unknown>);
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/add_acceptance_photos/`,
    data,
  );
  toastSuccess("jb388.saved");
  return incident;
}

export async function reviewSafetyRectification(
  id: string,
  payload: {
    decision: "VERIFIED" | "RETURNED";
    note: string;
  },
): Promise<SafetyIncident> {
  const incident = await api.post<SafetyIncident>(
    `/api/safety-incidents/${id}/review_rectification/`,
    payload,
  );
  toastSuccess("safetyRectification.toast.reviewed");
  return incident;
}

/**
 * A hazard and everything said about it, in one call.
 *
 * One call because they are one thing - 「聊天室其实就是隐患上报结合一起而已…
 * 不是分开的」 - and a screen that fetched the hazard and its messages
 * separately would be free to render one without the other.
 */
export function getHazardConversation(
  id: string,
): Promise<HazardConversation> {
  return api.get<HazardConversation>(
    `/api/safety-incidents/${id}/get_hazard_conversation/`,
  );
}

/**
 * Say something in a hazard's conversation: text, voice, photo or file.
 *
 * Voice is not a convenience here. The customer described their crew as
 * 「不识字」, so for a worker who cannot comfortably type, the 「或」 in
 * 「文字或语音」 does not hold - without audio the rectification conversation is
 * unavailable to exactly the people the loop needs in it (D-094).
 */
export async function postHazardMessage(
  id: string,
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
    /** 「需要继续整改」 on (ID11): the item goes back to the person fixing it. */
    needs_more_work?: boolean;
  },
): Promise<HazardMessage> {
  return api.post<HazardMessage>(
    `/api/safety-incidents/${id}/post_hazard_message/`,
    multipart(payload as unknown as Record<string, unknown>),
  );
}

export function getIncidentThreads(
  query: ListQuery,
): Promise<Paginated<IncidentReportThread>> {
  return api.list<IncidentReportThread>(
    "/api/incident-reports/get_incident_threads/",
    query,
  );
}

export async function getIncidentThread(
  id: string,
): Promise<IncidentReportThreadDetail> {
  const response = await api.get<IncidentReportThreadDetail>(
    `/api/incident-reports/${id}/get_incident_thread/`,
  );
  return response;
}

export async function createIncidentThread(
  payload: IncidentReportThreadPayload,
): Promise<IncidentReportThread> {
  const thread = await api.post<IncidentReportThread>(
    "/api/incident-reports/create_incident_thread/",
    multipart(payload as unknown as Record<string, unknown>),
  );
  toastSuccess("incidentReporting.submitSuccess");
  return thread;
}

export function getIncidentRecipientOptions(
  projectId: string,
): Promise<IncidentReportRecipient[]> {
  return api.get<IncidentReportRecipient[]>(
    "/api/incident-reports/recipient_options/",
    { project: projectId },
  );
}

export async function sendIncidentMessage(
  threadId: string,
  payload: IncidentReportMessagePayload,
): Promise<IncidentReportMessage> {
  const message = await api.post<IncidentReportMessage>(
    `/api/incident-reports/${threadId}/post_incident_message/`,
    multipart(payload as unknown as Record<string, unknown>),
  );
  return message;
}

export async function resolveIncidentThread(
  id: string,
): Promise<IncidentReportThread> {
  const thread = await api.post<IncidentReportThread>(
    `/api/incident-reports/${id}/resolve_incident_thread/`,
    {},
  );
  toastSuccess("incidentReporting.action.resolve");
  return thread;
}

/** 人员进场记录 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportAttendance(request: ExportRequest): Promise<void> {
  return download("/api/attendance/export_attendance/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `attendance.${request.format}`,
  });
}

/** 事故上报 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportIncidentThreads(request: ExportRequest): Promise<void> {
  return download("/api/incident-reports/export_incident_threads/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `incident-reports.${request.format}`,
  });
}
