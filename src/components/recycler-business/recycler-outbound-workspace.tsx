"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import {
  CheckCircle2,
  Eye,
  Loader2,
  PackageCheck,
  Pencil,
  Plus,
  Power,
  ShoppingCart,
  Upload,
  Users,
  X,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useMemo, useRef, useState } from "react";

import { groupMoney } from "@/components/contractor-ops/category-management";
import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, SortableHeader } from "@/components/shared/data-table";
import {
  FieldWrapper,
  ListHeader,
  QueryFailedNote,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { RecordDetailDialog, RecordDetailShell, ShellPanel } from "@/components/shared/record-detail-shell";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import type {
  Buyer,
  BuyerPayload,
  OutboundAttachmentKind,
  OutboundShipment,
  OutboundShipmentPayload,
  RecyclerMaterialType,
} from "@/interfaces/recycler-business";
import type { WeighSessionRow } from "@/interfaces/weighing";
import { RECYCLER_MATERIAL_TYPES } from "@/interfaces/recycler-business";
import { useDateFormat } from "@/lib/dates";
import {
  cancelOutboundShipment,
  confirmOutboundShipment,
  createBuyer,
  createOutboundShipment,
  getBuyers,
  getOutboundShipments,
  setBuyerStatus,
  updateBuyer,
  updateOutboundShipment,
  uploadOutboundAttachment,
} from "@/services/recycler-business.service";
import { getWeighSessions } from "@/services/weighing.service";
import { FileThumbs, pictureByName } from "@/components/shared/file-thumbs";
import { localToday } from "@/lib/local-date";

export function RecyclerOutboundWorkspace() {
  const t = useTranslations("recyclerBusiness");

  return (
    <div className="flex h-[calc(100dvh-5rem)] min-h-0 flex-col gap-4">
      <ListHeader title={t("outbound.title")} subtitle={t("outbound.subtitle")} />
      <Tabs defaultValue="shipments" className="min-h-0 flex-1">
        <TabsList className="h-11 w-full justify-start overflow-x-auto p-1 sm:w-fit">
          <TabsTrigger value="shipments" className="min-w-40 px-4 py-2">
            <ShoppingCart />
            {t("outbound.shipmentsTab")}
          </TabsTrigger>
          <TabsTrigger value="buyers" className="min-w-40 px-4 py-2">
            <Users />
            {t("outbound.buyersTab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="shipments" className="min-h-0"><ShipmentsPanel /></TabsContent>
        <TabsContent value="buyers" className="min-h-0"><BuyersPanel /></TabsContent>
      </Tabs>
    </div>
  );
}

/** The materials of a row: the ticked list, or an old record's one material. */
/** A weight as the other pages write it: 25,819.714 (the API may send many decimals). */
function useKg() {
  const format = useFormatter();
  return useCallback(
    (value: string | number | null | undefined) =>
      format.number(Number(value ?? 0), { maximumFractionDigits: 3 }),
    [format],
  );
}

function materialsOf(shipment: OutboundShipment): RecyclerMaterialType[] {
  if (shipment.material_types?.length) return shipment.material_types;
  return shipment.material_type ? [shipment.material_type] : [];
}

function ShipmentsPanel() {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.outbound");
  const common = useTranslations("common");
  const { can } = useAuth();
  const df = useDateFormat();
  const list = useListQuery(["state"]);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<OutboundShipment | "new" | null>(null);
  const [viewing, setViewing] = useState<OutboundShipment | null>(null);
  const [confirming, setConfirming] = useState<OutboundShipment | null>(null);
  const [cancelling, setCancelling] = useState<OutboundShipment | null>(null);
  const [reason, setReason] = useState("");
  const shipments = useQuery({ queryKey: ["recycler-outbound", list.query], queryFn: () => getOutboundShipments(list.query) });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["recycler-outbound"] });
  const confirm = useMutation({ mutationFn: () => confirmOutboundShipment(confirming!.id), onSuccess: () => { void refresh(); setConfirming(null); } });
  const cancel = useMutation({ mutationFn: () => cancelOutboundShipment(cancelling!.id, reason), onSuccess: () => { void refresh(); setCancelling(null); setReason(""); } });

  const columns = useMemo<ColumnDef<OutboundShipment, unknown>[]>(() => [
    { accessorKey: "shipment_no", meta: { label: t("field.shipmentNo") }, header: ({ column }) => <SortableHeader label={t("field.shipmentNo")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="font-medium tabular-nums">{row.original.shipment_no}</span> },
    { accessorKey: "buyer_name", meta: { label: t("field.buyer") }, header: () => t("field.buyer"), cell: ({ row }) => <div className="max-w-52"><p className="truncate font-medium">{row.original.buyer_name}</p><p className="truncate text-xs text-muted-foreground">{row.original.buyer_no}</p></div> },
    { accessorKey: "session_no", meta: { label: w("ticket") }, header: () => w("ticket"), cell: ({ row }) => row.original.session_no ? <span className="tabular-nums">{row.original.session_no}</span> : <StatusBadge label={w("legacy")} tone="neutral" /> },
    { accessorKey: "material_types", meta: { label: t("field.material") }, header: () => t("field.material"), cell: ({ row }) => <div className="flex flex-wrap gap-1">{materialsOf(row.original).map((value) => <TypeBadge key={value} label={t(`material.${value}`)} />)}</div> },
    { accessorKey: "weight_kg", meta: { label: t("field.weight") }, header: ({ column }) => <div className="flex justify-end"><SortableHeader label={t("field.weight")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} /></div>, cell: ({ row }) => <span className="block text-right font-semibold tabular-nums">{kg(row.original.weight_kg)} kg</span> },
    { accessorKey: "amount_rm", meta: { label: w("amount") }, header: () => <span className="block text-right">{w("amount")}</span>, cell: ({ row }) => <span className="block text-right tabular-nums">{row.original.amount_rm ? `RM ${groupMoney(row.original.amount_rm)}` : "—"}</span> },
    { accessorKey: "outbound_date", meta: { label: t("field.outboundDate") }, header: ({ column }) => <SortableHeader label={t("field.outboundDate")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="tabular-nums">{df.date(row.original.outbound_date)}</span> },
    { accessorKey: "state", meta: { label: t("field.status") }, header: () => t("field.status"), cell: ({ row }) => <StatusBadge label={t(`outboundState.${row.original.state}`)} tone={row.original.state === "CONFIRMED" ? "positive" : row.original.state === "CANCELLED" ? "danger" : "warning"} /> },
    { id: "actions", enableHiding: false, header: () => <span className="sr-only">{common("actions")}</span>, cell: ({ row }) => <div className="flex items-center justify-end gap-0.5"><Button size="icon" variant="ghost" title={common("view")} onClick={() => setViewing(row.original)}><Eye /></Button>{row.original.state === "DRAFT" && can("outbound.manage") && <><Button size="icon" variant="ghost" title={common("edit")} onClick={() => setEditing(row.original)}><Pencil /></Button><Button size="sm" variant="outline" onClick={() => setConfirming(row.original)}><PackageCheck />{t("action.confirmShipment")}</Button><Button size="icon" variant="ghost" title={common("cancel")} onClick={() => setCancelling(row.original)}><X /></Button></>}</div> },
  ], [can, common, df, kg, t, w]);

  return <div className="flex h-full min-h-0 flex-col">
    <DataTable
      onRowClick={setViewing}
      columns={columns} rows={shipments.data?.results ?? []} totalCount={shipments.data?.count ?? 0}
      page={list.page} pageSize={list.pageSize} isLoading={shipments.isLoading} isError={shipments.isError}
      hasFilters={list.hasFilters} search={list.search} sortBy={list.sortBy} sortOrder={list.sortOrder} storageKey="recycler-outbound"
      filterPills={[
        { key: "all", label: t("filter.all"), active: !list.filters.state, onSelect: () => list.setFilter("state", undefined) },
        { key: "draft", label: t("outboundState.DRAFT"), active: list.filters.state === "DRAFT", onSelect: () => list.setFilter("state", "DRAFT") },
        { key: "confirmed", label: t("outboundState.CONFIRMED"), active: list.filters.state === "CONFIRMED", onSelect: () => list.setFilter("state", "CONFIRMED") },
        { key: "cancelled", label: t("outboundState.CANCELLED"), active: list.filters.state === "CANCELLED", onSelect: () => list.setFilter("state", "CANCELLED") },
      ]}
      toolbarActions={can("outbound.manage") ? <Button onClick={() => setEditing("new")}><Plus />{t("action.newShipment")}</Button> : undefined}
      onSearchChange={list.setSearch} onSortChange={list.setSort} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} onClearFilters={list.clearFilters}
    />
    {editing && <ShipmentDialog shipment={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    {viewing && <ShipmentDetailDialog shipment={viewing} onClose={() => setViewing(null)} />}
    {confirming && <ConfirmDialog open onOpenChange={() => setConfirming(null)} title={t("outbound.confirmTitle", { no: confirming.shipment_no })} description={t("outbound.confirmHelp", { weight: kg(confirming.weight_kg) })} confirmLabel={t("action.confirmShipment")} confirmIcon={PackageCheck} variant="default" isPending={confirm.isPending} onConfirm={() => confirm.mutate()} />}
    {cancelling && <ConfirmDialog open onOpenChange={() => { setCancelling(null); setReason(""); }} title={t("outbound.cancelTitle", { no: cancelling.shipment_no })} description={t("outbound.cancelHelp")} confirmLabel={t("action.cancelShipment")} reason={reason} onReasonChange={setReason} reasonRequired isPending={cancel.isPending} onConfirm={() => cancel.mutate()} />}
  </div>;
}

/** A confirmed 出货 ticket, with what JB410 adds to the weighing list. */
type OutboundTicket = WeighSessionRow & {
  purpose?: "INBOUND" | "OUTBOUND";
  outbound_summary?: { outbound_id: string | null; outbound_no: string | null; buyer_name: string | null } | null;
};

/**
 * 出货 (JB410, 客户 12-12b 事项 9 第 3 / 5 点): no 业务来源 any more, and no
 * typed weight - the record picks its confirmed 出货 weighbridge ticket and
 * the weight is that ticket's net weight. Buyer, plate and materials default
 * to what the 地磅门口 recorded.
 */
function ShipmentDialog({ shipment, onClose }: { shipment: OutboundShipment | null; onClose: () => void }) {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.outbound");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [ticket, setTicket] = useState(shipment?.weigh_session ?? "");
  const [buyer, setBuyer] = useState(shipment?.buyer ?? "");
  const [materials, setMaterials] = useState<RecyclerMaterialType[]>(shipment?.material_types ?? []);
  const [materialsTouched, setMaterialsTouched] = useState(false);
  const [amount, setAmount] = useState(shipment?.amount_rm ?? "");
  const [form, setForm] = useState({
    outbound_date: shipment?.outbound_date ?? localToday(),
    driver_name: shipment?.driver_name ?? "",
    e_invoice_no: shipment?.e_invoice_no ?? "",
    notes: shipment?.notes ?? "",
  });
  const tickets = useQuery({
    queryKey: ["weigh-sessions", "outbound-tickets"],
    queryFn: () => getWeighSessions({ page_size: 100, purpose: "OUTBOUND", direction: "GROSS", ticket_status: "CONFIRMED" }),
  });
  const buyers = useQuery({ queryKey: ["recycler-buyers", "shipment-form"], queryFn: () => getBuyers({ page_size: 200 }) });
  // A ticket already on another live outbound record is not offered.
  const free = ((tickets.data?.results ?? []) as OutboundTicket[]).filter(
    (row) => !row.outbound_summary?.outbound_id || row.id === shipment?.weigh_session,
  );
  const chosen = free.find((row) => row.id === ticket);
  const payload = (): OutboundShipmentPayload => ({
    weigh_session: ticket,
    ...(buyer ? { buyer } : {}),
    ...(materialsTouched || shipment ? { material_types: materials } : {}),
    amount_rm: amount.trim() === "" ? null : amount.trim(),
    ...form,
  }) as OutboundShipmentPayload;
  const save = useMutation({
    mutationFn: () => shipment ? updateOutboundShipment(shipment.id, payload()) : createOutboundShipment(payload()),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["recycler-outbound"] }); void queryClient.invalidateQueries({ queryKey: ["weigh-sessions"] }); onClose(); },
  });
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{t(shipment ? "outbound.editTitle" : "outbound.createTitle")}</DialogTitle><DialogDescription>{w("formHelp")}</DialogDescription></DialogHeader><div className="grid gap-4 sm:grid-cols-2">
    <FieldWrapper label={w("ticket")} required className="sm:col-span-2">
      <Select value={ticket} onValueChange={setTicket}><SelectTrigger className="w-full"><SelectValue placeholder={common("selectPlaceholder")} /></SelectTrigger><SelectContent>{free.length === 0 ? <div className="px-2 py-3 text-center text-sm text-muted-foreground">{w("noTickets")}</div> : free.map((row) => <SelectItem key={row.id} value={row.id}>{row.session_no} · {row.vehicle_plate || "—"} · {kg(row.net_weight_kg)} kg{row.outbound_summary?.buyer_name ? ` · ${row.outbound_summary.buyer_name}` : ""}</SelectItem>)}</SelectContent></Select>
      <QueryFailedNote query={tickets} what={w("ticket")} />
    </FieldWrapper>
    <FieldWrapper label={t("field.weight")} hint={w("weightHelp")}><Input readOnly value={chosen?.net_weight_kg ? `${kg(chosen.net_weight_kg)} kg` : shipment && shipment.weigh_session === ticket ? `${kg(shipment.weight_kg)} kg` : ""} className="bg-muted/50" /></FieldWrapper>
    <FieldWrapper label={w("amountLabel")}><Input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></FieldWrapper>
    <FieldWrapper label={t("field.buyer")} hint={w("buyerHelp")}><Select value={buyer} onValueChange={setBuyer}><SelectTrigger className="w-full"><SelectValue placeholder={chosen?.outbound_summary?.buyer_name ?? common("selectPlaceholder")} /></SelectTrigger><SelectContent>{buyers.data?.results.filter((row) => row.is_active).map((row) => <SelectItem key={row.id} value={row.id}>{row.company_name} ({row.buyer_no})</SelectItem>)}</SelectContent></Select><QueryFailedNote query={buyers} what={t("what.buyers")} /></FieldWrapper>
    <FieldWrapper label={t("field.outboundDate")} required><Input type="date" value={form.outbound_date} onChange={(event) => setForm({ ...form, outbound_date: event.target.value })} /></FieldWrapper>
    <FieldWrapper label={w("materials")} className="sm:col-span-2"><div className="flex flex-wrap gap-2">{RECYCLER_MATERIAL_TYPES.map((value) => { const on = materials.includes(value); return <Button key={value} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on} onClick={() => { setMaterialsTouched(true); setMaterials(on ? materials.filter((item) => item !== value) : [...materials, value]); }}>{t(`material.${value}`)}</Button>; })}</div></FieldWrapper>
    <FieldWrapper label={t("field.driverName")}><Input value={form.driver_name} onChange={(event) => setForm({ ...form, driver_name: event.target.value })} /></FieldWrapper>
    <FieldWrapper label={t("field.eInvoiceNo")}><Input value={form.e_invoice_no} onChange={(event) => setForm({ ...form, e_invoice_no: event.target.value })} /></FieldWrapper>
    <FieldWrapper label={t("field.notes")} className="sm:col-span-2"><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></FieldWrapper>
  </div><DialogFooter><Button variant="outline" onClick={onClose}><X />{common("cancel")}</Button><Button requires={[[ticket, w("ticket")], [form.outbound_date, t("field.outboundDate")]]} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}{common("save")}</Button></DialogFooter></DialogContent></Dialog>;
}

