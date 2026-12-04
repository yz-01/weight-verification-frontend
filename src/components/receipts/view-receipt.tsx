"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, FolderOpen, Layers, Pencil, Plus, Truck, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";

import { useUnitName } from "@/hooks/use-material-units";
import { RecordRequestLinksPanel } from "@/components/material-requests/request-links";
import { useAuth } from "@/components/providers/auth-provider";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import {
  FormSkeleton,
  LoadErrorCard,
} from "@/components/shared/form-shell";
import {
  RecordDetailFrame,
  RecordDetailShell,
  RecordRecorder,
} from "@/components/shared/record-detail-shell";
import { AddToPackageButton } from "@/components/contractor-ops/add-to-package";
import { FileIntoColumnDialog } from "@/components/contractor-ops/file-into-column";
import { Switch } from "@/components/ui/switch";
import {
  ArmRow,
  FieldWrapper,
  TypeBadge,
} from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/interfaces/api";
import type {
  MaterialReceiptDetail,
  PhotoKind,
} from "@/interfaces/contractor";
import {
  addReceiptPhoto,
  getReceipt,
  refileReceipt,
  reviewReceipt,
} from "@/services/contractor.service";
import { useDateFormat } from "@/lib/dates";
import { needsSupplier, supplierShown } from "@/lib/receipt-supplier";
import { useRecordShownInPlace } from "@/components/shared/dialog-navigation";
import { useRecordArchived } from "@/components/shared/record-closure";
import { RecordCorrectionHistory } from "@/components/shared/record-correction";
import { InspectionBadge } from "@/components/document-workflow/inspection";
import { ReceiptSamples } from "@/components/receipts/receipt-samples";
import { ReceiptLinesDialog } from "@/components/receipts/receipt-lines-dialog";
import { ArchivedCorrectionDialog } from "@/components/receipts/archived-correction-dialog";
import { ConsultantApprovalsPanel } from "@/components/receipts/consultant-approvals-panel";
import { MaterialLinesTable } from "@/components/shared/material-lines";
import { receiptShownLines } from "@/lib/material-lines";

/**
 * Whether this delivery's next step is the final 【确认归档】 (C4, X10):
 * 「材料进场要已验收」, and the superseded copy of a corrected delivery is
 * read, not confirmed - its correction is the one that counts (C6).
 */
export function receiptAwaitsConfirmation(
  receipt: Pick<MaterialReceiptDetail, "acceptance_status" | "superseded_by">,
): boolean {
  return receipt.acceptance_status === "ACCEPTED" && !receipt.superseded_by;
}

const PHOTO_KINDS: PhotoKind[] = [
  "VEHICLE",
  "UNLOADING",
  "DELIVERY_NOTE",
  "OTHER",
];

/**
 * The browser's fix, or nothing.
 *
 * Never rejects: a photo arriving without a fix is not a failure here, because
 * the backend falls back to the receipt's own location. It refuses only when
 * neither has one, and says so.
 */
function currentPosition(): Promise<GeolocationPosition | null> {
  if (!("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      resolve,
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    ),
  );
}

/**
 * Attach a photograph to a receipt that is already filed.
 *
 * The backend has taken these one at a time since the module was written - a
 * site on a weak signal files the receipt immediately and sends photos as they
 * can - but no screen ever offered it, so a shot taken two minutes late could
 * not be attached at all (F-101).
 */
/**
 * Accept a delivery, or reject it with a reason.
 *
 * T-188 built the field, the endpoint, the audit trail and a home-page card
 * counting 待验收／不合格 material. It did not build this, so the field could
 * never leave PENDING and the card counted a number incapable of changing -
 * the 空壳 the customer keeps asking us not to ship. The reachability guard
 * named it: `/api/receipts/{}/review_receipt/ - no service function builds
 * this path`.
 *
 * Rejecting demands a reason and the button stays disabled without one. The
 * server refuses too; this is only so the refusal is not a surprise.
 */
