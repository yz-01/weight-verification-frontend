"use client";

/**
 * A delivery's own samples and their test reports (JB334, 客户 12-03 事项 12
 * 「检测报告归档后，自动关联材料取样记录、原有材料进场记录及文档档案」), on the
 * 材料进场 record. Shown only when the delivery was sampled; each sample opens
 * on 材料取样, each report its document.
 */

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DocumentInPlace } from "@/components/document-workflow/documents";
import { StatusBadge } from "@/components/shared/page-primitives";
import type { MaterialSample, SampleTestState } from "@/interfaces/material-sample";
import { useDateFormat } from "@/lib/dates";
import type { StatusTone } from "@/lib/tones";
import { getMaterialSamples } from "@/services/material-sample.service";

const STATE_TONE: Record<SampleTestState, StatusTone> = {
  UNTESTED: "warning",
  PASS: "positive",
  FAIL: "neutral",
  PARTIAL: "info",
};

export function ReceiptSampleList({
  samples,
  onOpenDocument,
}: {
  samples: MaterialSample[];
  onOpenDocument: (document: string) => void;
}) {
  const t = useTranslations("jb334");
  const tResult = useTranslations("documents.inspection.result");
  const df = useDateFormat();
  return (
    <ul className="divide-y rounded-md border text-sm" data-testid="receipt-samples">
      {samples.map((sample) => (
        <li key={sample.id} className="space-y-1 px-3 py-2">
          <p className="flex flex-wrap items-center gap-2">
            <Link
              href={`/material-samples?sample=${sample.id}&project=${sample.project}`}
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              {sample.sample_no}
            </Link>
            <StatusBadge label={t(`state.${sample.test_state}`)} tone={STATE_TONE[sample.test_state]} />
            <span className="text-xs text-muted-foreground">
              {[df.dateTime(sample.taken_at), sample.taken_by_name].filter(Boolean).join(" · ")}
            </span>
          </p>
          {sample.reports.map((report) => (
            <button
              key={report.id}
              type="button"
              className="block w-full text-left text-xs text-muted-foreground hover:text-foreground"
              onClick={() => onOpenDocument(report.document)}
            >
              {[
                tResult(report.result),
                df.date(report.report_date ?? report.inspected_on),
                report.inspector,
                report.document_no,
              ]
                .filter(Boolean)
                .join(" · ")}
            </button>
          ))}
        </li>
      ))}
    </ul>
  );
}

/** The record's 材料取样 block; nothing for a delivery never sampled. */
export function ReceiptSamples({ receiptId }: { receiptId: string }) {
  const t = useTranslations("jb334");
  const [openDocument, setOpenDocument] = useState<string | null>(null);
  // query-failure: a delivery whose samples cannot be read shows its record as before, without this block.
  const samples = useQuery({
    queryKey: ["material-samples", "receipt", receiptId],
    queryFn: () => getMaterialSamples({ receipt: receiptId, page_size: 100 }),
  });
  const rows = samples.data?.results ?? [];
  if (rows.length === 0) return null;
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4" data-testid="receipt-samples-panel">
      <h3 className="text-sm font-semibold">{t("receiptSection")}</h3>
      <ReceiptSampleList samples={rows} onOpenDocument={setOpenDocument} />
      {openDocument && <DocumentInPlace id={openDocument} onClose={() => setOpenDocument(null)} />}
    </section>
  );
}
