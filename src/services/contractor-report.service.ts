import type { ListQuery, Paginated } from "@/interfaces/api";
import type {
  ContractorReportData,
  ContractorReportExportRecord,
  ContractorReportFilterOptions,
  ContractorReportFilters,
  ContractorReportJob,
  ContractorReportJobReplay,
  ContractorReportOptions,
  ContractorReportType,
  ReportLevelRow,
} from "@/interfaces/contractor-report";
import { api, download } from "@/services/api-client";

export function getContractorReportOptions(): Promise<ContractorReportOptions> {
  return api.get("/api/contractor-reports/get_filter_options/");
}

/** One level of the report menu under a report, or under a parent row (D6). */
export async function getReportCategories(query: {
  report_type: ContractorReportType;
  project?: string;
  parent?: string;
}): Promise<ReportLevelRow[]> {
  const data = await api.get<{ results: ReportLevelRow[] }>(
    "/api/contractor-reports/get_report_categories/",
    query as unknown as ListQuery,
  );
  return data.results;
}

/** One report's filter bar: its filters and their choices (2026-10-10). */
export function getReportFilters(query: {
  report_type: ContractorReportType;
  project?: string;
}): Promise<ContractorReportFilterOptions> {
  return api.get(
    "/api/contractor-reports/get_report_filters/",
    query as unknown as ListQuery,
  );
}

export function getContractorReport(
  filters: ContractorReportFilters,
): Promise<ContractorReportData> {
  return api.get(
    "/api/contractor-reports/get_report/",
    filters as unknown as ListQuery,
  );
}

/** The reports being made in the background, and those not made (JB48). */
export async function getContractorReportJobs(): Promise<ContractorReportJob[]> {
  const data = await api.get<{ results: ContractorReportJob[] }>(
    "/api/contractor-reports/get_export_jobs/",
  );
  return data.results;
}

/**
 * 「重新导出」 on a report that was not made (JB395, Lucas 12-09: 「不能直接重新
 * 生成吗」): the same export sent again as it was sent - the same address,
 * conditions, format, words and project - naming the job it stands in for.
 * A big one answers 「准备中」 (`REPORT_QUEUED`); a small one is the file.
 */
export function retryContractorReportJob(
  job: Pick<ContractorReportJob, "id"> & { replay: ContractorReportJobReplay },
): Promise<void> {
  const { replay } = job;
  return download(replay.path, {
    method: "POST",
    query: replay.query as unknown as ListQuery,
    body: { ...replay.body, retry_of: job.id },
    project: replay.project,
    fallbackFilename: replay.body.format === "EXCEL" || replay.body.format === "excel"
      ? "report.xlsx"
      : "report.pdf",
  });
}

export function getContractorReportHistory(
  query: ListQuery = {},
): Promise<Paginated<ContractorReportExportRecord>> {
  return api.list("/api/contractor-reports/get_export_history/", query);
}

/** The latest day a daily report covers - where 「日报告」 opens (I8, ID24). */
export function getLatestReportDay(query: {
  report_type: "daily_report";
  project?: string;
}): Promise<{ day: string | null }> {
  return api.get(
    "/api/contractor-reports/get_latest_day/",
    query as unknown as ListQuery,
  );
}

export function exportContractorReport(
  input: ContractorReportFilters & {
    format: "PDF" | "EXCEL";
    title: string;
    subtitle: string;
    column_labels: Record<string, string>;
    /** The words for each column's codes, `{column: {code: words}}` (10-28). */
    column_values?: Record<string, Record<string, string>>;
    /** The language a report printed whole is worded in (日报告, 项目进度摘要). */
    lang?: string;
    /** A history row without a file, generated again from its conditions (JB27). */
    regenerated_from?: string;
    /** The report page, for a background report's 「重新导出」 (JB48). */
    return_to?: string;
    /** 「不包含照片」 (JB257): `false` for the tables only; left out, as before. */
    include_photos?: boolean;
    /** 设备租赁费用报表 (JB257): the machine table's words in the file. */
    rental_labels?: Record<string, unknown>;
  },
): Promise<void> {
  return download("/api/contractor-reports/export_report/", {
    method: "POST",
    body: input,
    fallbackFilename:
      input.format === "PDF" ? "contractor-report.pdf" : "contractor-report.xlsx",
  });
}
