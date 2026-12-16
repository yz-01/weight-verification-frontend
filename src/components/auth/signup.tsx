"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, MailCheck, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { PilotNotice } from "@/components/auth/pilot-notice";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { PasswordInput } from "@/components/shared/password-input";
import { TooManyTriesLine, tooManyText } from "@/components/shared/too-many-tries";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useRetryCountdown } from "@/hooks/use-retry-countdown";
import { resolveLocale } from "@/i18n/config";
import { ApiError } from "@/interfaces/api";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-rule";
import { portalPaths } from "@/lib/portal";
import { TERMS_VERSION } from "@/lib/terms-version";
import {
  BUSINESS_LINES,
  getSignupOptions,
  resendSignupCode,
  startSignup,
  submitSignup,
  verifySignupCode,
  type BusinessLine,
  type SignupSent,
  type SignupSubmitted,
} from "@/services/signup.service";

/**
 * The floor the page checks before sending (JB357, 客户 12-07 事项 10 第 9 点:
 * 至少 8 个字，可以用容易记的一句话). The server checks the rest.
 */
export const SIGNUP_PASSWORD_MIN = PASSWORD_MIN_LENGTH;

type Step = "form" | "code" | "password" | "done";

/**
 * JB358 (客户 12-07 事项 11 「客户注册时，只需要填写公司名称、联系人、电话号码、
 * 电子邮箱，完成邮箱验证及设置密码即可」): the four boxes the page asks, and
 * nothing else. SSM, address and the rest are filled in after payment.
 */
export const SIGNUP_FIELDS = ["company_name", "contact_name", "phone", "email"] as const;

const EMPTY: Record<(typeof SIGNUP_FIELDS)[number], string> = {
  company_name: "",
  contact_name: "",
  phone: "",
  email: "",
};

/** A whole number typed in a box, or `null` when left empty. */
export function optionalCount(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const number = Number(trimmed);
  return Number.isInteger(number) && number >= 0 ? number : null;
}

/** Seconds until 「重新发送」 may be pressed, from when the last code went. */
export function secondsUntilResend(sentAt: number, waitSeconds: number, now: number): number {
  return Math.max(0, Math.ceil(waitSeconds - (now - sentAt) / 1000));
}

/** JB398 walk: the cache key of the public page's 「注册自动开通」 read. */
export const SIGNUP_OPTIONS_KEY = ["signup-options"] as const;

/** JB398: the trial's last day as the sign-up e-mails write it (25/12/2026). */
export function trialEndText(isoDate: string | undefined): string {
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate ?? "");
  return found ? `${found[3]}/${found[2]}/${found[1]}` : "";
}

/**
 * 自助注册 (JB339, 客户 12-03 事项 17 「让客户通过网页自行注册」; Lucas 12-04
 * 「做B」「注册和登录方面继续维持邮箱然后发送验证码，不要手机」).
 *
 * Three steps on one page (客户 12-07 事项 11 「整个注册流程必须简单、方便」): the
 * four details (a code is mailed), the 6-digit code, the password. Then
 * 「已提交，MSE 会在 1 个工作日内审核」 - no account works until MSE approves
 * it. The page never says whether an e-mail is already registered: the code
 * step says both cases plainly (事项 10 第 7 点) and the e-mail itself says
 * which one it is. A refusal for too many tries counts down to when the next
 * try is allowed (事项 10 第 8 点).
 *
 * JB398 (客户 12-12 事项 1 「应该能够马上登录体验」): with MSE's 「注册自动开通」
 * on (the default) the last step opens the company and the page says the
 * account is open, with 【去登录】; when it waits for MSE, the old words.
 */
