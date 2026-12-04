"use client";

/**
 * 「发送记录」 of one business record (JB65, 客户 10-29 事项 3 第 4 点): 「在业务
 * 详情页面增加「发送记录」，显示该业务资料曾经发送给谁、什么时候发送、通过什么
 * 方式发送。支持查看多次发送历史。」
 *
 * Every send of the record, newest first: to whom (name, company, phone or
 * email), how, by whom, and its three states with their times (JB178,
 * `SendStates`) - with 「标记为已发送」 on one not yet confirmed. Drawn once in the record detail
 * frame (`record-detail-shell.tsx`), so every record kind has it; a detail
 * outside the frame draws it itself.
 *
 * The desktop only: the phone neither sends through the log nor reads it.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Link2Off } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { toast } from "sonner";

import { PlatformClosedNote } from "@/components/platform-access/closed";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { FILE_SHARES_KEY } from "@/components/shared/send-recipient";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { SendStates } from "@/components/shared/send-states";
import { Button } from "@/components/ui/button";
import type { FileShare } from "@/interfaces/file-action";
import { cn } from "@/lib/utils";
import { confirmFileShare, getRecordShares, signsFileActions, stopShareLink } from "@/services/file-action.service";

/**
 * The record a detail is showing, for a send made inside it that does not
 * name the record itself - a photograph sent from the photo viewer - so it
 * still lands in that record's 发送记录. Set by the record detail frame.
 */
const RecordSendTargetContext = createContext<{ recordKind: string; recordId: string } | null>(null);
export const RecordSendTargetProvider = RecordSendTargetContext.Provider;
export function useRecordSendTarget() {
  return useContext(RecordSendTargetContext);
}

/** The query of one record's 发送记录. */
export function recordSharesKey(recordKind: string, recordId: string) {
  return [...FILE_SHARES_KEY, "record", recordKind, recordId] as const;
}

/** Newest first, whatever order they came in. */
export function newestFirst<T extends { created_at: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

/**
 * One send, as a line of 发送记录: shared with an evidence package's own
 * 发送记录 (`SendLog`), which lists its in-system sends beside these.
 */
export function ShareLine({
  share,
  onMark,
  marking,
  extra,
  onStopped,
}: {
  share: FileShare;
  onMark?: (id: string) => void;
  marking?: boolean;
  /** What else the caller says of it (a package's round). */
  extra?: React.ReactNode;
  /** The caller's own reload after 「停用链接」 (a package's 发送记录 comes with the package). */
  onStopped?: () => void;
}) {
  const t = useTranslations("fileActions.send");
  const tStop = useTranslations("jb346c.stopLink");
  const common = useTranslations("common");
  const confirmed = share.status === "CONFIRMED";
  return (
    <div className="space-y-1" data-share-row={share.status}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{share.recipient_name || "—"}</span>
        {share.recipient_company ? <span className="text-sm">{share.recipient_company}</span> : null}
      </div>
      <p className="text-sm">
        {t(share.method)}
        {" · "}
        {share.recipient_contact || <span className="text-muted-foreground">{t("log.noContact")}</span>}
        {extra ? <> · {extra}</> : null}
      </p>
      {share.file_name ? <p className="break-all text-xs text-muted-foreground">{share.file_name}</p> : null}
      <p className="text-xs text-muted-foreground">{t("states.sender", { name: share.sent_by_name || "—" })}</p>
      {/* JB178: 分享链接已生成 · 已打开 WhatsApp · 实际发送, each with its time. */}
      <SendStates share={share} />
      {/* JB346c 「停用链接」: stopped, or the sender / head office may stop it. */}
      {share.link_stopped_at ? (
        <p className="text-xs font-medium text-destructive" data-link-stopped>
          {tStop("stopped")}
        </p>
      ) : share.may_stop_link ? (
        <StopLinkButton share={share} onStopped={onStopped} />
      ) : null}
      {confirmed ? null : onMark ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-1"
          data-mark-sent
          disabled={marking}
          disabledReason={common("saving")}
          onClick={() => onMark(share.id)}
        >
          {t("log.markSent")}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * 「停用链接」 (JB346c, 客户 12-03 事项 24 「业务闭环」): a link sent to the
 * wrong number, or no longer meant to be read, stops opening at once - it
 * then answers as an expired link. The sender and head office are offered it.
 */
function StopLinkButton({ share, onStopped }: { share: FileShare; onStopped?: () => void }) {
  const t = useTranslations("jb346c.stopLink");
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const stop = useMutation({
    mutationFn: () => stopShareLink(share.id),
    onSuccess: () => {
      toast.success(t("done"));
      setAsking(false);
      void queryClient.invalidateQueries({ queryKey: FILE_SHARES_KEY });
      void queryClient.invalidateQueries({ queryKey: ["file-actions"] });
      onStopped?.();
    },
  });
  return (
    <>
      <Button size="sm" variant="outline-destructive" className="mt-1" data-stop-link onClick={() => setAsking(true)}>
        <Link2Off />
        {t("action")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("title")}
        description={t("description")}
        confirmLabel={t("action")}
        confirmIcon={Link2Off}
        isPending={stop.isPending}
        onConfirm={() => stop.mutate()}
      />
    </>
  );
}

/** 「标记为已发送」, refreshing every 发送记录 and the operation log after. */
export function useMarkSent(onDone?: () => void) {
  const t = useTranslations("fileActions.send");
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (share: string) => confirmFileShare(share),
    onSuccess: () => {
      toast.success(t("confirmed"));
      void queryClient.invalidateQueries({ queryKey: FILE_SHARES_KEY });
      void queryClient.invalidateQueries({ queryKey: ["file-actions"] });
      onDone?.();
    },
  });
}

export function RecordSendLog({
  recordKind,
  recordId,
  className,
  platformHidden = false,
}: {
  recordKind: string;
  recordId: string | null | undefined;
  className?: string;
  /**
   * JB220: on an MSE screen, the customer has not opened 「允许 MSE 查看」, so
   * only MSE's own sends are listed - said, so an empty log is not read as
   * 「从来没发过」.
   */
  platformHidden?: boolean;
}) {
  const office = signsFileActions();
  if (!recordId || !office) return null;
  return <RecordSendLogPanel recordKind={recordKind} recordId={recordId} className={className} platformHidden={platformHidden} />;
}

function RecordSendLogPanel({
  recordKind,
  recordId,
  className,
  platformHidden,
}: {
  recordKind: string;
  recordId: string;
  className?: string;
  platformHidden: boolean;
}) {
  const t = useTranslations("fileActions.send");
  const shares = useQuery({
    queryKey: recordSharesKey(recordKind, recordId),
    queryFn: () => getRecordShares(recordKind, recordId),
  });
  const mark = useMarkSent();
  const rows = newestFirst(shares.data ?? []);
  return (
    <section
      className={cn("surface-panel min-w-0 rounded-xl p-4", className)}
      aria-label={t("log.title")}
      data-record-send-log
    >
      <h3 className="panel-title mb-3">{t("log.title")}</h3>
      <PlatformClosedNote hidden={platformHidden} className="mb-3" />
      <QueryFailedNote query={shares} what={t("log.what")} />
      {shares.isSuccess && rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("log.empty")}</p>
      ) : null}
      {rows.length > 0 ? (
        <ul className="space-y-2">
          {rows.map((share) => (
            <li key={share.id} className="rounded-lg border p-3">
              <ShareLine share={share} onMark={(id) => mark.mutate(id)} marking={mark.isPending} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
