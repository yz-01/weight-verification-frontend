"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, Loader2, MessageCircle, QrCode, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { QRCodeCanvas } from "qrcode.react";
import { useState } from "react";
import { toast } from "sonner";

import {
  DEFAULT_LINK_RULE,
  LinkRuleFields,
  linkRuleIsComplete,
  linkRulePayload,
  type LinkRuleValue,
} from "@/components/tasks/trip-crew";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { DriverTaskDetail } from "@/interfaces/recycler";
import { useDateFormat } from "@/lib/dates";
import { whatsappShareUrl } from "@/lib/driver-link";
import { getTasks, sendTaskLink } from "@/services/recycler.service";

/**
 * The trip's link, ready to hand to the driver: copy, scan or WhatsApp.
 *
 * Headed by the order number, and the share message leads with it too - the
 * link belongs to that order (「链接会绑定那个订单编号」). The link is shown
 * only here, straight after it was made; the server keeps only its hash.
 */
export function TripLinkShare({
  task,
  linkUrl,
}: {
  task: Pick<DriverTaskDetail, "dispatch_no" | "task_no" | "driver_name" | "driver_phone" | "link" | "trip_no">;
  linkUrl: string;
}) {
  const t = useTranslations("tasks.link");
  const lorry = useTranslations("jb426");
  const df = useDateFormat();
  const [copied, setCopied] = useState(false);
  const order = task.dispatch_no ?? task.task_no;
  const message = t("shareMessage", { order, url: linkUrl });

  return (
    <div className="grid gap-4 sm:grid-cols-[12.5rem_minmax(0,1fr)]">
      <div className="grid content-start justify-center gap-2">
        <div className="grid size-50 place-items-center rounded-lg border bg-paper p-2">
          <QRCodeCanvas value={linkUrl} size={180} level="H" marginSize={1} title={t("qrTitle")} />
        </div>
        <p className="tabular text-center text-sm font-semibold">{order}</p>
      </div>
      <div className="min-w-0 space-y-4">
        <div className="rounded-lg border bg-muted/30 px-3 py-2">
          <p className="text-xs text-muted-foreground">{t("order")}</p>
          <p className="tabular text-lg font-semibold">
            {order}
            {/* JB426 (客户 12-15 事项 5 「系统自动按照第1车、第2车、第3车依次编号」). */}
            {task.trip_no ? <span data-trip-no=""> · {lorry("tripNo", { no: task.trip_no })}</span> : null}
          </p>
          <p className="text-sm text-muted-foreground">
            {[task.driver_name, task.driver_phone].filter(Boolean).join(" · ")}
          </p>
        </div>
        <FieldWrapper label={t("link")}>
          <div className="flex items-start gap-2 rounded-lg border bg-muted/30 p-3">
            <code className="min-w-0 flex-1 break-all text-xs leading-5">{linkUrl}</code>
            <Button
              size="icon-sm"
              variant="outline"
              title={t("copy")}
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(message)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false));
              }}
            >
              {copied ? <CheckCircle2 /> : <Copy />}
            </Button>
          </div>
        </FieldWrapper>
        {task.link && (
          <p className="text-sm">
            {t(`rule.${task.link.close_rule}`, { days: task.link.idle_days ?? 7 })}
            {task.link.expires_at && (
              <span className="text-muted-foreground">
                {" · "}
                {t("expiresAt", { date: df.dateTime(task.link.expires_at) })}
              </span>
            )}
          </p>
        )}
        <p className="text-xs text-muted-foreground">{t("onePhone")}</p>
        <Button asChild className="w-full">
          <a
            href={whatsappShareUrl(task.driver_phone ?? "", message)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle />
            {t("whatsapp")}
          </a>
        </Button>
      </div>
    </div>
  );
}

