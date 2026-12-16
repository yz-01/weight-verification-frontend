"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, Camera, CircleSlash, Clock3, Info, MapPin, Truck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

import { DISPATCH_STATE_TONE } from "@/components/dispatches/dispatches";
import { OrderProgressPanel } from "@/components/dispatches/order-progress";
import { PhotoLink } from "@/components/shared/photo-link";
import { useAuth } from "@/components/providers/auth-provider";
import { PhotoFileInput } from "@/components/shared/photo-file-input";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { RegenerateTripLinkButton } from "@/components/tasks/trip-link";
import { lorryKg, OrderTicketList, OrderTrips } from "@/components/tasks/order-trips";
import {
  FormSkeleton,
  LoadErrorCard,
} from "@/components/shared/form-shell";
import {
  FieldWrapper,
  QueryFailedNote,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
import {
  RecordDetailFrame,
  RecordDetailShell,
  ShellPanel,
  type ShellFact,
} from "@/components/shared/record-detail-shell";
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
import type { DispatchPhotoKind } from "@/interfaces/contractor";
import type { WasteSettlementSummary } from "@/interfaces/waste-outgoing";
import { useDateFormat } from "@/lib/dates";
import { builderOrderHref } from "@/lib/builder-order-href";
import { dispatchEventWords } from "@/lib/dispatch-words";
import { cn } from "@/lib/utils";
import { photoMeta } from "@/lib/photo-meta";
import { countedLorries, orderSettlements, unsettledLorries } from "@/lib/order-settlements";
import { balanceText } from "@/lib/settlement-balance";
import { getWasteTracking } from "@/services/waste-outgoing.service";
import { closeWithoutSettlement } from "@/services/recycler.service";
import { PrintTicketButton } from "@/components/weighing/print-ticket-button";
import { TraceLink } from "@/components/shared/trace-link";
import {
  addDispatchPhoto,
  cancelDispatch,
  getDispatch,
  releaseDispatch,
} from "@/services/contractor.service";

const DISPATCH_PHOTO_KINDS: DispatchPhotoKind[] = [
  "LOADING",
  "VEHICLE",
  "PLATE",
  "OTHER",
];

/**
 * Attach a photograph to a dispatch that is already raised.
 *
 * The load is photographed at the gate, and the gate is not where the dispatch
 * was created. The endpoint has always taken them; no screen offered it, so a
 * plate shot taken two minutes late had nowhere to go (F-101).
 */
function AddDispatchPhoto({
  dispatchId,
  onAdded,
}: {
  dispatchId: string;
  onAdded: () => void;
}) {
  const t = useTranslations();
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<DispatchPhotoKind>("LOADING");

  const upload = useMutation({
    mutationFn: (image: File) =>
      addDispatchPhoto(dispatchId, { image, kind }),
    onSuccess: () => {
      setFile(null);
      onAdded();
    },
  });

  return (
    <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-3">
      <FieldWrapper label={t("dispatches.addPhoto.choose")} required>
        <PhotoFileInput
          label={t("dispatches.addPhoto.choose")}
          files={file ? [file] : []}
          onChange={(next) => setFile(next[0] ?? null)}
          inputClassName="h-8 max-w-xs text-xs"
        />
      </FieldWrapper>
      <select
        className="h-8 rounded-md border bg-background px-2 text-sm"
        aria-label={t("dispatches.addPhoto.kind")}
        value={kind}
        onChange={(event) => setKind(event.target.value as DispatchPhotoKind)}
      >
        {DISPATCH_PHOTO_KINDS.map((option) => (
          <option key={option} value={option}>
            {t(`dispatches.photoKind.${option}`)}
          </option>
        ))}
      </select>
      <Button
        size="sm"
        variant="outline"
        requires={[[file, t("dispatches.addPhoto.choose")]]}
        disabled={upload.isPending}
        onClick={() => file && upload.mutate(file)}
      >
        {t("dispatches.addPhoto.upload")}
      </Button>
    </div>
  );
}

/**
 * Label and value pairs inside one of the dispatch's own panels, drawn like
 * the shell's information grid so every panel of the popup reads the same.
 */
/** The query this page reads a dispatch with; a new photo refreshes it. */
export const dispatchDetailKey = (id: string) => ["dispatches", "detail", id] as const;

/**
 * A recycler's code in the reader's words - 扣杂's kind and state, the
 * settlement's state, the payment's method - or the code itself when the
 * catalogue has none. The contractor's dispatch page read 「MOISTURE ·
 * PENDING」 (JB206-8, Lucas 11-16 audit).
 */
export function codeWords(
  t: { (key: string): string; has(key: string): boolean },
  prefix: string,
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  const key = `${prefix}.${code}`;
  return t.has(key) ? t(key) : code;
}

function PanelFacts({ facts }: { facts: ShellFact[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {facts.map((fact) => (
        <div key={fact.label} className={cn("min-w-0", fact.wide && "sm:col-span-2")}>
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd className="mt-1 break-words text-sm font-medium leading-snug">
            {fact.value || "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One settlement on the order's page: the order's, or (JB432) one lorry's. */
function SettlementFigures({ settlement }: { settlement: WasteSettlementSummary }) {
  const t = useTranslations();
  const df = useDateFormat();
  // Whole kilograms with separators, as the 地磅单 writes them.
  const formatter = useFormatter();
  return (
    <>
      <PanelFacts
        facts={[
          { label: t("dispatches.field.settlementNo"), value: settlement.id ? <TraceLink href={`/settlements/${settlement.id}`}>{settlement.settlement_no}</TraceLink> : null },
          { label: t("dispatches.field.settlementState"), value: codeWords(t, "settlements.state", settlement.state) },
          { label: t("settlements.field.deductionWeight"), value: lorryKg(settlement.deduction_weight_kg, formatter) ?? "0 kg" },
          { label: t("dispatches.field.settledWeight"), value: lorryKg(settlement.settled_weight_kg, formatter) },
          { label: t("dispatches.field.settlementAmount"), value: settlement.total_amount ? `${settlement.currency} ${settlement.total_amount}` : null },
          { label: t("settlements.field.amountPaid"), value: `${settlement.currency} ${settlement.amount_paid}` },
          { label: t("settlements.field.outstanding"), value: settlement.outstanding === null ? null : `${settlement.currency} ${settlement.outstanding}` },
          // JB404 (客户 12-12 事项 7): 已付清 / 未付 RM X / 多付 RM X.
          { label: t("jb404.balance.label"), value: balanceText(t, settlement.total_amount, settlement.amount_paid, settlement.currency) },
        ]}
      />
      {(settlement.deductions ?? []).length > 0 && (
        <div className="mt-3 divide-y border-y">
          {settlement.deductions.map((deduction) => (
            <div key={deduction.id} className="py-2 text-sm">
              <p className="font-medium">{codeWords(t, "deductions.kind", deduction.kind)} · {lorryKg(deduction.weight_kg, formatter)} · {codeWords(t, "deductions.state", deduction.state)}</p>
              <p className="mt-0.5 text-muted-foreground">{deduction.reason}</p>
            </div>
          ))}
        </div>
      )}
      {(settlement.payments ?? []).length > 0 && (
        <div className="mt-3 divide-y border-y">
          {settlement.payments.map((payment) => (
            <div key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <span>{codeWords(t, "settlements.method", payment.method)}{payment.reference ? ` · ${payment.reference}` : ""}</span>
              <span className="font-medium tabular-nums">{settlement.currency} {payment.amount} · {df.date(payment.paid_on)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * One dispatch, in the record-detail frame every module shares (E8, Q31).
 *
 * From inside the app `/dispatches/<id>` opens as the popup over the list;
 * typed, bookmarked or opened from a notification it is the same frame on a
 * page of its own (`presentation="page"`). A dispatch is raised in the
 * office, not submitted from a phone, so it has no 记录人 block.
 */
export function ViewDispatch({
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
  const df = useDateFormat();
  // Whole kilograms with separators, as the 地磅单 writes them.
  const formatter = useFormatter();
  const { can, user } = useAuth();
  const queryClient = useQueryClient();
  const [releasing, setReleasing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [closingUnsettled, setClosingUnsettled] = useState(false);
  const { data, isLoading, isLoadingError } = useQuery({
    queryKey: dispatchDetailKey(id),
    queryFn: () => getDispatch(id),
  });
  const tracking = useQuery({
    queryKey: ["waste-outgoing", "tracking", data?.source_record_id],
    queryFn: () => getWasteTracking(data!.source_record_id!),
    enabled: Boolean(data?.source_record_id && user?.portal !== "MSE_SCRAP"),
    refetchInterval: 15_000,
  });

  // The same detail route is shared by the contractor and recycler portals.
  // Keep the back link on the portal's canonical list page instead of sending
  // recycler users to the contractor-only dispatch list.
  const isRecycler = user?.portal === "MSE_SCRAP";
  // JB405 (客户 12-12 事项 8): a builder's orders are seen in 环保材料出场申请.
  const isBuilder = user?.portal === "MSE_TRACE";
  const backHref = isRecycler ? "/waste-orders" : isBuilder ? "/waste-outgoing" : "/dispatches";
  const backLabel = isRecycler
    ? t("nav.waste_orders")
    : isBuilder
      ? t("nav.submodule.wasteOutgoing")
      : t("dispatches.title");

  const closeUnsettled = useMutation({
    mutationFn: () => closeWithoutSettlement(id, reason.trim()),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dispatches"] });
      void queryClient.invalidateQueries({ queryKey: ["incoming"] });
      void queryClient.invalidateQueries({ queryKey: dispatchDetailKey(id) });
      setClosingUnsettled(false);
      setReason("");
    },
  });
  const cancellation = useMutation({
    mutationFn: () => cancelDispatch(id, reason),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dispatches"] });
      setCancelling(false);
      setReason("");
    },
  });

  const frame = { presentation, onClose, backHref, backLabel };
  if (isLoading) {
    return (
      <RecordDetailFrame {...frame} title={backLabel}>
        <FormSkeleton sections={4} />
      </RecordDetailFrame>
    );
  }
  if (isLoadingError || !data) {
    return (
      <RecordDetailFrame {...frame} title={backLabel}>
        <LoadErrorCard backHref={backHref} backLabel={backLabel} />
      </RecordDetailFrame>
    );
  }

  const coordinates =
    data.latitude && data.longitude ? `${data.latitude}, ${data.longitude}` : null;
  // Some migrated orders predate WasteOutgoingRecord. Their shared dispatch
  // still owns the driver, route, evidence, weighing and settlement, so the
  // contractor must not lose those sections merely because there is no source
  // application to ask for milestones.
  const execution = tracking.data ?? {
    driver_name: data.driver_name,
    vehicle_plate: data.vehicle_plate,
    milestones: [],
    tasks: data.tasks,
    weighing: data.weighing,
    settlement: data.settlement,
    settlements: data.settlements,
  };
  // JB426 (客户 12-15 事项 5): more than one lorry was ever sent on this order.
  const severalLorries = (execution.tasks ?? []).filter((task) => task.trip_no).length > 1;
  // 执行照片: the driver's photo kind in the reader's words (「GATEPASS」 read raw).
  const photoKindWord = (kind: string) =>
    t.has(`dispatches.photoKind.${kind}`) ? t(`dispatches.photoKind.${kind}`) : kind;
  // JB432 (客户 12-17 事项 9): each lorry has its own 地磅单 and 结算单.
  const lorries = countedLorries(execution.tasks);
  const settlements = orderSettlements(execution);
  const unsettled = unsettledLorries(execution.tasks, settlements);
  const canRelease =
    !isRecycler && can("dispatch.update") && data.state === "DRAFT";
  const canCancel =
    !isRecycler &&
    can("dispatch.update") &&
    (data.state === "DRAFT" || data.state === "RELEASED");
  // The recycler's next step on an order, as words (JB207-10, Lucas 11-16
  // audit): it was only a small truck icon on the list row, and this page had
  // none. It opens 废料订单's own dialog, which reads `?dispatch=`.
  const canArrange =
    isRecycler &&
    can("task.assign") &&
    (data.state === "ACCEPTED" || data.state === "PENDING_ACCEPTANCE") &&
    // W1-03 (JB365 walk 12-07): no 【派车】 once a driver is out.
    !data.driver_sent;
  // JB346c 「无须结算，结束订单」: a collected / weighed load with no
  // settlement that never will be settled (the server checks the rest).
  // JB421 (客户 12-14b 事项 9): 「允许回收商在称重完成前重新生成司机链接及二维码」
  // - while a trip is running and the order is not weighed yet.
  const canRegenerateLink =
    isRecycler &&
    can("task.assign") &&
    (data.state === "ACCEPTED" || data.state === "RELEASED" || data.state === "COLLECTED") &&
    !execution.weighing?.net_weight_kg &&
    (data.tasks ?? []).some((task) => !["COMPLETED", "CANCELLED", "FAILED"].includes(task.state)) &&
    // JB426: with several lorries each one's link is made on its own line
    // under 车次, so the order-wide button would not know which lorry.
    (data.tasks ?? []).filter((task) => !["CANCELLED", "FAILED"].includes(task.state)).length <= 1;
  const canCloseUnsettled =
    isRecycler &&
    can("settlement.create") &&
    (data.state === "COLLECTED" || data.state === "WEIGHED") &&
    (lorries.length > 1 ? unsettled.length > 0 : !execution.settlement?.id);
  // JB426 re-walk: lorries of a multi-lorry order still without a confirmed
  // ticket - 无须结算 is refused by the server until they have one.
  const unfinishedLorries = lorries.length > 1
    ? lorries
        .filter((task) => task.weighing?.ticket_status !== "CONFIRMED")
        .map((task) => task.trip_no)
        .filter((no): no is number => typeof no === "number")
        .sort((a, b) => a - b)
    : [];
  const closeUnsettledBlocked =
    unfinishedLorries.length > 0
      ? t("jb426.ticket.closeHeld", {
          trips: unfinishedLorries.map((no) => t("jb426.tripNo", { no })).join(t("jb426.listSeparator")),
        })
      : undefined;

  return (
    <RecordDetailFrame
      {...frame}
      title={data.dispatch_no}
      // 预览 · 打印 · 导出 · 发送 on this one order (H16, HD13).
      exportRecord={{
        kind: "WASTE_DISPATCH",
        recordId: data.id,
        reference: data.dispatch_no,
        href: isBuilder ? builderOrderHref(data.id) : `/dispatches/${data.id}`,
      }}
      status={
        <>
          <StatusBadge
            label={
              data.settlement_waived_at
                ? t("jb346c.noSettlement.state")
                : t(`dispatches.state.${data.state}`)
            }
            tone={DISPATCH_STATE_TONE[data.state]}
          />
          <TypeBadge label={t(`dispatches.wasteType.${data.waste_type}`)} />
        </>
      }
    >
      <RecordDetailShell
        reference={data.dispatch_no}
        notices={
          !data.is_editable && data.state !== "CANCELLED" ? (
            <p className="flex items-start gap-2 rounded-xl border border-panel-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {/* Why it can no longer be changed, in this state's own words
                  (JB207W, walk 11-17): 「此车已离场」 stood on an accepted
                  order whose lorry had not even been sent. Only DRAFT is
                  editable (`WasteDispatch.is_editable`). */}
              {t(`dispatches.lockedBy.${data.state}`)}
            </p>
          ) : null
        }
        facts={[
          // Destination
          {
            label: t("dispatches.field.project"),
            value: `${data.project_code} — ${data.project_name}`,
          },
          { label: t("dispatches.field.recycler"), value: data.recycler_name },
          // Load
          {
            label: t("dispatches.field.wasteType"),
            value: t(`dispatches.wasteType.${data.waste_type}`),
          },
          {
            label: t("dispatches.field.estimatedWeight"),
            value: data.estimated_weight_kg,
          },
          // Vehicle
          { label: t("dispatches.field.vehiclePlate"), value: data.vehicle_plate },
          { label: t("dispatches.field.driverName"), value: data.driver_name },
          { label: t("dispatches.field.driverPhone"), value: data.driver_phone },
          { label: t("dispatches.field.driverIc"), value: data.driver_ic },
          // Release
          {
            label: t("dispatches.field.releasedAt"),
            value: data.released_at ? df.dateTime(data.released_at) : null,
          },
          { label: t("dispatches.field.releasedBy"), value: data.released_by_name },
          {
            label: t("dispatches.field.description"),
            value: data.description,
            wide: true,
          },
          {
            label: t("dispatches.field.location"),
            value: coordinates ? (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-success" />
                <span className="tabular">{coordinates}</span>
              </span>
            ) : null,
            wide: true,
          },
        ]}
        /*
          The dispatch's own photographs, which had nowhere to be seen and no
          way to be added: only the application's photos and the driver's
          were on this page (F-101).
        */
        photos={data.photos.map((photo) => ({
          id: photo.id,
          url: photo.watermarked || photo.image,
          label: t(`dispatches.photoKind.${photo.kind}`),
          ...photoMeta(photo),
        }))}
        photoActions={
          can("dispatch.create") ? (
            <AddDispatchPhoto
              dispatchId={data.id}
              onAdded={() =>
                void queryClient.invalidateQueries({
                  // The key this page reads (JB206-5, Lucas 11-16 audit):
                  // `["dispatch", id]` matched nothing, so a new photo
                  // showed only after F5.
                  queryKey: dispatchDetailKey(data.id),
                })
              }
            />
          ) : null
        }
        actions={
          canRelease || canCancel || canArrange || canCloseUnsettled || canRegenerateLink ? (
            <div className="flex flex-wrap items-center gap-2">
              {canRegenerateLink && <RegenerateTripLinkButton dispatchId={data.id} />}
              {canCloseUnsettled && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={Boolean(closeUnsettledBlocked)}
                  disabledReason={closeUnsettledBlocked}
                  onClick={() => setClosingUnsettled(true)}
                >
                  <CircleSlash />
                  {t("jb346c.noSettlement.action")}
                </Button>
              )}
              {/* JB426: the reason in words beside the grey button, not only on hover. */}
              {canCloseUnsettled && closeUnsettledBlocked && (
                <span className="text-xs text-muted-foreground" data-testid="close-unsettled-held">
                  {closeUnsettledBlocked}
                </span>
              )}
              {/* The record panel's buttons, not pills (JB166, Lucas 11-11:
                  「这些按钮不consistent」). */}
              {canArrange && (
                <Button asChild size="sm">
                  <Link href={`/waste-orders?dispatch=${data.id}`}>
                    <Truck />
                    {t("dispatches.recyclerNext")}
                  </Link>
                </Button>
              )}
              {canRelease && (
                <Button
                  size="sm"
                  onClick={() => setReleasing(true)}
                >
                  <Truck />
                  {t("dispatches.release.confirm")}
                </Button>
              )}
              {canCancel && (
                <Button
                  variant="outline-destructive"
                  size="sm"
                  onClick={() => setCancelling(true)}
                >
                  <Ban />
                  {t("dispatches.cancel.confirm")}
                </Button>
              )}
            </div>
          ) : null
        }
        panel={
          <div className="space-y-4">
            {/* JB414 (客户 12-14 图10): 派车进度 + 实时位置, both sides. */}
            {data.state !== "DRAFT" && <OrderProgressPanel dispatchId={data.id} />}
            {data.source_record && (
              <ShellPanel title={t("dispatches.section.application")}>
                <PanelFacts
                  facts={[
                    { label: t("dispatches.field.applicationNo"), value: data.source_record.reference_no },
                    { label: t("dispatches.field.applicant"), value: data.source_record.submitted_by_name },
                    { label: t("dispatches.field.approvedBy"), value: data.source_record.reviewed_by_name },
                    { label: t("dispatches.field.approvedAt"), value: data.source_record.reviewed_at ? df.dateTime(data.source_record.reviewed_at) : null },
                    { label: t("dispatches.field.applicationNote"), value: data.source_record.note, wide: true },
                    { label: t("dispatches.field.approvalNote"), value: data.source_record.review_note, wide: true },
                  ]}
                />
                {data.source_record.photos.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-medium text-muted-foreground">{t("dispatches.section.applicationPhotos")}</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {data.source_record.photos.map((photo, index, all) => (
                        <PhotoLink
                          key={photo.id}
                          href={photo.watermarked || photo.image}
                          image
                          label={photo.caption || data.source_record!.reference_no}
                          reference={data.source_record!.reference_no}
                          photos={all.map((one) => ({ id: one.id, url: one.watermarked || one.image, label: one.caption || data.source_record!.reference_no }))}
                          index={index}
                          className="overflow-hidden rounded-md border bg-muted/20"
                        >
                          <Image src={photo.watermarked || photo.image} alt={photo.caption || data.source_record!.reference_no} width={360} height={270} unoptimized className="aspect-[4/3] w-full object-cover object-bottom" />
                        </PhotoLink>
                      ))}
                    </div>
                  </div>
                )}
              </ShellPanel>
            )}
            {(data.source_record_id || data.tasks.length > 0) && (
              <ShellPanel title={t("dispatches.section.execution")}>
                <div className="space-y-4">
                  <QueryFailedNote query={tracking} what={t("dispatches.what.tracking")} />
                  {tracking.isLoading && user?.portal !== "MSE_SCRAP" ? (
                    <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
                  ) : execution ? (
                    <>
                      <PanelFacts
                        facts={[
                          { label: t("dispatches.field.collectionPlan"), value: data.confirmed_collection_at ? df.dateTime(data.confirmed_collection_at) : data.proposed_collection_at ? df.dateTime(data.proposed_collection_at) : null },
                          { label: t("dispatches.field.driverName"), value: execution.driver_name },
                          { label: t("dispatches.field.vehiclePlate"), value: execution.vehicle_plate },
                          ...(execution.milestones.length > 0
                            ? [{ label: t("dispatches.field.executionProgress"), value: `${execution.milestones.filter((row) => row.done).length}/${execution.milestones.length}` }]
                            : []),
                        ]}
                      />
                      {(execution.tasks ?? [])
                        // JB426 re-walk: with several lorries only the lorries still on the order, each named 第N车.
                        .filter((task) => !severalLorries || !["CANCELLED", "FAILED"].includes(task.state))
                        .map((task) =>
                        task.latest_position ? (
                          <div key={`${task.id}-position`} className="min-w-0">
                            <p className="text-xs text-muted-foreground">
                              {severalLorries && task.trip_no
                                ? `${t("jb426.tripNo", { no: task.trip_no })} · `
                                : ""}
                              {t("dispatches.field.location")}
                            </p>
                            <a
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${task.latest_position.latitude},${task.latest_position.longitude}`)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-1 inline-flex flex-wrap items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              <span className="tabular">
                                {task.latest_position.latitude}, {task.latest_position.longitude}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {df.dateTime(task.latest_position.occurred_at)}
                              </span>
                            </a>
                          </div>
                        ) : null,
                      )}
                      {(execution.tasks ?? []).some((task) => task.photos.length > 0) && (
                        <div>
                          <p className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground"><Camera className="size-4" />{t("dispatches.section.executionPhotos")}</p>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {(execution.tasks ?? []).flatMap((task) => task.photos).map((photo, index, all) => (
                              <PhotoLink
                                key={photo.id}
                                href={photo.watermarked || photo.image}
                                image
                                label={photo.caption || photoKindWord(photo.kind)}
                                photos={all.map((one) => ({ id: one.id, url: one.watermarked || one.image, label: one.caption || photoKindWord(one.kind) }))}
                                index={index}
                                className="overflow-hidden rounded-md border bg-muted/20"
                              >
                                <Image src={photo.watermarked || photo.image} alt={photo.caption || photoKindWord(photo.kind)} width={360} height={270} unoptimized className="aspect-[4/3] w-full object-cover object-bottom" />
                                <p className="truncate px-2 py-1 text-xs">{photo.caption || photoKindWord(photo.kind)}</p>
                              </PhotoLink>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </ShellPanel>
            )}
            {/* JB426 (客户 12-15 事项 5): 第1车、第2车… with their own tickets,
                and 【加派一车】 for the yard. */}
            {(execution.tasks ?? []).length > 0 && (
              <OrderTrips
                order={data}
                tasks={execution.tasks ?? []}
                isRecycler={isRecycler}
              />
            )}
            {execution?.weighing && (
              <ShellPanel title={t("dispatches.section.weighing")}>
                {/* JB426 walk fix (「每一车独立关联…地磅单」): with several lorries each lorry's ticket is listed. */}
                {lorries.length > 1 ? (
                  <OrderTicketList tasks={execution.tasks ?? []} />
                ) : (
                  <>
                    <PanelFacts
                      facts={[
                        // JB346c: the load's weighing opens from here, and back (weighing → 出场单).
                        { label: t("dispatches.field.weighingNo"), value: <TraceLink href={`/weighing/${execution.weighing.session_id}`}>{execution.weighing.session_no}</TraceLink> },
                        { label: t("dispatches.field.firstWeight"), value: lorryKg(execution.weighing.first_weight_kg, formatter) },
                        { label: t("dispatches.field.secondWeight"), value: lorryKg(execution.weighing.second_weight_kg, formatter) },
                        { label: t("dispatches.field.netWeight"), value: lorryKg(execution.weighing.net_weight_kg, formatter) },
                      ]}
                    />
                    {/* JB409: the official ticket prints once the recycler confirmed it. */}
                    {execution.weighing.ticket_status === "CONFIRMED" && (
                      <div className="mt-3"><PrintTicketButton sessionId={execution.weighing.session_id} sessionNo={execution.weighing.session_no} /></div>
                    )}
                  </>
                )}
              </ShellPanel>
            )}
            {settlements.length > 0 && (
              <ShellPanel title={t("dispatches.section.settlement")}>
                {lorries.length > 1 ? (
                  <div className="space-y-5" data-order-settlements="">
                    {settlements.map((settlement) => (
                      <div key={settlement.id ?? `trip-${settlement.trip_no}`} data-lorry-settlement="">
                        {settlement.trip_no ? (
                          <p className="mb-2 text-sm font-semibold">
                            {t("jb426.tripNo", { no: settlement.trip_no })}
                            {settlement.vehicle_plate ? ` · ${settlement.vehicle_plate}` : ""}
                          </p>
                        ) : null}
                        {!settlement.id && (
                          <p className="mb-2 text-sm text-muted-foreground">{t("jb432.settlement.notIssued")}</p>
                        )}
                        <SettlementFigures settlement={settlement} />
                      </div>
                    ))}
                    {unsettled
                      .filter((task) => !settlements.some((row) => row.trip_no === task.trip_no))
                      .map((task) => (
                        <p key={task.id} className="text-sm text-muted-foreground">
                          {task.trip_no ? `${t("jb426.tripNo", { no: task.trip_no })} · ` : ""}
                          {task.vehicle_plate}：{t("jb432.settlement.notIssued")}
                        </p>
                      ))}
                  </div>
                ) : (
                  <SettlementFigures settlement={settlements[0]} />
                )}
              </ShellPanel>
            )}
          </div>
        }
        aside={
          data.events.length > 0 ? (
            <ShellPanel
              title={t("dispatches.section.timeline")}
              aside={<Clock3 className="h-4 w-4 text-primary" />}
            >
              <ol>
                {data.events.map((event, index) => (
                  <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
                    {index < data.events.length - 1 && (
                      <span className="absolute left-[7px] top-4 h-full w-px bg-border" />
                    )}
                    <span className="relative mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-primary bg-background" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {/* W1-04: the words live under contractorOps.event. */}
                        {/* JB426 walk fix: on an order with several lorries an event of one lorry says which 第N车. */}
                        {severalLorries && typeof event.payload?.trip_no === "number"
                          ? `${t("jb426.tripNo", { no: event.payload.trip_no })} · `
                          : ""}
                        {dispatchEventWords(t, event.event_type, event.event_label)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {df.dateTime(event.occurred_at)}
                        {event.actor_name ? ` · ${event.actor_name}` : ""}
                        {event.actor_company_name
                          ? ` · ${event.actor_company_name}`
                          : ""}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </ShellPanel>
          ) : null
        }
      />

      {closingUnsettled && (
        <ConfirmDialog
          open
          onOpenChange={() => {
            setClosingUnsettled(false);
            setReason("");
          }}
          title={t("jb346c.noSettlement.title")}
          description={t("jb346c.noSettlement.description")}
          confirmLabel={t("jb346c.noSettlement.action")}
          confirmIcon={CircleSlash}
          isPending={closeUnsettled.isPending}
          reason={reason}
          onReasonChange={setReason}
          reasonRequired
          onConfirm={() => closeUnsettled.mutate()}
        />
      )}
      {data.settlement_waived_at ? (
        <p className="text-sm text-muted-foreground" data-settlement-waived>
          {t("jb346c.noSettlement.closedNote", {
            when: df.dateTime(data.settlement_waived_at),
            reason: data.settlement_waived_reason ?? "",
          })}
        </p>
      ) : null}
      {!isRecycler && releasing && (
        <ReleaseDialog id={id} onClose={() => setReleasing(false)} />
      )}

      {!isRecycler && cancelling && (
        <ConfirmDialog
          open
          onOpenChange={() => {
            setCancelling(false);
            setReason("");
          }}
          title={t("dispatches.cancel.title")}
          description={t("dispatches.cancel.description")}
          confirmLabel={t("dispatches.cancel.confirm")}
          confirmIcon={Ban}
          isPending={cancellation.isPending}
          reason={reason}
          onReasonChange={setReason}
          reasonRequired
          onConfirm={() => cancellation.mutate()}
        />
      )}
    </RecordDetailFrame>
  );
}

/**
 * Release the load.
 *
 * Collects only who let it out. The time is the server's — a release time is
 * the start of a journey the weighbridge will be compared against, so it
 * cannot be something the sender picks.
 */
function ReleaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");

  const release = useMutation({
    mutationFn: () => releaseDispatch(id, { released_by_name: name }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["dispatches"] });
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="sm:max-w-[440px] [&>button]:hidden">
        <DialogHeader>
          <DialogTitle>{t("dispatches.release.title")}</DialogTitle>
          <DialogDescription>
            {t("dispatches.release.description")}
          </DialogDescription>
        </DialogHeader>

        <FieldWrapper label={t("dispatches.release.byName")} required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </FieldWrapper>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onClose}
          >
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            requires={[[name, t("dispatches.release.byName")]]}
            disabled={release.isPending}
            onClick={() => release.mutate()}
          >
            <Truck className="h-4 w-4" />
            {t("dispatches.release.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
