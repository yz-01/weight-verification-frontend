/**
 * JB398 (客户 12-12 事项 1): 「由系统自动批准、配置对应模块及权限，并立即开通14天免费
 * 试用，无需 MSE Admin 人工审批…客户有兴趣试用时，应该能够马上登录体验」.
 * Lucas 12-12: 「MSE 可以选开关」 - 系统设置 「注册自动开通」, default on.
 *
 * - the sign-up's last screen: 「账号已开通」 + 【去登录】 when the company is
 *   open; the old 「MSE 会在 1 个工作日内审核」 when it waits for MSE;
 * - 注册申请: the switch beside 「新申请默认试用 N 天」, 已通过 rows the system
 *   opened marked 「系统自动开通」;
 * - 系统设置 › SaaS: the same switch with its label and help.
 * The server's side: companies.tests.test_jb398_signup_auto_open.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  post: vi.fn(async (_url: string, body: Record<string, unknown>) => ({ trial_days: 14, auto_open: body.auto_open })),
  get: vi.fn(async () => ({})),
}));
const toasts = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock("@/services/api-client", () => ({
  api: { post: calls.post, get: calls.get, list: calls.get },
  toastSuccess: toasts.success,
  download: () => undefined,
}));

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => true, refresh: async () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined, refresh: () => undefined }),
  usePathname: () => "/trace/signup",
  useSearchParams: () => new URLSearchParams(),
}));

import { SignupDone, trialEndText } from "@/components/auth/signup";
import { TooltipProvider } from "@/components/ui/tooltip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { setSignupAutoOpen, submitSignup } from "@/services/signup.service";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function render(node: React.ReactNode, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("the sign-up's last screen", () => {
  it("says the account is open, the trial's last day, and offers 【去登录】", () => {
    const html = render(
      <SignupDone
        result={{ application: "a1", status: "APPROVED", opened: true, trial_ends_on: "2026-12-25" }}
        loginHref="/trace/login"
      />,
    );
    expect(html).toContain('data-signup-done="opened"');
    expect(html).toContain("账号已开通");
    expect(html).toContain("现在就可以登录");
    expect(html).toContain("免费试用到 25/12/2026");
    expect(html).toContain("去登录");
    expect(html).toContain('href="/trace/login"');
    expect(html).not.toContain("1 个工作日");
  });

  it("keeps the old words when the sign-up waits for MSE", () => {
    for (const result of [{ application: "a1", status: "PENDING", opened: false }, null]) {
      const html = render(<SignupDone result={result} loginHref="/trace/login" />);
      expect(html).toContain(zh.jb339.signup.done.body);
      expect(html).toContain("MSE 会在 1 个工作日内审核");
      expect(html).not.toContain("账号已开通");
    }
  });

  it("reads the server's answer", async () => {
    await submitSignup({ application: "a1", token: "k" }, "pw-123456");
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup/submit/",
      { application: "a1", token: "k", password: "pw-123456" },
      { silent: true, auth: false },
    );
    const source = read("src/components/auth/signup.tsx");
    expect(source).toContain("setResult(await submitSignup(");
    expect(source).toContain("<SignupDone result={result}");
    expect(trialEndText("2026-12-25")).toBe("25/12/2026");
    expect(trialEndText(undefined)).toBe("");
  });

  it("is worded in all four languages", () => {
    const html = render(
      <SignupDone result={{ application: "a1", status: "APPROVED", opened: true }} loginHref="/trace/login" />,
      en,
      "en",
    );
    expect(html).toContain("Your account is open");
    expect(html).toContain("Go to sign in");
    // Not the waiting words 「MSE 审核后开通」 under 「账号已开通」 (walk 12-12).
    expect(html).toContain("Your company and its free trial are open.");
    expect(html).not.toContain("MSE reviews them");
  });
});

describe("MSE's switch", () => {
  it("saves 「注册自动开通」 with the trial setting and says what it now does", async () => {
    await setSignupAutoOpen(false);
    expect(calls.post).toHaveBeenCalledWith(
      "/api/signup-applications/set_trial_setting/",
      { auto_open: false },
      { silent: true },
    );
    expect(toasts.success).toHaveBeenLastCalledWith("jb398.admin.autoOpenSavedOff");
    await setSignupAutoOpen(true);
    expect(toasts.success).toHaveBeenLastCalledWith("jb398.admin.autoOpenSavedOn");
  });

  it("is on the 注册申请 page beside the trial days, only for who may 【通过】", () => {
    const source = read("src/components/companies/signup-applications.tsx");
    expect(source).toContain("<AutoOpenSetting />");
    expect(source).toContain("<TrialDaysSetting />");
    expect(source).toContain('setting.data.auto_open !== false'); // no answer yet = the default, on
    expect(source).toMatch(/can\("company\.create"\) && \(\s*<Switch/);
  });

  it("marks 已通过 rows the system opened 「系统自动开通」", () => {
    const source = read("src/components/companies/signup-applications.tsx");
    expect(source).toContain('row.opened_automatically ? opened("systemOpened")');
    expect(zh.jb398.admin.systemOpened).toBe("系统自动开通");
  });

  it("is in 系统设置 › SaaS with a label and a help line", () => {
    const source = read("src/components/platform-settings/system-settings-workspace.tsx");
    expect(source).toContain('"signup.auto_open": "help.signup_auto_open"');
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.adminSystemSettings.field.signup_auto_open).toBeTruthy();
      expect(messages.adminSystemSettings.help.signup_auto_open).toBeTruthy();
    }
    expect(zh.adminSystemSettings.field.signup_auto_open).toBe("注册自动开通");
  });
});

describe("the words", () => {
  it("have the same keys in all four languages, the audit row too, and say 你", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys(zh.jb398).sort();
    for (const messages of [zhTW, en, ms]) {
      expect(keys(messages.jb398).sort()).toEqual(zhKeys);
      expect(messages.audit.operation.signup_auto_approved).toBeTruthy();
    }
    expect(zh.audit.operation.signup_auto_approved).toBe("注册后系统自动开通试用");
    for (const messages of [zh, zhTW]) {
      expect(JSON.stringify(messages.jb398)).not.toContain("您");
      expect(messages.adminSystemSettings.help.signup_auto_open).not.toContain("您");
    }
  });
});
