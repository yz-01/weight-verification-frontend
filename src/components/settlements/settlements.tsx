"use client";

import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/auth-provider";
import { useListQuery } from "@/hooks/use-list-query";
import type { Settlement, SettlementState } from "@/interfaces/recycler";
import { useDateFormat } from "@/lib/dates";
import { lorryLabel } from "@/lib/lorry-label";
import { settlementBalance } from "@/lib/settlement-balance";
import { getSettlements } from "@/services/recycler.service";
import { TestChip } from "@/components/weighing/test-chip";

export const SETTLEMENT_STATE_TONE: Record<
  SettlementState,
  "neutral" | "info" | "positive"
> = {
  DRAFT: "neutral",
  ISSUED: "info",
  LOCKED: "positive",
};

/**
 * Where a row opens (JB409): a company opens the 地磅单 the settlement belongs
 * to - settlement, payments and 归档 are done there; MSE, and a settlement
 * with no weighing, open the settlement itself.
 */
function settlementHref(row: Settlement, mse: boolean): string {
  return !mse && row.session ? `/weighing/${row.session}` : `/settlements/${row.id}`;
}

/** Both companies see this list; each sees only its own loads. */
export function Settlements() {
  const router = useRouter();
  const t = useTranslations();
  const df = useDateFormat();
  const { can, user } = useAuth();
  const mse = Boolean(user?.is_platform_staff);
  // date_from / date_to: the MSE overview's 今日结算金额 opens the
  // settlements it adds up (JB346c).
  const list = useListQuery(["state", "date_from", "date_to"]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["settlements", list.query],
    queryFn: () => getSettlements(list.query),
  });

  const columns = useMemo<ColumnDef<Settlement, unknown>[]>(
    () => [
      {
        accessorKey: "settlement_no",
        meta: { label: t("settlements.field.settlementNo") },
        header: ({ column }) => (
          <SortableHeader
            label={t("settlements.field.settlementNo")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-2">
            <span className="tabular font-medium text-foreground">
              {row.original.settlement_no}
            </span>
            <TestChip isTest={row.original.is_test} />
          </span>
        ),
      },
      {
        accessorKey: "state",
        meta: { label: t("settlements.field.state") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("settlements.field.state")}
          </span>
        ),
        cell: ({ row }) => (
          <StatusBadge
            label={t(`settlements.state.${row.original.state}`)}
            tone={SETTLEMENT_STATE_TONE[row.original.state]}
          />
        ),
      },
      // JB409 (客户 12-12b 事项 7 「如果保留独立的结算管理页面，必须自动关联对应
      // 的地磅单及订单编号」): each row names its 地磅单 and its order, and
      // opens the 地磅单, where it is settled, paid and archived.
      {
        accessorKey: "session_no",
        meta: { label: t("jb409.ticket.ticketNo") },
        header: () => (
          <span className="text-xs font-semibold text-muted-foreground">
            {t("jb409.ticket.ticketNo")}
          </span>
        ),
        cell: ({ row }) => (
          <span className="tabular block max-w-45 truncate">
            {row.original.session_no ?? t("common.emptyValue")}
          </span>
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
          <div className="min-w-0">
            <p className="tabular truncate">{row.original.dispatch_no}</p>
            {lorryLabel(t, row.original) && (
              <p className="tabular truncate text-xs font-medium text-foreground">{lorryLabel(t, row.original)}</p>
            )}
            <p className="max-w-45 truncate text-xs text-muted-foreground">
              {row.original.project_name}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "settled_weight_kg",
        meta: { label: t("settlements.field.settledWeight") },
        header: ({ column }) => (
          <div className="flex justify-end">
            <SortableHeader
              label={t("settlements.field.settledWeight")}
              isSorted={column.getIsSorted()}
              onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="min-w-0 text-right">
            <p className="tabular font-medium text-foreground">
              {row.original.settled_weight_kg}
            </p>
            {Number(row.original.deduction_weight_kg) > 0 && (
              <p className="tabular text-xs text-muted-foreground">
                −{row.original.deduction_weight_kg}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "total_amount",
        meta: { label: t("settlements.field.totalAmount") },
        header: ({ column }) => (
          <div className="flex justify-end">
            <SortableHeader
              label={t("settlements.field.totalAmount")}
              isSorted={column.getIsSorted()}
              onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
            />
          </div>
        ),
        cell: ({ row }) => (
          <span className="tabular block text-right font-medium text-foreground">
            {row.original.currency} {row.original.total_amount ?? "—"}
          </span>
        ),
      },
      {
        accessorKey: "outstanding",
        meta: { label: t("settlements.field.outstanding") },
        header: () => (
          <span className="block text-right text-xs font-semibold text-muted-foreground">
            {t("settlements.field.outstanding")}
          </span>
        ),
        cell: ({ row }) => {
          const owed = Number(row.original.outstanding ?? 0);
          // JB404: paid above the total reads 多付 RM X, never a negative 未付.
          const balance = settlementBalance(row.original.total_amount, row.original.amount_paid);
          if (balance?.kind === "OVERPAID") {
            return (
              <span className="tabular block text-right font-medium text-info">
                {t("jb404.balance.overpaid", { currency: row.original.currency, amount: balance.amount })}
              </span>
            );
          }
          return (
            <span
              className={
                owed > 0
                  ? "tabular block text-right font-medium text-warning"
                  : "tabular block text-right text-muted-foreground"
              }
            >
              {row.original.outstanding ?? "—"}
            </span>
          );
        },
      },
      {
        accessorKey: "issued_at",
        meta: { label: t("settlements.field.issuedAt") },
        header: ({ column }) => (
          <SortableHeader
            label={t("settlements.field.issuedAt")}
            isSorted={column.getIsSorted()}
            onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")}
          />
        ),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.issued_at
              ? df.date(row.original.issued_at)
              : t("common.emptyValue")}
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
              <Link href={settlementHref(row.original, mse)}>
                <Eye className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [t, df, mse],
  );

  const totalCount = data?.count ?? 0;

  return (
    <div className="flex h-[calc(100dvh-5rem)] flex-col gap-4">
      <ListHeader
        title={t("settlements.title")}
        subtitle={
          isLoading ? "—" : t("settlements.count", { count: totalCount })
        }
        action={
          can("settlement.create") && user?.portal !== "MSE_ADMIN" ? (
            <Button asChild>
              <Link href="/settlements/create">
                <Plus className="size-4" />
                {t("settlements.new")}
              </Link>
            </Button>
          ) : undefined
        }
      />

      <DataTable
        onRowClick={(row) => router.push(settlementHref(row, mse))}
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
        storageKey="settlements"
        filterPills={[
          {
            key: "all",
            label: t("common.all"),
            active: (list.filters.state ?? "") === "",
            onSelect: () => list.setFilter("state", undefined),
          },
          ...(["ISSUED", "LOCKED"] as const).map((state) => ({
            key: state,
            label: t(`settlements.state.${state}`),
            active: list.filters.state === state,
            onSelect: () => list.setFilter("state", state),
          })),
        ]}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />
    </div>
  );
}
