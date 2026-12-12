"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Check, Pencil, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { toggleModule } from "@/components/companies/company-modules-panel";
import { CompanyReviewTabs } from "@/components/companies/company-review-tabs";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable } from "@/components/shared/data-table";
import {
  FieldWrapper,
  ListHeader,
  QueryFailedNote,
  ReadField,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import { useDateFormat } from "@/lib/dates";
import { localToday } from "@/lib/local-date";
import { saveRefusalLine } from "@/lib/save-refusal";
import {
  approveSignup,
  getSignupApplication,
  getSignupApplications,
  getSignupTrialSetting,
  rejectSignup,
  setSignupAutoOpen,
  setSignupTrialDays,
  type SignupApplication,
  type SignupStatus,
  type SignupTrialSetting,
} from "@/services/signup.service";
import { getSubscriptionPlans } from "@/services/subscription.service";

export const SIGNUP_TABS: SignupStatus[] = ["PENDING", "APPROVED", "REJECTED"];

/** The trial's last day for `days` days from `today` (today is day 1), as the server counts. */
export function trialLastDay(today: string, days: number): string {
  const [year, month, day] = today.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + Math.max(days, 1) - 1));
  return date.toISOString().slice(0, 10);
}

/**
 * 注册申请 (JB339, 客户 12-03 事项 17; Lucas 12-04 「做B」): the contractors who
 * signed up on their own, waiting for MSE. 待审核 / 已通过 / 已拒绝, newest
 * first, searched by company, e-mail or phone. A row opens everything the
 * applicant filled in; 【通过】 (with the sign-off PIN) opens the company on a
 * trial, 【拒绝】 mails the reason.
 */
export function SignupApplications() {
  const t = useTranslations("jb339.admin");
  const common = useTranslations("common");
  const df = useDateFormat();
  const { can } = useAuth();
  const searchParams = useSearchParams();
  const list = useListQuery(["status"]);
  const status = (SIGNUP_TABS as string[]).includes(list.filters.status ?? "")
    ? (list.filters.status as SignupStatus)
    : "PENDING";
  const applications = useQuery({
    queryKey: ["signup-applications", list.query, status],
    queryFn: () => getSignupApplications({ ...list.query, status }),
  });
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get("open"));
  const rows = applications.data?.results ?? [];
  const onPage = rows.find((row) => row.id === openId) ?? null;
  // The bell's link (「新的注册申请」) or the company page's may name one that
  // is not on the page shown: read it on its own.
  const single = useQuery({
    queryKey: ["signup-applications", "one", openId],
    queryFn: () => getSignupApplication(openId ?? ""),
    enabled: Boolean(openId) && !onPage && applications.isFetched,
  });
  const opened = onPage ?? (single.data?.id === openId ? single.data : null);

  const columns = useMemo<ColumnDef<SignupApplication, unknown>[]>(
    () => [
      {
        accessorKey: "submitted_at",
        meta: { label: t("field.submittedAt") },
        header: () => t("field.submittedAt"),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.submitted_at ? df.dateTime(row.original.submitted_at) : common("emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "company_name",
        meta: { label: t("field.companyName") },
        header: () => t("field.companyName"),
        cell: ({ row }) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-medium">{row.original.company_name}</span>
            {row.original.possible_duplicate && <StatusBadge label={t("duplicate")} tone="warning" />}
          </span>
        ),
      },
      {
        accessorKey: "contact_name",
        meta: { label: t("field.contactName") },
        header: () => t("field.contactName"),
        cell: ({ row }) => (
          <div>
            <p>{row.original.contact_name}</p>
            <p className="text-xs text-muted-foreground">{row.original.phone}</p>
          </div>
        ),
      },
      {
        accessorKey: "email",
        meta: { label: t("field.email") },
        header: () => t("field.email"),
        cell: ({ row }) => <span className="[overflow-wrap:anywhere]">{row.original.email}</span>,
      },
      {
        id: "decision",
        meta: { label: t("field.decision") },
        header: () => t("field.decision"),
        cell: ({ row }) => <DecisionLine row={row.original} />,
      },
    ],
    [common, df, t],
  );

  const counts = applications.data?.counts;
  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      {/* JB348 (客户 12-07 事项 13 第 4 点): the same tabs as 公司审核. */}
      <CompanyReviewTabs active="signups" />
      <ListHeader title={t("title")} subtitle={t("subtitle")} action={
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <AutoOpenSetting />
            <TrialDaysSetting />
          </div>
        }
      />
      <QueryFailedNote query={single} what={t("title")} />
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={applications.data?.count ?? 0}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={applications.isLoading}
        isError={applications.isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey="admin-signup-applications"
        searchPlaceholder={t("searchPlaceholder")}
        filterPills={SIGNUP_TABS.map((tab) => ({
          key: tab,
          label: counts ? t("tabCount", { tab: t(`tab.${tab}`), count: counts[tab] }) : t(`tab.${tab}`),
          active: status === tab,
          onSelect: () => list.setFilter("status", tab === "PENDING" ? undefined : tab),
        }))}
        onRowClick={(row) => setOpenId(row.id)}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />
      {opened && (
        <ApplicationDialog
          key={opened.id}
          application={opened}
          canDecide={can("company.create")}
          onClose={() => setOpenId(null)}
        />
      )}
    </div>
  );
}

