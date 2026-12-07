"use client";

/**
 * 【提交总部审批】 and 「待总部审批」 (JB367, JB369–JB374; 客户 12-07 事项22–27).
 *
 * 事项23: 「项目经理确认申请后，点击「提交总部审批」，状态自动更新为「待总部审批」，并通知
 * 总部负责人。总部直接在原有页面审批同一笔记录，无需转发资料或重复创建申请。」
 *
 * One button for 材料出场, 设备退场 and 杂费报销 (MR keeps its own, with the
 * 「选总部审批人」 select): it asks once - a note is optional - and sends the
 * same record to head office. The note under a waiting record says who sent
 * it and when, on the project's and head office's side alike.
 */

import { useMutation } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { FieldWrapper } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/interfaces/api";
import { useDateFormat } from "@/lib/dates";
import type { HeadOfficeFields } from "@/lib/head-office-approval";

export function SubmitToHeadOfficeButton({
  onSubmit,
  disabled = false,
  disabledReason,
}: {
  /** Sends the record on; the note may be empty. */
  onSubmit: (note: string) => Promise<unknown>;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const t = useTranslations("jb369");
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const send = useMutation({
    mutationFn: () => onSubmit(note.trim()),
    onSuccess: () => {
      setOpen(false);
      setNote("");
      setError("");
    },
    onError: (failure) => setError(failure instanceof ApiError ? failure.message : t("failed")),
  });
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || send.isPending}
        disabledReason={disabledReason}
        onClick={() => setOpen(true)}
        data-slot="submit-to-head-office"
      >
        <Send />
        {t("submit")}
      </Button>
      <Dialog open={open} onOpenChange={(next) => !send.isPending && setOpen(next)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("submit")}</DialogTitle>
            <DialogDescription>{t("confirm")}</DialogDescription>
          </DialogHeader>
          <FieldWrapper label={t("note")}>
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
          </FieldWrapper>
          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-2 py-1.5 text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" disabled={send.isPending} onClick={() => setOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={send.isPending} onClick={() => send.mutate()} data-slot="submit-to-head-office-confirm">
              <Send />
              {t("submit")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** 「X 于 时间 提交总部审批，等待总部审批。」 under a record waiting for head office. */
export function PendingHeadOfficeNote({
  row,
}: {
  row: Pick<HeadOfficeFields, "submitted_to_head_office_by_name" | "submitted_to_head_office_at"> & {
    submitted_to_head_office_note?: string | null;
  };
}) {
  const t = useTranslations("jb369");
  const df = useDateFormat();
  const by = row.submitted_to_head_office_by_name;
  const at = row.submitted_to_head_office_at;
  return (
    <div className="space-y-1 rounded-md border border-warning/25 bg-warning/5 px-2 py-1.5 text-xs" data-slot="pending-head-office">
      <p>{by && at ? t("waiting", { by, at: df.dateTime(at) }) : t("waitingNoName")}</p>
      {row.submitted_to_head_office_note ? (
        <p className="text-muted-foreground">{t("noteShown", { note: row.submitted_to_head_office_note })}</p>
      ) : null}
    </div>
  );
}
