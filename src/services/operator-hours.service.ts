/**
 * 操作人员工时结算 (JB356, 客户 12-07 事项 9): `/api/operator-hours-statements/`.
 *
 * 「完善操作人员正常工时及超时工时单价设定，自动汇总工时及计算金额。保留现有设备租赁
 * 结算，完善独立的操作人员工时结算，两者均支持按日、按月及指定日期范围结算。设备租赁与
 * 操作人员工时分别核对、结算及归档，互不影响。」
 *
 * - 工时单价: per operator or a company's default, with 生效日期 and 价格历史
 *   (PIN `operator_hours.rate`).
 * - 工时结算单: project + company (供应商 / 本公司) + one operator or all +
 *   按日 / 按月 / 指定日期范围; 【先看一下】 then 【生成工时结算单】 (PIN
 *   `operator_hours.statement`), OHS-<project>-001.
 * - 核对 / 结算 are the shared ones (`return-check.service`, kind `OPERATOR`).
 * - 已结算 archive: by company, then searched by dates / machine / operator.
 */

import type { OperatorStatementStatus } from "@/interfaces/equipment-hours";
import type { RecordReconciliation } from "@/interfaces/reconciliation";
import { api, fetchAsFile, toastSuccess } from "@/services/api-client";

const BASE = "/api/operator-hours-statements/";

/** 本公司 - the company key of machines with no supplier. */
export const OWN_COMPANY = "self";

export type OperatorPeriodKind = "DAY" | "MONTH" | "RANGE";

// -- rates ----------------------------------------------------------------------

export type OperatorRateScope = "OPERATOR" | "SUPPLIER";

export interface OperatorRateRow {
  id: string;
  scope: OperatorRateScope;
  operator_key: string;
  operator_name: string;
  /** `<supplier id>` or `self` (本公司). */
  supplier_key: string;
  supplier_name: string;
  name: string;
  /** RM per hour; null for a reader without 「金额查看」. */
  normal_rate: string | null;
  overtime_rate: string | null;
  currency: string;
  effective_from: string;
  /** Starts after today: the coming rate. */
  upcoming: boolean;
  note: string;
  created_by_name: string;
  created_at: string;
  previous: { normal_rate: string | null; overtime_rate: string | null; effective_from: string } | null;
}

export interface OperatorRatePayload {
  scope: OperatorRateScope;
  operator_name?: string;
  supplier_key?: string;
  normal_rate: string;
  overtime_rate: string;
  effective_from: string;
  note?: string;
}

export interface OperatorRateOptions {
  operators: { key: string; name: string }[];
  /** `self` first (本公司, name ""), then the suppliers. */
  companies: { key: string; name: string }[];
}

export const getOperatorRates = () => api.get<{ rows: OperatorRateRow[] }>(`${BASE}get_rates/`);

export const getOperatorRateHistory = (row: Pick<OperatorRateRow, "scope" | "operator_key" | "supplier_key">) =>
  api.get<{ rows: OperatorRateRow[] }>(`${BASE}get_rate_history/`, {
    scope: row.scope,
    operator_key: row.operator_key,
    supplier_key: row.supplier_key,
  });

export const getOperatorRateOptions = () => api.get<OperatorRateOptions>(`${BASE}get_rate_options/`);

export async function setOperatorRate(payload: OperatorRatePayload): Promise<OperatorRateRow> {
  // Written out, so the route check (core.tests.test_ui_reachability) finds it.
  const row = await api.post<OperatorRateRow>("/api/operator-hours-statements/set_rate/", payload);
  toastSuccess("jb356.rates.savedToast");
  return row;
}

// -- statements -------------------------------------------------------------------

export interface OperatorStatementLine {
  key: string;
  work_date: string;
  equipment: string;
  equipment_no: string;
  equipment_code: string;
  equipment_name: string;
  plate: string;
  operator_name: string;
  cidb_no: string;
  /** The operator's company (JB417 names it on a 「全部公司」 statement's lines). */
  company_key?: string;
  company_name?: string;
  start_at: string | null;
  end_at: string | null;
  hours: string;
  normal_hours: string;
  overtime_hours: string;
  normal_rate: string | null;
  overtime_rate: string | null;
  rate_scope: OperatorRateScope | "";
  rate_missing: boolean;
  normal_amount: string | null;
  overtime_amount: string | null;
  amount: string | null;
}

