"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { EllipsisVertical, Eye, FileCheck2, FilePlus2, Filter, XCircle } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { InvoiceDetailView, InvoiceStateCell } from "@/components/billing/invoice-detail";
import { useAuth } from "@/components/providers/auth-provider";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import { ExportButton } from "@/components/shared/export-button";
import { FileActionButtons } from "@/components/shared/file-actions";
import { FieldWrapper, LoadFailed, QueryFailedNote, TypeBadge } from "@/components/shared/page-primitives";
import { RecordSendLog } from "@/components/shared/record-send-log";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import type { Invoice, InvoiceKind, InvoiceState } from "@/interfaces/billing";
import { useDateFormat } from "@/lib/dates";
import {
  closeInvoice,
  exportInvoices,
  generateInvoice,
  getBillingCompanyOptions,
  getInvoice,
  getInvoices,
  invoicePdfFile,
  issueInvoice,
} from "@/services/billing.service";
import { getCompanies } from "@/services/companies.service";
import { TraceLink } from "@/components/shared/trace-link";

const STATES: InvoiceState[] = ["DRAFT", "ISSUED", "PARTIALLY_PAID", "OVERDUE", "PAID", "CANCELLED", "WRITTEN_OFF"];

export function InvoiceList({ fixedKind, embedded = false }: { fixedKind?: InvoiceKind; embedded?: boolean } = {}) {
  const t = useTranslations("billing");
  const common = useTranslations("common");
  const df = useDateFormat();
  const format = useFormatter();
  const jb411 = useTranslations("jb411");
  const locale = useLocale();
  const { can, user } = useAuth();
  const isPlatform = user?.portal === "MSE_ADMIN";
  const queryClient = useQueryClient();
  // date_basis / issued_only: the MSE overview's money tiles open exactly the bills they count (JB346c).
  // JB411: invoice_no / month - the same search the recycler has.
  const list = useListQuery(["state", "kind", "company", "company_type", "date_from", "date_to", "unpaid", "date_basis", "issued_only", "invoice_no", "month"]);
  const [viewing, setViewing] = useState<Invoice | null>(null);
  const [showGenerate, setShowGenerate] = useState(false);
  const [closing, setClosing] = useState<Invoice | null>(null);
  const [company, setCompany] = useState("");
  const [kind, setKind] = useState<InvoiceKind>(fixedKind ?? "SAAS");
  const [onDate, setOnDate] = useState("");
  const [closeState, setCloseState] = useState<"CANCELLED" | "WRITTEN_OFF">("CANCELLED");
  const [notes, setNotes] = useState("");

  const query = { ...list.query, kind: fixedKind ?? list.query.kind };
  const invoices = useQuery({ queryKey: ["billing", "invoices", query], queryFn: () => getInvoices(query) });
  const companies = useQuery({
    queryKey: ["companies", "billing-filter-options"],
    queryFn: () => getCompanies({ page_size: 500, sort_by: "name" }),
    enabled: Boolean(user?.is_platform_staff),
  });
  const billableCompanies = useQuery({
    queryKey: ["billing", "company-options", kind],
    queryFn: () => getBillingCompanyOptions(kind),
    enabled: Boolean(user?.is_platform_staff && showGenerate),
  });
  const detail = useQuery({
    queryKey: ["billing", "invoice", viewing?.id],
    queryFn: () => getInvoice(viewing!.id),
    enabled: Boolean(viewing),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["billing"] });
  };
  const generate = useMutation({
    mutationFn: () => generateInvoice({ company, kind, on_date: onDate || undefined }),
    // Close first; the list refreshes behind it rather than holding the dialog open.
    onSuccess: (invoice) => { setShowGenerate(false); setViewing(invoice); void refresh(); },
  });
  const issue = useMutation({ mutationFn: issueInvoice, onSuccess: refresh });
  const close = useMutation({
    mutationFn: () => closeInvoice(closing!.id, closeState, notes.trim()),
    onSuccess: () => { setClosing(null); setNotes(""); void refresh(); },
  });

  const columns = useMemo<ColumnDef<Invoice, unknown>[]>(() => [
    { accessorKey: "invoice_no", meta: { label: t("field.invoiceNumber") }, header: ({ column }) => <SortableHeader label={t("field.invoiceNumber")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="font-medium tabular-nums">{row.original.invoice_no}</span> },
    { accessorKey: "company_name", meta: { label: t("field.company") }, header: () => t("field.company"), cell: ({ row }) => <div><p className="max-w-52 truncate font-medium">{/* JB346c: MSE opens the company from its bill. */}{isPlatform ? <TraceLink href={`/companies/${row.original.company}`}>{row.original.company_name}</TraceLink> : row.original.company_name}</p><p className="text-xs text-muted-foreground">{row.original.company_code}</p></div> },
    { accessorKey: "company_type", meta: { label: t("field.companyType") }, header: () => t("field.companyType"), cell: ({ row }) => <TypeBadge label={t(`companyType.${row.original.company_type}`)} /> },
    { accessorKey: "kind", meta: { label: t("field.kind") }, header: () => t("field.kind"), cell: ({ row }) => <TypeBadge label={t(`kind.${row.original.kind}`)} /> },
    { accessorKey: "period_start", meta: { label: t("field.period") }, header: ({ column }) => <SortableHeader label={t("field.period")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="whitespace-nowrap tabular-nums text-muted-foreground">{df.date(row.original.period_start)} - {df.date(row.original.period_end)}</span> },
    // JB411: 订单数量 of a commission bill, as the recycler sees it.
    { accessorKey: "order_count", meta: { label: jb411("field.orderCount") }, header: () => <span className="block text-right">{jb411("field.orderCount")}</span>, cell: ({ row }) => <span className="tabular block text-right">{row.original.kind === "COMMISSION" ? row.original.order_count : common("emptyValue")}</span> },
    { accessorKey: "total_amount", meta: { label: t("field.receivable") }, header: ({ column }) => <div className="flex justify-end"><SortableHeader label={t("field.receivable")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} /></div>, cell: ({ row }) => <span className="tabular block text-right font-medium">{format.number(Number(row.original.total_amount), { style: "currency", currency: row.original.currency })}</span> },
    { accessorKey: "amount_outstanding", meta: { label: t("field.outstanding") }, header: () => <span className="block text-right">{t("field.outstanding")}</span>, cell: ({ row }) => <span className="tabular block text-right">{format.number(Number(row.original.amount_outstanding), { style: "currency", currency: row.original.currency })}</span> },
    { accessorKey: "due_on", meta: { label: t("field.dueDate") }, header: ({ column }) => <SortableHeader label={t("field.dueDate")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="tabular-nums text-muted-foreground">{row.original.due_on ? df.date(row.original.due_on) : common("emptyValue")}</span> },
    { accessorKey: "state", meta: { label: t("field.state") }, header: () => t("field.state"), cell: ({ row }) => <InvoiceStateCell invoice={row.original} /> },
    { id: "actions", enableHiding: false, header: () => <span className="sr-only">{common("actions")}</span>, cell: ({ row }) => (
      <div className="flex items-center justify-end gap-0.5">
        {/* JB208-12 (Lucas 11-16 audit): 发出 is the step after 生成账单 and lived only inside ⋮; on a draft it is a button of its own. */}
        {can("billing.manage") && row.original.state === "DRAFT" && <Button variant="outline" size="sm" disabled={issue.isPending} onClick={() => issue.mutate(row.original.id)}><FileCheck2 className="h-4 w-4" />{t("action.issue")}</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" title={common("actions")}><EllipsisVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem onSelect={() => setViewing(row.original)}><Eye className="h-4 w-4" />{common("view")}</DropdownMenuItem>
            {can("billing.manage") && row.original.state === "DRAFT" && <DropdownMenuItem onSelect={() => issue.mutate(row.original.id)}><FileCheck2 className="h-4 w-4" />{t("action.issue")}</DropdownMenuItem>}
            {/* JB208-6 (Lucas 11-16 audit): the server refuses to close an invoice with a confirmed payment, so once money is in, 关闭账单 is greyed with the reason instead of pressed and refused. */}
            {can("billing.manage") && !["PAID", "CANCELLED", "WRITTEN_OFF"].includes(row.original.state) && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive" disabled={hasConfirmedPayment(row.original)} onSelect={() => { setClosing(row.original); setCloseState("CANCELLED"); }}><XCircle className="h-4 w-4" /><span className="flex flex-col">{t("action.close")}{hasConfirmedPayment(row.original) && <span className="text-xs font-normal text-muted-foreground">{t("close.paidReason")}</span>}</span></DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    ) },
  ], [can, common, df, format, isPlatform, issue, jb411, t]);

  const totalCount = invoices.data?.count ?? 0;
  const companyRows = companies.data?.results ?? [];
  const billableCompanyRows = billableCompanies.data ?? [];
  async function runExport(exportFormat: "xlsx" | "pdf") {
    await exportInvoices({ format: exportFormat, title: t("export.title"), subtitle: t("export.subtitle"), emptyLabel: common("emptyValue"), query, columns: [
      { key: "invoice_no", label: t("field.invoiceNumber") }, { key: "kind", label: t("field.kind"), values: { SAAS: t("kind.SAAS"), COMMISSION: t("kind.COMMISSION") } }, { key: "state", label: t("field.state"), values: Object.fromEntries(STATES.map((state) => [state, t(`state.${state}`)])) }, { key: "company_name", label: t("field.company") }, { key: "period_start", label: t("field.periodStart") }, { key: "period_end", label: t("field.periodEnd") }, { key: "total_amount", label: t("field.receivable") }, { key: "amount_paid", label: t("field.received") }, { key: "amount_outstanding", label: t("field.outstanding") }, { key: "due_on", label: t("field.dueDate") },
    ] });
  }


  return (
    <div className={embedded ? "flex min-h-0 flex-1 flex-col" : "flex h-[calc(100dvh-5rem)] flex-col gap-4"}>
      <DataTable onRowClick={setViewing} columns={columns} rows={invoices.data?.results ?? []} totalCount={totalCount} page={list.page} pageSize={list.pageSize} isLoading={invoices.isLoading} isError={invoices.isError} hasFilters={list.hasFilters} search={list.search} sortBy={list.sortBy} sortOrder={list.sortOrder} storageKey={`billing-${fixedKind ?? "all"}`}
        filterPills={[{ key: "ALL", label: common("all"), active: !list.filters.state, onSelect: () => list.setFilter("state", undefined) }, ...STATES.slice(0, 5).map((state) => ({ key: state, label: t(`state.${state}`), active: list.filters.state === state, onSelect: () => list.setFilter("state", state) }))]}
        toolbarActions={<><Popover><PopoverTrigger asChild><Button variant="outline"><Filter className="size-4" />{t("filters.title")}</Button></PopoverTrigger><PopoverContent align="end" className="w-80 space-y-3">
          {!fixedKind && <FilterSelect label={t("field.kind")} value={list.filters.kind ?? ""} onChange={(value) => list.setFilter("kind", value || undefined)} options={[{ value: "", label: common("all") }, { value: "SAAS", label: t("kind.SAAS") }, { value: "COMMISSION", label: t("kind.COMMISSION") }]} />}
          <FilterSelect label={t("field.company")} value={list.filters.company ?? ""} onChange={(value) => list.setFilter("company", value || undefined)} options={[{ value: "", label: common("all") }, ...companyRows.map((row) => ({ value: row.id, label: row.name }))]} />
          <QueryFailedNote query={companies} what={t("what.companies")} />
          <label className="flex flex-col gap-1 text-xs font-medium"><span>{jb411("search.invoiceNo")}</span><Input value={list.filters.invoice_no ?? ""} placeholder={jb411("search.invoiceNoPlaceholder")} onChange={(event) => list.setFilter("invoice_no", event.target.value || undefined)} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium"><span>{jb411("search.month")}</span><Input type="month" value={list.filters.month ?? ""} onChange={(event) => list.setFilter("month", event.target.value || undefined)} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium"><span>{t("filters.from")}</span><Input type="date" value={list.filters.date_from ?? ""} onChange={(event) => list.setFilter("date_from", event.target.value || undefined)} /></label>
          <label className="flex flex-col gap-1 text-xs font-medium"><span>{t("filters.to")}</span><Input type="date" value={list.filters.date_to ?? ""} onChange={(event) => list.setFilter("date_to", event.target.value || undefined)} /></label>
        </PopoverContent></Popover><ExportButton onExport={runExport} disabled={totalCount === 0} />{can("billing.manage") && <Button onClick={() => { setKind(fixedKind ?? "SAAS"); setCompany(""); setShowGenerate(true); }}><FilePlus2 className="size-4" />{t("action.generate")}</Button>}</>}
        onSearchChange={list.setSearch} onSortChange={list.setSort} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} onClearFilters={list.clearFilters} />

      <Dialog open={showGenerate} onOpenChange={setShowGenerate}><DialogContent><DialogHeader><DialogTitle>{t("generate.title")}</DialogTitle><DialogDescription>{t("generate.description")}</DialogDescription></DialogHeader><div className="space-y-4 py-2">
        {!fixedKind && <FilterSelect label={t("field.kind")} value={kind} onChange={(value) => { setKind(value as InvoiceKind); setCompany(""); }} options={[{ value: "SAAS", label: t("kind.SAAS") }, { value: "COMMISSION", label: t("kind.COMMISSION") }]} />}
        <FieldWrapper label={t("field.company")} required>{billableCompanies.isLoading ? <p className="text-sm text-muted-foreground">{common("loading")}</p> : billableCompanies.isError ? <QueryFailedNote query={billableCompanies} what={t("what.billableCompanies")} /> : billableCompanyRows.length > 0 ? <select className="native-control" value={company} onChange={(event) => setCompany(event.target.value)}>{[{ value: "", label: common("selectPlaceholder") }, ...billableCompanyRows.map((row) => ({ value: row.id, label: `${row.code} / ${row.name} / ${row.plan_name}` }))].map((option) => <option key={option.value || "NONE"} value={option.value}>{option.label}</option>)}</select> : <p className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm">{t(`generate.noEligible.${kind}`)}</p>}</FieldWrapper>
        <FieldWrapper label={t("generate.runDate")} optional={common("optional")}><Input type="date" value={onDate} onChange={(event) => setOnDate(event.target.value)} /></FieldWrapper>
      </div><DialogFooter><Button variant="outline" onClick={() => setShowGenerate(false)}>{common("cancel")}</Button><Button requires={[[company, t("field.company")]]} disabled={generate.isPending} onClick={() => generate.mutate()}>{t("action.generate")}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={closing !== null} onOpenChange={(open) => !open && setClosing(null)}><DialogContent><DialogHeader><DialogTitle>{t("close.title")}</DialogTitle><DialogDescription>{t("close.description", { invoice: closing?.invoice_no ?? "" })}</DialogDescription></DialogHeader><div className="space-y-4 py-2"><FilterSelect label={t("field.state")} value={closeState} onChange={(value) => setCloseState(value as "CANCELLED" | "WRITTEN_OFF")} options={[{ value: "CANCELLED", label: t("state.CANCELLED") }, { value: "WRITTEN_OFF", label: t("state.WRITTEN_OFF") }]} /><FieldWrapper label={t("field.notes")} required><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></FieldWrapper></div><DialogFooter><Button variant="outline" onClick={() => setClosing(null)}>{common("cancel")}</Button><Button variant="destructive" requires={[[notes, t("field.notes")]]} disabled={close.isPending} onClick={() => close.mutate()}>{t("action.close")}</Button></DialogFooter></DialogContent></Dialog>

      <Dialog open={viewing !== null} onOpenChange={(open) => !open && setViewing(null)}><DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-3xl"><DialogHeader className="shrink-0"><DialogTitle>{viewing?.invoice_no}</DialogTitle><DialogDescription>{viewing ? `${viewing.company_name} / ${t(`kind.${viewing.kind}`)}` : ""}</DialogDescription></DialogHeader><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{detail.isLoading ? <p>{common("loading")}</p> : detail.isError ? <LoadFailed what={t("what.invoice")} onRetry={() => detail.refetch()} /> : detail.data && <><InvoiceDetailView invoice={detail.data} /><RecordSendLog recordKind="INVOICE" recordId={detail.data.id} className="mt-4" /></>}</div>{detail.data && <DialogFooter className="shrink-0 border-t pt-4">{/* 预览 · 打印 · 导出 · 发送 (PDF 统一操作规则). */}<FileActionButtons source={{ load: () => invoicePdfFile(detail.data.id, locale, detail.data.invoice_no), title: detail.data.invoice_no, recordKind: "INVOICE", recordId: detail.data.id }} /></DialogFooter>}</DialogContent></Dialog>
    </div>
  );
}

/**
 * Whether any payment on this invoice is confirmed (JB208-6). `amount_paid`
 * sums confirmed payments only (billing.models.Invoice.amount_paid), and a
 * confirmed payment is exactly what makes the server refuse 关闭账单.
 */
export function hasConfirmedPayment(invoice: Pick<Invoice, "amount_paid">): boolean {
  return Number(invoice.amount_paid) > 0;
}

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) { return <label className="flex flex-col gap-1 text-xs font-medium"><span>{label}</span><select className="native-control" value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option.value || "ALL"} value={option.value}>{option.label}</option>)}</select></label>; }
