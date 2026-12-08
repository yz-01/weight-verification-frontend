"use client";

import { useForm } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Save, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useFinishForm } from "@/components/shared/dialog-navigation";
import {
  SelectField,
  TextField,
  type BoundField,
} from "@/components/shared/form-fields";
import {
  FormSection,
  FormShell,
  applyServerErrors,
  required,
  requiredEmail,
} from "@/components/shared/form-shell";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { useSignOffFallback } from "@/components/shared/sign-off-fallback";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import { inviteEmailCopy } from "@/lib/invite-email";
import { roleName } from "@/lib/role-labels";
import { ApiError } from "@/interfaces/api";
import type { Role, UserDetail, UserPayload } from "@/interfaces/auth";
import { saveRefusalLine } from "@/lib/save-refusal";
import { SIGN_OFF_CANCELLED, isSignOffCancelled } from "@/lib/sign-off";
import { toastSuccess } from "@/services/api-client";
import { createUser, getRoles, updateUser } from "@/services/users.service";

/**
 * The user form, shared by invite and edit.
 *
 * No password field, on either path. A new user is created in the INVITED
 * state with no usable password and finishes onboarding through the link they
 * are emailed, so a plaintext password never passes through an administrator's
 * hands and cannot be reused or shared.
 */
/** A driver role by what it can do, not by what it is called.

 * Mirrors `UserWriteSerializer._is_driver_role`: role codes belong to the
 * tenant and can be renamed, so the rule reads the permissions instead. A
 * driver submits its own trips and cannot see the whole yard's.
 */
function isDriverRole(role: Role): boolean {
  const permissions = new Set(role.permissions);
  return permissions.has("task.submit") && !permissions.has("task.view_all");
}

/** The phone's roles: made from 现场人员管理's link, never here (JB104 F7). */
const PHONE_ROLE_CODES = ["site_staff", "gate_guard", "equipment_operator"];

function isPhoneRole(role: Role): boolean {
  return role.kind === "phone" || PHONE_ROLE_CODES.includes(role.code);
}

/**
 * 邀请用户's hidden 「总部」 / 「项目」 starting points (JB242): no role to pick.
 * 编辑用户 shows the one the person holds, and only that one.
 */
export const INVITE_START_ROLE_CODES = ["invite_head_office", "invite_project"];

/**
 * The roles the 角色 field offers. A new person: never a phone role (every
 * one, not only 工地人员 - JB219 sibling: 设备操作人员 and 门岗保安 were offered
 * and then refused) and never the driver's. Editing: an office account is
 * offered office roles only, as 新增用户 (walk 11-18 FAIL 4: 门岗保安 was
 * offered and refused in English); the role it holds stays in the list. A
 * phone account (``phone``) keeps every role, as before.
 */
export function invitableRoles(
  roles: Role[],
  isEdit: boolean,
  editing?: { phone: boolean; role?: string | null },
): Role[] {
  return roles.filter((role) => {
    if (INVITE_START_ROLE_CODES.includes(role.code)) return isEdit && role.id === editing?.role;
    if (!isEdit) return !isPhoneRole(role) && !isDriverRole(role);
    if (!isPhoneRole(role) || editing?.phone) return true;
    return editing !== undefined && role.id === editing.role;
  });
}

/**
 * The 角色 field's options (JB219 audit F1, 「A组及B组权限由公司管理员自行勾选及
 * 分配」): a role the editor may not give - 公司管理员 unless he is one, or a
 * role with A / B he does not hold himself - is shown greyed, its name
 * followed by ``notYours``, rather than offered and then refused. The role
 * the person already holds (``keep``) is theirs: keeping it gives nothing.
 */
export function roleChoices(
  roles: Role[],
  name: (role: Role) => string,
  notYours: string,
  keep?: string | null,
): { value: string; label: string; disabled?: boolean }[] {
  return roles.map((role) =>
    role.can_give === false && role.id !== keep
      ? { value: role.id, label: `${name(role)} ${notYours}`, disabled: true }
      : { value: role.id, label: name(role) },
  );
}

