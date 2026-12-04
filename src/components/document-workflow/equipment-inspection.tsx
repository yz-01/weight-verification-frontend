"use client";

/**
 * 设备检验 straight from the equipment list (JB330, 客户 12-03 事项 8).
 *
 * 「在设备清单选择设备，点击「设备检验」，直接进入检验填写页面，无需先建立文档
 * 档案」: the dialog opens on the machine, its number, name and register data
 * filled in and read-only; 「检验编号自动生成」 when it is archived. 「核对资料后，
 * 输入六位数密码确认归档，无需电子签名」: one tick, 【确认归档】, and the server
 * asks for the archive PIN (the one PIN dialog at the root). Behind it the
 * server files the document under Safety Department / Equipment Inspection,
 * the inspection row and the archive together - nothing is typed twice.
 *
 * `EquipmentInspectionPanel` is the 设备档案's right-hand side: the latest
 * inspection, the history newest first (each opens the whole record) and the
 * button. `InspectionStateBadge` is the list's 有效 / 30 天内到期 / 已过期 / 不合格.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, FileText, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DOCUMENT_FILE_ACCEPT } from "@/components/document-workflow/document-archive-parts";
import { AttachmentPicker } from "@/components/shared/attachment-picker";
import { FieldWrapper, StatusBadge } from "@/components/shared/page-primitives";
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
import { Textarea } from "@/components/ui/textarea";
import type { SiteEquipment } from "@/interfaces/contractor-ops";
import { ApiError } from "@/interfaces/api";
import type { InspectionInfo, InspectionValidity, InspectionWithFiles } from "@/interfaces/document-workflow";
import { useDateFormat } from "@/lib/dates";
import type { StatusTone } from "@/lib/tones";
import { isSignOffCancelled } from "@/lib/sign-off";
import { fileInspection, getEquipmentInspections } from "@/services/document-workflow.service";

type Verdict = "PASS" | "FAIL";

/** Only a machine on site takes an inspection (JB54, kept): the 设备清单's 在场 rule. */
export const INSPECTABLE_STATUSES = ["ON_SITE", "MAINTENANCE"] as const;

export function canInspect(machine: Pick<SiteEquipment, "status">): boolean {
  return (INSPECTABLE_STATUSES as readonly string[]).includes(machine.status);
}

/** 有效 / 30 天内到期 / 已过期 / 不合格, from an answer that may predate `validity`. */
export function validityOf(inspection: InspectionInfo): InspectionValidity {
  if (inspection.validity) return inspection.validity;
  if (inspection.result === "FAIL") return "FAIL";
  return inspection.expiry ?? "VALID";
}

const VALIDITY_TONE: Record<InspectionValidity, StatusTone> = {
  VALID: "positive",
  EXPIRING: "warning",
  EXPIRED: "attention",
  FAIL: "neutral",
};

/** The fields 【确认归档】 waits for, by the server's field names. */
export function missingFields(input: {
  result: Verdict | "";
  inspector: string;
  inspectedOn: string;
  validUntil: string;
  reports: File[];
  checked: boolean;
}): string[] {
  const missing: string[] = [];
  if (!input.result) missing.push("result");
  if (!input.inspector.trim()) missing.push("inspector");
  if (!input.inspectedOn) missing.push("inspected_on");
  // 有效期限: required when 合格, optional when 不合格 (事项 8).
  if (input.result === "PASS" && !input.validUntil) missing.push("valid_until");
  if (input.reports.length === 0) missing.push("report_files");
  if (!input.checked) missing.push("confirmed");
  return missing;
}

