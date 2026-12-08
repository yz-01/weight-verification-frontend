/**
 * 退货核对 (JB188, 客户 11-13): 「待核对／已核对」, 【退货核对】 and one 核对.
 *
 * `/api/material-return-checks/`: the list of checks (「已核对」, newest first,
 * following the top bar), one check (its returns, the shared details), the
 * suppliers with returns waiting to be checked, the check itself (one
 * request: the ticked returns, the remark and the vouchers, signed with the
 * six-digit PIN `material_return.check`) and its PDF, 「退货核对单」.
 *
 * JB277 (客户 11-26 事项 18): every check carries 凭证编号 and at least one
 * voucher, both required. JB278 (事项 19): the same for 材料领用 (`kind:
 * "ISSUE"`, by 所属公司, numbers MO-IS…) and a 结算 after 核对 for both kinds.
 * JB280 (事项 21): the equipment rental statements' 核对与结算 (`kind:
 * "RENTAL"`) are the same calls under `/api/equipment-rental-statements/`.
 */

import type { ListQuery, Paginated } from "@/interfaces/api";
import type { MaterialOutgoing } from "@/interfaces/contractor-ops";
import { api, fetchAsFile, toastSuccess } from "@/services/api-client";
import { getLabourPendingCompanies } from "@/services/labour-statement.service";
import { getOperatorPendingCompanies } from "@/services/operator-hours.service";
import type { RentalStatementRow } from "@/services/rental-statement.service";

/** What a 核对 / 结算 is about - each its own numbers and lists. */
export type ReconKind = "RETURN" | "ISSUE" | "RENTAL" | "LABOUR" | "CLAIM" | "SUNDRY" | "OPERATOR";

/** JB356: the kinds whose records are statements of one company key (人工 / 工时). */
export function isCompanyKeyKind(kind: ReconKind | undefined): kind is "LABOUR" | "OPERATOR" {
  return kind === "LABOUR" || kind === "OPERATOR";
}

/** JB315: the kinds whose records are Multi Engine packages (Progress / Sundry Claim). */
export function isPackageKind(kind: ReconKind | undefined): kind is "CLAIM" | "SUNDRY" {
  return kind === "CLAIM" || kind === "SUNDRY";
}

/**
 * Where a kind's calls live. JB295: 人工结算单 under `/api/labour-statements/`;
 * JB298: Multi Engine's Progress Claims under `/api/claim-settlements/`.
 */
export function reconBase(kind: ReconKind): string {
  if (kind === "CLAIM") return "/api/claim-settlements/";
  // JB315: Multi Engine's Sundry Claims.
  if (kind === "SUNDRY") return "/api/sundry-settlements/";
  if (kind === "LABOUR") return "/api/labour-statements/";
  // JB356: 工时结算单 - apart from the rental statements.
  if (kind === "OPERATOR") return "/api/operator-hours-statements/";
  return kind === "RENTAL" ? "/api/equipment-rental-statements/" : "/api/material-return-checks/";
}

/** `?kind=` for the material calls; the rental and labour ones need none. */
function kindQuery(kind: ReconKind): Record<string, string> {
  return kind === "RENTAL" || isCompanyKeyKind(kind) || isPackageKind(kind) ? {} : { kind };
}

/** One line of 「已核对」: 核对编号｜供应商｜笔数｜日期｜核对人. */
export interface ReturnCheckRow {
  id: string;
  kind?: ReconKind;
  /** 「MO-RN001」 / 「MO-IS001」 / 「EQ-RC001」. */
  check_no: string;
  supplier: string | null;
  /** The supplier's, the 所属公司's or the equipment company's name. */
  supplier_name: string;
  /** 笔数: every record the check holds. */
  return_count: number;
  checked_at: string;
  checked_by_name: string;
  /** 凭证编号 (JB277); empty on a check saved before it. */
  voucher_no?: string;
  settlement?: string | null;
  settlement_no?: string;
  settled_at?: string | null;
}

/** One 材料领用 in a check or its pick list. */
export interface IssueCheckRow {
  id: string;
  reference_no: string;
  project: string;
  project_name: string;
  at: string;
  equipment_company: string;
  equipment_no: string;
  recipient_name: string;
  issuer_name: string;
  materials: { material: string; quantity: string; unit: string }[];
  /** RM, for a reader who sees amounts; otherwise null. */
  amount: string | null;
  status: string;
}

