"use client";

/**
 * JB346c (客户 12-03 事项 24 「业务闭环」): an application waiting on a
 * consultant who was taken off the project had no way forward. The office now
 * 「改派顾问」 to another consultant with access to the project, or 「撤回申请」
 * with a reason. The server decides when this applies
 * (`consultant_has_access` false while the application waits on him).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, UserRoundCog } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/providers/auth-provider";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import type { ConsultantApplication } from "@/interfaces/consultant-workflow";
import {
  getConsultantGrants,
  reassignApplicationConsultant,
  withdrawConsultantApplication,
} from "@/services/consultant-workflow.service";

const WAITING = ["SUBMITTED", "APPROVED_WITH_REMEDIAL"];

export function strandedApplication(
  application: Pick<ConsultantApplication, "status" | "consultant_has_access">,
): boolean {
  return application.consultant_has_access === false && WAITING.includes(application.status);
}

export function StrandedConsultantPanel({ application }: { application: ConsultantApplication }) {
  const t = useTranslations("jb346c.consultant");
  const { can } = useAuth();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState("");
  const stranded = strandedApplication(application) && can("consultant.submit");
  const grants = useQuery({
    queryKey: ["consultant-grants", application.project],
    queryFn: () => getConsultantGrants(application.project),
    enabled: stranded,
  });
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["consultant-application", application.id] });
  const reassign = useMutation({
    mutationFn: () => reassignApplicationConsultant(application.id, chosen),
    onSuccess: () => {
      toast.success(t("reassigned"));
      setChosen("");
      void refresh();
    },
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawConsultantApplication(application.id, reason.trim()),
    onSuccess: () => {
      toast.success(t("withdrawn"));
      setWithdrawing(false);
      setReason("");
      void refresh();
    },
  });
  if (!stranded) return null;
  const others = (grants.data ?? []).filter((grant) => grant.consultant !== application.consultant);
  return (
    <div data-slot="stranded-consultant" className="space-y-3 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
      <p>{t("noAccess", { name: application.consultant_name })}</p>
      {grants.isError ? <QueryFailedNote query={grants} what={t("choose")} /> : null}
      <select
        className="native-control w-full"
        value={chosen}
        onChange={(event) => setChosen(event.target.value)}
        aria-label={t("choose")}
      >
        <option value="">{t("choose")}</option>
        {others.map((grant) => (
          <option key={grant.id} value={grant.consultant}>
            {grant.consultant_name} · {grant.organization_name}
          </option>
        ))}
      </select>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button
          className="min-h-11"
          disabled={!chosen || reassign.isPending}
          disabledReason={others.length === 0 ? t("noneToChoose") : t("choose")}
          onClick={() => reassign.mutate()}
        >
          <UserRoundCog />
          {t("reassign")}
        </Button>
        <Button className="min-h-11" variant="outline-destructive" onClick={() => setWithdrawing(true)}>
          <RotateCcw />
          {t("withdraw")}
        </Button>
      </div>
      <ConfirmDialog
        open={withdrawing}
        onOpenChange={(open) => {
          setWithdrawing(open);
          if (!open) setReason("");
        }}
        title={t("withdrawTitle")}
        description={t("withdrawDescription")}
        confirmLabel={t("withdraw")}
        confirmIcon={RotateCcw}
        isPending={withdraw.isPending}
        reason={reason}
        onReasonChange={setReason}
        reasonRequired
        onConfirm={() => withdraw.mutate()}
      />
    </div>
  );
}
