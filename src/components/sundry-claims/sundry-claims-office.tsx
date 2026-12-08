"use client";

/**
 * 杂费报销, the office side (T-379; D-231, D-232, D-252, D-256).
 *
 * The receipt list's layout (图 4) and the shared detail shell (图 1／图 2).
 * The right column holds the steps, in order, for whoever may take them:
 *
 * 1. 【确认】, or the reject switch and then 【拒绝】 with a reason (C-018 -
 *    arm first, no confirmation dialog). A rejection needs something said on
 *    the record first; the server refuses otherwise (D-250) and the message
 *    says so.
 * 2. after confirming, finance uploads the payment voucher - chosen, dropped,
 *    pasted with Ctrl+V or picked from the claim's own conversation (D-282,
 *    `VoucherSource`), previewed, then uploaded, and locked the moment it
 *    lands; a wrong one is answered by adding the right one (第 53 条). Only
 *    `sundry_claim.pay` sees this (D-256).
 * 3. 【确认已付款】, a separate step (第 55 条), which tells the applicant.
 *
 * Beside those, 【归入栏目】 files the claim under one of the project's SUNDRY
 * columns (D-275). The phone never chooses one - a claim arrives 未归类 and
 * whoever reviews it here files it, at any step, the way progress records
 * and construction waste are filed.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { BadgeCheck, Check, FileText, Loader2, ReceiptText, Upload, XCircle } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { RecordPackBadge } from "@/components/contractor-ops/pack-collect";
import { ReconciliationVouchers } from "@/components/contractor-ops/reconciliation-vouchers";
import { useAuth } from "@/components/providers/auth-provider";
import { PhotoLink } from "@/components/shared/photo-link";
import { ExportButton } from "@/components/shared/export-button";
import { photoColumn, rowPhotos } from "@/components/shared/photo-thumb";
import { RecordNo } from "@/components/shared/record-no";
import {
  FilterSelect,
  ModuleRecordsTable,
  PlainHeader,
  ProjectListFilter,
  sortable,
} from "@/components/shared/module-records-table";
import { FieldWrapper, StatusBadge } from "@/components/shared/page-primitives";
import { RecordDetailDialog, RecordDetailShell, RecordRecorder } from "@/components/shared/record-detail-shell";
import {
  RecordCorrectionButton,
  RecordCorrectionHistory,
} from "@/components/shared/record-correction";
import { SundryWithdraw } from "@/components/sundry-claims/sundry-withdraw";
import { SundryClaimCreate } from "@/components/sundry-claims/sundry-claim-create";
import { SundryReminderNote } from "@/components/sundry-claims/sundry-reminder-note";
import { VoucherSource } from "@/components/sundry-claims/voucher-source";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useListQuery } from "@/hooks/use-list-query";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { ApiError } from "@/interfaces/api";
import { isLockedReconciliation } from "@/interfaces/reconciliation";
import { sundryStatus, type SundryClaim, type SundryClaimStatus } from "@/interfaces/sundry-claim";
import { useDateFormat } from "@/lib/dates";
import { recordConversationKey } from "@/lib/record-chat";
import { voucherPayload, type VoucherChoice } from "@/lib/voucher-sources";
import {
  addSundryPaymentProof,
  confirmSundryClaimPaid,
  exportSundryClaims,
  getSundryClaim,
  getSundryClaims,
  reviewSundryClaim,
  submitSundryClaimToHeadOffice,
} from "@/services/sundry-claim.service";
import { LIST_FITS } from "@/lib/list-fits";
import { useMoneyStep } from "@/lib/money-steps";
import { PENDING_HQ } from "@/lib/head-office-approval";
import { PendingHeadOfficeNote, SubmitToHeadOfficeButton } from "@/components/shared/submit-to-head-office";

const TONE: Record<SundryClaimStatus, "neutral" | "positive" | "warning" | "danger" | "info"> = {
  SUBMITTED: "warning",
  // 「待总部审批」 (JB372).
  PENDING_HQ: "warning",
  CONFIRMED: "info",
  REJECTED: "danger",
  CANCELLED: "neutral",
  PAID: "positive",
};

export function SundryClaimsOffice() {
  const t = useTranslations("sundryClaim");
  const tHq = useTranslations("jb369");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const { can } = useAuth();
  // No category filter (2026-10 B1, X5): sundry claims have no categories.
  const list = useListQuery(["project", "state", "payment", "submit_to"]);
  const rows = useQuery({
    queryKey: ["sundry-claims", "office", list.query],
    queryFn: () => getSundryClaims(list.query),
  });
  // A notification links here with ?record=<id>; that record opens at once,
  // and again on the next click once the dialog has been closed.
  const [viewing, setViewing] = useUrlSelection("record");
  const total = rows.data?.count ?? 0;
  const title = tRoot("nav.submodule.sundryClaims");

  const columns = useMemo<ColumnDef<SundryClaim, unknown>[]>(
    () => [
      {
        accessorKey: "claim_no",
        meta: { label: t("field.claimNo") },
        header: sortable(t("field.claimNo")),
        // Short number big, project small (2026-10 D4).
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <RecordNo value={row.original.claim_no} />
          </div>
        ),
      },
      // The record's photograph beside its main column (E3).
      photoColumn<SundryClaim>({
        label: tRoot("moduleTable.photos"),
        icon: ReceiptText,
        reference: (row) => row.claim_no,
        photos: (row) => rowPhotos(row.attachments, row.claim_no, row),
      }),
      {
        id: "state",
        meta: { label: t("field.status") },
        header: () => <PlainHeader label={t("field.status")} />,
        cell: ({ row }) => {
          const status = sundryStatus(row.original);
          return (
            <div className="min-w-0">
              <StatusBadge label={status === PENDING_HQ ? tHq("status") : t(`status.${status}`)} tone={TONE[status]} />
              {status === "REJECTED" && row.original.review_note ? (
                <p className="mt-1 max-w-64 truncate text-xs font-medium text-destructive">{row.original.review_note}</p>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: "amount",
        meta: { label: t("field.amount") },
        header: sortable(t("field.amount")),
        cell: ({ row }) => <span className="tabular font-medium">RM {row.original.amount}</span>,
      },
      {
        // 付款日期 (I12-6): the day the money was paid, not the day it was keyed in.
        accessorKey: "captured_at",
        meta: { label: t("field.claimDate") },
        header: sortable(t("field.claimDate")),
        cell: ({ row }) => (
          <span className="tabular text-muted-foreground">
            {row.original.captured_at ? df.date(row.original.captured_at) : "—"}
          </span>
        ),
      },
      {
        accessorKey: "description",
        meta: { label: t("field.description") },
        header: () => <PlainHeader label={t("field.description")} />,
        cell: ({ row }) => (
          <span className="block max-w-60 truncate" title={row.original.description}>
            {row.original.description}
          </span>
        ),
      },
      {
        // 提交给 (I12): the project manager's office or head office.
        accessorKey: "submit_to",
        meta: { label: t("field.submitTo") },
        header: () => <PlainHeader label={t("field.submitTo")} />,
        cell: ({ row }) => t(`submitTo.${row.original.submit_to || "NONE"}`),
      },
      {
        accessorKey: "submitted_by_name",
        meta: { label: t("field.submittedBy") },
        header: () => <PlainHeader label={t("field.submittedBy")} />,
        cell: ({ row }) => row.original.submitted_by_name || "—",
      },
      {
        accessorKey: "created_at",
        meta: { label: t("field.submittedAt") },
        header: sortable(t("field.submittedAt")),
        cell: ({ row }) => <span className="tabular text-muted-foreground">{df.dateTime(row.original.created_at)}</span>,
      },
      {
        accessorKey: "project_name",
        meta: { label: t("field.project") },
        header: () => <PlainHeader label={t("field.project")} />,
        cell: ({ row }) => <p className="max-w-45 truncate">{row.original.project_name}</p>,
      },
    ],
    [t, tRoot, tHq, df],
  );

  const runExport = (format: "xlsx" | "pdf") =>
    exportSundryClaims({
      format,
      title,
      subtitle: tRoot("moduleTable.count", { count: total }),
      emptyLabel: t("empty"),
      query: list.query,
      columns: [
        { key: "claim_no", label: t("field.claimNo") },
        { key: "project_name", label: t("field.project") },
        { key: "amount", label: t("field.amount") },
        { key: "captured_at", label: t("field.claimDate") },
        { key: "description", label: t("field.description") },
        {
          key: "submit_to",
          label: t("field.submitTo"),
          values: { PROJECT: t("submitTo.PROJECT"), HQ: t("submitTo.HQ"), "": t("submitTo.NONE") },
        },
        {
          // Walk 12-04: the status the list shows - 已付款 once paid, never
          // 「已确认，待付款」 beside 「已付款」 (`shown_status`, `sundryStatus`).
          key: "shown_status",
          label: t("field.status"),
          values: {
            SUBMITTED: t("status.SUBMITTED"),
            PENDING_HQ: tHq("status"),
            CONFIRMED: t("status.CONFIRMED"),
            REJECTED: t("status.REJECTED"),
            CANCELLED: t("status.CANCELLED"),
            PAID: t("status.PAID"),
          },
        },
        {
          key: "payment_state",
          label: t("field.payment"),
          values: { NOT_RECEIVED: t("payment.NOT_RECEIVED"), PARTIAL: t("payment.NOT_RECEIVED"), RECEIVED: t("payment.RECEIVED") },
        },
        { key: "submitted_by_name", label: t("field.submittedBy") },
        { key: "created_at", label: t("field.submittedAt") },
        { key: "reviewed_by_name", label: t("field.reviewedBy") },
        { key: "paid_by_name", label: t("field.paidBy") },
        { key: "paid_at", label: t("field.paidAt") },
      ],
    });

  return (
    <>
      <ModuleRecordsTable
        corrected={{ kind: "SUNDRY_CLAIM" }}
        title={title}
        countLabel={tRoot("moduleTable.count", { count: total })}
        list={list}
        columns={columns}
        rows={rows.data?.results ?? []}
        totalCount={total}
        needsActionCount={rows.data?.needs_action_count}
        isLoading={rows.isLoading}
        isError={rows.isError}
        storageKey={LIST_FITS.sundryClaims.storageKey}
        phoneCard={LIST_FITS.sundryClaims.phoneCard}
        defaultHidden={LIST_FITS.sundryClaims.hidden}
        // HD17: 杂费记录作为来源被打包 into a Sundry Claim package.
        pack="SUNDRY_CLAIM"
        toolbar={
          <>
            <ProjectListFilter list={list} />
            <FilterSelect
              list={list}
              param="state"
              allLabel={tRoot("moduleTable.allStatuses")}
              options={(["SUBMITTED", PENDING_HQ, "CONFIRMED", "PAID", "REJECTED", "CANCELLED"] as const).map((state) => ({
                value: state,
                label: state === PENDING_HQ ? tHq("status") : t(`status.${state}`),
              }))}
            />
            <FilterSelect
              list={list}
              param="submit_to"
              allLabel={t("submitTo.all")}
              options={(["PROJECT", "HQ", "NONE"] as const).map((side) => ({
                value: side,
                label: t(`submitTo.${side}`),
              }))}
            />
            <FilterSelect
              list={list}
              param="payment"
              allLabel={t("payment.all")}
              options={(["NOT_RECEIVED", "RECEIVED"] as const).map((state) => ({
                value: state,
                label: t(`payment.${state}`),
              }))}
            />
            {can("report.export") || can("sundry_claim.view") ? (
              <ExportButton onExport={runExport} disabled={total === 0} />
            ) : null}
            {/* 新建报销 (I12-6): only for those who may submit, as on the phone. */}
            {can("sundry_claim.submit") ? <SundryClaimCreate onCreated={(id) => setViewing(id)} /> : null}
          </>
        }
        onOpen={(row) => setViewing(row.id)}
      />
      {viewing && <SundryClaimDetail id={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

export function SundryClaimDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("sundryClaim");
  const t297 = useTranslations("jb297");
  const tHq = useTranslations("jb369");
  const t315 = useTranslations("jb315");
  const ops = useTranslations("contractorOps");
  const df = useDateFormat();
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const detail = useQuery({ queryKey: ["sundry-claims", "detail", id], queryFn: () => getSundryClaim(id) });
  const [rejectArmed, setRejectArmed] = useState(false);
  const [reason, setReason] = useState("");
  const [voucher, setVoucher] = useState<VoucherChoice | null>(null);
  const [voucherAmount, setVoucherAmount] = useState("");
  const [error, setError] = useState("");
  const refresh = () => {
    setError("");
    void qc.invalidateQueries({ queryKey: ["sundry-claims"] });
  };
  const fail = (reasonError: unknown) =>
    setError(reasonError instanceof ApiError ? reasonError.message : t("failed"));
  // JB306: 「金额审批」 / 「结算确认」 switches.
  const approveStep = useMoneyStep("approve");
  const settleStep = useMoneyStep("settle");
  const review = useMutation({
    mutationFn: (decision: "CONFIRMED" | "REJECTED") => reviewSundryClaim(id, decision, decision === "REJECTED" ? reason.trim() : ""),
    onSuccess: () => {
      setRejectArmed(false);
      setReason("");
      refresh();
    },
    onError: fail,
  });
  const upload = useMutation({
    mutationFn: () =>
      addSundryPaymentProof(id, {
        ...voucherPayload(voucher as VoucherChoice),
        amount: voucherAmount.trim() || undefined,
      }),
    onSuccess: () => {
      setVoucher(null);
      setVoucherAmount("");
      refresh();
    },
    onError: fail,
  });
  const pay = useMutation({
    mutationFn: () => confirmSundryClaimPaid(id),
    onSuccess: () => {
      refresh();
      // Paid closes the claim's conversation (D-278): refetch it so the
      // composer below is replaced by the reason without a reload.
      void qc.invalidateQueries({ queryKey: recordConversationKey("SUNDRY_CLAIM", id) });
    },
    onError: fail,
  });

  const claim = detail.data;
  if (!claim) {
    return (
      <RecordDetailDialog title={t("detailTitle")} onClose={onClose}>
        <div className="grid min-h-32 place-items-center">
          {detail.isError ? <p className="text-sm text-destructive">{t("failed")}</p> : <Loader2 className="size-7 animate-spin text-primary" />}
        </div>
      </RecordDetailDialog>
    );
  }
  const status = sundryStatus(claim);
  // The person by name and when - never an account id (walk 2 G9).
  const who = (name: string | null, at: string | null) =>
    name ? `${name}${at ? ` · ${df.dateTime(at)}` : ""}` : "—";

  return (
    <RecordDetailDialog
      title={claim.claim_no}
      description={`${claim.project_name} · RM ${claim.amount}`}
      exportRecord={{ kind: "SUNDRY_CLAIM", recordId: claim.id, reference: claim.claim_no }}
      onClose={onClose}
    >
      <RecordDetailShell
        reference={claim.claim_no}
        // 每 48 小时提醒 (JB184-4): the rule, how many went, the last one.
        notices={
          <SundryReminderNote
            status={status}
            hours={claim.reminder_hours}
            count={claim.reminder_count}
            lastAt={claim.reminded_at}
          />
        }
        // 记录人 (E8): who recorded it, with a number to call.
        recorder={<RecordRecorder record={claim} />}
        facts={[
          {
            label: t("field.status"),
            value: (
              <StatusBadge label={status === PENDING_HQ ? tHq("status") : t(`status.${status}`)} tone={TONE[status]} />
            ),
          },
          { label: t("field.project"), value: claim.project_name },
          // Filed before 2026-10 (B1): the old category, shown as it was.
          ...(claim.category_name
            ? [{ label: ops("field.category"), value: claim.category_name }]
            : []),
          { label: t("field.amount"), value: `RM ${claim.amount}` },
          { label: t("field.claimDate"), value: claim.captured_at ? df.date(claim.captured_at) : "—" },
          { label: t("field.submitTo"), value: t(`submitTo.${claim.submit_to || "NONE"}`) },
          { label: t("field.submittedBy"), value: who(claim.submitted_by_name, claim.created_at) },
          { label: t("field.reviewedBy"), value: who(claim.reviewed_by_name, claim.reviewed_at) },
          { label: t("field.paidBy"), value: who(claim.paid_by_name, claim.paid_at) },
          { label: t("field.description"), value: claim.description, wide: true },
          ...(claim.review_note ? [{ label: t("field.reviewNote"), value: claim.review_note, wide: true }] : []),
        ]}
        photos={claim.attachments.map((file, index) => ({
          id: file.id,
          url: file.image,
          label: file.caption || t("attachmentNumber", { number: index + 1 }),
          takenAt: file.captured_at,
          latitude: file.latitude,
          longitude: file.longitude,
        }))}
        panel={
          <>
          {/* JB346 (事项 24, 双向追溯): 「已打包 X 次」 from the moment the CLM is
              put in a package - before its 核对 too - each PKG opening. */}
          {claim.reconciliation ? null : <RecordPackBadge kind="SUNDRY_CLAIM" recordId={claim.id} />}
          {/* JB315 「状态同步」: paid through a Multi Engine Sundry Claim package -
              its 核对 / 结算, amounts and vouchers, and the package. */}
          {claim.reconciliation ? (
            <section className="space-y-2 rounded-lg border bg-card p-3" data-slot="sundry-claim-in-package">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t315("claimInPackageTitle")}
              </h3>
              <p className="text-xs">{t315("claimInPackage", { package: claim.reconciliation.package_no })}</p>
              <Button asChild size="sm" variant="outline">
                <Link href={`/evidence-packages?package=${claim.reconciliation.package_id}&project=${claim.project}`}>
                  {t315("openPackage")}
                </Link>
              </Button>
              {isLockedReconciliation(claim.reconciliation) ? null : (
                <ReconciliationVouchers links={claim.reconciliation} stacked />
              )}
            </section>
          ) : null}
          <section className="rounded-lg border bg-card p-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("proofs.title")}</h3>
            {claim.payment_proofs.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("proofs.none")}</p>
            ) : (
              <ul className="space-y-1.5">
                {claim.payment_proofs.map((proof) => (
                  <li key={proof.id} className="flex items-center gap-2 text-xs">
                    <PhotoLink
                      href={proof.file}
                      image={proof.preview_type !== "application/pdf"}
                      label={t("proofs.title")}
                      reference={proof.name || t("proofs.title")}
                      title={proof.name}
                      className="grid size-10 shrink-0 place-items-center overflow-hidden rounded border"
                    >
                      {proof.preview_type === "application/pdf" ? (
                        // The bank's PDF (D11): opens in the browser's viewer.
                        <FileText className="size-5 text-muted-foreground" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img loading="lazy" decoding="async" src={proof.file} alt={t("proofs.title")} className="size-full object-cover" />
                      )}
                    </PhotoLink>
                    <span className="min-w-0">
                      <span className="block font-medium">{proof.amount ? `RM ${proof.amount}` : t("proofs.noAmount")}</span>
                      <span className="block text-muted-foreground">
                        {proof.uploaded_by_name ?? "—"} · {df.dateTime(proof.uploaded_at)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          </>
        }
        actions={
          <div className="space-y-2">
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">{error}</p>}
            {/* Sent to the other side (I12): said, not offered. */}
            {/* 撤回 (I12-6): the submitter takes back an undecided claim. */}
            {claim.state === "SUBMITTED" && user?.id && claim.submitted_by === user.id && (
              <SundryWithdraw id={claim.id} onDone={refresh} />
            )}
            {/* JB297: 「提交给项目经理」 on a project with no 项目经理 who may
                approve it - head office decides, and everybody is told why. */}
            {claim.state === "SUBMITTED" && claim.review_route === "HQ_FALLBACK" && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground">{t297("fallback")}</p>
            )}
            {/* 「待总部审批」 (JB372): who sent it to head office and when, on
                both sides. */}
            {status === PENDING_HQ && <PendingHeadOfficeNote row={claim} />}
            {claim.state === "SUBMITTED" && can("sundry_claim.review") && claim.can_review === false && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground">
                {/* Your own claim is decided by someone else (I12-6); sent to
                    the other side, it is looked at, not decided (JB297). */}
                {user?.id && claim.submitted_by === user.id
                  ? t("ownClaim")
                  : claim.review_route
                    ? t297(claim.review_route === "PROJECT" ? "viewOnly.PROJECT" : "viewOnly.HQ")
                    : t(`sentTo.${claim.submit_to || "NONE"}`)}
              </p>
            )}
            {claim.state === "SUBMITTED" && can("sundry_claim.review") && claim.can_review !== false && (
              <>
                {/* One row at the record panel's size, each button its own
                    width (JB166, Lucas 11-11: 「这些按钮不consistent」). */}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    disabled={review.isPending || approveStep.off}
                    disabledReason={approveStep.reason}
                    showReason={approveStep.off}
                    onClick={() => review.mutate("CONFIRMED")}
                  >
                    <Check />
                    {t("action.confirm")}
                  </Button>
                  {/* 事项25 「确认按钮的旁边加一个提交总部审批按钮」 (JB372): the
                      project manager sends the same claim to head office. */}
                  {claim.may_submit_to_head_office && (
                    <SubmitToHeadOfficeButton
                      disabled={review.isPending}
                      onSubmit={async (note) => {
                        await submitSundryClaimToHeadOffice(claim.id, note);
                        refresh();
                      }}
                    />
                  )}
                  {/* 【改正】 (I30): category, amount, description - only
                      before the claim is decided. */}
                  <RecordCorrectionButton kind="SUNDRY_CLAIM" recordId={claim.id} onCorrected={refresh} />
                </div>
                <label className="flex items-center gap-2 rounded-md border px-2 py-1.5">
                  <Switch
                    checked={rejectArmed}
                    onCheckedChange={(next) => {
                      setRejectArmed(next);
                      if (!next) setReason("");
                    }}
                    aria-label={t("action.armReject")}
                  />
                  <span className="text-xs text-muted-foreground">{t("action.armRejectHelp")}</span>
                </label>
                {rejectArmed && (
                  <FieldWrapper label={t("field.rejectReason")} required>
                    <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
                    <Button
                      size="sm"
                      className="mt-2"
                      variant="outline-destructive"
                      requires={[[reason.trim(), t("field.rejectReason")]]}
                      disabled={review.isPending || approveStep.off}
                      disabledReason={approveStep.reason}
                      onClick={() => review.mutate("REJECTED")}
                    >
                      <XCircle />
                      {t("action.reject")}
                    </Button>
                  </FieldWrapper>
                )}
              </>
            )}
            {/* JB315: checked in Multi Engine - paid there, never here as well. */}
            {claim.state === "CONFIRMED" && !claim.is_paid && can("sundry_claim.pay") && !claim.reconciliation && (
              <>
                {/* 【确认已付款】 waits on at least one voucher, and this is where
                    one is added - so the group wears that star. */}
                <FieldWrapper label={t("proofs.title")} required className="space-y-2 rounded-md border p-2">
                  <FieldWrapper label={t("proofs.file")} required hint={t("proofs.lockHint")}>
                    <VoucherSource claimId={claim.id} value={voucher} onChange={setVoucher} />
                  </FieldWrapper>
                  <FieldWrapper label={t("proofs.amount")}>
                    <Input inputMode="decimal" type="number" min="0" step="0.01" className="h-8" value={voucherAmount} onChange={(event) => setVoucherAmount(event.target.value)} />
                  </FieldWrapper>
                  <Button
                    size="sm"
                    variant="outline"
                    requires={[[voucher, t("proofs.file")]]}
                    disabled={upload.isPending || settleStep.off}
                    disabledReason={settleStep.reason}
                    onClick={() => upload.mutate()}
                  >
                    {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />}
                    {t("action.uploadProof")}
                  </Button>
                </FieldWrapper>
                <Button
                  size="sm"
                  requires={[[claim.payment_proofs.length > 0, t("proofs.title")]]}
                  disabled={pay.isPending || settleStep.off}
                  disabledReason={settleStep.reason}
                  showReason={settleStep.off}
                  onClick={() => pay.mutate()}
                >
                  <BadgeCheck />
                  {t("action.confirmPaid")}
                </Button>
              </>
            )}
            {claim.state === "CONFIRMED" && !claim.is_paid && !can("sundry_claim.pay") && (
              <p className="rounded-md border border-info/25 bg-info/5 px-2 py-1.5 text-xs">{t("waitingForFinance")}</p>
            )}
            {(status === "PAID" || status === "REJECTED") && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground">{t("closed")}</p>
            )}
            {/* Withdrawn by the applicant: said, not an empty area (JB206-8,
                Lucas 11-16 audit). */}
            {status === "CANCELLED" && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground" data-slot="sundry-withdrawn">
                {t("withdrawn")}
              </p>
            )}
          </div>
        }
        corrections={<RecordCorrectionHistory kind="SUNDRY_CLAIM" recordId={claim.id} />}
        conversation={{ kind: "SUNDRY_CLAIM", recordId: claim.id }}
        // 【确认归档】 once paid or rejected (C4).
        closure={{ kind: "SUNDRY_CLAIM", recordId: claim.id }}
      />
    </RecordDetailDialog>
  );
}
