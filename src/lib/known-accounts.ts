/**
 * 「切换账号」 (JB339, 客户 12-03 事项 17 「让客户通过网页自行注册、登录及切换账号」).
 *
 * This browser remembers up to five office accounts that signed in on it -
 * e-mail, name and company, never a password - so the user menu can list them.
 * Next to each it may keep that account's own session (its token pair), put
 * aside when another account took over this browser: choosing the account
 * again then switches at once, while the session is still good. Without one
 * (signed out, expired, signed in on another computer since - JB56) the
 * account's password is asked for on the sign-in page.
 *
 * Office portal only (MSE Trace): the field phone, the driver and MSE Admin
 * keep their own sessions exactly as before. 「从这台电脑移除」 forgets an
 * account and its session - what a shared office PC needs.
 */

import type { Portal } from "@/interfaces/auth";

const LIST_KEY = "mse_known_accounts";
const STASH_KEY = "mse_account_sessions";

export const MAX_KNOWN_ACCOUNTS = 5;

/** The portal whose accounts are remembered. */
export const SWITCH_PORTAL: Portal = "MSE_TRACE";

export interface KnownAccount {
  id: string;
  email: string;
  name: string;
  company: string | null;
  /** When it last signed in or was switched to here (ms). */
  lastUsedAt: number;
}

export interface StashedSession {
  access: string;
  refresh: string;
}

const isBrowser = () => typeof window !== "undefined";

function read<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: switching simply asks for the password.
  }
}

function isAccount(value: unknown): value is KnownAccount {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === "string" && typeof row.email === "string";
}

/**
 * `list` with `entry` first (newest), at most `MAX_KNOWN_ACCOUNTS`; the same
 * account is kept once. Pure, for the tests.
 */
export function withAccount(list: KnownAccount[], entry: KnownAccount): KnownAccount[] {
  const others = list.filter((row) => row.id !== entry.id && row.email !== entry.email);
  return [entry, ...others]
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    .slice(0, MAX_KNOWN_ACCOUNTS);
}

/** The remembered accounts, last used first. */
export function knownAccounts(): KnownAccount[] {
  const list = read<unknown>(LIST_KEY, []);
  return Array.isArray(list)
    ? list.filter(isAccount).sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    : [];
}

/** Whether this signed-in account may be remembered (MSE Trace office accounts only). */
export function canRemember(user: {
  portal: Portal;
  is_field_staff?: boolean;
  is_platform_staff?: boolean;
}): boolean {
  return user.portal === SWITCH_PORTAL && !user.is_field_staff && !user.is_platform_staff;
}

/** Remember an account that just signed in here (or was switched to). */
export function rememberAccount(
  user: { id: string; email: string; full_name: string; company_name?: string | null },
  now = Date.now(),
): void {
  const before = knownAccounts();
  const after = withAccount(before, {
    id: user.id,
    email: user.email,
    name: user.full_name,
    company: user.company_name ?? null,
    lastUsedAt: now,
  });
  write(LIST_KEY, after);
  // An account pushed off the list takes its kept session with it.
  const kept = new Set(after.map((row) => row.id));
  for (const row of before) if (!kept.has(row.id)) dropSession(row.id);
}

/** 「从这台电脑移除」: the account and its kept session are forgotten here. */
export function forgetAccount(id: string): void {
  write(
    LIST_KEY,
    knownAccounts().filter((row) => row.id !== id),
  );
  dropSession(id);
}

function sessions(): Record<string, StashedSession> {
  const value = read<unknown>(STASH_KEY, {});
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, StashedSession>)
    : {};
}

/** Put an account's session aside while another account uses this browser. */
export function keepSession(id: string, session: StashedSession): void {
  if (!session.access || !session.refresh) return;
  write(STASH_KEY, { ...sessions(), [id]: session });
}

/** The session kept for an account, if any. */
export function keptSession(id: string): StashedSession | null {
  const session = sessions()[id];
  return session && typeof session.refresh === "string" && typeof session.access === "string"
    ? session
    : null;
}

export function dropSession(id: string): void {
  const all = sessions();
  if (!(id in all)) return;
  delete all[id];
  write(STASH_KEY, all);
}
