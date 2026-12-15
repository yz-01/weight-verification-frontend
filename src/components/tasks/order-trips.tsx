"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { StatusBadge } from "@/components/shared/page-primitives";
import { ShellPanel } from "@/components/shared/record-detail-shell";
import { TraceLink } from "@/components/shared/trace-link";
import { AssignTripPanel } from "@/components/tasks/assign-trip";
import { TASK_STATE_TONE } from "@/components/tasks/tasks";
import { RegenerateTripLinkButton } from "@/components/tasks/trip-link";
import { PrintTicketButton } from "@/components/weighing/print-ticket-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TaskState } from "@/interfaces/recycler";
import type { WasteCollectionTask, WasteWeighing } from "@/interfaces/waste-outgoing";

/**
 * A weight in whole kilograms with thousands separators - the way the 地磅单
 * prints it (JB426 walk fix: 「26529.047 kg」 read raw beside a ticket of 26,529).
 */
export function lorryKg(
  value: string | null | undefined,
  formatter: ReturnType<typeof useFormatter>,
): string | null {
  if (value === null || value === undefined || value === "") return null;
  return `${formatter.number(Number(value), { maximumFractionDigits: 0 })} kg`;
}

/**
 * Where one lorry is (JB426 re-walk): its own ticket decides once it is on the
 * weighbridge - weighed and waiting for the ticket, or done - so the card never
 * says 「已到回收场，等待称重」 of a lorry already weighed.
 */
function lorryStateWord(
  task: WasteCollectionTask,
  t: ReturnType<typeof useTranslations>,
  root: ReturnType<typeof useTranslations>,
): string {
  if (task.weighing?.ticket_status === "CONFIRMED") return root("tasks.state.COMPLETED");
  if (task.weighing && task.state === "DELIVERED") return t("trips.weighedWaiting");
  return root(`tasks.state.${task.state}`);
}

/** Trips that are over: no link to make again, no lorry still to come. */
const FINISHED = ["COMPLETED", "CANCELLED", "FAILED"];

/**
 * The order states a lorry can still be added in (JB426): an order already
 * being collected or weighed for one lorry can take 第2车 - not once it is
 * settled or cancelled (the server says the same).
 */
export const ADD_LORRY_STATES = ["ACCEPTED", "RELEASED", "COLLECTED", "WEIGHED"];

/**
 * 车次 on one order (JB426, 客户 12-15 事项 5).
 *
 * 「同一个订单编号允许安排多辆车及多趟运输」「系统自动按照第1车、第2车、第3车
 * 依次编号」「每一车独立关联车牌、司机、司机链接、运输记录及地磅单」「所有车次
 * 的重量…自动汇总至原有订单编号」: each lorry on its own line - 第N车, plate,
 * driver, where it is, its own weigh ticket and net weight, and (for the yard)
 * its own driver link - with the order's total under them and 【加派一车】.
 */
