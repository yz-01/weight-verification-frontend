/** 设备操作员工时 (2026-10 B15): the phone's photos and the office's hours. */

import type {
  EquipmentDayAdjustmentPayload,
  EquipmentHoursFilterOptions,
  EquipmentHoursMachine,
  EquipmentHoursMonth,
  EquipmentHoursSession,
  EquipmentHoursSessions,
  EquipmentHoursUpload,
  EquipmentPhoneRecord,
  EquipmentPhoneTotals,
  EquipmentPhotoKind,
  EquipmentSessionOperatorPayload,
  OperatorFileSection,
  OperatorPaperFile,
  OperatorPapers,
  OperatorPapersPayload,
  RegisteredOperator,
} from "@/interfaces/equipment-hours";
import { api, download, fetchObjectUrl, toastSuccess } from "@/services/api-client";
import {
  exportBody,
  exportQuery,
  type ExportRequest,
} from "@/services/contractor.service";

/** One queued photo exactly as it goes to the server. */
export interface EquipmentHoursPhotoUpload {
  equipment: string;
  /** 开工 or 收工; absent only on a job queued before the choice existed. */
  kind?: EquipmentPhotoKind;
  photo: File;
  /** 司机签名 (2026-10 I4); absent only on a job queued before it existed. */
  signature?: File;
  /**
   * The screen that took it asks for the signature (P-phonefix): always true
   * from the I4 screen, so the server refuses one that arrives without it.
   * Absent on a job queued by an older screen, which is still taken.
   */
  signatureRequired?: boolean;
  capturedAt: string;
  clientEventId: string;
  latitude?: string;
  longitude?: string;
  locationAccuracyM?: string;
  /** JB355 扫码操作 / 预备司机: the machine's QR as scanned (or its typed number). */
  scanned?: string;
}

/** The site's working machines: number, name, plate, supplier (no categories, F3). */
/** The field staff's phone list (J37-2): the project's last days, with 正常 / 超时 / 总工时. */
export interface EquipmentPhoneRecords {
  days: number;
  rows: EquipmentPhoneRecord[];
  totals: EquipmentPhoneTotals;
}

export function getEquipmentPhoneRecords(project: string): Promise<EquipmentPhoneRecords> {
  return api.get<EquipmentPhoneRecords>("/api/equipment-hours/phone_records/", { project });
}

/** 「当天工时」 on the operator's phone (JB104): what this operator clocked today. */
export interface OperatorToday {
  date: string;
  rows: EquipmentPhoneRecord[];
  totals: EquipmentPhoneTotals;
}

export function getOperatorToday(): Promise<OperatorToday> {
  return api.get<OperatorToday>("/api/equipment-hours/operator_today/");
}

export function getEquipmentHoursMachines(project?: string): Promise<EquipmentHoursMachine[]> {
  return api.get<EquipmentHoursMachine[]>(
    "/api/equipment-hours/equipment_options/",
    project ? { project } : undefined,
  );
}

/**
 * Send one photo. Silent: the offline queue decides what the worker is told,
 * and a replay must not toast for a photo taken an hour ago.
 */
export function uploadEquipmentHoursPhoto(
  upload: EquipmentHoursPhotoUpload,
): Promise<EquipmentHoursUpload> {
  const data = new FormData();
  data.append("equipment", upload.equipment);
  if (upload.kind) data.append("kind", upload.kind);
  data.append("photo", upload.photo);
  // The screen since 2026-10 I4 always signs, and says so whether or not a
  // signature made it into the job (P-phonefix): the server then refuses a
  // photo without one. A job the older screen queued offline has neither the
  // flag nor a signature and is still kept.
  if (upload.signature) data.append("signature", upload.signature);
  if (upload.signatureRequired || upload.signature) data.append("signature_required", "true");
  data.append("captured_at", upload.capturedAt);
  data.append("client_event_id", upload.clientEventId);
  if (upload.latitude) data.append("latitude", upload.latitude);
  if (upload.longitude) data.append("longitude", upload.longitude);
  if (upload.locationAccuracyM) {
    data.append("location_accuracy_m", upload.locationAccuracyM);
  }
  if (upload.scanned) data.append("scanned", upload.scanned);
  return api.post<EquipmentHoursUpload>("/api/equipment-hours/upload_photo/", data, {
    silent: true,
  });
}

/** JB355: how this operator account clocks - 固定绑定 or the scan way. */
export interface OperatorMode {
  mode: "FIXED" | "SCAN";
  is_standby: boolean;
  qualifications: string[];
  is_active: boolean;
}

export function getOperatorMode(): Promise<OperatorMode> {
  return api.get<OperatorMode>("/api/equipment-hours/operator_mode/");
}

/**
 * The office's filters (Lucas 2026-10-10: 「可以filter设备等等」). No dates
 * means the latest records: the server answers with the range it chose.
 */
