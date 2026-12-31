"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarRange, Eye, Flag, ScanLine } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ExportButton } from "@/components/shared/export-button";
import { useListQuery } from "@/hooks/use-list-query";
import type { Paginated } from "@/interfaces/api";
import type { WeighTicketRow } from "@/interfaces/weigh-ticket";
import { getWeighSessions, exportWeighSessions } from "@/services/weighing.service";
import { useDateFormat } from "@/lib/dates";
import { TestChip } from "@/components/weighing/test-chip";
import { isHeld, ticketStatusKey } from "@/lib/weigh-ticket-words";

const FILTER_KEYS = ["verdict", "requires_review", "date_from", "date_to"];

/** A weight in whole kilograms, right-aligned. */
function Kg({ value, empty, strong = false }: { value?: string | null; empty: string; strong?: boolean }) {
  const formatter = useFormatter();
  if (value === null || value === undefined || value === "") {
    return <span className="block text-right italic text-muted-foreground">{empty}</span>;
  }
  return (
    <span className={strong ? "tabular block text-right font-semibold" : "tabular block text-right"}>
      {formatter.number(Number(value), { maximumFractionDigits: 0 })} kg
    </span>
  );
}

export function WeighSessions() {
  const router = useRouter();
  const t = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  const list = useListQuery(FILTER_KEYS);

  // One row per 地磅单 (JB409): a paired tare pass is opened from its ticket.
  const query = useMemo(() => ({ ...list.query, tickets_only: "1" }), [list.query]);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["weigh-sessions", query],
    queryFn: () => getWeighSessions(query) as Promise<Paginated<WeighTicketRow>>,
  });

  // JB409 (客户 12-12b 事项 6 「地磅单应直接关联建筑商发出的订单编号及对应车辆」):
  // the 称重记录 list is the list of 地磅单 - one row per ticket (a tare pass
  // paired to its gross is part of that ticket), the columns the client
  // listed, newest first; a row opens the ticket.
  const columns = useMemo<ColumnDef<WeighTicketRow, unknown>[]>(
    () => [
      {
        accessorKey: "session_no",
        meta: { label: t("jb409.ticket.ticketNo") },
        header: ({ column }) => (
          <SortableHeader
            label={t("jb409.ticket.ticketNo")}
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
        accessorKey: "dispatch_no",
        meta: { label: t("jb409.ticket.orderNo") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.ticket.orderNo")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="tabular block max-w-45 truncate">
            {row.original.purpose === "OUTBOUND"
              ? row.original.outbound_summary?.outbound_no ?? t("common.emptyValue")
              : row.original.dispatch_no ?? t("common.emptyValue")}
          </span>
        ),
      },
      {
        accessorKey: "contractor_name",
        meta: { label: t("jb409.list.party") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.list.party")}
          </span>
        ),
        cell: ({ row }) => {
          const ticket = row.original;
          if (ticket.purpose === "OUTBOUND") {
            return (
              <span className="block max-w-45 truncate">
                {t("jb409.ticket.buyer")}：{ticket.outbound_summary?.buyer_name ?? t("common.emptyValue")}
              </span>
            );
          }
          if (!ticket.dispatch && ticket.private_customer_name) {
            return (
              <span className="block max-w-45 truncate">
                {t("jb409.ticket.privateCustomer")}：{ticket.private_customer_name}
              </span>
            );
          }
          return (
            <div className="min-w-0">
              <p className="max-w-45 truncate">{ticket.contractor_name ?? t("common.emptyValue")}</p>
              {ticket.project_name && (
                <p className="max-w-45 truncate text-xs text-muted-foreground">{ticket.project_name}</p>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "vehicle_plate",
        meta: { label: t("jb409.ticket.plate") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.ticket.plate")}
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
        accessorKey: "waste_type",
        meta: { label: t("jb409.ticket.wasteType") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.ticket.wasteType")}
          </span>
        ),
        cell: ({ row }) =>
          row.original.waste_type
            ? t(`dispatches.wasteType.${row.original.waste_type}` as never)
            : t("common.emptyValue"),
      },
      {
        accessorKey: "net_weight_kg",
        meta: { label: t("jb409.list.net") },
        header: () => (
          <span className="block text-right text-xs font-semibold text-muted-foreground">
            {t("jb409.list.net")}
          </span>
        ),
        cell: ({ row }) => <Kg value={row.original.net_weight_kg} empty={t("common.emptyValue")} />,
      },
      {
        accessorKey: "settled_weight_kg",
        meta: { label: t("jb409.list.settled") },
        header: () => (
          <span className="block text-right text-xs font-semibold text-muted-foreground">
            {t("jb409.list.settled")}
          </span>
        ),
        cell: ({ row }) => (
          <Kg
            // A voided ticket settles nothing.
            value={row.original.ticket_status === "VOIDED" ? null : row.original.settled_weight_kg}
            empty={t("common.emptyValue")}
            strong
          />
        ),
      },
      {
        accessorKey: "ticket_status",
        meta: { label: t("jb409.ticket.status") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.ticket.status")}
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
                  : row.original.ticket_status === "PENDING_CONFIRMATION" || isHeld(row.original)
                    ? "warning"
                    : "neutral"
            }
          />
        ),
      },
      {
        accessorKey: "started_at",
        meta: { label: t("jb409.ticket.weighedAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("jb409.ticket.weighedAt")}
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
    [t, df],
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
                  query,
                  columns: [
                    { key: "session_no", label: t("weighing.field.sessionNo") },
                    {
                      key: "verdict",
                      label: t("weighing.field.verdict"),
                      values: Object.fromEntries(
                        (["PENDING", "VALID", "HELD", "INVALID"] as const).map((code) => [code, t(`weighing.verdict.${code}`)]),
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
        storageKey="weigh-tickets"
        filterPills={filterPills}
        toolbarActions={
          // 「查询」: by 地磅单编号 / 订单编号 / 车牌 (the search box) and by date.
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline">
                <CalendarRange className="size-4" />
                {t("jb409.list.dates")}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3">
              <label className="flex flex-col gap-1 text-xs font-medium">
                <span>{t("jb409.list.dateFrom")}</span>
                <Input
                  type="date"
                  value={list.filters.date_from ?? ""}
                  onChange={(event) => list.setFilter("date_from", event.target.value || undefined)}
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                <span>{t("jb409.list.dateTo")}</span>
                <Input
                  type="date"
                  value={list.filters.date_to ?? ""}
                  onChange={(event) => list.setFilter("date_to", event.target.value || undefined)}
                />
              </label>
            </PopoverContent>
          </Popover>
        }
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />
    </div>
  );
}
