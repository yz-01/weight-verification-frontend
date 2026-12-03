/**
 * A deleted account's icon (JB154, 客户 11-10), reworked by JB342 (客户 12-03
 * 事项 20 / 22, 图 29: 「这个手机图标是已经删除的旧账号。请删掉这个图标…再加到
 * 主屏幕」 - the client: the icon must never need deleting).
 *
 * A new account on the same number in the same company takes the phone over
 * on the server, so the icon's stored hand-off carries on silently. Where
 * nothing took it over, the same icon shows the phone number and the PIN,
 * with one line saying the old account was deleted - never "delete this icon".
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";
import {
  FIELD_ACCOUNT_REMOVED,
  FIELD_EXPLAINED_SIGN_OUTS,
  FIELD_OFFICE_SIGN_OUTS,
  rememberFieldSignOutReason,
  takeFieldSignOut,
  takeFieldSignOutReason,
} from "@/lib/auth-token";
import { FIELD_SIGN_IN_REASONS, signInWaitsForOffice } from "@/lib/field-install";

const read = (path: string) =>
  readFileSync(new URL(`./${path}`, import.meta.url), "utf8");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the words", () => {
  it("say the old account was deleted and ask for the phone number and the new PIN", () => {
    expect(zh.errors.api.field_account_removed).toBe(
      "这个旧账号已经删除了。请输入你的手机号码和办公室给你的新 PIN 登录。",
    );
    expect(zh.errors.api.field_account_stopped).toBe("这个账号已被办公室停用，请联系办公室。");
  });

  it.each([
    ["zh", zh],
    ["zh-TW", zhTW],
    ["en", en],
    ["ms", ms],
  ])("%s has both, they differ, and none says to delete the icon", (_, messages) => {
    const api = messages.errors.api;
    expect(api.field_account_removed).toBeTruthy();
    expect(api.field_account_stopped).toBeTruthy();
    expect(api.field_account_removed).not.toBe(api.field_account_stopped);
    expect(api.field_account_removed).not.toMatch(/删掉|刪掉|再加到|Delete this icon|Padam ikon/i);
  });
});

describe("the phone hears it as the office's word", () => {
  it("signs out with it and says it", () => {
    expect(FIELD_ACCOUNT_REMOVED).toBe("field_account_removed");
    expect(FIELD_OFFICE_SIGN_OUTS).toContain(FIELD_ACCOUNT_REMOVED);
    expect(FIELD_EXPLAINED_SIGN_OUTS).toContain(FIELD_ACCOUNT_REMOVED);
    expect(FIELD_SIGN_IN_REASONS).toContain(FIELD_ACCOUNT_REMOVED);
  });

  it("the sign-in screen reads the code with the reason, once", () => {
    const session = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => session.get(key) ?? null,
        setItem: (key: string, value: string) => session.set(key, value),
        removeItem: (key: string) => session.delete(key),
      },
      localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    });
    rememberFieldSignOutReason("旧账号", FIELD_ACCOUNT_REMOVED);
    expect(takeFieldSignOut()).toEqual({ message: "旧账号", code: FIELD_ACCOUNT_REMOVED });
    expect(takeFieldSignOut()).toEqual({ message: "", code: "" });
    rememberFieldSignOutReason("已停用");
    expect(takeFieldSignOutReason()).toBe("已停用");
    expect(takeFieldSignOut()).toEqual({ message: "", code: "" });
  });
});

describe("a deleted account's icon gets the phone number and the PIN, not a dead end", () => {
  const access = read("field-access.tsx");
  const bootstrap = read("field-pwa-bootstrap.tsx");

  it("is not a wait: only 停用 shows no boxes", () => {
    expect(signInWaitsForOffice(FIELD_ACCOUNT_REMOVED)).toBe(false);
    expect(signInWaitsForOffice("field_account_stopped")).toBe(true);
    // The old switch that hid the PIN for a deleted account is gone.
    expect(access).not.toContain("setAccountRemoved");
    expect(access).not.toContain("fieldPinUseful");
  });

  it("the icon's start page sends a refusal to the one sign-in screen, with the reason", () => {
    expect(bootstrap).toContain("replacePage(fieldSignInPath({ why: (cause as ApiError).code, next }))");
    expect(bootstrap).not.toContain("FieldUnboundHelp");
    expect(bootstrap).not.toContain("accountRemoved");
  });
});