function ReviewDelivery({
  receipt,
  archived,
  onReviewed,
}: {
  receipt: MaterialReceiptDetail;
  /**
   * Confirmed and archived (D-234): read-only, so nothing to press (C6) -
   * once decided. One archived while still 待验收 (possible before
   * 2026-10-10) still takes its one 验收, then locks like the rest.
   */
  archived: boolean;
  onReviewed: () => void;
}) {
  const t = useTranslations();
  const [reason, setReason] = useState(receipt.rejection_reason ?? "");
  // Armed, not confirmed (D-208, C-018). Resets itself whenever the switch is
  // turned back off so a half-typed reason cannot survive into the next visit.
  const [rejectArmed, setRejectArmed] = useState(false);
  const status = receipt.acceptance_status ?? "PENDING";
  // Turned away at the gate with both signatures (10-02 D08): final, so the
  // office is shown the decision and has nothing left to press.
  const rejectedAtGate = receipt.rejection_source === "SITE";
  // Lucas 2026-10-10: 「为什么会这样呢？验收不了」 - a delivery archived before
  // anybody accepted it said 待验收 and offered nothing to press. Acceptance
  // is a decision recorded afterwards, not evidence, so that one stays open.
  const locked = archived && status !== "PENDING";
  // Archived: nothing more is filled in. Otherwise a delivery with no
  // supplier is filled before 验收, and - rejected too - before 归档 (J19).
  const missingSupplier = needsSupplier(receipt) && !archived;
  const supplierHint =
    status === "PENDING" ? t("receipts.fillSupplier.hint") : t("receipts.fillSupplier.archiveHint");
  const fillSupplierButton = (
    <Button asChild size="sm" variant="outline">
      <Link href={`/receipts/${receipt.id}/edit?fill=supplier`}>
        <Truck />
        {t("receipts.fillSupplier.action")}
      </Link>
    </Button>
  );

  // Said on screen, never swallowed (2026-10 C6): a corrected receipt
  // answered 409 here and the button simply did nothing.
  const [reviewError, setReviewError] = useState("");
  const review = useMutation({
    mutationFn: (decision: "ACCEPTED" | "REJECTED") =>
      reviewReceipt(receipt.id, {
        decision,
        rejection_reason: decision === "REJECTED" ? reason.trim() : "",
      }),
    onMutate: () => setReviewError(""),
    onSuccess: onReviewed,
    onError: (failure) => {
      setReviewError(
        failure instanceof ApiError
          ? failure.message
          : t("receipts.acceptance.failed"),
      );
      // A 409 means the record moved on (corrected, archived) since this
      // page loaded: reload it so the screen shows what replaced it.
      if (failure instanceof ApiError && failure.status === 409) onReviewed();
    },
  });

  const tone =
    status === "ACCEPTED"
      ? "text-success"
      : status === "REJECTED"
        ? "text-destructive"
        : "text-warning";

  return (
    // In the shell's right column (图 2 圈起来的位置), so it is a compact
    // block rather than a full-width form section.
    <div className="space-y-3">
      <h3 className="panel-title">
        {t("receipts.acceptance.title")}
      </h3>
      <div className="space-y-3">
        <p className={`text-sm font-medium ${tone}`}>
          {t(`receipts.acceptance.status.${status}`)}
          {receipt.accepted_by_name ? ` · ${receipt.accepted_by_name}` : ""}
        </p>

        {rejectedAtGate && (
          <p className="text-xs text-muted-foreground">{t("receipts.acceptance.rejectedAtGate")}</p>
        )}
        {rejectedAtGate && missingSupplier && (
          <>
            <p className="rounded-md bg-warning/10 px-2 py-1.5 text-xs text-warning">{supplierHint}</p>
            {fillSupplierButton}
          </>
        )}
        {/* A rejection that survives on the record without its reason tells
            the next person on site nothing they can act on, so the reason is
            shown whenever there is one - not only while deciding. */}
        {status === "REJECTED" && receipt.rejection_reason && (
          <p className="text-xs">
            <span className="text-muted-foreground">{t("receipts.acceptance.reason")}：</span>
            {receipt.rejection_reason}
          </p>
        )}

        {locked && !rejectedAtGate && (
          <p className="text-xs text-muted-foreground">{t("receipts.acceptance.archived")}</p>
        )}
        {reviewError && (
          <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
            {reviewError}
          </p>
        )}

        {!rejectedAtGate && !locked && (
          <>
        {/* One confirming action, and a rejection behind a switch (D-208,
            C-018). The customer's words for why: 「只保留一个开/关控制。开启后，
            才允许点击【材料不符规格退回】…避免操作太敏感，防止后台人员不小心
            误点退回」. Two equally-weighted buttons made退回 one slip away, on
            a screen whose other button is pressed all day.

            The same shape guards the driver ending a trip (D-229): arm, then
            act. Never a confirmation dialog — the customer asked for the
            switch in both places and for no second prompt after it. */}
        {/* 「验收前一定要补供应商」 (2026-10-15 I23, ID57): the phone left the
            supplier out, so 「补供应商」 sits beside 验收 and opens the
            correction on the supplier. 验收 stays pressable - the server
            says why it cannot be done yet. */}
        {missingSupplier && (
          <p className="rounded-md bg-warning/10 px-2 py-1.5 text-xs text-warning">
            {supplierHint}
          </p>
        )}
        {/* The record panel's size and natural widths (JB166, Lucas 11-11:
            「这些按钮不consistent」): it was a tall full-width bar over a row of
            small buttons. */}
        <div className="flex flex-wrap items-center gap-2">
        {missingSupplier && fillSupplierButton}
        <Button
          size="sm"
          disabled={review.isPending || status === "ACCEPTED"}
          disabledReason={
            status === "ACCEPTED"
              ? t("receipts.acceptance.alreadyAccepted")
              : t("common.saving")
          }
          onClick={() => review.mutate("ACCEPTED")}
        >
          <CheckCircle2 />
          {t("receipts.acceptance.accept")}
        </Button>
        </div>

        <ArmRow>
        <label className="flex min-w-0 flex-1 items-center gap-3">
          <Switch
            tone="danger"
            checked={rejectArmed}
            onCheckedChange={(next) => {
              setRejectArmed(next);
              if (!next) setReason("");
            }}
            aria-label={t("receipts.acceptance.armReject")}
          />
          <span className="text-sm text-muted-foreground">
            {t("receipts.acceptance.armRejectHelp")}
          </span>
        </label>
        </ArmRow>

        {rejectArmed && (
          <div className="space-y-2">
            <FieldWrapper label={t("receipts.acceptance.reason")} required>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t("receipts.acceptance.reasonPlaceholder")}
              />
            </FieldWrapper>
            {/* `requires` rather than a bare `disabled`, so the list that decides
                whether it can be pressed is the same list that explains why it
                cannot: the reason is the whole point of a rejection.
                No conversation first any more (10-02 D08, brief Q3): the
                switch above is the guard. */}
            <Button
              size="sm"
              variant="outline-destructive"
              requires={[[reason.trim(), t("receipts.acceptance.reason")]]}
              disabled={review.isPending}
              disabledReason={t("common.saving")}
              onClick={() => review.mutate("REJECTED")}
            >
              <XCircle />
              {t("receipts.acceptance.reject")}
            </Button>
          </div>
        )}
          </>
        )}
        {/* Said plainly, because the alternative is a site assuming a
            rejection stopped the invoice when it did not (U-028). */}
        <p className="text-xs text-muted-foreground">
          {t("receipts.acceptance.moneyNote")}
        </p>
      </div>
    </div>
  );
}