export interface OperatorStatementTotals {
  row_count: number;
  normal_hours_total: string;
  overtime_hours_total: string;
  hours_total: string;
  normal_amount: string | null;
  overtime_amount: string | null;
  amount_total: string | null;
  unpriced_count: number;
}

/**
 * JB401 (客户 12-12 事项 4): 工时结算单 (`HOURS`), or 内部操作人员工资结算单
 * (`WAGES`, `OPW-…`): 本公司's own operators, own and rented machines alike.
 */
export type OperatorStatementKind = "HOURS" | "WAGES";

/** JB401: in 核对, an internal wages statement's company (apart from 本公司's 工时结算单). */
export const WAGES_COMPANY_KEY = "wages:self";

/**
 * JB417 (客户 12-14 事项 2: 「请将手指位置的公司栏开放为「全部公司」」): an internal
 * wages statement of every company bound to the project through its operators.
 */
export const ALL_COMPANIES = "all_companies";

export interface OperatorStatementSummary extends OperatorStatementTotals {
  id: string;
  statement_no: string;
  /** JB401; a statement from before it is `HOURS`. */
  kind?: OperatorStatementKind;
  project: string;
  project_name: string;
  company_key: string;
  /** "" for 本公司 (the screens word it). */
  company_name: string;
  /** "" = all that company's operators. */
  operator_key: string;
  operator_name: string;
  period_kind: OperatorPeriodKind;
  date_from: string;
  date_to: string;
  status: OperatorStatementStatus;
  currency: string;
  generated_by_name: string;
  generated_at: string;
  check: { id: string; check_no: string } | null;
  settlement: { id: string; settlement_no: string } | null;
  check_no: string;
  settlement_no: string;
  cancelled_at: string | null;
  /**
   * JB393: hours rows of rented machines a statement made before the fix
   * holds - it is not checked / settled (the 设备租赁月结单 settles them).
   */
  rented_count?: number;
}

export interface OperatorStatement extends OperatorStatementSummary {
  lines: OperatorStatementLine[];
  cancelled_by_name: string;
  cancel_reason: string;
  links?: RecordReconciliation | null;
  check_voucher_no: string;
  settlement_voucher_no: string;
}

export interface OperatorStatementChoices {
  project: string;
  company: string;
  /** "" = all the company's operators. */
  operator: string;
  period_kind: OperatorPeriodKind;
  date?: string;
  month?: string;
  date_from?: string;
  date_to?: string;
  /** JB401: `WAGES` = 内部操作人员工资结算 (the company is 本公司, always). */
  kind?: OperatorStatementKind;
}

export interface OperatorStatementSkipped {
  /** Already in a live statement - with its numbers. */
  in_statement: number;
  in_statement_numbers: string[];
  /** No 操作人员 written. */
  no_operator: number;
  /** 缺开工 / 缺收工: no hours yet. */
  incomplete: number;
  /** JB393: on rented machines - settled on the 设备租赁月结单. */
  rented?: number;
  /** JB401 (internal wages): already settled in a 工时结算单 of 本公司 - with its numbers. */
  in_hours_statement?: number;
  in_hours_statement_numbers?: string[];
  /** JB401 (internal wages): the operator is not 本公司's own. */
  not_own?: number;
  /** JB401 (Lucas 12-12: B; a 工时结算单 of 本公司): already paid in a 内部工资结算单 - with its numbers. */
  in_wages_statement?: number;
  in_wages_statement_numbers?: string[];
}

export interface OperatorStatementPreview extends OperatorStatementTotals {
  project: string;
  project_name: string;
  company_key: string;
  company_name: string;
  operator_key: string;
  operator_name: string;
  period_kind: OperatorPeriodKind;
  date_from: string;
  date_to: string;
  lines: OperatorStatementLine[];
  skipped: OperatorStatementSkipped;
  unpriced: { count: number; names: string[] };
  warnings: { code: string; count: number; names: string[] }[];
  /** JB356 addendum: the days of a 按月 statement already settled by day (left out). */
  day_settled?: { days: number; numbers: string };
}

