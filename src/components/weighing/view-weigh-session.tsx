"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  Flag,
  Loader2,
  RotateCcw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { TraceLink } from "@/components/shared/trace-link";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import {
  FormSection,
  FormSkeleton,
  LoadErrorCard,
} from "@/components/shared/form-shell";
import { useDismissDialog } from "@/components/shared/dialog-navigation";
import { RecordExportButton } from "@/components/shared/record-export-button";
import {
  closedValue,
  isPlatformClosed,
  PlatformClosedPhotos,
} from "@/components/platform-access/closed";
import { useAuth } from "@/components/providers/auth-provider";
import { PrintTicketButton } from "@/components/weighing/print-ticket-button";
import { WeighTicketPage } from "@/components/weighing/weigh-ticket";
import {
  DetailHeader,
  LoadFailed,
  QueryFailedNote,
  ReadField,
  StatusBadge,
  TypeBadge,
} from "@/components/shared/page-primitives";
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
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { WeightTrace } from "@/components/weighing/weight-trace";
import { ApiError } from "@/interfaces/api";
import type {
  SessionVerdict,
  WeighSessionAttachment,
  WeighSessionDetail,
} from "@/interfaces/weighing";
import { useDateFormat } from "@/lib/dates";
import { getDeviceMedia } from "@/services/integration.service";
import {
  getSessionTrace,
  getWeighSession,
  confirmWeighTicket,
  requestTicketReweigh,
  uploadWeighAttachment,
  voidWeighTicket,
  verifySessionChain,
} from "@/services/weighing.service";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { RecordSendLog } from "@/components/shared/record-send-log";
import { TestChip } from "@/components/weighing/test-chip";
import { isHeld, ticketStatusKey } from "@/lib/weigh-ticket-words";

const VERDICT_TONE: Record<SessionVerdict, "positive" | "danger" | "warning"> = {
  VALID: "positive",
  HELD: "warning",
  INVALID: "danger",
  PENDING: "warning",
};

/**
 * `/weighing/<id>`: a company - the recycler and the builder - opens the 地磅单
 * (JB409, 客户 12-12b 事项 6 / 7: one page, no rule settings or device ids);
 * MSE keeps the technical page below, unchanged.
 */
export function ViewWeighSession({ id }: { id: string }) {
  const { user } = useAuth();
  if (!user) return <FormSkeleton sections={3} />;
  if (!user.is_platform_staff) return <WeighTicketPage id={id} />;
  return <WeighSessionTechnical id={id} />;
}

/**
 * One weighing, in full.
 *
 * Ordered the way a dispute gets settled: the verdict, then the trace that
 * justifies it, then the thresholds that produced it, then the proof that
 * none of it has been altered since.
 */
