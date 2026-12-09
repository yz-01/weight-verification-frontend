"use client";

import { useForm } from "@tanstack/react-form";
import { ArrowLeft, CheckCircle2, Loader2, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { TextField, type BoundField } from "@/components/shared/form-fields";
import { requiredEmail } from "@/components/shared/form-shell";
import { TooManyTriesLine, tooManyText } from "@/components/shared/too-many-tries";
import { Button } from "@/components/ui/button";
import { useRetryCountdown } from "@/hooks/use-retry-countdown";
import { ApiError } from "@/interfaces/api";
import type { Portal } from "@/interfaces/auth";
import { portalLoginPath } from "@/lib/portal";
import { forgotPassword } from "@/services/auth.service";

export function ForgotPassword({ portal }: { portal?: Portal }) {
  const locale = useLocale();
  const t = useTranslations();
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // JB357 (客户 12-07 事项 10 第 8 点): 「尝试次数太多」 counts down to the next try.
  const countdown = useRetryCountdown();

  const form = useForm({
    defaultValues: { email: "" },
    onSubmit: async ({ value }) => {
      setFormError(null);
      // The service never rejects on an unknown address, and the response is
      // identical either way: a different answer for a missing account turns
      // this endpoint into a way to enumerate who is registered.
      try {
        await forgotPassword(
          value.email,
          {
            subject: t("email.reset.subject"),
            body: t("email.reset.body"),
            // 客户 12-09 事项 7: the mail's 「发出时间」 line in the same words.
            language: locale,
          },
          portal,
        );
        setSent(true);
      } catch (error) {
        if (countdown.startFrom(error)) return;
        setFormError(error instanceof ApiError && error.message ? error.message : t("common.unknownError"));
      }
    },
  });

  return (
    <AuthCard
      title={t("auth.forgot.title")}
      subtitle={t("auth.forgot.subtitle")}
      footer={
        <Link
          href={portalLoginPath(portal)}
          className="inline-flex min-h-11 items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("auth.forgot.backToLogin")}
        </Link>
      }
    >
      {sent ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success/8 px-3 py-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <p className="text-sm text-foreground">{t("auth.forgot.sent")}</p>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.Field
            name="email"
            validators={{
              onSubmit: requiredEmail(
                t("validation.required"),
                t("validation.email"),
              ),
            }}
          >
            {(field) => (
              <TextField
                field={field as unknown as BoundField}
                label={t("auth.login.email")}
                required
                type="email"
                autoComplete="email"
                placeholder={t("auth.login.emailPlaceholder")}
              />
            )}
          </form.Field>

          {formError && (
            <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive">
              {formError}
            </p>
          )}
          <TooManyTriesLine secondsLeft={countdown.secondsLeft} />

          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(isSubmitting) => (
              <Button
                type="submit"
                disabled={isSubmitting || countdown.secondsLeft > 0}
                disabledReason={
                  countdown.secondsLeft > 0 ? tooManyText(t, countdown.secondsLeft) : undefined
                }
                className="w-full"
              >
                {isSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {t("auth.forgot.submit")}
              </Button>
            )}
          </form.Subscribe>
        </form>
      )}
    </AuthCard>
  );
}