export function Signup() {
  const t = useTranslations("jb339.signup");
  const opened = useTranslations("jb398.signup");
  const root = useTranslations();
  const locale = resolveLocale(useLocale());
  // JB398 walk: with 「注册自动开通」 on, the steps say the account and the trial
  // open when it is sent, not 「MSE 审核后开通免费试用」.
  // query-failure: a failed read keeps the JB339 words; the last screen still says what happened.
  const options = useQuery({
    queryKey: SIGNUP_OPTIONS_KEY,
    queryFn: getSignupOptions,
    staleTime: 60_000,
    retry: false,
  });
  const subtitle = options.data?.auto_open
    ? opened("formSubtitle", { days: options.data.trial_days })
    : t("subtitle");
  const paths = portalPaths("MSE_TRACE");
  const countdown = useRetryCountdown();

  const [step, setStep] = useState<Step>("form");
  const [form, setForm] = useState(EMPTY);
  // JB385 (客户 12-09 事项 2): 「必须选择业务类型」 - nothing is picked for him.
  const [line, setLine] = useState<BusinessLine | "">("");
  const [agreed, setAgreed] = useState(false);
  const [sent, setSent] = useState<SignupSent | null>(null);
  const [token, setToken] = useState("");
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [result, setResult] = useState<SignupSubmitted | null>(null);

  // The 「重新发送」 countdown.
  useEffect(() => {
    if (step !== "code") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function fail(caught: unknown) {
    // 「尝试次数太多」: the countdown says when, instead of a bare refusal.
    if (countdown.startFrom(caught)) return;
    if (caught instanceof ApiError) {
      setError(caught.message);
      setFieldErrors(caught.errors ?? {});
    } else {
      setError(root("common.unknownError"));
    }
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await action();
    } catch (caught) {
      fail(caught);
    } finally {
      setBusy(false);
    }
  }

  const step1 = () =>
    run(async () => {
      const answer = await startSignup({
        ...form,
        business_line: line,
        agree_terms: agreed,
        terms_version: TERMS_VERSION,
        language: locale,
      });
      setSent(answer);
      setToken(answer.token ?? "");
      setSentAt(Date.now());
      setNow(Date.now());
      setCode("");
      setStep("code");
    });

  const resend = () =>
    run(async () => {
      if (!sent) return;
      const answer = await resendSignupCode({ application: sent.application, token });
      setSent({ ...sent, ...answer, token: undefined });
      setSentAt(Date.now());
      setNow(Date.now());
      setCode("");
    });

  const step2 = () =>
    run(async () => {
      if (!sent) return;
      await verifySignupCode({ application: sent.application, token }, code.trim());
      setStep("password");
    });

  const step3 = () =>
    run(async () => {
      if (!sent) return;
      if (password !== confirm) {
        setFieldErrors({ confirm: root("validation.passwordMismatch") });
        return;
      }
      setResult(await submitSignup({ application: sent.application, token }, password));
      setStep("done");
    });

  const waitSeconds = sent ? secondsUntilResend(sentAt, sent.resend_after, now) : 0;
  const stepNumber = step === "form" ? 1 : step === "code" ? 2 : 3;
  const passwordShort = password !== "" && password.length < SIGNUP_PASSWORD_MIN;
  const waiting = countdown.secondsLeft > 0;
  const waitReason = waiting ? tooManyText(root, countdown.secondsLeft) : undefined;

  const footer = (
    <p className="text-muted-foreground">
      {t("haveAccount")}{" "}
      <Link href={paths.login} className="font-medium text-primary hover:underline">
        {t("signIn")}
      </Link>
      {" · "}
      <Link href={paths.forgot} className="font-medium text-primary hover:underline">
        {t("forgot")}
      </Link>
    </p>
  );

  if (step === "done") {
    return <SignupDone result={result} loginHref={paths.login} footer={footer} />;
  }

  return (
    <AuthCard title={t("title")} subtitle={subtitle} footer={footer} notice={<PilotNotice />}>
      <p className="mb-4 text-sm font-medium text-muted-foreground" data-signup-step={stepNumber}>
        {t("step", { n: stepNumber })} · {t(`steps.${step}`)}
      </p>

      {step === "form" && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void step1();
          }}
        >
          <FieldWrapper label={t("field.companyName")} required error={fieldErrors.company_name}>
            <Input value={form.company_name} onChange={set("company_name")} autoComplete="organization" autoFocus />
          </FieldWrapper>
          <FieldWrapper label={root("jb385.field")} required hint={root("jb385.hint")} error={fieldErrors.business_line}>
            <BusinessLineChoice value={line} onChange={setLine} />
          </FieldWrapper>
          <FieldWrapper label={t("field.contactName")} required error={fieldErrors.contact_name}>
            <Input value={form.contact_name} onChange={set("contact_name")} autoComplete="name" />
          </FieldWrapper>
          <FieldWrapper label={t("field.phone")} required hint={t("field.phoneHint")} error={fieldErrors.phone}>
            <Input type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" />
          </FieldWrapper>
          <FieldWrapper label={t("field.email")} required hint={t("field.emailHint")} error={fieldErrors.email}>
            <Input type="email" value={form.email} onChange={set("email")} autoComplete="email" />
          </FieldWrapper>
          <FieldWrapper label={t("field.agreeLabel")} required error={fieldErrors.agree_terms}>
            <label className="flex min-h-10 items-start gap-2 text-sm">
              <Checkbox checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} className="mt-0.5" />
              <span>
                {t("field.agree")}{" "}
                {/* The page's own title - the client's words 「使用条款」「个人资料保护声明」 (客户 12-17 事项 11). */}
                <Link href="/trace/terms" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">
                  {root("jb357.terms.title")}
                </Link>
              </span>
            </label>
          </FieldWrapper>
          {error && <ErrorLine text={error} />}
          <TooManyTriesLine secondsLeft={countdown.secondsLeft} />
          <Button
            type="submit"
            className="w-full"
            disabled={busy || waiting}
            disabledReason={waitReason}
            requires={[
              [form.company_name.trim(), t("field.companyName")],
              [line, root("jb385.field")],
              [form.contact_name.trim(), t("field.contactName")],
              [form.phone.trim(), t("field.phone")],
              [form.email.trim(), t("field.email")],
              [agreed, t("field.agreeLabel")],
            ]}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <MailCheck className="size-4" />}
            {t("sendCode")}
          </Button>
        </form>
      )}

      {step === "code" && sent && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void step2();
          }}
        >
          {/* 事项 10 第 7 点: both cases said plainly, the way in right here. */}
          <div className="space-y-2 rounded-lg border border-panel-border bg-muted/30 px-3 py-2.5 text-sm" data-signup-sent>
            <p>{root("jb357.signupCode.sent", { email: sent.sent_to, minutes: sent.minutes })}</p>
            <p className="flex flex-wrap gap-x-4 gap-y-1" data-signup-way-in>
              <Link href={paths.login} className="inline-flex min-h-10 items-center font-medium text-primary hover:underline">
                {root("jb357.signupCode.goLogin")}
              </Link>
              <Link href={paths.forgot} className="inline-flex min-h-10 items-center font-medium text-primary hover:underline">
                {t("forgot")}
              </Link>
            </p>
          </div>
          <FieldWrapper label={t("field.code")} required hint={t("codeNote")} error={fieldErrors.code}>
            <Input
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              className="tabular text-lg tracking-[0.3em]"
            />
          </FieldWrapper>
          {error && <ErrorLine text={error} />}
          <TooManyTriesLine secondsLeft={countdown.secondsLeft} />
          <Button
            type="submit"
            className="w-full"
            disabled={busy || waiting}
            disabledReason={waitReason}
            requires={[[code.length === 6, t("field.code")]]}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {t("next")}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || waitSeconds > 0 || waiting}
              disabledReason={waiting ? waitReason : waitSeconds > 0 ? t("resendIn", { seconds: waitSeconds }) : undefined}
              showReason
              onClick={() => void resend()}
            >
              <RefreshCw className="size-4" />
              {waitSeconds > 0 ? t("resendIn", { seconds: waitSeconds }) : t("resend")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => { setStep("form"); setError(null); }}>
              {t("changeEmail")}
            </Button>
          </div>
        </form>
      )}

      {step === "password" && (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void step3();
          }}
        >
          <FieldWrapper
            label={t("field.password")}
            required
            hint={root("jb357.password.hint")}
            error={passwordShort ? root("errors.field.password_too_short") : fieldErrors.password}
          >
            <PasswordInput value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" autoFocus />
          </FieldWrapper>
          <FieldWrapper label={t("field.confirmPassword")} required error={fieldErrors.confirm}>
            <PasswordInput value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" />
          </FieldWrapper>
          {error && <ErrorLine text={error} />}
          <TooManyTriesLine secondsLeft={countdown.secondsLeft} />
          <Button
            type="submit"
            className="w-full"
            disabled={busy || passwordShort || waiting}
            disabledReason={waiting ? waitReason : passwordShort ? root("errors.field.password_too_short") : undefined}
            requires={[
              [password, t("field.password")],
              [confirm, t("field.confirmPassword")],
            ]}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {t("submit")}
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

