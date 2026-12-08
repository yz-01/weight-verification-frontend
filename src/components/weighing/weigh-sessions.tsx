"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Eye, Flag, ScanLine } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import {
  ListHeader,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { ExportButton } from "@/components/shared/export-button";
import { useListQuery } from "@/hooks/use-list-query";
import type { SessionVerdict, WeighSessionRow } from "@/interfaces/weighing";
import { getWeighSessions, exportWeighSessions } from "@/services/weighing.service";
import { useDateFormat } from "@/lib/dates";
import { TestChip } from "@/components/weighing/test-chip";
import { ticketStatusKey } from "@/lib/weigh-ticket-words";

const FILTER_KEYS = ["verdict", "requires_review"];

const VERDICT_TONE: Record<SessionVerdict, "positive" | "danger" | "warning"> = {
  VALID: "positive",
  INVALID: "danger",
  PENDING: "warning",
};

export function WeighSessions() {
  const router = useRouter();
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const { can } = useAuth();
  const list = useListQuery(FILTER_KEYS);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["weigh-sessions", list.query],
    queryFn: () => getWeighSessions(list.query),
  });

  const columns = useMemo<ColumnDef<WeighSessionRow, unknown>[]>(
    () => [
      {
        accessorKey: "session_no",
        meta: { label: t("weighing.field.sessionNo") },
        header: ({ column }) => (
          <SortableHeader
            label={t("weighing.field.sessionNo")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <span className="tabular font-medium text-foreground">
              {row.original.session_no}
            </span>
            <TestChip isTest={row.original.is_test} />
            {/* Attempts past the first are the point of requirement rule 8, so
                they are visible in the list rather than buried in the detail. */}
            {row.original.attempt_no > 1 && (
              <span className="tabular rounded-full bg-warning/12 px-1.5 py-0.5 text-2xs font-medium text-warning ring-1 ring-inset ring-warning/25">
                #{row.original.attempt_no}
              </span>
            )}
            {row.original.requires_review && (
              <span
                className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-1.5 py-0.5 text-2xs font-medium text-destructive ring-1 ring-inset ring-destructive/25"
                title={t("weighing.requiresReviewHint")}
              >
                <Flag className="h-2.5 w-2.5" />
                {t("weighing.requiresReview")}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "verdict",
        meta: { label: t("weighing.field.verdict") },
        header: ({ column }) => (
          <SortableHeader
            label={t("weighing.field.verdict")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`weighing.verdict.${row.original.verdict}`)}
            tone={VERDICT_TONE[row.original.verdict]}
          />
        ),
      },
      {
        accessorKey: "ticket_status",
        meta: { label: t("weighing.field.ticketStatus") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("weighing.field.ticketStatus")}
          </span>
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(ticketStatusKey(row.original))}
            tone={
              row.original.ticket_status === "CONFIRMED"
                ? "positive"
                : row.original.ticket_status === "VOIDED"
                  ? "danger"
                  : row.original.ticket_status === "PENDING_CONFIRMATION"
                    ? "warning"
                    : "neutral"
            }
          />
        ),
      },
      {
        accessorKey: "stable_weight_kg",
        meta: { label: t("weighing.field.stableWeight") },
        header: ({ column }) => (
          <div className="flex justify-end">
            <SortableHeader
              label={t("weighing.field.stableWeight")}
              isSorted={column.getIsSorted()}
              onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
            />
          </div>
        ),
        cell: ({ row }) =>
          row.original.stable_weight_kg ? (
            <span className="tabular block text-right font-medium">
              {formatter.number(Number(row.original.stable_weight_kg), {
                maximumFractionDigits: 0,
              })}{" "}
              kg
            </span>
          ) : (
            <span className="block text-right italic text-muted-foreground">
              {t("common.emptyValue")}
            </span>
          ),
      },
      {
        accessorKey: "anomaly_count",
        meta: { label: t("weighing.field.anomalyCount") },
        header: () => (
          <span className="block text-right text-xs font-semibold text-muted-foreground">
            {t("weighing.field.anomalyCount")}
          </span>
        ),
        cell: ({ row }) =>
          (row.original.anomaly_count ?? 0) > 0 ? (
            // Icon plus number, never colour alone.
            <span className="flex items-center justify-end gap-1.5 text-destructive">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span className="tabular font-medium">
                {row.original.anomaly_count}
              </span>
            </span>
          ) : (
            <span className="tabular block text-right text-muted-foreground">0</span>
          ),
      },
      {
        accessorKey: "vehicle_plate",
        meta: { label: t("weighing.field.vehiclePlate") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("weighing.field.vehiclePlate")}
          </span>
        ),
        cell: ({ row }) =>
          row.original.vehicle_plate || (
            <span className="italic text-muted-foreground">
              {t("common.emptyValue")}
            </span>
          ),
      },
      {
        accessorKey: "direction",
        meta: { label: t("weighing.field.direction") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("weighing.field.direction")}
          </span>
        ),
        cell: ({ row }) => (
          <TypeBadge label={t(`weighing.direction.${row.original.direction}`)} />
        ),
      },
      {
        accessorKey: "scale_name",
        meta: { label: t("weighing.field.scale") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("weighing.field.scale")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="max-w-45 truncate">{row.original.scale_name}</p>
            <p className="max-w-45 truncate text-xs text-muted-foreground">
              {row.original.site_name}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "dispatch_no",
        meta: { label: t("dispatches.field.dispatchNo") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("dispatches.field.dispatchNo")}
          </span>
        ),
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="max-w-45 truncate">
              {row.original.dispatch_no ?? t("tasks.noDispatch")}
            </p>
            {row.original.project_name && (
              <p className="max-w-45 truncate text-xs text-muted-foreground">
                {row.original.project_code} - {row.original.project_name}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "recycler_name",
        meta: { label: t("dispatches.field.recycler") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("dispatches.field.recycler")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="block max-w-45 truncate">
            {row.original.recycler_name ?? t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "started_at",
        meta: { label: t("weighing.field.startedAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("weighing.field.startedAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) =>
          row.original.started_at ? (
            <span className="tabular whitespace-nowrap text-muted-foreground">
              {df.dateTime(row.original.started_at)}
            </span>
          ) : (
            <span className="italic text-muted-foreground">
              {t("common.emptyValue")}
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
              asChild
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-primary hover:bg-primary/10"
              title={t("common.view")}
            >
              <Link href={`/weighing/${row.original.id}`}>
                <Eye className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [t, df, formatter],
  );

  const filterPills = [
    {
      key: "all",
      label: t("weighing.filter.all"),
      active: !list.filters.verdict && !list.filters.requires_review,
      onSelect: () =>
        list.setFilters({ verdict: undefined, requires_review: undefined }),
    },
    {
      key: "valid",
      label: t("weighing.filter.valid"),
      active:
        list.filters.verdict === "VALID" && !list.filters.requires_review,
      onSelect: () =>
        list.setFilters({ verdict: "VALID", requires_review: undefined }),
    },
    {
      key: "invalid",
      label: t("weighing.filter.invalid"),
      active:
        list.filters.verdict === "INVALID" && !list.filters.requires_review,
      onSelect: () =>
        list.setFilters({ verdict: "INVALID", requires_review: undefined }),
    },
    {
      key: "review",
      label: t("weighing.filter.review"),
      active:
        list.filters.requires_review === "1" && !list.filters.verdict,
      onSelect: () =>
        list.setFilters({ verdict: undefined, requires_review: "1" }),
    },
  ];

  const totalCount = data?.count ?? 0;

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("weighing.title")}
        subtitle={isLoading ? "—" : t("weighing.count", { count: totalCount })}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {/* The weighings listed, as a file (H16, HD13). */}
            <ExportButton
              disabled={totalCount === 0}
              disabledReason={t("weighing.count", { count: 0 })}
              title={t("weighing.title")}
              onExport={(format) =>
                exportWeighSessions({
                  format,
                  title: t("weighing.title"),
                  subtitle: t("weighing.count", { count: totalCount }),
                  query: list.query,
                  columns: [
                    { key: "session_no", label: t("weighing.field.sessionNo") },
                    {
                      key: "verdict",
                      label: t("weighing.field.verdict"),
                      values: Object.fromEntries(
                        (["PENDING", "VALID", "INVALID"] as const).map((code) => [code, t(`weighing.verdict.${code}`)]),
                      ),
                    },
                    {
                      key: "ticket_status",
                      label: t("weighing.field.ticketStatus"),
                      values: Object.fromEntries(
                        (["WEIGHING", "PENDING_CONFIRMATION", "CONFIRMED", "VOIDED"] as const).map((code) => [
                          code,
                          t(`weighing.ticketStatus.${code}`),
                        ]),
                      ),
                    },
                    { key: "stable_weight_kg", label: t("weighing.field.stableWeight") },
                    { key: "anomaly_count", label: t("weighing.field.anomalyCount") },
                    { key: "vehicle_plate", label: t("weighing.field.vehiclePlate") },
                    {
                      key: "direction",
                      label: t("weighing.field.direction"),
                      values: { GROSS: t("weighing.direction.GROSS"), TARE: t("weighing.direction.TARE") },
                    },
                    { key: "scale_name", label: t("weighing.field.scale") },
                    { key: "dispatch_no", label: t("dispatches.field.dispatchNo") },
                    { key: "recycler_name", label: t("dispatches.field.recycler") },
                    { key: "started_at", label: t("weighing.field.startedAt") },
                  ],
                })
              }
            />
            {can("weighing.operate") ? (
              <Button asChild>
                <Link href="/gate">
                  <ScanLine className="size-4" />
                  {t("gate.title")}
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <DataTable
        onRowClick={(row) => router.push(`/weighing/${row.id}`)}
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
        storageKey="weigh-sessions"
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
