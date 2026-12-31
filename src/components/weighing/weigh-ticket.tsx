"use client";

/**
 * 地磅单 - the whole ticket on one page (JB409, 客户 12-12b 事项 6 / 7).
 *
 * The client: 「地磅单应直接关联建筑商发出的订单编号及对应车辆，并显示以下资料」
 * (回收商公司名称 … 确认人员及时间), 「扣杂…直接在同一张地磅单内操作即可」 and
 * 「结算及付款凭证也应该在同一张地磅单详情页面内完成，包括填写单价、自动计算结算
 * 金额、记录实际付款金额、上传付款凭证及归档」. Top to bottom, in the order the
 * work happens: the ticket's facts, the two passes with their time and
 * plate-camera photo, 实际净重, 扣杂, 最终结算重量, 确认, 结算, 付款, 归档; the
 * weight curve and the tamper check folded at the bottom (「称重证据」).
 *
 * The builder reads the same page once the recycler has confirmed it
 * (「回收商确认地磅单后，建筑商后台也必须能够查看同一张完整的地磅单」) and
 * answers a 扣杂 here; before that it says it is waiting. JB431 (客户 12-17 事项
 * 5 / 6 / 8): after two good weighings the system confirms the ticket itself;
 * 【确认地磅单】 is only for one it would not confirm. JB432 (事项 9): on an order
 * with several lorries everything here is this lorry's own. Every button is one
 * the server allows (`actions`); a locked one says why. No rule settings,
 * gateways or device ids (事项 4).
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  Ban,
  Banknote,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { RecheckActions } from "@/components/deductions/deduction-recheck";
import { useDismissDialog } from "@/components/shared/dialog-navigation";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FileThumbs } from "@/components/shared/file-thumbs";
import { FormSkeleton, LoadErrorCard } from "@/components/shared/form-shell";
import {
  DetailHeader,
  FieldWrapper,
  LoadFailed,
  QueryFailedNote,
  ReadField,
  StatusBadge,
} from "@/components/shared/page-primitives";
import { RecordExportButton } from "@/components/shared/record-export-button";
import { TraceLink } from "@/components/shared/trace-link";
import { PaymentDialog } from "@/components/settlements/view-settlement";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { HeldPanel, ReleasedNote } from "@/components/weighing/held-weighing";
import { PrintTicketButton } from "@/components/weighing/print-ticket-button";
import { TestChip } from "@/components/weighing/test-chip";
import { OperationLog, PassDetail, StableMark, TicketSteps } from "@/components/weighing/ticket-detail";
import { TicketDocuments } from "@/components/weighing/ticket-documents"; // JB414
import { WeightTrace } from "@/components/weighing/weight-trace";
import { useAuth } from "@/components/providers/auth-provider";
import { ApiError } from "@/interfaces/api";
import {
  DEDUCTION_KINDS,
  type Deduction,
  type DeductionKind,
  type Settlement,
} from "@/interfaces/recycler";
import type {
  WeighTicket,
  WeighTicketAction,
} from "@/interfaces/weigh-ticket";
import { useDateFormat } from "@/lib/dates";
import { isHeld, ticketStatusKey } from "@/lib/weigh-ticket-words";
import {
  addDeductionPhoto,
  createDeduction,
  getSettlementQuote,
  issueSettlement,
  lockSettlement,
  respondToDeduction,
} from "@/services/recycler.service";
import { getWeighTicket } from "@/services/weigh-ticket.service";
import {
  confirmWeighTicket,
  getSessionTrace,
  requestTicketReweigh,
  verifySessionChain,
  voidWeighTicket,
} from "@/services/weighing.service";

const TICKET_KEY = (id: string) => ["weigh-sessions", "ticket", id] as const;

export function WeighTicketPage({ id }: { id: string }) {
  const t = useTranslations();
  const goBack = useDismissDialog("/weighing", "page");
  const ticket = useQuery({
    queryKey: TICKET_KEY(id),
    queryFn: () => getWeighTicket(id),
  });

  if (ticket.isLoading) return <FormSkeleton sections={4} />;
  if (ticket.isLoadingError || !ticket.data) {
    return <LoadErrorCard backHref="/weighing" backLabel={t("weighing.title")} />;
  }
  const data = ticket.data;
  if (data.waiting_for_recycler) {
    // 「回收商确认地磅单后」: until then the builder sees only that it waits.
    return (
      <div className="space-y-4">
        <DetailHeader backHref="/weighing" backLabel={t("weighing.title")} onBack={goBack} />
        <div className="surface-panel flex items-start gap-3 rounded-xl px-6 py-5" data-jb409-waiting>
          <Clock className="mt-0.5 size-5 shrink-0 text-warning" />
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold">{t("jb409.ticket.waitingTitle")}</h2>
            <p className="text-sm text-muted-foreground">{t("jb409.ticket.waiting")}</p>
            <p className="tabular text-sm">
              {t("jb409.ticket.ticketNo")}：{data.session_no}
              {data.order ? ` · ${t("jb409.ticket.orderNo")}：${data.order.dispatch_no}` : ""}
            </p>
          </div>
        </div>
      </div>
    );
  }
  return <TicketBody ticket={data} goBack={goBack} />;
}

function kgText(value: string | null | undefined, formatter: ReturnType<typeof useFormatter>) {
  if (value === null || value === undefined || value === "") return null;
  return `${formatter.number(Number(value), { maximumFractionDigits: 0 })} kg`;
}

/** A button the server would refuse: greyed, with the reason (jb409.reason.*). */
function reasonOf(
  action: WeighTicketAction | undefined,
  t: ReturnType<typeof useTranslations>,
  ticket?: WeighTicket,
) {
  if (!action || action.allowed || !action.reason) return undefined;
  // JB431: a ticket the system left for a person is confirmed by that person.
  if (action.reason === "ticket_not_confirmed" && ticket?.ticket_status === "PENDING_CONFIRMATION") {
    return t("jb431.ticket.confirmFirst");
  }
  const key = `jb409.reason.${action.reason}`;
  return t.has(key) ? t(key) : t("jb431.ticket.notNow");
}

