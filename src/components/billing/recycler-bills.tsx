"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { InvoiceDetailView, InvoiceStateCell, PENDING_STATES } from "@/components/billing/invoice-detail";
import { useAuth } from "@/components/providers/auth-provider";
import { ExportButton } from "@/components/shared/export-button";
import { FileActionButtons } from "@/components/shared/file-actions";
import { FieldWrapper, LoadFailed } from "@/components/shared/page-primitives";
import { RecordSendLog } from "@/components/shared/record-send-log";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Invoice, InvoiceKind } from "@/interfaces/billing";
import { useDateFormat } from "@/lib/dates";
import { localToday } from "@/lib/local-date";
import { createPayment, exportInvoices, getInvoice, getInvoices, invoicePdfFile } from "@/services/billing.service";
import { clickOpensRow } from "@/components/shared/inside-row-control";

export type BillTab = "pending" | "archived" | "all";

/** The list query of one tab (JB411): 待付款 = still owed, 已归档 = paid and confirmed. */
export function billQuery(kind: InvoiceKind, tab: BillTab, search: { invoice_no?: string; month?: string; date_from?: string; date_to?: string }) {
  return {
    kind,
    page_size: 100,
    sort_by: "period_start",
    sort_order: "desc" as const,
    ...(tab === "pending" ? { unpaid: true } : tab === "archived" ? { state: "PAID" } : {}),
    ...Object.fromEntries(Object.entries(search).filter(([, value]) => value)),
  };
}

/** Whether 【上传付款凭证】 is offered on a row: owed, and no slip already waiting for MSE. */
export function canUploadSlip(invoice: Pick<Invoice, "state" | "has_pending_payment">) {
  return PENDING_STATES.includes(invoice.state) && !invoice.has_pending_payment;
}

/**
 * A recycler's 账单与佣金 (JB411, 客户 12-12b 事项10). Two kinds kept apart
 * (「平台订阅费用与业务佣金分别统计」): 佣金账单 and 订阅费账单, never one
 * balance. Under each, 待付款 / 已归档 / 全部; search by 账单编号, 月份 and
 * dates; a row opens the whole bill (orders, slips, 预览 · 打印 · 导出); an
 * owed bill takes its 付款凭证 in one step.
 */