function WeighSessionTechnical({ id }: { id: string }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const queryClient = useQueryClient();
  const { can, user } = useAuth();
  // 「返回」 goes back to the list this session was opened from - 实时称重,
  // 异常, 查询… - when there is one (JB205-10, Lucas 11-16 audit). /weighing
  // lands MSE staff on 地磅登记, which is where it always sent them; it is
  // still where a session opened on its own (a link, a new tab) goes back to.
  const goBack = useDismissDialog("/weighing", "page");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reweighOpen, setReweighOpen] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [attachmentKind, setAttachmentKind] = useState<WeighSessionAttachment["kind"]>("WEIGHBRIDGE");
  const attachmentInput = useRef<HTMLInputElement>(null);

  const session = useQuery({
    queryKey: ["weigh-sessions", "detail", id],
    queryFn: () => getWeighSession(id),
  });

  const trace = useQuery({
    queryKey: ["weigh-sessions", "trace", id],
    queryFn: () => getSessionTrace(id),
    enabled: session.isSuccess,
  });

  const verification = useMutation({
    mutationFn: () => verifySessionChain(id),
  });

  const refreshSession = (ticket?: WeighSessionDetail) => {
    // W1-10 (JB365 walk 12-07): after 【确认地磅单】 the open window kept
    // 「待操作员确认」 and all three buttons, and a person pressed again. The
    // server answers with the ticket as it now is: show that at once, then
    // reload everything around it.
    if (ticket) queryClient.setQueryData(["weigh-sessions", "detail", id], ticket);
    void queryClient.invalidateQueries({
      queryKey: ["weigh-sessions", "detail", id],
    });
    void queryClient.invalidateQueries({ queryKey: ["weigh-sessions"] });
  };

  const confirmMutation = useMutation({
    mutationFn: () => confirmWeighTicket(id, note),
    onSuccess: (ticket) => {
      setConfirmOpen(false);
      setNote("");
      refreshSession(ticket);
    },
  });
  const voidMutation = useMutation({
    mutationFn: () => voidWeighTicket(id, reason),
    onSuccess: (ticket) => {
      setVoidOpen(false);
      setReason("");
      refreshSession(ticket);
    },
  });
  const reweighMutation = useMutation({
    mutationFn: () => requestTicketReweigh(id, reason),
    onSuccess: () => {
      setReweighOpen(false);
      setReason("");
      refreshSession();
    },
  });
  const attachmentMutation = useMutation({
    mutationFn: (file: File) => uploadWeighAttachment(id, attachmentKind, file),
    onSuccess: () => {
      refreshSession();
      if (attachmentInput.current) attachmentInput.current.value = "";
    },
  });

  if (session.isLoading) return <FormSkeleton sections={3} />;
  if (session.isLoadingError || !session.data) {
    return <LoadErrorCard backHref="/weighing" backLabel={t("weighing.title")} />;
  }

  const record = session.data;
  const params =
    trace.data?.params ?? record.ruleset_snapshot.params ?? {};
  // JB220 (客户 11-18 「MSE 管理人员……是否必须经过客户授权」): MSE opens a
  // customer's ticket only as far as the customer allows. The weights, the
  // trace and the chain are the platform's; the photos, attachments and PDF
  // are the recycler's, asked for in its name (`X-MSE-Company`) and only
  // previewed. A recycler that has not opened 「允许 MSE 查看」 comes back with
  // its attachments withheld (`null`): one sentence stands where they were.
  const mse = Boolean(user?.is_platform_staff);
  const platformCompany = mse ? record.company : undefined;
  const recyclerClosed = mse && isPlatformClosed(record) && record.attachments == null;
  const previewOnly = mse ? t("errors.api.platform_access_view_only") : undefined;
  const closedReason = recyclerClosed ? t("mseAccess.reason.view") : undefined;

  return (
    <div className="space-y-4">
      <DetailHeader
        backHref="/weighing"
        backLabel={t("weighing.title")}
        onBack={goBack}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {record.ticket_status === "CONFIRMED" ? (
              <PrintTicketButton
                sessionId={record.id}
                sessionNo={record.session_no}
                platformCompany={platformCompany}
                blockedReason={previewOnly}
                disabledReason={closedReason}
              />
            ) : (
              // Before the official ticket (H16): the record, marked 未确认,
              // with no net weight or settlement figure.
              <RecordExportButton
                kind="WEIGH_SESSION"
                recordId={record.id}
                reference={record.session_no}
                href={`/weighing/${record.id}`}
                platformCompany={platformCompany}
                blockedReason={closedReason ?? previewOnly}
              />
            )}
            {/* Only when there is a load to claim against, and only for the
                person the requirement puts in front of this: not every lorry
                carries contamination, so this is an offer, never a step. */}
            {record.dispatch && can("deduction.create") && (
              <Button size="sm" variant="outline" asChild>
                <Link href={`/deductions/create?dispatch=${record.dispatch}`}>
                  <Scissors className="h-4 w-4" />
                  {t("deductions.createTitle")}
                </Link>
              </Button>
            )}
            {can("weighing.operate") && record.ticket_status === "PENDING_CONFIRMATION" && (
              <>
                <Button size="sm" onClick={() => setConfirmOpen(true)}>
                  <CheckCircle2 className="h-4 w-4" />
                  {t("weighing.action.confirm")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setReweighOpen(true)}>
                  <RotateCcw className="h-4 w-4" />
                  {t("weighing.action.reweigh")}
                </Button>
                <Button size="sm" variant="outline-destructive" onClick={() => setVoidOpen(true)}>
                  <Ban className="h-4 w-4" />
                  {t("weighing.action.void")}
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="surface-panel rounded-xl">
        <div className="flex flex-wrap items-center gap-3 px-6 py-5">
          <h2 className="tabular text-base font-semibold text-foreground">
            {record.session_no}
          </h2>
          <TestChip isTest={record.is_test} long />
          <TypeBadge label={t(`weighing.direction.${record.direction}`)} />
          <StatusBadge
            label={t(`weighing.verdict.${record.verdict}`)}
            tone={VERDICT_TONE[record.verdict]}
          />
          <StatusBadge
            label={t(ticketStatusKey(record))}
            tone={
              record.ticket_status === "CONFIRMED"
                ? "positive"
                : record.ticket_status === "VOIDED"
                  ? "danger"
                  : record.ticket_status === "PENDING_CONFIRMATION" || isHeld(record)
                    ? "warning"
                    : "neutral"
            }
          />
          {record.requires_review && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-medium text-destructive ring-1 ring-inset ring-destructive/25"
              title={t("weighing.requiresReviewHint")}
            >
              <Flag className="h-3 w-3" />
              {t("weighing.requiresReview")}
            </span>
          )}
          {record.stable_weight_kg && (
            <span className="tabular ml-auto text-lg font-semibold text-foreground">
              {formatter.number(Number(record.stable_weight_kg), {
                maximumFractionDigits: 0,
              })}{" "}
              kg
            </span>
          )}
        </div>

        <div className="divide-y border-t">
          <section className="px-6 py-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("weighing.section.trace")}
            </h3>
            <p className="mb-4 text-sm text-muted-foreground">
              {t("weighing.trace.caption")}
            </p>

            {trace.isError ? (
              <LoadFailed onRetry={() => void trace.refetch()} />
            ) : trace.isLoading ? (
              <Skeleton className="h-80 w-full" />
            ) : (
              <WeightTrace
                readings={trace.data?.readings ?? []}
                anomalies={record.anomalies}
                params={params}
                stableWeightKg={record.stable_weight_kg}
                measurementFromTs={trace.data?.measurement_from_ts ?? null}
                measurementToTs={trace.data?.measurement_to_ts ?? null}
              />
            )}
          </section>

          <FormSection title={t("weighing.section.outcome")}>
            <ReadField
              label={t("weighing.field.ticketStatus")}
              value={t(ticketStatusKey(record))}
            />
            <ReadField
              label={t("weighing.field.grossWeight")}
              value={record.gross_weight_kg ? `${record.gross_weight_kg} kg` : null}
            />
            <ReadField
              label={t("weighing.field.tareWeight")}
              value={record.tare_weight_kg ? `${record.tare_weight_kg} kg` : null}
            />
            <ReadField
              label={t("weighing.field.netWeight")}
              value={record.net_weight_kg ? `${record.net_weight_kg} kg` : null}
            />
            <ReadField
              label={t("weighing.field.scale")}
              value={record.scale_name}
            />
            <ReadField label={t("weighing.field.site")} value={record.site_name} />
            {/* JB346c: the load this weighing belongs to opens from here (its
                settlement is on the load's page). */}
            {record.dispatch && (
              <ReadField
                label={t("dispatches.field.dispatchNo")}
                value={
                  <TraceLink href={`/dispatches/${record.dispatch}`}>
                    {record.dispatch_no ?? record.dispatch}
                  </TraceLink>
                }
              />
            )}
            <ReadField
              label={t("weighing.field.vehiclePlate")}
              value={closedValue(record, record.vehicle_plate)}
            />
            <ReadField
              label={t("weighing.field.attemptNo")}
              value={String(record.attempt_no)}
            />
            <ReadField
              label={t("weighing.field.startedAt")}
              value={
                record.started_at
                  ? df.precise(record.started_at)
                  : null
              }
            />
            <ReadField
              label={t("weighing.field.stableAt")}
              value={
                record.stable_at
                  ? df.precise(record.stable_at)
                  : null
              }
            />
            <ReadField
              label={t("weighing.field.peakWeight")}
              value={
                record.peak_weight_kg
                  ? `${formatter.number(Number(record.peak_weight_kg), { maximumFractionDigits: 0 })} kg`
                  : null
              }
            />
            <ReadField
              label={t("weighing.field.readingCount")}
              value={formatter.number(record.reading_count)}
            />
            {record.confirmed_at && (
              <ReadField
                label={t("weighing.field.confirmedAt")}
                value={df.precise(record.confirmed_at)}
              />
            )}
            {record.auto_confirmed ? (
              // JB431: nobody pressed 确认 - the system did after two weighings.
              <ReadField label={t("weighing.field.confirmedBy")} value={t("jb431.ticket.auto")} />
            ) : (record.confirmed_by_name || (record.confirmed_at && isPlatformClosed(record))) && (
              <ReadField
                label={t("weighing.field.confirmedBy")}
                value={closedValue(record, record.confirmed_by_name)}
              />
            )}
            {record.confirmation_note && (
              <ReadField
                label={t("weighing.field.confirmationNote")}
                value={record.confirmation_note}
              />
            )}
            {(record.void_reason || (record.voided_at && isPlatformClosed(record))) && (
              <ReadField
                label={t("weighing.field.voidReason")}
                value={closedValue(record, record.void_reason)}
              />
            )}
            {record.released_at && (
              <ReadField
                label={t("heldWeighing.released")}
                value={closedValue(record, `${record.released_by_name ?? ""} · ${df.dateTime(record.released_at)} · ${record.release_reason ?? ""}`)}
              />
            )}
            {record.reweigh_of_session_no && (
              <ReadField
                label={t("weighing.field.reweighOf")}
                value={record.reweigh_of_session_no}
              />
            )}
          </FormSection>

          <section className="px-6 py-5">
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("weighing.section.rules")}
            </h3>
            {/* The single most important sentence on this page: these are the
                thresholds that judged this weighing, frozen onto it. Without
                that, an operator could widen a threshold and the record would
                silently re-read as compliant. */}
            <p className="mb-4 text-sm text-muted-foreground">
              {t("weighing.rules.frozenHint")}
            </p>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <TypeBadge
                label={t("weighing.rules.version", {
                  version: record.ruleset_snapshot.version ?? 1,
                })}
              />
              {record.ruleset_snapshot.scope && (
                <span className="text-xs text-muted-foreground">
                  {t(
                    `weighingRules.scope.${record.ruleset_snapshot.scope}` as never,
                  )}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {Object.entries(params).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-baseline justify-between gap-3 border-b border-dashed py-1.5 text-sm"
                >
                  <span className="min-w-0 truncate text-muted-foreground">
                    {t(`weighingRules.param.${key}` as never)}
                  </span>
                  <span className="tabular shrink-0 font-medium">
                    {formatter.number(value)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="px-6 py-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("weighing.attachment.title")}
                </h3>
                {!recyclerClosed && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {record.attachments?.length
                      ? t("weighing.field.attachmentCount") + `: ${record.attachments.length}`
                      : t("weighing.attachment.empty")}
                  </p>
                )}
              </div>
              {/* 「添加证据」 is the recycler's own: MSE never adds to a customer's
                  ticket, door open or not (the server refuses it), so it is not
                  offered there (walk 11-18 P3). */}
              {can("weighing.operate") && !mse && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={attachmentKind}
                    onValueChange={(value) =>
                      setAttachmentKind(value as WeighSessionAttachment["kind"])
                    }
                  >
                    <SelectTrigger className="min-w-[10rem]">
                      <SelectValue aria-label={t("weighing.attachment.kind")} />
                    </SelectTrigger>
                    <SelectContent>
                      {(["LOADING", "WEIGHBRIDGE", "CCTV", "OTHER"] as const).map(
                        (kind) => (
                          <SelectItem key={kind} value={kind}>
                            {t(`weighing.attachment.${kind}`)}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                  <Input
                    ref={attachmentInput}
                    type="file"
                    accept="image/*,.pdf,.mp4"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) attachmentMutation.mutate(file);
                    }}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={attachmentMutation.isPending}
                    onClick={() => attachmentInput.current?.click()}
                  >
                    {attachmentMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {t("weighing.action.uploadEvidence")}
                  </Button>
                </div>
              )}
            </div>
            {!!record.attachments?.length && (
              <div className="grid gap-2 sm:grid-cols-2">
                {record.attachments.map((attachment) => (
                  <a
                    key={attachment.id}
                    href={attachment.file}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm hover:bg-muted/50"
                  >
                    {/* The file as a picture (J34-11); its name beside it in the detail. */}
                    <FileThumbs
                      files={[
                        {
                          id: attachment.id,
                          name: attachment.original_filename,
                          thumbnail_url: attachment.content_type.startsWith("image/") ? attachment.file : null,
                        },
                      ]}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      {t(`weighing.attachment.${attachment.kind}`)} · {attachment.original_filename}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {df.precise(attachment.captured_at)}
                    </span>
                  </a>
                ))}
              </div>
            )}

            {recyclerClosed && <PlatformClosedPhotos />}
            <DeviceMediaList sessionId={id} platformCompany={platformCompany} closedShown={recyclerClosed} />
          </section>

          <section className="px-6 py-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("weighing.section.integrity")}
              </h3>
              <Button
                variant="outline"
                size="sm"
                disabled={verification.isPending}
                onClick={() => verification.mutate()}
              >
                {verification.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {t("weighing.integrity.verify")}
              </Button>
            </div>

            {verification.data && (
              <div
                className={
                  verification.data.intact
                    ? "mb-4 flex items-start gap-2.5 rounded-md border border-success/25 bg-success/8 px-3 py-2.5"
                    : "mb-4 flex items-start gap-2.5 rounded-md border border-destructive/25 bg-destructive/8 px-3 py-2.5"
                }
              >
                {verification.data.intact ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                ) : (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                )}
                <div className="min-w-0 text-sm">
                  <p
                    className={
                      verification.data.intact
                        ? "text-foreground"
                        : "font-medium text-destructive"
                    }
                  >
                    {verification.data.intact
                      ? t("weighing.integrity.intact")
                      : t("weighing.integrity.broken", {
                          count: verification.data.breaks.length,
                        })}
                  </p>
                  {verification.data.breaks.map((entry) => (
                    <p
                      key={`${entry.reading_id}-${entry.reason}`}
                      className="tabular mt-1 text-xs text-destructive"
                    >
                      {t(`weighing.integrity.reason.${entry.reason}`)} ·{" "}
                      {entry.device_ts}
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <ReadField
                label={t("weighing.integrity.firstHash")}
                value={
                  record.first_reading_hash ? (
                    <span className="truncate font-mono text-xs">
                      {record.first_reading_hash}
                    </span>
                  ) : null
                }
              />
              <ReadField
                label={t("weighing.integrity.lastHash")}
                value={
                  record.last_reading_hash ? (
                    <span className="truncate font-mono text-xs">
                      {record.last_reading_hash}
                    </span>
                  ) : null
                }
              />
            </div>
          </section>
        </div>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={t("weighing.confirmDialog.title")}
        description={t("weighing.confirmDialog.description")}
        confirmLabel={t("weighing.action.confirm")}
        confirmIcon={CheckCircle2}
        variant="default"
        isPending={confirmMutation.isPending}
        reason={note}
        onReasonChange={setNote}
        reasonLabel={t("weighing.confirmDialog.noteLabel")}
        onConfirm={() => confirmMutation.mutate()}
      />
      <ConfirmDialog
        open={reweighOpen}
        onOpenChange={setReweighOpen}
        title={t("weighing.confirmDialog.reweighTitle")}
        description={t("weighing.confirmDialog.reweighDescription")}
        confirmLabel={t("weighing.action.reweigh")}
        confirmIcon={RotateCcw}
        variant="default"
        isPending={reweighMutation.isPending}
        reason={reason}
        onReasonChange={setReason}
        reasonRequired
        reasonLabel={t("weighing.confirmDialog.reasonLabel")}
        onConfirm={() => reweighMutation.mutate()}
      />
      <ConfirmDialog
        open={voidOpen}
        onOpenChange={setVoidOpen}
        title={t("weighing.confirmDialog.voidTitle")}
        description={t("weighing.confirmDialog.voidDescription")}
        confirmLabel={t("weighing.action.void")}
        confirmIcon={Ban}
        isPending={voidMutation.isPending}
        reason={reason}
        onReasonChange={setReason}
        reasonRequired
        reasonLabel={t("weighing.confirmDialog.reasonLabel")}
        onConfirm={() => voidMutation.mutate()}
      />
      {/* 发送记录 (JB65): every send of this record, to whom and whether it went. */}
      <RecordSendLog recordKind="WEIGH_SESSION" recordId={record.id} platformHidden={recyclerClosed} />
    </div>
  );
}


/**
 * What the cameras sent for this weighing, beside what the operator uploaded.
 *
 * Kept visually separate from the operator's own attachments because the two
 * are worth different amounts. A photograph an operator chose and uploaded is
 * a photograph an operator chose; one a camera pushed at the moment of the
 * weighing, hashed on arrival, is evidence. Merging them into one list would
 * quietly level that difference.
 */
export function DeviceMediaList({
  sessionId,
  platformCompany,
  closedShown = false,
}: {
  sessionId: string;
  /** JB220: MSE asks in the customer's name; a closed door is said, not toasted. */
  platformCompany?: string;
  /** The page already says the customer has not opened: no second sentence. */
  closedShown?: boolean;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const media = useQuery({
    queryKey: ["device-media", "weighsession", sessionId],
    queryFn: () =>
      getDeviceMedia(
        "weighing.weighsession",
        sessionId,
        platformCompany ? { platformCompany, silent: true } : {},
      ),
  });

  const rows = media.data?.results ?? [];
  // JB220: the customer has not opened 「允许 MSE 查看」 (or closed it while
  // this page was open) - that sentence, never 「加载失败」.
  if (media.isError && media.error instanceof ApiError && media.error.code === "platform_access_closed") {
    return closedShown ? null : <PlatformClosedPhotos className="mt-4" />;
  }
  // A failed request is not "the cameras sent nothing" - say so where the list would be.
  if (media.isError) {
    return (
      <div className="mt-4 space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("weighing.deviceMedia.title")}
        </h4>
        <QueryFailedNote query={media} what={t("weighing.deviceMedia.what")} />
      </div>
    );
  }
  if (media.isLoading || rows.length === 0) return null;

  return (
    <div className="mt-4 space-y-2">
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("weighing.deviceMedia.title")}
      </h4>
      <div className="grid gap-2 sm:grid-cols-2">
        {rows.map((row) => {
          const label = `${t(`weighing.deviceMedia.kind.${row.kind}`)} · ${row.device_name}`;
          const inner = (
            <>
              {/* A device photo as itself (J34-11); a clip its type. */}
              <FileThumbs
                files={[
                  {
                    id: row.id,
                    name: row.original_filename || label,
                    thumbnail_url: row.kind === "PHOTO" && !row.is_purged ? row.file_url || null : null,
                  },
                ]}
              />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {df.precise(row.captured_at)}
              </span>
            </>
          );
          // A purged record is not a broken link. The bytes went on schedule;
          // the hash and the fact of them did not, and saying so is a better
          // answer than an empty space.
          if (row.is_purged || !row.file_url) {
            return (
              <div
                key={row.id}
                className="flex min-w-0 items-center justify-between gap-3 rounded-lg border border-dashed px-3 py-2 text-sm text-muted-foreground"
                title={t("weighing.deviceMedia.purgedHint", {
                  hash: row.sha256.slice(0, 12),
                })}
              >
                {inner}
              </div>
            );
          }
          return (
            <a
              key={row.id}
              href={row.file_url}
              target="_blank"
              rel="noreferrer"
              className="flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm hover:bg-muted/50"
            >
              {inner}
            </a>
          );
        })}
      </div>
    </div>
  );
}
