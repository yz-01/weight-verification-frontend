"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { PlatformReasonLine } from "@/components/platform-access/closed";
import { MseAddedBadge } from "@/components/platform-access/mse-access-section";
import {
  FormSection,
  FormSkeleton,
  LoadErrorCard,
} from "@/components/shared/form-shell";
import {
  DetailHeader,
  QueryFailedNote,
  ReadField,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { memberStateOf } from "@/components/users/invite-user";
import { SwitchSections } from "@/components/users/permission-switches";
import { LOCALE_LABELS, resolveLocale } from "@/i18n/config";
import type { PermissionSwitchState, UserDetail, UserStatus } from "@/interfaces/auth";
import { getPermissionCatalogue } from "@/services/auth.service";
import { resetUserSignOffPin } from "@/services/sign-off.service";
import { getPermissionSwitches, getUser } from "@/services/users.service";
import { useDateFormat } from "@/lib/dates";
import { accountWritesClosed } from "@/lib/platform-access";
import { useRoleLabel } from "@/lib/role-labels";
import { isPlaceholderEmail } from "@/lib/team-contact";

const STATUS_TONE: Record<UserStatus, "positive" | "warning" | "danger"> = {
  ACTIVE: "positive",
  INVITED: "warning",
  SUSPENDED: "danger",
  REMOVED: "danger",
};

export function ViewUser({ id }: { id: string }) {
  const t = useTranslations();
  const roleOf = useRoleLabel();
  const df = useDateFormat();
  const { can, user: me } = useAuth();

  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: ["users", "detail", id],
    queryFn: () => getUser(id),
  });

  if (isLoading) return <FormSkeleton sections={3} />;
  if (isLoadingError || !data) {
    return <LoadErrorCard backHref="/users" backLabel={t("users.title")} />;
  }

  // JB220 (客户 11-18): a customer's account waits for its 「允许 MSE 管理账号」.
  const accountsReason = accountWritesClosed(me, data) ? t("mseAccess.reason.accounts") : undefined;
  // JB359 (客户 12-07 事项12): a builder's own back-office person is shown in
  // 新增用户's blocks, read only - the same blocks 编辑用户 edits.
  const asMember = me?.portal === "MSE_TRACE" && Boolean(data.permission_switches?.switchable);

  return (
    <div className="space-y-4">
      <DetailHeader
        backHref="/users"
        backLabel={t("users.title")}
        action={
          // A deleted account is kept for its records only (JB164).
          can("user.update") && data.status !== "REMOVED" ? accountsReason ? (
            <Button size="sm" disabled disabledReason={accountsReason} showReason>
              <Pencil className="h-4 w-4" />
              {t("common.edit")}
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link href={`/users/${data.id}/edit`}>
                <Pencil className="h-4 w-4" />
                {t("common.edit")}
              </Link>
            </Button>
          ) : undefined
        }
      />
      <PlatformReasonLine text={accountsReason} />

      <div className="surface-panel rounded-xl">
        <div className="flex flex-wrap items-center gap-3 px-6 py-5">
          <h2 className="text-base font-semibold text-foreground">
            {data.full_name}
          </h2>
          {data.role_name && <TypeBadge label={roleOf(data.role_code, data.role_name)} />}
          {/* JB220: the customer lands here from 「MSE 加的账号」 to stop it. */}
          <MseAddedBadge kind={data.mse_added} />
          <StatusBadge
            label={t(`users.status.${data.status}`)}
            tone={STATUS_TONE[data.status]}
          />
        </div>

        <div className="divide-y border-t">
          {asMember ? <MemberBlocks user={data} /> : <>
          <FormSection title={t("users.section.identity")}>
            {/* A phone account's email is an internal placeholder (JB164). */}
            {!isPlaceholderEmail(data.email) && <ReadField label={t("users.field.email")} value={data.email} />}
            <ReadField label={t("users.field.phone")} value={data.phone} />
            {data.company_name && (
              <ReadField
                label={t("users.field.company")}
                value={data.company_name}
                className="md:col-span-2"
              />
            )}
          </FormSection>

          <FormSection title={t("users.section.preferences")}>
            <ReadField
              label={t("users.field.language")}
              value={LOCALE_LABELS[resolveLocale(data.language)]}
            />
            <ReadField
              label={t("users.field.timezone")}
              value={data.timezone.replace("_", " ")}
            />
          </FormSection>

          {data.projects && <UserProjectsSection projects={data.projects} />}
          </>}

          {data.sign_off_pin && !data.sign_off_pin.exempt && (
            <SignOffPinSection user={data} canReset={can("user.update")} closedReason={accountsReason} />
          )}

          <FormSection title={t("users.section.activity")}>
            <ReadField
              label={t("users.field.lastLoginAt")}
              value={
                data.last_login_at
                  ? df.dateTime(data.last_login_at)
                  : null
              }
            />
            <ReadField
              label={t("users.field.lastLoginIp")}
              value={data.last_login_ip}
            />
            <ReadField
              label={t("users.field.createdAt")}
              value={df.date(data.created_at)}
            />
          </FormSection>
        </div>
      </div>
    </div>
  );
}

