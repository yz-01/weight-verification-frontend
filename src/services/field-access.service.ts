import type { Branding, LoginResponse, UserRow } from "@/interfaces/auth";
import { clearActiveProjectId } from "@/lib/project-context";
import {
  markFieldAppContext,
  setFieldTokens,
  setLocaleCookie,
} from "@/lib/auth-token";
import { api, toastSuccess } from "@/services/api-client";

export interface FieldInvitationInfo {
  user_id: string;
  full_name: string;
  phone: string;
  projects: Array<{ id: string; code: string; name: string }>;
  invitation_expires_at: string;
  pin_expires_at: string;
  /** After binding: days without opening before the PIN is asked again. */
  idle_days: number;
  activated_at: string | null;
  branding: Branding;
  /** Office only (access_info): where this person is signed in now. */
  places?: FieldPlace[];
  places_limit?: number;
}

/** One browser or home-screen app a field account is signed in on. */
export interface FieldPlace {
  /** "app" = added to the Home Screen, "browser" = a browser tab. */
  kind: "app" | "browser" | "";
  device_name: string;
  user_agent: string;
  bound_at: string;
  last_seen_at: string;
}

export interface FieldInvitationResult extends FieldInvitationInfo {
  token: string;
  pin: string;
  activation_url: string;
  /**
   * JB342 B5: this person already has a phone or browser signed in, which
   * carries on by itself - the new link is only for a new phone. Absent
   * from a server before JB342.
   */
  phone_signed_in?: boolean;
}

export interface FieldInvitationPayload {
  user?: string;
  full_name?: string;
  phone: string;
  email?: string;
  /** The role to give, when not 现场人员 - e.g. 门岗保安 (C22). */
  role?: string;
  project_ids: string[];
  /** Head office only: this phone may be on several projects (JB435). */
  many_projects?: boolean;
  /**
   * 「人员所属雇主」 (JB379 / JB380): `""` = 本公司, a 劳务分包商's id or
   * `note:<name>`.
   */
  employer_company_key?: string;
}

export interface FieldLoginResponse {
  tokens: LoginResponse["tokens"];
  user: LoginResponse["user"];
  /** Older deployed backends can authenticate without returning this hand-off token. */
  pwa_bootstrap?: {
    token: string;
    expires_at: string;
  };
  /** The same hand-off token, at the top level (JB342 field_login). */
  pwa_bootstrap_token?: string;
}

export function createFieldInvitation(
  payload: FieldInvitationPayload,
): Promise<FieldInvitationResult> {
  return api.post<FieldInvitationResult>(
    "/api/field-access/create_invitation/",
    payload,
    { silent: true },
  );
}

export function reissueFieldInvitation(
  userId: string,
  projectIds?: string[],
): Promise<FieldInvitationResult> {
  return api.post<FieldInvitationResult>(
    `/api/field-access/${userId}/reissue_invitation/`,
    projectIds ? { project_ids: projectIds } : {},
    { silent: true },
  );
}

/**
 * Head office: which projects this phone uses, and whether it may be on
 * several (JB435). No new link or PIN; nobody is signed out.
 */
export function setManyProjects(userId: string, many: boolean, projectIds: string[]): Promise<void> {
  return api.post<void>(
    `/api/field-access/${userId}/set_many_projects/`,
    { many_projects: many, project_ids: projectIds },
    { silent: true },
  );
}

export function getFieldAccessInfo(userId: string): Promise<FieldInvitationInfo> {
  return api.get<FieldInvitationInfo>(
    `/api/field-access/${userId}/access_info/`,
  );
}

export function createFieldPwaBootstrap(): Promise<
  NonNullable<FieldLoginResponse["pwa_bootstrap"]>
> {
  return api.post<NonNullable<FieldLoginResponse["pwa_bootstrap"]>>(
    "/api/field-access/create_pwa_bootstrap/",
    {},
  );
}

export function resetFieldDevice(userId: string): Promise<void> {
  return api.post<void>(`/api/field-access/${userId}/reset_device/`, {});
}

