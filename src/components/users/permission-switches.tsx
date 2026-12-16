"use client";

/**
 * 权限开关 (J17, Q17): what one back-office person may do, switch by switch.
 *
 * The client, 10-20: 「不要写死」 - every permission its own ON / OFF switch,
 * all ON for a new user, the company switches off what it wants. The page
 * is in two areas (Q17 统一答复 2): 总部后台 - the company's own set-up, where
 * 「用户管理」 is - and 项目后台: which projects (all, or chosen ones), 金额查看,
 * the everyday work by module, and the approvals, which still ask for the
 * approver's own sign-off PIN when used. Saving asks for the editor's PIN
 * (the API client's dialog). Field staff and consultants have no switches:
 * their role decides, as before (Q17-6).
 *
 * A project user (JB139, 客户 11-09 事项 3): 总部专属 A is not shown - it is
 * never theirs; 总部 B is off until head office switches it on; every 项目权限
 * is on by default and may be switched off for this person (Lucas 11-09:
 * 「默认是全部打开，后续可以自行开关和修改」); they see chosen projects only.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Save, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useImperativeHandle, useMemo, useState } from "react";

import { useFormSurface } from "@/components/shared/form-surface";
import { LoadFailed, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { PermissionEntry, PermissionSwitchState, Role } from "@/interfaces/auth";
import { permissionGroupLabel, permissionLabel } from "@/lib/permission-labels";
import { roleName } from "@/lib/role-labels";
import { saveRefusalLine } from "@/lib/save-refusal";
import { isSignOffCancelled } from "@/lib/sign-off";
import { useSignedInPortal } from "@/hooks/use-signed-in-portal";
import { cn } from "@/lib/utils";
import { getPermissionCatalogue } from "@/services/auth.service";
import { getPermissionSwitches, getRoles, setPermissionSwitches } from "@/services/users.service";

const SCOPE_CODE = "project.view_all";

/** 总部专属 A, 总部 B or 项目权限 (JB139); an older backend: 项目权限. */
const pageOf = (entry: PermissionEntry) => entry.page ?? "project";

interface Group {
  key: string;
  label?: string;
  entries: PermissionEntry[];
}

function groups(entries: PermissionEntry[]): Group[] {
  const list: Group[] = [];
  const index = new Map<string, Group>();
  for (const entry of entries) {
    let group = index.get(entry.group);
    if (!group) {
      group = { key: entry.group, label: entry.group_label, entries: [] };
      index.set(entry.group, group);
      list.push(group);
    }
    group.entries.push(entry);
  }
  return list;
}

/**
 * What the edit-user dialog holds of an embedded panel: its single 「保存」
 * saves the switches too (Lucas, 10-29: 「我已经更改权限了为什么还是不会变」).
 */
export interface PermissionSwitchesHandle {
  /**
   * Saves the switches when they changed. ``true`` when clean or saved;
   * otherwise the sentence that says why (``false`` with nothing to say).
   */
  saveIfDirty: () => Promise<boolean | string>;
}

/**
 * A person's switches as their role sets them (按角色套用, and a 角色 changed on
 * the form - JB126), as the server does on a change of role (JB139, JB218):
 * a project user - A off, B as the role ticks; head office - A and B as the
 * role ticks, 公司管理员 everything. A 项目权限 switched off for this person
 * stays off either way: project permissions are on by default, not the role's.
 * A project user sees chosen projects only; head office as the role ticks.
 */
export function switchesForRole(
  entries: PermissionEntry[],
  role: Pick<Role, "code" | "permissions">,
  currentOff: Set<string>,
  asProjectUser: boolean,
): { off: Set<string>; allProjects: boolean } {
  if (role.code === "company_admin") return { off: new Set(), allProjects: true };
  const granted = new Set(role.permissions);
  const off = new Set<string>();
  for (const entry of entries) {
    const page = pageOf(entry);
    if (page === "hq_reserved" && (asProjectUser || !granted.has(entry.code))) off.add(entry.code);
    if (page === "hq_grantable" && !granted.has(entry.code)) off.add(entry.code);
    if (page === "project" && currentOff.has(entry.code)) off.add(entry.code);
  }
  return { off, allProjects: !asProjectUser && granted.has(SCOPE_CODE) };
}