export function RecyclerBills() {
  const t = useTranslations("jb411");
  const common = useTranslations("common");
  const df = useDateFormat();
  const format = useFormatter();
  const locale = useLocale();
  const { can } = useAuth();
  const [kind, setKind] = useState<InvoiceKind>("COMMISSION");
  const [tab, setTab] = useState<BillTab>("pending");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [month, setMonth] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [paying, setPaying] = useState<Invoice | null>(null);

  const query = billQuery(kind, tab, { invoice_no: invoiceNo.trim(), month, date_from: dateFrom, date_to: dateTo });
  const bills = useQuery({ queryKey: ["billing", "invoices", "recycler", query], queryFn: () => getInvoices(query) });
  const detail = useQuery({ queryKey: ["billing", "invoice", viewing?.id], queryFn: () => getInvoice(viewing!.id), enabled: Boolean(viewing) });
  const rows = bills.data?.results ?? [];
  const searching = Boolean(invoiceNo || month || dateFrom || dateTo);
  const commission = kind === "COMMISSION";
  const money = (value: string, currency: string) => format.number(Number(value), { style: "currency", currency });
  const weight = (value: string) => format.number(Number(value), { maximumFractionDigits: 3 });

  async function runExport(exportFormat: "xlsx" | "pdf") {
    await exportInvoices({
      format: exportFormat,
      title: t(`kindTabs.${kind}`),
      subtitle: t(`tabs.${tab}`),
      emptyLabel: common("emptyValue"),
      query,
      columns: [
        { key: "invoice_no", label: t("field.invoiceNo") },
        { key: "period_start", label: t("field.periodStart") },
        { key: "period_end", label: t("field.periodEnd") },
        ...(commission ? [
          { key: "order_count", label: t("field.orderCount") },
          { key: "basis_weight_kg", label: t("field.totalWeight") },
          { key: "basis_amount", label: t("field.totalValue") },
        ] : []),
        { key: "total_amount", label: t("field.amountDue") },
        { key: "amount_outstanding", label: t("field.outstanding") },
        { key: "due_on", label: t("field.dueOn") },
        { key: "archived_on", label: t("field.archivedOn") },
      ],
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* 佣金 and 订阅费: two kinds of bill, never added together. */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label={t("kindLabel")}>
        {(["COMMISSION", "SAAS"] as const).map((value) => (
          <Button key={value} role="tab" aria-selected={kind === value} variant={kind === value ? "default" : "outline"} onClick={() => setKind(value)}>{t(`kindTabs.${value}`)}</Button>
        ))}
        <span className="text-xs text-muted-foreground">{t("apart")}</span>
      </div>
      <div className="surface-panel flex flex-col gap-3 rounded-xl p-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label={t("tabLabel")}>
          {(["pending", "archived", "all"] as const).map((value) => (
            <Button key={value} role="tab" aria-selected={tab === value} variant={tab === value ? "secondary" : "ghost"} onClick={() => setTab(value)}>{t(`tabs.${value}`)}</Button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1 font-medium"><span>{t("search.invoiceNo")}</span><Input className="w-48" value={invoiceNo} placeholder={t("search.invoiceNoPlaceholder")} onChange={(event) => setInvoiceNo(event.target.value)} /></label>
          <label className="flex flex-col gap-1 font-medium"><span>{t("search.month")}</span><Input className="w-40" type="month" value={month} onChange={(event) => setMonth(event.target.value)} /></label>
          <label className="flex flex-col gap-1 font-medium"><span>{t("search.from")}</span><Input className="w-40" type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label className="flex flex-col gap-1 font-medium"><span>{t("search.to")}</span><Input className="w-40" type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
          {searching && <Button variant="ghost" onClick={() => { setInvoiceNo(""); setMonth(""); setDateFrom(""); setDateTo(""); }}><X className="size-4" />{t("search.clear")}</Button>}
          <div className="ml-auto"><ExportButton onExport={runExport} disabled={rows.length === 0} /></div>
        </div>
      </div>
      <div className="surface-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl">
        <Table fit containerClassName="min-h-0 flex-1">
          <TableHeader>
            <TableRow>
              <TableHead>{t("field.invoiceNo")}</TableHead>
              <TableHead>{t("field.kind")}</TableHead>
              <TableHead>{t("field.period")}</TableHead>
              {commission && <TableHead className="text-right">{t("field.orderCount")}</TableHead>}
              {commission && <TableHead className="text-right">{t("field.totalWeight")}</TableHead>}
              {commission && <TableHead className="text-right">{t("field.totalValue")}</TableHead>}
              <TableHead className="text-right">{t("field.amountDue")}</TableHead>
              <TableHead>{t("field.dueOn")}</TableHead>
              <TableHead>{t("field.state")}</TableHead>
              <TableHead pin="end" className="text-right"><span className="sr-only">{common("actions")}</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bills.isLoading ? (
              <TableRow><TableCell colSpan={10} className="h-24 text-center text-muted-foreground">{common("loading")}</TableCell></TableRow>
            ) : bills.isError ? (
              <TableRow><TableCell colSpan={10} className="p-4"><LoadFailed what={t("what")} onRetry={() => bills.refetch()} /></TableCell></TableRow>
            ) : rows.length === 0 ? (
              <TableRow><TableCell colSpan={10} className="h-24 text-center text-muted-foreground">{searching ? t("empty.search") : t(`empty.${tab}`)}</TableCell></TableRow>
            ) : rows.map((row) => (
              <TableRow key={row.id} data-testid="jb411-bill-row" className="cursor-pointer" onClick={(event) => { if (clickOpensRow(event)) setViewing(row); }}>
                <TableCell className="font-medium tabular-nums">{row.invoice_no}</TableCell>
                <TableCell>{t(`kindShort.${row.kind}`)}</TableCell>
                <TableCell className="tabular-nums text-muted-foreground">{df.date(row.period_start)} - {df.date(row.period_end)}</TableCell>
                {commission && <TableCell className="text-right tabular-nums">{row.order_count}</TableCell>}
                {commission && <TableCell className="text-right tabular-nums">{weight(row.basis_weight_kg)}</TableCell>}
                {commission && <TableCell className="text-right tabular-nums">{money(row.basis_amount, row.currency)}</TableCell>}
                <TableCell className="text-right font-medium tabular-nums">{money(row.total_amount, row.currency)}</TableCell>
                <TableCell className="tabular-nums text-muted-foreground">{row.due_on ? df.date(row.due_on) : "—"}</TableCell>
                <TableCell><InvoiceStateCell invoice={row} /></TableCell>
                <TableCell pin="end" className="text-right">
                  {can("billing.pay") && canUploadSlip(row) && (
                    <Button size="sm" onClick={() => setPaying(row)}><Upload className="size-4" />{t("upload.button")}</Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}>
        <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-4xl">
          <DialogHeader className="shrink-0"><DialogTitle>{viewing?.invoice_no}</DialogTitle><DialogDescription>{viewing ? t(`kindTabs.${viewing.kind}`) : ""}</DialogDescription></DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {detail.isLoading ? <p>{common("loading")}</p> : detail.isError ? <LoadFailed what={t("what")} onRetry={() => detail.refetch()} /> : detail.data && <><InvoiceDetailView invoice={detail.data} /><RecordSendLog recordKind="INVOICE" recordId={detail.data.id} className="mt-4" /></>}
          </div>
          {detail.data && (
            <DialogFooter className="shrink-0 border-t pt-4">
              {can("billing.pay") && canUploadSlip(detail.data) && <Button variant="outline" onClick={() => { setPaying(detail.data); setViewing(null); }}><Upload className="size-4" />{t("upload.button")}</Button>}
              {/* 预览 · 打印 · 导出 · 发送: the whole bill with its orders and slips. */}
              <FileActionButtons source={{ load: () => invoicePdfFile(detail.data.id, locale, detail.data.invoice_no), title: detail.data.invoice_no, recordKind: "INVOICE", recordId: detail.data.id }} />
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      <UploadSlipDialog invoice={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

/** 【上传付款凭证】: the amount still owed, the day paid, the slip - nothing else to choose. */
function UploadSlipDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const t = useTranslations("jb411");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState("");
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [openFor, setOpenFor] = useState<string | null>(null);
  if (invoice && openFor !== invoice.id) {
    setOpenFor(invoice.id);
    setAmount(invoice.amount_outstanding);
    setPaidOn(localToday());
    setReference("");
    setProof(null);
  }
  const upload = useMutation({
    mutationFn: () => createPayment({ invoice: invoice!.id, amount, paid_on: paidOn, method: "BANK_TRANSFER", reference: reference.trim(), notes: "", proof }, { toast: "jb411.upload.toast" }),
    onSuccess: () => { onClose(); setOpenFor(null); void queryClient.invalidateQueries({ queryKey: ["billing"] }); },
  });
  return (
    <Dialog open={invoice !== null} onOpenChange={(open) => { if (!open) { onClose(); setOpenFor(null); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader><DialogTitle>{t("upload.title")}</DialogTitle><DialogDescription>{t("upload.description", { invoice: invoice?.invoice_no ?? "" })}</DialogDescription></DialogHeader>
        <div className="grid gap-4 py-2 sm:grid-cols-2">
          <FieldWrapper label={t("upload.amount")} required><Input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></FieldWrapper>
          <FieldWrapper label={t("upload.paidOn")} required><Input type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} /></FieldWrapper>
          <FieldWrapper label={t("upload.slip")} required className="sm:col-span-2"><Input type="file" accept="application/pdf,image/png,image/jpeg" onChange={(event) => setProof(event.target.files?.[0] ?? null)} /></FieldWrapper>
          <FieldWrapper label={t("upload.reference")} optional={common("optional")} className="sm:col-span-2"><Input value={reference} onChange={(event) => setReference(event.target.value)} /></FieldWrapper>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { onClose(); setOpenFor(null); }}>{common("cancel")}</Button>
          <Button requires={[[amount, t("upload.amount")], [paidOn, t("upload.paidOn")], [proof, t("upload.slip")]]} disabled={upload.isPending} onClick={() => upload.mutate()}><Upload className="size-4" />{t("upload.button")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
