"use client";

import { CheckCircle2, Loader2, MailCheck, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { resolveLocale } from "@/i18n/config";
import { ApiError } from "@/interfaces/api";
import { portalPaths } from "@/lib/portal";
import {
  resendSignupCode,
  startSignup,
  submitSignup,
  verifySignupCode,
  type SignupForm,
  type SignupSent,
} from "@/services/signup.service";

/** The same floor the reset-password page asks for (the server checks the rest). */
export const SIGNUP_PASSWORD_MIN = 10;

type Step = "form" | "code" | "password" | "done";

const EMPTY: Omit<SignupForm, "language" | "agree_terms" | "project_count" | "staff_count"> & {
  project_count: string;
  staff_count: string;
} = {
  company_name: "",
  registration_no: "",
  contact_name: "",
  designation: "",
  phone: "",
  email: "",
  address: "",
  state: "",
  project_count: "",
  staff_count: "",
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

/**
 * 自助注册 (JB339, 客户 12-03 事项 17 「让客户通过网页自行注册」; Lucas 12-04
 * 「做B」「注册和登录方面继续维持邮箱然后发送验证码，不要手机」).
 *
 * Three steps on one page: the company's details (a code is mailed), the
 * 6-digit code, the password. Then 「已提交，MSE 会在 1 个工作日内审核」 - no
 * account works until MSE approves it. The page never says whether an e-mail
 * is already registered: that is said in the e-mail itself.
 */
export function Signup() {
  const t = useTranslations("jb339.signup");
  const root = useTranslations();
  const locale = resolveLocale(useLocale());
  const paths = portalPaths("MSE_TRACE");

  const [step, setStep] = useState<Step>("form");
  const [form, setForm] = useState(EMPTY);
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

  // The 「重新发送」 countdown.
  useEffect(() => {
    if (step !== "code") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  function fail(caught: unknown) {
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
        project_count: optionalCount(form.project_count),
        staff_count: optionalCount(form.staff_count),
        agree_terms: agreed,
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
      await submitSignup({ application: sent.application, token }, password);
      setStep("done");
    });

  const waitSeconds = sent ? secondsUntilResend(sentAt, sent.resend_after, now) : 0;
  const stepNumber = step === "form" ? 1 : step === "code" ? 2 : 3;
  const passwordShort = password !== "" && password.length < SIGNUP_PASSWORD_MIN;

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
    return (
      <AuthCard title={t("done.title")} subtitle={t("subtitle")} footer={footer}>
        <div className="space-y-4" data-signup-done>
          <div className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
            <p className="text-base font-medium text-foreground">{t("done.body")}</p>
          </div>
          <Button asChild className="w-full">
            <Link href={paths.login}>{t("done.back")}</Link>
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("title")} subtitle={t("subtitle")} footer={footer}>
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
          <FieldWrapper label={t("field.registrationNo")} optional={root("common.optional")} error={fieldErrors.registration_no}>
            <Input value={form.registration_no} onChange={set("registration_no")} />
          </FieldWrapper>
          <FieldWrapper label={t("field.contactName")} required error={fieldErrors.contact_name}>
            <Input value={form.contact_name} onChange={set("contact_name")} autoComplete="name" />
          </FieldWrapper>
          <FieldWrapper label={t("field.designation")} optional={root("common.optional")}>
            <Input value={form.designation} onChange={set("designation")} autoComplete="organization-title" />
          </FieldWrapper>
          <FieldWrapper label={t("field.phone")} required hint={t("field.phoneHint")} error={fieldErrors.phone}>
            <Input type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" />
          </FieldWrapper>
          <FieldWrapper label={t("field.email")} required hint={t("field.emailHint")} error={fieldErrors.email}>
            <Input type="email" value={form.email} onChange={set("email")} autoComplete="email" />
          </FieldWrapper>
          <FieldWrapper label={t("field.address")} optional={root("common.optional")}>
            <Input value={form.address} onChange={set("address")} autoComplete="street-address" />
          </FieldWrapper>
          <FieldWrapper label={t("field.state")} optional={root("common.optional")}>
            <Input value={form.state} onChange={set("state")} placeholder={t("field.statePlaceholder")} />
          </FieldWrapper>
          <div className="grid grid-cols-2 gap-3">
            <FieldWrapper label={t("field.projectCount")} optional={root("common.optional")} error={fieldErrors.project_count}>
              <Input type="number" min={0} inputMode="numeric" value={form.project_count} onChange={set("project_count")} />
            </FieldWrapper>
            <FieldWrapper label={t("field.staffCount")} optional={root("common.optional")} error={fieldErrors.staff_count}>
              <Input type="number" min={0} inputMode="numeric" value={form.staff_count} onChange={set("staff_count")} />
            </FieldWrapper>
          </div>
          <FieldWrapper label={t("field.agreeLabel")} required error={fieldErrors.agree_terms}>
            <label className="flex min-h-10 items-start gap-2 text-sm">
              <Checkbox checked={agreed} onCheckedChange={(value) => setAgreed(value === true)} className="mt-0.5" />
              <span>
                {t("field.agree")}{" "}
                <Link href="/trace/terms" target="_blank" className="font-medium text-primary underline-offset-2 hover:underline">
                  {t("field.terms")}
                </Link>
              </span>
            </label>
          </FieldWrapper>
          {error && <ErrorLine text={error} />}
          <Button
            type="submit"
            className="w-full"
            disabled={busy}
            requires={[
              [form.company_name.trim(), t("field.companyName")],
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
          <p className="rounded-lg border border-panel-border bg-muted/30 px-3 py-2.5 text-sm" data-signup-sent>
            {t("codeSent", { email: sent.sent_to, minutes: sent.minutes })}
          </p>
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
          <Button
            type="submit"
            className="w-full"
            disabled={busy}
            requires={[[code.length === 6, t("field.code")]]}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : null}
            {t("next")}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy || waitSeconds > 0}
              disabledReason={waitSeconds > 0 ? t("resendIn", { seconds: waitSeconds }) : undefined}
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
            hint={t("field.passwordHint", { min: SIGNUP_PASSWORD_MIN })}
            error={passwordShort ? root("validation.passwordTooShort") : fieldErrors.password}
          >
            <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" autoFocus />
          </FieldWrapper>
          <FieldWrapper label={t("field.confirmPassword")} required error={fieldErrors.confirm}>
            <Input type="password" value={confirm} onChange={(event) => setConfirm(event.target.value)} autoComplete="new-password" />
          </FieldWrapper>
          {error && <ErrorLine text={error} />}
          <Button
            type="submit"
            className="w-full"
            disabled={busy || passwordShort}
            disabledReason={passwordShort ? root("validation.passwordTooShort") : undefined}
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

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
      {text}
    </p>
  );
}