function AddPhoto({
  receipt,
  onAdded,
}: {
  receipt: MaterialReceiptDetail;
  onAdded: () => void;
}) {
  const t = useTranslations();
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<PhotoKind>("VEHICLE");
  const [caption, setCaption] = useState("");

  const upload = useMutation({
    mutationFn: async (image: File) => {
      const fix = await currentPosition();
      return addReceiptPhoto(receipt.id, {
        image,
        kind,
        caption: caption.trim(),
        latitude: fix?.coords.latitude.toFixed(7),
        longitude: fix?.coords.longitude.toFixed(7),
      });
    },
    onSuccess: () => {
      setFile(null);
      setCaption("");
      onAdded();
    },
  });

  const receiptHasNoFix = !receipt.latitude || !receipt.longitude;

  return (
    <div className="space-y-2 rounded-md border border-dashed p-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("receipts.addPhoto.title")}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <FieldWrapper label={t("receipts.addPhoto.choose")} required>
          <PhotoFileInput
            label={t("receipts.addPhoto.choose")}
            files={file ? [file] : []}
            onChange={(next) => setFile(next[0] ?? null)}
            inputClassName="h-8 max-w-xs text-xs"
          />
        </FieldWrapper>
        <FieldWrapper label={t("receipts.addPhoto.kind")}>
          <select
            className="h-8 rounded-md border bg-background px-2 text-sm"
            value={kind}
            onChange={(e) => setKind(e.target.value as PhotoKind)}
          >
            {PHOTO_KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`receipts.photoKind.${option}`)}
              </option>
            ))}
          </select>
        </FieldWrapper>
        <FieldWrapper label={t("receipts.addPhoto.caption")}>
          <Input
            className="h-8 max-w-xs text-sm"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
          />
        </FieldWrapper>
        <Button
          size="sm"
          variant="outline"
          requires={[[file, t("receipts.addPhoto.choose")]]}
          disabled={upload.isPending}
          onClick={() => file && upload.mutate(file)}
        >
          <Camera className="h-4 w-4" />
          {t("receipts.addPhoto.upload")}
        </Button>
      </div>
      {receiptHasNoFix && (
        <p className="text-xs text-muted-foreground">
          {t("receipts.addPhoto.needLocation")}
        </p>
      )}
    </div>
  );
}

