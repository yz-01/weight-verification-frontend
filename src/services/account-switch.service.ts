/**
 * 「切换账号」 (JB339): move this browser from the signed-in office account to
 * another one it remembers (`lib/known-accounts`).
 *
 * The account in use now is put aside with its own session, so switching back
 * is one press too. The chosen account's kept session is renewed first - with
 * no bearer, so a refusal never signs the current account out - and only then
 * does it take over the browser. A refusal (signed out, expired, signed in on
 * another computer since) answers `"password"`: the sign-in page asks for that
 * account's password, and the current account stays signed in until then.
 */

import { ApiError } from "@/interfaces/api";
import type { CurrentUser } from "@/interfaces/auth";
import {
  getAccessToken,
  getRefreshToken,
  setLocaleCookie,
  setSessionPortal,
  setTokens,
} from "@/lib/auth-token";
import {
  dropSession,
  keepSession,
  keptSession,
  rememberAccount,
  SWITCH_PORTAL,
  type KnownAccount,
} from "@/lib/known-accounts";
import { clearActiveProjectId } from "@/lib/project-context";
import { api } from "@/services/api-client";
import { detachPushFromAccount } from "@/services/push-notification.service";

/** The fields of the signed-in account this needs. */
type Current = Pick<CurrentUser, "id" | "email" | "full_name" | "company_name">;

/**
 * Put the signed-in account's session aside (before 「添加账号」 or a switch),
 * and list it: an account signed in before 切换账号 existed is listed too.
 */
export function keepCurrentSession(current: Current): void {
  rememberAccount(current);
  const access = getAccessToken();
  const refresh = getRefreshToken();
  if (access && refresh) keepSession(current.id, { access, refresh });
}

export type SwitchOutcome = "switched" | "password";

export async function switchToAccount(
  target: KnownAccount,
  current: Current,
): Promise<SwitchOutcome> {
  if (target.id === current.id) return "switched";
  const kept = keptSession(target.id);
  if (!kept) return "password";
  let renewed: { access: string; refresh: string };
  try {
    renewed = await api.post<{ access: string; refresh: string }>(
      "/api/auth/refresh_token/",
      { refresh: kept.refresh },
      { silent: true, auth: false },
    );
  } catch (error) {
    // Refused: that session is over, so it is not kept. No answer (no
    // network): kept for the next try; the password works meanwhile.
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      dropSession(target.id);
    }
    return "password";
  }
  keepCurrentSession(current);
  // JB80: the account leaving this browser stops ringing on it.
  await detachPushFromAccount();
  setTokens(renewed);
  setSessionPortal(SWITCH_PORTAL);
  clearActiveProjectId();
  dropSession(target.id);
  try {
    const me = await api.get<CurrentUser>("/api/auth/get_me/", undefined, { silent: true });
    setLocaleCookie(me.language);
    rememberAccount(me);
  } catch {
    // The page reloads into the new account either way.
  }
  return "switched";
}

/** Where 「添加账号」 / a password goes: the office sign-in page, e-mail filled in. */
export function signInPathFor(email?: string): string {
  return email ? `/trace/login?email=${encodeURIComponent(email)}` : "/trace/login?add=1";
}
