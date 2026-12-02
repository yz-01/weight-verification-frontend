/**
 * JB320 (客户 11-30 事项 10, 图 13): MSE Admin's 【新增用户】 showed only the
 * server's bare English 「Enter your six-digit sign-off PIN.」 and no PIN box.
 *
 * The API client opens the shared dialog and words the refusal from the
 * catalogue - unless it finds neither the mounted dialog nor the translator,
 * which is exactly what the picture shows. Both used to live in module state,
 * so a second copy of those modules found both empty. Now they are one per
 * page (`globalThis`), and a refusal that arrives before the dialog is
 * mounted waits for it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { withEnglishFallback } from "@/i18n/messages";

const REQUIRED = {
  success: false,
  message: "Enter your six-digit sign-off PIN.",
  code: "sign_off_pin_required",
  errors: { sign_off_pin: ["Required."] },
  values: { action: "user.change_role" },
};

function serverSays(...answers: Array<[unknown, number]>) {
  const pins: Array<string | null> = [];
  globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    pins.push(headers["X-Sign-Off-PIN"] ?? null);
    const [body, status] = answers[Math.min(pins.length - 1, answers.length - 1)];
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return pins;
}

describe("one sign-off dialog and one translator per page", () => {
  beforeEach(() => vi.resetModules());
  afterEach(async () => {
    (await import("@/lib/sign-off")).resetSignOffForTests();
    vi.restoreAllMocks();
  });

  it("a second copy of the module finds the dialog the first one registered", async () => {
    const first = await import("@/lib/sign-off");
    vi.resetModules();
    const second = await import("@/lib/sign-off");
    expect(second).not.toBe(first);

    const unregister = first.registerSignOff(async () => "135790", () => undefined);
    expect(second.hasSignOffDialog()).toBe(true);
    expect(await second.askSignOff({ code: "sign_off_pin_required", message: "" })).toBe("135790");
    unregister();
    expect(second.hasSignOffDialog()).toBe(false);
  });

  it("a second copy of the translator words what the first one was given", async () => {
    const first = await import("@/lib/i18n-runtime");
    vi.resetModules();
    const second = await import("@/lib/i18n-runtime");
    first.publishTranslator("zh", withEnglishFallback(en as never, zh as never));
    expect(second.getLocale()).toBe("zh");
    expect(second.t("errors.api.sign_off_pin_required")).toBe("请输入你的六位数签核密码。");
  });
});

describe("MSE Admin's 【新增用户】 with the PIN", () => {
  afterEach(async () => {
    (await import("@/lib/sign-off")).resetSignOffForTests();
    vi.restoreAllMocks();
  });

  it("asks in the dialog and sends the invitation again with the PIN", async () => {
    const { registerSignOff } = await import("@/lib/sign-off");
    const { api } = await import("@/services/api-client");
    const pins = serverSays([REQUIRED, 403], [{ success: true, message: "", data: { id: "u1", invitation_sent: true } }, 201]);
    const asks: string[] = [];
    registerSignOff(async (ask) => {
      asks.push(`${ask.code}:${ask.action}`);
      return "135790";
    }, () => undefined);

    const data = await api.post("/api/users/create_user/", { email: "a@b.test", company: "c1" });

    expect(data).toEqual({ id: "u1", invitation_sent: true });
    expect(pins).toEqual([null, "135790"]);
    expect(asks).toEqual(["sign_off_pin_required:user.change_role"]);
  });

  it("waits for a dialog mounted a moment after the refusal (the first click after a refresh)", async () => {
    // In a browser the refusal waits up to 3 s for the dialog.
    const { setSignOffDialogWaitForTests } = await import("@/lib/sign-off");
    setSignOffDialogWaitForTests(3000);
    const { registerSignOff } = await import("@/lib/sign-off");
    const { api } = await import("@/services/api-client");
    const pins = serverSays([REQUIRED, 403], [{ success: true, message: "", data: { ok: true } }, 201]);
    setTimeout(() => registerSignOff(async () => "135790", () => undefined), 250);

    const data = await api.post("/api/users/create_user/", { email: "a@b.test" }, { silent: true });

    expect(data).toEqual({ ok: true });
    expect(pins).toEqual([null, "135790"]);
  });

  it("words the refusal in the reader's language when no dialog ever comes", async () => {
    const { publishTranslator } = await import("@/lib/i18n-runtime");
    const { api } = await import("@/services/api-client");
    publishTranslator("zh", withEnglishFallback(en as never, zh as never));
    serverSays([REQUIRED, 403]);

    const failure = (await api
      .post("/api/users/create_user/", {}, { silent: true })
      .catch((error: unknown) => error)) as { code: string; message: string };

    expect(failure.code).toBe("sign_off_pin_required");
    expect(failure.message).toBe("请输入你的六位数签核密码。");
  });

  it("has the PIN refusals in four languages, none the server's bare sentence", () => {
    for (const code of ["sign_off_pin_required", "sign_off_pin_not_set", "sign_off_pin_incorrect", "sign_off_pin_locked", "sign_off_office_only"]) {
      for (const catalogue of [en, zh, zhTW, ms] as const) {
        const words = (catalogue.errors.api as Record<string, string>)[code];
        expect(words).toBeTruthy();
        expect(words).not.toBe("Enter your six-digit sign-off PIN.");
      }
    }
  });
});