/** Whether the draft differs from what the server holds. */
export function isSwitchesDirty(
  state: PermissionSwitchState,
  off: Set<string>,
  allProjects: boolean,
  chosen: Set<string>,
): boolean {
  const key = (codes: Iterable<string>) =>
    [...codes].filter((code) => code !== SCOPE_CODE).sort().join(",");
  if (key(off) !== key(state.off)) return true;
  if (allProjects !== state.projects.all) return true;
  if (allProjects) return false;
  return [...chosen].sort().join(",") !== [...state.projects.chosen].sort().join(",");
}

/**
 * Runs ``save`` only when there is something to save; ``false`` when it
 * failed - or, given ``refusal``, the sentence that says why (walk 11-18).
 */
export async function saveSwitchesIfDirty(
  dirty: boolean,
  save: () => Promise<unknown>,
  refusal?: (error: unknown) => string | null,
): Promise<boolean | string> {
  if (!dirty) return true;
  try {
    await save();
    return true;
  } catch (error) {
    return refusal?.(error) ?? false;
  }
}

/**
 * The 项目权限 a person keeps switched off across a change of role, as the
 * server keeps them (``starting_switches_off(keep_off=…)``): those stored as
 * switched off. An account still on its role alone (``uses_switches`` false -
 * made before J17, or by a script) has none stored: what its old role did not
 * tick is not a decision about the person, and the server opens it all (walk
 * 11-18: 「已打开 20 / 123」 before 保存, 86 after).
 */
export function keptOff(state: Pick<PermissionSwitchState, "uses_switches">, off: Set<string>): Set<string> {
  return state.uses_switches === false ? new Set() : off;
}

/**
 * The line at the top while the switches have unsaved changes. It points at
 * the 「保存」 there is (walk 2 G7): in a dialog it is below, in the footer; on
 * the page it is at the top, in the header - on a phone as on a computer.
 */
export function UnsavedSwitchesNote() {
  const t = useTranslations("users.switches");
  const surface = useFormSurface();
  return (
    // Sticky on an opaque backing: it stays in view down among the switches
    // the person just changed, and the switches don't show through it.
    <div className="sticky top-0 z-10 rounded-lg bg-background">
      <p
        role="status"
        data-switches-unsaved
        className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm font-medium text-foreground shadow-sm"
      >
        {t(surface === "dialog" ? "unsaved" : "unsavedTop")}
      </p>
    </div>
  );
}

/**
 * The switches did not save from the dialog's 「保存」: the user's own fields
 * did, so the dialog stays open and says so plainly.
 */
export function SwitchesNotSavedNote({ error }: { error: string }) {
  const t = useTranslations("users.switches");
  return (
    <div role="alert" data-switches-not-saved className="space-y-1 text-sm text-destructive">
      <p className="font-medium">{t("partSaved")}</p>
      {error ? <p>{error}</p> : null}
    </div>
  );
}

