/** Sign in, sign out, and the caller's own account. */

import { api, toastSuccess } from "@/services/api-client";
import type { Locale } from "@/i18n/config";
import type {
  CurrentUser,
  EmailCopy,
  LoginResponse,
  PermissionEntry,
  Portal,
} from "@/interfaces/auth";
import {
  clearTokens,
  getRefreshToken,
  setDriverTokens,
  setLocaleCookie,
  setSessionPortal,
  setTokens,
} from "@/lib/auth-token";
import { deletePhotoCaches } from "@/lib/local-cleanup";
import {
  clearActiveProjectId,
  setActiveProjectId,
} from "@/lib/project-context";

export async function login(
  email: string,
  password: string,
  portal?: Portal,
): Promise<LoginResponse> {
  clearActiveProjectId();
  // Silent: the login form renders the failure inline rather than as a toast,
  // because the user is already looking at the field that is wrong.
  const data = await api.post<LoginResponse>(
    "/api/auth/login/",
    { email, password, ...(portal ? { portal } : {}) },
    { silent: true },
  );
  const permissions = new Set(data.user.permissions ?? []);
  const isDriver =
    data.user.portal === "MSE_SCRAP" &&
    !data.user.is_superuser &&
    permissions.has("task.view") &&
    permissions.has("task.submit") &&
    !permissions.has("task.assign");
  if (isDriver) setDriverTokens(data.tokens);
  else setTokens(data.tokens);
  setSessionPortal(data.user.portal);
  setLocaleCookie(data.user.language);
  if (data.user.account_type === "CONSULTANT") {
    const firstProject = data.user.consultant_projects.find(
      (project) => project.is_current,
    );
    if (firstProject) {
      setActiveProjectId(firstProject.project_id);
      data.user = await getMe();
    }
  }
  return data;
}

export async function logout(): Promise<void> {
  const refresh = getRefreshToken();
  try {
    await api.post("/api/auth/logout/", { refresh }, { silent: true });
  } finally {
    // Clear locally even if the server call failed. The user asked to be
    // signed out and staying signed in would be the worse failure.
    clearTokens();
    clearActiveProjectId();
    // The service worker's thumbnail copies belong to this account's company;
    // the next person on a shared phone must not find them. The per-user
    // hide list and the originals stay: each is keyed by its owner.
    await deletePhotoCaches();
  }
}

export function getMe(): Promise<CurrentUser> {
  return api.get<CurrentUser>("/api/auth/get_me/", undefined, { silent: true });
}

export async function updateProfile(payload: {
  full_name?: string;
  phone?: string;
  language?: Locale;
  timezone?: string;
  /**
   * A picture for this person.
   *
   * Sent as multipart when present, which `api-client` already handles and
   * DRF already parses - the endpoint has accepted this field since it was
   * written and nothing had ever sent it (F-227).
   */
  avatar?: File;
}): Promise<CurrentUser> {
  const { avatar, ...rest } = payload;
  let body: FormData | typeof rest = rest;
  if (avatar !== undefined) {
    const form = new FormData();
    for (const [key, value] of Object.entries(rest)) {
      if (value !== undefined) form.append(key, String(value));
    }
    form.append("avatar", avatar);
    body = form;
  }
  const user = await api.patch<CurrentUser>("/api/auth/update_profile/", body);
  if (payload.language) setLocaleCookie(payload.language);
  toastSuccess("profile.toast.updated");
  return user;
}

export async function changePassword(payload: {
  current_password: string;
  new_password: string;
}): Promise<void> {
  await api.post("/api/auth/change_password/", payload);
  toastSuccess("auth.changePassword.success");
}

/** What 【发送验证码】 answers: where the code went (half hidden), how long it lasts. */
export interface EmailChangeSent {
  sent_to: string;
  minutes: number;
}

/**
 * 个人资料 【更换登录邮箱】 step 1 (JB357, 客户 12-07 事项 10 第 5 点): the new
 * e-mail and the current password; a 6-digit code goes to the new e-mail.
 * Silent: the dialog says what went wrong beside the box.
 */
export function startEmailChange(payload: { new_email: string; password: string }): Promise<EmailChangeSent> {
  return api.post<EmailChangeSent>("/api/auth/email-change/start/", payload, { silent: true });
}

/** Step 2: the code; the same account's login e-mail changes. */
export function confirmEmailChange(code: string): Promise<{ email: string }> {
  return api.post<{ email: string }>("/api/auth/email-change/confirm/", { code }, { silent: true });
}

export async function forgotPassword(
  email: string,
  emailCopy?: EmailCopy,
  portal?: Portal,
): Promise<void> {
  await api.post(
    "/api/auth/forgot_password/",
    {
      email,
      ...(emailCopy ? { email_copy: emailCopy } : {}),
      ...(portal ? { portal } : {}),
    },
    { silent: true },
  );
}

export async function resetPassword(payload: {
  token: string;
  new_password: string;
  portal?: Portal;
}): Promise<void> {
  await api.post("/api/auth/reset_password/", payload, { silent: true });
}

export async function getPermissionCatalogue(): Promise<PermissionEntry[]> {
  const data = await api.get<{ permissions: PermissionEntry[] }>(
    "/api/auth/get_permission_catalogue/",
  );
  return data.permissions;
}
