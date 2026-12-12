"use client";

import { useFormatter, useTranslations } from "next-intl";

import { InvoiceIssuer } from "@/components/billing/invoice-issuer";
import { FileThumbs, pictureByName } from "@/components/shared/file-thumbs";
import { StatusBadge } from "@/components/shared/page-primitives";
import { TraceLink } from "@/components/shared/trace-link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { Invoice, InvoiceDetail, InvoiceState } from "@/interfaces/billing";
import { useDateFormat } from "@/lib/dates";

type Tone = "positive" | "info" | "warning" | "danger" | "neutral";

export const INVOICE_TONES: Record<InvoiceState, Tone> = {
  DRAFT: "neutral", ISSUED: "info", PARTIALLY_PAID: "warning", OVERDUE: "danger", PAID: "positive", CANCELLED: "neutral", WRITTEN_OFF: "neutral",
};

/** Still owed: what the recycler's 【待付款】 lists (JB411). */
export const PENDING_STATES: InvoiceState[] = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"];

/**
 * A bill's state in the words both sides read (JB411, 客户 12-12b 事项10
 * 「…确保双方的…结算状态保持一致」). A recycler's bill reads 待付款 while it
 * is owed and 已归档 once MSE confirmed the money; a contractor's
 * subscription bill keeps the words it had.
 */
export function useInvoiceStateWord() {
  const t = useTranslations("jb411");
  const billing = useTranslations("billing");
  return (invoice: Pick<Invoice, "state" | "company_type">): { label: string; tone: Tone } => {
    if (invoice.company_type === "RECYCLER") {
      if (invoice.state === "PAID") return { label: t("state.archived"), tone: "positive" };
      if (invoice.state === "OVERDUE") return { label: t("state.overdue"), tone: "danger" };
      if (PENDING_STATES.includes(invoice.state)) return { label: t("state.pending"), tone: "warning" };
    }
    return { label: billing(`state.${invoice.state}`), tone: INVOICE_TONES[invoice.state] };
  };
}

/** 佣金比例 as read: a percentage of the amount, or RM per tonne. */
export function useRateWord() {
  const t = useTranslations("jb411");
  return (invoice: Pick<Invoice, "basis_rate" | "commission_basis">) => {
    if (invoice.basis_rate === null || invoice.basis_rate === undefined) return "—";
    const rate = String(Number(invoice.basis_rate));
    return invoice.commission_basis === "SETTLED_WEIGHT" ? t("rateTonne", { rate }) : t("ratePercent", { rate });
  };
}

/** The state badge, the slip-waiting note and the 归档 date, as one cell. */
export function InvoiceStateCell({ invoice }: { invoice: Invoice }) {
  const t = useTranslations("jb411");
  const df = useDateFormat();
  const word = useInvoiceStateWord()(invoice);
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusBadge label={word.label} tone={word.tone} />
      {invoice.has_pending_payment && PENDING_STATES.includes(invoice.state) && (
        <span data-testid="jb411-slip-waiting" className="text-xs text-muted-foreground">{t("slipWaiting")}</span>
      )}
      {invoice.archived_on && <span className="text-xs text-muted-foreground">{t("archivedOn", { date: df.date(invoice.archived_on) })}</span>}
    </div>
  );
}

/**
 * One bill, everything on it (JB411): who issued it, the state, the period
 * and the amounts; for a commission bill 订单数量 / 总重量 / 交易总额 / 佣金比例
 * / 佣金 and one row per order; the payments with their slips. Shared by the
 * recycler's 账单与佣金 and MSE Admin's 账单管理.
 */
