/**
 * JB339 (客户 12-03 事项 17 「让客户通过网页自行注册、登录及切换账号」): 切换账号.
 *
 * The browser remembers up to five office accounts (e-mail, name, company -
 * never a password). Choosing one switches at once while its own session is
 * still good; otherwise its password is asked for and the account in use stays
 * signed in until then. 「从这台电脑移除」 forgets one and its session.
 * MSE Trace office accounts only: field phones, drivers and MSE Admin keep
 * their sessions exactly as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
  setTokens: vi.fn(),
  setSessionPortal: vi.fn(),
  setLocaleCookie: vi.fn(),
  detach: vi.fn(async () => undefined),
  clearProject: vi.fn(),
  access: "access-A",
  refresh: "refresh-A",
}));

vi.mock("@/services/api-client", () => ({
  api: { post: calls.post, get: calls.get },
}));
vi.mock("@/lib/auth-token", () => ({
  getAccessToken: () => calls.access,
  getRefreshToken: () => calls.refresh,
  setTokens: calls.setTokens,
  setSessionPortal: calls.setSessionPortal,
  setLocaleCookie: calls.setLocaleCookie,
}));
vi.mock("@/services/push-notification.service", () => ({ detachPushFromAccount: calls.detach }));
vi.mock("@/lib/project-context", () => ({ clearActiveProjectId: calls.clearProject }));

import { ApiError } from "@/interfaces/api";
import {
  canRemember,
  forgetAccount,
  keepSession,
  keptSession,
  knownAccounts,
  MAX_KNOWN_ACCOUNTS,
  rememberAccount,
  withAccount,
  type KnownAccount,
} from "@/lib/known-accounts";
import { signInPathFor, switchToAccount } from "@/services/account-switch.service";

function fakeStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    dump: () => Object.fromEntries(store),
  };
}

let storage: ReturnType<typeof fakeStorage>;

beforeEach(() => {
  storage = fakeStorage();
  vi.stubGlobal("window", { localStorage: storage });
  for (const fn of [calls.post, calls.get, calls.setTokens, calls.setSessionPortal, calls.detach, calls.clearProject]) {
    fn.mockClear();
  }
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const person = (id: string, at = 0) => ({
  id,
  email: `${id}@co.test`,
  full_name: `Name ${id}`,
  company_name: `Company ${id}`,
  at,
});

describe("the remembered accounts", () => {
  it("keeps at most five, newest first, each once", () => {
    let list: KnownAccount[] = [];
    for (let index = 1; index <= 7; index += 1) {
      list = withAccount(list, { id: `u${index}`, email: `u${index}@x.test`, name: "", company: null, lastUsedAt: index });
    }
    expect(list).toHaveLength(MAX_KNOWN_ACCOUNTS);
    expect(list.map((row) => row.id)).toEqual(["u7", "u6", "u5", "u4", "u3"]);
    list = withAccount(list, { id: "u4", email: "u4@x.test", name: "", company: null, lastUsedAt: 99 });
    expect(list.map((row) => row.id)).toEqual(["u4", "u7", "u6", "u5", "u3"]);
  });

  it("stores e-mail, name and company - never a password", () => {
    const user = person("a");
    rememberAccount(user, 1);
    const [row] = knownAccounts();
    expect(row).toEqual({ id: "a", email: "a@co.test", name: "Name a", company: "Company a", lastUsedAt: 1 });
    expect(JSON.stringify(storage.dump())).not.toMatch(/password/i);
  });

  it("forgets an account and its kept session (从这台电脑移除)", () => {
    rememberAccount(person("a"), 1);
    rememberAccount(person("b"), 2);
    keepSession("a", { access: "x", refresh: "y" });
    forgetAccount("a");
    expect(knownAccounts().map((row) => row.id)).toEqual(["b"]);
    expect(keptSession("a")).toBeNull();
  });

  it("drops the session of an account pushed off the list", () => {
    rememberAccount(person("old"), 0);
    keepSession("old", { access: "x", refresh: "y" });
    for (let index = 1; index <= MAX_KNOWN_ACCOUNTS; index += 1) rememberAccount(person(`n${index}`), index);
    expect(knownAccounts().some((row) => row.id === "old")).toBe(false);
    expect(keptSession("old")).toBeNull();
  });

  it("is for MSE Trace office accounts only", () => {
    expect(canRemember({ portal: "MSE_TRACE", is_field_staff: false, is_platform_staff: false })).toBe(true);
    expect(canRemember({ portal: "MSE_TRACE", is_field_staff: true, is_platform_staff: false })).toBe(false);
    expect(canRemember({ portal: "MSE_ADMIN", is_field_staff: false, is_platform_staff: true })).toBe(false);
    expect(canRemember({ portal: "MSE_SCRAP", is_field_staff: false, is_platform_staff: false })).toBe(false);
  });
});

describe("switching", () => {
  const target: KnownAccount = { id: "b", email: "b@co.test", name: "B", company: "Co B", lastUsedAt: 1 };
  const current = { id: "a", email: "a@co.test", full_name: "A", company_name: "Co A" };

  it("asks for the password when the account has no session here, and leaves the current one alone", async () => {
    expect(await switchToAccount(target, current)).toBe("password");
    expect(calls.post).not.toHaveBeenCalled();
    expect(calls.setTokens).not.toHaveBeenCalled();
  });

  it("switches at once with a kept session, putting the current one aside", async () => {
    keepSession("b", { access: "old-access-B", refresh: "refresh-B" });
    calls.post.mockResolvedValueOnce({ access: "new-access-B", refresh: "new-refresh-B" });
    calls.get.mockResolvedValueOnce({ ...person("b"), language: "zh" });
    expect(await switchToAccount(target, current)).toBe("switched");
    // Renewed with no bearer: a refusal can never sign the current account out.
    expect(calls.post).toHaveBeenCalledWith(
      "/api/auth/refresh_token/",
      { refresh: "refresh-B" },
      { silent: true, auth: false },
    );
    expect(calls.setTokens).toHaveBeenCalledWith({ access: "new-access-B", refresh: "new-refresh-B" });
    expect(calls.setSessionPortal).toHaveBeenCalledWith("MSE_TRACE");
    expect(calls.detach).toHaveBeenCalled();
    expect(calls.clearProject).toHaveBeenCalled();
    expect(keptSession("a")).toEqual({ access: "access-A", refresh: "refresh-A" });
    expect(keptSession("b")).toBeNull();
    // The account put aside is listed, to switch back to.
    expect(knownAccounts().some((row) => row.id === "a")).toBe(true);
  });

  it("asks for the password when the kept session is refused, and forgets that session", async () => {
    keepSession("b", { access: "old", refresh: "spent" });
    calls.post.mockRejectedValueOnce(new ApiError("refused", 401, {}, "session_replaced"));
    expect(await switchToAccount(target, current)).toBe("password");
    expect(calls.setTokens).not.toHaveBeenCalled();
    expect(keptSession("b")).toBeNull();
  });

  it("keeps the session when the server could not be reached", async () => {
    keepSession("b", { access: "old", refresh: "fine" });
    calls.post.mockRejectedValueOnce(new Error("network"));
    expect(await switchToAccount(target, current)).toBe("password");
    expect(keptSession("b")).not.toBeNull();
  });

  it("sends a password to the office sign-in page with the e-mail filled in", () => {
    expect(signInPathFor("b+1@co.test")).toBe("/trace/login?email=b%2B1%40co.test");
    expect(signInPathFor()).toBe("/trace/login?add=1");
  });
});
