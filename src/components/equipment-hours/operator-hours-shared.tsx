"use client";

/**
 * 操作人员工时 - the pieces the 设备操作员工时 page and the 操作人员工时结算 page
 * share (JB356, 客户 12-07 事项 9):
 *
 * - 「完善操作人员正常工时及超时工时单价设定」: 【工时单价】 and its window - one
 *   operator's 正常工时单价 / 超时工时单价, or a company's default for its
 *   operators who have none; each from a 生效日期, with its 价格历史 (PIN).
 * - 「自动汇总工时及计算金额」: the totals per operator and overall (rows with
 *   no rate say 「未设单价」 and count 0).
 * - the 工时结算单 a row is in, as a tag.
 *
 * Nothing here imports the 核对与结算 dialogs, so the hours page stays light.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Coins, Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Fragment, useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { FieldWrapper, QueryFailedNote, StatusBadge, type StatusTone } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import type {
  OperatorHoursOperatorTotals,
  OperatorHoursTotals,
  OperatorStatementStatus,
  OperatorStatementTag,
} from "@/interfaces/equipment-hours";
import { useDateFormat } from "@/lib/dates";
import {
  getOperatorRateHistory,
  getOperatorRateOptions,
  getOperatorRates,
  ALL_COMPANIES,
  OWN_COMPANY,
  setOperatorRate,
  type OperatorRateRow,
  type OperatorRateScope,
} from "@/services/operator-hours.service";

/** Who works on the operator hours money (the rental pages' people, JB255). */
export const OPERATOR_HOURS_PERMISSION = "equipment.manage";

/** The 操作人员工时结算 page. */
export const OPERATOR_STATEMENTS_HREF = "/operator-hours-statements";

/** An operator's name as the server matches it: spaces folded, any case. */
export function operatorKeyOf(name: string | null | undefined): string {
  return (name ?? "").split(/\s+/).filter(Boolean).join(" ").toLowerCase();
}

/** RM with two places and thousands commas; 「—」 when hidden or none. */
export function ohMoney(value: string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  return number.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A company as the screens name it: 本公司 for `self`; JB417 「全部公司」 for `all_companies`. */
export function companyLabel(t: (key: string) => string, key: string, name: string): string {
  if (key === ALL_COMPANIES) return t("company.all");
  return key === OWN_COMPANY ? t("company.self") : name || "—";
}

export const STATUS_TONE: Record<OperatorStatementStatus, StatusTone> = {
  CHECKING: "warning",
  CHECKED: "info",
  SETTLED: "positive",
  CANCELLED: "neutral",
};

/** The 工时结算单 a row is in: 「OHS-…-001 · 已结算」. */
export function OperatorStatementTagBadge({ tag }: { tag: OperatorStatementTag | null | undefined }) {
  const t = useTranslations("jb356");
  if (!tag) return null;
  return (
    <span data-slot="operator-statement-tag" className="inline-flex">
      <StatusBadge label={`${tag.statement_no} · ${t(`status.${tag.status}`)}`} tone={STATUS_TONE[tag.status]} />
    </span>
  );
}

/**
 * The money of one hours row: its amount (or 「未设单价」) and, under it, the
 * two rates it was priced by.
 */
export function RowAmount({
  amount,
  normalRate,
  overtimeRate,
  rateMissing,
  hoursKnown,
}: {
  amount: string | null | undefined;
  normalRate: string | null | undefined;
  overtimeRate: string | null | undefined;
  rateMissing: boolean | undefined;
  hoursKnown: boolean;
}) {
  const t = useTranslations("jb356");
  if (rateMissing) {
    return (
      <span className="text-xs font-medium text-warning" data-slot="row-no-rate">
        {t("rates.none")}
      </span>
    );
  }
  if (!hoursKnown) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="flex flex-col items-end">
      <span className="font-semibold">{ohMoney(amount)}</span>
      {normalRate != null ? (
        <span className="text-2xs text-muted-foreground">
          {t("rates.pair", { normal: ohMoney(normalRate), overtime: ohMoney(overtimeRate) })}
        </span>
      ) : null}
    </span>
  );
}

/**
 * 「自动汇总工时及计算金额」: the rows' total and each operator's - 笔数,
 * 正常 / 超时工时, the two amounts and their sum; how many rows have no rate.
 * An operator's line picks him in the filter.
 */
