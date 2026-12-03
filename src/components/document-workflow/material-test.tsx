"use client";

/**
 * 材料检测 of ticked samples (JB334, 客户 12-03 事项 12 三).
 *
 * 「外部检测报告回来后，在「材料取样」栏目勾选对应记录，点击「材料检测」，直接进入
 * 现有文档档案的检测填写页面。系统自动带入原始材料资料及取样照片，选择分类及子分类、
 * 填写检测结果、上传检测报告，输入六位数密码确认归档」: the 文档档案's 检测 (an
 * inspection of target MATERIAL), opened on the samples - their material,
 * specification, delivery and sample numbers shown, their photographs filed
 * into the document by reference (never uploaded again). One tick and
 * 【确认归档】; the server asks for the archive PIN. Several reports per sample
 * are several filings (7 天 / 28 天), each its own document and row.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DOCUMENT_FILE_ACCEPT } from "@/components/document-workflow/document-archive-parts";
import { AttachmentPicker } from "@/components/shared/attachment-picker";
import { FieldWrapper, QueryFailedNote } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/interfaces/api";
import type { DocumentCategory, DocumentSubcategory } from "@/interfaces/document-workflow";
import type { MaterialSample } from "@/interfaces/material-sample";
import { isSignOffCancelled } from "@/lib/sign-off";
import {
  fileInspection,
  getDocumentCategories,
  getDocumentSubcategories,
} from "@/services/document-workflow.service";

type Verdict = "PASS" | "FAIL";

/** The 报告与检测 sub-category to suggest: one taking results under it, if any. */
export function suggestedPlace(
  categories: Pick<DocumentCategory, "id" | "code" | "name">[],
  subcategories: Pick<DocumentSubcategory, "id" | "category" | "needs_inspection">[],
): { category: string; subcategory: string } | null {
  const reports = categories.find(
    (row) => row.code === "DOC-REPORT" || /报告与检测|報告與檢測|report/i.test(row.name),
  );
  if (!reports) return null;
  const sub = subcategories.find((row) => row.category === reports.id && row.needs_inspection);
  return sub ? { category: reports.id, subcategory: sub.id } : { category: reports.id, subcategory: "" };
}

/** What 【确认归档】 still waits for, by the server's field names. */
export function missingTestFields(input: {
  category: string;
  subcategory: string;
  result: Verdict | "";
  inspector: string;
  reportDate: string;
  reports: File[];
  checked: boolean;
}): string[] {
  const missing: string[] = [];
  if (!input.category) missing.push("category");
  if (!input.subcategory) missing.push("subcategory");
  if (!input.result) missing.push("result");
  if (!input.inspector.trim()) missing.push("inspector");
  if (!input.reportDate) missing.push("report_date");
  if (input.reports.length === 0) missing.push("report_files");
  if (!input.checked) missing.push("confirmed");
  return missing;
}

/** Ticked samples are tested together only when they are one project's. */
export function oneProject(samples: Pick<MaterialSample, "project">[]): boolean {
  return new Set(samples.map((row) => row.project)).size === 1;
}

