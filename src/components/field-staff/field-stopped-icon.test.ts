/**
 * JB159 (found on the 11-10 update-doc screenshots s05 / s06): a 停用 phone
 * account's screens gave the wrong advice - the 「这个主屏幕图标还没绑定」 box
 * told the worker to delete the icon, though after 恢复 the same icon works.
 *
 * Since JB342 (客户 12-03 事项 20) no screen tells anyone to delete the icon.
 * 停用 stays the one state with nothing to type: the office's words and
 * 「再试一次」, which after 恢复 lets the same icon carry on.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";
import {
  FIELD_ACCOUNT_STOPPED,
  FIELD_EXPLAINED_SIGN_OUTS,
  FIELD_LINK_SPENT,
  FIELD_OFFICE_SIGN_OUTS,
} from "@/lib/auth-token";
import { fieldSignInPath, signInReasonCode, signInWaitsForOffice } from "@/lib/field-install";

const read = (path: string) =>
  readFileSync(new URL(`./${path}`, import.meta.url), "utf8");

describe("the icon's start screen", () => {
  it("never shows the help box with its delete-the-icon steps", () => {
    const bootstrap = read("field-pwa-bootstrap.tsx");
    expect(bootstrap).not.toContain("FieldUnboundHelp");
    expect(bootstrap).not.toContain("bootstrapRefusalKeepsIcon");
    // Refused → the sign-in screen with the reason; no network → 再试一次 here.
    expect(bootstrap).toContain("fieldSignInPath({ why:");
    expect(bootstrap).toContain('data-refusal="network"');
  });

  it("the help box component only ever explains a chat app's browser", () => {
    const help = read("field-unbound-help.tsx");
    expect(help).toContain("export function FieldInAppHelp");
    expect(help).not.toContain("unboundApp");
    expect(help).not.toContain("unboundRemoved");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.fieldAccess).not.toHaveProperty("unboundReason");
      expect(messages.fieldAccess).not.toHaveProperty("unboundAppStep1");
      expect(messages.fieldAccess).not.toHaveProperty("unboundRemovedBody");
    }
  });
});

describe("the sign-in screen for 停用", () => {
  it("is a wait with 再试一次, no phone or PIN box", () => {
    expect(signInWaitsForOffice(FIELD_ACCOUNT_STOPPED)).toBe(true);
    expect(signInWaitsForOffice("account_inactive")).toBe(true);
    expect(signInWaitsForOffice("field_link_replaced")).toBe(false);
    const access = read("field-access.tsx");
    expect(access).toContain("if (!token && accountStopped) {");
    expect(access).toContain('data-testid="field-sign-in-stopped"');
    expect(access).toContain('words("tryAgain")');
  });

  it("the reason comes through the address only for known refusals", () => {
    expect(fieldSignInPath({ why: FIELD_ACCOUNT_STOPPED, next: "/field-staff" })).toBe(
      "/trace/field-login?why=field_account_stopped&next=%2Ffield-staff",
    );
    expect(fieldSignInPath({ why: "anything<script>" })).toBe("/trace/field-login");
    expect(fieldSignInPath()).toBe("/trace/field-login");
    expect(signInReasonCode(FIELD_LINK_SPENT)).toBe(FIELD_LINK_SPENT);
    expect(signInReasonCode("maintenance")).toBeNull();
  });
});

describe("the words", () => {
  it("the spent link asks for the phone number and the PIN, not a new link", () => {
    expect(FIELD_LINK_SPENT).toBe("field_pwa_bootstrap_invalid");
    expect(zh.errors.api.field_pwa_bootstrap_invalid).toBe(
      "这个图标的自动登录已经过期。请输入你的手机号码和 PIN 登录；如果 PIN 不能用，请向办公室要新的 PIN。",
    );
    for (const messages of [zh, zhTW]) {
      expect(messages.errors.api.field_pwa_bootstrap_invalid).not.toMatch(/重新发|重新發|新链接|新連結/);
    }
  });

  it("the signed-out phone is told to type the phone number and the PIN (field_office_signed_out)", () => {
    expect(zh.errors.api.field_office_signed_out).toBe(
      "办公室让这台手机退出了登录。请输入你的手机号码和 PIN 继续；如果 PIN 不能用，请向办公室要新的 PIN。",
    );
    for (const messages of [zhTW, en, ms]) {
      expect(messages.errors.api.field_office_signed_out).toBeTruthy();
      expect(messages.errors.api.field_office_signed_out).not.toBe(
        messages.errors.api.field_link_replaced,
      );
    }
    expect(FIELD_OFFICE_SIGN_OUTS).toContain("field_office_signed_out");
    expect(FIELD_EXPLAINED_SIGN_OUTS).toContain("field_office_signed_out");
  });

  it("停用 keeps its words", () => {
    expect(zh.errors.api.field_account_stopped).toBe("这个账号已被办公室停用，请联系办公室。");
  });
});
