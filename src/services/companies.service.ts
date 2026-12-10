/** Tenant company management. Platform staff only. */

import type { ListQuery, Paginated } from "@/interfaces/api";
import type {
  CompanyDetail,
  CompanyBankAccount,
  CompanyBankAccountPayload,
  CompanyDocument,
  CompanyDocumentType,
  CompanyOnboarding,
  CompanyPayload,
  CompanyReviewPayload,
  CompanyRow,
  CompanyStatusPayload,
  CompanySummary,
  SubscriptionPlan,
} from "@/interfaces/company";
import type { CompanyLockedSettings, ExpiredVisitorPhotos } from "@/interfaces/site-access";
import { api, toastSuccess } from "@/services/api-client";

function companyBody(payload: Partial<CompanyPayload>): Partial<CompanyPayload> | FormData {
  if (!(payload.logo instanceof File)) return payload;
  const body = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined || value === null || value === "") continue;
    // JB377: an object (the invitation's wording, `owner_email_copy`) goes
    // as JSON. `String()` made it 「[object Object]」, and 新增公司 with a
    // 公司标志 answered 500 - 「出了点问题」.
    body.append(
      key,
      value instanceof File
        ? value
        : typeof value === "object"
          ? JSON.stringify(value)
          : String(value),
    );
  }
  return body;
}

export function getCompanies(query: ListQuery): Promise<Paginated<CompanyRow>> {
  return api.list<CompanyRow>("/api/companies/get_companies/", query);
}

export function getCompany(id: string): Promise<CompanyDetail> {
  return api.get<CompanyDetail>(`/api/companies/${id}/get_company/`);
}

/** A contractor's settings, the ones MSE manages included (JB99). */
/**
 * 业务模块 of one company (JB250, 客户 11-24 事项 1): which modules MSE has
 * switched off for it. `choices` leaves out the menus every company keeps.
 */
export interface CompanyModules {
  company: string;
  choices: string[];
  always_on: string[];
  disabled: string[];
  /** Left out by the company's package (JB213-12): off whatever is ticked here. */
  not_in_plan: string[];
}

/** 「测试用回收商」 (JB365): only MSE switches it; only a recycler. */
export function setTestRecycler(
  id: string,
  enabled: boolean,
): Promise<{ id: string; is_test_recycler: boolean }> {
  return api.post(`/api/companies/${id}/set_test_recycler/`, { enabled });
}

/** JB396: 「测试账号：总部审批自动批准」 on MSE's company page. */
export function setTestHqAutoApprove(
  id: string,
  enabled: boolean,
): Promise<{ id: string; test_hq_auto_approve: boolean }> {
  return api.post(`/api/companies/${id}/set_test_hq_auto_approve/`, { enabled });
}

export function getCompanyModules(id: string): Promise<CompanyModules> {
  return api.get<CompanyModules>(`/api/companies/${id}/get_modules/`);
}

export async function setCompanyModules(id: string, disabled: string[]): Promise<CompanyModules> {
  const row = await api.post<CompanyModules>(`/api/companies/${id}/set_modules/`, { disabled });
  toastSuccess("jb250.saved");
  return row;
}

export function getCompanySiteSettings(id: string): Promise<CompanyLockedSettings> {
  return api.get<CompanyLockedSettings>(`/api/companies/${id}/get_site_settings/`);
}

export async function updateCompanySiteSettings(
  id: string,
  payload: Partial<CompanyLockedSettings>,
): Promise<CompanyLockedSettings> {
  const row = await api.patch<CompanyLockedSettings>(`/api/companies/${id}/update_site_settings/`, payload);
  toastSuccess("siteControl.toast.settingsSaved");
  return row;
}

/** A contractor's 到期访客照片, read from MSE's company page (JB99). */
export function getCompanyExpiredVisitorPhotos(id: string): Promise<ExpiredVisitorPhotos> {
  return api.get<ExpiredVisitorPhotos>(`/api/companies/${id}/get_expired_visitor_photos/`);
}

/** Remove them for the company - the server asks for MSE's sign-off PIN. */
export async function purgeCompanyVisitorPhotos(id: string) {
  const row = await api.post<{ purged: number; id?: string }>(`/api/companies/${id}/purge_visitor_photos/`, {});
  toastSuccess("siteControl.toast.visitorPhotosRemoved");
  return row;
}

export async function createCompany(
  payload: CompanyPayload,
): Promise<CompanyDetail> {
  const company = await api.post<CompanyDetail>(
    "/api/companies/create_company/",
    companyBody(payload),
  );
  toastSuccess("companies.toast.created");
  return company;
}

export async function updateCompany(
  id: string,
  payload: Partial<CompanyPayload>,
): Promise<CompanyDetail> {
  const company = await api.patch<CompanyDetail>(
    `/api/companies/${id}/update_company/`,
    companyBody(payload),
  );
  toastSuccess("companies.toast.updated");
  return company;
}

export async function updateCompanyStatus(
  id: string,
  payload: CompanyStatusPayload,
): Promise<CompanyDetail> {
  const company = await api.post<CompanyDetail>(
    `/api/companies/${id}/update_company_status/`,
    payload,
  );
  toastSuccess("companies.toast.statusUpdated");
  return company;
}

export async function deleteCompany(id: string): Promise<void> {
  await api.delete(`/api/companies/${id}/delete_company/`);
  toastSuccess("companies.toast.removed");
}

export function getCompanySummary(): Promise<CompanySummary> {
  return api.get<CompanySummary>("/api/companies/get_summary/");
}