/** The settlement a check was settled in. */
export interface CheckSettlement {
  id: string;
  settlement_no: string;
  settled_by_name: string;
  settled_at: string;
  voucher_no: string;
}

/** One check, as 查看 shows it. */
export interface ReturnCheck extends Omit<ReturnCheckRow, "settlement"> {
  note: string;
  /** The returns this reader sees, as the badge's window (图 2) draws them. */
  returns: MaterialOutgoing[];
  /** 材料领用 (JB278). */
  issues?: IssueCheckRow[];
  /** 设备租赁月结单 (JB280); 人工结算单 for kind LABOUR (JB295, their own shape). */
  statements?: RentalStatementRow[];
  /** JB298: the Progress Claims of a CLAIM check, each with both amounts. */
  claims?: ClaimCheckRow[];
  amount_total?: string | null;
  /** 「另有 N 笔在别的项目」: records of this check on projects not seen. */
  hidden_count: number;
  /** The one project all its records are on, or null: what its log rows name. */
  project: string | null;
  settlement?: CheckSettlement | null;
}

/** One Progress Claim in 核对's pick list and inside a check (JB298). */
export interface ClaimCheckRow {
  id: string;
  package_no: string;
  name: string;
  project: string;
  project_name: string;
  /** 期数, the month's first day. */
  claim_period: string | null;
  category_name: string;
  subcontractor: string;
  subcontractor_name: string;
  /** 申请日期: when the package was made. */
  created_at: string;
  /** 审核归档 - the formal approval day. */
  completed_at: string | null;
  claim_amount: string | null;
  approved_amount: string | null;
  approved_amount_reason: string;
  check_id?: string | null;
  check_no?: string;
  settlement_id?: string | null;
  settlement_no?: string;
  /** 核对金额, once checked. */
  checked_amount?: string | null;
  checked_reason?: string;
  settle_state: "PENDING" | "CHECKED" | "SETTLED" | "WAITING" | "NOT_NEEDED" | "PAID_IN_SUNDRY" | "ANOMALY" | null;
  /** JB317: 收款对象（Payee）, when the claim has no 分包商. */
  payee?: string;
  /** JB315: a Sundry Claim package's 杂费报销 (CLM-…), 「、」-joined. */
  claim_numbers?: string;
  /** JB346: the same 杂费报销 with their ids, so 核对 / 结算 opens each one. */
  claims?: { id: string; claim_no: string }[];
  /** JB315: what is still to pay - the 核对金额 starts here (批准金额 less what 杂费报销 paid). */
  due_amount?: string | null;
}

/** 核对's pick list: one 分包商's claims 待核对 (JB315: one 报销人's Sundry Claim packages). */
export const getPendingClaims = (supplier: string, project?: string, kind: "CLAIM" | "SUNDRY" = "CLAIM") =>
  api.get<{ results: ClaimCheckRow[] }>(
    kind === "SUNDRY" ? "/api/sundry-settlements/get_pending_claims/" : "/api/claim-settlements/get_pending_claims/",
    {
      supplier,
      ...(project ? { project } : {}),
    },
  );

/**
 * JB317 【填写收款对象】: an archived Progress Claim with no 分包商 and no 收款对象
 * gets its 收款对象 (PIN-signed, in the audit log) and moves to 待核对.
 */
export async function setClaimPayee(packageId: string, payee: string, approvedAmount = "") {
  // Audit B8: a missing 批准金额 is filled in the same window (once).
  const row = await api.post<ClaimCheckRow>("/api/claim-settlements/set_payee/", {
    package: packageId,
    ...(payee.trim() ? { payee: payee.trim() } : {}),
    ...(approvedAmount.replace(/,/g, "").trim() ? { approved_amount: approvedAmount.replace(/,/g, "").trim() } : {}),
  });
  toastSuccess("jb317.filled", { reference: row.package_no });
  return row;
}

/**
 * JB340 (客户 12-03 事项 18) 【填写付款对象】 / 【填写批准金额】: an archived Sundry Claim
 * package not checked yet gets its 付款对象（Payee） and, when it has no amount at
 * all, its 批准金额 (once) - PIN-signed, in the audit log.
 */
