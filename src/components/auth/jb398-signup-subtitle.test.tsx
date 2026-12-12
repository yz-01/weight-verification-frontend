/**
 * JB398 walk (12-12): with 「注册自动开通」 on, the public sign-up steps still said
 * 「填写公司资料，MSE 审核后开通免费试用」. The page reads the switch signed out
 * (`/api/signup/get_options/`) and says the account and the trial open as soon
 * as it is sent; with the switch off (or no answer) it keeps the JB339 words.
 * The server's side: companies.tests.test_jb398_signup_auto_open.PublicOptionsTests.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({
  get: vi.fn<(...args: unknown[]) => Promise<unknown>>(() => Promise.resolve({ auto_open: true, trial_days: 14 })),
}));
vi.mock("@/services/api-client", () => ({
  api: { post: vi.fn(), get: calls.get, list: calls.get },
  toastSuccess: vi.fn(),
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

import { SIGNUP_OPTIONS_KEY, Signup } from "@/components/auth/signup";
import { TooltipProvider } from "@/components/ui/tooltip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import { getSignupOptions } from "@/services/signup.service";

function render(options: { auto_open: boolean; trial_days: number } | undefined, messages: Record<string, unknown> = zh, locale = "zh") {
  const client = new QueryClient();
  if (options) client.setQueryData(SIGNUP_OPTIONS_KEY, options);
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>
          <Signup />
        </TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("JB398 walk: the sign-up steps' subtitle follows 「注册自动开通」", () => {
  it("switch on: the account and the 14-day trial open as soon as it is sent", () => {
    const html = render({ auto_open: true, trial_days: 14 });
    expect(html).toContain("填写公司资料，发送后马上开通账号和 14 天免费试用");
    expect(html).not.toContain("MSE 审核后开通免费试用");
  });

  it("uses the trial days MSE set", () => {
    expect(render({ auto_open: true, trial_days: 30 })).toContain("马上开通账号和 30 天免费试用");
  });

  it("switch off, or no answer yet: today's words", () => {
    for (const options of [{ auto_open: false, trial_days: 14 }, undefined]) {
      const html = render(options);
      expect(html).toContain(zh.jb339.signup.subtitle);
      expect(html).not.toContain("发送后马上开通");
    }
  });

  it("reads the switch signed out, quietly", async () => {
    await getSignupOptions();
    expect(calls.get).toHaveBeenCalledWith("/api/signup/get_options/", undefined, { silent: true, auth: false });
  });

  it("is worded in all four languages", () => {
    const cases: [Record<string, unknown>, string, string][] = [
      [zhTW, "zh-TW", "發送後馬上開通帳號和 14 天免費試用"],
      [en, "en", "Your account and 14-day free trial open as soon as you send them."],
      [ms, "ms", "percubaan percuma 14 hari dibuka sebaik sahaja anda menghantarnya"],
    ];
    for (const [messages, locale, words] of cases) {
      expect(render({ auto_open: true, trial_days: 14 }, messages, locale)).toContain(words);
    }
  });
});