/**
 * 业务类型 (JB385, 客户 12-09 事项 2): two big choices, one tap each, with what
 * each opens said under it - 建筑工程管理 every module, 物业管理 the client's list.
 */
export function BusinessLineChoice({
  value,
  onChange,
}: {
  value: BusinessLine | "";
  onChange: (value: BusinessLine) => void;
}) {
  const t = useTranslations("jb385");
  return (
    <div role="radiogroup" aria-label={t("field")} className="grid gap-2" data-business-line-choice>
      {BUSINESS_LINES.map((option) => {
        const chosen = value === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={chosen}
            data-business-line={option}
            onClick={() => onChange(option)}
            className={`min-h-12 rounded-lg border px-3 py-2.5 text-left transition-colors ${
              chosen
                ? "border-primary bg-primary/8 ring-1 ring-primary"
                : "border-panel-border hover:bg-muted/40"
            }`}
          >
            <span className="flex items-center gap-2 text-sm font-medium text-foreground">
              <span
                aria-hidden
                className={`inline-flex size-4 shrink-0 rounded-full border ${
                  chosen ? "border-primary bg-primary shadow-[inset_0_0_0_3px_var(--background)]" : "border-muted-foreground/50"
                }`}
              />
              {t(`line.${option}`)}
            </span>
            <span className="mt-1 block pl-6 text-xs text-muted-foreground">{t(`opens.${option}`)}</span>
          </button>
        );
      })}
    </div>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
      {text}
    </p>
  );
}

