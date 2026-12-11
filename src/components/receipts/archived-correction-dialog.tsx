"use client";

/**
 * 「授权更正」 of an archived 材料进场 (JB341, 客户 12-03 事项 16).
 *
 * 「已归档的MI允许授权人员更正材料名称、规格、数量、遗漏材料及错误的MR关联，通过六位数
 * 密码确认。」「更正后，系统必须自动重新计算材料累计数量、尚未收货数量、材料成本、MR执行
 * 状态及通知提醒。」「保留更正前后的数据、更正原因、操作人及时间，确保完整追溯，不得重复
 * 累计。」
 *
 * One window: the materials (as 「+ 增加材料」 - change one, add a missing one,
 * take a wrong one off; line 1 is changed, not removed), the MR links (the
 * picker marks the MRs holding these materials 「推荐」 and greys the ones
 * holding none), the reason, then the PIN the client asks for every signed
 * save. The server holds every rule and records each change as 更正.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info, Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";

import { RequestLinkPicker, useRequestsOff } from "@/components/material-requests/request-links";
import { FormFooterError } from "@/components/shared/form-shell";
import { MaterialLinesEditor, useMaterialCatalogue } from "@/components/shared/material-lines";
import { FieldWrapper, LoadFailed } from "@/components/shared/page-primitives";
import { recordClosureKey } from "@/components/shared/record-closure";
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
import { useSeesAmounts } from "@/hooks/use-sees-amounts";
import type { MaterialReceiptDetail } from "@/interfaces/contractor";
import { linesRefusal } from "@/lib/correction-refusal";
import { draftsFromReceiptLines, lineProblems, receiptLinesPayload } from "@/lib/material-lines";
import {
  correctArchivedReceipt,
  getRecordRequestLinks,
  recordRequestLinksKey,
} from "@/services/material-request-link.service";

export function ArchivedCorrectionDialog({
  receipt,
  onClose,
}: {
  receipt: MaterialReceiptDetail;
  onClose: () => void;
}) {
  const t = useTranslations("jb337.correct");
  const common = useTranslations("common");
  const queryClient = useQueryClient();
  const stored = receipt.lines ?? [];
  const [lines, setLines] = useState(() => draftsFromReceiptLines(stored));
  const [chosen, setChosen] = useState<string[] | null>(null);
  // JB406: MR／其他申请 off - no 关联申请 here, and the links stay as they are.
  const requestsOff = useRequestsOff();
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const seesAmounts = useSeesAmounts();
  const eventId = useRef<string | null>(null);
  // query-failure: the editor below reads the same query and says when it fails.
  const catalogue = useMaterialCatalogue(receipt.project ?? "", receipt.id);
  const materials = useMemo(() => catalogue.data?.materials ?? [], [catalogue.data]);
  const storedIds = stored.map((line) => line.id).filter((id): id is string => Boolean(id));
  const complete = lines.every(
    (line) => lineProblems(line, materials, { stored: Boolean(line.id && storedIds.includes(line.id)) }).length === 0,
  );
  // The links it has now: the picker starts from them.
  const links = useQuery({
    queryKey: recordRequestLinksKey("MATERIAL_RECEIPT", receipt.id),
    queryFn: () => getRecordRequestLinks("MATERIAL_RECEIPT", receipt.id),
  });
  const current = links.data?.links ?? [];
  const value = chosen ?? current.map((link) => link.id);
  // What the MR list judges each MR by: the materials as they will be.
  const fitMaterials = useMemo(
    () =>
      receiptLinesPayload(lines, materials)
        .filter((line) => line.category || line.material_name)
        .map((line) => ({
          category: line.category ?? "",
          material_name: line.material_name,
          specification: line.material_specification,
          unit: line.unit,
        })),
    [lines, materials],
  );

  const save = useMutation({
    mutationFn: () => {
      eventId.current ??= crypto.randomUUID();
      return correctArchivedReceipt(receipt.id, {
        lines: receiptLinesPayload(lines, materials),
        requests: requestsOff ? undefined : value,
        reason: reason.trim(),
        client_event_id: eventId.current,
      });
    },
    onSuccess: () => {
      // Everything that reads the delivery or what it counts for.
      for (const key of [
        ["receipts"],
        ["record-corrections"],
        ["project-categories"],
        ["category-management"],
        ["material-request-links"],
        ["material-requests"],
      ]) {
        void queryClient.invalidateQueries({ queryKey: key });
      }
      void queryClient.invalidateQueries({ queryKey: recordClosureKey("MATERIAL_RECEIPT", receipt.id) });
      onClose();
    },
    onError: (failure) => {
      // A fresh attempt after a refusal is a new correction.
      eventId.current = null;
      setError(linesRefusal(failure, t("saveFailed")));
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl" data-archived-correction>
        <DialogHeader>
          <DialogTitle>{t("title", { reference: receipt.receipt_no })}</DialogTitle>
          <DialogDescription>{t("help")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FieldWrapper label={t("materials")} required>
            <MaterialLinesEditor
              project={receipt.project ?? ""}
              lines={lines}
              onChange={(next) => {
                setError("");
                setLines(next);
              }}
              money={seesAmounts}
              keepFirst
              storedIds={storedIds}
              receipt={receipt.id}
            />
          </FieldWrapper>
          {!requestsOff && (
            <FieldWrapper label={t("requests")}>
              {links.isError ? (
                // Without its current links the window cannot say what changes.
                <LoadFailed what={t("requests")} onRetry={() => void links.refetch()} className="p-3" />
              ) : (
                <RequestLinkPicker
                  project={receipt.project ?? ""}
                  value={value}
                  onChange={(next) => {
                    setError("");
                    setChosen(next);
                  }}
                  disabled={save.isPending || links.isLoading}
                  pinned={current}
                  materials={fitMaterials}
                />
              )}
            </FieldWrapper>
          )}
          <FieldWrapper label={t("reason")} required>
            <Textarea rows={2} maxLength={2000} value={reason} onChange={(event) => setReason(event.target.value)} />
          </FieldWrapper>
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            {t("recomputed")}
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {common("cancel")}
          </Button>
          <Button
            type="button"
            requires={[
              [complete, t("materials")],
              [reason.trim(), t("reason")],
            ]}
            disabled={save.isPending || links.isLoading || links.isError}
            onClick={() => save.mutate()}
          >
            <Save className="size-4" />
            {t("save")}
          </Button>
          <FormFooterError message={error} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
