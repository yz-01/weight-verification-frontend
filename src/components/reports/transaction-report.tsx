"use client";

import { useQuery } from "@tanstack/react-query";
import { FilterX } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { useAuth } from "@/components/providers/auth-provider";
import { ExportButton } from "@/components/shared/export-button";
import { FilterBar, FilterField, ListHeader, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useListQuery } from "@/hooks/use-list-query";
import { WASTE_TYPES } from "@/interfaces/contractor";
import {
  SETTLEMENT_STATES,
  type SettlementState,
  type TransactionCurrencySummary,
  type TransactionReport as TransactionReportData,
} from "@/interfaces/recycler";
import {
  exportTransactions,
  getTransactionReport,
} from "@/services/recycler.service";
import { NOT_LIVE } from "@/lib/live-refresh";

const ALL_STATES = "__all__";

const STATE_TONE: Record<
  SettlementState,
  "neutral" | "positive" | "info"
> = {
  DRAFT: "neutral",
  ISSUED: "info",
  LOCKED: "positive",
};

export function TransactionReport() {
  const t = useTranslations();
  const formatter = useFormatter();
  const { can } = useAuth();
  const list = useListQuery(["state", "currency", "date_from", "date_to"]);

  const filters = {
    state: list.filters.state,
    currency: list.filters.currency,
    date_from: list.filters.date_from,
    date_to: list.filters.date_to,
  };
  const report = useQuery({
    queryKey: ["transactions", "report", filters],
    queryFn: () => getTransactionReport(filters),
    // An aggregation: refreshed by the person, not by the realtime layer (S1).
    meta: NOT_LIVE,
  });

  async function handleExport(format: "xlsx" | "pdf") {
    await exportTransactions({
      format,
      title: t("reports.transaction.title"),
      subtitle: t("reports.transaction.subtitle"),
      emptyLabel: t("common.emptyValue"),
      query: filters,
      columns: [
        { key: "settlement_no", label: t("settlements.field.settlementNo") },
        {
          key: "state",
          label: t("settlements.field.state"),
          values: Object.fromEntries(
            SETTLEMENT_STATES.map((state) => [
              state,
              t(`settlements.state.${state}`),
            ]),
          ),
        },
        { key: "dispatch_no", label: t("settlements.field.dispatchNo") },
        // JB432: an order with several lorries has one settlement per lorry.
        { key: "trip_no", label: t("jb432.settlement.whichLorry") },
        {
          key: "waste_type",
          label: t("dispatches.field.wasteType"),
          values: Object.fromEntries(
            WASTE_TYPES.map((kind) => [
              kind,
              t(`dispatches.wasteType.${kind}`),
            ]),
          ),
        },
        { key: "project_name", label: t("settlements.field.project") },
        { key: "contractor_name", label: t("settlements.field.contractor") },
        { key: "recycler_name", label: t("settlements.field.recycler") },
        { key: "net_weight_kg", label: t("settlements.field.netWeight") },
        {
          key: "deduction_weight_kg",
          label: t("settlements.field.deductionWeight"),
        },
        {
          key: "settled_weight_kg",
          label: t("settlements.field.settledWeight"),
        },
        { key: "unit_price", label: t("settlements.field.unitPrice") },
        { key: "total_amount", label: t("settlements.field.totalAmount") },
        { key: "currency", label: t("reports.transaction.currency") },
        { key: "amount_paid", label: t("settlements.field.amountPaid") },
        { key: "outstanding", label: t("settlements.field.outstanding") },
        { key: "overpaid_amount", label: t("jb404.report.overpaidAmount") },
        { key: "issued_at", label: t("settlements.field.issuedAt") },
      ],
    });
  }

  return (
    <div className="space-y-4">
      <ListHeader
        title={t("reports.transaction.title")}
        subtitle={t("reports.transaction.subtitle")}
        action={
          can("report.export") ? (
            <ExportButton
              onExport={handleExport}
              disabled={report.isLoading}
            />
          ) : undefined
        }
      />

      <section aria-label={t("reports.transaction.filters")}>
        <FilterBar>
          <FilterField label={t("reports.transaction.state")} className="sm:w-48">
            <Select
              value={list.filters.state ?? ALL_STATES}
              onValueChange={(value) =>
                list.setFilter(
                  "state",
                  value === ALL_STATES ? undefined : value,
                )
              }
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATES}>
                  {t("reports.transaction.allStates")}
                </SelectItem>
                {SETTLEMENT_STATES.map((state) => (
                  <SelectItem key={state} value={state}>
                    {t(`settlements.state.${state}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField
            label={t("reports.transaction.currency")}
            htmlFor="report-currency"
            className="sm:w-32"
          >
            <Input
              id="report-currency"
              inputMode="text"
              maxLength={3}
              placeholder={t("reports.transaction.currencyPlaceholder")}
              value={list.filters.currency ?? ""}
              onChange={(event) =>
                list.setFilter(
                  "currency",
                  event.target.value.toUpperCase() || undefined,
                )
              }
            />
          </FilterField>

          <DateFilter
            id="transaction-date-from"
            label={t("reports.filter.dateFrom")}
            value={list.filters.date_from ?? ""}
            onChange={(value) => list.setFilter("date_from", value)}
          />
          <DateFilter
            id="transaction-date-to"
            label={t("reports.filter.dateTo")}
            value={list.filters.date_to ?? ""}
            onChange={(value) => list.setFilter("date_to", value)}
          />

            <Button
              variant="outline"
              disabledReason={
                !list.hasFilters ? t("common.noFiltersSet") : undefined
              }
              disabled={!list.hasFilters}
              onClick={list.clearFilters}
            >
              <FilterX className="size-4" />
              {t("reports.filter.clear")}
            </Button>
        </FilterBar>
      </section>

      {report.isLoading ? (
        <ReportSkeleton />
      ) : report.isError ? (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-sm text-destructive">
          {t("errors.genericBody")}
        </p>
      ) : (
        <ReportBody data={report.data} formatter={formatter} />
      )}
    </div>
  );
}

function DateFilter({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <FilterField label={label} htmlFor={id} className="sm:w-44">
      <Input
        id={id}
        type="date"
        value={value}
        onChange={(event) => onChange(event.target.value || undefined)}
      />
    </FilterField>
  );
}

function ReportSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}

function ReportBody({
  data,
  formatter,
}: {
  data: TransactionReportData | undefined;
  formatter: ReturnType<typeof useFormatter>;
}) {
  const t = useTranslations();
  const report = data ?? {
    total_transactions: 0,
    by_currency: [],
    by_state: [],
    by_waste_type: [],
  };

  if (report.total_transactions === 0) {
    return (
      <p className="rounded-xl border border-dashed border-panel-border px-6 py-12 text-center text-sm text-muted-foreground">
        {t("reports.empty")}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <section
        aria-label={t("reports.transaction.summary")}
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Metric
          label={t("reports.transaction.transactions")}
          value={formatter.number(report.total_transactions)}
        />
        {report.by_currency.map((row) => (
          <Metric
            key={row.currency}
            label={`${row.currency} ${t("reports.transaction.totalAmount")}`}
            value={money(formatter, row.total_amount, row.currency)}
            detail={`${t("reports.transaction.outstanding")}: ${money(
              formatter,
              row.outstanding,
              row.currency,
            )}${overpaidNote(t, formatter, row)}`}
          />
        ))}
      </section>

      <ReportTable
        title={t("reports.transaction.byCurrency")}
        headers={[
          t("reports.transaction.currency"),
          t("reports.transaction.transactions"),
          t("reports.transaction.netWeight"),
          t("reports.transaction.deductions"),
          t("reports.transaction.settledWeight"),
          t("reports.transaction.totalAmount"),
          t("reports.transaction.paid"),
          t("reports.transaction.outstanding"),
        ]}
        rows={report.by_currency.map((row) => [
          row.currency,
          formatter.number(row.transactions),
          weight(formatter, row.net_weight_kg),
          weight(formatter, row.deduction_weight_kg),
          weight(formatter, row.settled_weight_kg),
          money(formatter, row.total_amount, row.currency),
          money(formatter, row.amount_paid, row.currency),
          `${money(formatter, row.outstanding, row.currency)}${overpaidNote(t, formatter, row)}`,
        ])}
      />

      <section className="space-y-3">
        <h2 className="panel-title">
          {t("reports.transaction.byState")}
        </h2>
        <div className="surface-panel overflow-hidden rounded-xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("reports.transaction.state")}</TableHead>
                <TableHead>{t("reports.transaction.currency")}</TableHead>
                <TableHead className="text-right">
                  {t("reports.transaction.transactions")}
                </TableHead>
                <TableHead className="text-right">
                  {t("reports.transaction.settledWeight")}
                </TableHead>
                <TableHead className="text-right">
                  {t("reports.transaction.totalAmount")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.by_state.map((row) => (
                <TableRow key={`${row.state}-${row.currency}`}>
                  <TableCell>
                    <StatusBadge
                      label={t(`settlements.state.${row.state}`)}
                      tone={STATE_TONE[row.state]}
                    />
                  </TableCell>
                  <TableCell>{row.currency}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatter.number(row.transactions)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {weight(formatter, row.settled_weight_kg)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {money(formatter, row.total_amount, row.currency)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <ReportTable
        title={t("reports.transaction.byWasteType")}
        headers={[
          t("dispatches.field.wasteType"),
          t("reports.transaction.currency"),
          t("reports.transaction.transactions"),
          t("reports.transaction.settledWeight"),
          t("reports.transaction.totalAmount"),
        ]}
        rows={report.by_waste_type.map((row) => [
          t(`dispatches.wasteType.${row.waste_type}`),
          row.currency,
          formatter.number(row.transactions),
          weight(formatter, row.settled_weight_kg),
          money(formatter, row.total_amount, row.currency),
        ])}
      />
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="surface-panel min-h-28 min-w-0 rounded-xl p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="kpi-figure mt-3 break-words text-2xl text-foreground">{value}</p>
      {detail && (
        <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
      )}
    </div>
  );
}

function ReportTable({
  title,
  headers,
  rows,
}: {
  title: string;
  headers: string[];
  rows: string[][];
}) {
  return (
    <section className="space-y-3">
      <h2 className="panel-title">{title}</h2>
      <div className="surface-panel overflow-hidden rounded-xl">
        <Table>
          <TableHeader>
            <TableRow>
              {headers.map((header, index) => (
                <TableHead key={header} className={index ? "text-right" : ""}>
                  {header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, rowIndex) => (
              <TableRow key={`${row[0]}-${rowIndex}`}>
                {row.map((value, index) => (
                  <TableCell
                    key={`${index}-${value}`}
                    className={
                      index ? "text-right tabular-nums" : "font-medium"
                    }
                  >
                    {value}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function weight(
  formatter: ReturnType<typeof useFormatter>,
  value: string | null,
): string {
  return `${formatter.number(Number(value ?? 0), {
    maximumFractionDigits: 2,
  })} kg`;
}

function money(
  formatter: ReturnType<typeof useFormatter>,
  value: string | null,
  currency: string,
): string {
  try {
    return formatter.number(Number(value ?? 0), {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    });
  } catch {
    return `${currency} ${formatter.number(Number(value ?? 0), {
      maximumFractionDigits: 2,
    })}`;
  }
}

/**
 * JB404 (客户 12-12 事项 7): 多付 next to 未付, only when something was paid
 * above a settlement's total. 未付 itself is never negative.
 */
function overpaidNote(
  t: (key: string) => string,
  formatter: ReturnType<typeof useFormatter>,
  row: TransactionCurrencySummary,
): string {
  if (!(Number(row.overpaid_amount ?? 0) > 0)) return "";
  return ` · ${t("jb404.report.overpaid")}: ${money(formatter, row.overpaid_amount ?? null, row.currency)}`;
}
