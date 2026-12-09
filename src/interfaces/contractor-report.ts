import type { Paginated } from "@/interfaces/api";
import type { ArchivedReportFile } from "@/interfaces/report-archive";

export type ContractorReportType =
  | "progress"
  | "safety"
  | "consultant"
  | "attendance"
  | "equipment"
  | "recycling"
  | "schedule"
  | "target"
  | "photos"
  | "documents"
  // 工程进度's own reports (I8, ID24).
  | "daily_report"
  | "progress_summary"
  // The four modules that had no report (I11, ID27).
  | "field_tasks"
  | "material_outgoing"
  | "claims"
  | "sundry_claims"
  // 材料退货记录（RN）and 材料不合格记录 (J29).
  | "material_returns"
  | "material_rejections"
  // 设备检验 (JB330, 客户 12-03 事项 8).
  | "equipment_inspections"
  // 材料取样 / 检测 (JB334, 客户 12-03 事项 12).
  | "material_samples";

/**
 * A report being made in the background, or one that was not made (JB48):
 * the top lines of 「报表导出历史」. A finished one is an ordinary history row.
 */
export interface ContractorReportJob {
  id: string;
  report_type: string;
  title: string;
  date_from: string | null;
  date_to: string | null;
  record_count: number;
  status: "PREPARING" | "FAILED";
  /** Why it was not made: `failed`, or `interrupted` (the server restarted). */
  failure: "" | "failed" | "interrupted";
  /** The report page it was exported from, for 「重新导出」. */
  return_to: string;
  /**
   * JB395: the export request as it was sent, which 「重新导出」 sends again;
   * `null` on a job from before - it opens the report page instead.
   */
  replay?: ContractorReportJobReplay | null;
  created_at: string;
}

export interface ContractorReportJobReplay {
  path: string;
  query: Record<string, string>;
  body: Record<string, unknown>;
  /** The project it was sent with (`X-MSE-Project`); `""` for none. */
  project: string;
}

export interface ContractorReportFilters {
  report_type: ContractorReportType;
  date_from?: string;
  date_to?: string;
  project?: string;
  /** The report menu's level under the report (D6). */
  category?: string;
  /** Its level below that, for equipment and documents. */
  subcategory?: string;
  actor?: string;
  keyword?: string;
  /** The filter bar (2026-10-10): each report reads only its own. */
  status?: string;
  event?: string;
  geofence?: string;
  equipment?: string;
  supplier?: string;
  direction?: string;
  record_type?: string;
  counterparty?: string;
  subcontractor?: string;
  plan?: string;
  target_type?: string;
  /** JB346: 进度 Claim 报表 from 项目现场费用总览 - only 已结算, by 审核归档 day. */
  settled?: string;
}

/** A filter of the report centre's filter bar (`lib/report-filters`). */
export type ReportFilterKey =
  | "status"
  | "actor"
  | "event"
  | "geofence"
  | "equipment"
  | "supplier"
  | "direction"
  | "record_type"
  | "counterparty"
  | "plan"
  | "target_type"
  // 分包商 on the Progress Claim report (I10, ID7).
  | "subcontractor"
  // 材料名称 and 规格 on the two material reports (J29).
  | "material"
  | "specification"
  // 照片来源 on the photo report (JB29).
  | "origin"
  // 检验结果 and 有效状态 on the 设备检验 report (JB330).
  | "result"
  | "validity"
  // 检测结果 on the 材料取样 report (JB334).
  | "test_state";

/**
 * One choice of a filter. `label` is a name (a person, a machine) or, for a
 * code, the code itself, which the screen words in the reader's language.
 */
export interface ReportFilterOption {
  value: string;
  label: string;
  /** A recycling status, worded by the record type it belongs to. */
  record_type?: string;
}

/** `get_report_filters`: the report's filters and the choices of each. */
export interface ContractorReportFilterOptions {
  report_type: ContractorReportType;
  filters: ReportFilterKey[];
  options: Partial<Record<ReportFilterKey, ReportFilterOption[]>>;
}