/** 「有效 · 有效期至 2027-11-30」, the 不合格 never red (Q11-4); nothing for none. */
export function InspectionStateBadge({
  inspection,
  onOpen,
}: {
  inspection: InspectionInfo | null | undefined;
  onOpen?: (inspection: InspectionInfo) => void;
}) {
  const t = useTranslations("jb330");
  const df = useDateFormat();
  if (!inspection) return null;
  const state = validityOf(inspection);
  const body = (
    <span className="inline-flex flex-col items-start gap-0.5" data-testid="inspection-state">
      <StatusBadge label={t(`state.${state}`)} tone={VALIDITY_TONE[state]} />
      <span className="text-xs text-muted-foreground tabular-nums">
        {inspection.valid_until
          ? t("validUntilShort", { date: df.date(inspection.valid_until) })
          : t("inspectedOnShort", { date: df.date(inspection.inspected_on) })}
      </span>
    </span>
  );
  if (!onOpen) return body;
  return (
    <button
      type="button"
      className="rounded-md text-left hover:bg-muted/60 focus-visible:outline-2"
      title={t("open")}
      aria-label={t("open")}
      onClick={(event) => {
        event.stopPropagation();
        onOpen(inspection);
      }}
    >
      {body}
    </button>
  );
}

/** 【设备检验】 on a machine: greyed with the reason for one that has left the site. */
export function EquipmentInspectionButton({
  machine,
  onClick,
  size = "sm",
}: {
  machine: SiteEquipment;
  onClick: () => void;
  size?: "sm" | "default";
}) {
  const t = useTranslations("jb330");
  return (
    <Button
      size={size}
      variant="outline"
      disabledReason={canInspect(machine) ? undefined : t("notOnSite")}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      <ClipboardCheck />
      {t("button")}
    </Button>
  );
}