export async function setSundryPayee(packageId: string, payee: string, approvedAmount = "") {
  const row = await api.post<ClaimCheckRow>("/api/sundry-settlements/set_payee/", {
    package: packageId,
    ...(payee.trim() ? { payee: payee.trim() } : {}),
    ...(approvedAmount.replace(/,/g, "").trim() ? { approved_amount: approvedAmount.replace(/,/g, "").trim() } : {}),
  });
  toastSuccess("jb340.filled", { reference: row.package_no });
  return row;
}

/** A supplier (or 所属公司 / equipment company) with records waiting, and how many. */
export interface PendingReturnSupplier {
  id: string;
  name: string;
  count: number;
}

export const getReturnChecks = (query: ListQuery = {}, kind: ReconKind = "RETURN"): Promise<Paginated<ReturnCheckRow>> =>
  api.list<ReturnCheckRow>(`${reconBase(kind)}get_checks/`, { ...query, ...kindQuery(kind) });

export const getReturnCheck = (id: string, kind: ReconKind = "RETURN") =>
  api.get<ReturnCheck>(`${reconBase(kind)}${id}/get_check/`);

export async function getPendingReturnSuppliers(
  project?: string,
  kind: ReconKind = "RETURN",
): Promise<{ results: PendingReturnSupplier[] }> {
  // JB295: the labour companies come as `{company_key, company_name, statements}`.
  if (kind === "LABOUR") {
    const data = await getLabourPendingCompanies(project);
    return {
      results: (data.rows ?? []).map((row) => ({
        id: row.company_key,
        name: row.company_name,
        count: row.statements?.length ?? 0,
      })),
    };
  }
  // JB356: the 工时结算单 companies, the same shape (`self` = 本公司, name "").
  if (kind === "OPERATOR") {
    const data = await getOperatorPendingCompanies(project);
    return {
      results: (data.rows ?? []).map((row) => ({
        id: row.company_key,
        name: row.company_name,
        count: row.statements?.length ?? 0,
      })),
    };
  }
  return api.get<{ results: PendingReturnSupplier[] }>(`${reconBase(kind)}get_pending_suppliers/`, {
    ...kindQuery(kind),
    ...(project ? { project } : {}),
  });
}

/** 领用的【核对与结算】's pick list: one 所属公司's issues waiting. */
export const getPendingIssues = (company: string, project?: string) =>
  api.get<{ results: IssueCheckRow[]; count: number; total: number; truncated: boolean }>(
    "/api/material-return-checks/get_pending_issues/",
    { company, ...(project ? { project } : {}) },
  );

/**
 * 【确认核对】: the ticked records of one supplier / 所属公司 / equipment
 * company, 凭证编号, the remark and the files - one request, all or nothing.
 * The PIN dialog opens on the server's `sign_off_pin_required` and the same
 * request goes again with it.
 */
export async function createReturnCheck(payload: {
  kind?: ReconKind;
  supplier: string;
  returns: readonly string[];
  voucherNo: string;
  note: string;
  files: readonly File[];
  /** JB298: each claim's 核对金额 (and why it differs from the 批准金额). */
  amounts?: readonly { id: string; amount: string; reason: string }[];
}): Promise<ReturnCheck> {
  const kind = payload.kind ?? "RETURN";
  const body = new FormData();
  if (kind === "ISSUE") {
    body.append("kind", "ISSUE");
    body.append("company", payload.supplier);
  } else if (isCompanyKeyKind(kind)) {
    // JB295: one 所属公司 per check (`<supplier uuid>`, `note:<text>` or `self`);
    // JB356: one company per 工时结算单 check (`<supplier uuid>` or `self`).
    body.append("company_key", payload.supplier);
  } else {
    body.append("supplier", payload.supplier);
  }
  const field = kind === "RENTAL" || isCompanyKeyKind(kind) ? "statements" : isPackageKind(kind) ? "claims" : "returns";
  for (const id of payload.returns) body.append(field, id);
  if (isPackageKind(kind) && payload.amounts) body.append("amounts", JSON.stringify(payload.amounts));
  body.append("voucher_no", payload.voucherNo.trim());
  if (payload.note.trim()) body.append("note", payload.note.trim());
  for (const file of payload.files) body.append("files", file);
  // Written out, so the route check (core.tests.test_ui_reachability) finds both.
  const url =
    kind === "SUNDRY"
      ? "/api/sundry-settlements/create_check/"
      : kind === "CLAIM"
      ? "/api/claim-settlements/create_check/"
      : kind === "LABOUR"
      ? "/api/labour-statements/create_check/"
      : kind === "OPERATOR"
      ? "/api/operator-hours-statements/create_check/"
      : kind === "RENTAL"
        ? "/api/equipment-rental-statements/create_check/"
        : "/api/material-return-checks/create_check/";
  const check = await api.post<ReturnCheck>(url, body);
  toastSuccess("returnChecks.saved", { number: check.check_no });
  return check;
}

