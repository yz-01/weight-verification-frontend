"use client";

/**
 * JB346c (客户 12-03 事项 24 「业务闭环」): a 扣杂 the producer sent back for
 * a 复检 sat with nothing the recycler could do, and an open claim blocks the
 * settlement. The recycler now 修改 it (the producer is asked again) or
 * 撤回 it (it counts for nothing and blocks nothing). The server decides who
 * may and when; these are the two dialogs.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilLine, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { Deduction } from "@/interfaces/recycler";
import { reviseDeduction, withdrawDeduction } from "@/services/recycler.service";

export function RecheckActions({
  deduction,
  onDone,
}: {
  deduction: Deduction;
  /** JB409: the 地磅单 page reloads itself after a change. */
  onDone?: () => void;
}) {
  const t = useTranslations("jb346c.deduction");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const [revising, setRevising] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [weight, setWeight] = useState(deduction.weight_kg);
  const [reason, setReason] = useState("");
  const done = (message: string) => {
    toast.success(message);
    setRevising(false);
    setWithdrawing(false);
    setReason("");
    void queryClient.invalidateQueries({ queryKey: ["deductions"] });
    onDone?.();
  };
  const revise = useMutation({
    mutationFn: () => reviseDeduction(deduction.id, weight, reason.trim()),
    onSuccess: () => done(t("revised")),
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawDeduction(deduction.id, reason.trim()),
    onSuccess: () => done(t("withdrawn")),
  });
  return (
    <>
      {deduction.state === "RECHECK" && (
        <Button size="sm" variant="outline" onClick={() => setRevising(true)}>
          <PencilLine className="size-3.5" />
          {t("revise")}
        </Button>
      )}
      <Button size="sm" variant="outline-destructive" onClick={() => setWithdrawing(true)}>
        <Undo2 className="size-3.5" />
        {t("withdraw")}
      </Button>
      <Dialog open={revising} onOpenChange={setRevising}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("reviseTitle")}</DialogTitle>
            <DialogDescription>{t("reviseDescription")}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <FieldWrapper label={t("weight")} required>
              <Input
                inputMode="decimal"
                value={weight}
                onChange={(event) => setWeight(event.target.value)}
              />
            </FieldWrapper>
            <FieldWrapper label={t("reason")} required>
              <Textarea value={reason} onChange={(event) => setReason(event.target.value)} />
            </FieldWrapper>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevising(false)}>
              {common("cancel")}
            </Button>
            <Button
              requires={[
                [weight, t("weight")],
                [reason.trim(), t("reason")],
              ]}
              disabled={revise.isPending}
              onClick={() => revise.mutate()}
            >
              {t("revise")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={withdrawing}
        onOpenChange={(open) => {
          setWithdrawing(open);
          if (!open) setReason("");
        }}
        title={t("withdrawTitle")}
        description={t("withdrawDescription")}
        confirmLabel={t("withdraw")}
        confirmIcon={Undo2}
        isPending={withdraw.isPending}
        reason={reason}
        onReasonChange={setReason}
        reasonRequired
        onConfirm={() => withdraw.mutate()}
      />
    </>
  );
}
