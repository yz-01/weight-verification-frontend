"use client";

import { Loader2, MailCheck, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { FieldWrapper } from "@/components/shared/page-primitives";
import { PasswordInput } from "@/components/shared/password-input";
import { TooManyTriesLine, tooManyText } from "@/components/shared/too-many-tries";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useRetryCountdown } from "@/hooks/use-retry-countdown";
import { ApiError } from "@/interfaces/api";
import { confirmEmailChange, startEmailChange, type EmailChangeSent } from "@/services/auth.service";

/** A new code at most once a minute (the server's rule; the button waits too). */
export const EMAIL_CHANGE_RESEND_SECONDS = 60;

/**
 * 个人资料 【更换登录邮箱】 (JB357, 客户 12-07 事项 10 第 5 点 「请完善客户自行更换
 * 邮箱及验证流程，确保原有公司、项目、权限及历史资料不受影响，无须通过 MSE 管理员修改」).
 *
 * Two steps: the new e-mail and the current password → a 6-digit code to the
 * new e-mail → the code. The same account keeps its company, projects,
 * role and history; the page stays signed in; the old e-mail is told.
 */
export function EmailChangeDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useTranslations("jb357.emailChange");
  const root = useTranslations();
  const { refresh } = useAuth();
  const countdown = useRetryCountdown();
  const [step, setStep] = useState<"start" | "code">("start");
  const [newEmail, setNewEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<EmailChangeSent | null>(null);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (step !== "code") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  function reset() {
    setStep("start");
    setNewEmail("");
    setPassword("");
    setCode("");
    setSent(null);
    setError(null);
    setFieldErrors({});
    countdown.clear();
  }

  function close() {
    if (busy) return;
    reset();
    onClose();
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await action();
    } catch (caught) {
      if (countdown.startFrom(caught)) return;
      if (caught instanceof ApiError) {
        const errors = caught.errors ?? {};
        setFieldErrors(errors);
        // A refusal about one box is said under it; anything else on top.
        if (!errors.new_email && !errors.password && !errors.code) setError(caught.message);
      } else {
        setError(root("common.unknownError"));
      }
    } finally {
      setBusy(false);
    }
  }

  const send = () =>
    run(async () => {
      const answer = await startEmailChange({ new_email: newEmail.trim(), password });
      setSent(answer);
      setSentAt(Date.now());
      setNow(Date.now());
      setCode("");
      setStep("code");
    });

  const confirmCode = () =>
    run(async () => {
      const answer = await confirmEmailChange(code.trim());
      await refresh();
      toast.success(t("done", { email: answer.email }), { duration: 8000 });
      reset();
      onClose();
    });

  const resendIn = Math.max(0, Math.ceil(EMAIL_CHANGE_RESEND_SECONDS - (now - sentAt) / 1000));
  const waiting = countdown.secondsLeft > 0;
  const waitReason = waiting ? tooManyText(root, countdown.secondsLeft) : undefined;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent className="sm:max-w-md" data-email-change>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("help")}</DialogDescription>
        </DialogHeader>

        {step === "start" ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void send();
            }}
          >
            <FieldWrapper label={t("newEmail")} required error={fieldErrors.new_email}>
              <Input
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                autoComplete="email"
                autoFocus
              />
            </FieldWrapper>
            <FieldWrapper label={t("password")} required error={fieldErrors.password}>
              <PasswordInput
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
              />
            </FieldWrapper>
            <p className="text-sm text-muted-foreground">{t("note")}</p>
            {error && <ErrorLine text={error} />}
            <TooManyTriesLine secondsLeft={countdown.secondsLeft} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                {root("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={busy || waiting}
                disabledReason={waitReason}
                requires={[
                  [newEmail.trim(), t("newEmail")],
                  [password, t("password")],
                ]}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <MailCheck className="size-4" />}
                {t("send")}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              void confirmCode();
            }}
          >
            {sent && (
              <p className="rounded-lg border border-panel-border bg-muted/30 px-3 py-2.5 text-sm" data-email-change-sent>
                {t("codeSent", { email: sent.sent_to, minutes: sent.minutes })}
              </p>
            )}
            <FieldWrapper label={t("code")} required error={fieldErrors.code}>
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy || resendIn > 0 || waiting}
                disabledReason={
                  waiting ? waitReason : resendIn > 0 ? root("jb339.signup.resendIn", { seconds: resendIn }) : undefined
                }
                showReason
                onClick={() => void send()}
              >
                <RefreshCw className="size-4" />
                {resendIn > 0 ? root("jb339.signup.resendIn", { seconds: resendIn }) : t("resend")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => { setStep("start"); setError(null); setFieldErrors({}); }}>
                {t("back")}
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                {root("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={busy || waiting}
                disabledReason={waitReason}
                requires={[[code.length === 6, t("code")]]}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {t("confirm")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
      {text}
    </p>
  );
}
