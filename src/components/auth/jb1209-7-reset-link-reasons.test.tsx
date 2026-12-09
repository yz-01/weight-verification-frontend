/**
 * 客户 12-09 事项 7: 「提交密码后，立即提示「此重设链接无效或已过期，请重新申请」」 -
 * the set-password page now says why a link stopped working.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import { ApiError } from "@/interfaces/api";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("token=abc"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const { resetRefusalText } = await import("@/components/auth/reset-password");

type T = (key: string, values?: Record<string, string | number>) => string;
const tr = (messages: Record<string, unknown>, locale: string) =>
  createTranslator({ locale, messages }) as unknown as T;
const t = tr(zh, "zh");

describe("事项 7 — why a set-password link no longer works", () => {
  it("a newer mail: names its time", () => {
    const error = new ApiError("x", 400, {}, "reset_link_replaced", { sent_at: "09/12/2026 00:17" });
    expect(resetRefusalText(error, t)).toBe(
      "这个链接已经被较新的邮件取代了。请打开最新一封邮件（09/12/2026 00:17 发出）里的链接。",
    );
  });

  it("already used: sign in", () => {
    expect(resetRefusalText(new ApiError("x", 400, {}, "reset_link_used"), t)).toMatch(/已经用过了.*请直接登录/);
  });

  it("expired", () => {
    expect(resetRefusalText(new ApiError("x", 400, {}, "reset_link_expired"), t)).toMatch(/已经过期了/);
  });

  it("an unknown link keeps the old words", () => {
    expect(resetRefusalText(new ApiError("x", 400, {}, "reset_link_invalid"), t)).toBe(
      "此重设链接无效或已过期，请重新申请。",
    );
  });

  it("a password refusal is shown as the password's own words", () => {
    const error = new ApiError("x", 400, { new_password: "这个密码太常见了" }, "validation_failed");
    expect(resetRefusalText(error, t)).toBe("这个密码太常见了");
  });

  it("all four languages carry the three reasons", () => {
    for (const [messages, locale] of [[zh, "zh"], [zhTW, "zh-TW"], [en, "en"], [ms, "ms"]] as const) {
      const tl = tr(messages, locale);
      for (const code of ["reset_link_replaced", "reset_link_used", "reset_link_expired"]) {
        const text = resetRefusalText(new ApiError("x", 400, {}, code, { sent_at: "09/12/2026 00:17" }), tl);
        expect(text).not.toContain("errors.api");
        if (code === "reset_link_replaced") expect(text).toContain("09/12/2026 00:17");
      }
    }
  });
});
