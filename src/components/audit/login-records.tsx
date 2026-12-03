"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { ExportButton } from "@/components/shared/export-button";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { useListQuery } from "@/hooks/use-list-query";
import type { LoginOutcome, LoginRecord } from "@/interfaces/auth";
import { getLoginRecords, exportLoginRecords } from "@/services/users.service";
import { useDateFormat } from "@/lib/dates";

const FILTER_KEYS = ["outcome"];

const OUTCOME_TONE: Record<LoginOutcome, "positive" | "danger" | "warning"> = {
  SUCCESS: "positive",
  BAD_CREDENTIALS: "danger",
  USER_SUSPENDED: "warning",
  COMPANY_SUSPENDED: "warning",
};

/**
 * Sign-in history.
 *
 * Failures are recorded as specifically as the platform can afford to, because
 * a run of BAD_CREDENTIALS against one address reads very differently from a
 * run of COMPANY_SUSPENDED, and only the first is worth investigating.
 */
export function LoginRecords() {
  const t = useTranslations();
  const df = useDateFormat();
  const list = useListQuery(FILTER_KEYS);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["login-records", list.query],
    queryFn: () => getLoginRecords(list.query),
  });

  const columns = useMemo<ColumnDef<LoginRecord, unknown>[]>(
    () => [
      {
        accessorKey: "created_at",
        meta: { label: t("loginRecords.field.createdAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("loginRecords.field.createdAt")}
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
        accessorKey: "email_attempted",
        meta: { label: t("loginRecords.field.email") },
        header: ({ column }) => (
          <SortableHeader
            label={t("loginRecords.field.email")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="max-w-60 truncate">
              {row.original.email_attempted}
            </p>
            {row.original.user_name && (
              <p className="text-xs text-muted-foreground">
                {row.original.user_name}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "outcome",
        meta: { label: t("loginRecords.field.outcome") },
        header: ({ column }) => (
          <SortableHeader
            label={t("loginRecords.field.outcome")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`loginRecords.outcome.${row.original.outcome}`)}
            tone={OUTCOME_TONE[row.original.outcome]}
          />
        ),
      },
      {
        accessorKey: "ip_address",
        meta: { label: t("loginRecords.field.ipAddress") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("loginRecords.field.ipAddress")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.ip_address ?? t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "user_agent",
        meta: { label: t("loginRecords.field.userAgent") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("loginRecords.field.userAgent")}
          </span>
        ),
        cell: ({ row }) => (
          <span
            className="block max-w-80 truncate text-xs text-muted-foreground"
            title={row.original.user_agent}
          >
            {row.original.user_agent || t("common.emptyValue")}
          </span>
        ),
      },
    ],
    [t, df],
  );

  const filterPills = [
    {
      key: "all",
      label: t("common.all"),
      active: !list.filters.outcome,
      onSelect: () => list.setFilter("outcome", undefined),
    },
    {
      key: "SUCCESS",
      label: t("loginRecords.outcome.SUCCESS"),
      active: list.filters.outcome === "SUCCESS",
      onSelect: () => list.setFilter("outcome", "SUCCESS"),
    },
    {
      key: "BAD_CREDENTIALS",
      label: t("loginRecords.outcome.BAD_CREDENTIALS"),
      active: list.filters.outcome === "BAD_CREDENTIALS",
      onSelect: () => list.setFilter("outcome", "BAD_CREDENTIALS"),
    },
  ];

  const totalCount = data?.count ?? 0;

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("loginRecords.title")}
        subtitle={
          isLoading ? "—" : t("loginRecords.count", { count: totalCount })
        }
        action={
          // The sign-ins listed, as a file (H16, HD13).
          <ExportButton
            disabled={totalCount === 0}
            disabledReason={t("loginRecords.count", { count: 0 })}
            title={t("loginRecords.title")}
            onExport={(format) =>
              exportLoginRecords({
                format,
                title: t("loginRecords.title"),
                subtitle: t("loginRecords.count", { count: totalCount }),
                query: list.query,
                columns: [
                  { key: "created_at", label: t("loginRecords.field.createdAt") },
                  { key: "email_attempted", label: t("loginRecords.field.email") },
                  {
                    key: "outcome",
                    label: t("loginRecords.field.outcome"),
                    values: Object.fromEntries(
                      // JB347: DRIVER_LINK_ONLY too - a driver's refused sign-in.
                      (["SUCCESS", "BAD_CREDENTIALS", "USER_SUSPENDED", "COMPANY_SUSPENDED", "PORTAL_MISMATCH", "DRIVER_LINK_ONLY"] as const).map(
                        (code) => [code, t(`loginRecords.outcome.${code}`)],
                      ),
                    ),
                  },
                  { key: "ip_address", label: t("loginRecords.field.ipAddress") },
                  { key: "user_agent", label: t("loginRecords.field.userAgent") },
                ],
              })
            }
          />
        }
      />

      <DataTable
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
        storageKey="login-records"
        filterPills={filterPills}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />
    </div>
  );
}
