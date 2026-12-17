"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  RefreshCw,
  Smartphone,
  UserRoundCheck,
  UserRoundPlus,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { QRCodeCanvas } from "qrcode.react";

import { PlatformReasonLine } from "@/components/platform-access/closed";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/interfaces/api";
import type { UserRow } from "@/interfaces/auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { detectInstallEnvironment } from "@/lib/field-install";
import { accountWritesClosed } from "@/lib/platform-access";
import { cn } from "@/lib/utils";
import { getProjects } from "@/services/contractor.service";
import { getCompanyProjectArchiveLocks } from "@/services/project-archive-lock.service";
import {
  createFieldInvitation,
  getFieldAccessInfo,
  getFieldRoles,
  getFieldStaff,
  resetFieldDevice,
  reissueFieldInvitation,
  setManyProjects,
  setFieldStaffEmployer,
  type FieldInvitationResult,
  type FieldPlace,
  type FieldStaffRow,
} from "@/services/field-access.service";
import { FieldDraft, useClearDraft, useDraftState } from "@/components/field-staff/field-draft";
import { numberHolder, StopDriverLinkButton } from "@/components/field-staff/number-held-note";
import {
  EmployerCompanyField,
  employerDraftOf,
  employerKeyOf,
  type EmployerDraft,
} from "@/components/users/employer-company-field";

// 设备操作人员 since JB104 (客户 11-05 事项 9: 「设备操作人员属于独立角色」).
type FieldRoleCode = "site_staff" | "gate_guard" | "equipment_operator";
const FIELD_ROLE_CODES: readonly FieldRoleCode[] = ["site_staff", "equipment_operator", "gate_guard"];
type AccessMode = "new" | "existing";

function toMobileSubscriberDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("60")) return digits.slice(2);
  return digits.startsWith("0") ? digits.slice(1) : digits;
}

export function FieldAccessManagementDialog({
  onClose,
  initialUser,
}: {
  onClose: () => void;
  /** `company`: MSE opening one customer's phone account picks among that customer's projects (JB220). */
  initialUser?: Pick<UserRow, "id" | "full_name" | "phone"> & { company?: string | null };
}) {
  return <FieldDraft scope={`field-access:${initialUser?.id ?? "new"}`}>
    <FieldAccessManagementContent onClose={onClose} initialUser={initialUser} />
  </FieldDraft>;
}

