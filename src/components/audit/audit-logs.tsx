"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, UserCog } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { AuditEntryDialog } from "@/components/audit/audit-entry-dialog";
import { PlatformReasonLine } from "@/components/platform-access/closed";
import { TraceLink } from "@/components/shared/trace-link";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ExportButton } from "@/components/shared/export-button";
import { FilterBar, ListHeader, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useListQuery } from "@/hooks/use-list-query";
import type { AuditAction, AuditLogEntry } from "@/interfaces/audit";
import { exportAuditLogs, getAuditLogs } from "@/services/audit.service";
import { getCompanies } from "@/services/companies.service";
import { auditRecordHref, auditObjectTypeLabel, auditOperationLabel } from "@/lib/audit-labels";
import { useDateFormat } from "@/lib/dates";
import { clippedText } from "@/lib/table-fit";

const FILTER_KEYS = [
  "actor",
  "action",
  "result",
  "company",
  "category",
  "object_type",
  "module",
  "ip_address",
  "date_from",
  "date_to",
];

/**
 * How each action reads.
 *
 * Removals and failed sign-ins are the ones an investigator scans for, so they
 * carry the alarming tones. Permission and billing changes are amber because
 * they are legitimate but always worth a second look.
 */
const ACTION_TONE: Record<
  AuditAction,
  "positive" | "info" | "warning" | "danger" | "neutral"
> = {
  CREATE: "positive",
  UPDATE: "info",
  DELETE: "danger",
  RESTORE: "positive",
  LOGIN: "neutral",
  LOGOUT: "neutral",
  LOGIN_FAILED: "danger",
  PASSWORD_CHANGE: "warning",
  PERMISSION_CHANGE: "warning",
  BILLING_CHANGE: "warning",
  EXPORT: "info",
  IMPERSONATE: "warning",
  MAINTENANCE: "warning",
  LOCK: "info",
  // Reads, not changes. Neutral on purpose: a dashboard view is only
  // interesting next to the rest of a session, never on its own.
  VIEW: "neutral",
  SEARCH: "neutral",
  // A sign-off PIN checked (I29); a failed one reads 失败 in its result.
  SIGN_OFF: "warning",
};

const FILTERABLE_ACTIONS: AuditAction[] = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "PERMISSION_CHANGE",
  "LOGIN_FAILED",
  "SIGN_OFF",
];

const ALL_ACTIONS: AuditAction[] = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "RESTORE",
  "LOGIN",
  "LOGOUT",
  "LOGIN_FAILED",
  "PASSWORD_CHANGE",
  "PERMISSION_CHANGE",
  "BILLING_CHANGE",
  "EXPORT",
  "IMPERSONATE",
  "MAINTENANCE",
  "LOCK",
  "VIEW",
  "SEARCH",
  "SIGN_OFF",
];

const AUDIT_CATEGORIES = [
  "USER",
  "COMPANY",
  "SUBSCRIPTION",
  "BILLING",
  "QR",
  "CWE",
  "SETTINGS",
  "SALES",
  "CUSTOMER_SERVICE",
  "TECHNICAL_SUPPORT",
  "PARTNER",
  "ASSET",
  "CLOUD_SERVICE",
] as const;

