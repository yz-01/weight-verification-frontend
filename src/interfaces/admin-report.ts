import type { Paginated } from "@/interfaces/api";
import type { ArchivedReportFile } from "@/interfaces/report-archive";

export type AdminReportType =
  | "contractors"
  | "recyclers"
  | "business"
  | "saas"
  | "commission"
  | "cwe"
  | "operations"
  // JB437 (客户 12-18): 垃圾清运报表 / 废料处理报表.
  | "garbage"
  | "scrap";

/** One clearance job behind a 垃圾清运 / 废料处理 report (JB437). */
export interface ClearanceRecord {
  id: string;
  company: string;
  company_name: string;
  state: string;
  /** `null` with `platform_closed`: the company has not opened 「允许 MSE 查看」. */
  project_name: string | null;
  reference_no: string | null;
  created_at: string;
  status: string;
  trip_total: number;
  weight_kg: string | null;
  trips: Array<{
    seq: number;
    status: string;
    vehicle_plate: string;
    do_no: string;
    weight_kg: string | null;
  }> | null;
  photos: Array<{ url: string; kind: string; captured_at: string }> | null;
  platform_closed?: boolean;
}

export interface AdminReportFilters {
  report_type: AdminReportType;
  date_from?: string;
  date_to?: string;
  company?: string;
  project?: string;
  state?: string;
}

export interface AdminReportMetric {
  key: string;
  value: string | number;
  unit: "count" | "kg" | "MYR" | "percent";
}

export interface AdminReportData {
  report_type: AdminReportType;
  period: { from: string; to: string };
  filters: { company: string; project: string; state: string };
  metrics: AdminReportMetric[];
  generated_at: string;
}

export interface AdminReportFilterOptions {
  report_types: AdminReportType[];
  companies: Array<{
    id: string;
    code: string;
    name: string;
    type: "CONTRACTOR" | "RECYCLER";
    state: string;
  }>;
  projects: Array<{
    id: string;
    code: string;
    name: string;
    company: string;
    state: string;
  }>;
  states: string[];
}

export interface ReportExportRecord extends ArchivedReportFile {
  id: string;
  /** Whose file: MSE's own (`PLATFORM`) or a customer's (JB220: preview only for MSE). */
  scope?: "PLATFORM" | "CONTRACTOR" | "RECYCLER";
  report_type: AdminReportType;
  export_format: "PDF" | "EXCEL";
  date_from: string;
  date_to: string;
  filters: { company?: string; project?: string; state?: string };
  file_name: string;
  metric_count: number;
  generated_by_name: string;
  generated_by_email: string;
  created_at: string;
}

export type ReportExportHistory = Paginated<ReportExportRecord>;