export interface OperatorStatementFilterOptions {
  date_from: string;
  date_to: string;
  companies: { key: string; name: string; pending_count: number }[];
  operators: { key: string; name: string; pending_count: number }[];
}

export type OperatorStatementCounts = Record<OperatorStatementStatus, number>;

export interface OperatorStatementList {
  rows: OperatorStatementSummary[];
  counts: OperatorStatementCounts;
  all: number;
}

export interface OperatorStatementQuery {
  status?: OperatorStatementStatus | "";
  project?: string;
  company?: string;
  from?: string;
  to?: string;
  /** A machine id, or part of its number / name / plate. */
  equipment?: string;
  /** Part of the operator's name. */
  operator?: string;
  search?: string;
  /** JB401: which statements (工时结算单 when not given). */
  kind?: OperatorStatementKind;
}

function clean(query: object): Record<string, string> {
  return Object.fromEntries(Object.entries(query).filter(([, value]) => Boolean(value))) as Record<string, string>;
}

export const getOperatorStatements = (query: OperatorStatementQuery) =>
  api.get<OperatorStatementList>(BASE, clean(query));

export const getOperatorStatement = (id: string) => api.get<OperatorStatement>(`${BASE}${id}/get_statement/`);

export const getOperatorStatementOptions = (query: {
  project: string;
  company?: string;
  from?: string;
  to?: string;
  kind?: OperatorStatementKind;
}) =>
  api.get<OperatorStatementFilterOptions>(`${BASE}get_filter_options/`, clean(query));

/** 【先看一下】: what 【生成工时结算单】 would keep, and what is left out and why. */
export const previewOperatorStatement = (choices: OperatorStatementChoices) =>
  api.get<OperatorStatementPreview>(`${BASE}preview_statement/`, clean(choices));

/**
 * 【生成工时结算单】. JB401: an internal wages statement sends the PIN typed
 * when 【内部操作人员工资结算】 opened (`pin`), so it is typed once.
 */
export async function createOperatorStatement(choices: OperatorStatementChoices, pin?: string): Promise<OperatorStatement> {
  const statement = await api.post<OperatorStatement>(
    "/api/operator-hours-statements/create_statement/",
    clean(choices),
    pin ? { signOffPin: pin } : undefined,
  );
  toastSuccess(statement.kind === "WAGES" ? "jb401.generatedToast" : "jb356.statement.generatedToast", {
    number: statement.statement_no,
  });
  return statement;
}

/** 【作废】, only while 待核对: reason + PIN `operator_hours.statement`. */
export async function cancelOperatorStatement(id: string, reason: string): Promise<OperatorStatement> {
  const statement = await api.post<OperatorStatement>(`/api/operator-hours-statements/${id}/cancel_statement/`, { reason });
  toastSuccess("jb356.statement.cancelledToast", { number: statement.statement_no });
  return statement;
}

/** 「工时结算单」 A4: what 预览 · 打印 · 导出 · 发送 act on. */
export const operatorStatementPdfFile = (id: string, lang: string, number: string) =>
  fetchAsFile(`${BASE}${id}/get_statement_pdf/`, {
    method: "GET",
    query: { lang },
    fallbackFilename: `${number || "operator-hours-statement"}.pdf`,
  });

/** 「历史档案按公司归类」: the companies with 已结算 statements. */
export interface OperatorArchiveCompany {
  company: string;
  company_name: string;
  statements: number;
  total: string | null;
}

export const getOperatorArchiveCompanies = (project?: string, kind?: OperatorStatementKind) =>
  api.get<{ rows: OperatorArchiveCompany[] }>(`${BASE}archive_companies/`, clean({ project, kind }));

/** 【核对与结算】's first step: the companies with statements waiting. */
export const getOperatorPendingCompanies = (project?: string) =>
  api.get<{
    rows: { company_key: string; company_name: string; kind?: OperatorStatementKind; statements: OperatorStatementSummary[] }[];
  }>(
    `${BASE}get_pending_companies/`,
    project ? { project } : {},
  );
