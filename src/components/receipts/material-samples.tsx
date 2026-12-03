"use client";

/**
 * 材料管理 → 材料取样（Material Sampling） (JB334, 客户 12-03 事项 12 二、三).
 *
 * 「在材料管理下设置独立的「材料取样（Material Sampling）」栏目。无论是进场当天取样
 * 还是后期取样，全部自动归类至该栏目，并关联原有材料进场记录。支持按材料名称、规格、
 * 供应商、取样日期、进场编号及检测结果搜索。」 Every sample, newest first; a row
 * opens the sample (its photos, its delivery, its reports in date order); the
 * delivery opens in place. 「在「材料取样」栏目勾选对应记录，点击「材料检测」」:
 * ticked samples of one project go to the 检测 form (`MaterialTestDialog`).
 */

import { useQuery } from "@tanstack/react-query";
import { FlaskConical, TestTubeDiagonal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { MaterialTestDialog, oneProject } from "@/components/document-workflow/material-test";
import { DocumentInPlace } from "@/components/document-workflow/documents";
import { MaterialTabs } from "@/components/receipts/material-tabs";
import { InPlaceRecord } from "@/components/shared/in-place-record";
import { LoadMoreRow } from "@/components/shared/load-more-row";
import { ProjectListFilter } from "@/components/shared/module-records-table";
import { EmptyState, LoadFailed, StatusBadge } from "@/components/shared/page-primitives";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { useListQuery } from "@/hooks/use-list-query";
import { usePagedList } from "@/hooks/use-paged-list";
import type { MaterialSample, SampleTestState } from "@/interfaces/material-sample";
import { useDateFormat } from "@/lib/dates";
import type { StatusTone } from "@/lib/tones";
import { getMaterialSample, getMaterialSamples } from "@/services/material-sample.service";

export const SAMPLE_FILTER_KEYS = [
  "project",
  "material",
  "spec",
  "supplier",
  "receipt_no",
  "date_from",
  "date_to",
  "test_state",
  "sample",
] as const;

export const TEST_STATES: readonly SampleTestState[] = ["UNTESTED", "PASS", "FAIL", "PARTIAL"];

const STATE_TONE: Record<SampleTestState, StatusTone> = {
  UNTESTED: "warning",
  PASS: "positive",
  FAIL: "neutral",
  PARTIAL: "info",
};

export function SampleStateBadge({ state }: { state: SampleTestState }) {
  const t = useTranslations("jb334.state");
  return <StatusBadge label={t(state)} tone={STATE_TONE[state]} />;
}

/** 「材料检测」 waits for ticked samples of one project. */
export function testRefusal(ticked: MaterialSample[], t: (key: string) => string): string | undefined {
  if (ticked.length === 0) return t("tickFirst");
  if (!oneProject(ticked)) return t("oneProject");
  return undefined;
}

export function MaterialSamples() {
  const t = useTranslations("jb334");
  const df = useDateFormat();
  const { can } = useAuth();
  const list = useListQuery([...SAMPLE_FILTER_KEYS]);
  const filters = list.filters;
  const [searchText, setSearchText] = useState(list.search ?? "");
  const search = useDebounce(searchText, 300);
  const query = {
    project: filters.project,
    material: filters.material,
    spec: filters.spec,
    supplier: filters.supplier,
    receipt_no: filters.receipt_no,
    date_from: filters.date_from,
    date_to: filters.date_to,
    test_state: filters.test_state,
    search,
  };
  const rows = usePagedList({
    queryKey: ["material-samples", query],
    queryFn: (paging) => getMaterialSamples({ ...query, ...paging }),
  });
  const [ticked, setTicked] = useState<Record<string, MaterialSample>>({});
  const [testing, setTesting] = useState<MaterialSample[] | null>(null);
  const [openReceipt, setOpenReceipt] = useState<string | null>(null);
  const [openDocument, setOpenDocument] = useState<string | null>(null);
  const opened = filters.sample ?? null;
  const tickedRows = Object.values(ticked);
  const samples = rows.data?.results ?? [];
  const textFilter = (key: (typeof SAMPLE_FILTER_KEYS)[number], label: string) => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <Input
        className="h-9 w-40 bg-card text-sm text-foreground"
        value={filters[key] ?? ""}
        onChange={(event) => list.setFilters({ [key]: event.target.value || undefined })}
      />
    </label>
  );
  return (
    <div className="flex flex-col gap-4" data-testid="material-samples">
      <MaterialTabs>
        <ProjectListFilter list={list} />
      </MaterialTabs>
      <section className="surface-panel flex flex-wrap items-end gap-3 rounded-xl px-4 py-3 sm:px-6">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("filter.search")}
          <Input
            className="h-9 w-56 bg-card text-sm text-foreground"
            value={searchText}
            placeholder={t("filter.searchHint")}
            onChange={(event) => setSearchText(event.target.value)}
          />
        </label>
        {textFilter("material", t("column.material"))}
        {textFilter("spec", t("column.spec"))}
        {textFilter("supplier", t("column.supplier"))}
        {textFilter("receipt_no", t("column.receiptNo"))}
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("filter.dateFrom")}
          <Input
            type="date"
            className="h-9 w-40 bg-card text-sm text-foreground"
            value={filters.date_from ?? ""}
            onChange={(event) => list.setFilters({ date_from: event.target.value || undefined })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("filter.dateTo")}
          <Input
            type="date"
            className="h-9 w-40 bg-card text-sm text-foreground"
            value={filters.date_to ?? ""}
            onChange={(event) => list.setFilters({ date_to: event.target.value || undefined })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("column.testState")}
          <Select
            value={filters.test_state ?? "all"}
            onValueChange={(value) => list.setFilters({ test_state: value === "all" ? undefined : value })}
          >
            <SelectTrigger className="h-9 w-36 bg-card text-foreground" aria-label={t("column.testState")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("filter.allStates")}</SelectItem>
              {TEST_STATES.map((state) => (
                <SelectItem key={state} value={state}>
                  {t(`state.${state}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {can("inspection.record") && (
          <Button
            className="ml-auto"
            disabledReason={testRefusal(tickedRows, (key) => t(key))}
            onClick={() => setTesting(tickedRows)}
          >
            <FlaskConical />
            {t("testButton", { count: tickedRows.length })}
          </Button>
        )}
      </section>
      <section className="surface-panel overflow-hidden rounded-xl">
        {rows.isError ? (
          <LoadFailed what={t("title")} onRetry={() => rows.refetch()} className="m-4" />
        ) : !rows.isLoading && samples.length === 0 ? (
          <EmptyState icon={TestTubeDiagonal} title={t("empty")} className="m-4" />
        ) : (
          <Table fit>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10" />
                <TableHead>{t("column.sampleNo")}</TableHead>
                <TableHead>{t("column.takenAt")}</TableHead>
                <TableHead>{t("column.material")}</TableHead>
                <TableHead>{t("column.spec")}</TableHead>
                <TableHead>{t("column.supplier")}</TableHead>
                <TableHead>{t("column.receiptNo")}</TableHead>
                <TableHead>{t("column.quantity")}</TableHead>
                <TableHead>{t("column.takenBy")}</TableHead>
                <TableHead>{t("column.testState")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {samples.map((row) => (
                <TableRow
                  key={row.id}
                  role="link"
                  tabIndex={0}
                  className="cursor-pointer hover:bg-muted/40"
                  onClick={() => list.setFilters({ sample: row.id })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") list.setFilters({ sample: row.id });
                  }}
                >
                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Checkbox
                      aria-label={t("tick", { number: row.sample_no })}
                      checked={Boolean(ticked[row.id])}
                      onCheckedChange={(value) =>
                        setTicked((current) => {
                          const next = { ...current };
                          if (value === true) next[row.id] = row;
                          else delete next[row.id];
                          return next;
                        })
                      }
                    />
                  </TableCell>
                  <TableCell className="font-medium tabular-nums">{row.sample_no}</TableCell>
                  <TableCell className="tabular-nums">{df.dateTime(row.taken_at)}</TableCell>
                  <TableCell>{row.material_name}</TableCell>
                  <TableCell>{row.material_specification || "—"}</TableCell>
                  <TableCell>{row.supplier_name || "—"}</TableCell>
                  <TableCell>
                    <button
                      type="button"
                      className="font-medium text-primary underline-offset-2 hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpenReceipt(row.receipt);
                      }}
                    >
                      {row.receipt_no}
                    </button>
                  </TableCell>
                  <TableCell className="tabular-nums">{row.quantity ? `${row.quantity} ${row.unit}` : "—"}</TableCell>
                  <TableCell>{row.taken_by_name}</TableCell>
                  <TableCell>
                    <SampleStateBadge state={row.test_state} />
                    {row.reports.length > 0 && (
                      <p className="text-xs text-muted-foreground">{t("reportCount", { count: row.reports.length })}</p>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <LoadMoreRow list={rows} />
      </section>
      {opened && (
        <SampleDetailDialog
          id={opened}
          onClose={() => list.setFilters({ sample: undefined })}
          onOpenReceipt={setOpenReceipt}
          onOpenDocument={setOpenDocument}
          onTest={can("inspection.record") ? (sample) => setTesting([sample]) : undefined}
        />
      )}
      {testing && (
        <MaterialTestDialog
          samples={testing}
          onClose={() => {
            setTesting(null);
            setTicked({});
          }}
        />
      )}
      {openReceipt && <InPlaceRecord kind="MATERIAL_RECEIPT" id={openReceipt} onClose={() => setOpenReceipt(null)} />}
      {openDocument && <DocumentInPlace id={openDocument} onClose={() => setOpenDocument(null)} />}
    </div>
  );
}

/** A sample's test reports, in date order, each opening its document. */
export function SampleReports({
  sample,
  onOpenDocument,
}: {
  sample: Pick<MaterialSample, "reports" | "test_state">;
  onOpenDocument: (document: string) => void;
}) {
  const t = useTranslations("jb334");
  const tResult = useTranslations("documents.inspection.result");
  const df = useDateFormat();
  if (sample.reports.length === 0) return <p className="text-sm text-muted-foreground">{t("noReport")}</p>;
  return (
    <ul className="divide-y rounded-md border" data-testid="sample-reports">
      {sample.reports.map((report) => (
        <li key={report.id}>
          <button
            type="button"
            className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/60"
            onClick={() => onOpenDocument(report.document)}
          >
            <StatusBadge label={tResult(report.result)} tone={report.result === "PASS" ? "positive" : "neutral"} />
            <span className="font-medium">{report.inspection_no}</span>
            <span className="text-xs text-muted-foreground">
              {[
                df.date(report.report_date ?? report.inspected_on),
                report.inspector,
                report.document_no,
                report.confirmed_by_name ? t("confirmedBy", { name: report.confirmed_by_name }) : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function SampleDetailDialog({
  id,
  onClose,
  onOpenReceipt,
  onOpenDocument,
  onTest,
}: {
  id: string;
  onClose: () => void;
  onOpenReceipt: (receipt: string) => void;
  onOpenDocument: (document: string) => void;
  onTest?: (sample: MaterialSample) => void;
}) {
  const t = useTranslations("jb334");
  const df = useDateFormat();
  const sample = useQuery({ queryKey: ["material-samples", "one", id], queryFn: () => getMaterialSample(id) });
  const row = sample.data;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[94dvh] overflow-y-auto sm:max-w-3xl" data-testid="sample-detail">
        <DialogHeader>
          <DialogTitle>{row ? row.sample_no : t("title")}</DialogTitle>
          <DialogDescription>{row ? t(`source.${row.source}`) : ""}</DialogDescription>
        </DialogHeader>
        {sample.isError ? (
          <LoadFailed what={t("title")} onRetry={() => sample.refetch()} />
        ) : !row ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
              {(
                [
                  [t("column.material"), row.material_name],
                  [t("column.spec"), row.material_specification || "—"],
                  [t("column.supplier"), row.supplier_name || "—"],
                  [t("column.quantity"), row.quantity ? `${row.quantity} ${row.unit}` : "—"],
                  [t("column.takenBy"), row.taken_by_name],
                  [t("column.takenAt"), df.dateTime(row.taken_at)],
                  [
                    t("column.gps"),
                    row.latitude && row.longitude ? `${row.latitude}, ${row.longitude}` : t("noGps"),
                  ],
                  [t("column.note"), row.note || "—"],
                ] as [string, string][]
              ).map(([name, value]) => (
                <div key={name} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{name}</dt>
                  <dd className="break-words">{value}</dd>
                </div>
              ))}
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">{t("column.receiptNo")}</dt>
                <dd>
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-2 hover:underline"
                    onClick={() => onOpenReceipt(row.receipt)}
                  >
                    {row.receipt_no}
                  </button>
                </dd>
              </div>
            </dl>
            {(row.photos ?? []).length > 0 && (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="sample-photos">
                {(row.photos ?? []).map((photo) =>
                  photo.url ? (
                    <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer">
                      {/* A stamped evidence picture, not an optimisable asset. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.url} alt={row.sample_no} className="aspect-square w-full rounded-md object-cover" />
                    </a>
                  ) : null,
                )}
              </div>
            )}
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold">
                  {t("reports")} <SampleStateBadge state={row.test_state} />
                </h3>
                {onTest && (
                  <Button size="sm" variant="outline" onClick={() => onTest(row)}>
                    <FlaskConical />
                    {t("addReport")}
                  </Button>
                )}
              </div>
              <SampleReports sample={row} onOpenDocument={onOpenDocument} />
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
