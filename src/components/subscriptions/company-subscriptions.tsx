"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  BadgeCheck,
  CalendarClock,
  CalendarPlus,
  CirclePause,
  CirclePlay,
  EllipsisVertical,
  Filter,
  LayoutGrid,
  SlidersHorizontal,
  SquarePen,
  UserRoundCog,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { CompanyModulesDialog } from "@/components/companies/company-modules-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ExportButton } from "@/components/shared/export-button";
import { QueryFailedNote, StatusBadge, TypeBadge } from "@/components/shared/page-primitives";
import {
  SubscriptionActionDialog,
  type SubscriptionActionMode,
} from "@/components/subscriptions/subscription-action-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useListQuery } from "@/hooks/use-list-query";
import type {
  CompanySubscription,
  SubscriptionState,
} from "@/interfaces/subscription";
import { TrialStateBadge } from "@/components/subscriptions/trial-state-badge";
import { TraceLink } from "@/components/shared/trace-link";
import { useDateFormat } from "@/lib/dates";
import {
  exportSubscriptions,
  getSubscriptionPlans,
  getSubscriptions,
} from "@/services/subscription.service";

const FILTER_KEYS = ["state", "company_type", "plan", "expires_after", "expires_before"];
const STATES: SubscriptionState[] = [
  "NOT_STARTED",
  "ACTIVE",
  "EXPIRING_SOON",
  "EXPIRED",
  "PAUSED",
];
const TONES: Record<SubscriptionState, "positive" | "warning" | "danger" | "neutral" | "info"> = {
  NOT_STARTED: "neutral",
  ACTIVE: "positive",
  EXPIRING_SOON: "warning",
  EXPIRED: "danger",
  PAUSED: "info",
};

export type CompanySubscriptionsMode =
  | "companies"
  | "status"
  | "package-changes"
  | "account-limits"
  | "search";

