/**
 * JB357 / JB358 / JB360 (客户 12-07 事项 10 第 4-10、13、14 点; 事项 11; 事项 13):
 * the sign-up, sign-in and account screens.
 *
 * - 事项 11: the sign-up asks only 公司名称、联系人、电话号码、电子邮箱 + the terms;
 *   three steps.
 * - 10.7: the code step says both cases plainly, with 【去登录】【忘记密码】.
 * - 10.8: every 「尝试次数太多」 counts down 「请在 m 分 s 秒后再试」 to zero.
 * - 10.9: at least 8, a phrase is fine (one hint); an eye on every password box.
 * - 10.10: the terms in 中文 / English / Bahasa Melayu with their version.
 * - 10.5: 个人资料 【更换登录邮箱】.
 * - 10.13: 系统设置 「新注册申请通知邮箱」.
 * - 10.14: what signing out / switching clears.
 * - 13.2: the sign-up notice rings like every other; blocked → 【开启提示音】.
 * Rendered to static markup (no DOM here) or read in the source; the server's
 * side is in the backend tests named in each block.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u1" }, can: () => true, refresh: async () => undefined }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined, refresh: () => undefined }),
  usePathname: () => "/trace/signup",
  useSearchParams: () => new URLSearchParams(),
}));

import { SIGNUP_FIELDS, SIGNUP_PASSWORD_MIN, Signup } from "@/components/auth/signup";
import { SignupTerms, TERMS_POINTS, TERMS_SECTIONS } from "@/components/auth/signup-terms";
import { PasswordInput } from "@/components/shared/password-input";
import { TooManyTriesLine, tooManyText } from "@/components/shared/too-many-tries";
import { TooltipProvider } from "@/components/ui/tooltip";
import { canUseRealtime } from "@/hooks/use-order-realtime";
import { ApiError } from "@/interfaces/api";
import { createNoticeSounder } from "@/lib/alert-sound";
import { companyStatusKey, statusRepeatsTrial } from "@/lib/company-status";
import { PASSWORD_MIN_LENGTH, longEnough } from "@/lib/password-rule";
import { retryAfterOf, secondsUntil, waitParts } from "@/lib/retry-after";
import { TERMS_VERSION } from "@/lib/terms-version";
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

const translate = (messages: Record<string, unknown>) => (key: string, values: Record<string, string | number> = {}) => {
  const found = key.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)?.[part], messages);
  return String(found).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
};

describe("事项 11: the sign-up asks only the four details and the terms", () => {
  it("shows 公司名称、联系人、电话、邮箱 and the terms tick - nothing else", () => {
    expect(SIGNUP_FIELDS).toEqual(["company_name", "contact_name", "phone", "email"]);
    const html = render(<Signup />);
    for (const label of ["公司名称", "联系人姓名", "联系电话", "邮箱", "同意使用条款"]) {
      expect(html).toContain(label);
    }
    for (const gone of ["公司注册号（SSM）", "职位", "公司地址", "州属", "大概项目数量", "现场人数"]) {
      expect(html).not.toContain(gone);
    }
    expect(html).toContain('data-signup-step="1"');
    expect(html).toContain("第 1 步，共 3 步");
    expect(html).toContain("使用条款及个人资料保护声明"); // 客户 12-17 事项 11: the name
  });

  it("sends the terms version it shows", () => {
    const source = read("src/components/auth/signup.tsx");
    expect(source).toContain("terms_version: TERMS_VERSION,");
    expect(read("src/services/signup.service.ts")).toContain("terms_version: string;");
  });
});

describe("10.7: the code step says both cases, with the way in right there", () => {
  it("words and links", () => {
    expect(zh.jb357.signupCode.sent).toBe(
      "验证码已发到 {email}，{minutes} 分钟内有效。如果这个邮箱以前已经注册过，邮件里不会有验证码，会请你直接登录或重设密码。",
    );
    expect(zh.jb357.signupCode.goLogin).toBe("去登录");
    const source = read("src/components/auth/signup.tsx");
    expect(source).toContain('root("jb357.signupCode.sent", { email: sent.sent_to, minutes: sent.minutes })');
    expect(source).toContain('{root("jb357.signupCode.goLogin")}');
    expect(source).toMatch(/<Link href=\{paths\.forgot\}[^>]*>\s*\{t\("forgot"\)\}/);
    // Still never says on the page whether the e-mail is registered.
    expect(source).not.toContain("signup_email_taken");
  });
});

describe("10.8: 「尝试次数太多」 counts down to the next try", () => {
  it("reads the server's seconds and words the wait", () => {
    expect(retryAfterOf(new ApiError("x", 429, {}, "throttled", { retry_after: 125 }))).toBe(125);
    expect(retryAfterOf(new ApiError("x", 403, {}, "sign_off_pin_locked", { retry_after: "61" }))).toBe(61);
    expect(retryAfterOf(new ApiError("x", 400, {}, "validation_failed"))).toBe(0);
    expect(retryAfterOf(new Error("x"))).toBe(0);
    expect(waitParts(125)).toEqual({ minutes: 2, seconds: 5 });
    expect(secondsUntil(new Date(Date.UTC(2026, 0, 1, 0, 1, 0)).toISOString(), Date.UTC(2026, 0, 1, 0, 0, 0))).toBe(60);
    expect(secondsUntil(null, 0)).toBe(0);
    expect(tooManyText(translate(zh), 125)).toBe("尝试次数太多，请在 2 分 5 秒后再试。");
    expect(tooManyText(translate(zh), 45)).toBe("尝试次数太多，请在 45 秒后再试。");
    expect(tooManyText(translate(en), 61)).toBe("Too many tries. Try again in 1 min 1 s.");
    expect(render(<TooManyTriesLine secondsLeft={90} />)).toContain("尝试次数太多，请在 1 分 30 秒后再试。");
    expect(render(<TooManyTriesLine secondsLeft={0} />)).toBe("");
  });

  it("every refused form starts the countdown and waits on it", () => {
    for (const file of [
      "src/components/auth/login.tsx",
      "src/components/auth/signup.tsx",
      "src/components/auth/forgot-password.tsx",
      "src/components/auth/reset-password.tsx",
      "src/components/profile/email-change-dialog.tsx",
    ]) {
      const source = read(file);
      expect(source, file).toContain("useRetryCountdown()");
      expect(source, file).toContain("countdown.startFrom(");
      expect(source, file).toContain("<TooManyTriesLine secondsLeft={countdown.secondsLeft} />");
    }
    // A locked sign-off PIN counts down to the minute it opens, then takes a PIN again.
    const dialog = read("src/components/shared/sign-off-dialog.tsx");
    expect(dialog).toContain("<TooManyTriesLine secondsLeft={lockLeft} />");
    expect(dialog).toContain('setMode("enter")');
  });
});

describe("10.9: at least 8, a phrase is fine, an eye on every password box", () => {
  it("one rule and one hint", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(8);
    expect(SIGNUP_PASSWORD_MIN).toBe(8);
    expect(longEnough("my site")).toBe(false);
    expect(longEnough("my site at ipoh")).toBe(true);
    expect(zh.jb357.password.hint).toBe("至少 8 个字，可以用容易记的一句话");
    for (const file of ["src/components/auth/reset-password.tsx", "src/components/profile/profile.tsx"]) {
      const source = read(file);
      expect(source, file).toContain('minLength(PASSWORD_MIN_LENGTH, t("errors.field.password_too_short"))');
      expect(source, file).toContain('hint={t("jb357.password.hint")}');
      expect(source, file).not.toContain("minLength(10");
    }
  });

  it("the eye shows and hides what was typed", () => {
    const html = render(<PasswordInput value="abc" onChange={() => undefined} />);
    expect(html).toContain('type="password"');
    expect(html).toContain('aria-label="显示密码"');
    expect(html).toContain('aria-pressed="false"');
    for (const [file, uses] of [
      ["src/components/auth/login.tsx", 1],
      ["src/components/auth/signup.tsx", 2],
      ["src/components/profile/email-change-dialog.tsx", 1],
    ] as const) {
      expect((read(file).match(/<PasswordInput\b/g) ?? []).length, file).toBe(uses);
    }
    expect((read("src/components/auth/reset-password.tsx").match(/<PasswordField\b/g) ?? []).length).toBe(2);
    expect((read("src/components/profile/profile.tsx").match(/<PasswordField\b/g) ?? []).length).toBe(3);
    // No password box left without its eye on these screens.
    for (const file of [
      "src/components/auth/login.tsx",
      "src/components/auth/signup.tsx",
      "src/components/auth/reset-password.tsx",
      "src/components/profile/profile.tsx",
    ]) {
      expect(read(file), file).not.toContain('type="password"');
    }
  });
});

describe("10.10: the terms in three languages, with their version", () => {
  it("中文, the version and PDPA", () => {
    const html = render(<SignupTerms />);
    expect(html).toContain("使用条款及个人资料保护声明"); // 客户 12-17 事项 11: the name
    expect(html).toContain(`版本：${TERMS_VERSION}`);
    expect(html).toContain("《2010 年个人资料保护法令》（PDPA）");
    expect(html).toContain("一般 14 天");
    expect(html).toContain("到期不会自动续费，也不会产生欠费");
    expect((html.match(/<li>/g) ?? []).length).toBe(TERMS_POINTS.length);
    expect(TERMS_POINTS.length).toBe(TERMS_SECTIONS.terms.length + TERMS_SECTIONS.privacy.length);
  });

  it("English and Bahasa Melayu", () => {
    expect(render(<SignupTerms />, en, "en")).toContain("Personal Data Protection Act 2010 (PDPA)");
    expect(render(<SignupTerms />, en, "en")).toContain(`Version: ${TERMS_VERSION}`);
    expect(render(<SignupTerms />, ms, "ms")).toContain("Akta Perlindungan Data Peribadi 2010 (PDPA)");
    expect(render(<SignupTerms />, ms, "ms")).toContain(`Versi: ${TERMS_VERSION}`);
    // Every point in every language.
    for (const messages of [zh, zhTW, en, ms]) {
      const points = (messages as unknown as { jb357: { terms: { points: Record<string, string> } } }).jb357.terms.points;
      for (const point of TERMS_POINTS) expect(points[point], point).toBeTruthy();
    }
  });

  it("the review window shows when and which version", () => {
    expect(zh.jb357.admin.agreedValue).toBe("{time}（版本 {version}）");
    const source = read("src/components/companies/signup-applications.tsx");
    expect(source).toContain('root("jb357.admin.agreedValue", { time: agreedAt, version: application.terms_version })');
  });
});

describe("10.5: 个人资料 【更换登录邮箱】", () => {
  it("the button on the profile of every office account, the dialog, the service", () => {
    const profile = read("src/components/profile/profile.tsx");
    expect(profile).toContain("{!user.is_field_staff && (");
    expect(profile).toContain('{t("jb357.emailChange.button")}');
    expect(profile).toContain("<EmailChangeDialog open={changingEmail} onClose={() => setChangingEmail(false)} />");
    const service = read("src/services/auth.service.ts");
    expect(service).toContain('"/api/auth/email-change/start/", payload, { silent: true }');
    expect(service).toContain('"/api/auth/email-change/confirm/", { code }, { silent: true }');
    const dialog = read("src/components/profile/email-change-dialog.tsx");
    expect(dialog).toContain("await refresh();");
    // A form inside the profile's form: its submit must not save the profile.
    expect((dialog.match(/event\.stopPropagation\(\);/g) ?? []).length).toBe(2);
    const client = read("src/services/api-client.ts");
    for (const code of ["email_change_taken", "email_change_same", "email_change_password_incorrect", "email_change_code_incorrect", "email_change_code_expired"]) {
      expect(client).toContain(`"${code}",`);
    }
  });
});

describe("10.13: 系统设置 「新注册申请通知邮箱」", () => {
  it("has its name and its hint in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const settings = (messages as unknown as { adminSystemSettings: { field: Record<string, string>; help: Record<string, string> } }).adminSystemSettings;
      expect(settings.field.signup_notify_emails).toBeTruthy();
      expect(settings.help.signup_notify_emails).toBeTruthy();
    }
    expect(zh.adminSystemSettings.field.signup_notify_emails).toBe("新注册申请通知邮箱");
    expect(read("src/components/platform-settings/system-settings-workspace.tsx")).toContain(
      '"signup.notify_emails": "help.signup_notify_emails",',
    );
  });
});

describe("事项 11: a stopped trial owes nothing", () => {
  it("reads 「试用已结束」, never 「欠费」, and the sign-in says the records are kept", () => {
    expect(companyStatusKey({ status: "OVERDUE", trial_state: "TRIAL_ENDED" })).toBe("jb339.trial.state.TRIAL_ENDED");
    expect(companyStatusKey({ status: "OVERDUE", trial_state: "PAID" })).toBe("companies.status.OVERDUE");
    expect(companyStatusKey({ status: "ACTIVE" })).toBe("companies.status.ACTIVE");
    expect(statusRepeatsTrial({ status: "OVERDUE", trial_state: "TRIAL_ENDED" })).toBe(true);
    expect(read("src/components/companies/companies.tsx")).toContain("label={t(companyStatusKey(row.original))}");
    expect(zh.jb358.trialEndedData).toBe("资料都保留，付费后即可恢复使用。");
    const login = read("src/components/auth/login.tsx");
    expect(login).toContain('{t("jb358.trialEndedData")}');
    expect(login).toContain("setTrialEnded(error instanceof ApiError && error.code === TRIAL_ENDED);");
  });
});

describe("10.14: signing out and switching leave nothing of the last account", () => {
  it("sign-out clears the session, the cache, the project, the stream, the push, the badge", () => {
    const provider = read("src/components/providers/auth-provider.tsx");
    const signOut = provider.slice(provider.indexOf("const signOut = useCallback"), provider.indexOf("const permissions = useMemo"));
    for (const step of [
      "await detachPushFromAccount();",
      "await authService.logout();",
      "await queryClient.cancelQueries();",
      "queryClient.removeQueries({",
      "queryClient.setQueryData(currentUserKey, null);",
      "forgetFieldUser();",
      "setAppBadgeCount(0);",
    ]) {
      expect(signOut, step).toContain(step);
    }
    const logout = read("src/services/auth.service.ts");
    const body = logout.slice(logout.indexOf("export async function logout"), logout.indexOf("export function getMe"));
    for (const step of ["clearTokens();", "clearActiveProjectId();", "await deletePhotoCaches();"]) {
      expect(body, step).toContain(step);
    }
    // A sign-in on the same browser starts without the last account's project
    // or screens.
    expect(logout).toMatch(/export async function login\([\s\S]*?clearActiveProjectId\(\);/);
    expect(provider).toContain("queryClient.removeQueries({");
    // The live stream belongs to a signed-in account only.
    expect(canUseRealtime([], false)).toBe(false);
    expect(read("src/components/layout/dashboard-shell.tsx")).toContain(
      "canUseRealtime(user?.permissions ?? [], Boolean(user?.is_platform_staff)),",
    );
    // 切换账号 with a kept session: the leaving account stops ringing, its
    // project is forgotten, the page reloads into the new one.
    const switching = read("src/services/account-switch.service.ts");
    expect(switching).toContain("await detachPushFromAccount();");
    expect(switching).toContain("clearActiveProjectId();");
  });
});

describe("13.2: the sign-up notice rings like every other notice", () => {
  it("a new 「新的注册申请」 rings; a blocked sound shows 【开启提示音】", async () => {
    const played: string[] = [];
    const sounder = createNoticeSounder({
      play: async () => {
        played.push("tone");
        return true;
      },
      rings: () => true,
      muted: () => false,
    });
    await sounder.observe([]);
    const notice = { id: "n1", created_at: "2026-12-07T10:00:00Z", data: { event: "SIGNUP_SUBMITTED", href: "/companies/admin/signups?open=a1" } };
    expect(await sounder.observe([notice])).toBe("played");
    expect(played).toEqual(["tone"]);
    const blocked = createNoticeSounder({ play: async () => false, rings: () => true, muted: () => false });
    await blocked.observe([]);
    expect(await blocked.observe([notice])).toBe("blocked");
    const bell = read("src/components/notifications/notification-button.tsx");
    // The office rings for every notice - no list a sign-up could fall out of.
    expect(bell).toContain("rings: () => true,");
    expect(bell).toContain('if (outcome === "blocked") setSoundBlocked(true);');
    expect(bell).toContain('{t("notifications.sound.enable")}');
  });
});

describe("the words", () => {
  it("are in all four languages and say 你, never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const all = messages as unknown as { jb357: Record<string, unknown>; jb358: Record<string, unknown>; errors: { api: Record<string, string> } };
      expect(all.jb357).toBeTruthy();
      expect(all.jb358).toBeTruthy();
      for (const code of [
        "email_change_taken",
        "email_change_same",
        "email_change_password_incorrect",
        "email_change_code_incorrect",
        "email_change_code_expired",
        "email_change_code_not_sent",
      ]) {
        expect(all.errors.api[code], code).toBeTruthy();
      }
    }
    for (const messages of [zh, zhTW]) {
      const all = messages as unknown as { jb357: unknown; jb358: unknown };
      expect(JSON.stringify(all.jb357)).not.toContain("您");
      expect(JSON.stringify(all.jb358)).not.toContain("您");
    }
  });
});
