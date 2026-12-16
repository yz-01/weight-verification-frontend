/**
 * JB433 (客户 12-17 事项 11): 「请在注册及登录页面明确显示以下声明：本系统目前处于客户试用
 * 阶段（Pilot Programme），部分功能仍在持续优化与完善。」 - on the three sign-in pages,
 * the page that chooses between them, and every step of the sign-up; once per
 * page, above the form.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/services/api-client", () => ({
  api: { post: vi.fn(), get: vi.fn(() => new Promise(() => undefined)), list: vi.fn() },
  toastSuccess: vi.fn(),
  download: () => undefined,
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: null, can: () => true, setUser: () => undefined, refresh: async () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined, refresh: () => undefined }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { Login } from "@/components/auth/login";
import { PortalEntry } from "@/components/auth/portal-entry";
import { Signup, SignupDone } from "@/components/auth/signup";
import { TooltipProvider } from "@/components/ui/tooltip";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const CLIENT_WORDS = "本系统目前处于客户试用阶段（Pilot Programme），部分功能仍在持续优化与完善。";

function render(node: ReactElement, messages: Record<string, unknown> = zh, locale = "zh") {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} messages={messages} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const PAGES: Array<[string, ReactElement]> = [
  ["建筑商登录", <Login key="t" portal="MSE_TRACE" />],
  ["回收商登录", <Login key="s" portal="MSE_SCRAP" />],
  ["MSE Admin 登录", <Login key="a" portal="MSE_ADMIN" />],
  ["选择登录入口", <PortalEntry key="p" />],
  ["注册", <Signup key="u" />],
  ["注册完成", <SignupDone key="d" result={null} loginHref="/trace/login" />],
];

describe("JB433: 客户试用阶段（Pilot Programme）", () => {
  it.each(PAGES)("%s says it once, in the client's words, above the form", (_name, page) => {
    const html = render(page);
    expect(html.split(CLIENT_WORDS)).toHaveLength(2);
    expect(html.indexOf(CLIENT_WORDS)).toBeLessThan(html.indexOf("surface-panel"));
  });

  it("is translated in the other three languages, keeping 「Pilot Programme」", () => {
    for (const [locale, messages] of [["zh-TW", zhTW], ["en", en], ["ms", ms]] as const) {
      const words = messages.auth.pilotNotice;
      expect(words).toContain("Pilot Programme");
      expect(words).not.toBe(CLIENT_WORDS);
      expect(render(<Login portal="MSE_TRACE" />, messages, locale)).toContain(words);
    }
  });
});