export function inspectFieldInvitation(token: string): Promise<FieldInvitationInfo> {
  return api.get<FieldInvitationInfo>(
    "/api/field-access/inspect_invitation/",
    { token },
    { silent: true, auth: false },
  );
}

export async function activateFieldDevice(payload: {
  token: string;
  pin: string;
  device_id: string;
  device_name?: string;
  context?: FieldContext;
}): Promise<FieldLoginResponse> {
  const result = await api.post<FieldLoginResponse>(
    "/api/field-access/activate/",
    payload,
    { silent: true, auth: false },
  );
  beginFieldSession(result);
  return result;
}

export async function fieldLogin(payload: {
  /** With the phone number the PIN signs in any storage, the icon too (JB342 D4). */
  phone?: string;
  pin: string;
  device_id: string;
  device_name?: string;
  /** The app sign-in link this page holds: with the PIN it signs this page in too. */
  bootstrap?: string;
  context?: FieldContext;
}): Promise<FieldLoginResponse> {
  const result = await api.post<FieldLoginResponse>(
    "/api/field-access/field_login/",
    payload,
    { silent: true, auth: false },
  );
  beginFieldSession(result);
  return result;
}

/**
 * Who is asking: the installed app ("standalone") or a browser tab. Without
 * the PIN only the installed app signs in with a link; a tab types the PIN.
 */
export type FieldContext = "standalone" | "browser";

export async function restoreFieldPwaSession(payload: {
  context: FieldContext;
  token: string;
  device_id: string;
  device_name?: string;
}): Promise<LoginResponse> {
  const result = await api.post<LoginResponse>(
    "/api/field-access/pwa_bootstrap/",
    payload,
    { silent: true, auth: false },
  );
  beginFieldSession(result);
  return result;
}

function beginFieldSession(result: LoginResponse): void {
  clearActiveProjectId();
  setFieldTokens(result.tokens);
  markFieldAppContext();
  setLocaleCookie(result.user.language);
  try {
    window.localStorage.setItem(LINKED_KEY, "1");
    window.localStorage.setItem(FIELD_USER_KEY, result.user.id);
  } catch {
    // Storage blocked: the sign-in still stands for this page.
  }
}

const LINKED_KEY = "mse_field_linked";
const FIELD_USER_KEY = "mse_field_user";

/**
 * The field account this browser last signed in as, so tapping the
 * activation link again goes straight in when it is the same person.
 */
export function fieldSessionUserId(): string | null {
  try {
    return window.localStorage.getItem(FIELD_USER_KEY);
  } catch {
    return null;
  }
}

/**
 * Whether this browser storage has ever been signed in as a field phone.
 *
 * On an iPhone the home-screen app has its own empty storage. When it has
 * never been signed in, a PIN cannot work there - the server knows Safari's
 * device, not this one - so the PIN screen explains the way in instead.
 */
export function fieldStorageWasLinked(): boolean {
  try {
    return window.localStorage.getItem(LINKED_KEY) === "1";
  } catch {
    return false;
  }
}

const DEVICE_ID_KEY = "mse_field_device_id";

/**
 * Held for this page only, when the browser will not keep anything.
 *
 * A device id that is minted fresh on every visit can never match the binding
 * the server holds, so the PIN screen refuses forever with "this device is not
 * linked" - which is true, and gives no hint that the reason is the browser
 * throwing the identity away rather than anything the worker did.
 */
let sessionDeviceId = "";
let deviceIdIsPersistent = true;

function mintDeviceId(): string {
  return typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
}

export function getOrCreateFieldDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY);
    if (existing) {
      deviceIdIsPersistent = true;
      return existing;
    }
    const id = sessionDeviceId || mintDeviceId();
    window.localStorage.setItem(DEVICE_ID_KEY, id);
    // Written and read back: some browsers accept the write and discard it,
    // which looks like success and fails on the next visit instead.
    deviceIdIsPersistent =
      window.localStorage.getItem(DEVICE_ID_KEY) === id;
    sessionDeviceId = id;
    return id;
  } catch {
    // Site data blocked entirely. Throwing here would take the whole sign-in
    // down with a generic failure; the screen can say what is actually wrong
    // if it is handed an id and told the id will not survive.
    deviceIdIsPersistent = false;
    sessionDeviceId = sessionDeviceId || mintDeviceId();
    return sessionDeviceId;
  }
}

