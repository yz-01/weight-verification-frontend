"use client";

/**
 * 交易资料 on the 地磅单 page (JB414, 客户 12-14 图10 「交易状态（待完善资料）」 /
 * 图11 「地磅单 · 转账凭证（回收商上传）· e-Invoice（建筑商上传）」).
 *
 * Three cards side by side, the same on both sides of the order:
 * - 地磅单: confirmed → 查看 / 下载 (the official ticket PDF); else
 *   「回收商确认后生成」.
 * - 转账凭证: the recycler's payment slips of this load's settlement; else
 *   「等待回收商上传」.
 * - e-Invoice: the builder's upload (number, file, when, who), earlier
 *   uploads kept below it; else 「等待建筑商上传 e-Invoice」. The builder gets
 *   【上传 e-Invoice】 / 【重新上传】, greyed with the reason when not allowed.
 *
 * The builder only reaches this page once the recycler confirmed the ticket
 * (JB409), so nothing here shows before that.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileText, Receipt, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FileThumbs, type ThumbFile } from "@/components/shared/file-thumbs";
import { FieldWrapper, QueryFailedNote, StatusBadge } from "@/components/shared/page-primitives";
import { isImageFile } from "@/components/shared/photo-link";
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
import { Textarea } from "@/components/ui/textarea";
import { PrintTicketButton } from "@/components/weighing/print-ticket-button";
import type { TicketEInvoice, TicketEInvoiceCard } from "@/interfaces/jb414";
import type { WeighTicket } from "@/interfaces/weigh-ticket";
import { useDateFormat } from "@/lib/dates";
import { getTicketEInvoices, ticketEInvoiceKey, uploadTicketEInvoice } from "@/services/jb414.service";

/** The section on the 地磅单 page; nothing for a weighing with no builder order. */
export function TicketDocuments({ ticket }: { ticket: WeighTicket }) {
  const outbound = ticket.purpose === "OUTBOUND";
  if (!ticket.order || outbound) return null;
  return <TicketDocumentsLoaded ticket={ticket} />;
}

function TicketDocumentsLoaded({ ticket }: { ticket: WeighTicket }) {
  const card = useQuery({
    queryKey: ticketEInvoiceKey(ticket.id),
    queryFn: () => getTicketEInvoices(ticket.id),
  });
  const t = useTranslations("jb414");
  return (
    <>
      <TicketDocumentsView ticket={ticket} card={card.data ?? null} loading={card.isLoading} />
      <QueryFailedNote query={card} what={t("what.einvoice")} className="px-6 pb-4" />
    </>
  );
}

function fileOf(name: string, row: { id: string; url: string }): ThumbFile {
  return {
    id: row.id,
    name,
    thumbnail_url: isImageFile(row.url) ? row.url : null,
    href: row.url,
  };
}

/** The three cards, from the ticket and its e-Invoice card (tested on its own). */
export function TicketDocumentsView({
  ticket,
  card,
  loading = false,
}: {
  ticket: WeighTicket;
  card: TicketEInvoiceCard | null;
  loading?: boolean;
}) {
  const t = useTranslations("jb414.docs");
  const confirmed = ticket.ticket_status === "CONFIRMED";
  const slips = (ticket.settlement?.payments ?? []).filter((payment) => Boolean(payment.document));
  const einvoice = card?.current ?? null;
  const complete = confirmed && slips.length > 0 && Boolean(einvoice);

  return (
    <section className="px-6 py-4" data-jb414-documents>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="panel-title">{t("title")}</h3>
        <StatusBadge label={complete ? t("complete") : t("missing")} tone={complete ? "positive" : "warning"} />
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{t("hint")}</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <DocCard title={t("ticket.title")} icon={<FileText className="size-4" />} done={confirmed} data-jb414-doc="ticket">
          {confirmed ? (
            <div className="space-y-2">
              <p className="text-sm">
                {t("ticket.ready")} · <span className="tabular">{ticket.session_no}</span>
              </p>
              <PrintTicketButton sessionId={ticket.id} sessionNo={ticket.session_no} />
            </div>
          ) : (
            <Waiting text={t("ticket.waiting")} />
          )}
        </DocCard>

        <DocCard title={t("proof.title")} icon={<Receipt className="size-4" />} done={slips.length > 0} data-jb414-doc="proof">
          {slips.length > 0 ? (
            <FileThumbs
              all
              files={slips.map((payment) => fileOf(t("proof.slip"), { id: payment.id, url: payment.document as string }))}
            />
          ) : (
            <Waiting text={t("proof.waiting")} />
          )}
        </DocCard>

        <DocCard title={t("einvoice.title")} icon={<Upload className="size-4" />} done={Boolean(einvoice)} data-jb414-doc="einvoice">
          <EInvoiceBody ticket={ticket} card={card} loading={loading} />
        </DocCard>
      </div>
    </section>
  );
}

function DocCard({
  title,
  icon,
  done,
  children,
  ...rest
}: {
  title: string;
  icon: React.ReactNode;
  done: boolean;
  children: React.ReactNode;
} & Record<`data-${string}`, string>) {
  return (
    <div
      className={
        done
          ? "space-y-2 rounded-lg border border-success/40 bg-success/5 p-3"
          : "space-y-2 rounded-lg border border-dashed border-warning/50 bg-warning/5 p-3"
      }
      data-done={done ? "true" : "false"}
      {...rest}
    >
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        {icon}
        {title}
        {done ? <CheckCircle2 className="ml-auto size-4 text-success" /> : null}
      </p>
      {children}
    </div>
  );
}