export function PermissionSwitches({
  userId,
  roleId,
  handleRef,
}: {
  userId: string;
  /**
   * The 角色 chosen on the edit form (JB126). When it changes, the switches
   * become that role's, as 「按角色套用」 would - before 保存, so what is seen
   * is what is saved.
   */
  roleId?: string;
  /**
   * Inside the edit-user dialog: no save button of its own - the dialog's
   * 「保存」 saves the switches through this handle. Without it the panel
   * keeps its own 「保存权限」.
   */
  handleRef?: React.Ref<PermissionSwitchesHandle>;
}) {
  const t = useTranslations("users.switches");
  const tRoot = useTranslations();
  const queryClient = useQueryClient();
  const catalogue = useQuery({
    queryKey: ["permissions", "catalogue"],
    queryFn: getPermissionCatalogue,
    staleTime: 60 * 60_000,
  });
  const state = useQuery({
    queryKey: ["users", "permission-switches", userId],
    queryFn: () => getPermissionSwitches(userId),
  });
  if (catalogue.isLoading || state.isLoading) {
    return (
      <div className="space-y-3" aria-busy>
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }
  if (catalogue.isError || state.isError || !catalogue.data || !state.data) {
    return (
      <LoadFailed
        what={t("what")}
        onRetry={() => {
          void catalogue.refetch();
          void state.refetch();
        }}
      />
    );
  }
  if (!state.data.switchable) {
    return <p className="rounded-lg border border-dashed px-4 py-3 text-sm text-muted-foreground">{t("notSwitchable")}</p>;
  }
  return (
    <SwitchForm
      // A fresh form for what the server holds now (after a save, too).
      key={JSON.stringify([state.data.off, state.data.projects])}
      userId={userId}
      roleId={roleId}
      handleRef={handleRef}
      catalogue={catalogue.data}
      state={state.data}
      onSaved={(next) => {
        queryClient.setQueryData(["users", "permission-switches", userId], next);
        void queryClient.invalidateQueries({ queryKey: ["users", "detail", userId] });
      }}
      t={t}
      tRoot={tRoot}
    />
  );
}

function SwitchForm({
  userId,
  roleId,
  handleRef,
  catalogue,
  state,
  onSaved,
  t,
  tRoot,
}: {
  userId: string;
  roleId?: string;
  handleRef?: React.Ref<PermissionSwitchesHandle>;
  catalogue: PermissionEntry[];
  state: PermissionSwitchState;
  onSaved: (next: PermissionSwitchState) => void;
  t: ReturnType<typeof useTranslations>;
  tRoot: ReturnType<typeof useTranslations>;
}) {
  const [off, setOff] = useState<Set<string>>(() => new Set(state.off));
  const [allProjects, setAllProjects] = useState(state.projects.all);
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(state.projects.chosen));
  const [error, setError] = useState("");
  // Embedded: the dialog's 「保存」 saved the user but not these.
  const [notSaved, setNotSaved] = useState(false);
  const embedded = handleRef !== undefined;
  const roles = useQuery({
    queryKey: ["roles", "switch-presets"],
    queryFn: () => getRoles({ page_size: 100 }),
  });

  // JB126 (Lucas 11-07: 「我已经选总部了……不是应该自动会选择角色的权限吗」):
  // a different 角色 chosen on the form turns the switches into that role's.
  // The role the form opened with is the starting point and changes nothing.
  const [openedRole] = useState(roleId);
  const [followedRole, setFollowedRole] = useState(roleId);
  const [followedName, setFollowedName] = useState("");
  const chosenRole =
    followedRole && followedRole !== openedRole
      ? roles.data?.results.find((row) => row.id === followedRole)
      : undefined;

  // JB139 (客户 11-09 事项 3): a project user - 总部专属 A is never theirs,
  // 总部 B is off until head office switches it on here, and every 项目权限
  // is on unless switched off (Lucas: 「默认是全部打开，后续可以自行开关」).
  // Which kind the person is follows the 角色 chosen on the form (JB219
  // sibling): moved from a 项目角色 to a 总部角色, they are head office as soon
  // as it is chosen - the panel used to keep the old kind and save A off.
  const projectUser = chosenRole?.kind
    ? chosenRole.kind === "project"
    : state.project_user === true;
  const entries = useMemo(() => catalogue.filter((entry) => entry.code !== SCOPE_CODE), [catalogue]);
  // What this page switches: for a project user, everything but A.
  const switchable = useMemo(() => switchableEntries(catalogue, projectUser), [catalogue, projectUser]);

  const isOn = (code: string) => !off.has(code);
  // JB219 audit F1 (「A组及B组权限由公司管理员自行勾选及分配」): what the
  // editor does not hold himself he may switch off for somebody, never on -
  // a switch off for this person is greyed, with the line above the switches.
  // A 公司管理员's switches are a 公司管理员's to change: all of them, shown only.
  const readOnly = state.admin_account === true;
  const lockedOn = useMemo(() => new Set(state.locked_on ?? []), [state.locked_on]);
  const serverOff = useMemo(() => new Set(state.off), [state.off]);
  const locked = (code: string) => readOnly || (lockedOn.has(code) && serverOff.has(code));
  const turn = (codes: string[], on: boolean) =>
    setOff((current) => {
      const next = new Set(current);
      for (const code of codes) {
        if (locked(code)) continue;
        if (on) next.delete(code);
        else next.add(code);
      }
      return next;
    });

  const save = useMutation({
    mutationFn: () =>
      setPermissionSwitches(
        userId,
        {
          off: [...off].filter((code) => code !== SCOPE_CODE).sort(),
          projects: allProjects ? { all: true } : { all: false, chosen: [...chosen] },
        },
        // Inside the edit dialog its 「保存」 says it once, for both.
        { quiet: embedded },
      ),
    onSuccess: (next) => {
      setError("");
      onSaved(next);
    },
    onError: (reason) => {
      if (isSignOffCancelled(reason)) {
        setError("");
        return;
      }
      // A refusal in its words; a server fault (5xx) - not saved, try again.
      setError(saveRefusalLine(reason, t("failed")) ?? t("failed"));
    },
  });

  // 按角色套用: the role's 总部权限 as it ticks them, as the server does when
  // the role changes (JB139, JB218): a project user - A off, B as the role
  // ticks; head office - A and B as the role ticks (公司管理员: everything).
  // Either way a 项目权限 switched off for this person stays off: project
  // permissions are on by default and not the role's.
  const applyRole = (role: Role, asProjectUser: boolean, from: Set<string> = off) => {
    if (readOnly) return;
    const next = switchesForRole(entries, role, from, asProjectUser);
    for (const code of serverOff) if (locked(code)) next.off.add(code);
    setOff(next.off);
    setAllProjects(next.allProjects && !locked(SCOPE_CODE));
  };

  if (roleId && roleId !== followedRole && roles.data) {
    const role = roles.data.results.find((row) => row.id === roleId);
    setFollowedRole(roleId);
    if (role) {
      // The 角色 changed on the form: what 保存 will hold (the server's change
      // of role), so the count is right before saving (walk 11-18).
      applyRole(role, role.kind ? role.kind === "project" : projectUser, keptOff(state, off));
      setFollowedName(roleName(role, tRoot));
    }
  }

  const total = switchable.length;
  const onCount = switchable.filter((entry) => isOn(entry.code)).length;
  const needsProject = !allProjects && chosen.size === 0;
  const dirty = isSwitchesDirty(state, off, allProjects, chosen);

  useImperativeHandle(
    handleRef,
    () => ({
      saveIfDirty: async () => {
        if (!dirty) return true;
        if (needsProject) {
          setError(t("needOneProject"));
          setNotSaved(true);
          return t("needOneProject");
        }
        const saved = await saveSwitchesIfDirty(dirty, () => save.mutateAsync(), (reason) =>
          saveRefusalLine(reason, t("failed")),
        );
        setNotSaved(saved !== true);
        return saved;
      },
    }),
    [dirty, needsProject, save, t],
  );

  return (
    <div className="space-y-6" data-permission-switches>
      {dirty ? <UnsavedSwitchesNote /> : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <ShieldCheck className="size-4 text-primary" aria-hidden />
            {t("title")}
          </h3>
          <p className="text-sm text-muted-foreground">{t("intro")}</p>
          {followedName ? (
            <p className="text-sm font-medium text-primary" role="status" data-switches-followed-role>
              {t("followedRole", { role: followedName })}
            </p>
          ) : null}
          {readOnly ? (
            <p className="text-sm font-medium text-foreground" data-switches-admin-account>
              {t("adminAccount")}
            </p>
          ) : [...switchable.map((entry) => entry.code), SCOPE_CODE].some(locked) ? (
            <p className="text-sm font-medium text-foreground" data-switches-not-mine>
              {t("notMine")}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground tabular-nums">{t("countOn", { on: onCount, total })}</span>
          <Select
            value=""
            disabled={readOnly}
            onValueChange={(id) => {
              const role = roles.data?.results.find((row) => row.id === id);
              if (role) applyRole(role, projectUser);
            }}
          >
            <SelectTrigger className="w-44 bg-card" aria-label={t("applyRole")} title={t("applyRoleHint")}>
              <SelectValue placeholder={t("applyRole")} />
            </SelectTrigger>
            <SelectContent>
              {(roles.data?.results ?? [])
                // An office person takes an office role's permissions, never
                // a phone's (JB219: all three phone roles, not only 工地人员).
                .filter((role) => role.kind !== "phone" && role.code !== "site_staff")
                .map((role) => (
                  // JB219 audit F1: a role the editor may not give, greyed.
                  <SelectItem key={role.id} value={role.id} disabled={role.can_give === false}>
                    {roleName(role, tRoot)}
                    {role.can_give === false ? ` ${tRoot("users.field.roleNotYours")}` : ""}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <QueryFailedNote query={roles} what={t("applyRole")} />
          {/* Inside 编辑用户 the 角色 field above says it already. */}
          {!embedded &&
          roles.data &&
          !roles.data.results.some(
            (role) => !role.is_system && (role.kind === "head_office" || role.kind === "project"),
          ) ? (
            <p className="basis-full text-xs text-muted-foreground" data-no-own-roles>
              {tRoot("users.field.noOwnRoles")}
            </p>
          ) : null}
        </div>
      </div>

      <SwitchSections
        catalogue={catalogue}
        projectUser={projectUser}
        isOn={isOn}
        turn={turn}
        locked={locked}
        amountsOffByOther={state.amounts_off_by_other}
        t={t}
        tRoot={tRoot}
        scope={
          <div className="space-y-2" data-switch-part="scope">
            <p className="text-sm font-medium">{t("scope")}</p>
            {projectUser ? <p className="text-xs text-muted-foreground">{t("scopeProjectUser")}</p> : null}
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("scope")}>
              {(projectUser ? [false] : [true, false]).map((all) => (
                <button
                  key={String(all)}
                  type="button"
                  role="radio"
                  aria-checked={allProjects === all}
                  disabled={readOnly || (all && locked(SCOPE_CODE))}
                  onClick={() => setAllProjects(all)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    allProjects === all
                      ? "border-primary/40 bg-primary/12 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {all ? t("allProjects") : t("chosenProjects")}
                </button>
              ))}
            </div>
            {!allProjects ? (
              state.available_projects.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("noProjects")}</p>
              ) : (
                <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                  {state.available_projects.map((project) => (
                    <label
                      key={project.id}
                      className="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm"
                    >
                      <Checkbox
                        checked={chosen.has(project.id)}
                        onCheckedChange={(value) =>
                          setChosen((current) => {
                            const next = new Set(current);
                            if (value === true) next.add(project.id);
                            else next.delete(project.id);
                            return next;
                          })
                        }
                      />
                      <span className="min-w-0 break-words">
                        {project.code} · {project.name}
                      </span>
                    </label>
                  ))}
                </div>
              )
            ) : null}
            {needsProject ? <p className="text-sm text-destructive">{t("needOneProject")}</p> : null}
          </div>
        }
      />

      {embedded ? (
        notSaved ? (
          <SwitchesNotSavedNote error={error} />
        ) : null
      ) : (
        <>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end">
            <Button
              onClick={() => save.mutate()}
              disabled={save.isPending || needsProject || readOnly}
              disabledReason={readOnly ? t("adminAccount") : needsProject ? t("needOneProject") : undefined}
            >
              {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              {t("save")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Which entries a person's switch page shows (J17, JB139): for a project
 * user every one but 总部专属 A; 「项目查看」 is the scope part, not a switch.
 */
export function switchableEntries(catalogue: PermissionEntry[], projectUser: boolean): PermissionEntry[] {
  const entries = catalogue.filter((entry) => entry.code !== SCOPE_CODE);
  return projectUser ? entries.filter((entry) => pageOf(entry) !== "hq_reserved") : entries;
}

/**
 * The two areas of switches - 总部后台 and 项目后台 (金额查看, 业务操作, 审批) -
 * as 编辑用户 shows them, and 邀请用户 (JB242) with its projects chosen above
 * (no ``scope``). The state is the caller's.
 */
export function SwitchSections({
  catalogue,
  projectUser,
  isOn,
  turn,
  locked,
  amountsOffByOther,
  scope,
  t,
  tRoot,
}: {
  catalogue: PermissionEntry[];
  projectUser: boolean;
  isOn: (code: string) => boolean;
  turn: (codes: string[], on: boolean) => void;
  locked: (code: string) => boolean;
  /** The reader's own 金额查看 was switched off by somebody else (JB430). */
  amountsOffByOther?: boolean;
  /** 「项目查看」 (all or chosen projects), inside 项目后台; none on 邀请用户. */
  scope?: React.ReactNode;
  t: ReturnType<typeof useTranslations>;
  tRoot: ReturnType<typeof useTranslations>;
}) {
  const switchable = useMemo(() => switchableEntries(catalogue, projectUser), [catalogue, projectUser]);
  const { hq, operate, approve, amounts } = useMemo(() => {
    const inHq = (entry: PermissionEntry) =>
      projectUser ? pageOf(entry) === "hq_grantable" : entry.area === "hq";
    const rest = switchable.filter((entry) => !inHq(entry));
    return {
      hq: groups(switchable.filter(inHq)),
      operate: groups(rest.filter((entry) => entry.kind === "operate")),
      approve: rest.filter((entry) => entry.kind === "approve"),
      amounts: rest.find((entry) => entry.kind === "amounts"),
    };
  }, [switchable, projectUser]);
  return (
    <>
  <section className="space-y-4 rounded-xl border p-4" data-switch-area="hq">
    <header>
      <h4 className="panel-title">{t("hq")}</h4>
      <p className="text-xs text-muted-foreground">{t(projectUser ? "hqHintProjectUser" : "hqHint")}</p>
    </header>
    {projectUser ? (
      <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground" data-switch-reserved>
        {t("reservedNote")}
      </p>
    ) : null}
    {hq.map((group) => (
      <SwitchGroup key={group.key} group={group} isOn={isOn} turn={turn} locked={locked} t={t} tRoot={tRoot} />
    ))}
  </section>

  <section className="space-y-5 rounded-xl border p-4" data-switch-area="project">
    <header>
      <h4 className="panel-title">{t("project")}</h4>
      {projectUser ? (
        <p className="text-xs text-muted-foreground" data-switch-default-on>
          {t("projectDefaultOn")}
        </p>
      ) : null}
    </header>

    {scope}

    {amounts ? (
      <SwitchRow
        entry={amounts}
        on={isOn(amounts.code)}
        onChange={(on) => turn([amounts.code], on)}
        hint={t("amountsHint")}
        label={t("amounts")}
        locked={locked(amounts.code)}
        reason={amountsOffByOther && locked(amounts.code) ? tRoot("jb430.offByOther") : undefined}
      />
    ) : null}

    <div className="space-y-4" data-switch-part="operate">
      <p className="text-sm font-medium">{t("operate")}</p>
      {operate.map((group) => (
        <SwitchGroup key={group.key} group={group} isOn={isOn} turn={turn} locked={locked} t={t} tRoot={tRoot} />
      ))}
    </div>

    <div className="space-y-2" data-switch-part="approve">
      <p className="text-sm font-medium">{t("approve")}</p>
      <p className="text-xs text-muted-foreground">{t("approveHint")}</p>
      <SwitchGroup
        group={{ key: "approve", entries: approve }}
        title={null}
        isOn={isOn}
        turn={turn}
        locked={locked}
        t={t}
        tRoot={tRoot}
      />
    </div>
  </section>
    </>
  );
}

function SwitchGroup({
  group,
  title,
  isOn,
  turn,
  locked,
  t,
  tRoot,
}: {
  group: Group;
  /** The group's heading; ``null`` for none. */
  title?: string | null;
  isOn: (code: string) => boolean;
  turn: (codes: string[], on: boolean) => void;
  /** A switch the editor may not change (JB219 audit F1). */
  locked: (code: string) => boolean;
  t: ReturnType<typeof useTranslations>;
  tRoot: ReturnType<typeof useTranslations>;
}) {
  // JB405: the builder's words for a group (回收订单, not 废料订单).
  const portal = useSignedInPortal();
  const codes = group.entries.map((entry) => entry.code);
  if (codes.length === 0) return null;
  // 全部打开 / 全部关闭 work on the switches the editor may change.
  const free = codes.filter((code) => !locked(code));
  const allOn = free.every(isOn);
  const heading = title === undefined ? permissionGroupLabel(group.key, group.label, tRoot, portal) : title;
  return (
    <div className="space-y-1.5" data-switch-group={group.key}>
      <div className="flex flex-wrap items-center gap-2">
        {heading ? <p className="text-xs font-semibold text-muted-foreground">{heading}</p> : null}
        {free.length > 0 ? (
          <button
            type="button"
            onClick={() => turn(free, !allOn)}
            className="rounded-full px-2 py-0.5 text-2xs font-medium text-primary hover:bg-primary/10"
          >
            {allOn ? t("allOff") : t("allOn")}
          </button>
        ) : null}
      </div>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {group.entries.map((entry) => (
          <SwitchRow
            key={entry.code}
            entry={entry}
            on={isOn(entry.code)}
            onChange={(on) => turn([entry.code], on)}
            label={permissionLabel(entry, tRoot, portal)}
            locked={locked(entry.code)}
          />
        ))}
      </div>
    </div>
  );
}

function SwitchRow({
  entry,
  on,
  onChange,
  label,
  hint,
  locked = false,
  reason,
}: {
  entry: PermissionEntry;
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  hint?: string;
  locked?: boolean;
  /** Why it is locked, right under it (JB430). */
  reason?: string;
}) {
  return (
    <label
      data-switch={entry.code}
      data-switch-locked={locked ? "" : undefined}
      className={cn(
        "flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm transition-colors",
        locked ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer",
        on ? "border-primary/30 bg-primary/8" : locked ? "border-border bg-muted/50" : "border-border bg-card",
      )}
    >
      <span className="min-w-0">
        <span className="block leading-snug break-words">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
        {reason ? (
          <span className="mt-1 block text-xs font-medium text-foreground" data-switch-reason>
            {reason}
          </span>
        ) : null}
      </span>
      <Switch checked={on} onCheckedChange={onChange} aria-label={label} disabled={locked} />
    </label>
  );
}