/**
 * Whether this phone can stay linked between visits.
 *
 * Only meaningful after ``getOrCreateFieldDeviceId`` has run, which is what
 * discovers it - there is no way to ask a browser this question without
 * writing something and reading it back.
 */
export function fieldDeviceIdIsPersistent(): boolean {
  return deviceIdIsPersistent;
}

// -- 现场人员管理 (JB114, 客户 11-06 第二轮事项 4) ------------------------------
// 「项目经理后台需要增加「现场人员管理」，与总部的用户管理分开」: the project
// manager's own list of 工地人员 / 设备操作人员 / 门岗保安 on their projects. The
// server narrows each call to the caller's projects; head office sees all.

export interface FieldStaffRow extends UserRow {
  /** Only the projects the caller runs. */
  projects: { id: string; code: string; name: string }[];
  /**
   * How many open projects the person is on, whoever runs them - a count,
   * never the names. More than one is tagged (JB148: one at a time).
   */
  open_project_count?: number;
  /** Head office lets this phone be on several projects (JB435). */
  phone_many_projects?: boolean;
  /** Other active identities on this number - a driver's link (JB247). */
  other_identities?: { kind: string; name: string }[];
  /**
   * 手机通知 (JB342 G): whether this person's phone will ring - "on" (a live
   * registration that worked or was not tried yet), "off" (none) or
   * "failing" (the last push to every registration failed). Absent from a
   * server before JB342.
   */
  push?: { state: "on" | "off" | "failing"; last_success_at: string | null };
  /** 「人员所属雇主」 (JB379 / JB380): `""` = 本公司. */
  employer_company_key?: string;
  employer_company_name?: string;
}

/** One company 「人员所属雇主」 may name: a 劳务分包商 (JB379). */
export interface EmployerOption {
  value: string;
  label: string;
  kind: "SUPPLIER";
}

/**
 * 「人员所属雇主」's list (JB379, 客户 12-07 事项32): the builder's suppliers
 * marked 劳务分包商 - never a material or machinery supplier. 本公司 is the
 * picker's own first choice.
 */
export async function getEmployerOptions(
  query: { search?: string; company?: string } = {},
): Promise<EmployerOption[]> {
  const data = await api.get<{ results: EmployerOption[] }>(
    "/api/field-access/get_employer_options/",
    query,
  );
  return data.results;
}

/** Change a phone account's 「人员所属雇主」 in 现场人员管理 (JB379 / JB380). */
export async function setFieldStaffEmployer(
  userId: string,
  employerCompanyKey: string,
): Promise<{ id: string; employer_company_key: string; employer_company_name: string }> {
  const result = await api.post<{ id: string; employer_company_key: string; employer_company_name: string }>(
    `/api/field-access/${userId}/set_employer/`,
    { employer_company_key: employerCompanyKey },
    { silent: true },
  );
  toastSuccess("jb379.employer.saved");
  return result;
}

export interface FieldRoleOption {
  id: string;
  code: "site_staff" | "equipment_operator" | "gate_guard";
  name: string;
}

export function getFieldStaff(params: { project?: string; search?: string } = {}): Promise<{
  results: FieldStaffRow[];
  count: number;
}> {
  return api.get("/api/field-access/get_field_staff/", params);
}

export function getFieldRoles(): Promise<FieldRoleOption[]> {
  return api.get<FieldRoleOption[]>("/api/field-access/get_field_roles/");
}

export async function removeFieldStaff(userId: string): Promise<void> {
  await api.delete(`/api/field-access/${userId}/remove_field_staff/`);
  toastSuccess("users.toast.fieldDeleted");
}