function DecisionLine({ row }: { row: SignupApplication }) {
  const t = useTranslations("jb339.admin");
  // JB398: 已通过 by 「注册自动开通」 says so instead of a name.
  const opened = useTranslations("jb398.admin");
  const df = useDateFormat();
  if (row.status === "PENDING") return <StatusBadge label={t("tab.PENDING")} tone="warning" />;
  return (
    <div className="space-y-0.5 text-xs">
      <StatusBadge label={t(`tab.${row.status}`)} tone={row.status === "APPROVED" ? "positive" : "danger"} />
      <p className="text-muted-foreground">
        {row.decided_at ? df.dateTime(row.decided_at) : ""}{" "}
        {row.opened_automatically ? opened("systemOpened") : (row.decided_by_name ?? "")}
      </p>
      {row.status === "APPROVED" && row.trial_ends_on && (
        <p>{t("trialUntil", { date: df.date(row.trial_ends_on) })}</p>
      )}
      {row.status === "REJECTED" && <p className="text-destructive">{row.reject_reason}</p>}
    </div>
  );
}

/**
 * JB398 (客户 12-12 事项 1; Lucas 12-12 「MSE 可以选开关」): 「注册自动开通」.
 * On (the default), a sign-up opens its trial the moment it is sent and
 * shows here under 已通过 as 「系统自动开通」; off, every sign-up waits for
 * 【通过】 as before. The same switch is in 系统设置 › SaaS.
 */
function AutoOpenSetting() {
  const t = useTranslations("jb398.admin");
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const setting = useQuery({ queryKey: ["signup-applications", "setting"], queryFn: getSignupTrialSetting });
  const save = useMutation({
    mutationFn: (on: boolean) => setSignupAutoOpen(on),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["signup-applications"] });
      void queryClient.invalidateQueries({ queryKey: ["platform-config-catalogue"] });
    },
  });
  if (setting.isError) return <QueryFailedNote query={setting} what={t("autoOpen")} />;
  if (!setting.data) return null;
  const on = setting.data.auto_open !== false;
  return (
    <div className="flex max-w-md flex-col gap-1 text-sm sm:items-end" data-signup-auto-open={on ? "on" : "off"}>
      <label className="flex items-center gap-2">
        <span className="font-medium">{t("autoOpen")}</span>
        {/* Only who may 【通过】 may switch it; others just read it. */}
        {can("company.create") && (
          <Switch
            checked={on}
            disabled={save.isPending}
            onCheckedChange={(checked) => save.mutate(checked)}
            aria-label={t("autoOpen")}
          />
        )}
        <span>{on ? t("on") : t("off")}</span>
      </label>
      <p className="text-xs text-muted-foreground sm:text-right">{on ? t("onHelp") : t("offHelp")}</p>
      {save.isError && (
        <p className="text-xs text-destructive">{saveRefusalLine(save.error, t("notSaved"))}</p>
      )}
    </div>
  );
}