export interface EquipmentHoursQuery {
  project?: string;
  equipment?: string;
  supplier?: string;
  /** JB356: 操作人员 - his name (any case). */
  operator?: string;
  /** 车牌 / 设备编号 / 现场编号 search. */
  q?: string;
  date_from?: string;
  date_to?: string;
  /** JB356 待结算工时: "1" = only the rows in no live 工时结算单. */
  pending?: string;
  /** JB356 addendum: the operator's employer (`<uuid>`, `self`, `note:<name>`). */
  company?: string;
}

function clean(query: object): Record<string, string> {
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => Boolean(value)),
  ) as Record<string, string>;
}

/** One row per start-stop, newest first, with 累计工时 (added up oldest first). */
export function getEquipmentHoursDays(query: EquipmentHoursQuery): Promise<EquipmentHoursSessions> {
  return api.get<EquipmentHoursSessions>("/api/equipment-hours/get_days/", clean(query));
}

/**
 * The 供应商, 设备 and 操作人员 lists of the filter bar (JB356 「双向联动」):
 * each narrowed by the other choices and the dates (`from` / `to`), never by
 * its own.
 */
export interface EquipmentHoursOptionsQuery {
  project?: string;
  supplier?: string;
  equipment?: string;
  operator?: string;
  from?: string;
  to?: string;
}

export function getEquipmentHoursFilterOptions(
  query: EquipmentHoursOptionsQuery = {},
): Promise<EquipmentHoursFilterOptions> {
  return api.get<EquipmentHoursFilterOptions>("/api/equipment-hours/filter_options/", clean(query));
}

/** Per machine for a month; no month means the month of the newest record. */
export function getEquipmentHoursMonth(
  query: Omit<EquipmentHoursQuery, "date_from" | "date_to"> & { month?: string },
): Promise<EquipmentHoursMonth> {
  return api.get<EquipmentHoursMonth>("/api/equipment-hours/get_month/", clean(query));
}

/**
 * The office enters or corrects a session's end time - or, for a stop photo
 * with no start, its start time; kept with who and why.
 */
export async function adjustEquipmentDayEnd(
  payload: EquipmentDayAdjustmentPayload,
): Promise<EquipmentHoursSession> {
  // Silent: the dialog prints a refusal under its own 保存 (walk 12-04 - a
  // confirmed month's refusal showed there and again as a toast).
  const session = await api.post<EquipmentHoursSession>(
    "/api/equipment-hours/adjust_end/",
    payload,
    { silent: true },
  );
  toastSuccess(
    payload.start_at ? "equipmentHours.toast.startSaved" : "equipmentHours.toast.endSaved",
  );
  return session;
}

/**
 * 操作人员 and CIDB 卡号 of one session - or of every session of that machine
 * that day - written by the office (2026-10 I4, ID19). Kept as history.
 */
export async function setEquipmentSessionOperator(
  payload: EquipmentSessionOperatorPayload,
): Promise<EquipmentHoursSession[]> {
  const answer = await api.post<{ rows: EquipmentHoursSession[] }>(
    "/api/equipment-hours/set_operator/",
    payload,
  );
  toastSuccess("equipmentHours.toast.operatorSaved");
  return answer.rows;
}

/**
 * 改设备归属 (J1-13): a session scanned on the wrong machine counts for the
 * right one; the photos keep the machine they were taken of. Signed.
 */
export async function moveEquipmentSession(payload: {
  session: string;
  equipment: string;
  reason: string;
}): Promise<EquipmentHoursSession> {
  // Silent: its refusal is printed under 改设备 (`moveError`), once.
  const session = await api.post<EquipmentHoursSession>(
    "/api/equipment-hours/move_session/",
    payload,
    { silent: true },
  );
  toastSuccess("equipmentHours.toast.moved");
  return session;
}

/**
 * 「设备编号管理」: the project's working machines with their 现场编号 - or
 * every project's, with no project.
 */
export function getEquipmentSiteNumbers(project?: string): Promise<EquipmentHoursMachine[]> {
  return api.get<EquipmentHoursMachine[]>(
    "/api/equipment-hours/site_numbers/",
    project ? { project } : undefined,
  );
}

export interface EquipmentHoursSummaryLabels {
  title: string;
  equipment_label: string;
  site_no_label?: string;
  plate_label: string;
  supplier_label: string;
  sessions_label: string;
  hours_label: string;
  missing_label: string;
}

/** The table as a spreadsheet or a compact PDF: same rows, columns, filters (E7). */
export function exportEquipmentHoursDays(
  request: ExportRequest,
  summary: EquipmentHoursSummaryLabels,
): Promise<void> {
  return download("/api/equipment-hours/export_days/", {
    method: "POST",
    query: exportQuery(request),
    body: { ...exportBody(request), summary },
    fallbackFilename: `equipment-hours.${request.format}`,
  });
}

const MACHINE_CACHE = "mse.equipment-hours.machines";

/**
 * The machine list, also with no signal (B15 「可离线」).
 *
 * The operator often stands where there is no network when he starts the
 * machine. The last list this phone read for the site is kept and used when
 * the server cannot be reached - so the photo can still be taken and queued.
 */