export interface ContractorReportData {
  report_type: ContractorReportType;
  period: { from: string; to: string };
  project: string;
  columns: string[];
  rows: Array<Record<string, string | number | boolean | null>>;
  /** Each row's record, link and photograph, in the rows' order. */
  records?: ContractorReportRecord[];
  total: number;
  truncated: boolean;
  generated_at: string;
  /** 设备租赁费用报表 (JB257): each machine's rental fee and the 累计总金额. */
  rental?: RentalReport;
  /**
   * 清运与回收报表 (JB287): 垃圾清运's 费用金额 added up (null when amounts are
   * hidden) and the jobs whose supplier has no fee yet.
   */
  disposal_fees?: {
    amount_total: string | null;
    /** JB301: 已结算 (what 项目现场费用总览 counts) and 参考 (not settled yet). */
    settled_amount?: string | null;
    reference_amount?: string | null;
    no_fee_count: number;
    running_count?: number;
  };
  /** 设备检验 (JB330): 合格 / 不合格 / 30 天内到期 / 已过期 over the rows. */
  inspection_counts?: {
    total: number;
    pass: number;
    fail: number;
    expiring: number;
    expired: number;
  };
  /** 材料取样 (JB334): 未检测 / 合格 / 不合格 / 部分 over the rows. */
  sample_counts?: {
    total: number;
    untested: number;
    pass: number;
    fail: number;
    partial: number;
  };
}

/** One machine of 设备租赁费用报表 (JB257); money as strings, null when hidden. */
export interface RentalReportRow {
  equipment_id: string;
  equipment: string;
  site_no: string;
  supplier_name: string;
  rental_method: string;
  rental_terms: import("@/interfaces/equipment-hours").RentalTermsValues | Record<string, never>;
  entry_date: string;
  exit_date: string;
  days_on_site: number | null;
  days_worked: number;
  normal_hours: string;
  overtime_hours: string;
  base_rent: string | null;
  overtime_fee: string | null;
  diesel_fee: string | null;
  adjustment_amount: string | null;
  rental_total: string | null;
  confirmed_months: string[];
}

export interface RentalReport {
  rows: RentalReportRow[];
  totals: {
    days_worked: number;
    normal_hours: string;
    overtime_hours: string;
    base_rent: string | null;
    overtime_fee: string | null;
    diesel_fee: string | null;
    adjustment_amount: string | null;
    rental_total: string | null;
    /** JB346: the 已结算 月结单 part - 项目现场费用总览's card; absent when the report is narrowed. */
    settled_amount?: string | null;
  };
}

/**
 * What a preview row is, beside its columns: the record it opens and its
 * first photograph (the small stamped thumbnail). `kind` is `null` for a row
 * that is not one record anywhere (a schedule task, a target).
 */
export interface ContractorReportRecord {
  kind: string | null;
  id: string | null;
  project_id: string | null;
  /** A clock-in opens that person's day in 人员进场记录. */
  user_id: string | null;
  date: string | null;
  cover_photo_url: string | null;
  photo_count: number;
}

export interface ContractorReportOptions {
  report_types: ContractorReportType[];
  projects: Array<{ id: string; code: string; name: string }>;
  photo_categories: Array<{ value: string; label: string }>;
  photo_uploaders: Array<{ id: string; name: string }>;
}

/** One row of a report menu level (D6): what to filter by and its name. */
export interface ReportLevelRow {
  value: string;
  label: string;
  /** Beside a name two projects share, when no project is chosen. */
  project_code: string;
  /** Whether hovering it opens another level. */
  has_children: boolean;
  /** 「已停用」 beside a category that is off but still has records (I11). */
  is_active?: boolean;
  /** A system 分类组 with no name of its own: named by its module (I11). */
  module?: string | null;
}

/** One row of 报表导出历史, and the file it keeps (`ArchivedReportFile`). */
export interface ContractorReportExportRecord extends ArchivedReportFile {
  id: string;
  /**
   * `dashboard`: the 现场看板 export, kept in the same history; and
   * `material_issue_statement`, 材料领用's 结账单 (JB179).
   */
  report_type: ContractorReportType | "dashboard" | "material_issue_statement";
  export_format: "PDF" | "EXCEL";
  date_from: string;
  date_to: string;
  /** The conditions it was generated with: project, levels, the filter bar. */
  filters: Record<string, string | undefined>;
  file_name: string;
  metric_count: number;
  project: string | null;
  project_name: string | null;
  generated_by_name: string;
  generated_by_email: string;
  created_at: string;
  /** Its prints, downloads and sends (JB27). */
  file_action_count?: number;
  /** The row without a file it was generated again for (JB27), and when that was generated. */
  regenerated_from?: string | null;
  regenerated_from_at?: string | null;
  /** The new row this one was generated again as, once (JB27). */
  regenerated_as?: string | null;
}

export type ContractorReportHistory = Paginated<ContractorReportExportRecord>;
