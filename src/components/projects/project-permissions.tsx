"use client";

/**
 * A project's 「项目权限」 (JB131, JB139).
 *
 * 客户 11-09 事项 3: 「所有项目日常管理及操作权限全部自动开通，无须逐项勾选」「B组由
 * 总部自行勾选，选择开放给指定项目用户」. Lucas 11-09: 「默认是全部打开，后续可以
 * 自行开关和修改」.
 *
 * The project's office people, each with their project permissions - all on
 * by default. The project manager (or head office) may switch one off for one
 * person, and back on. Head office also sees the 总部 B permissions here and
 * may switch them on for one person. Each save asks for the six-digit PIN
 * like any permission change.
 *
 * JB147 (客户 11-10 事项 3): 「所有已获得该项目后台权限的人员，都必须正确显示在
 * 「项目权限」名单中」 - the list is the project's whole back-office team, the
 * people of 「项目人员名单」 but the phone. A head-office (总部) account is shown
 * read-only (its permissions are set in 「用户管理」); an invited or suspended
 * person is listed with that status and still switched here.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, KeyRound, Loader2, Save } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { useSignedInPortal } from "@/hooks/use-signed-in-portal";
import { LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { PermissionEntry } from "@/interfaces/auth";
import { permissionGroupLabel, permissionLabel } from "@/lib/permission-labels";
import { roleName } from "@/lib/role-labels";
import { saveRefusalLine } from "@/lib/save-refusal";
import { cn } from "@/lib/utils";
import { getPermissionCatalogue } from "@/services/auth.service";
import {
  getProjectPermissions,
  setProjectPermissions,
  type ProjectPermissionsState,
} from "@/services/contractor.service";

export function ProjectPermissions({ projectId }: { projectId: string }) {
  const t = useTranslations("projects.permissions");
  const all = useTranslations();
  const queryClient = useQueryClient();
  const key = ["projects", "permissions", projectId] as const;
  const state = useQuery({ queryKey: key, queryFn: () => getProjectPermissions(projectId) });
  // query-failure: unread, every switch still shows - named by its code until it loads.
  const catalogue = useQuery({
    queryKey: ["permissions", "catalogue"],
    queryFn: getPermissionCatalogue,
    staleTime: 60 * 60_000,
  });
  const entries = useMemo(
    () => new Map((catalogue.data ?? []).map((entry) => [entry.code, entry])),
    [catalogue.data],
  );
  const save = useMutation({
    mutationFn: (body: { member: string; on: string[] }) => setProjectPermissions(projectId, body),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });

  if (state.isError) return <LoadFailed what={t("title")} onRetry={() => void state.refetch()} />;
  const data = state.data;

  return (
    <section className="surface-panel space-y-4 rounded-xl p-4" data-project-permissions>
      <div>
        <h3 className="panel-title">
          <KeyRound className="size-4 text-primary" aria-hidden />
          {t("title")}
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">{t("help")}</p>
      </div>
      {!data ? (
        <Loader2 className="size-5 animate-spin text-primary" />
      ) : data.members.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("noPeople")}</p>
      ) : (
        <ul className="space-y-2">
          {data.members.map((member) => (
            <MemberRow
              key={`${member.id}:${member.on.join(",")}`}
              member={member}
              data={data}
              entries={entries}
              saving={save.isPending}
              onSave={(on) => save.mutate({ member: member.id, on })}
              // This person's save refused: said under its 「保存」 (walk 11-18).
              refusal={
                save.isError && save.variables?.member === member.id
                  ? saveRefusalLine(save.error, all("common.saveFailed"))
                  : null
              }
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function MemberRow({
  member,
  data,
  entries,
  saving,
  onSave,
  refusal = null,
}: {
  member: ProjectPermissionsState["members"][number];
  data: ProjectPermissionsState;
  entries: Map<string, PermissionEntry>;
  saving: boolean;
  onSave: (on: string[]) => void;
  /** Why this person's last save did not go through, in the reader's words. */
  refusal?: string | null;
}) {
  const t = useTranslations("projects.permissions");
  const all = useTranslations();
  const { can } = useAuth();
  const [open, setOpen] = useState(false);
  const headOffice = member.kind === "head_office";
  // Only what the reader may switch is sent; the rest is left as it is.
  const initial = useMemo(() => {
    const options = new Set(data.options);
    return member.on.filter((code) => options.has(code));
  }, [member.on, data.options]);
  const [on, setOn] = useState<string[]>(initial);
  const editable = data.can_edit && member.editable;
  const changed = on.slice().sort().join() !== initial.slice().sort().join();
  const projectOff = data.project_codes.filter((code) => !member.on.includes(code)).length;
  const grantedB = data.grantable.filter((code) => member.on.includes(code)).length;
  const daily = useMemo(() => grouped(data.project_codes, entries), [data.project_codes, entries]);
  const grantable = useMemo(() => grouped(data.grantable, entries), [data.grantable, entries]);
  const toggle = (code: string, value: boolean) =>
    setOn((current) => (value ? [...current, code] : current.filter((item) => item !== code)));
  // JB219 audit F1: what the reader does not hold himself he may switch off,
  // never on - a box off for this person is greyed, with the line below.
  const locked = useMemo(() => notMineFor(data.cannot_turn_on, member.on), [data.cannot_turn_on, member.on]);
  const anyLocked = editable && [...data.project_codes, ...(data.can_grant ? data.grantable : [])].some(locked);
  return (
    <li className="rounded-lg border" data-project-member={member.id}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left"
      >
        {/* JB202 (Lucas 11-16 「字被裁掉了」): the name and 「职位 · 项目权限 ·
            总部开了几项」 wrap on a phone instead of ending in 「…」. */}
        <span className="min-w-0">
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words text-sm font-semibold">{member.full_name}</span>
            {member.status === "INVITED" && <StatusBadge label={t("invited")} tone="warning" />}
            {member.status === "SUSPENDED" && <StatusBadge label={t("suspended")} tone="danger" />}
          </span>
          <span className="block break-words text-xs text-muted-foreground">
            {roleName({ code: member.role_code ?? "", name: member.role_name }, all)}
            {" · "}
            {projectOff === 0 ? t("allOn") : t("someOff", { count: projectOff })}
            {/* Head office holds B by its role, not by a grant. */}
            {!headOffice && grantedB > 0 ? ` · ${t("grantedCount", { count: grantedB })}` : ""}
          </span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {!member.editable && (
        <p className="px-3 pb-2.5 text-xs text-muted-foreground" data-member-note>
          {headOffice ? t("headOffice") : t("setInUsers")}
          {can("user.update") && (
            <>
              {" "}
              <Link href={`/users/${member.id}`} className="font-medium text-primary underline-offset-2 hover:underline">
                {t("openUser")}
              </Link>
            </>
          )}
        </p>
      )}
      {open && (
        <div className="space-y-4 border-t p-3">
          <div className="space-y-3" data-member-part="project">
            <p className="text-xs text-muted-foreground">{t("projectNote")}</p>
            {anyLocked && (
              <p className="text-xs font-medium text-foreground" data-member-not-mine>
                {t("notMine")}
              </p>
            )}
            {daily.map(([group, codes]) => (
              <SwitchGroup
                key={group}
                group={group}
                codes={codes}
                entries={entries}
                isOn={(code) => on.includes(code)}
                onToggle={toggle}
                disabled={!editable}
                locked={locked}
              />
            ))}
          </div>
          {data.can_grant && (
            <div className="space-y-3 rounded-lg border p-3" data-member-part="grantable">
              <p className="text-sm font-semibold">{t("grantsTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("grantsHelp")}</p>
              {grantable.map(([group, codes]) => (
                <SwitchGroup
                  key={group}
                  group={group}
                  codes={codes}
                  entries={entries}
                  isOn={(code) => on.includes(code)}
                  onToggle={toggle}
                  disabled={!editable}
                  locked={locked}
                />
              ))}
            </div>
          )}
          {editable && refusal ? (
            <p role="alert" data-member-refusal className="text-sm font-medium text-destructive">
              {refusal}
            </p>
          ) : null}
          {editable && (
            <div className="flex justify-end">
              <Button
                size="sm"
                disabled={!changed || saving}
                disabledReason={saving ? t("saving") : t("nothingChanged")}
                onClick={() => onSave(on)}
              >
                {saving ? <Loader2 className="animate-spin" /> : <Save />}
                {t("save")}
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * A box the reader may not switch on for this person (JB219 audit F1,
 * 「A组及B组权限由公司管理员自行勾选及分配」): one he does not hold himself
 * that is off for them. One that is on stays his to switch off.
 */
export function notMineFor(cannotTurnOn: string[] | undefined, memberOn: string[]) {
  const notMine = new Set(cannotTurnOn ?? []);
  return (code: string) => notMine.has(code) && !memberOn.includes(code);
}

function SwitchGroup({
  group,
  codes,
  entries,
  isOn,
  onToggle,
  disabled,
  locked,
}: {
  group: string;
  codes: string[];
  entries: Map<string, PermissionEntry>;
  isOn: (code: string) => boolean;
  onToggle: (code: string, value: boolean) => void;
  disabled: boolean;
  /** A box the reader may not switch on (JB219 audit F1). */
  locked?: (code: string) => boolean;
}) {
  const t = useTranslations();
  // JB405: the builder's words for a group (回收订单, not 废料订单).
  const portal = useSignedInPortal();
  return (
    <div>
      <p className="mb-1 text-xs font-semibold text-muted-foreground">
        {permissionGroupLabel(group, entries.get(codes[0])?.group_label, t, portal)}
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {codes.map((code) => {
          const text = label(code, entries, t, portal);
          return (
            <label
              key={code}
              data-project-switch={code}
              data-not-mine={locked?.(code) ? "" : undefined}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md border px-3 py-1.5 text-sm",
                locked?.(code) && "bg-muted/50 text-muted-foreground",
              )}
            >
              <span className="min-w-0 break-words">{text}</span>
              <Switch
                checked={isOn(code)}
                disabled={disabled || Boolean(locked?.(code))}
                aria-label={text}
                onCheckedChange={(value) => onToggle(code, value)}
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}

function grouped(codes: string[], entries: Map<string, PermissionEntry>): [string, string[]][] {
  const map = new Map<string, string[]>();
  for (const code of codes) {
    const group = entries.get(code)?.group ?? code.split(".")[0];
    map.set(group, [...(map.get(group) ?? []), code]);
  }
  return [...map.entries()];
}

function label(
  code: string,
  entries: Map<string, PermissionEntry>,
  t: ReturnType<typeof useTranslations>,
  portal?: string,
) {
  const entry = entries.get(code);
  return entry ? permissionLabel(entry, t, portal) : code;
}