export function InvoiceDetailView({ invoice }: { invoice: InvoiceDetail }) {
  const t = useTranslations("jb411");
  const billing = useTranslations("billing");
  const df = useDateFormat();
  const format = useFormatter();
  const rate = useRateWord();
  const money = (value: string | null | undefined) => (value === null || value === undefined ? "—" : format.number(Number(value), { style: "currency", currency: invoice.currency }));
  const weight = (value: string) => format.number(Number(value), { maximumFractionDigits: 3 });
  const commission = invoice.kind === "COMMISSION";
  const perLine = invoice.commission_basis === "SETTLED_AMOUNT";
  return (
    <div className="space-y-5">
      {/* 开票方: who the bill is from (JB211, 11.2.1). */}
      <InvoiceIssuer />
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-y py-4 text-sm md:grid-cols-4">
        <div><p className="text-xs text-muted-foreground">{t("field.state")}</p><div className="mt-1"><InvoiceStateCell invoice={invoice} /></div></div>
        <Value label={t("field.period")} value={`${df.date(invoice.period_start)} - ${df.date(invoice.period_end)}`} />
        <Value label={t("field.amountDue")} value={money(invoice.total_amount)} />
        <Value label={t("field.outstanding")} value={money(invoice.amount_outstanding)} />
        <Value label={t("field.dueOn")} value={invoice.due_on ? df.date(invoice.due_on) : "—"} />
        <Value label={t("field.paid")} value={money(invoice.amount_paid)} />
      </div>
      {commission && (
        <div data-testid="jb411-commission-totals" className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          <Value label={t("field.orderCount")} value={String(invoice.order_count)} />
          <Value label={t("field.totalWeight")} value={weight(invoice.basis_weight_kg)} />
          <Value label={t("field.totalValue")} value={money(invoice.basis_amount)} />
          <Value label={t("field.rate")} value={rate(invoice)} />
          <Value label={t("field.commission")} value={money(invoice.total_amount)} />
        </div>
      )}
      {commission ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">{t("orders")}</h3>
          <div className="rounded-lg border">
            <Table fit>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("field.dispatchNo")}</TableHead>
                  <TableHead>{t("field.ticketNo")}</TableHead>
                  <TableHead>{t("field.settledOn")}</TableHead>
                  <TableHead className="text-right">{t("field.weight")}</TableHead>
                  <TableHead className="text-right">{t("field.amount")}</TableHead>
                  {perLine && <TableHead className="text-right">{t("field.commission")}</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.settlement_links.map((link) => (
                  <TableRow key={link.id}>
                    {/* JB346c: each billed order opens its own settlement. */}
                    <TableCell className="font-medium"><TraceLink href={`/settlements/${link.settlement}`}>{link.dispatch_no || link.settlement_no}</TraceLink></TableCell>
                    <TableCell className="tabular-nums">{link.ticket_no || "—"}</TableCell>
                    <TableCell className="tabular-nums">{link.issued_at ? df.date(link.issued_at) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{weight(link.settled_weight_kg)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(link.settled_amount)}</TableCell>
                    {perLine && <TableCell className="text-right tabular-nums">{money(link.commission)}</TableCell>}
                  </TableRow>
                ))}
                <TableRow className="bg-muted/30 font-semibold">
                  <TableCell>{t("total", { count: invoice.order_count })}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell className="text-right tabular-nums">{weight(invoice.basis_weight_kg)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(invoice.basis_amount)}</TableCell>
                  {perLine && <TableCell className="text-right tabular-nums">{money(invoice.total_amount)}</TableCell>}
                </TableRow>
              </TableBody>
            </Table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("ordersNote")}</p>
        </div>
      ) : (
        <div><h3 className="mb-2 text-sm font-semibold">{billing("detail.lines")}</h3>{invoice.lines.map((line) => <div key={line.id} className="flex justify-between gap-4 border-t py-2 text-sm"><span>{line.description}</span><span className="tabular-nums">{money(line.line_total)}</span></div>)}</div>
      )}
      <div data-testid="jb411-payments">
        <h3 className="mb-2 text-sm font-semibold">{t("slips")}</h3>
        {invoice.payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noPayments")}</p>
        ) : invoice.payments.map((payment) => (
          <div key={payment.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-2 text-sm">
            <span className="tabular-nums">{df.date(payment.paid_on)} / {payment.reference || "—"}</span>
            <StatusBadge label={billing(`paymentState.${payment.state}`)} tone={payment.state === "CONFIRMED" ? "positive" : payment.state === "REJECTED" ? "danger" : "warning"} />
            <span className="tabular-nums">{money(payment.amount)}</span>
            {payment.proof ? (
              <FileThumbs files={[{ id: payment.id, name: payment.proof_name || billing("payment.viewProof"), thumbnail_url: pictureByName(payment.proof_name || payment.proof, payment.proof), href: payment.proof }]} />
            ) : <span className="text-xs text-muted-foreground">{t("noSlip")}</span>}
            {payment.state === "REJECTED" && payment.review_note && <p className="basis-full text-xs text-destructive">{payment.review_note}</p>}
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{t("apart")}</p>
    </div>
  );
}

function Value({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-medium tabular-nums">{value}</p></div>;
}