/**
 * One delivery, in the record-detail frame every module shares (E8, Q31).
 *
 * From the receipts list (or anywhere inside the app) it opens as the popup
 * - 「以弹窗显示（跟改设计前一样）」 - over the list, which stays where it
 * was; `/receipts/<id>` typed, bookmarked or opened from a notification
 * renders the same frame on a page of its own (`presentation="page"`).
 */
export function ViewReceipt({
  id,
  presentation = "page",
  onClose,
}: {
  id: string;
  presentation?: "page" | "dialog";
  /** The dialog's close; going back by default (an intercepted address). */
  onClose?: () => void;
}) {
  const t = useTranslations();
  const unitName = useUnitName();
  const df = useDateFormat();
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [filing, setFiling] = useState(false);
  // 「+ 增加材料」 (J35): "add" opens with a new line waiting, "edit" without.
  const [editingLines, setEditingLines] = useState<"add" | "edit" | null>(null);
  // JB341 「授权更正」 of an archived delivery (客户 12-03 事项 16).
  const [correctingArchived, setCorrectingArchived] = useState(false);

  const { data, isLoading, isLoadingError, refetch } = useQuery({
    queryKey: ["receipts", "detail", id],
    queryFn: () => getReceipt(id),
  });
  // A06: an archived delivery takes no more photographs.
  const archived = useRecordArchived("MATERIAL_RECEIPT", id);
  // JB276 (客户 11-26 事项 17): 「归档后，任何人均不得修改或删除该记录，包括总部
  // 管理员」 - an archived 材料进场 is locked on every project (the server
  // refuses every change); 「归档后锁定记录」 (JB214-3d) no longer decides it.
  // Opened in place (a dashboard photo, a report row, 操作记录): 更正 and
  // 补供应商 inside come back to this window when saved, not to a second
  // one of the same delivery over it (JB187).
  useRecordShownInPlace(presentation === "dialog" && onClose ? `/receipts/${id}` : null);

  // No "seen" mark on opening (T-292, 客户第 14 条; D-206). Reading a
  // delivery is not a business event, and the receipts list no longer shows
  // one. The archive queue records its own per-person marks through its own
  // explicit action (D-063), so nothing there depends on this page any more.

  const frame = {
    presentation,
    onClose,
    backHref: "/receipts",
    backLabel: t("receipts.title"),
  };
  if (isLoading) {
    return (
      <RecordDetailFrame {...frame} title={t("receipts.title")}>
        <FormSkeleton sections={4} />
      </RecordDetailFrame>
    );
  }
  if (isLoadingError || !data) {
    return (
      <RecordDetailFrame {...frame} title={t("receipts.title")}>
        <LoadErrorCard backHref="/receipts" backLabel={t("receipts.title")} />
      </RecordDetailFrame>
    );
  }

  return (
    <RecordDetailFrame
      {...frame}
      title={data.receipt_no}

      status={
        <>
          {/* Which way it went (B10): a return used to open on a page that
              only ever said 材料进场. */}
          <TypeBadge label={t(`receipts.movement.${data.movement_type}`)} />
          <TypeBadge label={unitName(data.unit, data.unit_label)} />
          {data.supersedes && (
            <Link
              href={`/receipts/${data.supersedes}`}
              className="text-xs font-medium text-info underline-offset-2 hover:underline"
            >
              {t("receipts.correction.supersedes")}
            </Link>
          )}
        </>
      }
      // 「单独导出」 top right (T-386): this delivery as its own PDF, with
      // 预览/打印 and 分享 beside it.
      exportRecord={{ kind: "MATERIAL_RECEIPT", recordId: data.id, reference: data.receipt_no }}
    >

      {/*
        The one layout every module uses (C-020): summary, small photographs,
        the delivery-order panel with signatures and the buttons on the right,
        the conversation underneath. The long read-only form that used to sit
        below the photographs (supplier / material / vehicle sections) is gone
        on Lucas's instruction - 「图 3 的那些 information 是完全不需要的」 -
        and the facts a reader actually checks are in the summary or the
        delivery-order panel.
      */}
      <RecordDetailShell
        reference={data.receipt_no}
        notices={
          <>
            {data.superseded_by && (
              <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                <p className="font-medium">{t("receipts.correction.supersededTitle")}</p>
                <p className="mt-1 text-muted-foreground">
                  {t("receipts.correction.supersededBody")}
                </p>
                <Link
                  href={`/receipts/${(data.superseded_by.latest ?? data.superseded_by).id}`}
                  className="mt-1 inline-block font-medium text-primary underline-offset-2 hover:underline"
                >
                  {t("receipts.correction.supersededLink", {
                    name: (data.superseded_by.latest ?? data.superseded_by).receipt_no,
                  })}
                </Link>
              </div>
            )}
          </>
        }
        // 更正记录 sits under the facts in the left column (the canvas's
        // 记录详情), not above the photographs.
        corrections={
          <>
            {/* Corrections filed as a second receipt, before J6. */}
            {data.correction_trail ? (
              <CorrectionTrail trail={data.correction_trail} currentId={data.id} />
            ) : data.correction_reason ? (
              <p className="rounded-xl border border-dashed border-panel-border px-4 py-3 text-sm">
                <span className="text-muted-foreground">{t("receipts.correction.reason")}：</span>
                {data.correction_reason}
              </p>
            ) : null}
            {/* J6: corrected on the delivery itself, its number kept - who,
                when, old → new and why, in the history every module keeps. */}
            <RecordCorrectionHistory kind="MATERIAL_RECEIPT" recordId={data.id} />
          </>
        }
        facts={[
          { label: t("receipts.field.project"), value: data.project_name },
          {
            label: t("receipts.field.materialName"),
            // A DO of several materials (J35): the first, and how many.
            value:
              (data.line_count ?? 1) > 1
                ? `${data.material_name} · ${t("materialLines.count", { count: data.line_count ?? 1 })}`
                : data.material_name,
          },
          // The delivery's own day, which a correction keeps (B10, E05); the
          // correction's own time is in its trail above.
          { label: t("receipts.field.businessAt"), value: df.dateTime(data.business_at ?? data.captured_at) },
          ...(data.received_by_name
            ? [{ label: t("receipts.field.receivedBy"), value: data.received_by_name }]
            : []),
          // 检验 (J12-8): this material's latest inspection; nothing for none.
          ...(data.inspection
            ? [{ label: t("documents.inspection.section"), value: <InspectionBadge inspection={data.inspection} /> }]
            : []),
          ...(data.notes
            ? [{ label: t("receipts.field.notes"), value: data.notes, wide: true }]
            : []),
        ]}
        // 记录人 with the number to call about a disputed delivery
        // (2026-09-05), the same block every module now has (E8).
        recorder={<RecordRecorder record={data} />}
        photos={data.photos.map((photo) => ({
          id: photo.id,
          url: photo.watermarked || photo.image,
          label: t(`receipts.photoKind.${photo.kind}`),
          takenAt: photo.taken_at,
          latitude: photo.latitude,
          longitude: photo.longitude,
        }))}
        photoActions={
          can("receipt.create") && !data.superseded_by && !archived ? (
            <AddPhoto
              receipt={data}
              onAdded={() =>
                void queryClient.invalidateQueries({
                  queryKey: ["receipts", "detail", id],
                })
              }
            />
          ) : null
        }
        panel={
          <div className="space-y-4">
            <DeliveryOrderPanel receipt={data} />
            <ReceiptLinesPanel
              receipt={data}
              canEdit={can("receipt.update") && !data.superseded_by && !archived}
              onEdit={setEditingLines}
            />
            {/* JB334 (客户 12-03 事项 12): this delivery's own samples and their test reports. */}
            <ReceiptSamples receiptId={data.id} />
            {/* JB279 (客户 11-26 事项 20): the MR / 其他申请 it belongs to -
                linked before 确认归档. */}
            {!data.superseded_by && <RecordRequestLinksPanel kind="MATERIAL_RECEIPT" recordId={data.id} />}
          </div>
        }
        // JB270 (客户 11-26 事项 11): 「顾问审批记录」 between 验收 and 签名 -
        // the shell's `aside` place.
        aside={<ConsultantApprovalsPanel receiptId={data.id} />}
        signatures={(
          [
            ["receiver", data.signature],
            ["supplier", data.supplier_signature],
          ] as const
        )
          .filter(([, source]) => Boolean(source))
          .map(([who, source]) => ({
            label: t(`receipts.signature.${who}`),
            url: source as string,
          }))}
        actions={
          <>
            {/* Superseded receipts are read-only: a correction has replaced
                this copy, and deciding on the replaced one would put a
                decision on a record nobody is working from. */}
            {/* 「提交总部审批」 (I12, ID28): head office accepts it - the server
                says whether this reader may (`can_review`). */}
            {(data.can_review ?? can("receipt.update")) && !data.superseded_by && (
              <ReviewDelivery receipt={data} archived={archived} onReviewed={() => void refetch()} />
            )}
            {data.review_by_head_office && !data.can_review && data.acceptance_status === "PENDING" && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground">
                {t("receipts.acceptance.headOffice")}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-panel-border pt-3">
              <AddToPackageButton
                kind="MATERIAL_RECEIPT"
                recordId={data.id}
                projectId={data.project}
                reference={data.receipt_no}
              />
              {/* Moving a delivery to another material column. It lived on
                  the material-columns page, which is gone (D-263); without
                  it a column holding deliveries could never be emptied, and
                  the server's "move them first" would name an action nobody
                  could take (F-204). */}
              {can("receipt.update") && !data.superseded_by && !archived && (
                <Button size="sm" variant="outline" onClick={() => setFiling(true)}>
                  <FolderOpen />
                  {t("contractorOps.filing.action")}
                </Button>
              )}
              {can("receipt.update") && !data.superseded_by && !archived && (
                <Button asChild size="sm" variant="outline">
                  <Link href={`/receipts/${data.id}/edit`}>
                    <Pencil />
                    {t("receipts.correction.action")}
                  </Link>
                </Button>
              )}
            </div>
            {/* JB276: why 归入分类 / 更正 / 修改材料明细 / 补拍照片 are gone. */}
            {/* Walk 12-04: where 【授权更正】 applies (an archived 材料进场, JB341)
                the note says so, not 「任何人都不能再修改」 beside the button. */}
            {archived && (
              <p className="rounded-md border px-2 py-1.5 text-xs text-muted-foreground" data-archived-final>
                {data.movement_type === "ENTRY" && !data.superseded_by
                  ? t("jbfix.archivedCorrectable")
                  : t("jb276.lockedNote")}
              </p>
            )}
            {/* JB341 (客户 12-03 事项 16): 「已归档的MI允许授权人员更正」 - the
                one change an archived 材料进场 takes, signed with the PIN. */}
            {archived && can("receipt.update") && !data.superseded_by && data.movement_type === "ENTRY" && (
              <Button size="sm" variant="outline" onClick={() => setCorrectingArchived(true)} data-archived-correct>
                <Pencil />
                {t("jb337.correct.action")}
              </Button>
            )}
          </>
        }
        conversation={{ kind: "MATERIAL_RECEIPT", recordId: data.id }}
        // 【确认归档】 here, where 「等你处理」 leads (C4): once accepted, and
        // only on the version that counts. The server's `ready` says the
        // same; checked here too so a delivery still waiting for 验收 does
        // not ask for its closure at all.
        closure={
          receiptAwaitsConfirmation(data)
            ? { kind: "MATERIAL_RECEIPT", recordId: data.id }
            : null
        }
      />
      {correctingArchived && (
        <ArchivedCorrectionDialog receipt={data} onClose={() => setCorrectingArchived(false)} />
      )}
      {editingLines && (
        <ReceiptLinesDialog
          receipt={data}
          addOne={editingLines === "add"}
          onClose={() => setEditingLines(null)}
        />
      )}
      {filing && (
        <FileIntoColumnDialog
          projectId={data.project}
          kind="MATERIAL"
          current={data.category ?? null}
          reference={data.receipt_no}
          onFile={(category, reason) =>
            refileReceipt(data.id, { category, reason: reason || undefined })
          }
          onFiled={() => {
            void queryClient.invalidateQueries({ queryKey: ["receipts"] });
            // Both columns' budgets moved with the delivery.
            void queryClient.invalidateQueries({ queryKey: ["project-categories"] });
            void queryClient.invalidateQueries({ queryKey: ["category-management"] });
          }}
          onClose={() => setFiling(false)}
        />
      )}
    </RecordDetailFrame>
  );
}

/**
 * The Audit Trail of corrections (B10, E05: 更正人、更正时间、更正内容).
 *
 * The original stays and keeps its day; each correction is a new record that
 * points at the one before it. Shown on every record in the chain, so a
 * dispute opened from either end reads the same story.
 */
function CorrectionTrail({
  trail,
  currentId,
}: {
  trail: NonNullable<MaterialReceiptDetail["correction_trail"]>;
  currentId: string;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const fieldLabel = (field: string) =>
    t.has(`receipts.correction.fields.${field}`)
      ? t(`receipts.correction.fields.${field}`)
      : field;
  // 「供应商：未填 → AAA」 (I23): the supplier's empty side is 「未填」.
  const shownValue = (field: string, value: string) => {
    if (field === "movement_type" && value) return t(`receipts.movement.${value}` as never);
    if (field === "supplier" && !value) return t("receipts.supplierUnfilledShort");
    return value || "—";
  };
  return (
    <section className="surface-panel rounded-xl p-4 text-sm">
      <h3 className="panel-title">
        {t("receipts.correction.trailTitle")}
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("receipts.correction.trailOriginal", {
          name: trail.original.receipt_no,
          when: df.dateTime(trail.original.business_at),
        })}
      </p>
      <ol className="mt-2 space-y-2">
        {trail.corrections.map((step) => (
          <li key={step.id} className="rounded-md bg-muted/40 px-3 py-2">
            <p className="font-medium">
              {step.id === currentId ? (
                step.receipt_no
              ) : (
                <Link href={`/receipts/${step.id}`} className="text-primary underline-offset-2 hover:underline">
                  {step.receipt_no}
                </Link>
              )}
              <span className="font-normal text-muted-foreground">
                {" · "}
                {t("receipts.correction.trailBy", {
                  name: step.corrected_by_name || "—",
                  when: df.dateTime(step.corrected_at),
                })}
              </span>
            </p>
            <ul className="mt-1 text-xs">
              {Object.entries(step.changes).map(([field, [before, after]]) => (
                <li key={field}>
                  {fieldLabel(field)}：
                  <span className="text-muted-foreground line-through">
                    {shownValue(field, before)}
                  </span>
                  {" → "}
                  {shownValue(field, after)}
                </li>
              ))}
            </ul>
            {step.reason && (
              <p className="mt-1 text-xs">
                <span className="text-muted-foreground">{t("receipts.correction.reason")}：</span>
                {step.reason}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * What was read off the delivery order, in the right column (图 1／图 2).
 *
 * Kept as the receipt's own panel inside the shared shell: this is the one
 * block that is specific to deliveries - the supplier, the quantity and the
 * lorry, next to the photograph they were read from.
 */
/**
 * 「材料明细」 (J35): every material of the delivery, and the office's
 * 「+ 增加材料」 - one DO, several materials, each filed on its own.
 */
function ReceiptLinesPanel({
  receipt,
  canEdit,
  onEdit,
}: {
  receipt: MaterialReceiptDetail;
  canEdit: boolean;
  onEdit: (mode: "add" | "edit") => void;
}) {
  const t = useTranslations("materialLines");
  const lines = receipt.lines ?? [];
  return (
    <section className="surface-panel rounded-xl p-4" data-receipt-lines>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="panel-title">{t("title")}</h3>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            {lines.length > 1 && (
              <Button size="sm" variant="outline" onClick={() => onEdit("edit")}>
                <Layers className="h-4 w-4" />
                {t("edit")}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => onEdit("add")}>
              <Plus className="h-4 w-4" />
              {t("add")}
            </Button>
          </div>
        )}
      </div>
      <MaterialLinesTable money lines={receiptShownLines(receipt)} />
    </section>
  );
}

function DeliveryOrderPanel({ receipt }: { receipt: MaterialReceiptDetail }) {
  const t = useTranslations();
  const unitName = useUnitName();
  const rows: Array<[string, React.ReactNode]> = [
    [t("receipts.field.deliveryNoteNo"), receipt.delivery_note_no],
    [
      t("receipts.field.supplier"),
      receipt.supplier ? (
        receipt.supplier_name
      ) : (
        <span className="text-muted-foreground">{supplierShown(null, t("receipts.supplierUnfilled"))}</span>
      ),
    ],
    // 指定厂商（MR） (2026-10 D1), with 「非指定厂商」 when the category names
    // others - only when the delivery names one (2026-10-10).
    ...(receipt.manufacturer_name
      ? ([
          [
            t("receipts.field.manufacturer"),
            `${receipt.manufacturer_name}${receipt.manufacturer_off_list ? ` · ${t("manufacturers.offList")}` : ""}`,
          ],
        ] as Array<[string, React.ReactNode]>)
      : []),
    // A DO of several materials (J35): how many - each is in 材料明细 below.
    ...((receipt.line_count ?? 1) > 1
      ? ([[t("receipts.field.materialName"), t("materialLines.count", { count: receipt.line_count ?? 1 })]] as Array<
          [string, React.ReactNode]
        >)
      : ([
          [t("receipts.field.materialName"), receipt.material_name],
          [t("receipts.field.quantity"), `${receipt.quantity} ${unitName(receipt.unit, receipt.unit_label)}`],
        ] as Array<[string, React.ReactNode]>)),
    [t("receipts.field.vehiclePlate"), receipt.vehicle_plate],
    // The money the material budget counts (A6), and where it came from.
    [
      t("receipts.field.documentAmount"),
      receipt.document_amount
        ? `${receipt.document_amount}${
            receipt.document_amount_source
              ? ` · ${t(`receipts.field.documentAmountSource.${receipt.document_amount_source}`)}`
              : ""
          }`
        : "",
    ],
    [t("receipts.doPanelStatus"), t(`receipts.doStatus.${receipt.ocr_status}`)],
  ];
  return (
    <section className="surface-panel rounded-xl p-4">
      <h3 className="panel-title mb-3">
        {t("receipts.doPanelTitle")}
      </h3>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
        {rows.map(([label, value]) => (
          <div key={String(label)} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words font-medium">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