/** 「新申请默认试用 N 天」 with 【修改】 (系统设置 「自助注册试用天数」). */
function TrialDaysSetting() {
  const t = useTranslations("jb339.admin");
  const common = useTranslations("common");
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const setting = useQuery({ queryKey: ["signup-applications", "setting"], queryFn: getSignupTrialSetting });
  const [editing, setEditing] = useState(false);
  const [days, setDays] = useState("");
  const save = useMutation({
    mutationFn: () => setSignupTrialDays(Number(days)),
    onSuccess: () => {
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ["signup-applications"] });
    },
  });
  const valid = /^\d+$/.test(days) && Number(days) >= 1 && Number(days) <= 365;
  if (setting.isError) return <QueryFailedNote query={setting} what={t("trialDaysLabel")} />;
  if (!setting.data) return null;
  if (!editing) {
    return (
      <div className="flex items-center gap-2 text-sm" data-signup-trial-days={setting.data.trial_days}>
        <span>{t("trialDays", { days: setting.data.trial_days })}</span>
        {can("company.create") && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setDays(String(setting.data.trial_days));
              setEditing(true);
            }}
          >
            <Pencil className="size-3.5" />
            {common("edit")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-2">
      <FieldWrapper label={t("trialDaysLabel")} required error={save.isError ? (saveRefusalLine(save.error, t("notDone")) ?? undefined) : undefined}>
        <Input type="number" min={1} max={365} value={days} onChange={(event) => setDays(event.target.value)} className="w-28" />
      </FieldWrapper>
      <Button
        type="button"
        size="sm"
        disabled={!valid || save.isPending}
        disabledReason={!valid ? t("trialDaysRange") : undefined}
        requires={[[days, t("trialDaysLabel")]]}
        onClick={() => save.mutate()}
      >
        {common("save")}
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
        {common("cancel")}
      </Button>
    </div>
  );
}