/** Whether a builder has made no role of its own yet - 公司管理员 alone (JB219). */
export function hasNoOwnRoles(roles: Role[]): boolean {
  const builder = roles.some((role) => role.kind === "head_office" || role.kind === "project");
  return (
    builder &&
    !roles.some((role) => !role.is_system && (role.kind === "head_office" || role.kind === "project"))
  );
}

/**
 * The dialog's one 「保存」: the user's fields first, then whatever the panel
 * below them holds (the 权限开关), then close. ``false`` - and the dialog
 * stays open - when the second part did not save; the first part did. A
 * sentence instead of ``false`` says why (walk 11-18: said beside 「保存」).
 */
export async function saveUserThenAfter({
  saveUser,
  saveAfter,
  finish,
}: {
  saveUser: () => Promise<unknown>;
  saveAfter?: () => Promise<boolean | string>;
  finish: () => void;
}): Promise<boolean | string> {
  await saveUser();
  if (saveAfter) {
    const after = await saveAfter();
    if (after !== true) return after;
  }
  finish();
  return true;
}

export function CreateUser({
  user,
  after,
  saveAfter,
}: {
  user?: UserDetail;
  /**
   * Shown after the fields, inside the same dialog (the 权限开关 when editing).
   * A function is given the 角色 chosen on the form, so the panel can follow it
   * before 保存 (JB126).
   */
  after?: React.ReactNode | ((role: string) => React.ReactNode);
  /**
   * Saves the ``after`` panel once the fields have saved (the 权限开关's
   * changes). ``false`` - or the sentence that says why - keeps the dialog
   * open; the panel says it too.
   */
  saveAfter?: () => Promise<boolean | string>;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const finish = useFinishForm();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user: me } = useAuth();
  const isEdit = user !== undefined;
  const [formError, setFormError] = useState<string | null>(null);
  // JB379 / JB380 (客户 12-07 事项32, 33 「不要混在后台用户账号管理中」): JB295's
  // 「所属公司」 is 「人员所属雇主」 in 现场人员管理 now, not on this page. A value
  // already stored is kept (this page never sends it).

  // Platform staff manage a named tenant's users; a tenant admin manages their
  // own. Either way the roles offered must come from the same company as the
  // user, or the backend rejects the pairing.
  //
  // The tenant comes from `?company=` when a platform admin adds a user from a
  // company's page — without it, platform staff can only ever create more
  // platform staff, and a tenant's first user could never be made. A tenant
  // admin has their own company and ignores the parameter.
  const companyFromUrl = searchParams.get("company") ?? undefined;
  const companyId = user?.company ?? me?.company ?? companyFromUrl ?? undefined;
  const companyReturnHref =
    !isEdit && me?.portal === "MSE_ADMIN" && companyFromUrl
      ? `/companies/${companyFromUrl}`
      : undefined;
  const userListHref =
    me?.portal === "MSE_ADMIN" ? "/users/admin/management" : "/users";

  const rolesQuery = useQuery({
    queryKey: ["roles", "options", companyId ?? "platform", isEdit ? "edit" : "new"],
    queryFn: () =>
      getRoles({
        page_size: 100,
        ...(companyId ? { company: companyId } : {}),
        // JB242: the hidden 「总部」 / 「项目」 a person was invited on, named.
        ...(isEdit ? { with_start: "1" } : {}),
      }),
  });
  const roles = rolesQuery.data;

  const mutation = useMutation({
    mutationFn: ({ values, pin }: { values: UserPayload; pin?: string }) =>
      isEdit
        ? updateUser(user.id, values, { quiet: Boolean(saveAfter), signOffPin: pin })
        : createUser(
            { ...values, ...(companyId ? { company: companyId } : {}) },
            inviteEmailCopy(t, locale),
            { signOffPin: pin },
          ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
  // JB357-3 (客户 12-07 事项10 第 3 点, 11-30 事项 10): 【新增用户】 always gets
  // the PIN window. The shared dialog answers the refusal; one that still
  // reaches the page is answered by the page's own window, and the same
  // request goes again with the PIN - never only a red line.
  const signOff = useSignOffFallback();
  const send = async (values: UserPayload) => {
    let pin: string | undefined;
    for (;;) {
      try {
        return await mutation.mutateAsync({ values, pin });
      } catch (error) {
        const asked = signOff.ask(error);
        if (asked === undefined) throw error;
        const typed = await asked;
        if (typed === null) throw new ApiError("", 403, {}, SIGN_OFF_CANCELLED);
        pin = typed;
      }
    }
  };
  const [savingAfter, setSavingAfter] = useState(false);

  const form = useForm({
    defaultValues: {
      email: user?.email ?? "",
      full_name: user?.full_name ?? "",
      phone: user?.phone ?? "",
      role: user?.role ?? "",
      language: user?.language ?? me?.company_preferences?.language ?? "en",
      timezone:
        user?.timezone ??
        me?.company_preferences?.timezone ??
        "Asia/Kuala_Lumpur",
    },
    onSubmit: async ({ value }) => {
      setFormError(null);
      // The fields go every time, changed or not: the PATCH of unchanged
      // values is harmless, and a dialog where only the switches changed
      // must still save them.
      try {
        const saved = await saveUserThenAfter({
          saveUser: () =>
            send({
              ...value,
              role: value.role || null,
            } as UserPayload),
          saveAfter: saveAfter
            ? async () => {
                setSavingAfter(true);
                try {
                  return await saveAfter();
                } finally {
                  setSavingAfter(false);
                }
              }
            : undefined,
          finish: () => {
            // The one toast for the fields and the switches together.
            if (isEdit && saveAfter) toastSuccess("users.toast.updated");
            finish(companyReturnHref ?? userListHref);
          },
        });
        // The details saved, the 权限开关 did not: said beside 「保存」 too,
        // with the reason (walk 11-18) - the panel's own line is far below.
        if (saved !== true) {
          setFormError(
            typeof saved === "string" && saved
              ? t("users.switches.partSavedWhy", { reason: saved })
              : t("users.switches.partSaved"),
          );
        }
      } catch (error) {
        // The PIN window closed: nothing saved, nothing to say.
        if (isSignOffCancelled(error)) return;
        if (error instanceof ApiError && error.isValidation && Object.keys(error.errors).length > 0) {
          const leftover = applyServerErrors(
            error.errors,
            form as unknown as Parameters<typeof applyServerErrors>[1],
          );
          if (leftover.length > 0) setFormError(leftover[0]);
        } else {
          // A refusal of the role (「你自己没有这项权限…」, 「只有公司管理员可以…」)
          // or a server fault, in the window beside 「保存」 (walk 11-18): it
          // was a toast only, unseen behind the dialog.
          setFormError(saveRefusalLine(error, t("common.saveFailed")));
        }
      }
    },
  });

  // Field staff and drivers are both created on their own screens, where the
  // login is made together with the record it needs — the field login link
  // screen, and Drivers, which also requires the lorry. The server refuses
  // both here, so neither is offered: a role that can only ever come back as
  // an error is not a choice.
  const roleOptions = roleChoices(
    roles
      ? invitableRoles(
          roles.results,
          isEdit,
          user ? { phone: Boolean(user.is_field_staff || user.mobile_access_only), role: user.role } : undefined,
        )
      : [],
    (role) => roleName(role, t),
    t("users.field.roleNotYours"),
    user?.role,
  );
  // JB219 audit F1: a role the editor may not give is greyed, with the reason
  // under the field; a 公司管理员's own role only a 公司管理员 changes.
  const anyNotYours = roleOptions.some((option) => option.disabled);
  const currentRole = roles?.results.find((role) => role.id === user?.role);
  const adminAccount = isEdit && currentRole?.code === "company_admin" && currentRole.can_give === false;
  // JB219 (客户 11-18 事项 4): a builder starts with 公司管理员 alone and makes
  // its own roles. A new person needs one chosen - left blank, the company's
  // default is the phone's 工地人员, which an email invitation cannot be - and
  // with only 公司管理员 to choose, the form says how to make a smaller one.
  const builder = (roles?.results ?? []).some(
    (role) => role.kind === "head_office" || role.kind === "project",
  );
  const noOwnRoles = hasNoOwnRoles(roles?.results ?? []);
  const roleRequired = builder && !isEdit;

  return (
    <>
    {/* JB357-3: the page's own PIN window - opened only when the shared
        dialog did not answer the refusal. */}
    {signOff.window}
    <FormShell
      backHref={companyReturnHref ?? userListHref}
      backLabel={
        companyReturnHref ? t("companies.viewTitle") : t("users.title")
      }
      title={isEdit ? t("users.editTitle") : t("users.createTitle")}
      isSubmitting={mutation.isPending || savingAfter}
      submitLabel={isEdit ? t("common.save") : t("users.new")}
      submitIcon={isEdit ? Save : UserPlus}
      onSubmit={() => void form.handleSubmit()}
      // In the dialog's footer, beside 「保存」: it never scrolls away.
      footerError={formError}
      after={
        typeof after === "function" ? (
          <form.Subscribe selector={(state) => state.values.role}>
            {(role) => after(role)}
          </form.Subscribe>
        ) : (
          after
        )
      }
    >
      <FormSection title={t("users.section.identity")}>
        <form.Field
          name="full_name"
          validators={{ onSubmit: required(t("validation.required")) }}
        >
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("users.field.fullName")}
              size="lg"
              required
            />
          )}
        </form.Field>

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
              label={t("users.field.email")}
              size="lg"
              required
              type="email"
              autoComplete="off"
            />
          )}
        </form.Field>

        <form.Field name="phone">
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("users.field.phone")}
              optional
              type="tel"
              disabled={user?.is_field_staff}
            />
          )}
        </form.Field>
      </FormSection>

      <FormSection title={t("users.section.access")}>
        <form.Field
          name="role"
          validators={{
            onSubmit: ({ value }) =>
              roleRequired && !value ? t("users.field.roleRequired") : undefined,
          }}
        >
          {(field) => (
            <div className="space-y-1 md:col-span-2">
              <SelectField
                field={field as unknown as BoundField}
                label={t("users.field.role")}
                size="lg"
                required={roleRequired}
                options={roleOptions}
                disabled={adminAccount}
                // JB208-12 (Lucas 11-16 audit): an MSE account saved with no
                // role signs in to a dashboard that shows nothing.
                hint={
                  adminAccount
                    ? t("users.field.adminRoleFixed")
                    : me?.portal === "MSE_ADMIN" && !companyId
                      ? t("users.field.roleHint")
                      : undefined
                }
              />
              {anyNotYours && !adminAccount && (
                <p className="text-sm leading-6 text-muted-foreground" data-roles-not-yours>
                  {t("users.field.rolesNotYours")}
                </p>
              )}
              <QueryFailedNote query={rolesQuery} what={t("users.what.roles")} />
              {noOwnRoles && (
                <p role="note" data-no-own-roles className="text-sm leading-6 text-muted-foreground">
                  {t("users.field.noOwnRoles")}{" "}
                  {me?.portal === "MSE_TRACE" ? (
                    <Link href="/roles" className="font-medium text-primary underline-offset-4 hover:underline">
                      {t("users.field.noOwnRolesLink")}
                    </Link>
                  ) : null}
                </p>
              )}
            </div>
          )}
        </form.Field>

        {!isEdit && (
          <div className="flex items-start gap-2 rounded-lg border border-info/25 bg-info/8 p-3 md:col-span-2">
            <Info className="mt-0.5 size-4 shrink-0 text-info" />
            <p className="text-sm text-foreground">{t("users.invite.hint")}</p>
          </div>
        )}
      </FormSection>

      <FormSection title={t("users.section.preferences")}>
        <form.Field name="language">
          {(field) => (
            <SelectField
              field={field as unknown as BoundField}
              label={t("users.field.language")}
              size="md"
              options={LOCALES.map((locale) => ({
                value: locale,
                label: LOCALE_LABELS[locale],
              }))}
            />
          )}
        </form.Field>

        <form.Field name="timezone">
          {(field) => (
            <TextField
              field={field as unknown as BoundField}
              label={t("users.field.timezone")}
              size="md"
            />
          )}
        </form.Field>
      </FormSection>
    </FormShell>
    </>
  );
}