export async function loadEquipmentHoursMachines(
  project: string,
): Promise<EquipmentHoursMachine[]> {
  const key = `${MACHINE_CACHE}.${project || "all"}`;
  try {
    const rows = await getEquipmentHoursMachines(project || undefined);
    try {
      window.localStorage.setItem(key, JSON.stringify(rows));
    } catch {
      // Storage blocked: the list still works while online.
    }
    return rows;
  } catch (error) {
    try {
      const cached = window.localStorage.getItem(key);
      if (cached) return JSON.parse(cached) as EquipmentHoursMachine[];
    } catch {
      // Fall through to the original failure.
    }
    throw error;
  }
}

/** 设备操作员工时 · 按月 (H16, HD13): the rows the list shows, as Excel or PDF. */
export function exportEquipmentHoursMonth(request: ExportRequest, totalLabel?: string): Promise<void> {
  return download("/api/equipment-hours/export_month/", {
    method: "POST",
    query: exportQuery(request),
    // JB255: 「自动汇总租赁费用，支持打印及导出」 - the file ends with the 合计 row.
    body: { ...exportBody(request), ...(totalLabel ? { total_label: totalLabel } : {}) },
    fallbackFilename: `equipment-hours-month.${request.format}`,
  });
}

/** 每日正常工时 of a project (J31): in force now, 8 when none is set. */
export interface EquipmentNormalHours {
  project: string;
  daily_hours: string;
  set_at: string | null;
  set_by_name?: string;
}

export function getEquipmentNormalHours(project: string): Promise<EquipmentNormalHours> {
  return api.get<EquipmentNormalHours>("/api/equipment-hours/get_normal_hours/", { project });
}

/** Change it from now on; sessions that ended before keep their settlement. */
export async function setEquipmentNormalHours(project: string, dailyHours: string): Promise<EquipmentNormalHours> {
  const saved = await api.post<EquipmentNormalHours>("/api/equipment-hours/set_normal_hours/", {
    project,
    daily_hours: dailyHours,
  });
  toastSuccess("equipmentHours.toast.normalSaved");
  return saved;
}

/** 设备清单今日状态 (J27): each machine's state today, Malaysia time. */
export type EquipmentTodayStatus = "WORKING" | "FINISHED" | "IDLE" | "LEFT";

export interface EquipmentToday {
  date: string;
  counts: Record<EquipmentTodayStatus, number>;
  rows: Array<{
    equipment: string;
    status: EquipmentTodayStatus;
    start_at: string | null;
    end_at: string | null;
    operator_name: string;
    cidb_no: string;
  }>;
}

export function getEquipmentToday(project?: string): Promise<EquipmentToday> {
  return api.get<EquipmentToday>("/api/equipment-hours/today_status/", project ? { project } : undefined);
}

// -- 操作人员资料 (JB233, 客户 11-20 事项 5) ------------------------------------

const OPERATORS = "/api/equipment-operators";

/** 「选择已登记的操作人员」: the project's driver links and operator accounts. */
export function listRegisteredOperators(project: string): Promise<RegisteredOperator[]> {
  return api.get<RegisteredOperator[]>(`${OPERATORS}/list_operators/`, { project });
}

/** One operator's papers, by his profile or by his driver link. */
export function getOperatorPapers(by: { profile?: string; link?: string }): Promise<OperatorPapers> {
  return api.get<OperatorPapers>(
    `${OPERATORS}/get_operator/`,
    by.profile ? { profile: by.profile } : { link: by.link ?? "" },
  );
}

export async function saveOperatorPapers(payload: OperatorPapersPayload): Promise<OperatorPapers> {
  const saved = await api.post<OperatorPapers>(`${OPERATORS}/save_operator/`, payload);
  toastSuccess("equipmentHours.toast.operatorSaved");
  return saved;
}

export function uploadOperatorFile(payload: {
  profile: string;
  section: OperatorFileSection;
  certificate?: string;
  file: File;
}): Promise<OperatorPaperFile> {
  const data = new FormData();
  data.append("profile", payload.profile);
  data.append("section", payload.section);
  if (payload.certificate) data.append("certificate", payload.certificate);
  data.append("file", payload.file);
  return api.post<OperatorPaperFile>(`${OPERATORS}/upload_certificate_file/`, data);
}

export function removeOperatorFile(file: string): Promise<{ id: string }> {
  return api.post<{ id: string }>(`${OPERATORS}/remove_certificate_file/`, { file });
}

/**
 * The file itself, fetched with the session - for the in-page viewer and,
 * `silent`, for a thumbnail (a thumbnail that fails stays a tile, no toast).
 */
export function operatorFileObjectUrl(
  file: Pick<OperatorPaperFile, "id">,
  { silent = false }: { silent?: boolean } = {},
): Promise<string> {
  return fetchObjectUrl(`${OPERATORS}/certificate_file/`, { query: { file: file.id, inline: "1" }, silent });
}

export function downloadOperatorFile(file: Pick<OperatorPaperFile, "id" | "original_name">): Promise<void> {
  return download(`${OPERATORS}/certificate_file/`, {
    query: { file: file.id },
    fallbackFilename: file.original_name,
  });
}
