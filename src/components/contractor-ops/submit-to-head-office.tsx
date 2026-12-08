"use client";

/**
 * 【提交总部审批】's window (JB363, 客户 12-07 事项 19 / 22 / 23 / 26).
 *
 *   项目经理确认申请后，点击「提交总部审批」，状态自动更新为「待总部审批」，并通知
 *   总部负责人。总部直接在原有页面审批同一笔记录，无需转发资料或重复创建申请。
 *
 * One window for 垃圾清运 / 废料处理 and 环保材料出场申请: what happens next in a
 * sentence, an optional note, and one button. The record itself moves - the
 * caller's `submit` is the module's `submit_to_head_office`.
 */

import { useMutation } from "@tanstack/react-query";
import { Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { FieldWrapper } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

export function SubmitToHeadOfficeDialog({
  reference,
  module,
  submit,
  onClose,
  onSaved,
}: {
  reference: string;
  /** Which words say what head office does next: 批准或拒绝 / 批准或退回. */
  module: "disposal" | "waste";
  submit: (note: string) => Promise<unknown>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const w = useTranslations("jb363");
  const [note, setNote] = useState("");
  // One sending per press: a double click must not send it twice (the second
  // would come back 「已经不在等项目处理」 right after the first succeeded).
  const sending = useRef(false);
  const save = useMutation({
    mutationFn: () => submit(note.trim()),
    onSuccess: () => onSaved(),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg" data-slot="submit-to-head-office">
        <DialogHeader>
          <DialogTitle>{w("submit.title")}</DialogTitle>
          <DialogDescription>
            {w(module === "waste" ? "submit.bodyWaste" : "submit.bodyDisposal", { reference })}
          </DialogDescription>
        </DialogHeader>
        <FieldWrapper label={w("submit.note")}>
          <Textarea
            value={note}
            maxLength={2000}
            placeholder={w("submit.notePlaceholder")}
            onChange={(event) => setNote(event.target.value)}
          />
        </FieldWrapper>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            {w("submit.cancel")}
          </Button>
          <Button
            data-slot="submit-to-head-office-go"
            disabled={save.isPending}
            onClick={() => {
              if (sending.current) return;
              sending.current = true;
              save.mutate(undefined, {
                onSettled: () => {
                  sending.current = false;
                },
              });
            }}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Send />}
            {w("submit.confirm")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