export function getSubscriptionPlans(
  audience?: "CONTRACTOR" | "RECYCLER",
): Promise<Paginated<SubscriptionPlan>> {
  return api.list<SubscriptionPlan>("/api/subscription-plans/get_plans/", {
    is_active: true,
    audience,
    page_size: 100,
  });
}

/**
 * The plan picker of 新增公司 / 编辑公司: active packages shown in the picker
 * (公开), plus the one the company is already on even if it is hidden or
 * stopped - a company keeps the package it has (JB213, 4g).
 */
export function getPlanPickerOptions(
  currentPlan?: string | null,
): Promise<Paginated<SubscriptionPlan>> {
  return api.list<SubscriptionPlan>(
    "/api/subscription-plans/get_plans/",
    {
      for_picker: 1,
      current_plan: currentPlan || undefined,
      page_size: 100,
    },
    // JB318 (客户 11-30 事项 8): a list that cannot be read is said under the
    // 套餐 field, with 【重试】 (`QueryFailedNote`), not as a bare 「出了点问题」
    // at the top of the page on every refresh.
    { silent: true },
  );
}

export async function reviewCompany(
  id: string,
  payload: CompanyReviewPayload,
): Promise<CompanyDetail> {
  const company = await api.post<CompanyDetail>(
    `/api/companies/${id}/review_company/`,
    payload,
  );
  toastSuccess("companies.toast.updated");
  return company;
}

export function getCompanyOnboarding(id: string): Promise<CompanyOnboarding> {
  return api.get<CompanyOnboarding>(`/api/companies/${id}/get_onboarding/`);
}

export async function uploadCompanyDocument(
  company: string,
  documentType: CompanyDocumentType,
  file: File,
  details: { title?: string; reference_no?: string; issued_on?: string; expires_on?: string } = {},
): Promise<CompanyDocument> {
  const body = new FormData();
  body.append("company", company);
  body.append("document_type", documentType);
  body.append("file", file);
  for (const [key, value] of Object.entries(details)) {
    if (value) body.append(key, value);
  }
  const document = await api.post<CompanyDocument>(
    "/api/company-documents/upload_document/",
    body,
  );
  toastSuccess("companies.onboarding.toast.documentUploaded");
  return document;
}

export function verifyCompanyDocument(
  id: string,
  verification_status: "VERIFIED" | "REJECTED",
  verification_note = "",
): Promise<CompanyDocument> {
  return api.post<CompanyDocument>("/api/company-documents/verify_document/", {
    id,
    verification_status,
    verification_note: verification_note,
  });
}

export async function deleteCompanyDocument(id: string): Promise<void> {
  await api.post("/api/company-documents/delete_document/", { id });
  toastSuccess("companies.onboarding.toast.documentRemoved");
}

export async function createCompanyBankAccount(
  company: string,
  payload: CompanyBankAccountPayload,
): Promise<CompanyBankAccount> {
  const account = await api.post<CompanyBankAccount>(
    "/api/company-bank-accounts/create_account/",
    { company, ...payload },
  );
  toastSuccess("companies.onboarding.toast.bankAdded");
  return account;
}

/**
 * Correct a bank account already on file.
 *
 * Deleting and re-adding loses the verification decision with it, so a
 * mistyped digit would cost the reviewer another round trip. The backend
 * re-opens verification when the money-carrying fields change, which is the
 * right trade: a corrected account is a different account until somebody
 * confirms it again.
 */
export async function updateCompanyBankAccount(
  id: string,
  payload: Partial<CompanyBankAccountPayload>,
): Promise<CompanyBankAccount> {
  const account = await api.post<CompanyBankAccount>(
    "/api/company-bank-accounts/update_account/",
    { id, ...payload },
  );
  toastSuccess("companies.onboarding.toast.bankUpdated");
  return account;
}

export function verifyCompanyBankAccount(
  id: string,
  verification_status: "VERIFIED" | "REJECTED",
  verification_note = "",
): Promise<CompanyBankAccount> {
  return api.post<CompanyBankAccount>(
    "/api/company-bank-accounts/verify_account/",
    { id, verification_status, verification_note: verification_note },
  );
}

export async function setPrimaryCompanyBankAccount(id: string): Promise<void> {
  await api.post("/api/company-bank-accounts/set_primary/", { id });
  toastSuccess("companies.onboarding.toast.primaryUpdated");
}

export async function deleteCompanyBankAccount(id: string): Promise<void> {
  await api.post("/api/company-bank-accounts/delete_account/", { id });
  toastSuccess("companies.onboarding.toast.bankRemoved");
}

/**
 * The account a tenant activation key was sent to.
 *
 * Returns null when the company has no owner account, which is a real state
 * for tenants created before the owner became part of creating a company.
 */
export interface CompanyOwnerAccount {
  id: string;
  email: string;
  full_name: string;
  phone: string;
  status: string;
  /** Whether the reader is a superuser. Only they may move the address. */
  can_be_edited: boolean;
}

export function getCompanyOwnerAccount(
  id: string,
): Promise<CompanyOwnerAccount | null> {
  return api.get<CompanyOwnerAccount | null>(
    `/api/companies/${id}/get_owner_account/`,
  );
}

export interface OwnerAccountUpdate {
  id: string;
  email: string;
  phone: string;
  status: string;
  invitation_sent: boolean;
  /** Only when the email did not go out, so the link can be passed on by hand. */
  invitation_url: string;
}

export function updateCompanyOwnerAccount(
  id: string,
  payload: { email?: string; phone?: string; owner_email_copy?: unknown },
): Promise<OwnerAccountUpdate> {
  return api.post<OwnerAccountUpdate>(
    `/api/companies/${id}/update_owner_account/`,
    payload,
  );
}
