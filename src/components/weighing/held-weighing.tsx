"use client";

/**
 * A weighing that was not normal (12-30). The weight is kept and counts for
 * nothing until the recycler's own 公司管理员 passes it; a normal weighing never
 * shows any of this (客户 12-17 事项 5 / 6: no person in a normal weighing).
 * There is nowhere to type a weight, and the builder reads who passed it and why.
 */

import { useMutation } from "@tanstack/react-query";
import { Ban, CheckCircle2, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import type { WeighTicket, WeighTicketPass } from "@/interfaces/weigh-ticket";
import { useDateFormat } from "@/lib/dates";
import { reviewHeldWeighing } from "@/services/weighing.service";

/** Which passes wait and why, with 通过 / 作废 for who may decide. */
export function HeldPanel({ ticket, onChanged }: { ticket: WeighTicket; onChanged: () => void }) {
  const t = useTranslations();
  const formatter = useFormatter();
  const [decision, setDecision] = useState<"PASS" | "VOID" | null>(null);
  const [reason, setReason] = useState("");
  const review = useMutation({
    mutationFn: (value: "PASS" | "VOID") => reviewHeldWeighing(ticket.id, value, reason.trim()),
    onSuccess: () => {
      setDecision(null);
      setReason("");
      onChanged();
    },
  });
  // Opened from an empty pass with no loaded one yet, the page's one pass is it.
  const passes: { key: "GROSS" | "TARE"; pass: WeighTicketPass }[] = [
    { key: ticket.direction, pass: ticket.gross_pass },
    ...(ticket.tare_pass ? [{ key: "TARE" as const, pass: ticket.tare_pass }] : []),
  ];
  const held = passes.filter(({ pass }) => pass.held);
  if (held.length === 0) return null;
  const mayDecide = Boolean(ticket.actions.review?.allowed);
  return (
    <div
      data-held-weighing=""
      className="mx-6 mb-4 space-y-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-3 text-sm"
    >
      <p className="flex items-center gap-2 text-base font-semibold text-warning">
        <TriangleAlert className="size-4 shrink-0" />
        {t("heldWeighing.title")}
      </p>
      <ul className="space-y-1">
        {held.map(({ key, pass }) => (
          <li key={key} data-held-pass={key}>
            <span className="font-medium">{t(`weighing.direction.${key}`)}</span>{" "}
            <span className="tabular font-semibold">
              {formatter.number(Number(pass.weight_kg), { maximumFractionDigits: 0 })} kg
            </span>
            {" · "}
            {t("heldWeighing.findings")}：
            {(pass.findings ?? []).map((code) => t(`weighing.anomaly.${code}`)).join("、")}
          </li>
        ))}
      </ul>
      <p>{t(mayDecide ? "heldWeighing.adminHint" : "heldWeighing.otherHint")}</p>
      {mayDecide && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setDecision("PASS")}>
            <CheckCircle2 className="h-4 w-4" />
            {t("heldWeighing.pass")}
          </Button>
          <Button size="sm" variant="outline-destructive" onClick={() => setDecision("VOID")}>
            <Ban className="h-4 w-4" />
            {t("heldWeighing.void")}
          </Button>
        </div>
      )}
      <ConfirmDialog
        open={decision !== null}
        onOpenChange={(open) => !open && setDecision(null)}
        title={t(decision === "VOID" ? "heldWeighing.voidTitle" : "heldWeighing.passTitle")}
        description={t(decision === "VOID" ? "heldWeighing.voidDescription" : "heldWeighing.passDescription")}
        confirmLabel={t(decision === "VOID" ? "heldWeighing.void" : "heldWeighing.pass")}
        confirmIcon={decision === "VOID" ? Ban : CheckCircle2}
        variant={decision === "VOID" ? "destructive" : "default"}
        isPending={review.isPending}
        reason={reason}
        onReasonChange={setReason}
        reasonRequired
        reasonLabel={t("weighing.confirmDialog.reasonLabel")}
        onConfirm={() => decision && review.mutate(decision)}
      />
    </div>
  );
}

/** 「人工通过」 under a pass's weight: who, when, why - for both sides. */
export function ReleasedNote({ pass }: { pass: WeighTicketPass }) {
  const t = useTranslations();
  const df = useDateFormat();
  if (!pass.released) return null;
  return (
    <div data-released-weighing="" className="rounded-md border border-warning/40 bg-warning/10 px-2 py-1.5 text-xs">
      <p className="font-medium text-warning">
        {t("heldWeighing.released")}：{pass.released.by} · {df.dateTime(pass.released.at)}
      </p>
      <p>
        {t("heldWeighing.findings")}：{(pass.findings ?? []).map((code) => t(`weighing.anomaly.${code}`)).join("、")}
      </p>
      <p>
        {t("weighing.confirmDialog.reasonLabel")}：{pass.released.reason}
      </p>
      {pass.released.same_person && <p>{t("heldWeighing.samePerson")}</p>}
    </div>
  );
}
