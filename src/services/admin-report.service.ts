import type { ListQuery, Paginated } from "@/interfaces/api";
import type {
  AdminReportData,
  AdminReportFilterOptions,
  AdminReportFilters,
  ClearanceRecord,
  ReportExportRecord,
} from "@/interfaces/admin-report";
import { api, download } from "@/services/api-client";

export function getAdminReport(filters: AdminReportFilters): Promise<AdminReportData> {
  return api.get<AdminReportData>(
    "/api/report-center/get_report/",
    filters as unknown as ListQuery,
  );
}

/** The records behind a 垃圾清运 / 废料处理 report, with lorries and photos (JB437). */
export function getClearanceRecords(
  filters: AdminReportFilters,
): Promise<{ results: ClearanceRecord[]; count: number }> {
  return api.get<{ results: ClearanceRecord[]; count: number }>(
    "/api/report-center/get_clearance_records/",
    filters as unknown as ListQuery,
  );
}

export function getAdminReportFilterOptions(): Promise<AdminReportFilterOptions> {
  return api.get<AdminReportFilterOptions>(
    "/api/report-center/get_filter_options/",
  );
}

export function getAdminReportHistory(
  query: ListQuery = {},
): Promise<Paginated<ReportExportRecord>> {
  return api.list<ReportExportRecord>(
    "/api/report-center/get_export_history/",
    query,
  );
}

export function exportAdminReport(
  input: AdminReportFilters & {
    format: "PDF" | "EXCEL";
    title: string;
    subtitle: string;
    metric_label: string;
    value_label: string;
    unit_label: string;
    metric_labels: Record<string, string>;
    /** JB437: the clearance reports' record table, in the reader's words. */
    record_labels?: Record<string, string | Record<string, string>>;
    photo_label?: string;
    empty_label?: string;
  },
): Promise<void> {
  return download("/api/report-center/export_report/", {
    method: "POST",
    body: input,
    fallbackFilename:
      input.format === "PDF" ? "mse-report.pdf" : "mse-report.xlsx",
  });
}