function Waiting({ text }: { text: string }) {
  return (
    <p className="flex items-center gap-1.5 text-sm text-warning" data-jb414-waiting>
      <Clock className="size-4 shrink-0" />
      {text}
    </p>
  );
}

function EInvoiceBody({
  ticket,
  card,
  loading,
}: {
  ticket: WeighTicket;
  card: TicketEInvoiceCard | null;
  loading: boolean;
}) {
  const t = useTranslations("jb414.docs");
  const [uploading, setUploading] = useState(false);
  const builder = ticket.viewer === "CONTRACTOR";
  const current = card?.current ?? null;
  const history = card?.history ?? [];
  if (loading && !card) return <p className="text-sm text-muted-foreground">…</p>;

  const blocked = card && !card.can_upload && card.upload_blocked_reason
    ? t(`reason.${card.upload_blocked_reason}`)
    : undefined;

  return (
    <div className="space-y-2">
      {current ? (
        <EInvoiceRow row={current} />
      ) : (
        <Waiting
          text={
            ticket.order?.contractor_name
              ? t("einvoice.waitingFor", { company: ticket.order.contractor_name })
              : t("einvoice.waiting")
          }
        />
      )}
      {builder && card && (
        <Button
          size="sm"
          variant={current ? "outline" : "default"}
          disabled={!card.can_upload}
          disabledReason={blocked}
          showReason
          onClick={() => setUploading(true)}
          data-jb414-upload
        >
          <Upload className="h-4 w-4" />
          {current ? t("einvoice.reupload") : t("einvoice.upload")}
        </Button>
      )}
      {history.length > 0 && (
        <details className="text-xs" data-jb414-history>
          <summary className="cursor-pointer text-muted-foreground">{t("einvoice.history")}</summary>
          <ul className="mt-2 space-y-2">
            {history.map((row) => (
              <li key={row.id} className="rounded-md border px-2 py-1.5">
                <EInvoiceRow row={row} />
              </li>
            ))}
          </ul>
        </details>
      )}
      {uploading && (
        <UploadEInvoiceDialog sessionId={ticket.id} replacing={Boolean(current)} onClose={() => setUploading(false)} />
      )}
    </div>
  );
}

function EInvoiceRow({ row }: { row: TicketEInvoice }) {
  const t = useTranslations("jb414.docs");
  const df = useDateFormat();
  const who = [row.uploaded_by_name, row.uploaded_by_company].filter(Boolean).join(" · ");
  return (
    <div className="space-y-1.5" data-jb414-einvoice={row.invoice_no}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
        <dt className="text-muted-foreground">{t("einvoice.no")}</dt>
        <dd className="tabular font-medium">{row.invoice_no}</dd>
        <dt className="text-muted-foreground">{t("einvoice.uploadedAt")}</dt>
        <dd>{df.dateTime(row.created_at)}</dd>
        <dt className="text-muted-foreground">{t("einvoice.uploadedBy")}</dt>
        <dd>{who || "—"}</dd>
      </dl>
      {row.notes ? <p className="text-xs text-muted-foreground">{row.notes}</p> : null}
      <FileThumbs all files={[fileOf(row.file_name || row.invoice_no, { id: row.id, url: row.document })]} />
    </div>
  );
}

function UploadEInvoiceDialog({
  sessionId,
  replacing,
  onClose,
}: {
  sessionId: string;
  replacing: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("jb414.docs");
  const tRoot = useTranslations();
  const queryClient = useQueryClient();
  const [invoiceNo, setInvoiceNo] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const upload = useMutation({
    mutationFn: () =>
      uploadTicketEInvoice({
        session: sessionId,
        invoice_no: invoiceNo.trim(),
        document: file as File,
        notes: notes.trim(),
      }),
    onSuccess: (card) => {
      queryClient.setQueryData(ticketEInvoiceKey(sessionId), card);
      void queryClient.invalidateQueries({ queryKey: ticketEInvoiceKey(sessionId) });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-120">
        <DialogHeader>
          <DialogTitle>{t("einvoice.dialogTitle")}</DialogTitle>
          <DialogDescription>
            {t("einvoice.dialogDescription")}
            {replacing ? ` ${t("einvoice.reuploadNote")}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FieldWrapper label={t("einvoice.no")} required>
            <Input value={invoiceNo} onChange={(event) => setInvoiceNo(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("einvoice.file")} required hint={t("einvoice.fileHint")}>
            <Input
              type="file"
              accept="application/pdf,image/png,image/jpeg,image/webp"
              aria-label={t("einvoice.file")}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </FieldWrapper>
          <FieldWrapper label={t("einvoice.notes")} optional={tRoot("common.optional")}>
            <Textarea value={notes} rows={2} onChange={(event) => setNotes(event.target.value)} />
          </FieldWrapper>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            {tRoot("common.cancel")}
          </Button>
          <Button
            size="sm"
            requires={[
              [invoiceNo.trim(), t("einvoice.no")],
              [file ? file.name : "", t("einvoice.file")],
            ]}
            disabled={upload.isPending}
            onClick={() => upload.mutate()}
          >
            <Upload className="h-4 w-4" />
            {t("einvoice.submit")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