export function OrderTrips({
  order,
  tasks,
  weighing,
  isRecycler,
}: {
  order: { id: string; dispatch_no: string; state: string };
  tasks: WasteCollectionTask[];
  weighing?: WasteWeighing | null;
  isRecycler: boolean;
}) {
  const t = useTranslations("jb426");
  const root = useTranslations();
  const formatter = useFormatter();
  const { can } = useAuth();
  const sorted = [...tasks].sort((a, b) => (a.trip_no ?? 0) - (b.trip_no ?? 0));
  const counted = sorted.filter((task) => !["CANCELLED", "FAILED"].includes(task.state));
  // On an order that already has a lorry sent; the first one is 【派车】.
  const canAdd =
    isRecycler &&
    can("task.assign") &&
    ADD_LORRY_STATES.includes(order.state) &&
    counted.length > 0;
  const several = counted.length > 1;

  return (
    <ShellPanel
      title={t("trips.title")}
      data-order-trips=""
      aside={canAdd ? <AddLorryButton order={order} /> : undefined}
    >
      <p className="mb-3 text-xs leading-5 text-muted-foreground">{t("trips.hint")}</p>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("trips.empty")}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {sorted.map((task) => {
            const running = !FINISHED.includes(task.state);
            const ticket = task.weighing;
            return (
              <li key={task.id} data-trip-row="" className="flex flex-wrap items-start gap-3 px-3 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {task.trip_no ? t("tripNo", { no: task.trip_no }) : t("trips.noNumber")}
                    </span>
                    <span className="tabular font-medium">{task.vehicle_plate}</span>
                    <StatusBadge
                      label={lorryStateWord(task, t, root)}
                      tone={
                        ticket?.ticket_status === "CONFIRMED"
                          ? TASK_STATE_TONE.COMPLETED
                          : TASK_STATE_TONE[task.state as TaskState] ?? "neutral"
                      }
                    />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t("trips.driver")}: {task.driver_name}
                  </p>
                  <p className="text-sm">
                    {t("trips.ticket")}:{" "}
                    {ticket ? (
                      <>
                        <TraceLink href={`/weighing/${ticket.session_id}`}>{ticket.session_no}</TraceLink>
                        {ticket.net_weight_kg ? (
                          <span className="tabular"> · {t("trips.net")} {lorryKg(ticket.net_weight_kg, formatter)}</span>
                        ) : null}
                        {ticket.ticket_status !== "CONFIRMED" && (
                          <span className="text-muted-foreground"> · {t("trips.waitingConfirm")}</span>
                        )}
                      </>
                    ) : (
                      <span className="text-muted-foreground">{t("trips.notWeighed")}</span>
                    )}
                  </p>
                </div>
                {isRecycler && can("task.assign") && running && !ticket?.net_weight_kg && (
                  <RegenerateTripLinkButton dispatchId={order.id} taskId={task.id} />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {several && (
        <div data-trips-total="" className="mt-3 rounded-lg bg-muted/40 px-3 py-2">
          <p className="text-sm font-semibold">
            {t("trips.total", { count: weighing?.weighed_trip_count ?? 0 })}
            {": "}
            <span className="tabular">
              {lorryKg(weighing?.total_net_weight_kg, formatter) ?? root("common.emptyValue")}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{t("trips.totalHint")}</p>
        </div>
      )}
    </ShellPanel>
  );
}

/**
 * 称重结果 of an order with several lorries (JB426 walk fix, 「每一车独立关联
 * …地磅单」「所有车次的重量…自动汇总至原有订单编号」): each 第N车 with its own
 * ticket and net weight, and the order's total of the confirmed tickets.
 */
export function OrderTicketList({
  tasks,
  weighing,
}: {
  tasks: WasteCollectionTask[];
  weighing: WasteWeighing;
}) {
  const t = useTranslations("jb426");
  const root = useTranslations();
  const formatter = useFormatter();
  const rows = [...tasks]
    .filter((task) => task.weighing)
    .sort((a, b) => (a.trip_no ?? 0) - (b.trip_no ?? 0));
  return (
    <div data-order-tickets="" className="space-y-3">
      <p className="text-xs font-medium text-muted-foreground">{t("trips.weighTitle")}</p>
      <ul className="divide-y rounded-lg border">
        {rows.map((task) => {
          const ticket = task.weighing!;
          return (
            <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="font-semibold">
                {task.trip_no ? t("tripNo", { no: task.trip_no }) : t("trips.noNumber")}
              </span>
              <span className="tabular">{task.vehicle_plate}</span>
              <TraceLink href={`/weighing/${ticket.session_id}`}>{ticket.session_no}</TraceLink>
              <span className="tabular">
                {t("trips.net")} {lorryKg(ticket.net_weight_kg, formatter) ?? root("common.emptyValue")}
              </span>
              {ticket.ticket_status === "CONFIRMED" ? (
                <PrintTicketButton sessionId={ticket.session_id} sessionNo={ticket.session_no} />
              ) : (
                <span className="text-muted-foreground">{t("trips.waitingConfirm")}</span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-sm font-semibold">
        {t("trips.total", { count: weighing.weighed_trip_count ?? 0 })}
        {": "}
        <span className="tabular">{lorryKg(weighing.total_net_weight_kg, formatter) ?? root("common.emptyValue")}</span>
      </p>
    </div>
  );
}

/** 【加派一车】: one more lorry on the same order, numbered by itself. */
export function AddLorryButton({
  order,
  size = "sm",
}: {
  order: { id: string; dispatch_no: string };
  size?: "sm" | "default";
}) {
  const t = useTranslations("jb426");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant="outline" onClick={() => setOpen(true)}>
        <Plus />
        {t("trips.add")}
      </Button>
      {open && <AddLorryDialog order={order} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddLorryDialog({
  order,
  onClose,
}: {
  order: { id: string; dispatch_no: string };
  onClose: () => void;
}) {
  const t = useTranslations("jb426");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [sent, setSent] = useState(false);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("trips.addTitle", { order: order.dispatch_no })}</DialogTitle>
          <DialogDescription>{t("trips.addDescription")}</DialogDescription>
        </DialogHeader>
        <AssignTripPanel
          load={order}
          assignLabel={t("trips.add")}
          onAssigned={() => {
            setSent(true);
            void queryClient.invalidateQueries({ queryKey: ["dispatches"] });
          }}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {sent ? common("close") : common("cancel")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
