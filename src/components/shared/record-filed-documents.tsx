"use client";

/**
 * 「文件档案」 on a record's own window (JB346, 客户 12-03 事项 24 「双向追溯」;
 * 10-16 「文件档案直接关联原始完整业务记录」): the documents this record was filed
 * in - linked whole or with a photo picked - each opening the document. The
 * document already opens the record; this is the way back. Shown only when
 * there is one.
 */

import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DocumentInPlace } from "@/components/document-workflow/documents";
import { useAuth } from "@/components/providers/auth-provider";
import { ShellPanel } from "@/components/shared/record-detail-shell";
import { companyModulesOff } from "@/lib/company-modules";
import { getFiledIn } from "@/services/document-workflow.service";

export function RecordFiledDocuments({ kind, recordId }: { kind: string; recordId: string }) {
  const t = useTranslations();
  const { user } = useAuth();
  // JB383 (客户 12-07 事项 36): a company without 文档档案 never asks.
  const documentsOff = companyModulesOff(user).has("documents");
  // query-failure: a reader without 文件档案 sees no block, as before.
  const query = useQuery({
    queryKey: ["documents", "filed-in", kind, recordId],
    queryFn: () => getFiledIn(kind, recordId),
    enabled: !documentsOff,
    retry: false,
  });
  // Opened over this window, never leaving the page (Lucas 10-30 「不要跳转页面」).
  const [opened, setOpened] = useState<string | null>(null);
  const rows = query.data ?? [];
  if (documentsOff || !rows.length) return null;
  return (
    <ShellPanel title={t("jb346.filedIn")} data-record-filed-in>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => setOpened(row.id)}
              className="flex w-full items-center gap-2 rounded-lg border border-panel-border p-2.5 text-left text-sm hover:bg-muted"
            >
              <FileText className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0">
                <span className="block font-medium">{row.document_no}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[row.title, row.category_name].filter(Boolean).join(" · ")}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {opened ? <DocumentInPlace id={opened} onClose={() => setOpened(null)} /> : null}
    </ShellPanel>
  );
}