/** 「退货核对单」 / 「材料领用核对单」: the PDF that 预览 · 打印 · 导出 · 发送 act on. */
export const returnCheckPdfFile = (id: string, lang: string, number: string) =>
  fetchAsFile(`/api/material-return-checks/${id}/get_check_pdf/`, {
    method: "GET",
    query: { lang },
    fallbackFilename: `${number || "return-check"}.pdf`,
  });

/* ------------------------------------------------------------------ */
/* 结算 (JB278 / JB280)                                                  */
/* ------------------------------------------------------------------ */

/** A check waiting to be settled, in 【结算】's pick list. */
export interface SettleableCheck {
  id: string;
  check_no: string;
  count: number;
  checked_at: string;
  checked_by_name: string;
  voucher_no: string;
  amount: string | null;
}

/** One party's checks waiting to be settled. */
export interface SettleableParty {
  id: string;
  name: string;
  checks: SettleableCheck[];
}

/** One line of 「已结算」. */
export interface SettlementRow {
  id: string;
  kind: ReconKind;
  settlement_no: string;
  party_name: string;
  check_count: number;
  amount_total: string | null;
  voucher_no: string;
  settled_at: string;
  settled_by_name: string;
}

export interface Settlement extends SettlementRow {
  note: string;
  checks: ReturnCheckRow[];
  hidden_count: number;
  project: string | null;
  shows_amount: boolean;
}

export const getSettleable = (kind: ReconKind, project?: string) =>
  api.get<{ results: SettleableParty[] }>(`${reconBase(kind)}get_settleable/`, {
    ...kindQuery(kind),
    ...(project ? { project } : {}),
  });

export const getSettlements = (kind: ReconKind, query: ListQuery = {}): Promise<Paginated<SettlementRow>> =>
  api.list<SettlementRow>(`${reconBase(kind)}get_settlements/`, { ...query, ...kindQuery(kind) });

export const getSettlement = (id: string, kind: ReconKind) =>
  api.get<Settlement>(`${reconBase(kind)}${id}/get_settlement/`);

/** 【确认结算】: checks of one party, 凭证编号, files, remark - PIN-signed. */
export async function createSettlement(payload: {
  kind: ReconKind;
  checks: readonly string[];
  voucherNo: string;
  note: string;
  files: readonly File[];
}): Promise<Settlement> {
  const body = new FormData();
  if (payload.kind !== "RENTAL" && !isCompanyKeyKind(payload.kind) && !isPackageKind(payload.kind)) body.append("kind", payload.kind);
  for (const id of payload.checks) body.append("checks", id);
  body.append("voucher_no", payload.voucherNo.trim());
  if (payload.note.trim()) body.append("note", payload.note.trim());
  for (const file of payload.files) body.append("files", file);
  const url =
    payload.kind === "SUNDRY"
      ? "/api/sundry-settlements/create_settlement/"
      : payload.kind === "CLAIM"
      ? "/api/claim-settlements/create_settlement/"
      : payload.kind === "LABOUR"
      ? "/api/labour-statements/create_settlement/"
      : payload.kind === "OPERATOR"
      ? "/api/operator-hours-statements/create_settlement/"
      : payload.kind === "RENTAL"
        ? "/api/equipment-rental-statements/create_settlement/"
        : "/api/material-return-checks/create_settlement/";
  const settlement = await api.post<Settlement>(url, body);
  toastSuccess("jb278.settledToast", { number: settlement.settlement_no });
  return settlement;
}