export function EquipmentInspectionDialog({
  machine,
  onClose,
  onFiled,
}: {
  machine: SiteEquipment;
  onClose: () => void;
  onFiled?: (inspections: InspectionWithFiles[]) => void;
}) {
  const t = useTranslations("jb330");
  const tResult = useTranslations("documents.inspection.result");
  const tRoot = useTranslations();
  const queryClient = useQueryClient();
  const [result, setResult] = useState<Verdict | "">("");
  const [inspector, setInspector] = useState("");
  const [inspectedOn, setInspectedOn] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [note, setNote] = useState("");
  const [reports, setReports] = useState<File[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const missing = missingFields({ result, inspector, inspectedOn, validUntil, reports, checked });
  const label = (field: string) => t(`field.${field}`);
  const save = useMutation({
    mutationFn: () => {
      const form = new FormData();
      form.append("target", "EQUIPMENT");
      form.append("equipment", machine.id);
      form.append("result", result);
      form.append("inspector", inspector.trim());
      form.append("inspected_on", inspectedOn);
      if (validUntil) form.append("valid_until", validUntil);
      if (note.trim()) form.append("note", note.trim());
      form.append("confirmed", checked ? "true" : "");
      for (const file of reports) form.append("report_files", file);
      for (const file of files) form.append("files", file);
      return fileInspection(form);
    },
    onSuccess: (filed) => {
      void queryClient.invalidateQueries({ queryKey: ["site-equipment"] });
      void queryClient.invalidateQueries({ queryKey: ["equipment-inspections"] });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
      void queryClient.invalidateQueries({ queryKey: ["equipment-hours"] });
      onFiled?.(filed.inspections);
      onClose();
    },
    onError: (reason) => {
      // The PIN dialog closed: nothing to say, the form stays as filled.
      if (isSignOffCancelled(reason)) return;
      if (reason instanceof ApiError && reason.code === "inspection_equipment_not_on_site") {
        setError(t("notOnSite"));
        return;
      }
      if (reason instanceof ApiError && reason.code === "inspection_incomplete") {
        const fields = Object.keys(reason.errors ?? {});
        setError(t("missing", { fields: fields.map(label).join("、") }));
        return;
      }
      setError(reason instanceof ApiError ? reason.message : t("failed"));
    },
  });
  const machineFacts: [string, string][] = [
    [t("machine.number"), machine.site_no || machine.code],
    [t("machine.name"), machine.name],
    [t("machine.plate"), machine.registration_no || "—"],
    [t("machine.supplier"), machine.supplier_name || "—"],
    [t("machine.project"), machine.project_name || "—"],
    [t("machine.status"), tRoot(`contractorOps.equipmentStatus.${machine.status}`)],
  ];
  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-2xl" data-testid="equipment-inspection-dialog">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("help")}</DialogDescription>
        </DialogHeader>
        {/* 「系统自动带入设备编号、设备名称及原始设备资料」 - read only. */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border bg-muted/40 p-3 text-sm sm:grid-cols-3">
          {machineFacts.map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="break-words font-medium">{value}</dd>
            </div>
          ))}
          <div className="min-w-0">
            <dt className="text-xs text-muted-foreground">{t("field.number")}</dt>
            <dd className="text-muted-foreground">{t("numberAuto")}</dd>
          </div>
        </dl>
        <div className="grid gap-3 sm:grid-cols-2">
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
          <FieldWrapper label={label("inspected_on")} required>
            <Input type="date" value={inspectedOn} onChange={(event) => setInspectedOn(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper
            label={label("valid_until")}
            required={result === "PASS"}
            hint={t("validUntilHint")}
          >
            <Input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} />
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
            {save.isPending ? <Loader2 className="animate-spin" /> : <ClipboardCheck />}
            {t("archive")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One inspection, every field, its files; the whole record opens in place. */
export function InspectionSummary({
  inspection,
  onOpen,
}: {
  inspection: InspectionWithFiles;
  onOpen: (inspection: InspectionInfo) => void;
}) {
  const t = useTranslations("jb330");
  const tResult = useTranslations("documents.inspection.result");
  const df = useDateFormat();
  const rows: [string, string][] = [
    [t("field.number"), inspection.inspection_no],
    [t("field.result"), inspection.result ? tResult(inspection.result) : "—"],
    [t("field.inspector"), inspection.inspector],
    [t("field.inspected_on"), df.date(inspection.inspected_on)],
    [t("field.valid_until"), inspection.valid_until ? df.date(inspection.valid_until) : "—"],
    [t("field.note"), inspection.note || "—"],
    [
      t("confirmedBy"),
      inspection.confirmed_by_name
        ? `${inspection.confirmed_by_name} · ${inspection.confirmed_at ? df.dateTime(inspection.confirmed_at) : ""}`
        : "—",
    ],
    [t("document"), inspection.document_no],
  ];
  return (
    <div className="space-y-2" data-testid="inspection-summary">
      <InspectionStateBadge inspection={inspection} />
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {inspection.files.length > 0 && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{t("field.reportAndFiles")}</p>
          <ul className="space-y-1 text-sm">
            {inspection.files.map((file) => (
              <li key={file.id} className="flex min-w-0 items-center gap-1.5">
                <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate" title={file.original_name}>
                  {file.original_name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Button size="sm" variant="outline" onClick={() => onOpen(inspection)}>
        {t("open")}
      </Button>
    </div>
  );
}

/**
 * 设备档案's right-hand side (事项 8 「利用现有右侧空白区域，显示完整检验资料、
 * 报告附件及历史检验记录」): the latest in full, then every one, newest first.
 */
export function EquipmentInspectionPanel({
  machine,
  canFile,
  onInspect,
  onOpen,
}: {
  machine: SiteEquipment;
  canFile: boolean;
  onInspect: () => void;
  onOpen: (inspection: InspectionInfo) => void;
}) {
  const t = useTranslations("jb330");
  const df = useDateFormat();
  const history = useQuery({
    queryKey: ["equipment-inspections", machine.id],
    queryFn: () => getEquipmentInspections(machine.id),
  });
  const rows = history.data ?? [];
  const [latest, ...older] = rows;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4" data-testid="equipment-inspection-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("latest")}</h3>
        {canFile && <EquipmentInspectionButton machine={machine} onClick={onInspect} />}
      </div>
      {history.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : history.isError ? (
        <p className="text-sm text-destructive">{t("loadFailed")}</p>
      ) : !latest ? (
        <p className="text-sm text-muted-foreground">{t("none")}</p>
      ) : (
        <InspectionSummary inspection={latest} onOpen={onOpen} />
      )}
      {older.length > 0 && (
        <div className="space-y-1 border-t pt-3">
          <h3 className="text-sm font-semibold">{t("history")}</h3>
          <ul className="divide-y rounded-md border" data-testid="inspection-history">
            {older.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/60"
                  onClick={() => onOpen(row)}
                >
                  <InspectionStateBadge inspection={row} />
                  <span className="font-medium">{row.inspection_no}</span>
                  <span className="text-xs text-muted-foreground">
                    {[df.date(row.inspected_on), row.inspector].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