/**
 * 查看用户 in 新增用户's blocks, read only (JB359, 客户 12-07 事项12: 「编辑及查看
 * 页面必须准确显示用户现有的资料和权限」): 基本资料, 这个人在哪里工作, 所属项目,
 * 从常用权限开始 and every 权限 as the server holds them (``get_user``,
 * ``get_permission_switches``, read through ``memberStateOf`` - the same
 * reading 编辑用户 starts from).
 */
function MemberBlocks({ user }: { user: UserDetail }) {
  const t = useTranslations();
  const tSwitches = useTranslations("users.switches");
  const roleOf = useRoleLabel();
  const catalogue = useQuery({
    queryKey: ["permissions", "catalogue"],
    queryFn: getPermissionCatalogue,
    staleTime: 60 * 60_000,
  });
  const switches = useQuery({
    queryKey: ["users", "permission-switches", user.id],
    queryFn: () => getPermissionSwitches(user.id),
  });
  return (
    <>
      <FormSection title={t("users.section.identity")}>
        {!isPlaceholderEmail(user.email) && <ReadField label={t("users.field.email")} value={user.email} />}
        <ReadField label={t("users.field.phone")} value={user.phone} />
        <ReadField label={t("users.field.language")} value={LOCALE_LABELS[resolveLocale(user.language)]} />
        <ReadField label={t("users.field.timezone")} value={user.timezone.replace("_", " ")} />
      </FormSection>
      {switches.data ? (
        <MemberAccess
          user={user}
          switches={switches.data}
          catalogue={catalogue.data}
          roleName={user.role_name ? roleOf(user.role_code, user.role_name) : ""}
          t={t}
          tSwitches={tSwitches}
        />
      ) : null}
      {/* Never a silent gap: a failed read says so (catalogue gives the switch names). */}
      <QueryFailedNote query={switches} what={t("users.section.access")} />
      <QueryFailedNote query={catalogue} what={t("users.section.access")} />
    </>
  );
}

/** The four blocks under 基本资料, read only (JB359). */
export function MemberAccess({
  user,
  switches,
  catalogue,
  roleName,
  t,
  tSwitches,
}: {
  user: UserDetail;
  switches: PermissionSwitchState;
  catalogue?: Parameters<typeof SwitchSections>[0]["catalogue"];
  roleName: string;
  t: ReturnType<typeof useTranslations>;
  tSwitches: ReturnType<typeof useTranslations>;
}) {
  const state = memberStateOf(user, switches);
  const projectUser = state.workplace === "project";
  return (
    <>
      <FormSection title={t("jb242.workplaceTitle")}>
        <p className="text-sm md:col-span-2" data-member-workplace={state.workplace}>
          <span className="font-semibold text-foreground">
            {t(projectUser ? "jb242.project" : "jb242.headOffice")}
          </span>{" "}
          <span className="text-muted-foreground">
            {t(projectUser ? "jb242.projectHelp" : "jb242.headOfficeHelp")}
          </span>
        </p>
      </FormSection>
      {user.projects && <UserProjectsSection projects={user.projects} />}
      <FormSection title={t("jb242.presetTitle")}>
        <p className="text-sm md:col-span-2" data-member-preset>
          {state.presetId && roleName ? roleName : t("jb242.presetNone")}
        </p>
      </FormSection>
      <FormSection title={t("users.section.access")}>
        <div className="space-y-4 md:col-span-2 xl:col-span-3" data-member-switches>
          <p className="text-xs text-muted-foreground tabular-nums">
            {tSwitches("countOn", {
              on: switches.on.length,
              total: switches.on.length + switches.off.length,
            })}
          </p>
          {catalogue ? (
            <SwitchSections
              catalogue={catalogue}
              projectUser={projectUser}
              isOn={(code) => !state.off.has(code)}
              turn={() => undefined}
              locked={() => true}
              t={tSwitches}
              tRoot={t}
            />
          ) : null}
        </div>
      </FormSection>
    </>
  );
}

