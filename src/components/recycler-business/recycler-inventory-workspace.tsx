"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  Banknote,
  Boxes,
  CheckCircle2,
  KeyRound,
  Loader2,
  PackageMinus,
  PackagePlus,
  Pencil,
  Plus,
  Scale,
  X,
} from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import { groupMoney } from "@/components/contractor-ops/category-management";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable } from "@/components/shared/data-table";
import { ExportButton } from "@/components/shared/export-button";
import {
  FieldWrapper,
  ListHeader,
  LoadFailed,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import type {
  InventoryAdjustmentPayload,
  InventoryMovement,
  InventoryTotals,
  WeightReportPeriod,
} from "@/interfaces/recycler-business";
import { useDateFormat } from "@/lib/dates";
import {
  adjustInventory,
  exportWeightReport,
  getInventory,
  getInventoryMovements,
  getWeightReport,
  setInventoryAmount,
} from "@/services/recycler-business.service";

/**
 * 库存管理 (JB410, 客户 12-12b 事项 9).
 *
 * One company stock, worked out from the weighbridge: 平台来源 and 私人客户
 * inbound are each added up for ever (an outbound never reduces them), the
 * outbound comes off ONE 公司总库存, and every row of the permanent ledger
 * names its weighbridge ticket. Amounts are what the recycler typed (a
 * platform load's issued settlement fills its own).
 */
const EMPTY_TOTALS: InventoryTotals = {
  platform_weight_kg: "0.000",
  private_weight_kg: "0.000",
  total_weight_kg: "0.000",
};

/** A weight as the other pages write it: 25,819.714 (the API may send many decimals). */
function useKg() {
  const format = useFormatter();
  return useCallback(
    (value: string | number | null | undefined) =>
      format.number(Number(value ?? 0), { maximumFractionDigits: 3 }),
    [format],
  );
}

/**
 * 地磅单 of a ledger row: its ticket, the ticket whose stock it takes back
 * (JB431: 作废 writes a row of its own, nothing is deleted), or an
 * adjustment's reason.
 */
export function MovementTicket({ row }: { row: InventoryMovement }) {
  const w = useTranslations("jb431.inventory");
  if (row.reverses_session_no) {
    return <span className="text-muted-foreground">{w("reversal", { no: row.reverses_session_no })}</span>;
  }
  if (row.weigh_session && row.session_no) {
    return (
      <Link
        href={`/weighing/${row.weigh_session}`}
        className="font-medium tabular-nums text-primary underline-offset-4 hover:underline"
        onClick={(event) => event.stopPropagation()}
      >
        {row.session_no}
      </Link>
    );
  }
  return <span className="text-muted-foreground">{row.kind === "ADJUSTMENT" ? row.reason : "—"}</span>;
}

export function RecyclerInventoryWorkspace() {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.inventory");
  const { can } = useAuth();
  const [adjusting, setAdjusting] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const range = { date_from: dateFrom || undefined, date_to: dateTo || undefined };
  const inventory = useQuery({
    queryKey: ["recycler-inventory", dateFrom, dateTo],
    queryFn: () => getInventory(range),
  });
  const totals: InventoryTotals = inventory.data?.totals ?? EMPTY_TOTALS;

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <ListHeader
        title={t("inventory.title")}
        subtitle={w("subtitle")}
        action={
          can("inventory.manage") ? (
            <Button onClick={() => setAdjusting(true)}>
              <Plus />
              {t("action.adjustInventory")}
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-wrap items-end gap-3" data-inventory-range="">
        <FieldWrapper label={w("from")}>
          <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
        </FieldWrapper>
        <FieldWrapper label={w("to")}>
          <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        </FieldWrapper>
        {(dateFrom || dateTo) && (
          <Button variant="ghost" onClick={() => { setDateFrom(""); setDateTo(""); }}>
            <X />
            {w("allTime")}
          </Button>
        )}
        <p className="pb-2 text-xs text-muted-foreground">{w("rangeHelp")}</p>
      </div>

      {inventory.isError ? (
        <LoadFailed onRetry={() => void inventory.refetch()} />
      ) : (
        <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SummaryTile
            icon={PackagePlus}
            label={t("inventory.platform")}
            hint={w("platformHint")}
            value={`${kg(totals.platform_weight_kg)} kg`}
            tone="text-info"
          />
          <SummaryTile
            icon={Boxes}
            label={w("privateInbound")}
            hint={w("privateHint")}
            value={`${kg(totals.private_weight_kg)} kg`}
            tone="text-warning"
          />
          <SummaryTile
            icon={PackageMinus}
            label={w("outbound")}
            value={`${kg(totals.outbound_weight_kg)} kg`}
            tone="text-destructive"
          />
          <SummaryTile
            icon={Scale}
            label={t("inventory.total")}
            hint={w("totalHint")}
            value={`${kg(totals.total_weight_kg)} kg`}
            tone="text-success"
          />
          <SummaryTile
            icon={Banknote}
            label={w("inboundAmount")}
            value={`RM ${groupMoney(totals.inbound_amount_rm ?? "0.00")}`}
            tone="text-info"
          />
          <SummaryTile
            icon={Banknote}
            label={w("outboundAmount")}
            value={`RM ${groupMoney(totals.outbound_amount_rm ?? "0.00")}`}
            tone="text-success"
          />
        </div>
      )}

      <Tabs defaultValue="movements" className="min-h-0 flex-1">
        <TabsList className="h-11 w-full justify-start p-1 sm:w-fit">
          <TabsTrigger value="movements" className="px-5 py-2">
            {t("inventory.movements")}
          </TabsTrigger>
          <TabsTrigger value="report" className="px-5 py-2">
            {w("reportTab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="movements" className="min-h-0">
          <MovementsPanel dateFrom={dateFrom} dateTo={dateTo} />
        </TabsContent>
        <TabsContent value="report" className="min-h-0">
          <WeightReportPanel />
        </TabsContent>
      </Tabs>
      {adjusting && <AdjustmentDialog onClose={() => setAdjusting(false)} />}
    </div>
  );
}

function SummaryTile({
  icon: Icon,
  label,
  hint,
  value,
  tone,
}: {
  icon: typeof Boxes;
  label: string;
  hint?: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="surface-panel flex min-w-0 items-center gap-3 rounded-xl px-4 py-3">
      <div className={`grid size-10 shrink-0 place-items-center rounded-lg bg-muted ${tone}`}>
        <Icon className="size-5" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

function MovementsPanel({ dateFrom, dateTo }: { dateFrom: string; dateTo: string }) {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.inventory");
  const adj = useTranslations("jb419.inventory");
  const df = useDateFormat();
  const { can } = useAuth();
  const list = useListQuery(["kind"]);
  const [editing, setEditing] = useState<InventoryMovement | null>(null);
  const query = {
    ...list.query,
    ...(dateFrom ? { date_from: dateFrom } : {}),
    ...(dateTo ? { date_to: dateTo } : {}),
  };
  const movements = useQuery({
    queryKey: ["recycler-inventory-movements", query],
    queryFn: () => getInventoryMovements(query),
  });
  const mayEdit = can("inventory.manage");

  const columns = useMemo<ColumnDef<InventoryMovement, unknown>[]>(
    () => [
      {
        accessorKey: "occurred_at",
        meta: { label: t("field.occurredAt") },
        header: () => t("field.occurredAt"),
        cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{df.dateTime(row.original.occurred_at)}</span>,
      },
      {
        accessorKey: "kind",
        meta: { label: t("field.type") },
        header: () => t("field.type"),
        cell: ({ row }) => w(`kind.${row.original.kind}`),
      },
      {
        accessorKey: "business_source",
        meta: { label: w("source") },
        header: () => w("source"),
        cell: ({ row }) =>
          row.original.kind === "INBOUND" && row.original.business_source ? (
            <div className="space-y-1">
              <TypeBadge label={w(`sourceName.${row.original.business_source}`)} />
              {row.original.party_name && <p className="text-xs text-muted-foreground">{row.original.party_name}</p>}
            </div>
          ) : row.original.kind === "OUTBOUND" && row.original.party_name ? (
            <span className="text-xs text-muted-foreground">{row.original.party_name}</span>
          ) : (
            <span className="text-muted-foreground">—</span>
          ),
      },
      {
        accessorKey: "session_no",
        meta: { label: w("ticket") },
        header: () => w("ticket"),
        cell: ({ row }) => <MovementTicket row={row.original} />,
      },
      {
        accessorKey: "quantity_kg",
        meta: { label: w("weight") },
        header: () => <span className="block text-right">{w("weight")}</span>,
        cell: ({ row }) => (
          <span className={row.original.quantity_kg.startsWith("-") ? "block text-right font-semibold text-destructive tabular-nums" : "block text-right font-semibold text-success tabular-nums"}>
            {row.original.quantity_kg.startsWith("-") ? "" : "+"}{kg(row.original.quantity_kg)} kg
          </span>
        ),
      },
      {
        // JB419 (客户 12-14b 事项 4): 「必须保留调整前后的库存重量」.
        accessorKey: "balance_before_kg",
        meta: { label: adj("balanceBefore") },
        header: () => <span className="block text-right">{adj("balanceBefore")}</span>,
        cell: ({ row }) =>
          row.original.balance_before_kg != null ? (
            <span className="block text-right tabular-nums text-muted-foreground">
              {kg(row.original.balance_before_kg)} kg
            </span>
          ) : (
            <span className="block text-right text-muted-foreground">—</span>
          ),
      },
      {
        accessorKey: "company_balance_after_kg",
        meta: { label: w("totalAfter") },
        header: () => <span className="block text-right">{w("totalAfter")}</span>,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums">
            {kg(row.original.company_balance_after_kg ?? row.original.balance_after_kg)} kg
          </span>
        ),
      },
      {
        accessorKey: "amount_rm",
        meta: { label: w("amount") },
        header: () => <span className="block text-right">{w("amount")}</span>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-0.5">
            <div className="text-right">
              <span className="tabular-nums">{row.original.amount_rm !== null ? `RM ${groupMoney(row.original.amount_rm)}` : "—"}</span>
              {row.original.amount_from_settlement && (
                <p className="text-xs text-muted-foreground">{w("fromSettlement")}</p>
              )}
            </div>
            {mayEdit && row.original.can_set_amount && (
              <Button
                size="icon"
                variant="ghost"
                title={w("editAmount")}
                aria-label={w("editAmount")}
                onClick={(event) => { event.stopPropagation(); setEditing(row.original); }}
              >
                <Pencil />
              </Button>
            )}
          </div>
        ),
      },
      {
        accessorKey: "operator_name",
        meta: { label: w("operator") },
        header: () => w("operator"),
        cell: ({ row }) => row.original.operator_name ?? row.original.recorded_by_name ?? "—",
      },
      {
        // JB419: 「…操作人员、时间及签核记录」 - who typed the six-digit PIN.
        accessorKey: "signed_by_name",
        meta: { label: adj("signedBy") },
        header: () => adj("signedBy"),
        cell: ({ row }) => row.original.signed_by_name || "—",
      },
    ],
    [df, t, w, adj, mayEdit, kg],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={movements.data?.results ?? []}
        totalCount={movements.data?.count ?? 0}
        page={list.page}
        pageSize={list.pageSize}
        isLoading={movements.isLoading}
        isError={movements.isError}
        hasFilters={list.hasFilters}
        search={list.search}
        sortBy={list.sortBy}
        sortOrder={list.sortOrder}
        storageKey="recycler-inventory-movements-jb410"
        filterPills={[
          { key: "all", label: t("filter.all"), active: !list.filters.kind, onSelect: () => list.setFilter("kind", undefined) },
          { key: "in", label: w("kind.INBOUND"), active: list.filters.kind === "INBOUND", onSelect: () => list.setFilter("kind", "INBOUND") },
          { key: "out", label: w("kind.OUTBOUND"), active: list.filters.kind === "OUTBOUND", onSelect: () => list.setFilter("kind", "OUTBOUND") },
          { key: "adjust", label: w("kind.ADJUSTMENT"), active: list.filters.kind === "ADJUSTMENT", onSelect: () => list.setFilter("kind", "ADJUSTMENT") },
        ]}
        onSearchChange={list.setSearch}
        onSortChange={list.setSort}
        onPageChange={list.setPage}
        onPageSizeChange={list.setPageSize}
        onClearFilters={list.clearFilters}
      />
      {editing && <AmountDialog movement={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function AmountDialog({ movement, onClose }: { movement: InventoryMovement; onClose: () => void }) {
  const w = useTranslations("jb410.inventory");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState(movement.amount_rm ?? "");
  const save = useMutation({
    mutationFn: () => setInventoryAmount(movement.id, amount.trim() === "" ? null : amount.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recycler-inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["recycler-inventory-movements"] });
      onClose();
    },
  });
  const label = movement.kind === "OUTBOUND" ? w("outboundAmount") : w("inboundAmount");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{w("amountHelp")}</DialogDescription>
        </DialogHeader>
        <FieldWrapper
          label={`${label} (RM)`}
          hint={
            movement.settlement_amount_rm
              ? w("settlementHint", { amount: groupMoney(movement.settlement_amount_rm) })
              : undefined
          }
        >
          <Input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} autoFocus />
        </FieldWrapper>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}><X />{common("cancel")}</Button>
          <Button disabled={save.isPending || (amount.trim() !== "" && !(Number(amount) >= 0))} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {common("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ReportMode = "day" | "month" | "range";

function WeightReportPanel() {
  const kg = useKg();
  const w = useTranslations("jb410.inventory");
  const [mode, setMode] = useState<ReportMode>("day");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const period: WeightReportPeriod = mode === "month" ? "month" : "day";
  const query = {
    period,
    ...(mode === "range" && dateFrom ? { date_from: dateFrom } : {}),
    ...(mode === "range" && dateTo ? { date_to: dateTo } : {}),
  };
  const report = useQuery({
    queryKey: ["recycler-weight-report", query],
    queryFn: () => getWeightReport(query),
    enabled: mode !== "range" || (dateFrom !== "" && dateTo !== ""),
  });
  const columns = [
    { key: "period", label: mode === "month" ? w("report.month") : w("report.day") },
    { key: "platform_inbound_kg", label: w("report.platformIn") },
    { key: "private_inbound_kg", label: w("report.privateIn") },
    { key: "inbound_kg", label: w("report.inbound") },
    { key: "outbound_kg", label: w("report.outbound") },
    { key: "adjustment_kg", label: w("report.adjustment") },
    { key: "closing_stock_kg", label: w("report.closing") },
  ] as const;
  const data = report.data;
  const subtitle = data ? w("report.subtitle", { from: data.date_from, to: data.date_to }) : "";

  return (
    <div className="surface-panel space-y-4 rounded-xl p-4 sm:p-6" data-weight-report="">
      <div className="flex flex-wrap items-end gap-3">
        <FieldWrapper label={w("report.mode")}>
          <Select value={mode} onValueChange={(value) => setMode(value as ReportMode)}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="day">{w("report.byDay")}</SelectItem>
              <SelectItem value="month">{w("report.byMonth")}</SelectItem>
              <SelectItem value="range">{w("report.byRange")}</SelectItem>
            </SelectContent>
          </Select>
        </FieldWrapper>
        {mode === "range" && (
          <>
            <FieldWrapper label={w("from")} required>
              <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            </FieldWrapper>
            <FieldWrapper label={w("to")} required>
              <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            </FieldWrapper>
          </>
        )}
        <div className="ml-auto">
          <ExportButton
            disabled={!data}
            title={w("report.title")}
            onExport={(format) =>
              exportWeightReport(query, format, {
                title: w("report.title"),
                subtitle,
                total_label: w("report.total"),
                empty_label: w("report.empty"),
                columns: columns.map((column) => ({ key: column.key, label: column.label })),
              })
            }
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {mode === "day" ? w("report.dayHelp") : mode === "month" ? w("report.monthHelp") : w("report.rangeHelp")}
        {data ? ` ${subtitle}` : ""}
      </p>
      {report.isError ? (
        <LoadFailed onRetry={() => void report.refetch()} />
      ) : !data ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {report.isLoading && report.fetchStatus !== "idle" ? <Loader2 className="mx-auto size-5 animate-spin" /> : w("report.pickRange")}
        </p>
      ) : (
        <div className="overflow-auto">
          <Table className="min-w-200">
            <TableHeader>
              <TableRow>
                <TableHead>{columns[0].label}</TableHead>
                {columns.slice(1).map((column) => (
                  <TableHead key={column.key} className="text-right">{column.label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.period}>
                  <TableCell className="tabular-nums">{row.period}</TableCell>
                  {columns.slice(1).map((column) => (
                    <TableCell key={column.key} className="text-right tabular-nums">
                      {kg(row[column.key as Exclude<typeof column.key, "period">])} kg
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow className="bg-muted/40 font-semibold">
                <TableCell>{w("report.total")}</TableCell>
                {columns.slice(1).map((column) => (
                  <TableCell key={column.key} className="text-right tabular-nums">
                    {kg(data.totals[column.key as Exclude<typeof column.key, "period">])} kg
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function AdjustmentDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.inventory");
  const adj = useTranslations("jb419.inventory");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [form, setForm] = useState<InventoryAdjustmentPayload>({
    quantity_kg: "",
    reason: "",
  });
  const save = useMutation({
    mutationFn: () => adjustInventory(form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["recycler-inventory"] });
      void queryClient.invalidateQueries({ queryKey: ["recycler-inventory-movements"] });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("inventory.adjustTitle")}</DialogTitle>
          <DialogDescription>{w("adjustHelp")}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FieldWrapper label={t("field.adjustmentWeight")} required hint={t("inventory.adjustmentHint")}>
            <Input type="number" step="0.001" value={form.quantity_kg} onChange={(event) => setForm({ ...form, quantity_kg: event.target.value })} />
          </FieldWrapper>
          <FieldWrapper label={t("field.reason")} required>
            <Textarea rows={4} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
          </FieldWrapper>
          {/* JB419 (客户 12-14b 事项 4): the final confirm asks for the PIN
              (the shared sign-off dialog opens on 【记录调整】). */}
          <p data-adjust-pin-note="" className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <KeyRound className="mt-0.5 size-4 shrink-0" />
            {adj("pinNote")}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}><X />{common("cancel")}</Button>
          <Button requires={[[Number(form.quantity_kg) !== 0 && Number.isFinite(Number(form.quantity_kg)), t("field.adjustmentWeight")], [form.reason, t("field.reason")]]}
                  disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
            {t("action.recordAdjustment")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
