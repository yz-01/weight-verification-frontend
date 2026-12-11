/**
 * JB339 (客户 12-03 事项 17): self sign-up, and MSE's 注册申请.
 *
 * The sign-up steps are public: the server takes no session for them, so a
 * stale office token in this browser can never turn a step into a sign-out.
 * Each step is silent - the page says what went wrong beside the field.
 */

import type { Locale } from "@/i18n/config";
import type { Paginated, ListQuery } from "@/interfaces/api";
import { api, toastSuccess } from "@/services/api-client";

/**
 * Step 1. JB358 (客户 12-07 事项 11): the page sends only the four details, the
 * terms tick and the terms version it showed (JB357); the server still
 * takes the older optional fields from a page loaded before.
 */
/**
 * 业务类型 (JB385, 客户 12-09 事项 2: 「客户申请试用账号时，必须选择业务类型」):
 * 建筑工程管理 / 物业管理. "" is 「未设定」 (sent before the choice existed, or a
 * company MSE opened itself).
 */
export const BUSINESS_LINES = ["CONSTRUCTION", "PROPERTY"] as const;
export type BusinessLine = (typeof BUSINESS_LINES)[number];

export interface SignupForm {
  company_name: string;
  /** JB385: required; the page sends one of the two. */
  business_line: BusinessLine | "";
  contact_name: string;
  phone: string;
  email: string;
  agree_terms: boolean;
  /** The 使用条款及隐私声明 version shown (`src/lib/terms-version.ts`). */
  terms_version: string;
  language: Locale;
}

/** What step 1 and 「重新发送」 answer, whatever the e-mail was. */
export interface SignupSent {
  application: string;
  /** Only from step 1: this browser's key for steps 2 and 3. */
  token?: string;
  sent_to: string;
  minutes: number;
  resend_after: number;
}

export interface SignupStep {
  application: string;
  token: string;
}

/**
 * JB398 walk: what the public page says under its title. With 「注册自动开通」
 * on, the account and the trial open as soon as the form is sent.
 */
export interface SignupOptions {
  auto_open: boolean;
  trial_days: number;
}

export function getSignupOptions(): Promise<SignupOptions> {
  return api.get<SignupOptions>("/api/signup/get_options/", undefined, { silent: true, auth: false });
}

export function startSignup(form: SignupForm): Promise<SignupSent> {
  return api.post<SignupSent>("/api/signup/start/", form, { silent: true, auth: false });
}

export function resendSignupCode(step: SignupStep): Promise<SignupSent> {
  return api.post<SignupSent>("/api/signup/resend_code/", step, { silent: true, auth: false });
}

export function verifySignupCode(step: SignupStep, code: string): Promise<{ verified: boolean }> {
  return api.post<{ verified: boolean }>(
    "/api/signup/verify_code/",
    { ...step, code },
    { silent: true, auth: false },
  );
}

/**
 * What step 3 answers. JB398: with 「注册自动开通」 on the company is open
 * already (`opened`, the trial's last day); otherwise it waits for MSE.
 */
export interface SignupSubmitted {
  application: string;
  status: string;
  opened?: boolean;
  trial_ends_on?: string;
}

export function submitSignup(step: SignupStep, password: string): Promise<SignupSubmitted> {
  return api.post<SignupSubmitted>(
    "/api/signup/submit/",
    { ...step, password },
    { silent: true, auth: false },
  );
}

// --- MSE Admin: 注册申请 ----------------------------------------------------------

export type SignupStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface SignupApplication {
  id: string;
  company_name: string;
  /** JB385: 业务类型 chosen on the page ("" = 未设定). */
  business_line?: BusinessLine | "";
  registration_no: string;
  contact_name: string;
  designation: string;
  phone: string;
  email: string;
  address: string;
  state: string;
  project_count: number | null;
  staff_count: number | null;
  agreed_terms_at: string;
  /** JB357: the terms version agreed to ("" for sign-ups before versions). */
  terms_version?: string;
  language: string;
  status: SignupStatus;
  possible_duplicate: boolean;
  duplicate_names: string[];
  submitted_at: string | null;
  decided_at: string | null;
  decided_by: string | null;
  decided_by_name: string | null;
  reject_reason: string;
  company: string | null;
  company_code: string | null;
  trial_ends_on: string | null;
  created_at: string;
  /** JB398: 已通过 by the system (「注册自动开通」), no one deciding. */
  opened_automatically?: boolean;
}

export interface SignupApplicationPage extends Paginated<SignupApplication> {
  counts: Record<SignupStatus, number>;
  trial_days: number;
  /** JB398: 「注册自动开通」 (default on). */
  auto_open?: boolean;
}

export interface SignupTrialSetting {
  trial_days: number;
  /** JB398: 「注册自动开通」 - on, a sign-up opens its trial at once (default on). */
  auto_open?: boolean;
  default_plan: string | null;
  module_choices: string[];
  /** Each contractor package's own modules, as 业务模块配置 shows them (walk 12-04). */
  plan_modules?: Record<string, string[]>;
  always_on: string[];
  /**
   * JB385: the modules each 业务类型 starts switched off ("" = 未设定 = none);
   * the window's ticks start from the application's choice.
   */
  business_line_disabled?: Record<string, string[]>;
}

export interface ApprovePayload {
  plan?: string | null;
  trial_days?: number | null;
  trial_ends_on?: string | null;
  /** The window's unticked modules; left out, the server takes the 业务类型's. */
  disabled_modules: string[];
  note?: string;
}

export function getSignupApplications(
  query: ListQuery & { status: SignupStatus },
): Promise<SignupApplicationPage> {
  return api.get<SignupApplicationPage>(
    "/api/signup-applications/get_applications/",
    query,
  );
}

/** One application - a bell's link may name one that is not on the page shown. */
export function getSignupApplication(id: string): Promise<SignupApplication> {
  return api.get<SignupApplication>(`/api/signup-applications/${id}/get_application/`);
}

export function getSignupTrialSetting(): Promise<SignupTrialSetting> {
  return api.get<SignupTrialSetting>("/api/signup-applications/get_trial_setting/");
}

export async function setSignupTrialDays(trialDays: number): Promise<{ trial_days: number }> {
  const saved = await api.post<{ trial_days: number }>(
    "/api/signup-applications/set_trial_setting/",
    { trial_days: trialDays },
    { silent: true },
  );
  toastSuccess("jb339.admin.trialDaysSaved", { days: saved.trial_days });
  return saved;
}

/** JB398: switch 「注册自动开通」 (系统设置 `signup.auto_open`). */
export async function setSignupAutoOpen(on: boolean): Promise<{ trial_days: number; auto_open: boolean }> {
  const saved = await api.post<{ trial_days: number; auto_open: boolean }>(
    "/api/signup-applications/set_trial_setting/",
    { auto_open: on },
    { silent: true },
  );
  toastSuccess(saved.auto_open ? "jb398.admin.autoOpenSavedOn" : "jb398.admin.autoOpenSavedOff");
  return saved;
}

export async function approveSignup(
  id: string,
  payload: ApprovePayload,
): Promise<SignupApplication & { company_id: string; email_sent: boolean }> {
  return api.post(`/api/signup-applications/${id}/approve/`, payload, { silent: true });
}

export async function rejectSignup(
  id: string,
  reason: string,
): Promise<SignupApplication & { email_sent: boolean }> {
  return api.post(`/api/signup-applications/${id}/reject/`, { reason }, { silent: true });
}
