"use client";

import { useForm } from "@tanstack/react-form";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { AuthCard } from "@/components/auth/auth-card";
import { PasswordField, type BoundField } from "@/components/shared/form-fields";
import { minLength, required } from "@/components/shared/form-shell";
import { TooManyTriesLine, tooManyText } from "@/components/shared/too-many-tries";
import { Button } from "@/components/ui/button";
import { useRetryCountdown } from "@/hooks/use-retry-countdown";
import { ApiError } from "@/interfaces/api";
import type { Portal } from "@/interfaces/auth";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-rule";
import { portalLoginPath } from "@/lib/portal";
import { resetPassword } from "@/services/auth.service";

/**
 * 重设密码, and the invitation's 设定密码 (the same link page).
 *
 * JB357 (客户 12-07 事项 10 第 8、9 点): the one password rule (at least 8,
 * an easy phrase is fine - one hint), an eye on both boxes, and a countdown
 * when the page is refused for too many tries.
 */
/** Refusals that say why the link no longer works (客户 12-09 事项 7). */
const LINK_REASONS = new Set([
  "reset_link_replaced",
  "reset_link_used",
  "reset_link_expired",
]);

/** What the page says when the server refuses the new password. */
export function resetRefusalText(
  error: ApiError,
  t: (key: string, values?: Record<string, string | number>) => string,
): string {
  const field = error.fieldError("new_password");
  if (field) return field;
  if (LINK_REASONS.has(error.code)) return t(`errors.api.${error.code}`, error.values ?? {});
  return t("auth.reset.invalidToken");
}

export function ResetPassword({ portal }: { portal?: Portal }) {
  const t = useTranslations();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const countdown = useRetryCountdown();

  const form = useForm({
    defaultValues: { new_password: "", confirm_password: "" },
    onSubmit: async ({ value }) => {
      setFormError(null);
      if (value.new_password !== value.confirm_password) {
        setFormError(t("validation.passwordMismatch"));
        return;
      }
      try {
        await resetPassword({ token, new_password: value.new_password, portal });
        setDone(true);
      } catch (error) {
        if (countdown.startFrom(error)) return;
        if (error instanceof ApiError) {
          // 客户 12-09 事项 7: say why the link stopped working - a newer
          // mail (with its time), already used, or expired.
          setFormError(resetRefusalText(error, t));
        }
      }
    },
  });

  const backToLogin = (
    <Link
      href={portalLoginPath(portal)}
      className="inline-flex min-h-11 items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="h-3.5 w-3.5" />
      {t("auth.forgot.backToLogin")}
    </Link>
  );

  // A link with no token cannot be redeemed, and the failure is the link's
  // rather than anything the user can fix by typing. Say so before the form.
  if (token === "") {
    return (
      <AuthCard
        title={t("auth.reset.title")}
        subtitle={t("auth.reset.subtitle")}
        footer={backToLogin}
      >
        <p className="text-sm text-destructive">{t("auth.reset.invalidToken")}</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("auth.reset.title")}
      subtitle={t("auth.reset.subtitle")}
      footer={backToLogin}
    >
      {done ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-success/25 bg-success/8 px-3 py-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
          <p className="text-sm text-foreground">{t("auth.reset.success")}</p>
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
            name="new_password"
            validators={{
              onSubmit: minLength(PASSWORD_MIN_LENGTH, t("errors.field.password_too_short")),
            }}
          >
            {(field) => (
              <PasswordField
                field={field as unknown as BoundField}
                label={t("auth.reset.newPassword")}
                required
                hint={t("jb357.password.hint")}
                autoComplete="new-password"
              />
            )}
          </form.Field>

          <form.Field
            name="confirm_password"
            validators={{ onSubmit: required(t("validation.required")) }}
          >
            {(field) => (
              <PasswordField
                field={field as unknown as BoundField}
                label={t("auth.reset.confirmPassword")}
                required
                autoComplete="new-password"
              />
            )}
          </form.Field>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/25 bg-destructive/8 px-3 py-2.5 text-sm text-destructive"
            >
              {formError}
            </div>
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
                  <KeyRound className="h-4 w-4" />
                )}
                {t("auth.reset.submit")}
              </Button>
            )}
          </form.Subscribe>
        </form>
      )}
    </AuthCard>
  );
}