export function OperatorHoursTotalsPanel({
  totals,
  operators,
  amountsHidden,
  onPickOperator,
}: {
  totals: OperatorHoursTotals | undefined;
  operators: readonly OperatorHoursOperatorTotals[] | undefined;
  amountsHidden: boolean;
  onPickOperator?: (key: string) => void;
}) {
  const t = useTranslations("jb356");
  const [open, setOpen] = useState(true);
  if (!totals || totals.session_count === 0) return null;
  return (
    <section className="surface-panel space-y-3 rounded-xl px-4 py-3 sm:px-6" data-slot="operator-hours-totals">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <h3 className="text-base font-semibold">{t("totals.title")}</h3>
        <p className="tabular text-sm">
          {t("totals.line", {
            count: totals.session_count,
            normal: totals.normal_hours,
            overtime: totals.overtime_hours,
          })}
        </p>
        {!amountsHidden ? (
          <p className="tabular text-base font-semibold" data-slot="operator-hours-total-amount">
            {t("totals.amount", { amount: ohMoney(totals.amount) })}
          </p>
        ) : null}
        {totals.unpriced_count ? (
          <p className="text-sm font-medium text-warning" data-slot="operator-hours-unpriced">
            {t("totals.unpriced", { count: totals.unpriced_count })}
          </p>
        ) : null}
        {totals.incomplete_count ? (
          <p className="text-sm text-muted-foreground">{t("totals.incomplete", { count: totals.incomplete_count })}</p>
        ) : null}
        {operators && operators.length ? (
          <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setOpen((value) => !value)}>
            {open ? <ChevronDown /> : <ChevronRight />}
            {t("totals.byOperator")}
          </Button>
        ) : null}
      </div>
      {open && operators && operators.length ? (
        <div className="overflow-x-auto rounded-lg border">
          <Table className="text-sm">
            <TableHeader>
              <TableRow>
                <TableHead>{t("col.operator")}</TableHead>
                <TableHead className="text-right">{t("col.rows")}</TableHead>
                <TableHead className="text-right">{t("col.normalHours")}</TableHead>
                <TableHead className="text-right">{t("col.overtimeHours")}</TableHead>
                {!amountsHidden ? (
                  <>
                    <TableHead className="text-right">{t("col.normalAmount")}</TableHead>
                    <TableHead className="text-right">{t("col.overtimeAmount")}</TableHead>
                    <TableHead className="text-right">{t("col.amount")}</TableHead>
                  </>
                ) : null}
                <TableHead>{t("col.note")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {operators.map((row) => (
                <TableRow
                  key={row.operator_key || "none"}
                  data-slot="operator-hours-total-row"
                  className={row.operator_key && onPickOperator ? "cursor-pointer" : undefined}
                  onClick={() => {
                    if (row.operator_key && onPickOperator) onPickOperator(row.operator_key);
                  }}
                >
                  <TableCell className="font-medium">{row.operator_name || t("filter.noOperator")}</TableCell>
                  <TableCell className="tabular text-right">{row.session_count}</TableCell>
                  <TableCell className="tabular text-right">{row.normal_hours}</TableCell>
                  <TableCell className="tabular text-right">{row.overtime_hours}</TableCell>
                  {!amountsHidden ? (
                    <>
                      <TableCell className="tabular text-right">{ohMoney(row.normal_amount)}</TableCell>
                      <TableCell className="tabular text-right">{ohMoney(row.overtime_amount)}</TableCell>
                      <TableCell className="tabular text-right font-semibold">{ohMoney(row.amount)}</TableCell>
                    </>
                  ) : null}
                  <TableCell className="text-xs">
                    {[
                      row.unpriced_count ? t("totals.unpriced", { count: row.unpriced_count }) : "",
                      row.incomplete_count ? t("totals.incomplete", { count: row.incomplete_count }) : "",
                    ]
                      .filter(Boolean)
                      .join("；")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </section>
  );
}

/** 【工时单价】 - for the people who work the rental money, with 「金额查看」. */
export function OperatorRatesButton({ variant = "outline" }: { variant?: "outline" | "default" }) {
  const t = useTranslations("jb356");
  const { can, user } = useAuth();
  const seesAmounts = useSeesAmounts();
  const [open, setOpen] = useState(false);
  if (user?.is_field_staff || !can(OPERATOR_HOURS_PERMISSION) || !seesAmounts) return null;
  return (
    <>
      <Button variant={variant} data-slot="operator-rates-button" onClick={() => setOpen(true)}>
        <Coins />
        {t("rates.open")}
      </Button>
      {open ? <OperatorRatesDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** The rates as they stand, each with its 价格历史, and 【新增单价】. */
export function OperatorRatesDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslations("jb356");
  const df = useDateFormat();
  const rates = useQuery({ queryKey: ["operator-hours", "rates"], queryFn: getOperatorRates });
  const [adding, setAdding] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const rows = rates.data?.rows ?? [];
  const groups: { scope: OperatorRateScope; title: string; rows: OperatorRateRow[] }[] = [
    { scope: "OPERATOR", title: t("rates.byOperator"), rows: rows.filter((row) => row.scope === "OPERATOR") },
    { scope: "SUPPLIER", title: t("rates.byCompany"), rows: rows.filter((row) => row.scope === "SUPPLIER") },
  ];
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent data-slot="operator-rates-dialog" className="max-h-[92dvh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{t("rates.title")}</DialogTitle>
          <DialogDescription>{t("rates.help")}</DialogDescription>
        </DialogHeader>
        <QueryFailedNote query={rates} what={t("rates.title")} />
        {rates.isLoading ? (
          <div className="grid min-h-24 place-items-center">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : null}
        {!adding ? (
          <div className="flex justify-end">
            <Button size="lg" data-slot="operator-rate-add" onClick={() => setAdding(true)}>
              <Plus />
              {t("rates.add")}
            </Button>
          </div>
        ) : (
          <OperatorRateForm onDone={() => setAdding(false)} />
        )}
        {rates.isSuccess && !rows.length ? (
          <p className="rounded-xl border border-dashed p-6 text-center text-base text-muted-foreground">
            {t("rates.empty")}
          </p>
        ) : null}
        {groups.map((group) =>
          group.rows.length ? (
            <section key={group.scope} className="space-y-2" data-slot={`operator-rates-${group.scope}`}>
              <h3 className="text-base font-semibold">{group.title}</h3>
              <div className="overflow-x-auto rounded-lg border">
                <Table className="text-base">
                  <TableHeader>
                    <TableRow>
                      <TableHead>{group.scope === "OPERATOR" ? t("col.operator") : t("col.company")}</TableHead>
                      <TableHead className="text-right">{t("rates.normal")}</TableHead>
                      <TableHead className="text-right">{t("rates.overtime")}</TableHead>
                      <TableHead>{t("rates.from")}</TableHead>
                      <TableHead>{t("rates.before")}</TableHead>
                      <TableHead className="text-right" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {group.rows.map((row) => (
                      <Fragment key={row.id}>
                        <TableRow data-slot="operator-rate-row">
                          <TableCell className="font-medium">
                            {row.scope === "OPERATOR"
                              ? row.operator_name
                              : companyLabel(t, row.supplier_key, row.supplier_name)}
                          </TableCell>
                          <TableCell className="tabular text-right">{ohMoney(row.normal_rate)}</TableCell>
                          <TableCell className="tabular text-right">{ohMoney(row.overtime_rate)}</TableCell>
                          <TableCell className="tabular whitespace-nowrap">
                            {df.date(row.effective_from)}
                            {row.upcoming ? (
                              <span className="ml-1 text-xs text-info">{t("rates.upcoming")}</span>
                            ) : null}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {row.previous
                              ? t("rates.previous", {
                                  normal: ohMoney(row.previous.normal_rate),
                                  overtime: ohMoney(row.previous.overtime_rate),
                                  date: df.date(row.previous.effective_from),
                                })
                              : "—"}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setHistory(history === row.id ? null : row.id)}
                            >
                              {history === row.id ? <ChevronDown /> : <ChevronRight />}
                              {t("rates.history")}
                            </Button>
                          </TableCell>
                        </TableRow>
                        {history === row.id ? (
                          <TableRow>
                            <TableCell colSpan={6} className="bg-muted/30">
                              <RateHistory row={row} />
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </section>
          ) : null,
        )}
        <p className="text-sm text-muted-foreground">{t("rates.note")}</p>
      </DialogContent>
    </Dialog>
  );
}

function RateHistory({ row }: { row: OperatorRateRow }) {
  const t = useTranslations("jb356");
  const df = useDateFormat();
  const history = useQuery({
    queryKey: ["operator-hours", "rate-history", row.scope, row.operator_key, row.supplier_key],
    queryFn: () => getOperatorRateHistory(row),
  });
  return (
    <div className="space-y-1" data-slot="operator-rate-history">
      <QueryFailedNote query={history} what={t("rates.history")} />
      {(history.data?.rows ?? []).map((item) => (
        <p key={item.id} className="tabular text-sm">
          {t("rates.historyLine", {
            date: df.date(item.effective_from),
            normal: ohMoney(item.normal_rate),
            overtime: ohMoney(item.overtime_rate),
            by: item.created_by_name || "—",
            at: df.dateTime(item.created_at),
          })}
          {item.note ? ` · ${item.note}` : ""}
        </p>
      ))}
    </div>
  );
}

/** Today in the browser's own day, `YYYY-MM-DD`. */
function today(): string {
  const now = new Date();
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** 【新增单价】: whom it is for, the two rates, from when, a note - then the PIN. */
function OperatorRateForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("jb356");
  const tCommon = useTranslations("common");
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ["operator-hours", "rate-options"], queryFn: getOperatorRateOptions });
  const [scope, setScope] = useState<OperatorRateScope>("OPERATOR");
  const [operator, setOperator] = useState("");
  const [company, setCompany] = useState("");
  const [normal, setNormal] = useState("");
  const [overtime, setOvertime] = useState("");
  const [from, setFrom] = useState(today());
  const [note, setNote] = useState("");
  const operatorName = (options.data?.operators ?? []).find((row) => row.key === operator)?.name ?? "";
  const save = useMutation({
    mutationFn: () =>
      setOperatorRate({
        scope,
        ...(scope === "OPERATOR" ? { operator_name: operatorName } : { supplier_key: company }),
        normal_rate: normal.replace(/,/g, "").trim(),
        overtime_rate: overtime.replace(/,/g, "").trim(),
        effective_from: from,
        note: note.trim(),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["operator-hours"] });
      void qc.invalidateQueries({ queryKey: ["equipment-hours"] });
      onDone();
    },
  });
  const rate = (value: string) => /^\d{1,5}(\.\d{1,2})?$/.test(value.replace(/,/g, "").trim());
  return (
    <section className="space-y-3 rounded-xl border p-4" data-slot="operator-rate-form">
      <h3 className="text-base font-semibold">{t("rates.add")}</h3>
      <div role="radiogroup" aria-label={t("rates.for")} className="inline-flex rounded-lg border bg-muted/40 p-1">
        {(["OPERATOR", "SUPPLIER"] as const).map((each) => (
          <Button
            key={each}
            role="radio"
            aria-checked={scope === each}
            variant={scope === each ? "default" : "ghost"}
            className="h-10 px-4 text-base"
            onClick={() => setScope(each)}
          >
            {each === "OPERATOR" ? t("rates.forOperator") : t("rates.forCompany")}
          </Button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {scope === "OPERATOR" ? (
          <FieldWrapper label={t("col.operator")} required>
            <Select value={operator || undefined} onValueChange={setOperator}>
              <SelectTrigger aria-label={t("col.operator")} className="h-11 text-base">
                <SelectValue placeholder={t("rates.chooseOperator")} />
              </SelectTrigger>
              <SelectContent>
                {(options.data?.operators ?? []).map((row) => (
                  <SelectItem key={row.key} value={row.key}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={options} what={t("col.operator")} />
          </FieldWrapper>
        ) : (
          <FieldWrapper label={t("col.company")} required>
            <Select value={company || undefined} onValueChange={setCompany}>
              <SelectTrigger aria-label={t("col.company")} className="h-11 text-base">
                <SelectValue placeholder={t("rates.chooseCompany")} />
              </SelectTrigger>
              <SelectContent>
                {(options.data?.companies ?? []).map((row) => (
                  <SelectItem key={row.key} value={row.key}>
                    {companyLabel(t, row.key, row.name)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={options} what={t("col.company")} />
          </FieldWrapper>
        )}
        <FieldWrapper label={t("rates.from")} required>
          <Input type="date" className="h-11 text-base" value={from} onChange={(event) => setFrom(event.target.value)} />
        </FieldWrapper>
        <FieldWrapper label={t("rates.normal")} required hint={t("rates.perHour")}>
          <Input
            inputMode="decimal"
            className="h-11 text-base"
            value={normal}
            placeholder="0.00"
            onChange={(event) => setNormal(event.target.value)}
          />
        </FieldWrapper>
        <FieldWrapper label={t("rates.overtime")} required hint={t("rates.perHour")}>
          <Input
            inputMode="decimal"
            className="h-11 text-base"
            value={overtime}
            placeholder="0.00"
            onChange={(event) => setOvertime(event.target.value)}
          />
        </FieldWrapper>
      </div>
      <FieldWrapper label={t("rates.noteLabel")} optional={tCommon("optional")}>
        <Textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} />
      </FieldWrapper>
      <p className="text-sm text-muted-foreground">{t("rates.pin")}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="lg" onClick={onDone}>
          {t("rates.cancel")}
        </Button>
        <Button
          size="lg"
          data-slot="operator-rate-save"
          requires={[
            [scope === "OPERATOR" ? operator : company, scope === "OPERATOR" ? t("col.operator") : t("col.company")],
            [rate(normal), t("rates.normal")],
            [rate(overtime), t("rates.overtime")],
            [from, t("rates.from")],
          ]}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="animate-spin" /> : <Coins />}
          {t("rates.save")}
        </Button>
      </div>
    </section>
  );
}

/** 按月 after 按日 (addendum 12-07 B): 「其中 X 天已按日结算（号码）」. */
export function DaySettledNote({ settled }: { settled?: { days: number; numbers: string } }) {
  const t = useTranslations("jb356");
  if (!settled?.days) return null;
  return (
    <p className="rounded-lg border border-info/30 bg-info/10 p-3 text-base" data-slot="statement-day-settled">
      {t("statement.daySettled", { count: settled.days, numbers: settled.numbers })}
    </p>
  );
}