/**
 * The last screen (JB398). The company is open (「注册自动开通」 on): say so,
 * the trial's last day, 【去登录】. It waits for MSE (switch off, or the
 * system could not open it): the JB339 words, 「MSE 会在 1 个工作日内审核」.
 */
export function SignupDone({
  result,
  loginHref,
  footer,
}: {
  result: SignupSubmitted | null;
  loginHref: string;
  footer?: React.ReactNode;
}) {
  const t = useTranslations("jb339.signup");
  const opened = useTranslations("jb398.signup");
  if (result?.opened) {
    return (
      // Not 「MSE 审核后开通」 under 「账号已开通」: nobody reviews it (JB398 walk).
      <AuthCard title={opened("title")} subtitle={opened("subtitle")} footer={footer} notice={<PilotNotice />}>
        <div className="space-y-4" data-signup-done="opened">
          <div className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
            <div className="space-y-1">
              <p className="text-base font-medium text-foreground">{opened("body")}</p>
              {result.trial_ends_on && (
                <p className="text-sm text-muted-foreground">
                  {opened("trialUntil", { date: trialEndText(result.trial_ends_on) })}
                </p>
              )}
            </div>
          </div>
          <Button asChild className="w-full">
            <Link href={loginHref}>{opened("login")}</Link>
          </Button>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("done.title")} subtitle={t("subtitle")} footer={footer} notice={<PilotNotice />}>
      <div className="space-y-4" data-signup-done>
        <div className="flex gap-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
          <p className="text-base font-medium text-foreground">{t("done.body")}</p>
        </div>
        <Button asChild className="w-full">
          <Link href={loginHref}>{t("done.back")}</Link>
        </Button>
      </div>
    </AuthCard>
  );
}