export function AuditLogs({
  fixedAction,
  fixedModule,
  fixedCategory,
  advanced = false,
  showExport = false,
  title,
  subtitle,
}: {
  fixedAction?: AuditAction;
  fixedModule?: string;
  fixedCategory?: string;
  advanced?: boolean;
  showExport?: boolean;
  title?: string;
  subtitle?: string;
} = {}) {
  const t = useTranslations();
  const locale = useLocale();
  const df = useDateFormat();
  const { user } = useAuth();
  const list = useListQuery(FILTER_KEYS);
  const [viewing, setViewing] = useState<AuditLogEntry | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["audit-logs", fixedAction, fixedModule, fixedCategory, list.query],
    queryFn: () => getAuditLogs({
      ...list.query,
      action: fixedAction ?? list.query.action,
      module: fixedModule,
      category: fixedCategory ?? list.query.category,
    }),
  });
  const companies = useQuery({
    queryKey: ["companies", "audit-options"],
    queryFn: () => getCompanies({ page_size: 100, sort_by: "name" }),
    enabled: Boolean(user?.is_platform_staff),
  });

  const columns = useMemo<ColumnDef<AuditLogEntry, unknown>[]>(
    () => [
      {
        accessorKey: "created_at",
        meta: { label: t("audit.field.createdAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("audit.field.createdAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="tabular whitespace-nowrap text-muted-foreground">
            {df.precise(row.original.created_at)}
          </span>
        ),
      },
      {
        accessorKey: "action",
        // JB215B-6 (jb202 #35): in English a two-line operation name pushed
        // its badge under the fitted table's two-line clamp, so 「Updated」
        // was gone. The cell is not clamped; the name clamps itself to two
        // lines on a desktop and the badge always shows under it.
        meta: { label: t("audit.field.action"), unclamped: true },
        header: ({ column }) => (
          <SortableHeader
            label={t("audit.field.action")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => {
          const operationLabel = auditOperationLabel(row.original.context.operation, t, locale);
          return (
            <div className="space-y-1">
              {operationLabel ? (
                <>
                  <p
                    className="max-w-52 text-sm font-medium leading-snug sm:line-clamp-2"
                    onMouseEnter={(event) => {
                      // The whole name as the hover tip, only when cut (I39).
                      const whole = clippedText(event.currentTarget);
                      if (whole) event.currentTarget.title = whole;
                      else event.currentTarget.removeAttribute("title");
                    }}
                  >
                    {operationLabel}
                  </p>
                  <StatusBadge
                    label={t(`audit.action.${row.original.action}`)}
                    tone={ACTION_TONE[row.original.action]}
                  />
                </>
              ) : (
                <StatusBadge
                  label={t(`audit.action.${row.original.action}`)}
                  tone={ACTION_TONE[row.original.action]}
                />
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "result",
        meta: { label: t("audit.field.result") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("audit.field.result")}
          </span>
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`audit.result.${row.original.result}`)}
            tone={row.original.result === "FAILED" ? "danger" : "positive"}
          />
        ),
      },
      {
        accessorKey: "actor_email",
        meta: { label: t("audit.field.actor") },
        header: ({ column }) => (
          <SortableHeader
            label={t("audit.field.actor")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            {/* JB202: the person's whole name (「林工程师（示范顾问）」 ended in 「…」). */}
            <p className="max-w-50 break-words">
              {row.original.actor_name ??
                row.original.actor_email ??
                t("common.emptyValue")}
            </p>
            {/* Platform staff acting through a tenant account must never look
                like the tenant did it themselves. */}
            {row.original.impersonated_by_name && (
              <p className="flex items-center gap-1 text-xs text-warning">
                <UserCog className="h-3 w-3" />
                {t("audit.impersonatedBy", {
                  name: row.original.impersonated_by_name,
                })}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "object_repr",
        meta: { label: t("audit.field.objectRepr") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("audit.field.objectRepr")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            {/* JB202 (Lucas 11-16 「字被裁掉了」): who / what was changed wraps
                on a phone instead of 「示范 项目经理 <shifan.pm@mse.inval…」. */}
            <p
              className="max-w-60 break-words"
              title={row.original.object_repr}
            >
              {/* JB346c: the record the row names opens from here. */}
              {auditRecordHref(row.original.object_type, row.original.object_id, user?.portal) &&
              row.original.object_repr ? (
                <TraceLink href={auditRecordHref(row.original.object_type, row.original.object_id, user?.portal)!}>
                  {row.original.object_repr}
                </TraceLink>
              ) : (
                row.original.object_repr || t("common.emptyValue")
              )}
            </p>
            {auditObjectTypeLabel(row.original.object_type, t, locale) && (
              <p className="text-xs text-muted-foreground">
                {auditObjectTypeLabel(row.original.object_type, t, locale)}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "reason",
        meta: { label: t("audit.field.reason") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("audit.field.reason")}
          </span>
        ),
        cell: ({ row }) => (
          <span
            className="block max-w-50 truncate text-muted-foreground"
            title={row.original.reason}
          >
            {row.original.reason || t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "ip_address",
        meta: { label: t("audit.field.ipAddress") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("audit.field.ipAddress")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.ip_address ?? t("common.emptyValue")}
          </span>
        ),
      },
      {
        id: "actions",
        enableHiding: false,
        header: () => <span className="sr-only">{t("common.actions")}</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-primary hover:bg-primary/10"
              title={t("common.view")}
              onClick={() => setViewing(row.original)}
            >
              <Eye className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [t, df, locale, user?.portal],
  );

  const filterPills = fixedAction ? undefined : [
    {
      key: "all",
      label: t("common.all"),
      active: !list.filters.action,
      onSelect: () => list.setFilter("action", undefined),
    },
    ...FILTERABLE_ACTIONS.map((action) => ({
      key: action,
      label: t(`audit.action.${action}`),
      active: list.filters.action === action,
      onSelect: () => list.setFilter("action", action),
    })),
  ];

  const totalCount = data?.count ?? 0;
  const exportMutation = useMutation({
    mutationFn: (format: "PDF" | "EXCEL") =>
      exportAuditLogs({
        ...list.query,
        action: fixedAction ?? list.query.action,
        module: fixedModule,
        category: fixedCategory ?? list.query.category,
        format,
        title: title ?? t("audit.title"),
        subtitle: subtitle ?? t("audit.exportSubtitle"),
        empty_label: t("audit.empty"),
        columns: [
          { key: "created_at", label: t("audit.field.createdAt") },
          {
            key: "result",
            label: t("audit.field.result"),
            values: { SUCCESS: t("audit.result.SUCCESS"), FAILED: t("audit.result.FAILED") },
          },
          {
            key: "action",
            label: t("audit.field.action"),
            values: Object.fromEntries(ALL_ACTIONS.map((action) => [action, t(`audit.action.${action}`)])),
          },
          { key: "actor_email", label: t("audit.field.actor") },
          { key: "company_name", label: t("audit.field.company") },
          { key: "object_type", label: t("audit.field.objectType") },
          { key: "object_id", label: t("audit.field.objectId") },
          { key: "object_repr", label: t("audit.field.objectRepr") },
          { key: "reason", label: t("audit.field.reason") },
          { key: "ip_address", label: t("audit.field.ipAddress") },
          { key: "request_path", label: t("audit.field.requestPath") },
        ],
      }),
  });

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={title ?? t("audit.title")}
        subtitle={subtitle ?? (isLoading ? t("common.loading") : t("audit.count", { count: totalCount }))}
        action={showExport ? (
          // 预览 · 打印 · 导出 · 发送 (PDF 统一操作规则).
          <ExportButton
            onExport={(format) => exportMutation.mutateAsync(format === "pdf" ? "PDF" : "EXCEL")}
            title={title ?? t("audit.title")}
          />
        ) : undefined}
      />

      {(user?.is_platform_staff || advanced) && (
      <FilterBar>
      {user?.is_platform_staff && (
        <div className="flex min-w-0 flex-col gap-1 sm:w-72">
          <select
            className="native-control"
            value={list.filters.company ?? ""}
            aria-label={t("audit.companyFilter")}
            onChange={(event) =>
              list.setFilter("company", event.target.value || undefined)
            }
          >
            <option value="">{t("audit.allCompanies")}</option>
            {(companies.data?.results ?? []).map((company) => (
              <option key={company.id} value={company.id}>
                {company.code} / {company.name}
              </option>
            ))}
          </select>
          <QueryFailedNote query={companies} what={t("audit.what.companies")} />
        </div>
      )}

      {advanced && (
        <>
          {!fixedCategory && (
            <select
              className="native-control sm:w-48"
              value={list.filters.category ?? ""}
              aria-label={t("audit.filter.category")}
              onChange={(event) =>
                list.setFilter("category", event.target.value || undefined)
              }
            >
              <option value="">{t("audit.filter.allCategories")}</option>
              {AUDIT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t(`audit.category.${category}`)}
                </option>
              ))}
            </select>
          )}
          <Input
            className="sm:w-48"
            value={list.filters.actor ?? ""}
            placeholder={t("audit.filter.actor")}
            onChange={(event) => list.setFilter("actor", event.target.value || undefined)}
          />
          <select
            className="native-control sm:w-48"
            value={list.filters.action ?? ""}
            aria-label={t("audit.filter.action")}
            onChange={(event) => list.setFilter("action", event.target.value || undefined)}
          >
            <option value="">{t("audit.filter.allActions")}</option>
            {ALL_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {t(`audit.action.${action}`)}
              </option>
            ))}
          </select>
          <select
            className="native-control sm:w-48"
            value={list.filters.result ?? ""}
            aria-label={t("audit.filter.result")}
            onChange={(event) => list.setFilter("result", event.target.value || undefined)}
          >
            <option value="">{t("audit.filter.allResults")}</option>
            <option value="SUCCESS">{t("audit.result.SUCCESS")}</option>
            <option value="FAILED">{t("audit.result.FAILED")}</option>
          </select>
          <Input
            className="sm:w-48"
            value={list.filters.object_type ?? ""}
            placeholder={t("audit.filter.objectType")}
            onChange={(event) => list.setFilter("object_type", event.target.value || undefined)}
          />
          <Input
            className="sm:w-48"
            value={list.filters.module ?? ""}
            placeholder={t("audit.filter.module")}
            onChange={(event) => list.setFilter("module", event.target.value || undefined)}
          />
          <Input
            className="sm:w-48"
            value={list.filters.ip_address ?? ""}
            placeholder={t("audit.filter.ipAddress")}
            onChange={(event) => list.setFilter("ip_address", event.target.value || undefined)}
          />
          <Input
            type="date"
            className="sm:w-44"
            aria-label={t("audit.filter.dateFrom")}
            value={list.filters.date_from ?? ""}
            onChange={(event) => list.setFilter("date_from", event.target.value || undefined)}
          />
          <Input
            type="date"
            className="sm:w-44"
            aria-label={t("audit.filter.dateTo")}
            value={list.filters.date_to ?? ""}
            onChange={(event) => list.setFilter("date_to", event.target.value || undefined)}
          />
        </>
      )}
      </FilterBar>
      )}

      {/* JB220 (客户 11-18): a customer's own people's operations are listed
          for MSE only while that customer has opened 「允许 MSE 查看」; MSE's
          own staff, platform rows and sign-ins always are. */}
      {user?.is_platform_staff && (data as unknown as { hidden_customer_rows?: boolean } | undefined)?.hidden_customer_rows && (
        <PlatformReasonLine text={t("mseAccess.closed.auditHidden")} />
      )}

      <DataTable
        onRowClick={setViewing}
        columns={columns}
        rows={data?.results ?? []}
        totalCount={totalCount}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={isLoading}
        isError={isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey={
          fixedAction
            ? `audit-logs-${fixedAction}`
            : fixedModule
              ? `audit-logs-${fixedModule}`
              : fixedCategory
                ? `audit-logs-${fixedCategory}`
              : "audit-logs"
        }
        filterPills={filterPills}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />

      {viewing && (
        <AuditEntryDialog entry={viewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}