/**
 * 所属项目 (JB119, 客户 11-06 第三轮事项 1): 「进入「用户管理」查看她的账号资料时，
 * 没有显示所属项目」. The same rows as each project's 「项目人员名单」; a person
 * who sees every project says so.
 */
export function UserProjectsSection({ projects }: { projects: NonNullable<UserDetail["projects"]> }) {
  const t = useTranslations("users");
  return (
    <FormSection title={t("section.projects")}>
      <div className="space-y-2 md:col-span-2" data-testid="user-projects">
        {projects.all && (
          <p className="text-sm font-medium text-foreground">{t("projectsView.projectsAll")}</p>
        )}
        {projects.assigned.length === 0 ? (
          !projects.all && <p className="text-sm text-muted-foreground">{t("projectsView.projectsNone")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {projects.assigned.map((project) => (
              <li key={project.id}>
                <Link
                  href={`/projects/${project.id}`}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-sm hover:bg-muted"
                >
                  <span className="font-medium">{project.name}</span>
                  <span className="text-xs text-muted-foreground">{project.code}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t("projectsView.projectsHint")}</p>
      </div>
    </FormSection>
  );
}

/**
 * The person's six-digit sign-off PIN (I29): set or not, locked, and the
 * administrator's 「重设签核密码」 (IB17) - behind a switch, not a confirm.
 * The administrator never sees or chooses the PIN; the person sets a new one.
 */
function SignOffPinSection({
  user,
  canReset,
  closedReason,
}: {
  user: UserDetail;
  canReset: boolean;
  /** JB220: MSE, before the customer opens 「允许 MSE 管理账号」. */
  closedReason?: string;
}) {
  const t = useTranslations("signOff");
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const [armed, setArmed] = useState(false);
  const pin = user.sign_off_pin!;
  const reset = useMutation({
    mutationFn: () => resetUserSignOffPin(user.id),
    onSuccess: (next) => {
      setArmed(false);
      queryClient.setQueryData(["users", "detail", user.id], next);
    },
  });
  const state = pin.locked_until ? "locked" : pin.was_reset ? "reset" : pin.has_pin ? "set" : "notSet";
  return (
    <FormSection title={t("profileTitle")}>
      <ReadField
        label={t("statusLabel")}
        value={
          state === "locked"
            ? t("status.locked", { time: df.dateTime(pin.locked_until as string) })
            : t(`status.${state}`)
        }
      />
      {canReset && (pin.has_pin || pin.locked_until) && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <Switch tone="danger" checked={armed} disabled={Boolean(closedReason)} onCheckedChange={setArmed} />
            {t("resetArm")}
          </label>
          <Button
            type="button"
            variant="outline-destructive"
            size="sm"
            disabledReason={closedReason ?? (!armed ? t("resetArmFirst") : undefined)}
            disabled={Boolean(closedReason) || !armed || reset.isPending}
            onClick={() => reset.mutate()}
          >
            {reset.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            {t("reset")}
          </Button>
          <p className="w-full text-xs text-muted-foreground">{t("resetHint")}</p>
        </div>
      )}
    </FormSection>
  );
}