export function CompanySubscriptions({
  mode = "companies",
}: {
  mode?: CompanySubscriptionsMode;
}) {
  const t = useTranslations("subscriptions");
  const common = useTranslations("common");
  const words = useTranslations("jb319");
  const trialWords = useTranslations("jb339.trial");
  const df = useDateFormat();
  const { can } = useAuth();
  const list = useListQuery(FILTER_KEYS);
  const [selected, setSelected] = useState<CompanySubscription | null>(null);
  const [action, setAction] = useState<SubscriptionActionMode>("plan");
  // JB319: 业务模块配置 from the row's 「⋮」.
  const [modulesFor, setModulesFor] = useState<{ id: string; name: string } | null>(null);

  const subscriptions = useQuery({
    queryKey: ["subscriptions", "list", list.query],
    queryFn: () => getSubscriptions(list.query),
  });
  const plans = useQuery({
    queryKey: ["subscription-plans", "options"],
    // JB319: a list that cannot be read is said in 更换套餐's window (and the
    // filter), not as a bare 「出了点问题」 over the page.
    queryFn: () => getSubscriptionPlans({ page_size: 100, sort_by: "sort_order" }, { silent: true }),
  });

  function openAction(row: CompanySubscription, mode: SubscriptionActionMode) {
    setSelected(row);
    setAction(mode);
  }

  const columns = useMemo<ColumnDef<CompanySubscription, unknown>[]>(() => {
    const result: ColumnDef<CompanySubscription, unknown>[] = [
      {
        accessorKey: "company_code",
        meta: { label: t("field.code") },
        header: ({ column }) => <SortableHeader label={t("field.code")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />,
        cell: ({ row }) => <span className="tabular font-medium">{row.original.company_code}</span>,
      },
      {
        accessorKey: "company_name",
        meta: { label: t("field.company") },
        header: ({ column }) => <SortableHeader label={t("field.company")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />,
        // JB346c: the company opens from its subscription (and back: 公司订阅管理 on the company).
        cell: ({ row }) => <span className="block max-w-56 truncate font-medium" title={row.original.company_name}><TraceLink href={`/companies/${row.original.id}`}>{row.original.company_name}</TraceLink></span>,
      },
      {
        accessorKey: "company_type",
        meta: { label: t("field.audience") },
        header: () => t("field.audience"),
        cell: ({ row }) => <TypeBadge label={t(`audience.${row.original.company_type}`)} />,
      },
      {
        accessorKey: "plan_name",
        meta: { label: t("field.plan") },
        header: () => t("field.plan"),
        cell: ({ row }) => row.original.plan_name ? (
          <div><p className="font-medium">{row.original.plan_name}</p><p className="text-xs text-muted-foreground">{row.original.plan_code}</p></div>
        ) : <span className="text-muted-foreground">{common("emptyValue")}</span>,
      },
      {
        accessorKey: "subscription_state",
        meta: { label: t("field.state") },
        header: () => t("field.state"),
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-1">
            <StatusBadge label={t(`state.${row.original.subscription_state}`)} tone={TONES[row.original.subscription_state]} />
            {/* A free trial 续期 has not converted yet (JB213, Q5 = A). */}
            {row.original.trial_ends_on && <TypeBadge label={t("badge.trialUntil", { date: row.original.trial_ends_on })} />}
          </span>
        ),
      },
      {
        // JB339: 「试用中 (剩 N 天) / 试用已结束 / 正式 / 已停用」.
        accessorKey: "trial_state",
        meta: { label: trialWords("column") },
        header: () => trialWords("column"),
        cell: ({ row }) => <TrialStateBadge state={row.original.trial_state} daysLeft={row.original.trial_days_left} />,
      },
      {
        accessorKey: "subscription_started_on",
        meta: { label: t("field.startsOn") },
        header: ({ column }) => <SortableHeader label={t("field.startsOn")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />,
        cell: ({ row }) => <span className="tabular text-muted-foreground">{row.original.subscription_started_on ? df.date(row.original.subscription_started_on) : common("emptyValue")}</span>,
      },
      {
        accessorKey: "subscription_expires_on",
        meta: { label: t("field.expiresOn") },
        header: ({ column }) => <SortableHeader label={t("field.expiresOn")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />,
        cell: ({ row }) => (
          <div className="tabular"><p>{row.original.subscription_expires_on ? df.date(row.original.subscription_expires_on) : common("emptyValue")}</p>{row.original.days_to_expiry !== null && <p className="text-xs text-muted-foreground">{t("daysRemaining", { count: row.original.days_to_expiry })}</p>}</div>
        ),
      },
      {
        id: "seats",
        meta: { label: t("field.seats") },
        header: () => <span className="block text-right">{t("field.seats")}</span>,
        cell: ({ row }) => <span className="tabular block text-right">{t("seatUsage", { used: row.original.used_user_seats, limit: row.original.user_limit ?? t("value.unlimited") })}</span>,
      },
    ];
    if (can("subscription.manage")) {
      const canChangePlan = mode === "companies" || mode === "package-changes" || mode === "search";
      const canChangeSeats = mode === "companies" || mode === "account-limits" || mode === "search";
      const canChangeStatus = mode === "companies" || mode === "status" || mode === "search";
      result.push({
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{common("actions")}</span>,
        cell: ({ row }) => {
          const rowCanPlan = canChangePlan;
          const rowCanSeats = canChangeSeats && Boolean(row.original.plan);
          const rowCanStatus = canChangeStatus
            && row.original.subscription_state !== "EXPIRED"
            && row.original.subscription_state !== "NOT_STARTED";
          // 业务模块配置 (JB250) is every row's: MSE switches a company's
          // modules whatever its subscription state (JB319).
          const rowCanModules = can("company.view");
          if (!rowCanPlan && !rowCanSeats && !rowCanStatus && !rowCanModules) return null;
          return <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" title={common("actions")}><EllipsisVertical className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {rowCanPlan && <DropdownMenuItem onSelect={() => openAction(row.original, "plan")}><SquarePen className="h-4 w-4" />{t("action.plan.menu")}</DropdownMenuItem>}
              {/* JB339: a trial is extended as a trial, or 转正式; 延长或续费 is the paid term's. */}
              {rowCanPlan && row.original.plan && !row.original.trial_ends_on && <DropdownMenuItem onSelect={() => openAction(row.original, "extend")}><CalendarPlus className="h-4 w-4" />{t("action.extend.menu")}</DropdownMenuItem>}
              {rowCanPlan && row.original.trial_ends_on && <DropdownMenuItem data-trial-extend onSelect={() => openAction(row.original, "extendTrial")}><CalendarClock className="h-4 w-4" />{trialWords("action.extendTrial.menu")}</DropdownMenuItem>}
              {rowCanPlan && row.original.trial_ends_on && row.original.plan && <DropdownMenuItem data-trial-convert onSelect={() => openAction(row.original, "convert")}><BadgeCheck className="h-4 w-4" />{trialWords("action.convert.menu")}</DropdownMenuItem>}
              {rowCanSeats && <DropdownMenuItem onSelect={() => openAction(row.original, "seats")}><UserRoundCog className="h-4 w-4" />{t("action.seats.menu")}</DropdownMenuItem>}
              {rowCanStatus && (rowCanPlan || rowCanSeats) && <DropdownMenuSeparator />}
              {rowCanStatus && row.original.subscription_state === "PAUSED" ? (
                <DropdownMenuItem onSelect={() => openAction(row.original, "resume")}><CirclePlay className="h-4 w-4" />{t("action.resume.menu")}</DropdownMenuItem>
              ) : rowCanStatus ? (
                <DropdownMenuItem onSelect={() => openAction(row.original, "pause")}><CirclePause className="h-4 w-4" />{t("action.pause.menu")}</DropdownMenuItem>
              ) : null}
              {rowCanStatus && (
                <DropdownMenuItem className="text-destructive" onSelect={() => openAction(row.original, "terminate")}><CirclePause className="h-4 w-4" />{t("action.terminate.menu")}</DropdownMenuItem>
              )}
              {rowCanModules && (
                <>
                  {(rowCanPlan || rowCanSeats || rowCanStatus) && <DropdownMenuSeparator />}
                  <DropdownMenuItem data-subscription-modules onSelect={() => setModulesFor({ id: row.original.id, name: row.original.company_name })}><LayoutGrid className="h-4 w-4" />{words("modulesMenu")}</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        },
      });
    }
    const columnsByMode: Record<CompanySubscriptionsMode, string[]> = {
      companies: ["company_code", "company_name", "company_type", "plan_name", "subscription_state", "trial_state", "subscription_started_on", "subscription_expires_on", "seats", "actions"],
      status: ["company_code", "company_name", "subscription_state", "trial_state", "subscription_started_on", "subscription_expires_on", "actions"],
      "package-changes": ["company_code", "company_name", "plan_name", "subscription_started_on", "subscription_expires_on", "actions"],
      "account-limits": ["company_code", "company_name", "company_type", "seats", "actions"],
      search: ["company_code", "company_name", "company_type", "plan_name", "subscription_state", "trial_state", "subscription_started_on", "subscription_expires_on", "seats", "actions"],
    };
    const visible = new Set(columnsByMode[mode]);
    return result.filter((column) => {
      const key = "accessorKey" in column
        ? String(column.accessorKey)
        : String(column.id ?? "");
      return visible.has(key);
    });
  }, [can, common, df, mode, t, trialWords, words]);

  const rows = subscriptions.data?.results ?? [];
  const totalCount = subscriptions.data?.count ?? 0;
  const planRows = plans.data?.results ?? [];
  const extraFilterCount = ["company_type", "plan", "expires_after", "expires_before"].filter((key) => list.filters[key]).length;

  async function runExport(format: "xlsx" | "pdf") {
    await exportSubscriptions({
      format,
      title: t("export.title"),
      subtitle: t("export.subtitle"),
      emptyLabel: common("emptyValue"),
      query: list.query,
      columns: [
        { key: "company_code", label: t("field.code") },
        { key: "company_name", label: t("field.company") },
        { key: "company_type", label: t("field.audience"), values: { CONTRACTOR: t("audience.CONTRACTOR"), RECYCLER: t("audience.RECYCLER") } },
        { key: "plan_name", label: t("field.plan") },
        { key: "subscription_state", label: t("field.state"), values: Object.fromEntries(STATES.map((state) => [state, t(`state.${state}`)])) },
        { key: "subscription_started_on", label: t("field.startsOn") },
        { key: "subscription_expires_on", label: t("field.expiresOn") },
        { key: "user_limit", label: t("field.userLimit") },
        { key: "used_user_seats", label: t("field.usedSeats") },
      ],
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DataTable
        columns={columns}
        rows={rows}
        totalCount={totalCount}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={subscriptions.isLoading}
        isError={subscriptions.isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey={`admin-subscriptions-${mode}`}
        filterPills={mode === "status" || mode === "search" ? [
          { key: "ALL", label: common("all"), active: !list.filters.state, onSelect: () => list.setFilter("state", undefined) },
          ...STATES.map((state) => ({ key: state, label: t(`state.${state}`), active: list.filters.state === state, onSelect: () => list.setFilter("state", state) })),
        ] : undefined}
        toolbarActions={
          mode === "search" ? <>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">
                  <Filter className="size-4" />
                  {t("filters.title")}{extraFilterCount > 0 && <span className="tabular">({extraFilterCount})</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3">
                <FilterSelect label={t("field.audience")} value={list.filters.company_type ?? ""} onChange={(value) => list.setFilter("company_type", value || undefined)} options={[{ value: "", label: common("all") }, { value: "CONTRACTOR", label: t("audience.CONTRACTOR") }, { value: "RECYCLER", label: t("audience.RECYCLER") }]} />
                <FilterSelect label={t("field.plan")} value={list.filters.plan ?? ""} onChange={(value) => list.setFilter("plan", value || undefined)} options={[{ value: "", label: common("all") }, ...planRows.map((plan) => ({ value: plan.id, label: plan.name }))]} />
                <QueryFailedNote query={plans} what={t("what.plans")} />
                <label className="flex flex-col gap-1 text-xs font-medium"><span>{t("filters.expiresAfter")}</span><Input type="date" value={list.filters.expires_after ?? ""} onChange={(event) => list.setFilter("expires_after", event.target.value || undefined)} /></label>
                <label className="flex flex-col gap-1 text-xs font-medium"><span>{t("filters.expiresBefore")}</span><Input type="date" value={list.filters.expires_before ?? ""} onChange={(event) => list.setFilter("expires_before", event.target.value || undefined)} /></label>
                <Button variant="ghost" className="w-full" onClick={list.clearFilters}><SlidersHorizontal className="size-4" />{t("filters.clear")}</Button>
              </PopoverContent>
            </Popover>
            <ExportButton onExport={runExport} disabled={totalCount === 0} />
          </> : undefined
        }
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      <SubscriptionActionDialog
        key={`${selected?.id ?? "none"}-${action}`}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        mode={action}
        subscription={selected}
        plans={planRows}
        plansFailed={<QueryFailedNote query={plans} what={t("what.plans")} />}
      />
      <CompanyModulesDialog company={modulesFor} onClose={() => setModulesFor(null)} />
    </div>
  );
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium">
      <span>{label}</span>
      <select className="native-control" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => <option key={option.value || "ALL"} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