export function ShipmentDetailDialog({ shipment, onClose }: { shipment: OutboundShipment; onClose: () => void }) {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const w = useTranslations("jb410.outbound");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(shipment);
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<OutboundAttachmentKind>("DELIVERY_ORDER");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const upload = useMutation({ mutationFn: () => uploadOutboundAttachment(current.id, kind, file!, description), onSuccess: async () => { const refreshed = await getOutboundShipments({ search: current.shipment_no, page_size: 10 }); const next = refreshed.results.find((row) => row.id === current.id); if (next) setCurrent(next); void queryClient.invalidateQueries({ queryKey: ["recycler-outbound"] }); setFile(null); setDescription(""); if (inputRef.current) inputRef.current.value = ""; } });
  // The shared record-detail popup (E8, Q31). A shipment is entered in the
  // office, so it has no 记录人; its documents and their upload stay one panel.
  return <RecordDetailDialog title={current.shipment_no} description={t("outbound.detailHelp")} status={<StatusBadge label={t(`outboundState.${current.state}`)} tone={current.state === "CONFIRMED" ? "positive" : current.state === "CANCELLED" ? "danger" : "warning"} />} onClose={onClose}>
    <RecordDetailShell
      reference={current.shipment_no}
      facts={[
        { label: t("field.buyer"), value: current.buyer_name },
        { label: w("ticket"), value: current.session_no ?? w("legacy") },
        { label: t("field.material"), value: materialsOf(current).map((value) => t(`material.${value}`)).join("、") || "—" },
        { label: t("field.weight"), value: `${kg(current.weight_kg)} kg` },
        { label: w("amount"), value: current.amount_rm ? `RM ${groupMoney(current.amount_rm)}` : "—" },
        { label: t("field.vehiclePlate"), value: current.vehicle_plate || "—" },
        { label: t("field.balance"), value: current.balance_after_kg ? `${kg(current.balance_after_kg)} kg` : "—" },
      ]}
      panel={<ShellPanel title={t("outbound.attachments")}><div className="space-y-3">{current.attachments.length ? <div className="grid gap-2">{current.attachments.map((attachment) => <a key={attachment.id} href={attachment.file} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-lg border px-3 py-2 hover:bg-muted"><FileThumbs files={[{ id: attachment.id, name: attachment.description || t(`attachmentKind.${attachment.kind}`), thumbnail_url: attachment.kind === "PHOTO" ? attachment.file : pictureByName(attachment.file, attachment.file) }]} /><div className="min-w-0"><p className="font-medium">{t(`attachmentKind.${attachment.kind}`)}</p>{attachment.description ? <p className="truncate text-xs text-muted-foreground">{attachment.description}</p> : null}</div></a>)}</div> : <p className="rounded-lg border border-dashed p-5 text-center text-muted-foreground">{t("outbound.noAttachments")}</p>}<div className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[10rem_1fr_auto]"><Select value={kind} onValueChange={(value) => setKind(value as OutboundAttachmentKind)}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{(["DELIVERY_ORDER", "E_INVOICE", "PHOTO", "OTHER"] as const).map((value) => <SelectItem key={value} value={value}>{t(`attachmentKind.${value}`)}</SelectItem>)}</SelectContent></Select><div className="grid gap-2"><FieldWrapper label={t("outbound.attachmentFile")} required><Input ref={inputRef} type="file" accept="image/*,.pdf" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></FieldWrapper><Input value={description} placeholder={t("field.description")} onChange={(event) => setDescription(event.target.value)} /></div><Button requires={[[file, t("outbound.attachmentFile")]]} disabled={upload.isPending} onClick={() => upload.mutate()}><Upload />{t("action.upload")}</Button></div></div></ShellPanel>}
    />
    <DialogFooter><Button variant="outline" onClick={onClose}><X />{common("close")}</Button></DialogFooter>
  </RecordDetailDialog>;
}

function BuyersPanel() {
  const kg = useKg();
  const t = useTranslations("recyclerBusiness");
  const common = useTranslations("common");
  const { can } = useAuth();
  const list = useListQuery();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Buyer | "new" | null>(null);
  const buyers = useQuery({ queryKey: ["recycler-buyers", list.query], queryFn: () => getBuyers(list.query) });
  const status = useMutation({ mutationFn: ({ id, active }: { id: string; active: boolean }) => setBuyerStatus(id, active), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["recycler-buyers"] }) });
  const columns = useMemo<ColumnDef<Buyer, unknown>[]>(() => [
    { accessorKey: "buyer_no", meta: { label: t("field.buyerNo") }, header: ({ column }) => <SortableHeader label={t("field.buyerNo")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <span className="font-medium tabular-nums">{row.original.buyer_no}</span> },
    { accessorKey: "company_name", meta: { label: t("field.companyName") }, header: ({ column }) => <SortableHeader label={t("field.companyName")} isSorted={column.getIsSorted()} onToggle={() => column.toggleSorting(column.getIsSorted() === "asc")} />, cell: ({ row }) => <div><p className="font-medium">{row.original.company_name}</p><p className="text-xs text-muted-foreground">{row.original.contact_person || row.original.contact_phone || "—"}</p></div> },
    { accessorKey: "shipment_count", meta: { label: t("field.shipmentCount") }, header: () => <span className="block text-right">{t("field.shipmentCount")}</span>, cell: ({ row }) => <span className="block text-right tabular-nums">{row.original.shipment_count}</span> },
    { accessorKey: "total_weight_kg", meta: { label: t("field.totalWeight") }, header: () => <span className="block text-right">{t("field.totalWeight")}</span>, cell: ({ row }) => <span className="block text-right font-medium tabular-nums">{kg(row.original.total_weight_kg)} kg</span> },
    { accessorKey: "is_active", meta: { label: t("field.status") }, header: () => t("field.status"), cell: ({ row }) => <StatusBadge label={t(row.original.is_active ? "status.active" : "status.inactive")} tone={row.original.is_active ? "positive" : "neutral"} /> },
    { id: "actions", enableHiding: false, header: () => <span className="sr-only">{common("actions")}</span>, cell: ({ row }) => can("outbound.manage") ? <div className="flex items-center justify-end gap-0.5"><Button size="icon" variant="ghost" title={common("edit")} onClick={() => setEditing(row.original)}><Pencil /></Button><Button size="icon" variant="ghost" title={t(row.original.is_active ? "action.deactivate" : "action.activate")} onClick={() => status.mutate({ id: row.original.id, active: !row.original.is_active })}><Power /></Button></div> : null },
  ], [can, common, kg, status, t]);
  return <div className="flex h-full min-h-0 flex-col"><DataTable columns={columns} rows={buyers.data?.results ?? []} totalCount={buyers.data?.count ?? 0} page={list.page} pageSize={list.pageSize} isLoading={buyers.isLoading} isError={buyers.isError} hasFilters={list.hasFilters} search={list.search} sortBy={list.sortBy} sortOrder={list.sortOrder} storageKey="recycler-buyers" toolbarActions={can("outbound.manage") ? <Button onClick={() => setEditing("new")}><Plus />{t("action.addBuyer")}</Button> : undefined} onSearchChange={list.setSearch} onSortChange={list.setSort} onPageChange={list.setPage} onPageSizeChange={list.setPageSize} onClearFilters={list.clearFilters} />{editing && <BuyerDialog buyer={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}</div>;
}

const EMPTY_BUYER: BuyerPayload = { company_name: "", registration_no: "", contact_person: "", contact_phone: "", contact_email: "", address: "", notes: "" };
function BuyerDialog({ buyer, onClose }: { buyer: Buyer | null; onClose: () => void }) {
  const t = useTranslations("recyclerBusiness"); const common = useTranslations("common"); const queryClient = useQueryClient();
  const [form, setForm] = useState<BuyerPayload>(buyer ? { company_name: buyer.company_name, registration_no: buyer.registration_no, contact_person: buyer.contact_person, contact_phone: buyer.contact_phone, contact_email: buyer.contact_email, address: buyer.address, notes: buyer.notes } : EMPTY_BUYER);
  const set = (key: keyof BuyerPayload, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = useMutation({ mutationFn: () => buyer ? updateBuyer(buyer.id, form) : createBuyer(form), onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["recycler-buyers"] }); onClose(); } });
  const field = (key: keyof BuyerPayload, label: string) => <FieldWrapper label={label}><Input value={form[key] ?? ""} onChange={(event) => set(key, event.target.value)} /></FieldWrapper>;
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent className="sm:max-w-2xl"><DialogHeader><DialogTitle>{t(buyer ? "buyers.editTitle" : "buyers.createTitle")}</DialogTitle><DialogDescription>{t("buyers.formHelp")}</DialogDescription></DialogHeader><div className="grid gap-4 sm:grid-cols-2"><FieldWrapper label={t("field.companyName")} required><Input value={form.company_name ?? ""} onChange={(event) => set("company_name", event.target.value)} /></FieldWrapper>{field("registration_no", t("field.registrationNo"))}{field("contact_person", t("field.contactPerson"))}{field("contact_phone", t("field.phone"))}{field("contact_email", t("field.email"))}{field("address", t("field.address"))}<FieldWrapper label={t("field.notes")} className="sm:col-span-2"><Textarea value={form.notes ?? ""} onChange={(event) => set("notes", event.target.value)} /></FieldWrapper></div><DialogFooter><Button variant="outline" onClick={onClose}><X />{common("cancel")}</Button><Button requires={[[form.company_name, t("field.companyName")]]} disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}{common("save")}</Button></DialogFooter></DialogContent></Dialog>;
}