function ApplicationDialog({
  application,
  canDecide,
  onClose,
}: {
  application: SignupApplication;
  canDecide: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("jb339.admin");
  const common = useTranslations("common");
  const root = useTranslations();
  const df = useDateFormat();
  const [mode, setMode] = useState<"view" | "approve" | "reject">("view");
  const empty = common("emptyValue");
  // JB357 (客户 12-07 事项 10 第 10 点 「保留客户同意时间及条款版本记录」).
  const agreedAt = df.dateTime(application.agreed_terms_at);
  const count = (value: number | null) => (value === null ? empty : String(value));

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{application.company_name}</DialogTitle>
          <DialogDescription>{t("dialogDescription")}</DialogDescription>
        </DialogHeader>

        {application.possible_duplicate && (
          <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm" data-signup-duplicate>
            {t("duplicateNote", { names: application.duplicate_names.join("；") })}
          </p>
        )}

        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          <ReadField label={t("field.companyName")} value={application.company_name} />
          {/* JB385 (客户 12-09 事项 2): the 业务类型 the applicant chose. */}
          <ReadField
            label={root("jb385.field")}
            value={<span data-signup-business-line={application.business_line ?? ""}>{root(`jb385.line.${application.business_line || "none"}`)}</span>}
          />
          <ReadField label={t("field.registrationNo")} value={application.registration_no || empty} />
          <ReadField label={t("field.contactName")} value={application.contact_name} />
          <ReadField label={t("field.designation")} value={application.designation || empty} />
          <ReadField label={t("field.phone")} value={<a className="text-primary hover:underline" href={`tel:${application.phone}`}>{application.phone}</a>} />
          <ReadField label={t("field.email")} value={<a className="text-primary hover:underline [overflow-wrap:anywhere]" href={`mailto:${application.email}`}>{application.email}</a>} />
          <ReadField label={t("field.address")} value={application.address || empty} />
          <ReadField label={t("field.state")} value={application.state || empty} />
          <ReadField label={t("field.projectCount")} value={count(application.project_count)} />
          <ReadField label={t("field.staffCount")} value={count(application.staff_count)} />
          <ReadField label={t("field.submittedAt")} value={application.submitted_at ? df.dateTime(application.submitted_at) : empty} />
          <ReadField
            label={t("field.agreedAt")}
            value={
              application.terms_version
                ? root("jb357.admin.agreedValue", { time: agreedAt, version: application.terms_version })
                : agreedAt
            }
          />
          <ReadField label={t("field.decision")} value={<DecisionLine row={application} />} />
          {application.company && (
            <ReadField
              label={t("field.company")}
              value={
                <Link className="text-primary hover:underline" href={`/companies/${application.company}`}>
                  {application.company_code} {application.company_name}
                </Link>
              }
            />
          )}
        </div>

        {mode === "approve" && <ApproveForm application={application} onDone={onClose} onCancel={() => setMode("view")} />}
        {mode === "reject" && <RejectForm application={application} onDone={onClose} onCancel={() => setMode("view")} />}

        {mode === "view" && (
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              {common("close")}
            </Button>
            {application.status === "PENDING" && canDecide && (
              <>
                <Button variant="destructive" onClick={() => setMode("reject")} data-signup-reject>
                  <X className="size-4" />
                  {t("reject")}
                </Button>
                <Button onClick={() => setMode("approve")} data-signup-approve>
                  <Check className="size-4" />
                  {t("approve")}
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/**
 * The modules 【通过】 starts switched off (JB385): the ones the application's
 * 业务类型 leaves out - none for 建筑工程管理 or 「未设定」.
 */
export function startingDisabled(
  setting: Pick<SignupTrialSetting, "business_line_disabled"> | undefined,
  line: string | undefined,
): string[] {
  return setting?.business_line_disabled?.[line ?? ""] ?? [];
}

function ApproveForm({
  application,
  onDone,
  onCancel,
}: {
  application: SignupApplication;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("jb339.admin");
  const root = useTranslations();
  const common = useTranslations("common");
  const df = useDateFormat();
  const queryClient = useQueryClient();
  const setting = useQuery({ queryKey: ["signup-applications", "setting"], queryFn: getSignupTrialSetting });
  const plans = useQuery({
    queryKey: ["subscription-plans", "options"],
    queryFn: () => getSubscriptionPlans({ page_size: 100, sort_by: "sort_order" }, { silent: true }),
  });
  const contractorPlans = (plans.data?.results ?? []).filter(
    (plan) => plan.is_active && plan.is_public && plan.audience === "CONTRACTOR",
  );
  const [plan, setPlan] = useState<string | null>(null);
  const [byDate, setByDate] = useState(false);
  const [days, setDays] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState("");
  // JB385 (Lucas 12-09): the ticks start from the application's 业务类型 until
  // MSE changes one.
  const [changed, setDisabled] = useState<string[] | null>(null);
  const disabled = changed ?? startingDisabled(setting.data, application.business_line);
  const [note, setNote] = useState("");
  const chosenPlan = plan ?? setting.data?.default_plan ?? contractorPlans[0]?.id ?? "";
  const chosenDays = days ?? String(setting.data?.trial_days ?? 30);
  const today = localToday();
  const lastDay = byDate ? endsOn : trialLastDay(today, Number(chosenDays) || 1);
  const daysValid = /^\d+$/.test(chosenDays) && Number(chosenDays) >= 1 && Number(chosenDays) <= 365;
  const dateValid = endsOn !== "" && endsOn >= today;

  const approve = useMutation({
    mutationFn: () =>
      approveSignup(application.id, {
        plan: chosenPlan || null,
        trial_days: byDate ? null : Number(chosenDays),
        trial_ends_on: byDate ? endsOn : null,
        // A module of a package chosen before is not this one's to switch off.
        disabled_modules: disabled.filter((key) => choices.includes(key)),
        note: note.trim(),
      }),
    onSuccess: (answer) => {
      void queryClient.invalidateQueries({ queryKey: ["signup-applications"] });
      void queryClient.invalidateQueries({ queryKey: ["companies"] });
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      // The company is open either way; MSE is told when the applicant was
      // not e-mailed, so somebody phones them instead.
      if (answer.email_sent) toast.success(t("approved"));
      else toast.warning(t("approvedNoEmail", { phone: application.phone }));
      onDone();
    },
  });
  const label = (key: string) =>
    root.has(`subscriptions.featureName.${key}`)
      ? root(`subscriptions.featureName.${key}`)
      : root.has(`nav.${key}`)
        ? root(`nav.${key}`)
        : key;
  // Only the chosen package's modules (walk 12-04: a contractor trial listed
  // and ticked recycling menus the package does not have).
  const choices = setting.data?.plan_modules?.[chosenPlan] ?? setting.data?.module_choices ?? [];
  const off = new Set(disabled);

  return (
    <section className="space-y-4 rounded-lg border p-4" data-signup-approve-form>
      <h3 className="text-sm font-semibold">{t("approveTitle")}</h3>
      <p className="text-sm text-muted-foreground">{t("approveHelp")}</p>
      <QueryFailedNote query={setting} what={t("trialDaysLabel")} />
      <FieldWrapper label={t("field.plan")} required>
        <select className="native-control" value={chosenPlan} onChange={(event) => setPlan(event.target.value)}>
          {contractorPlans.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.name} ({candidate.code})
            </option>
          ))}
        </select>
        <QueryFailedNote query={plans} what={t("field.plan")} />
      </FieldWrapper>
      <div className="grid grid-cols-2 gap-1 rounded-lg border p-1">
        <Button type="button" size="sm" variant={!byDate ? "secondary" : "ghost"} onClick={() => setByDate(false)}>
          {t("byDays")}
        </Button>
        <Button type="button" size="sm" variant={byDate ? "secondary" : "ghost"} onClick={() => setByDate(true)}>
          {t("byDate")}
        </Button>
      </div>
      {byDate ? (
        <FieldWrapper label={t("field.trialEndsOn")} required>
          <Input type="date" min={today} value={endsOn} onChange={(event) => setEndsOn(event.target.value)} />
        </FieldWrapper>
      ) : (
        <FieldWrapper label={t("trialDaysLabel")} required hint={t("trialUntil", { date: df.date(lastDay) })}>
          <Input type="number" min={1} max={365} value={chosenDays} onChange={(event) => setDays(event.target.value)} />
        </FieldWrapper>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("modulesTitle")}</p>
        <p className="text-xs text-muted-foreground">{t("modulesHelp")}</p>
        {application.business_line ? (
          <p className="text-sm text-muted-foreground" data-signup-ticks-from={application.business_line}>
            {root("jb385.ticksFrom", { line: root(`jb385.line.${application.business_line}`) })}
          </p>
        ) : null}
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
          {choices.map((key) => (
            <label key={key} className="flex items-start gap-2 text-sm" data-module={key}>
              <Checkbox
                checked={!off.has(key)}
                onCheckedChange={(next) => setDisabled(toggleModule(disabled, key, next === true, choices))}
              />
              <span>{label(key)}</span>
            </label>
          ))}
        </div>
      </div>
      <FieldWrapper label={t("field.note")} optional={common("optional")}>
        <Textarea rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      {approve.isError && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {saveRefusalLine(approve.error, t("notDone"))}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          {common("back")}
        </Button>
        <Button
          onClick={() => approve.mutate()}
          disabled={approve.isPending || (byDate ? !dateValid : !daysValid)}
          disabledReason={byDate ? (dateValid ? undefined : t("dateRange")) : daysValid ? undefined : t("trialDaysRange")}
          requires={[
            [chosenPlan, t("field.plan")],
            [byDate ? endsOn : chosenDays, byDate ? t("field.trialEndsOn") : t("trialDaysLabel")],
          ]}
          data-signup-confirm-approve
        >
          <Check className="size-4" />
          {t("approveConfirm", { date: lastDay ? df.date(lastDay) : "" })}
        </Button>
      </div>
    </section>
  );
}

function RejectForm({
  application,
  onDone,
  onCancel,
}: {
  application: SignupApplication;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("jb339.admin");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const reject = useMutation({
    mutationFn: () => rejectSignup(application.id, reason.trim()),
    onSuccess: (answer) => {
      void queryClient.invalidateQueries({ queryKey: ["signup-applications"] });
      if (answer.email_sent) toast.success(t("rejected"));
      else toast.warning(t("rejectedNoEmail", { phone: application.phone }));
      onDone();
    },
  });
  return (
    <section className="space-y-3 rounded-lg border border-destructive/30 p-4" data-signup-reject-form>
      <h3 className="text-sm font-semibold">{t("rejectTitle")}</h3>
      <FieldWrapper label={t("field.rejectReason")} required hint={t("rejectHelp")}>
        <Textarea rows={3} value={reason} onChange={(event) => setReason(event.target.value)} />
      </FieldWrapper>
      {reject.isError && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">
          {saveRefusalLine(reject.error, t("notDone"))}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>
          {common("back")}
        </Button>
        <Button
          variant="destructive"
          onClick={() => reject.mutate()}
          disabled={reject.isPending}
          requires={[[reason.trim(), t("field.rejectReason")]]}
        >
          <X className="size-4" />
          {t("rejectConfirm")}
        </Button>
      </div>
    </section>
  );
}