/**
 * 重新过磅 / 作废 (JB431): offered on an official ticket too, because the system
 * confirms it by itself; greyed with the reason once a settlement, the stock or
 * an e-Invoice depends on it. Not drawn for who may not, nor while weighing.
 */
export function offersRedo(action: WeighTicketAction | undefined): action is WeighTicketAction {
  if (!action) return false;
  return action.allowed || !["no_permission", "ticket_not_voidable", "no_order", "no_empty_pass", "empty_too_late"].includes(action.reason ?? "");
}

function TicketBody({ ticket, goBack }: { ticket: WeighTicket; goBack: () => void }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const queryClient = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reweighOpen, setReweighOpen] = useState<"ALL" | "EMPTY" | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["weigh-sessions"] });
    void queryClient.invalidateQueries({ queryKey: ["deductions"] });
    void queryClient.invalidateQueries({ queryKey: ["settlements"] });
  };
  const confirmMutation = useMutation({
    mutationFn: () => confirmWeighTicket(ticket.id, note),
    onSuccess: () => {
      setConfirmOpen(false);
      setNote("");
      refresh();
    },
  });
  const voidMutation = useMutation({
    mutationFn: () => voidWeighTicket(ticket.id, reason),
    onSuccess: () => {
      setVoidOpen(false);
      setReason("");
      refresh();
    },
  });
  const reweighMutation = useMutation({
    mutationFn: () => requestTicketReweigh(ticket.id, reason, reweighOpen === "EMPTY"),
    onSuccess: () => {
      setReweighOpen(null);
      setReason("");
      refresh();
    },
  });

  const recycler = ticket.viewer === "RECYCLER";
  const outbound = ticket.purpose === "OUTBOUND";
  // A voided ticket settles nothing: no 扣杂, 最终结算重量, 结算, 付款 or 归档.
  const voided = ticket.ticket_status === "VOIDED";
  const platformLoad = Boolean(ticket.order) && !outbound && !voided;
  const confirmed = ticket.ticket_status === "CONFIRMED";
  const pending = ticket.ticket_status === "PENDING_CONFIRMATION";
  const mayConfirm = recycler && pending && ticket.actions.confirm.allowed;

  return (
    <div className="space-y-4" data-jb409-ticket>
      <DetailHeader
        backHref="/weighing"
        backLabel={t("weighing.title")}
        onBack={goBack}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            {ticket.actions.print.allowed ? (
              // 预览 · PDF · 打印 of the official ticket, for both sides.
              <PrintTicketButton sessionId={ticket.id} sessionNo={ticket.session_no} />
            ) : recycler ? (
              // Before it is confirmed the yard keeps its record PDF, marked
              // 未确认 (H16) - never the official ticket.
              <RecordExportButton
                kind="WEIGH_SESSION"
                recordId={ticket.id}
                reference={ticket.session_no}
                href={`/weighing/${ticket.id}`}
              />
            ) : (
              <Button size="sm" disabled disabledReason={reasonOf(ticket.actions.print, t, ticket)}>
                <Printer className="h-4 w-4" />
                {t("ticket.action")}
              </Button>
            )}
            {mayConfirm && (
              <Button size="sm" onClick={() => setConfirmOpen(true)}>
                <CheckCircle2 className="h-4 w-4" />
                {t("weighing.action.confirm")}
              </Button>
            )}
            {recycler && offersRedo(ticket.actions.reweigh) && (
              <Button
                size="sm"
                variant="outline"
                disabled={!ticket.actions.reweigh.allowed}
                disabledReason={reasonOf(ticket.actions.reweigh, t, ticket)}
                onClick={() => setReweighOpen("ALL")}
              >
                <RotateCcw className="h-4 w-4" />
                {t("weighing.action.reweigh")}
              </Button>
            )}
            {/* The goods are off the lorry: only the empty weight was wrong. */}
            {recycler && ticket.actions.reweigh_empty?.allowed && (
              <Button size="sm" variant="outline" onClick={() => setReweighOpen("EMPTY")}>
                <RotateCcw className="h-4 w-4" />
                {t("heldWeighing.reweighEmpty")}
              </Button>
            )}
            {recycler && offersRedo(ticket.actions.void) && (
              <Button
                size="sm"
                variant="outline-destructive"
                disabled={!ticket.actions.void.allowed}
                disabledReason={reasonOf(ticket.actions.void, t, ticket)}
                onClick={() => setVoidOpen(true)}
              >
                <Ban className="h-4 w-4" />
                {t("weighing.action.void")}
              </Button>
            )}
          </div>
        }
      />

      <div className="surface-panel rounded-xl">
        <div className="flex flex-wrap items-center gap-3 px-6 py-5">
          <h2 className="text-base font-semibold text-foreground">
            {t("jb409.ticket.title")} <span className="tabular">{ticket.session_no}</span>
          </h2>
          <TestChip isTest={ticket.is_test} long />
          <StatusBadge
            label={t(ticketStatusKey(ticket))}
            tone={confirmed ? "positive" : ticket.ticket_status === "VOIDED" ? "danger" : pending || isHeld(ticket) ? "warning" : "neutral"}
          />
          {ticket.settlement?.state === "LOCKED" && (
            <StatusBadge label={t("jb409.archive.archived")} tone="positive" />
          )}
        </div>
        {/* JB413 (客户 12-14 图11): ① 入磅 → ② 出磅 → ③ 交易完成. */}
        <TicketSteps ticket={ticket} />
        {voided && <VoidedNote ticket={ticket} />}
        <HeldPanel ticket={ticket} onChanged={refresh} />
        {mayConfirm && (
          <p
            data-jb431-check=""
            className="mx-6 mb-4 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm font-medium text-warning"
          >
            {t("jb431.ticket.checkNote")}
          </p>
        )}

        <div className="divide-y border-t">
          <TicketFacts ticket={ticket} />
          <PassesSection ticket={ticket} />
          {platformLoad && <DeductionsSection ticket={ticket} onChanged={refresh} />}
          {platformLoad && (
            <section className="px-6 py-4" data-jb409-final>
              {/* JB432 (客户 12-17 事项 9 「不需要将两辆车的净重相加」): this lorry's own. */}
              <h3 className="panel-title mb-1.5">{t("jb409.section.final")}</h3>
              <p className="tabular text-2xl font-semibold">
                {kgText(ticket.settled_weight_kg, formatter) ?? "—"}
              </p>
              <p className="text-xs text-muted-foreground">{t("jb409.ticket.finalHint")}</p>
            </section>
          )}
          <section className="px-6 py-4" data-jb409-confirm>
            <h3 className="panel-title mb-1.5">{t("jb409.section.confirm")}</h3>
            <div className="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2">
              <ReadField
                label={t("jb409.ticket.confirmedBy")}
                value={confirmedByWords(ticket, t)}
              />
              <ReadField
                label={t("jb409.ticket.confirmedAt")}
                value={ticket.confirmed_at ? df.dateTime(ticket.confirmed_at) : null}
              />
            </div>
          </section>
          {platformLoad && <SettlementSection ticket={ticket} onChanged={refresh} />}
          {!voided && <TicketDocuments ticket={ticket} />}{/* JB414 */}
          <EvidenceFold ticket={ticket} />
        </div>
      </div>

      {/* JB413 (客户 12-14 图11 「操作日志」). */}
      <OperationLog ticket={ticket} />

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
        open={reweighOpen !== null}
        onOpenChange={(open) => !open && setReweighOpen(null)}
        title={t(reweighOpen === "EMPTY" ? "heldWeighing.reweighEmptyTitle" : "weighing.confirmDialog.reweighTitle")}
        description={t(
          reweighOpen === "EMPTY" ? "heldWeighing.reweighEmptyDescription" : "weighing.confirmDialog.reweighDescription",
        )}
        confirmLabel={t(reweighOpen === "EMPTY" ? "heldWeighing.reweighEmpty" : "weighing.action.reweigh")}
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
    </div>
  );
}

