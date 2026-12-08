"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/providers/auth-provider";

import { FileActionButtons, FileActionMenu } from "@/components/shared/file-actions";
import type { CorrectionHistoryKind } from "@/interfaces/record-correction";
import { recordTarget } from "@/lib/record-routes";
import { absoluteUrl } from "@/lib/share";
import { recordPdfFile, type RecordPdfKind } from "@/services/contractor-ops.service";
import { listRecordCorrections } from "@/services/record-corrections.service";

/** The kinds whose history can say there is an earlier version (J1-21). */
const VERSIONED: ReadonlySet<string> = new Set<CorrectionHistoryKind>([
  "MATERIAL_RECEIPT", "MATERIAL_OUTGOING", "EQUIPMENT_MOVEMENT", "PROGRESS", "HAZARD",
  "FIELD_TASK", "SUNDRY_CLAIM", "GATE_INCIDENT", "WASTE_OUTGOING", "DISPOSAL_REQUEST",
]);

/**
 * This one record as a PDF, from the top right of its detail (T-386, D-267):
 * 预览 · 打印 · 导出 · 发送, the same four every exported file has
 * (PDF 统一操作规则, 2026-10-10).
 *
 * The customer and Lucas: 「每个模块都是一样可以单独导出」, and D12: 「单条资料
 * 仍可单独 Preview／打印／下载／导出」 - archived or not, since a locked record
 * is still there to be read. One component for every detail, so they cannot
 * drift apart; the four actions themselves are `FileActionButtons`, shared
 * with every list and report export.
 *
 * Each action fetches the record's PDF once and works on those bytes, so the
 * preview is what prints, saves and sends. 发送 hands the PDF itself to the
 * phone's share sheet (2026-10 C11: 「退场记录能拿出去当证据」); where there is
 * none, the file is downloaded to attach, with the record's link beside it.
 *
 * The PDF is the record's complete evidence (2026-10-10, 审批证据完整性):
 * the form, its photographs, every attachment's content (Word, Excel and PDF
 * turned into printable pages), the approval history with signatures and
 * the conversation, all tied to this one record - labelled 「完整证据 PDF」
 * so it is not mistaken for the bare form.
 *
 * No permission gate here beyond the one that opened the detail: the server
 * decides who can see the record, and a refusal is toasted by the service.
 * Nothing is drawn for a record that has no id yet.
 */
/**
 * 预览 / 打印 / 导出 / 发送 are the office's (Lucas 11-05: 「手机端不需要可以预览
 * 导出pdf的，这些都只是属于后台而已」): a phone account is offered none of them,
 * wherever a record window or the photo viewer puts them.
 */
export function RecordExportButton(props: Parameters<typeof RecordExportButtons>[0]) {
  const { user } = useAuth();
  if (user?.is_field_staff) return null;
  return <RecordExportButtons {...props} />;
}

function RecordExportButtons({
  kind,
  recordId,
  reference,
  href: givenHref,
  blockedReason,
  layout = "buttons",
  platformCompany,
  noHistory = false,
}: {
  kind: RecordPdfKind;
  recordId: string | null | undefined;
  reference: string;
  /** Where the record opens, for a kind `recordTarget` does not route (H16). */
  href?: string;
  /** JB25: set while the record is not confirmed - preview only, with this reason. */
  blockedReason?: string;
  /**
   * `menu`: each PDF one button with its four actions under it -
   * 「完整证据 PDF ▾」「修改前原单 ▾」 - for the photo viewer's single row of
   * actions (JB29). The record detail keeps its four buttons.
   */
  layout?: "buttons" | "menu";
  /** JB220: on an MSE screen, the customer the record belongs to (`X-MSE-Company`). */
  platformCompany?: string;
  /**
   * W2-05 (JB365 walk 12-07): printed as a kind whose corrections are another
   * record's (a 施工准证 prints as HAZARD) - no 修改前原单 to look for; asking
   * was a 404 on every open.
   */
  noHistory?: boolean;
}) {
  const t = useTranslations("fileActions");
  // The same history the detail's 修改记录 reads (one cached request): a
  // corrected record also offers its original (J1-21, Q1-6).
  const versioned = Boolean(recordId) && VERSIONED.has(kind) && !noHistory;
  // query-failure: without the history the latest PDF is still offered; only the original is left out
  const history = useQuery({
    // `recordCorrectionsKey`, written out: importing it would close a
    // loop through the detail shell.
    queryKey: ["record-corrections", kind, recordId ?? ""],
    queryFn: () => listRecordCorrections(kind as CorrectionHistoryKind, recordId ?? ""),
    enabled: versioned,
  });
  if (!recordId) return null;
  const target = recordTarget(kind, recordId);
  const href = givenHref ?? (target && "href" in target ? target.href : "/");
  const corrected = versioned && (history.data?.corrections?.length ?? 0) > 0;
  const Actions = layout === "menu" ? FileActionMenu : FileActionButtons;
  // A consultant's own 顾问申请 is his work: 导出 / 发送 as before (JB210);
  // any other record needs his 「导出」 (`useTakeOut`).
  const ownWork = kind === "CONSULTANT_APPLICATION";
  const latest = (
    <Actions
      label={t("completeEvidence")}
      labelHint={t("completeEvidenceHint")}
      blockedReason={blockedReason}
      ownWork={ownWork}
      source={{
        load: () => recordPdfFile(kind, recordId, reference, undefined, platformCompany),
        title: t("completeEvidenceTitle", { reference }),
        link: absoluteUrl(href),
        // The log row names the record (JB27).
        recordKind: kind,
        // An action from the preview fetches again, so the server audits the
        // export (`record_pdf_exported`, JB27 review #4).
        exportedOnServer: true,
        recordId,
      }}
    />
  );
  // On a phone: the file's name on its own line, its four buttons one even
  // row under it; wider, one row as before (Lucas 10-30: 「发送」 was cut off).
  const grid = "grid w-full grid-cols-4 items-center gap-2 sm:flex sm:w-auto sm:flex-wrap";
  if (!corrected) return layout === "menu" ? latest : <div className={grid}>{latest}</div>;
  const original = (
    <Actions
      label={t("originalVersion")}
      labelHint={t("originalVersionHint")}
      ownWork={ownWork}
      source={{
        load: () => recordPdfFile(kind, recordId, reference, 1, platformCompany),
        title: t("originalVersionTitle", { reference }),
        link: absoluteUrl(href),
        // The log row names the record (JB27).
        recordKind: kind,
        // An action from the preview fetches again, so the server audits the
        // export (`record_pdf_exported`, JB27 review #4).
        exportedOnServer: true,
        recordId,
      }}
    />
  );
  // In the viewer's row the two sit inline with the other actions.
  if (layout === "menu") {
    return (
      <>
        {latest}
        {original}
      </>
    );
  }
  return (
    <div className={grid}>
      {latest}
      {original}
    </div>
  );
}
