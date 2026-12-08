"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { KeyRound, Loader2, Mail, Save, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import {
  PasswordField,
  SelectField,
  TextField,
  type BoundField,
} from "@/components/shared/form-fields";
import { EmailChangeDialog } from "@/components/profile/email-change-dialog";
import { SignOffAssistantsSettings } from "@/components/profile/sign-off-assistants";
import { SignOffPinSettings } from "@/components/profile/sign-off-pin-settings";
import { AvatarUpload } from "@/components/shared/avatar-upload";
import { FormSection, minLength, required } from "@/components/shared/form-shell";
import { ListHeader, ReadField, TypeBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { LOCALES, LOCALE_LABELS, resolveLocale, type Locale } from "@/i18n/config";
import { ApiError } from "@/interfaces/api";
import { PASSWORD_MIN_LENGTH } from "@/lib/password-rule";
import { changePassword, updateProfile } from "@/services/auth.service";
import { useRoleLabel } from "@/lib/role-labels";

/**
 * The signed-in user's own account.
 *
 * Role, status and company are read-only here on purpose: a user must not be
 * able to promote themselves, and the backend's profile endpoint accepts none
 * of them regardless.
 */
export function Profile() {
  const t = useTranslations();
  const roleOf = useRoleLabel();
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [passwordError, setPasswordError] = useState<string | null>(null);
  // JB357 (客户 12-07 事项 10 第 5 点): 【更换登录邮箱】 - office accounts only;
  // a phone account signs in by link + PIN.
  const [changingEmail, setChangingEmail] = useState(false);

  const profileMutation = useMutation({
    mutationFn: (values: {
      full_name: string;
      phone: string;
      language: Locale;
      timezone: string;
    }) => updateProfile(values),
    onSuccess: async () => {
      await refresh();
      // The catalogue is resolved on the server from the locale cookie, so the
      // tree has to be re-rendered for a language change to take effect.
      router.refresh();
    },
  });

  const passwordMutation = useMutation({
    mutationFn: (values: { current_password: string; new_password: string }) =>
      changePassword(values),
  });

  const profileForm = useForm({
    defaultValues: {
      full_name: user?.full_name ?? "",
      phone: user?.phone ?? "",
      language: (user?.language ?? "en") as Locale,
      timezone: user?.timezone ?? "Asia/Kuala_Lumpur",
    },
    onSubmit: async ({ value }) => {
      await profileMutation.mutateAsync(value);
    },
  });

  const passwordForm = useForm({
    defaultValues: {
      current_password: "",
      new_password: "",
      confirm_password: "",
    },
    onSubmit: async ({ value, formApi }) => {
      setPasswordError(null);
      if (value.new_password !== value.confirm_password) {
        setPasswordError(t("validation.passwordMismatch"));
        return;
      }
      try {
        await passwordMutation.mutateAsync({
          current_password: value.current_password,
          new_password: value.new_password,
        });
        formApi.reset();
      } catch (error) {
        if (error instanceof ApiError) {
          setPasswordError(
            error.fieldError("current_password") ??
              error.fieldError("new_password") ??
              error.message,
          );
        }
      }
    },
  });

  if (user === null) return null;

  return (
    <div className="space-y-4">
      <ListHeader title={t("profile.title")} subtitle={user.email} />

      <div className="surface-panel rounded-xl">
        <div className="flex flex-wrap items-center gap-3 p-4 sm:px-6 sm:py-5">
          <h3 className="panel-title min-w-0 break-words">
            {user.full_name}
          </h3>
          {user.role_name && <TypeBadge label={roleOf(null, user.role_name)} />}
          <Button
            type="submit"
            form="profile-form"
            disabled={profileMutation.isPending}
            className="ml-auto"
          >
            {profileMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Save className="size-4" />
            )}
            {t("common.save")}
          </Button>
        </div>

        <form
          id="profile-form"
          className="divide-y border-t border-panel-border"
          onSubmit={(event) => {
            event.preventDefault();
            void profileForm.handleSubmit();
          }}
        >
          <FormSection id="profile-identity" title={t("profile.section.identity")}>
            <AvatarUpload className="pb-2" />
            <profileForm.Field
              name="full_name"
              validators={{ onSubmit: required(t("validation.required")) }}
            >
              {(field) => (
                <TextField
                  field={field as unknown as BoundField}
                  label={t("users.field.fullName")}
                  required
                />
              )}
            </profileForm.Field>

            <profileForm.Field name="phone">
              {(field) => (
                <TextField
                  field={field as unknown as BoundField}
                  label={t("users.field.phone")}
                  optional
                  type="tel"
                  disabled={user.is_field_staff}
                />
              )}
            </profileForm.Field>

            <ReadField
              label={t("users.field.email")}
              value={
                <span className="flex flex-wrap items-center gap-2">
                  <span className="[overflow-wrap:anywhere]">{user.email}</span>
                  {!user.is_field_staff && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-email-change-open
                      onClick={() => setChangingEmail(true)}
                    >
                      <Mail className="size-4" />
                      {t("jb357.emailChange.button")}
                    </Button>
                  )}
                </span>
              }
            />
            <ReadField
              label={t("users.field.role")}
              value={roleOf(null, user.role_name)}
            />
            {user.company_name && (
              <ReadField
                label={t("users.field.company")}
                value={user.company_name}
                className="md:col-span-2"
              />
            )}
          </FormSection>

          <FormSection id="profile-preferences" title={t("profile.section.preferences")}>
            <profileForm.Field name="language">
              {(field) => (
                <SelectField
                  field={field as unknown as BoundField}
                  label={t("users.field.language")}
                  options={LOCALES.map((locale) => ({
                    value: locale,
                    label: LOCALE_LABELS[resolveLocale(locale)],
                  }))}
                />
              )}
            </profileForm.Field>

            <profileForm.Field name="timezone">
              {(field) => (
                <TextField
                  field={field as unknown as BoundField}
                  label={t("users.field.timezone")}
                />
              )}
            </profileForm.Field>
          </FormSection>
        </form>
      </div>

      {!user.is_field_staff && (
        <div className="surface-panel rounded-xl">
          <div className="flex flex-wrap items-center gap-3 p-4 sm:px-6 sm:py-5">
            <h3 className="panel-title">
              {t("auth.changePassword.title")}
            </h3>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  passwordForm.reset();
                  setPasswordError(null);
                }}
              >
                <X className="size-4" />
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                form="password-form"
                disabled={passwordMutation.isPending}
              >
                {passwordMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <KeyRound className="size-4" />
                )}
                {t("auth.changePassword.submit")}
              </Button>
            </div>
          </div>

          <form
            id="password-form"
            className="border-t border-panel-border"
            onSubmit={(event) => {
              event.preventDefault();
              void passwordForm.handleSubmit();
            }}
          >
            <FormSection id="profile-security" title={t("profile.section.security")}>
            <passwordForm.Field
              name="current_password"
              validators={{ onSubmit: required(t("validation.required")) }}
            >
              {(field) => (
                <PasswordField
                  field={field as unknown as BoundField}
                  label={t("auth.changePassword.current")}
                  required
                  autoComplete="current-password"
                  className="md:col-span-2"
                />
              )}
            </passwordForm.Field>

            <passwordForm.Field
              name="new_password"
              validators={{
                // JB357 (事项 10 第 9 点): at least 8, a phrase is fine.
                onSubmit: minLength(PASSWORD_MIN_LENGTH, t("errors.field.password_too_short")),
              }}
            >
              {(field) => (
                <PasswordField
                  field={field as unknown as BoundField}
                  label={t("auth.changePassword.new")}
                  required
                  hint={t("jb357.password.hint")}
                  autoComplete="new-password"
                />
              )}
            </passwordForm.Field>

            <passwordForm.Field
              name="confirm_password"
              validators={{ onSubmit: required(t("validation.required")) }}
            >
              {(field) => (
                <PasswordField
                  field={field as unknown as BoundField}
                  label={t("auth.changePassword.confirm")}
                  required
                  autoComplete="new-password"
                />
              )}
            </passwordForm.Field>

            {passwordError && (
              <p className="text-sm font-medium text-destructive md:col-span-2">
                {passwordError}
              </p>
            )}
            </FormSection>
          </form>
        </div>
      )}

      {/* 我的签核密码 (I29): office accounts only - the phone never asks. */}
      {!user.is_field_staff && <SignOffPinSettings />}
      {/* 助理副密码 (JB56): up to two assistants, each with their own PIN. */}
      {!user.is_field_staff && <SignOffAssistantsSettings />}
      {!user.is_field_staff && (
        <EmailChangeDialog open={changingEmail} onClose={() => setChangingEmail(false)} />
      )}
    </div>
  );
}
