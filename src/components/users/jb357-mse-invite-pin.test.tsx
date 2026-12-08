/**
 * JB357-3 (客户 12-07 事项10 第 3 点; 11-30 事项 10 = JB320): 「点击新增用户后，
 * 仍然出现要求输入六位数签核密码的英文提示，没有弹出密码输入窗口，问题与之前一样。」
 *
 * The client's picture matches the old address (a pre-10-09 page that has no
 * PIN window at all, talking to today's server). On the real site the shared
 * dialog answers; this makes 新增用户 / 编辑用户 answer it themselves when the
 * shared dialog did not: the refusal opens the page's own PIN window, worded
 * from the page's translator, and the same request goes again with the PIN.
 * The server's half: ``accounts.tests.test_jb320_mse_invite_pin``.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { isPinRefusal } from "@/components/shared/sign-off-fallback";
import { ApiError } from "@/interfaces/api";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

describe("the page's own PIN window", () => {
  it("answers every PIN refusal, and nothing else", () => {
    for (const code of ["sign_off_pin_required", "sign_off_pin_not_set", "sign_off_pin_incorrect", "sign_off_pin_locked"]) {
      expect(isPinRefusal(new ApiError("x", 403, {}, code)), code).toBe(true);
    }
    expect(isPinRefusal(new ApiError("", 403, {}, "sign_off_cancelled"))).toBe(false);
    expect(isPinRefusal(new ApiError("x", 400, {}, "validation_failed"))).toBe(false);
    expect(isPinRefusal(new ApiError("x", 403, {}, "platform_accounts_closed"))).toBe(false);
    expect(isPinRefusal(new Error("x"))).toBe(false);
  });

  it("is worded from the page's own translator, with the way to set a PIN", () => {
    const source = read("src/components/shared/sign-off-fallback.tsx");
    expect(source).toContain("const t = useTranslations();");
    expect(source).toContain("t(key, values)");
    expect(source).toContain('href="/profile#sign-off-pin"');
    for (const [locale, messages] of Object.entries({ zh, "zh-TW": zhTW, en, ms })) {
      const words = messages as typeof zh;
      for (const key of ["title", "setupTitle", "setupHelp", "pin", "enterHelp", "confirm", "cancel", "close", "profileTitle"] as const) {
        expect(words.signOff[key], `${locale} signOff.${key}`).toBeTruthy();
      }
      expect(words.errors.api.sign_off_pin_required, locale).not.toBe("Enter your six-digit sign-off PIN.");
    }
  });
});

describe("新增用户 / 编辑用户 never stop at a red line", () => {
  afterEach(() => vi.restoreAllMocks());

  it("asks the page's window and sends the same request again with the PIN", () => {
    const form = read("src/components/users/create-user.tsx");
    expect(form).toContain("const signOff = useSignOffFallback();");
    expect(form).toMatch(/const asked = signOff\.ask\(error\);\s*if \(asked === undefined\) throw error;/);
    expect(form).toMatch(/pin = typed;/);
    expect(form).toContain("{signOff.window}");
    expect(form).toContain("if (isSignOffCancelled(error)) return;");
    expect(form).toContain("createUser(");
    expect(form).toContain("{ signOffPin: pin },");
  });

  it("the second 【新增用户】 carries the PIN in its header", async () => {
    vi.resetModules();
    const runtime = await import("@/lib/i18n-runtime");
    const { withEnglishFallback } = await import("@/i18n/messages");
    runtime.publishTranslator("zh", withEnglishFallback(en as never, zh as never));
    const { resetSignOffForTests, setSignOffDialogWaitForTests } = await import("@/lib/sign-off");
    resetSignOffForTests();
    setSignOffDialogWaitForTests(0);
    const pins: Array<string | null> = [];
    globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      pins.push(headers["X-Sign-Off-PIN"] ?? null);
      const refused = pins.length === 1;
      return new Response(
        JSON.stringify(
          refused
            ? {
                success: false,
                message: "Enter your six-digit sign-off PIN.",
                code: "sign_off_pin_required",
                errors: { sign_off_pin: ["Required."] },
                values: { action: "user.change_role" },
              }
            : { success: true, message: "User invited.", data: { id: "u1", invitation_sent: true } },
        ),
        { status: refused ? 403 : 201, headers: { "Content-Type": "application/json" } },
      );
    }) as unknown as typeof fetch;
    const { createUser } = await import("@/services/users.service");
    // The same module copy as the service's (``vi.resetModules`` above).
    const { isPinRefusal: pinRefusal } = await import("@/components/shared/sign-off-fallback");
    let first: unknown;
    try {
      await createUser({ full_name: "steven ong", email: "s@example.test", role: "r1" } as never);
    } catch (error) {
      first = error;
    }
    // No shared dialog here: the refusal reaches the page, in Chinese.
    expect(pinRefusal(first)).toBe(true);
    expect((first as Error).message).toBe("请输入你的六位数签核密码。");
    const created = await createUser(
      { full_name: "steven ong", email: "s@example.test", role: "r1" } as never,
      undefined,
      { signOffPin: "135790" },
    );
    expect(created).toMatchObject({ id: "u1" });
    expect(pins).toEqual([null, "135790"]);
    setSignOffDialogWaitForTests(null);
  });
});