function FieldAccessManagementContent({
  onClose,
  initialUser,
}: {
  onClose: () => void;
  initialUser?: Pick<UserRow, "id" | "full_name" | "phone"> & { company?: string | null };
}) {
  const t = useTranslations("fieldAccessAdmin");
  const follows = useTranslations("jb342.office");
  const access = useTranslations("mseAccess");
  const { user: me, canAny } = useAuth();
  const manyWords = useTranslations("jb435");
  // JB435 (客户 12-17: 特殊人员由公司总部指定): the server asks the same.
  const isHeadOffice = canAny(["user.create", "user.update"]);
  const [manyChoice, setManyChoice] = useState<boolean | null>(null);
  // JB220 (D5): MSE picks among that customer's projects from the project
  // directory (code, name, status); the projects list is the customer's own.
  const platformCompany = me?.is_platform_staff ? initialUser?.company ?? undefined : undefined;
  const queryClient = useQueryClient();
  const [mode, setMode] = useDraftState<AccessMode>("mode", initialUser ? "existing" : "new");
  const [existingUserId, setExistingUserId] = useDraftState("existingUserId", initialUser?.id ?? "");
  const [unbinding, setUnbinding] = useState(false);
  const [fullName, setFullName] = useDraftState("fullName", "");
  const [phone, setPhone] = useDraftState(
    "phone",
    toMobileSubscriberDigits(initialUser?.phone ?? ""),
  );
  const [email, setEmail] = useDraftState("email", "");
  // 现场人员, 设备操作人员 (JB104) or 门岗保安 (C22). All three sign in on the
  // phone with this link and a PIN.
  const [fieldRole, setFieldRole] = useDraftState<FieldRoleCode>("fieldRole", "site_staff");
  const roleName = useTranslations("roles.system_");
  const [projectIds, setProjectIds] = useDraftState<string[] | null>("projectIds", null);
  // 「人员所属雇主」 (JB379 / JB380, 客户 12-07 事项32, 33): set here, in 现场人员
  // 管理, not on the back-office account pages. Empty = 本公司.
  const [employer, setEmployer] = useState<EmployerDraft>({ supplier: "", supplierName: "", note: "" });
  const clearDraft = useClearDraft();
  const [result, setResult] = useState<FieldInvitationResult | null>(null);
  const [copied, setCopied] = useState<"link" | "pin" | "all" | null>(null);

  const phoneDigits = phone.replace(/\D/g, "");
  const canonicalPhone = phoneDigits ? `+60${phoneDigits}` : "";

  const projects = useQuery({
    // The customer's own list keeps its key; MSE's reads one customer's directory.
    queryKey: platformCompany
      ? ["projects", "field-access-options", platformCompany]
      : ["projects", "field-access-options"],
    queryFn: (): Promise<{ results: Array<{ id: string; code: string; name: string; status: string }> }> =>
      platformCompany
        ? getCompanyProjectArchiveLocks(platformCompany).then((rows) => ({ results: rows }))
        : getProjects({ page_size: 500, sort_by: "name", sort_order: "asc" }),
  });

  // The three phones and the people on them come from 现场人员管理's own
  // calls (JB114, 客户 11-06 第二轮事项 4), not 用户管理's: a project manager
  // has no 用户管理, and the server keeps them to their own projects.
  const roles = useQuery({
    queryKey: ["field-access", "roles"],
    queryFn: getFieldRoles,
  });
  const siteStaffRole = roles.data?.find((role) => role.code === "site_staff");
  const gateGuardRole = roles.data?.find((role) => role.code === "gate_guard");
  const operatorRole = roles.data?.find((role) => role.code === "equipment_operator");
  const fieldUsers = useQuery({
    queryKey: ["field-access", "staff", "options"],
    // A deleted account is gone from here: its number may be someone else's.
    queryFn: () => getFieldStaff(),
    enabled: mode === "existing",
  });
  const accessInfo = useQuery({
    queryKey: ["field-access", "info", existingUserId],
    queryFn: () => getFieldAccessInfo(existingUserId),
    enabled: mode === "existing" && Boolean(existingUserId),
  });
  // JB220 (客户 11-18): a customer's phone account is re-sent, reset or
  // removed by MSE only while the customer has opened 「允许 MSE 管理账号」.
  const chosenStaff = fieldUsers.data?.results.find((row) => row.id === existingUserId);
  const accountsReason =
    mode === "existing" && accountWritesClosed(me, chosenStaff) ? access("reason.accounts") : undefined;

  // One project per phone account (JB148, 客户 11-10 事项 5 第 3 点: 「普通工地员工
  // 同一时间只能绑定一个项目，不允许同时挂在两个项目」): the choice is one project.
  // A person still on two open projects (from before) starts with none chosen
  // and is told so; choosing one moves them there.
  const projectOptions = projects.data?.results ?? [];
  const isOpenProject = (id: string) => {
    const project = projectOptions.find((row) => row.id === id);
    return !project || project.status === "PLANNING" || project.status === "ACTIVE";
  };
  const currentProjectIds = accessInfo.data?.projects.map((project) => project.id) ?? [];
  const currentOpen = currentProjectIds.filter(isOpenProject);
  const manyWas = mode === "existing" && Boolean(chosenStaff?.phone_many_projects);
  const mayMany = manyChoice ?? manyWas;
  const onSeveral = !mayMany && mode === "existing" && currentOpen.length > 1;
  const current = currentOpen.length > 0 ? currentOpen : currentProjectIds;
  // A draft kept from before JB148 may hold two: that is no choice at all.
  const chosen = projectIds && (mayMany || projectIds.length === 1) ? projectIds : null;
  const selectedProjectIds =
    chosen ?? (mode === "existing" && (mayMany || current.length === 1) ? current : []);
  const savesPlaces = mode === "existing" && isHeadOffice && (mayMany || manyWas);

  // Whether this save puts the person on another project (said in the
  // result, JB342 B5) - known only before the answer resets the form.
  const [moved, setMoved] = useState(false);
  const savePlaces = useMutation({
    mutationFn: () => setManyProjects(existingUserId, mayMany, selectedProjectIds),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["field-access"] });
      setManyChoice(null);
      setProjectIds(null);
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      setMoved(
        mode === "new" || !selectedProjectIds.every((id) => currentProjectIds.includes(id)),
      );
      if (savesPlaces) await setManyProjects(existingUserId, mayMany, selectedProjectIds);
      return mode === "existing"
        ? reissueFieldInvitation(existingUserId, savesPlaces ? undefined : selectedProjectIds)
        : createFieldInvitation({
              full_name: fullName.trim(),
              phone: canonicalPhone,
              ...(email.trim() ? { email: email.trim() } : {}),
              ...(fieldRole === "gate_guard" && gateGuardRole
                ? { role: gateGuardRole.id }
                : fieldRole === "equipment_operator" && operatorRole
                  ? { role: operatorRole.id }
                  : {}),
              project_ids: selectedProjectIds,
              ...(mayMany ? { many_projects: true } : {}),
              employer_company_key: employerKeyOf(employer),
            });
    },
    onSuccess: (invitation) => {
      setResult(invitation);
      clearDraft();
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["field-access", "staff"] });
    },
  });

  const fieldErrors = create.error instanceof ApiError ? create.error : null;
  const firstFieldError = fieldErrors
    ? Object.values(fieldErrors.errors)[0]
    : undefined;
  // JB344 (客户 12-03 事项 22, 图 28): the number belongs to someone else - who
  // and where, in the reader's language, under the phone box in BOTH modes,
  // with 「停用这个司机打卡链接」 when it is a driver link the reader may stop.
  const holder = numberHolder(create.error);
  const phoneError = fieldErrors?.fieldError("phone") ?? (holder ? fieldErrors?.message : undefined);

  // JB342 B5 (客户 12-03 事项 20): the phone already signed in carries on by
  // itself after 换项目 / 重新生成登录链接 - the link is only for a new phone.
  // The server says so on the answer; before it, the places listed here.
  const phoneSignedIn =
    result?.phone_signed_in ?? (mode === "existing" && (accessInfo.data?.places?.length ?? 0) > 0);

  // Unbinding is the other half of "this person changed phones". It revokes
  // the binding, expires the PIN and kills the sessions, so the only way back
  // in is a fresh invitation - which is exactly what the dialog above issues.
  const unbind = useMutation({
    mutationFn: () => resetFieldDevice(existingUserId),
    onSuccess: async () => {
      setUnbinding(false);
      await queryClient.invalidateQueries({
        queryKey: ["field-access", "info", existingUserId],
      });
    },
  });

  function clearCreateError() {
    if (create.isError) create.reset();
  }

  function changeMode(value: string) {
    const nextMode = value as AccessMode;
    setMode(nextMode);
    setExistingUserId("");
    setFullName("");
    setPhone("");
    setEmail("");
    setProjectIds(null);
    setManyChoice(null);
    setResult(null);
    create.reset();
  }

  function chooseExistingUser(userId: string) {
    const selected = fieldUsers.data?.results.find((user) => user.id === userId);
    setExistingUserId(userId);
    setPhone(toMobileSubscriberDigits(selected?.phone ?? ""));
    setProjectIds(null);
    setManyChoice(null);
    create.reset();
  }

  function chooseProject(id: string) {
    clearCreateError();
    savePlaces.reset();
    setProjectIds(
      !mayMany
        ? [id]
        : selectedProjectIds.includes(id)
          ? selectedProjectIds.filter((row) => row !== id)
          : [...selectedProjectIds, id],
    );
  }

  async function copy(value: string, kind: "link" | "pin" | "all") {
    await navigator.clipboard.writeText(value);
    setCopied(kind);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{result ? t("resultTitle") : t("title")}</DialogTitle>
          <DialogDescription>
            {result ? (phoneSignedIn ? follows("forNewPhone") : t("resultDescription")) : t("description")}
          </DialogDescription>
        </DialogHeader>

        {result && phoneSignedIn && (
          <p
            className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-3 text-base font-medium leading-7"
            data-testid="field-access-phone-follows"
          >
            <CheckCircle2 className="mt-1 size-5 shrink-0 text-success" />
            {moved ? follows("autoMoves") : follows("keepsWorking")}
          </p>
        )}

        {result ? (
          <div className="grid gap-4 sm:grid-cols-[12.5rem_minmax(0,1fr)]">
            <div className="grid content-start justify-center gap-2">
              <div className="grid size-50 place-items-center rounded-lg border bg-paper p-2">
                <QRCodeCanvas
                  value={result.activation_url}
                  size={180}
                  level="H"
                  marginSize={1}
                  title={t("qrTitle")}
                />
              </div>
              <p className="text-center text-xs text-muted-foreground">
                {result.full_name}
              </p>
            </div>

            <div className="min-w-0 space-y-4">
              <FieldWrapper label={t("activationLink")}>
                <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3">
                  <code className="min-w-0 flex-1 break-all text-xs leading-5">
                    {result.activation_url}
                  </code>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    title={t("copyLink")}
                    onClick={() => void copy(result.activation_url, "link")}
                  >
                    {copied === "link" ? <CheckCircle2 /> : <Copy />}
                  </Button>
                </div>
              </FieldWrapper>

              <FieldWrapper label={t("pin")}>
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1 rounded-lg border bg-muted/30 px-4 py-3 text-center font-mono text-2xl font-semibold tabular-nums tracking-[0.2em]">
                    {result.pin}
                  </div>
                  <Button
                    size="icon"
                    variant="outline"
                    title={t("copyPin")}
                    onClick={() => void copy(result.pin, "pin")}
                  >
                    {copied === "pin" ? <CheckCircle2 /> : <Copy />}
                  </Button>
                </div>
              </FieldWrapper>

              <div className="grid gap-3 rounded-lg border px-3 py-2 text-sm sm:grid-cols-2">
                <div>
                  <p className="font-medium">{t("linkExpiresAt")}</p>
                  <p className="mt-1 text-muted-foreground">
                    {new Date(result.invitation_expires_at).toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{t("linkNote")}</p>
                </div>
                <div>
                  <p className="font-medium">{t("pinExpiresAt")}</p>
                  <p className="mt-1 text-muted-foreground">
                    {t("idleRule", { days: result.idle_days })}
                  </p>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t("expiryHelp")}</p>

              <Button
                className="w-full"
                onClick={() =>
                  void copy(
                    `${t("activationLink")}: ${result.activation_url}\n${t("pin")}: ${result.pin}`,
                    "all",
                  )
                }
              >
                {copied === "all" ? <CheckCircle2 /> : <Copy />}
                {copied === "all" ? t("copied") : t("copyAll")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {!initialUser && (
              <Tabs
                value={mode}
                onValueChange={changeMode}
                className="sm:col-span-2"
              >
                <TabsList className="grid h-10 w-full grid-cols-2">
                  <TabsTrigger value="new">
                    <UserRoundPlus />
                    {t("modeNew")}
                  </TabsTrigger>
                  <TabsTrigger value="existing">
                    <UserRoundCheck />
                    {t("modeExisting")}
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            )}

            {mode === "new" ? (
              <FieldWrapper
                label={t("fullName")}
                required
                error={fieldErrors?.fieldError("full_name")}
              >
                <Input
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    clearCreateError();
                  }}
                  autoComplete="off"
                  aria-invalid={Boolean(fieldErrors?.fieldError("full_name"))}
                />
              </FieldWrapper>
            ) : initialUser ? (
              <div className="rounded-lg border bg-muted/20 px-3 py-2.5 sm:col-span-2">
                <p className="text-sm font-medium">{initialUser.full_name}</p>
              </div>
            ) : (
              <FieldWrapper
                label={t("existingStaff")}
                required
                className="sm:col-span-2"
              >
                <Select value={existingUserId} onValueChange={chooseExistingUser}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue placeholder={t("selectStaff")} />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    {(fieldUsers.data?.results ?? []).map((user) => (
                        <SelectItem key={user.id} value={user.id}>
                          {user.full_name} / {user.phone || user.email}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <QueryFailedNote className="mt-2" query={roles} what={t("what.roles")} />
                <QueryFailedNote className="mt-2" query={fieldUsers} what={t("what.staff")} />
                {fieldUsers.isSuccess &&
                  (fieldUsers.data?.results ?? []).length === 0 && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      {t("noExistingStaff")}
                    </p>
                  )}
              </FieldWrapper>
            )}
            {mode === "new" ? (
              <FieldWrapper
                label={t("phone")}
                required
                error={phoneError}
                hint={t("phoneHint")}
              >
                <div
                  className={cn(
                    "flex h-10 overflow-hidden rounded-lg border border-input bg-field pointer-coarse:h-11 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
                    phoneError &&
                      "border-destructive ring-3 ring-destructive/20",
                  )}
                >
                  <span className="flex items-center border-r border-input bg-muted/40 px-3 text-sm font-medium text-muted-foreground">
                    +60
                  </span>
                  <Input
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={phoneDigits}
                    onChange={(event) => {
                      setPhone(
                        toMobileSubscriberDigits(event.target.value).slice(0, 10),
                      );
                      clearCreateError();
                    }}
                    autoComplete="tel-national"
                    placeholder="123456789"
                    className="h-full rounded-none border-0 bg-transparent focus-visible:ring-0"
                    aria-invalid={Boolean(phoneError)}
                  />
                </div>
                {holder && <StopDriverLinkButton holder={holder} onStopped={() => create.mutate()} />}
              </FieldWrapper>
            ) : (
              // 现有现场人员: the same refusal under the (fixed) number - it
              // showed nothing at all before (客户 12-03 事项 22).
              <FieldWrapper label={t("phone")} error={phoneError} className="sm:col-span-2">
                <Input
                  type="tel"
                  value={accessInfo.data?.phone ?? canonicalPhone}
                  disabled
                  aria-invalid={Boolean(phoneError)}
                />
                {holder && <StopDriverLinkButton holder={holder} onStopped={() => create.mutate()} />}
              </FieldWrapper>
            )}
            {mode === "new" && (gateGuardRole || operatorRole) && (
              <FieldWrapper label={t("role")} hint={t("roleHint")} className="sm:col-span-2">
                <div className="grid grid-cols-3 gap-2">
                  {FIELD_ROLE_CODES.filter(
                    (code) =>
                      code === "site_staff" ||
                      (code === "gate_guard" && gateGuardRole) ||
                      (code === "equipment_operator" && operatorRole),
                  ).map((code) => (
                    <Button
                      key={code}
                      type="button"
                      variant={fieldRole === code ? "default" : "outline"}
                      className="h-auto min-h-10 whitespace-normal px-2 leading-tight"
                      onClick={() => setFieldRole(code)}
                    >
                      {roleName(code)}
                    </Button>
                  ))}
                </div>
              </FieldWrapper>
            )}
            {mode === "new" && (
              <FieldWrapper
                label={t("email")}
                optional={t("optional")}
                error={fieldErrors?.fieldError("email")}
                hint={t("emailHint")}
                className="sm:col-span-2"
              >
                <Input
                  type="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    clearCreateError();
                  }}
                  autoComplete="off"
                  aria-invalid={Boolean(fieldErrors?.fieldError("email"))}
                />
              </FieldWrapper>
            )}
            {mode === "new" && (
              <EmployerCompanyField
                draft={employer}
                onChange={(next) => {
                  setEmployer(next);
                  clearCreateError();
                }}
                error={fieldErrors?.fieldError("employer_company_key")}
              />
            )}
            {mode === "existing" && chosenStaff && (
              <ExistingEmployer
                key={chosenStaff.id}
                person={chosenStaff}
                company={platformCompany}
                closedReason={accountsReason}
              />
            )}
            {mode === "existing" && (
              <p className="rounded-lg border border-info/25 bg-info/8 px-3 py-2.5 text-sm text-foreground sm:col-span-2">
                {t("existingHelp")}
              </p>
            )}
            {(mode === "new" || existingUserId) && (
              <FieldWrapper
                label={t("projects")}
                required
                error={fieldErrors?.fieldError("project_ids")}
                hint={mayMany ? manyWords("pickHint") : t("oneProjectHint")}
                className="sm:col-span-2"
              >
                {isHeadOffice && (
                  <label
                    className="mb-2 flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5"
                    data-testid="field-access-many"
                  >
                    <input
                      type="checkbox"
                      className="mt-1 size-4 shrink-0"
                      checked={mayMany}
                      onChange={(event) => {
                        clearCreateError();
                        savePlaces.reset();
                        setManyChoice(event.target.checked);
                        setProjectIds(event.target.checked ? selectedProjectIds : null);
                      }}
                    />
                    <span>
                      <span className="block text-sm font-medium">{manyWords("allow")}</span>
                      <span className="block text-xs text-muted-foreground">{manyWords("allowHelp")}</span>
                    </span>
                  </label>
                )}
                {onSeveral && chosen === null && (
                  <p
                    role="alert"
                    className="mb-2 rounded-lg border border-warning/40 bg-warning/5 px-3 py-2 text-sm font-medium text-foreground"
                    data-testid="field-access-on-several"
                  >
                    {t("onTwoProjects", { count: currentOpen.length })}
                  </p>
                )}
                <div
                  role={mayMany ? "group" : "radiogroup"}
                  aria-label={t("projects")}
                  className={cn(
                    "max-h-56 overflow-y-auto rounded-lg border",
                    fieldErrors?.fieldError("project_ids") &&
                      "border-destructive",
                  )}
                >
                  {projectOptions.map((project) => (
                    <label
                      key={project.id}
                      className="flex min-h-11 cursor-pointer items-center gap-3 border-b px-3 py-2 last:border-b-0 hover:bg-muted/40"
                    >
                      <input
                        type={mayMany ? "checkbox" : "radio"}
                        name="field-access-project"
                        className="size-4 shrink-0"
                        value={project.id}
                        checked={selectedProjectIds.includes(project.id)}
                        disabled={accessInfo.isLoading || accessInfo.isError}
                        onChange={() => chooseProject(project.id)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {project.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">
                          {project.code}
                        </span>
                      </span>
                    </label>
                  ))}
                  {projects.isSuccess &&
                    (projects.data?.results.length ?? 0) === 0 && (
                      <p className="p-4 text-center text-sm text-muted-foreground">
                        {t("noProjects")}
                      </p>
                    )}
                </div>
                {savesPlaces && (
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      data-testid="field-access-save-places"
                      requires={[[selectedProjectIds.length, t("projects")]]}
                      disabled={savePlaces.isPending || Boolean(accountsReason)}
                      disabledReason={accountsReason}
                      onClick={() => savePlaces.mutate()}
                    >
                      {manyWords("save")}
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      {savePlaces.isSuccess ? manyWords("saved") : manyWords("saveHelp")}
                    </span>
                  </div>
                )}
                {savePlaces.isError && (
                  <p role="alert" className="mt-2 text-sm font-medium text-destructive">
                    {savePlaces.error instanceof ApiError
                      ? savePlaces.error.fieldError("project_ids") ?? savePlaces.error.message
                      : t("createError")}
                  </p>
                )}
                <QueryFailedNote className="mt-2" query={projects} what={t("what.projects")} />
                <QueryFailedNote className="mt-2" query={accessInfo} what={t("what.accessInfo")} />
              </FieldWrapper>
            )}
            {create.isError && !firstFieldError && !holder && (
              <p className="text-sm font-medium text-destructive sm:col-span-2">
                {fieldErrors?.message ?? t("createError")}
              </p>
            )}
          </div>
        )}

        {!result && <PlatformReasonLine text={accountsReason} />}

        {mode === "existing" && existingUserId && !result && (
          <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-3">
            <p className="text-sm font-medium">{t("unbind.title")}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {t("unbind.help")}
            </p>
            {accessInfo.data?.places && (
              <SignedInPlaces
                places={accessInfo.data.places}
                limit={accessInfo.data.places_limit ?? 3}
              />
            )}
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={unbind.isPending || Boolean(accountsReason)}
              disabledReason={accountsReason}
              onClick={() => setUnbinding(true)}
            >
              <Smartphone className="size-4" />
              {t("unbind.action")}
            </Button>
          </div>
        )}

        {unbinding && (
          <ConfirmDialog
            open
            onOpenChange={(next) => !next && setUnbinding(false)}
            title={t("unbind.title")}
            description={t("unbind.confirm")}
            confirmLabel={t("unbind.action")}
            isPending={unbind.isPending}
            onConfirm={() => unbind.mutate()}
          />
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {result ? t("close") : t("cancel")}
          </Button>
          {!result && (
            <Button requires={mode === "existing" ? [[existingUserId, t("existingStaff")], [selectedProjectIds.length, t("projects")]] : [[fullName, t("fullName")], [phone, t("phone")], [selectedProjectIds.length, t("projects")]]}
                    disabled={create.isPending || Boolean(accountsReason)} disabledReason={accountsReason} onClick={() => create.mutate()}>
              {create.isPending ? (
                <Smartphone />
              ) : mode === "existing" ? (
                <RefreshCw />
              ) : (
                <UserRoundPlus />
              )}
              {t(mode === "existing" ? "reissue" : "create")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Where this person is signed in now: each browser or home-screen app is one
 * place, up to the limit; signing in one more signs out the place used
 * longest ago (Lucas 2026-10-23).
 */
/**
 * 「人员所属雇主」 of a phone account already made (JB379 / JB380): changed here,
 * on its own 【保存雇主】 - read only by 人工费用; the account's company,
 * permissions and projects do not move.
 */
function ExistingEmployer({
  person,
  company,
  closedReason,
}: {
  person: FieldStaffRow;
  company?: string;
  closedReason?: string;
}) {
  const t = useTranslations("jb379.employer");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<EmployerDraft>(() =>
    employerDraftOf(person.employer_company_key, person.employer_company_name),
  );
  const save = useMutation({
    mutationFn: () => setFieldStaffEmployer(person.id, employerKeyOf(draft)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["field-access", "staff"] });
    },
  });
  const dirty = employerKeyOf(draft) !== (person.employer_company_key ?? "");
  const error = save.error instanceof ApiError ? save.error.fieldError("employer_company_key") ?? save.error.message : undefined;
  return (
    <div className="space-y-2 sm:col-span-2" data-testid="field-access-employer">
      <EmployerCompanyField
        draft={draft}
        onChange={(next) => {
          setDraft(next);
          if (save.isError) save.reset();
        }}
        error={error}
        company={company}
        disabled={Boolean(closedReason)}
      />
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!dirty || save.isPending || Boolean(closedReason)}
        disabledReason={closedReason}
        onClick={() => save.mutate()}
        data-testid="field-access-employer-save"
      >
        {t("save")}
      </Button>
    </div>
  );
}

function SignedInPlaces({ places, limit }: { places: FieldPlace[]; limit: number }) {
  const t = useTranslations("fieldAccessAdmin");
  const format = useFormatter();
  return (
    <div className="mt-2 rounded-md border bg-background p-2 text-xs">
      <p className="font-medium">
        {t("places.title", { count: places.length, limit })}
      </p>
      {places.length === 0 ? (
        <p className="mt-1 text-muted-foreground">{t("places.none")}</p>
      ) : (
        <ul className="mt-1 grid gap-1">
          {places.map((place) => (
            <li
              key={`${place.bound_at}-${place.user_agent}`}
              className="flex flex-wrap items-center justify-between gap-x-3"
            >
              <span>{placeName(place, t)}</span>
              <span className="text-muted-foreground">
                {t("places.lastSeen", {
                  time: format.dateTime(new Date(place.last_seen_at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }),
                })}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1 text-muted-foreground">{t("places.help", { limit })}</p>
    </div>
  );
}

function placeName(
  place: FieldPlace,
  t: ReturnType<typeof useTranslations<"fieldAccessAdmin">>,
): string {
  if (place.kind === "app") return t("places.app");
  if (/WhatsApp/.test(place.user_agent)) return "WhatsApp";
  switch (detectInstallEnvironment({ userAgent: place.user_agent })) {
    case "ios-safari":
      return "Safari";
    case "ios-chrome":
      return "Chrome";
    case "ios-in-app":
      return t("places.inApp");
    case "android":
      return "Android";
    case "desktop-chromium":
      return t("places.computer");
    default:
      return t("places.browser");
  }
}