export function MaterialTestDialog({
  samples,
  onClose,
}: {
  samples: MaterialSample[];
  onClose: () => void;
}) {
  const t = useTranslations("jb334.test");
  const tResult = useTranslations("documents.inspection.result");
  const queryClient = useQueryClient();
  const project = samples[0]?.project ?? "";
  const categories = useQuery({
    queryKey: ["documents", "categories", project],
    queryFn: () => getDocumentCategories({ page_size: 100, sort_by: "name", sort_order: "asc", project }),
  });
  const subcategories = useQuery({
    queryKey: ["documents", "subcategories", project],
    queryFn: () => getDocumentSubcategories({ page_size: 100, sort_by: "name", sort_order: "asc", project }),
  });
  // Only sub-categories that take a result (「需要检验栏位」).
  const testing = (subcategories.data?.results ?? []).filter((row) => row.needs_inspection && row.is_active);
  const categoryRows = (categories.data?.results ?? []).filter(
    (row) => row.is_active && testing.some((sub) => sub.category === row.id),
  );
  const suggestion = suggestedPlace(categoryRows, testing);
  const [picked, setPicked] = useState<{ category: string; subcategory: string } | null>(null);
  const place = picked ?? suggestion ?? { category: "", subcategory: "" };
  const [result, setResult] = useState<Verdict | "">("");
  const [inspector, setInspector] = useState("");
  const [reportDate, setReportDate] = useState("");
  const [note, setNote] = useState("");
  const [reports, setReports] = useState<File[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const missing = missingTestFields({
    category: place.category,
    subcategory: place.subcategory,
    result,
    inspector,
    reportDate,
    reports,
    checked,
  });
  const label = (field: string) => t(`field.${field}`);
  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("target", "MATERIAL");
      for (const sample of samples) form.append("samples", sample.id);
      form.append("category", place.category);
      form.append("subcategory", place.subcategory);
      form.append("result", result);
      form.append("inspector", inspector.trim());
      form.append("report_date", reportDate);
      form.append("inspected_on", reportDate);
      if (note.trim()) form.append("note", note.trim());
      form.append("confirmed", checked ? "true" : "");
      for (const file of reports) form.append("report_files", file);
      for (const file of files) form.append("files", file);
      return fileInspection(form, "jb334.toast.tested");
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["material-samples"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      onClose();
    },
    onError: (reason) => {
      if (isSignOffCancelled(reason)) return;
      if (reason instanceof ApiError && reason.code === "inspection_incomplete") {
        const fields = Object.keys(reason.errors ?? {});
        setError(t("missing", { fields: fields.map(label).join("、") }));
        return;
      }
      setError(reason instanceof ApiError ? reason.message : t("failed"));
    },
  });
  const subRows = testing.filter((row) => row.category === place.category);
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl" data-testid="material-test-dialog">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("help")}</DialogDescription>
        </DialogHeader>
        {/* 「系统自动带入原始材料资料及取样照片」 - read only. */}
        <ul className="divide-y rounded-lg border bg-muted/40 text-sm" data-testid="material-test-samples">
          {samples.map((sample) => (
            <li key={sample.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
              <span className="font-medium">{sample.sample_no}</span>
              <span>{[sample.material_name, sample.material_specification].filter(Boolean).join(" · ")}</span>
              <span className="text-muted-foreground">{t("receiptLine", { number: sample.receipt_no })}</span>
              <span className="text-muted-foreground">{t("photoCount", { count: sample.photo_count })}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">{t("photosByReference")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <FieldWrapper label={label("category")} required>
            <Select
              value={place.category}
              onValueChange={(value) => setPicked({ category: value, subcategory: "" })}
            >
              <SelectTrigger className="w-full bg-card" aria-label={label("category")}>
                <SelectValue placeholder={t("choose")} />
              </SelectTrigger>
              <SelectContent>
                {categoryRows.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={categories} what={label("category")} />
          </FieldWrapper>
          <FieldWrapper label={label("subcategory")} required hint={t("subcategoryHint")}>
            <Select
              value={place.subcategory}
              onValueChange={(value) => setPicked({ category: place.category, subcategory: value })}
            >
              <SelectTrigger className="w-full bg-card" aria-label={label("subcategory")} disabled={!place.category}>
                <SelectValue placeholder={t("choose")} />
              </SelectTrigger>
              <SelectContent>
                {subRows.map((row) => (
                  <SelectItem key={row.id} value={row.id}>
                    {row.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <QueryFailedNote query={subcategories} what={label("subcategory")} />
          </FieldWrapper>
          <FieldWrapper label={label("result")} required className="sm:col-span-2">
            <div role="radiogroup" aria-label={label("result")} className="flex gap-2">
              {(["PASS", "FAIL"] as const).map((verdict) => (
                <Button
                  key={verdict}
                  type="button"
                  role="radio"
                  aria-checked={result === verdict}
                  variant={result === verdict ? "default" : "outline"}
                  onClick={() => setResult(verdict)}
                >
                  {tResult(verdict)}
                </Button>
              ))}
            </div>
          </FieldWrapper>
          <FieldWrapper label={label("inspector")} required>
            <Input value={inspector} maxLength={200} onChange={(event) => setInspector(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={label("report_date")} required>
            <Input type="date" value={reportDate} onChange={(event) => setReportDate(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={label("note")} className="sm:col-span-2">
            <Textarea value={note} maxLength={2000} rows={2} onChange={(event) => setNote(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={label("report_files")} required hint={t("reportHint")} className="sm:col-span-2">
            <AttachmentPicker
              files={reports}
              camera={false}
              disabled={save.isPending}
              rule={{ accept: DOCUMENT_FILE_ACCEPT, multiple: true }}
              onChange={setReports}
            />
          </FieldWrapper>
          <FieldWrapper label={label("files")} hint={t("filesHint")} className="sm:col-span-2">
            <AttachmentPicker
              files={files}
              disabled={save.isPending}
              rule={{ accept: DOCUMENT_FILE_ACCEPT, multiple: true }}
              onChange={setFiles}
            />
          </FieldWrapper>
        </div>
        <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border bg-card px-3 text-sm font-medium">
          <Checkbox checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
          {label("confirmed")}
        </label>
        {error && (
          <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            requires={missing.map((field) => [false, label(field)] as [unknown, string])}
            disabled={save.isPending}
            onClick={() => {
              setError("");
              save.mutate();
            }}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <FlaskConical />}
            {t("archive")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
