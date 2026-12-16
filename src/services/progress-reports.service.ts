/**
 * 现场照片, 日报告 and 项目进度摘要 - the progress page's tabs (2026-10 B17).
 */
import type { ListQuery } from "@/interfaces/api";
import type {
  DailyReport,
  DailyReportCollection,
  DailyReportMonthBook,
  DailyReportMonthBookQuery,
  DailyReportPayload,
  ProgressPhoto,
  ProgressSummary,
  SummaryBlock,
} from "@/interfaces/progress-reports";
import { api, download, fetchAsFile, toastSuccess } from "@/services/api-client";
import { exportBody, exportQuery, type ExportRequest } from "@/services/contractor.service";
import type { WeatherReading } from "@/lib/weather-words";

/** 现场照片: progress photographs by project, 施工分类 and day. */
export const getProgressPhotos = (query: ListQuery = {}) =>
  api.list<ProgressPhoto>("/api/site-progress/get_photos/", query);

/** The list: each report's counts, not its photographs (`compact`). */
export const getDailyReports = (query: ListQuery = {}) =>
  api.list<DailyReport>("/api/daily-reports/get_reports/", { ...query, compact: "1" });

export const getDailyReport = (id: string) =>
  api.get<DailyReport>(`/api/daily-reports/${id}/get_report/`);

/**
 * A report for its form (JB352): with `candidates` - everything it collected,
 * each record and photograph with its tick.
 */
export const getDailyReportForForm = (id: string) =>
  api.get<DailyReport>(`/api/daily-reports/${id}/get_report/`, { candidates: "1" });

/** An opened report's book: its project's reports of its month (JB175). */
export const getDailyReportMonthBook = (query: DailyReportMonthBookQuery) =>
  api.get<DailyReportMonthBook>("/api/daily-reports/get_month_book/", query);

/** The list of reports, as Excel or PDF (H16, HD13); each report has its own PDF. */
export function exportDailyReports(request: ExportRequest): Promise<void> {
  return download("/api/daily-reports/export_reports/", {
    method: "POST",
    query: exportQuery(request),
    body: exportBody(request),
    fallbackFilename: `daily-reports.${request.format}`,
  });
}

/** Every record and photograph of these days, as a report would hold them (H15). */
export const collectDailyReportEntries = (query: {
  project: string;
  date_from: string;
  date_to: string;
}) => api.get<DailyReportCollection>("/api/daily-reports/collect_entries/", query);

/**
 * The 日报天气 line a save would write now (JB400, JB423, JB428 客户 12-17
 * 事项 1 「必须由系统自动生成」): the project's rain from its first rain record
 * to today and today's live weather, in the reader's language - for a saved
 * `report`, the line saving it would leave. Shown only: the server makes the
 * line itself at every save. `text` is null for a project this reader cannot
 * see. Silent - the form says so itself.
 */
export interface DailyReportWeatherLine {
  text: string | null;
  rain: { days: number; times: number; minutes: number } | null;
  today_weather: string | null;
  weather: WeatherReading | null;
  /** The line the system made on the day the report was written stays (JB428). */
  kept?: boolean;
  /** Words somebody typed before JB428, which the line takes the place of. */
  replaces?: string | null;
}

export const getDailyReportWeather = (query: {
  project: string;
  report?: string;
  lang: string;
}) => api.get<DailyReportWeatherLine>("/api/daily-reports/get_weather/", query, { silent: true });

/** The report as a PDF, fetched once for 预览 · 打印 · 导出 · 发送 (H15). */
export const dailyReportPdfFile = (id: string, lang: string, name: string) =>
  fetchAsFile(`/api/daily-reports/${id}/get_report_pdf/`, {
    method: "GET",
    query: { lang },
    fallbackFilename: `${(name || "daily-report").replace(/[\\/:*?"<>|]+/g, "-")}.pdf`,
  });

/**
 * Write a daily report. Since JB399 the editor sends no PIN of its own: the
 * server answers `sign_off_pin_required` and the shared dialog asks once, at
 * 【保存】 (客户 12-12 事项 2). `signOffPin` stays for a caller that has one.
 */
export async function createDailyReport(payload: DailyReportPayload, signOffPin?: string) {
  const row = await api.post<DailyReport>("/api/daily-reports/create_report/", payload, {
    signOffPin: signOffPin || undefined,
  });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

export async function updateDailyReport(
  id: string,
  payload: Partial<Omit<DailyReportPayload, "project">>,
  signOffPin?: string,
) {
  const row = await api.patch<DailyReport>(`/api/daily-reports/${id}/update_report/`, payload, {
    signOffPin: signOffPin || undefined,
  });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

/** Removed with a reason (删除原因) and the sign-off PIN (I29). */
export async function deleteDailyReport(id: string, reason: string, signOffPin?: string) {
  await api.delete(`/api/daily-reports/${id}/delete_report/`, {
    body: { reason },
    signOffPin: signOffPin || undefined,
  });
  toastSuccess("contractorOps.toast.removed");
}

export const getProgressSummaries = (query: ListQuery = {}) =>
  api.list<ProgressSummary>("/api/progress-summaries/get_summaries/", query);

export const getProgressSummary = (id: string) =>
  api.get<ProgressSummary>(`/api/progress-summaries/${id}/get_summary/`);

/** The blocks as the server stores them: a photo group's photos stay behind. */
function storedBlocks(blocks: SummaryBlock[]) {
  return blocks.map((block) => {
    if (block.type !== "photos") return block;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { photos, ...rest } = block;
    return rest;
  });
}

export async function createProgressSummary(payload: {
  project: string;
  title: string;
  blocks: SummaryBlock[];
}) {
  const row = await api.post<ProgressSummary>("/api/progress-summaries/create_summary/", {
    ...payload,
    blocks: storedBlocks(payload.blocks),
  });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

export async function updateProgressSummary(
  id: string,
  payload: { title?: string; blocks?: SummaryBlock[] },
) {
  const row = await api.patch<ProgressSummary>(`/api/progress-summaries/${id}/update_summary/`, {
    ...payload,
    ...(payload.blocks ? { blocks: storedBlocks(payload.blocks) } : {}),
  });
  toastSuccess("contractorOps.toast.saved");
  return row;
}

export async function deleteProgressSummary(id: string) {
  await api.delete(`/api/progress-summaries/${id}/delete_summary/`);
  toastSuccess("draftRecords.deleted");
}

/** JB25: 【确认归档】 - locked from now on, and only then printed and sent. */
export async function archiveProgressSummary(id: string) {
  const row = await api.post<ProgressSummary>(`/api/progress-summaries/${id}/archive_summary/`, {});
  toastSuccess("draftRecords.archivedToast");
  return row;
}

/** The summary as a PDF, its blocks in order (H16): 预览 · 打印 · 导出 · 发送. */
export const progressSummaryPdfFile = (id: string, lang: string, title: string) =>
  fetchAsFile(`/api/progress-summaries/${id}/get_summary_pdf/`, {
    method: "GET",
    query: { lang },
    fallbackFilename: `${(title || "progress-summary").replace(/[\\/:*?"<>|]+/g, "-")}.pdf`,
  });