/** 「已经作废」 in plain words, why, and that a new weighing replaces it when one was asked for. */
export function VoidedNote({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const reweigh = (ticket.operation_log ?? []).some((entry) => entry.kind === "REWEIGH_REQUESTED");
  return (
    <div
      data-jb431-voided=""
      className="mx-6 mb-4 space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm"
    >
      <p className="text-base font-semibold text-destructive">{t("jb431.ticket.voided")}</p>
      {reweigh && <p className="font-medium">{t("jb431.ticket.voidedReweigh")}</p>}
      {ticket.void_reason && (
        <p>
          {t("weighing.field.voidReason")}：{ticket.void_reason}
        </p>
      )}
    </div>
  );
}

/** 确认人员: who pressed, or 「系统自动确认」 (JB431, 客户 12-17 事项 6). */
export function confirmedByWords(ticket: WeighTicket, t: ReturnType<typeof useTranslations>): string | null {
  if (ticket.ticket_status === "CONFIRMED") {
    return ticket.auto_confirmed ? t("jb431.ticket.auto") : ticket.confirmed_by_name;
  }
  if (ticket.ticket_status === "VOIDED" && ticket.confirmed_at) {
    // It was confirmed before it was voided: who, beside when.
    return ticket.confirmed_by_name || t("jb431.ticket.auto");
  }
  return ticket.ticket_status === "WEIGHING"
    ? t("jb431.ticket.afterSecond")
    : t("jb409.ticket.notConfirmed");
}

/** 回收商公司名称 · 地磅单编号 · 订单编号 · 建筑商及项目名称 · 车牌号码 · 废料种类. */
export function TicketFacts({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const outbound = ticket.purpose === "OUTBOUND";
  const order = ticket.order;
  return (
    <section className="px-6 py-4" data-jb409-facts>
      <h3 className="panel-title mb-1.5">{t("jb409.section.basic")}</h3>
      <div className="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
        <ReadField label={t("jb409.ticket.recycler")} value={ticket.recycler_company_name} />
        <ReadField label={t("jb409.ticket.ticketNo")} value={ticket.session_no} />
        {outbound ? (
          <>
            <ReadField label={t("jb409.ticket.outboundNo")} value={ticket.outbound_summary?.outbound_no ?? null} />
            <ReadField label={t("jb409.ticket.buyer")} value={ticket.outbound_summary?.buyer_name ?? null} />
          </>
        ) : order ? (
          <>
            <ReadField
              label={t("jb409.ticket.orderNo")}
              value={<TraceLink href={`/dispatches/${order.id}`}>{order.dispatch_no}</TraceLink>}
            />
            {/* JB426 (客户 12-15 事项 5): which lorry of the order. */}
            {ticket.trip_no ? (
              <ReadField label={t("jb426.ticket.trip")} value={t("jb426.tripNo", { no: ticket.trip_no })} />
            ) : null}
            <ReadField label={t("jb409.ticket.contractor")} value={order.contractor_name} />
            <ReadField label={t("jb409.ticket.project")} value={order.project_name} />
          </>
        ) : ticket.private_customer_name ? (
          <ReadField label={t("jb409.ticket.privateCustomer")} value={ticket.private_customer_name} />
        ) : (
          <ReadField label={t("jb409.ticket.orderNo")} value={null} />
        )}
        <ReadField label={t("jb409.ticket.plate")} value={ticket.vehicle_plate} />
        {outbound ? (
          // Walk 12-12b: a buyer's lorry carries the materials ticked at the
          // gate, not a 废料种类 (that is the builder's order's).
          <ReadField
            label={t("jb409.ticket.outboundMaterials")}
            value={
              (ticket.outbound_summary?.materials ?? [])
                .map((value) => t(`recyclerBusiness.material.${value}` as never))
                .join("、") || null
            }
          />
        ) : (
          <ReadField
            label={t("jb409.ticket.wasteType")}
            value={ticket.waste_type ? t(`dispatches.wasteType.${ticket.waste_type}` as never) : null}
          />
        )}
      </div>
    </section>
  );
}

/** 重车毛重 | 空车皮重 with their time and photo, then 实际净重. */
export function PassesSection({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const gross = ticket.gross_pass;
  const tare = ticket.tare_pass;
  return (
    <section className="px-6 py-4" data-jb409-passes>
      <h3 className="panel-title mb-1.5">{t("jb409.section.weighing")}</h3>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-lg border p-3" data-jb409-gross>
          <p className="text-sm font-medium">{t("jb409.ticket.gross")}</p>
          <p className="tabular text-3xl font-semibold text-success">{kgText(gross.weight_kg, formatter) ?? "—"}</p>
          <StableMark pass={gross} />
          <ReleasedNote pass={gross} />
          <p className="text-sm text-muted-foreground">
            {t("jb409.ticket.weighedAt")}：{gross.weighed_at ? df.dateTime(gross.weighed_at) : "—"}
          </p>
          {/* JB413 (客户 12-14 图11): 车头 / 车尾 / 仪表照片, 车牌识别, 仪表 facts, its curve. */}
          <PassDetail pass={gross} />
        </div>
        <div className="space-y-2 rounded-lg border p-3" data-jb409-tare>
          <p className="text-sm font-medium">{t("jb409.ticket.tare")}</p>
          <p className="tabular text-3xl font-semibold text-primary">{kgText(tare?.weight_kg, formatter) ?? "—"}</p>
          {tare && <StableMark pass={tare} />}
          {tare && <ReleasedNote pass={tare} />}
          {tare?.stored ? (
            <p className="text-sm text-muted-foreground">
              {tare.stored_on
                ? t("jb409.ticket.storedTareOn", { date: df.date(tare.stored_on) })
                : t("jb409.ticket.storedTare")}
            </p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {t("jb409.ticket.weighedAt")}：{tare?.weighed_at ? df.dateTime(tare.weighed_at) : "—"}
              </p>
              {tare ? <PassDetail pass={tare} /> : <p className="text-sm text-muted-foreground">{t("jb409.ticket.noTare")}</p>}
            </>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-sm font-medium">{t("jb409.ticket.net")}</span>
        <span className="tabular text-2xl font-semibold" data-jb409-net>
          {kgText(ticket.net_weight_kg, formatter) ?? "—"}
        </span>
        <span className="text-xs text-muted-foreground">{t("jb409.ticket.netHint")}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{t("jb409.ticket.autoWeightsNote")}</p>
    </section>
  );
}

const DEDUCTION_TONE: Record<string, "positive" | "danger" | "warning" | "neutral"> = {
  AUTO_ACCEPTED: "positive",
  ACCEPTED: "positive",
  PENDING: "warning",
  RECHECK: "warning",
  REJECTED: "danger",
  WITHDRAWN: "neutral",
};

/** 扣杂 inside the ticket (「无需另外进入扣杂页面」). */
export function DeductionsSection({ ticket, onChanged }: { ticket: WeighTicket; onChanged: () => void }) {
  const t = useTranslations();
  const formatter = useFormatter();
  const [adding, setAdding] = useState(false);
  const recycler = ticket.viewer === "RECYCLER";
  const add = ticket.actions.add_deduction;
  return (
    <section className="px-6 py-4" data-jb409-deductions>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="panel-title">{t("jb409.section.deductions")}</h3>
        {recycler && !adding && (
          <Button
            size="sm"
            variant="outline"
            disabled={!add.allowed}
            disabledReason={reasonOf(add, t, ticket)}
            onClick={() => setAdding(true)}
          >
            <Plus className="h-4 w-4" />
            {t("jb409.deduction.add")}
          </Button>
        )}
      </div>
      {adding && (
        <AddDeductionForm
          ticket={ticket}
          onDone={() => {
            setAdding(false);
            onChanged();
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {ticket.deductions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("jb409.deduction.none")}</p>
      ) : (
        <ul className="space-y-2">
          {ticket.deductions.map((deduction) => (
            <DeductionRow key={deduction.id} deduction={deduction} ticket={ticket} onChanged={onChanged} />
          ))}
        </ul>
      )}
      {ticket.deductions.length > 0 && (
        <p className="mt-2 text-sm">
          {t("jb409.deduction.counted", {
            weight: formatter.number(Number(ticket.deduction_weight_kg ?? 0), { maximumFractionDigits: 0 }),
          })}
        </p>
      )}
    </section>
  );
}

function DeductionRow({
  deduction,
  ticket,
  onChanged,
}: {
  deduction: Deduction;
  ticket: WeighTicket;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const [answer, setAnswer] = useState<"ACCEPT" | "REJECT" | null>(null);
  const [note, setNote] = useState("");
  const respond = useMutation({
    mutationFn: (decision: "ACCEPT" | "REJECT") => respondToDeduction(deduction.id, decision, note.trim()),
    onSuccess: () => {
      setAnswer(null);
      setNote("");
      onChanged();
    },
  });
  const builderMayAnswer = ticket.viewer === "CONTRACTOR" && ticket.actions.respond_deduction.allowed && deduction.is_open;
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border px-3 py-2" data-jb409-deduction>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tabular font-semibold">
            {formatter.number(Number(deduction.weight_kg), { maximumFractionDigits: 0 })} kg
          </span>
          <span className="text-sm text-muted-foreground">{t(`deductions.kind.${deduction.kind}`)}</span>
          <StatusBadge
            label={t(`deductions.state.${deduction.state}`)}
            tone={DEDUCTION_TONE[deduction.state] ?? "neutral"}
          />
        </div>
        <p className="text-sm">{deduction.reason}</p>
        {deduction.response_note && (
          <p className="text-xs text-muted-foreground">
            {t("deductions.field.responseNote")}：{deduction.response_note}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {deduction.inspected_by_name} · {df.dateTime(deduction.inspected_at)}
        </p>
        {deduction.photos.length > 0 && (
          <FileThumbs
            all
            files={deduction.photos.map((photo) => ({
              id: photo.id,
              name: photo.caption || t("jb409.deduction.photo"),
              thumbnail_url: photo.watermarked || photo.image,
              href: photo.watermarked || photo.image,
            }))}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {builderMayAnswer && (
          <>
            <Button size="sm" onClick={() => setAnswer("ACCEPT")}>
              <ThumbsUp className="h-4 w-4" />
              {t("jb409.deduction.agree")}
            </Button>
            <Button size="sm" variant="outline-destructive" onClick={() => setAnswer("REJECT")}>
              <ThumbsDown className="h-4 w-4" />
              {t("jb409.deduction.disagree")}
            </Button>
          </>
        )}
        {ticket.viewer === "RECYCLER" && deduction.state === "RECHECK" && (
          <RecheckActions deduction={deduction} onDone={onChanged} />
        )}
      </div>
      <ConfirmDialog
        open={answer === "ACCEPT"}
        onOpenChange={(open) => !open && setAnswer(null)}
        title={t("jb409.deduction.agreeTitle")}
        description={t("jb409.deduction.agreeDescription")}
        confirmLabel={t("jb409.deduction.agree")}
        confirmIcon={ThumbsUp}
        variant="default"
        isPending={respond.isPending}
        onConfirm={() => respond.mutate("ACCEPT")}
      />
      <ConfirmDialog
        open={answer === "REJECT"}
        onOpenChange={(open) => !open && setAnswer(null)}
        title={t("jb409.deduction.disagreeTitle")}
        description={t("jb409.deduction.disagreeDescription")}
        confirmLabel={t("jb409.deduction.disagree")}
        confirmIcon={ThumbsDown}
        isPending={respond.isPending}
        reason={note}
        onReasonChange={setNote}
        reasonRequired
        reasonLabel={t("jb409.deduction.disagreeReason")}
        onConfirm={() => respond.mutate("REJECT")}
      />
    </li>
  );
}

/** 【加扣杂】: weight, reason, photo - the same rules as the 扣杂 page. */
function AddDeductionForm({
  ticket,
  onDone,
  onCancel,
}: {
  ticket: WeighTicket;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations();
  const { user } = useAuth();
  const [kind, setKind] = useState<DeductionKind>("CONTAMINATION");
  const [weight, setWeight] = useState("");
  const [reason, setReason] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async () => {
      const deduction = await createDeduction({
        dispatch: ticket.order?.id ?? "",
        // JB432: on an order with several lorries the 扣杂 is this lorry's.
        ...(ticket.order_lorries ? { session: ticket.id } : {}),
        site: ticket.site,
        kind,
        weight_kg: weight,
        reason: reason.trim(),
        inspected_by_name: user?.full_name || "-",
      });
      if (photo) await addDeductionPhoto(deduction.id, photo, "");
      return deduction;
    },
    onSuccess: onDone,
  });
  const fieldError = (field: string) =>
    save.error instanceof ApiError ? save.error.fieldError(field) : undefined;
  return (
    <div className="mb-3 space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3" data-jb409-add-deduction>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <FieldWrapper label={t("jb409.deduction.weight")} required error={fieldError("weight_kg")}>
          <Input type="number" min="0" inputMode="decimal" value={weight} onChange={(event) => setWeight(event.target.value)} />
        </FieldWrapper>
        <FieldWrapper label={t("deductions.field.kind")} required>
          <select className="native-control" value={kind} onChange={(event) => setKind(event.target.value as DeductionKind)}>
            {DEDUCTION_KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`deductions.kind.${option}`)}
              </option>
            ))}
          </select>
        </FieldWrapper>
        <FieldWrapper label={t("jb409.deduction.photo")} optional={t("common.optional")}>
          <Input
            ref={photoInput}
            type="file"
            accept="image/*"
            aria-label={t("jb409.deduction.photo")}
            onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
          />
        </FieldWrapper>
        <FieldWrapper
          label={t("jb409.deduction.reason")}
          required
          hint={t("jb409.deduction.reasonHint")}
          error={fieldError("reason")}
          className="md:col-span-3"
        >
          <Textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
        </FieldWrapper>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button
          size="sm"
          requires={[
            [weight, t("jb409.deduction.weight")],
            [reason.trim(), t("jb409.deduction.reason")],
          ]}
          disabled={save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {t("jb409.deduction.save")}
        </Button>
      </div>
    </div>
  );
}

function money(value: string | null | undefined, currency: string, formatter: ReturnType<typeof useFormatter>) {
  if (value === null || value === undefined || value === "") return null;
  return `${currency} ${formatter.number(Number(value), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** 结算 → 付款 → 归档, on the ticket (事项 7). */
export function SettlementSection({ ticket, onChanged }: { ticket: WeighTicket; onChanged: () => void }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const recycler = ticket.viewer === "RECYCLER";
  const settlement = ticket.settlement;
  const issued = settlement && settlement.state !== "DRAFT" ? settlement : null;
  const [unitPrice, setUnitPrice] = useState("");
  const [paying, setPaying] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveNote, setArchiveNote] = useState("");
  const dispatch = ticket.order?.id ?? "";

  // JB432 (客户 12-17 事项 9 「每辆车独立生成地磅单及账单」): on an order with
  // several lorries the settlement is of this ticket's lorry only.
  const several = Boolean(ticket.order_lorries);
  const lorries = useQuery({
    queryKey: ["settlements", "quote", dispatch, "lorries"],
    queryFn: () => getSettlementQuote(dispatch),
    enabled: recycler && several && !ticket.task && !issued && Boolean(dispatch),
  });
  const lorry = lorries.data?.lorries?.find((row) => row.session_id === ticket.id);
  const task = several ? (ticket.task ?? lorry?.task ?? undefined) : undefined;
  const lorryKnown = !several || Boolean(task ?? lorry);

  const quote = useQuery({
    queryKey: ["settlements", "quote", dispatch, task ?? "", unitPrice],
    queryFn: () => getSettlementQuote(dispatch, unitPrice || undefined, task),
    enabled: recycler && !issued && Boolean(dispatch) && lorryKnown && Number(unitPrice) > 0,
  });
  const issue = useMutation({
    mutationFn: () =>
      issueSettlement({ dispatch, ...(task ? { task } : {}), unit_price: unitPrice }),
    onSuccess: () => {
      setUnitPrice("");
      onChanged();
    },
  });
  const archive = useMutation({
    mutationFn: () => lockSettlement(issued?.id ?? "", archiveNote.trim()),
    onSuccess: () => {
      setArchiveOpen(false);
      setArchiveNote("");
      onChanged();
    },
  });

  if (ticket.settlement_waived) {
    return (
      <section className="px-6 py-4" data-jb409-settlement>
        <h3 className="panel-title mb-1.5">{t("jb409.section.settlement")}</h3>
        <p className="text-sm text-muted-foreground">
          {t("jb409.settlement.waived", { reason: ticket.settlement_waived.reason })}
        </p>
      </section>
    );
  }

  const settle = ticket.actions.settle;
  return (
    <>
      <section className="px-6 py-4" data-jb409-settlement>
        <h3 className="panel-title mb-1.5">{t("jb409.section.settlement")}</h3>
        {issued ? (
          <div className="grid grid-cols-1 gap-x-3 gap-y-2 md:grid-cols-2 xl:grid-cols-3">
            <ReadField label={t("jb409.settlement.settlementNo")} value={issued.settlement_no} />
            <ReadField label={t("jb409.settlement.unitPrice")} value={money(issued.unit_price, issued.currency, formatter)} />
            <ReadField label={t("jb409.settlement.amount")} value={money(issued.total_amount, issued.currency, formatter)} />
            <ReadField label={t("jb409.settlement.paid")} value={money(issued.amount_paid, issued.currency, formatter)} />
            <ReadField label={t("jb409.settlement.outstanding")} value={money(issued.outstanding, issued.currency, formatter)} />
            {Number(issued.overpaid_amount ?? 0) > 0 && (
              <ReadField label={t("jb409.settlement.overpaid")} value={money(issued.overpaid_amount, issued.currency, formatter)} />
            )}
          </div>
        ) : recycler ? (
          <div className="space-y-2">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <FieldWrapper label={t("jb409.settlement.unitPrice")} required>
                <Input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  value={unitPrice}
                  disabled={!settle.allowed}
                  onChange={(event) => setUnitPrice(event.target.value)}
                />
              </FieldWrapper>
              <ReadField
                label={t("jb409.settlement.amount")}
                value={
                  quote.data?.total_amount
                    ? money(quote.data.total_amount, "MYR", formatter)
                    : quote.isFetching
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : null
                }
              />
              <div className="flex items-end">
                <Button
                  requires={[[unitPrice, t("jb409.settlement.unitPrice")]]}
                  disabled={!settle.allowed || !lorryKnown || issue.isPending}
                  disabledReason={reasonOf(settle, t, ticket)}
                  onClick={() => issue.mutate()}
                >
                  <FileCheck2 className="h-4 w-4" />
                  {t("jb409.settlement.issue")}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{t("jb409.settlement.amountHint")}</p>
            <QueryFailedNote query={quote} what={t("settlements.what.quote")} />
            <QueryFailedNote query={lorries} what={t("settlements.what.quote")} />
            {!settle.allowed && settle.reason && settle.reason !== "no_permission" && (
              <p className="text-sm text-warning" data-jb409-settle-reason>{reasonOf(settle, t, ticket)}</p>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t("jb409.settlement.notYet")}</p>
        )}
      </section>

      <section className="px-6 py-4" data-jb409-payments>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="panel-title">{t("jb409.section.payments")}</h3>
          {recycler && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!ticket.actions.record_payment.allowed}
                disabledReason={reasonOf(ticket.actions.record_payment, t, ticket)}
                onClick={() => setPaying(true)}
              >
                <Banknote className="h-4 w-4" />
                {t("jb409.payment.record")}
              </Button>
              <Button
                size="sm"
                disabled={!ticket.actions.archive.allowed}
                disabledReason={reasonOf(ticket.actions.archive, t, ticket)}
                onClick={() => setArchiveOpen(true)}
              >
                <Archive className="h-4 w-4" />
                {t("jb409.archive.action")}
              </Button>
            </div>
          )}
        </div>
        <PaymentsList settlement={issued} />
        {issued?.locked_at && (
          <p className="mt-2 text-sm text-muted-foreground">
            {t("jb409.archive.archivedAt")}：{df.dateTime(issued.locked_at)}
          </p>
        )}
      </section>

      {paying && issued && (
        <PaymentDialog
          settlementId={issued.id}
          currency={issued.currency}
          outstanding={issued.outstanding}
          onClose={() => {
            setPaying(false);
            onChanged();
          }}
        />
      )}
      <ConfirmDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        title={t("jb409.archive.title")}
        description={t("jb409.archive.description")}
        confirmLabel={t("jb409.archive.action")}
        confirmIcon={Archive}
        variant="default"
        isPending={archive.isPending}
        reason={archiveNote}
        onReasonChange={setArchiveNote}
        reasonLabel={t("jb409.archive.note")}
        onConfirm={() => archive.mutate()}
      />
    </>
  );
}

function PaymentsList({ settlement }: { settlement: Settlement | null }) {
  const t = useTranslations();
  const df = useDateFormat();
  const formatter = useFormatter();
  const rows = settlement?.payments ?? [];
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("jb409.payment.none")}</p>;
  }
  return (
    <ul className="space-y-2">
      {rows.map((payment) => (
        <li key={payment.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2" data-jb409-payment>
          <div className="min-w-0 space-y-0.5">
            <p className="tabular font-semibold">{money(payment.amount, settlement?.currency ?? "", formatter)}</p>
            <p className="text-xs text-muted-foreground">
              {df.date(payment.paid_on)} · {t(`settlements.method.${payment.method}`)}
              {payment.reference ? ` · ${payment.reference}` : ""}
            </p>
          </div>
          {payment.document ? (
            <FileThumbs
              all
              files={[
                {
                  id: payment.id,
                  name: t("jb409.payment.slip"),
                  thumbnail_url: payment.document,
                  href: payment.document,
                },
              ]}
            />
          ) : (
            <span className="text-xs text-muted-foreground">{t("jb409.payment.noSlip")}</span>
          )}
        </li>
      ))}
    </ul>
  );
}

/** 称重证据: the weight curve and the tamper check, folded (no rule settings). */
function EvidenceFold({ ticket }: { ticket: WeighTicket }) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  const trace = useQuery({
    queryKey: ["weigh-sessions", "trace", ticket.id],
    queryFn: () => getSessionTrace(ticket.id),
    enabled: open,
  });
  const verification = useMutation({ mutationFn: () => verifySessionChain(ticket.id) });
  return (
    <details
      className="group px-6 py-4"
      data-jb409-evidence
      onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="panel-title cursor-pointer select-none">
        {t("jb409.section.evidence")}
        <span className="ml-2 text-xs font-normal text-muted-foreground">{t("jb409.ticket.evidenceHint")}</span>
      </summary>
      {open && (
        <div className="mt-3 space-y-3">
          {trace.isError ? (
            <LoadFailed onRetry={() => void trace.refetch()} />
          ) : trace.isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <WeightTrace
              readings={trace.data?.readings ?? []}
              anomalies={[]}
              params={{}}
              stableWeightKg={ticket.stable_weight_kg}
              measurementFromTs={trace.data?.measurement_from_ts ?? null}
              measurementToTs={trace.data?.measurement_to_ts ?? null}
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={verification.isPending} onClick={() => verification.mutate()}>
              {verification.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {t("weighing.integrity.verify")}
            </Button>
            {verification.data && (
              <span className={verification.data.intact ? "text-sm text-success" : "text-sm font-medium text-destructive"}>
                {verification.data.intact
                  ? t("weighing.integrity.intact")
                  : t("weighing.integrity.broken", { count: verification.data.breaks.length })}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <ReadField
              label={t("weighing.integrity.firstHash")}
              value={ticket.first_reading_hash ? <span className="truncate font-mono text-xs">{ticket.first_reading_hash}</span> : null}
            />
            <ReadField
              label={t("weighing.integrity.lastHash")}
              value={ticket.last_reading_hash ? <span className="truncate font-mono text-xs">{ticket.last_reading_hash}</span> : null}
            />
          </div>
        </div>
      )}
    </details>
  );
}
