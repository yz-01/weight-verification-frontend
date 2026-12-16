/**
 * JB339 (客户 12-03 事项 17; Lucas 12-04): self sign-up, the trial, 切换账号.
 *
 * 客户: 「让客户通过网页自行注册、登录及切换账号…让客户能够简单、方便、独立地使用
 * 系统」. Lucas: 「做B」 (MSE approves first); 「试用default是30天」; 「自动停用，
 * 然后由我们联系客户收费」; 「注册和登录方面继续维持邮箱然后发送验证码，不要手机」.
 *
 * Rendered to static markup (no DOM in this runner) or read in the source.
 * The server's side: companies.tests.test_jb339_signup / test_jb339_trials.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "mse" }, can: () => true }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
  usePathname: () => "/trace/signup",
  useSearchParams: () => new URLSearchParams(),
}));

import { optionalCount, secondsUntilResend, Signup } from "@/components/auth/signup";
import { SignupTerms, TERMS_POINTS } from "@/components/auth/signup-terms";
import { showsTrialBanner, TrialBanner } from "@/components/layout/trial-banner";
import { TrialStateBadge } from "@/components/subscriptions/trial-state-badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TRIAL_ENDED, DESKTOP_EXPLAINED_SIGN_OUTS, FIELD_EXPLAINED_SIGN_OUTS } from "@/lib/auth-token";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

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

describe("the words", () => {
  it("are in all four languages and say 你, never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb339.signup.done.body).toBeTruthy();
      expect(messages.jb339.login.trialEnded).toBeTruthy();
      expect(messages.errors.api.trial_ended).toBeTruthy();
      expect(messages.nav.submodule.companySignups).toBeTruthy();
      expect(messages.adminSystemSettings.field.signup_trial_days).toBeTruthy();
      for (const action of ["signup_approve", "trial_extend", "trial_convert", "trial_change_plan", "trial_modules", "trial_pause"]) {
        expect(messages.signOff.action[action as keyof typeof messages.signOff.action]).toBeTruthy();
      }
    }
    expect(JSON.stringify(zh.jb339)).not.toContain("您");
    expect(JSON.stringify(zhTW.jb339)).not.toContain("您");
  });

  it("say what the spec says, word for word", () => {
    expect(zh.jb339.signup.done.body).toBe("已提交，MSE 会在 1 个工作日内审核，审核结果会发到你的邮箱");
    expect(zh.jb339.login.trialEnded).toContain("试用已结束，MSE 会联系你。如有问题请联系");
    expect(zh.errors.api.trial_ended).toContain("试用已结束，MSE 会联系你");
    expect(zh.jb339.trial.state.TRIAL).toBe("试用中（剩 {days} 天）");
    expect(zh.jb339.trial.state.TRIAL_ENDED).toBe("试用已结束");
    expect(zh.jb339.trial.state.PAID).toBe("正式");
    expect(zh.jb339.trial.state.STOPPED).toBe("已停用");
    expect(zh.jb339.banner.daysLeft).toContain("试用还有 {days} 天");
    expect(zh.jb339.switch.menu).toBe("切换账号");
    expect(zh.jb339.switch.add).toBe("添加账号");
    expect(zh.jb339.switch.remove).toBe("从这台电脑移除");
    expect(zh.jb339.signup.field.agree + zh.jb339.signup.field.terms).toBe("我同意使用条款及隐私说明");
    expect(zh.jb339.signup.resend).toBe("重新发送");
  });
});

describe("the sign-up page", () => {
  it("asks for the company's details with the required ones marked", () => {
    const html = render(<Signup />);
    // JB358 (客户 12-07 事项 11 「只需要填写公司名称、联系人、电话号码、电子邮箱」):
    // SSM, 职位, 地址, 州属 and the two counts are no longer asked.
    for (const label of ["公司名称", "联系人姓名", "联系电话", "邮箱"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('data-signup-step="1"');
    expect(html).toContain("第 1 步，共 3 步");
    expect(html).toContain('href="/trace/terms"');
    // No SMS: the phone is for MSE to call.
    expect(html).toContain("不会发短信");
    expect(html).toContain('href="/trace/login"');
    expect(html).toContain('href="/trace/forgot-password"');
  });

  it("counts the resend wait and reads the optional numbers", () => {
    expect(secondsUntilResend(1_000, 60, 1_000)).toBe(60);
    expect(secondsUntilResend(1_000, 60, 31_000)).toBe(30);
    expect(secondsUntilResend(1_000, 60, 70_000)).toBe(0);
    expect(optionalCount("")).toBeNull();
    expect(optionalCount(" 12 ")).toBe(12);
    expect(optionalCount("-1")).toBeNull();
  });

  it("sends the page's language and never shows whether an e-mail is registered", () => {
    const source = read("src/components/auth/signup.tsx");
    expect(source).toContain("language: locale");
    expect(source).toContain('setStep("code")');
    // The same next step whatever the server knows about the e-mail.
    expect(source).not.toContain("signup_email_taken");
    const service = read("src/services/signup.service.ts");
    expect(service).toContain('"/api/signup/start/", form, { silent: true, auth: false }');
  });

  it("links to a plain terms page", () => {
    const html = render(<SignupTerms />);
    // 客户 12-17 事项 11: his newest name for it, 「使用条款」「个人资料保护声明（Privacy Notice）」 (was 使用条款及隐私声明, JB357).
    expect(html).toContain("使用条款及个人资料保护声明");
    expect((html.match(/<li>/g) ?? []).length).toBe(TERMS_POINTS.length);
  });
});

describe("the sign-in page", () => {
  it("has 「注册」 on MSE Trace only", () => {
    const source = read("src/components/auth/login.tsx");
    expect(source).toContain('portal === "MSE_TRACE" ? (');
    expect(source).toContain('href="/trace/signup"');
    expect(read("src/app/(auth)/admin/login/page.tsx")).not.toContain("signup");
    expect(read("src/app/(auth)/scrap/login/page.tsx")).not.toContain("signup");
  });

  it("says the trial ended with MSE's contact, also after a session is ended", () => {
    const source = read("src/components/auth/login.tsx");
    expect(source).toContain('if (error.code === TRIAL_ENDED) return t("jb339.login.trialEnded");');
    expect(source).toContain("error.code === TRIAL_ENDED");
    expect(DESKTOP_EXPLAINED_SIGN_OUTS).toContain(TRIAL_ENDED);
    expect(FIELD_EXPLAINED_SIGN_OUTS).toContain(TRIAL_ENDED);
  });

  it("remembers an office account that signs in, for 切换账号", () => {
    const source = read("src/components/auth/login.tsx");
    expect(source).toContain("if (canRemember(result.user)) {");
    expect(read("src/app/(auth)/trace/login/page.tsx")).toContain("initialEmail=");
  });
});

describe("the trial on MSE's pages and in the office", () => {
  it("shows the four states", () => {
    expect(render(<TrialStateBadge state="TRIAL" daysLeft={12} />)).toContain("试用中（剩 12 天）");
    expect(render(<TrialStateBadge state="TRIAL_ENDED" daysLeft={0} />)).toContain("试用已结束");
    expect(render(<TrialStateBadge state="PAID" />)).toContain("正式");
    expect(render(<TrialStateBadge state="STOPPED" />)).toContain("已停用");
    expect(render(<TrialStateBadge state={undefined} />)).toBe("");
  });

  it("shows 「试用还有 N 天」 to the company's admins in the last 7 days only", () => {
    const at = (days_left: number, is_admin = true) => ({
      company_trial: { ends_on: "2026-12-31", days_left, is_admin },
    });
    expect(showsTrialBanner(at(7))).toBe(true);
    expect(showsTrialBanner(at(1))).toBe(true);
    expect(showsTrialBanner(at(8))).toBe(false);
    expect(showsTrialBanner(at(3, false))).toBe(false);
    expect(showsTrialBanner({ company_trial: null })).toBe(false);
    expect(showsTrialBanner(null)).toBe(false);
    expect(render(<TrialBanner user={at(5)} />)).toContain("试用还有 5 天");
    expect(render(<TrialBanner user={at(9)} />)).toBe("");
    expect(read("src/components/layout/dashboard-shell.tsx")).toContain("<TrialBanner user={user}");
  });
});