/** The link straight after a trip was assigned. */
export function TripLinkDialog({
  task,
  linkUrl,
  onClose,
}: {
  task: DriverTaskDetail;
  linkUrl: string;
  onClose: () => void;
}) {
  const t = useTranslations("tasks.link");
  const common = useTranslations("common");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("readyTitle")}</DialogTitle>
          <DialogDescription>{t("readyDescription")}</DialogDescription>
        </DialogHeader>
        <TripLinkShare task={task} linkUrl={linkUrl} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {common("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 「发送链接」 / 「重新发送链接」 on a running trip.
 *
 * Also how a trip rostered before links existed gets one. Sending again makes
 * a new link and the old one stops working at once - the way to recover a
 * link forwarded to the wrong chat, or a driver who changed phones.
 */
export function SendTripLinkDialog({
  task,
  onClose,
}: {
  task: DriverTaskDetail;
  onClose: () => void;
}) {
  const t = useTranslations("tasks.link");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [rule, setRule] = useState<LinkRuleValue>(DEFAULT_LINK_RULE);
  const send = useMutation({
    mutationFn: () => sendTaskLink(task.id, linkRulePayload(rule)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const issued = send.data;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {issued ? t("readyTitle") : task.link ? t("resend") : t("send")}
          </DialogTitle>
          <DialogDescription>
            {issued ? t("readyDescription") : task.link ? t("resendDescription") : t("sendDescription")}
          </DialogDescription>
        </DialogHeader>
        {issued?.link_url ? (
          <TripLinkShare task={issued} linkUrl={issued.link_url} />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <LinkRuleFields value={rule} onChange={setRule} />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {issued ? common("close") : common("cancel")}
          </Button>
          {!issued && (
            <Button
              disabled={send.isPending}
              onClick={() => {
                if (!linkRuleIsComplete(rule)) {
                  toast.error(t("idleDaysHint"));
                  return;
                }
                send.mutate();
              }}
            >
              <Send />
              {task.link ? t("resend") : t("send")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * JB421 (客户 12-14b 事项 9): 「允许回收商在称重完成前重新生成司机链接及二维码，
 * 原有链接自动失效，订单编号及已有业务记录保持不变」.
 *
 * On the order itself (回收订单 window and the order page): the order's running
 * trip gets a new link and QR code after one confirmation that says the old
 * link stops working. The trip, its steps, photos and GPS stay as they are;
 * the server refuses once the order is weighed or cancelled.
 */
export function RegenerateTripLinkButton({
  dispatchId,
  taskId,
  size = "sm",
}: {
  dispatchId: string;
  /**
   * JB426 (客户 12-15 事项 5 「每一车独立关联…司机链接」): on an order with
   * several lorries, the lorry (第N车) whose link is made again.
   */
  taskId?: string;
  size?: "sm" | "default";
}) {
  const t = useTranslations("jb421.link");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant="outline" onClick={() => setOpen(true)}>
        <QrCode />
        {t("action")}
      </Button>
      {open && (
        <RegenerateTripLinkDialog dispatchId={dispatchId} taskId={taskId} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function RegenerateTripLinkDialog({
  dispatchId,
  taskId,
  onClose,
}: {
  dispatchId: string;
  taskId?: string;
  onClose: () => void;
}) {
  const t = useTranslations("jb421.link");
  const link = useTranslations("tasks.link");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const lorry = useTranslations("jb426");
  const trip = useQuery({
    queryKey: ["tasks", "running-for-dispatch", dispatchId, taskId ?? ""],
    queryFn: () =>
      taskId
        ? getTasks({ dispatch: dispatchId, running: "true", page_size: 50 })
        : getTasks({ dispatch: dispatchId, running: "true", page_size: 1 }),
  });
  const task = taskId
    ? trip.data?.results.find((row) => row.id === taskId)
    : trip.data?.results[0];
  const make = useMutation({
    mutationFn: () => sendTaskLink(task!.id, linkRulePayload(DEFAULT_LINK_RULE)),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const issued = make.data;

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{issued ? link("readyTitle") : t("title")}</DialogTitle>
          <DialogDescription>
            {issued ? link("readyDescription") : t("description")}
          </DialogDescription>
        </DialogHeader>
        {issued?.link_url ? (
          <TripLinkShare task={issued} linkUrl={issued.link_url} />
        ) : trip.isLoading ? (
          <p className="text-sm text-muted-foreground">{common("loading")}</p>
        ) : trip.isError ? (
          <QueryFailedNote query={trip} what={t("what")} />
        ) : !task ? (
          <p data-no-running-trip="" className="rounded-lg bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            {t("noTrip")}
          </p>
        ) : (
          <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm">
            <p className="font-medium">{t("warning")}</p>
            <p className="mt-1 text-muted-foreground">
              {[
                task.dispatch_no ?? task.task_no,
                taskId && task.trip_no ? lorry("tripNo", { no: task.trip_no }) : null,
                task.driver_name,
                task.vehicle_plate,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {issued ? common("close") : common("cancel")}
          </Button>
          {!issued && task && (
            <Button disabled={make.isPending} onClick={() => make.mutate()}>
              {make.isPending ? <Loader2 className="animate-spin" /> : <QrCode />}
              {t("confirm")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
