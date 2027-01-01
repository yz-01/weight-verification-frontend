"use client";

/**
 * 日报告 (B17, H15 / HD12): the list 「日报名称｜日期｜查看」, the report
 * opened in full, and the form that writes one.
 *
 * The client (10-11): 「日报告必须要有所有的照片与记录，不能选择」. A report
 * covers a span of days - today unless changed - and collects every progress
 * record of its project in those days with all their photographs, each with
 * the site's note. Saving freezes what was collected; 「重新整理」 collects the
 * days again. The project manager can bring the days' notes into the text
 * with 「带入这几天的备注」 (H14).
 *
 * The client (12-07, JB352) asked for tick boxes on every record and
 * photograph; the client (12-15, JB423) took them away again: 「用户只需选择
 * 日报告的开始及结束日期，系统自动关联该日期范围内的全部施工记录、备注及照片。
 * 取消逐条记录及照片的人工勾选、全选及全不选操作。用户调整日期范围后，系统自动
 * 更新关联的记录、备注及照片。」 So the form lists everything of the days, with
 * no box, and saves all of it. And (JB352) 「避免日期及天气资料重复显示」: the
 * 日报天气 line holds the weather alone; an opened report reads 「日报告 ·
 * 项目」 with one 日期 line and one 日报天气 line. That line is the system's
 * alone since JB428 (客户 12-17 事项 1): shown locked, never typed.
 *
 * The report is a file to send (图15): 预览 · 打印 · 导出 · 发送 on its own
 * PDF, the same four buttons every exported file has.
 *
 * Written by the site manager (`progress.manage`), read by everybody who can
 * read progress.
 */

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  Loader2,
  Lock,
  NotebookPen,
  Pencil,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  DayRange,
  Pager,
  PhotoGrid,
  PhotoTile,
  localDay,
  usePhotoViewer,
} from "@/components/progress/progress-photos";
import { usePackList } from "@/components/contractor-ops/pack-collect";
import { RecordNo } from "@/components/shared/record-no";
import { clickOpensRow } from "@/components/shared/inside-row-control";
import { useAuth } from "@/components/providers/auth-provider";
import { ExportButton } from "@/components/shared/export-button";
import { InPlaceRecord } from "@/components/shared/in-place-record";
import { FileActionButtons } from "@/components/shared/file-actions";
import { ProjectListFilter } from "@/components/shared/module-records-table";
import { FieldWrapper, FilterBar, QueryFailedNote } from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useArrowKeys } from "@/hooks/use-arrow-keys";
import { useListQuery } from "@/hooks/use-list-query";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { ApiError } from "@/interfaces/api";
import type {
  DailyReport,
  DailyReportEntry,
  DailyReportMonthBookQuery,
  DailyReportSignature,
} from "@/interfaces/progress-reports";
import { useDateFormat } from "@/lib/dates";
import { SIGN_OFF_CANCELLED } from "@/lib/sign-off";
import { usePercentText } from "@/lib/progress-percent";
import {
  bookCounter,
  bookPlace,
  isTopDialog,
  monthWords,
  neighbourMonth,
  shownReport,
  swipeStep,
  turnTo,
} from "@/lib/report-book";
import { cn } from "@/lib/utils";
import { plainToHtml, ReportHtml } from "@/lib/report-html";
import { ReportEditor } from "@/components/progress/report-editor";
import { FieldSignaturePad } from "@/components/field-staff/field-signature-pad";
import {
  collectDailyReportEntries,
  createDailyReport,
  exportDailyReports,
  dailyReportPdfFile,
  deleteDailyReport,
  getDailyReport,
  getDailyReportForForm,
  getDailyReportMonthBook,
  getDailyReportWeather,
  getDailyReports,
  updateDailyReport,
} from "@/services/progress-reports.service";
import { CORRECTED_ROW_CLASS, CorrectedTag } from "@/components/shared/record-correction";
import { PhotoStrip } from "@/components/shared/photo-thumb";
import { RecordSendLog, RecordSendTargetProvider } from "@/components/shared/record-send-log";

const PAGE = 20;

/** ``day`` (YYYY-MM-DD) plus ``days``, as YYYY-MM-DD. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const moved = new Date(Date.UTC(year, month - 1, date + days));
  return moved.toISOString().slice(0, 10);
}

/** 「2026-10-11」 or 「2026-10-11 – 2026-10-13」, in the reader's date format. */
function useReportDays() {
  const df = useDateFormat();
  return (report: Pick<DailyReport, "report_date" | "end_date">) =>
    report.end_date && report.end_date !== report.report_date
      ? `${df.date(report.report_date)} – ${df.date(report.end_date)}`
      : df.date(report.report_date);
}

/**
 * The 日报天气 line alone (JB352 「避免日期及天气资料重复显示」): the server's
 * `weather` - 「28°C 毛毛雨」 even for a report saved as 「2026-12-04 日报告
 * 天气：28°C 毛毛雨」 - else (an older server) the line as saved.
 */
export function reportWeather(report: Pick<DailyReport, "name" | "weather">): string {
  return (report.weather ?? report.name ?? "").trim();
}

/**
 * Under an opened report's title (JB352 「避免日期及天气资料重复显示」): its
 * days and its 日报天气, one labelled line each - the only place either is said.
 */
export function ReportFacts({
  report,
}: {
  report: Pick<DailyReport, "report_date" | "end_date" | "name" | "weather">;
}) {
  const t = useTranslations("progressPage");
  const days = useReportDays();
  return (
    <>
      <p>
        <span className="font-medium text-foreground">{t("reports.date")}：</span>
        <span className="tabular">{days(report)}</span>
      </p>
      <p>
        <span className="font-medium text-foreground">{t("reports.name")}：</span>
        {reportWeather(report) || "—"}
      </p>
    </>
  );
}

/**
 * How a report is named where it is named from outside - a file, the
 * 操作记录 row of a print or a send: 「DR-PRJ-0004-005 日报告 04/12/2026」. Its
 * 日报天气 line names nothing since JB352 (it is the weather alone).
 */
function useReportReference() {
  const t = useTranslations("jb352");
  const days = useReportDays();
  return (report: Pick<DailyReport, "record_no" | "report_date" | "end_date">) =>
    [report.record_no, t("reference", { days: days(report) })].filter(Boolean).join(" ");
}

export function DailyReportsTab() {
  const t = useTranslations("progressPage");
  const tRoot = useTranslations();
  const { can } = useAuth();
  const days = useReportDays();
  const df = useDateFormat();
  const list = useListQuery(["project", "date_from", "date_to"]);
  const project = list.filters.project ?? "";
  // The newest written first (I28): the server's order.
  const rows = useQuery({
    queryKey: ["daily-reports", list.filters, list.page],
    queryFn: () =>
      getDailyReports({ ...list.filters, page: list.page, page_size: PAGE }),
  });
  const [writing, setWriting] = useState(false);
  // A row - or a report just written - opens the book of its project's month
  // at that report (JB175), whatever this list is filtered to. A link may
  // name one too (`?report=`, JB193: a 「被退回」 notice about a report).
  const [viewing, setViewing] = useUrlSelection("report");
  const total = rows.data?.count ?? 0;
  const reportRows = rows.data?.results ?? [];
  // Multi Engine picks reports here (JB193 二 1): any saved report can go in.
  const pack = usePackList({ kind: "DAILY_REPORT" }, reportRows);
  const tPack = useTranslations("multiEngine.collect");
  // The loading and empty rows span every column, the pack ones too.
  const span = 4 + (pack.picking ? 1 : 0) + (pack.showColumn ? 1 : 0);

  return (
    <div className="space-y-4">
      <FilterBar>
        <ProjectListFilter list={list} />
        <DayRange
          from={list.filters.date_from ?? ""}
          to={list.filters.date_to ?? ""}
          onChange={(next) => list.setFilters(next)}
        />
        {/* The reports listed, as a file (H16, HD13). */}
        <ExportButton
          disabled={total === 0}
          disabledReason={t("reports.empty")}
          title={t("tabs.reports")}
          onExport={(format) =>
            exportDailyReports({
              format,
              title: t("tabs.reports"),
              query: list.filters,
              columns: [
                { key: "record_no", label: tRoot("recordNo.column") },
                // The weather alone - the days are the next two columns (JB352).
                { key: "weather", label: t("reports.name") },
                { key: "report_date", label: t("dateFrom") },
                { key: "end_date", label: t("dateTo") },
                { key: "project_name", label: t("project") },
                { key: "author_name", label: t("reports.author") },
                { key: "record_count", label: t("reports.content") },
                { key: "photo_count", label: t("reports.photosCount") },
              ],
            })
          }
        />
        {can("progress.manage") && (
          <Button className="sm:ml-auto" onClick={() => setWriting(true)}>
            <Pencil />
            {t("reports.write")}
          </Button>
        )}
      </FilterBar>
      <QueryFailedNote query={rows} what={t("tabs.reports")} />
      <div className="surface-panel overflow-hidden rounded-xl">
        {pack.bar}
        {/* Fits the page, 查看 pinned at the right (I39). */}
        <Table fit>
          <TableHeader>
            <TableRow>
              {/* Multi Engine's tick box first, as on every packable list. */}
              {pack.picking && <TableHead className="w-10">{pack.checkAll}</TableHead>}
              {/* 记录编号 (I6): DR-<project>-001. */}
              <TableHead className="w-32">{tRoot("recordNo.column")}</TableHead>
              {pack.showColumn && <TableHead>{tPack("column")}</TableHead>}
              <TableHead>{t("reports.name")}</TableHead>
              <TableHead className="w-48">{t("reports.date")}</TableHead>
              <TableHead pin="end" className="w-20 text-right">{t("reports.view")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.isLoading ? (
              <TableRow>
                <TableCell colSpan={span} className="text-center">
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                </TableCell>
              </TableRow>
            ) : reportRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={span} className="py-8 text-center text-sm text-muted-foreground">
                  {rows.isError ? "—" : t("reports.empty")}
                </TableCell>
              </TableRow>
            ) : (
              reportRows.map((row) => (
                <TableRow
                  key={row.id}
                  className={cn("cursor-pointer", row.was_corrected && CORRECTED_ROW_CLASS)}
                  onClick={(event) => {
                    if (clickOpensRow(event)) setViewing(row.id);
                  }}
                >
                  {pack.picking && (
                    // The box ticks; it does not open the report (`clickOpensRow`
                    // passes by an own-click control; the cell itself still opens, JB42).
                    <TableCell>
                      <div data-own-click className="flex items-center">
                        {pack.check(row.id)}
                      </div>
                    </TableCell>
                  )}
                  <TableCell>
                    <span className="flex items-center gap-1.5">
                      {/* 「已修改」 (J20): opens the report's edit history. */}
                      {row.was_corrected && <CorrectedTag kind="DAILY_REPORT" recordId={row.id} />}
                      <RecordNo value={row.record_no} />
                    </span>
                  </TableCell>
                  {pack.showColumn && <TableCell>{pack.badge(row.id)}</TableCell>}
                  <TableCell>
                    {/* 日报天气: the weather alone - the date is its own column (JB352). */}
                    <p className="font-medium text-foreground">{reportWeather(row) || "—"}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        project ? null : row.project_name,
                        row.author_name,
                        t("reports.counts", { records: row.record_count, photos: row.photo_count }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {/* I28: when it was written - the list's order. */}
                    <p className="text-xs tabular text-muted-foreground">
                      {t("reports.generatedAt", { when: df.dateTime(row.created_at) })}
                      {/* JB440: archived by its save, again by every change. */}
                      {row.archived_at ? ` · ${t("reports.archivedAt", { when: df.dateTime(row.archived_at) })}` : null}
                    </p>
                    {/* Its photographs themselves (J34-11); the row opens the report. */}
                    {(row.photo_thumbs ?? []).length > 0 && (
                      <PhotoStrip
                        className="mt-1"
                        thumbs={row.photo_thumbs}
                        count={row.photo_count}
                        icon={Camera}
                        reference={row.record_no || row.name}
                        openable={false}
                      />
                    )}
                  </TableCell>
                  <TableCell className="tabular">{days(row)}</TableCell>
                  <TableCell pin="end" className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-primary"
                      aria-label={t("reports.view")}
                      title={t("reports.view")}
                      onClick={(event) => {
                        event.stopPropagation();
                        setViewing(row.id);
                      }}
                    >
                      <Eye className="size-3.5" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {total > PAGE && (
        <Pager page={list.page} pages={Math.ceil(total / PAGE)} onPage={list.setPage} />
      )}
      {pack.overlay}

      {viewing && (
        <DailyReportBook key={viewing} report={viewing} onClose={() => setViewing(null)} />
      )}
      {writing && (
        <DailyReportDialog
          project={project}
          onClose={() => setWriting(false)}
          onSaved={(saved) => {
            setWriting(false);
            setViewing(saved.id);
          }}
        />
      )}
    </div>
  );
}

/**
 * 日报告 like a book (I9, JB175): the report opened, then 上一篇 / 下一篇,
 * ← / → and a sideways swipe through every report of its project in its
 * month, and 上个月 / 下个月 to that project's other months. The bar says
 * 「项目 · 2026 年 11 月 · 第 n / 共 N 篇」.
 *
 * The client (11-12): 「同一个项目、同一个月份的所有日报告，可以通过「上一篇」
 * 「下一篇」连续查看，不需要退出再重新打开」. So the pages are not the rows of
 * the list it was opened from - whatever that list's days, writer, keyword
 * or 「全部项目」 - but the opened report's project and month
 * (`get_month_book`), oldest first. Under 「全部项目」 a report opens its own
 * project's book; nothing turns from one project into another.
 *
 * The book holds ids and names only, so each report is read in full as it is
 * turned to, and its neighbours are fetched ahead.
 */
export function DailyReportBook({
  report: opened,
  onClose,
  onChanged,
}: {
  /** The report opened: the book is its project's month, open at it. */
  report: string;
  onClose: () => void;
  /** After a report was corrected or removed from the book. */
  onChanged?: () => void;
}) {
  const t = useTranslations("progressPage");
  const qc = useQueryClient();
  // Which month: the opened report's, then one chosen with 上个月 / 下个月.
  const [which, setWhich] = useState<DailyReportMonthBookQuery>({ report: opened });
  // The report on show; `null` after a change of month - that month's first.
  const [current, setCurrent] = useState<string | null>(opened);
  const [direction, setDirection] = useState<-1 | 0 | 1>(0);
  const book = useQuery({
    queryKey: ["daily-reports", "month-book", which],
    queryFn: () => getDailyReportMonthBook(which),
    // The bar and the page stay up while another month comes.
    placeholderData: keepPreviousData,
  });
  const pages = book.data?.reports ?? [];
  // Never a page of the month turned from while the next month is coming.
  const id = shownReport(current, pages, book.isPlaceholderData);
  const report = useQuery({
    queryKey: ["daily-reports", "one", id],
    queryFn: () => getDailyReport(id!),
    enabled: Boolean(id),
    // The page turned from stays up until the next one has come (no flash).
    placeholderData: keepPreviousData,
  });
  const position = bookPlace(pages, id ?? report.data?.id);
  const total = pages.length;
  // A month left with no report (the last one removed elsewhere): nothing to show.
  const empty = book.isSuccess && !book.isPlaceholderData && total === 0;
  useEffect(() => {
    if (empty) onClose();
  }, [empty, onClose]);

  // The pages either side, read ahead so a turn shows at once.
  useEffect(() => {
    if (!id) return;
    for (const by of [-1, 1] as const) {
      const next = turnTo(position, total, by);
      const nextId = next === null ? undefined : pages[next]?.id;
      if (nextId) {
        void qc.prefetchQuery({
          queryKey: ["daily-reports", "one", nextId],
          queryFn: () => getDailyReport(nextId),
        });
      }
    }
  }, [id, pages, position, qc, total]);

  const turn = (by: -1 | 1) => {
    // Not while another month is coming: its pages are not here yet.
    if (!id) return;
    const next = turnTo(position, total, by);
    if (next === null) return;
    setDirection(by);
    setCurrent(pages[next].id);
  };
  const month = book.data?.month ?? "";
  const months = book.data?.months ?? [];
  const toMonth = (by: -1 | 1) => {
    const target = neighbourMonth(months, month, by);
    if (!target || !book.data) return;
    setDirection(by);
    setWhich({ project: book.data.project.id, month: target });
    setCurrent(null);
  };
  const notice = (
    <>
      <QueryFailedNote query={book} what={t("tabs.reports")} />
      <QueryFailedNote query={report} what={t("tabs.reports")} />
    </>
  );

  if (!report.data || !book.data) {
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("tabs.reports")}</DialogTitle>
            <DialogDescription className="sr-only">{t("tabs.reports")}</DialogDescription>
          </DialogHeader>
          {book.isError || report.isError ? (
            notice
          ) : (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          )}
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <DailyReportView
      report={report.data}
      onClose={onClose}
      onSaved={(saved) => {
        qc.setQueryData(["daily-reports", "one", saved.id], saved);
        // The book of where it is now: new days may have moved it to
        // another month (the save already asked for every book again).
        setWhich({ report: saved.id });
        setCurrent(saved.id);
        setDirection(0);
        onChanged?.();
      }}
      onRemoved={() => {
        onChanged?.();
        onClose();
      }}
      book={{
        position,
        total,
        direction,
        turning: report.isPlaceholderData || book.isPlaceholderData,
        onTurn: turn,
        project: book.data.project.name || book.data.project.code,
        month,
        months,
        onMonth: toMonth,
        notice,
      }}
    />
  );
}

/** What an opened report needs to be one page of a book (I9, JB175). */
export interface DailyReportBookNav {
  /** 0-based, within the month. */
  position: number;
  /** The reports of this project in this month. */
  total: number;
  /** The way the last turn went, for the page's slide in. */
  direction: -1 | 0 | 1;
  /** The next page is still on its way; this one stays up meanwhile. */
  turning: boolean;
  onTurn: (by: -1 | 1) => void;
  /** The book's project, as the bar names it. */
  project: string;
  /** The book's month, `YYYY-MM`. */
  month: string;
  /** The months this project has reports in (上个月 / 下个月 go only there). */
  months: readonly string[];
  onMonth: (by: -1 | 1) => void;
  /** Why the next page could not be read. */
  notice?: ReactNode;
}

/**
 * 上个月 · 上一篇 · 「项目 · 2026 年 11 月 · 第 n / 共 N 篇」 · 下一篇 · 下个月
 * (JB175). On a phone the words sit on their own line above the buttons.
 */
export function BookBar({ book }: { book: DailyReportBookNav }) {
  const t = useTranslations("progressPage.reports.book");
  const locale = useLocale();
  const counter = bookCounter(book.position, book.total);
  const first = turnTo(book.position, book.total, -1) === null;
  const last = turnTo(book.position, book.total, 1) === null;
  const earlier = neighbourMonth(book.months, book.month, -1);
  const later = neighbourMonth(book.months, book.month, 1);
  const place = [
    book.project,
    book.month ? t("month", monthWords(book.month, locale)) : "",
    t("position", counter),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div
      data-book-bar
      className="sticky -top-4 z-10 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b border-panel-border bg-popover px-4 py-2"
    >
      <div className="flex gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={!earlier}
          disabledReason={t("noEarlierMonth")}
          onClick={() => book.onMonth(-1)}
        >
          <ChevronsLeft />
          {t("previousMonth")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={first}
          disabledReason={t("first")}
          onClick={() => book.onTurn(-1)}
        >
          <ChevronLeft />
          {t("previous")}
        </Button>
      </div>
      <span
        data-book-place
        className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-center text-sm font-medium tabular max-sm:order-first max-sm:basis-full"
        aria-live="polite"
      >
        {book.turning && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
        {place}
      </span>
      <div className="flex gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={last}
          disabledReason={t("last")}
          onClick={() => book.onTurn(1)}
        >
          {t("next")}
          <ChevronRight />
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!later}
          disabledReason={t("noLaterMonth")}
          onClick={() => book.onMonth(1)}
        >
          {t("nextMonth")}
          <ChevronsRight />
        </Button>
      </div>
    </div>
  );
}

/** One record of a report: when, 施工分类, percentage, the note, its photographs. */
function EntryBlock({
  entry,
  onOpen,
}: {
  entry: DailyReportEntry;
  onOpen?: (photoId: string) => void;
}) {
  const t = useTranslations("progressPage");
  const tRoot = useTranslations();
  const df = useDateFormat();
  const percent = usePercentText();
  // JB346 (客户 12-03 事项 24 「双向追溯」): the entry opens its 进度记录.
  const [recordOpen, setRecordOpen] = useState(false);
  const heading = [
    entry.captured_at ? df.dateTime(entry.captured_at) : null,
    entry.phase_name,
    percent(entry.percent_complete),
    entry.recorded_by_name,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="space-y-2 rounded-xl border border-panel-border p-3">
      {!entry.is_deleted ? (
        <Button
          size="sm"
          variant="outline"
          className="float-right"
          data-slot="daily-entry-open-record"
          onClick={() => setRecordOpen(true)}
        >
          {entry.record_no ? `${tRoot("jb346.openRecord")} ${entry.record_no}` : tRoot("jb346.openRecord")}
        </Button>
      ) : null}
      {recordOpen ? <InPlaceRecord kind="PROGRESS" id={entry.id} onClose={() => setRecordOpen(false)} /> : null}
      {entry.is_deleted ? (
        // D4: deleted after the report was saved; the report keeps it.
        <span className="inline-flex rounded-md bg-tone-rose/10 px-1.5 py-0.5 text-xs font-medium text-tone-rose">
          {t("reports.recordDeleted")}
        </span>
      ) : null}
      <p className="text-sm font-medium">{heading}</p>
      <p className="whitespace-pre-wrap text-sm text-foreground/85">
        <span className="font-medium text-muted-foreground">{t("reports.note")}：</span>
        {entry.description.trim() || t("reports.noNote")}
      </p>
      {entry.photos.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("reports.noPhotos")}</p>
      ) : (
        <PhotoGrid>
          {entry.photos.map((photo) => (
            <PhotoTile key={photo.id} photo={photo} onOpen={onOpen ? () => onOpen(photo.id) : undefined} />
          ))}
        </PhotoGrid>
      )}
    </li>
  );
}

/**
 * Every record of the report, each with its note and photographs. No tick
 * boxes since JB423 (客户 12-15 事项 1 「取消逐条记录及照片的人工勾选、全选及全不选
 * 操作」): the form shows what the report will hold, all of it.
 */
export function EntryList({ entries }: { entries: DailyReportEntry[] }) {
  const t = useTranslations("progressPage");
  const photos = entries.flatMap((entry) => entry.photos);
  const viewer = usePhotoViewer(photos, t("tabs.reports"));
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("reports.noRecords")}</p>;
  }
  return (
    <>
      <ul className="space-y-2">
        {entries.map((entry) => (
          <EntryBlock
            key={entry.id}
            entry={entry}
            onOpen={(photoId) => viewer.open(photos.findIndex((photo) => photo.id === photoId))}
          />
        ))}
      </ul>
      {viewer.viewer}
    </>
  );
}

/** One report opened: its text, then every record and photograph it holds. */
export function DailyReportView({
  report,
  onClose,
  onSaved,
  onRemoved,
  book,
}: {
  report: DailyReport;
  onClose: () => void;
  /**
   * The report as saved after 修改. Whoever holds `report` replaces it, so
   * the new text and photos show at once (B4 audit #20).
   */
  onSaved?: (saved: DailyReport) => void;
  /** After 删除 from 修改; closes the view when not given. */
  onRemoved?: () => void;
  /** Turned like a book through its project's month of reports (I9, JB175). */
  book?: DailyReportBookNav;
}) {
  const t = useTranslations("progressPage");
  const t352 = useTranslations("jb352");
  const locale = useLocale();
  const df = useDateFormat();
  const reference = useReportReference();
  const { can } = useAuth();
  const [editing, setEditing] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  // ← / → while this report is the dialog on top; a photograph opened over
  // it keeps them for itself.
  useArrowKeys((step) => book?.onTurn(step), {
    enabled: Boolean(book) && !editing,
    owner: contentRef,
  });
  // A new page starts at its top.
  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [report.id]);
  if (editing) {
    return (
      <DailyReportDialog
        project={report.project}
        report={report}
        onClose={() => setEditing(false)}
        onSaved={(saved) => {
          setEditing(false);
          onSaved?.(saved);
        }}
        onRemoved={onRemoved ?? onClose}
      />
    );
  }
  // A sideways stroke on a phone turns the page. Only one that starts inside
  // this dialog: a photograph opened over it is its own (a portal, outside).
  const swipe = book
    ? {
        onTouchStart: (event: React.TouchEvent) => {
          const point = event.touches[0];
          touch.current =
            point && contentRef.current?.contains(event.target as Node)
              ? { x: point.clientX, y: point.clientY }
              : null;
        },
        onTouchEnd: (event: React.TouchEvent) => {
          const from = touch.current;
          touch.current = null;
          const point = event.changedTouches[0];
          if (!from || !point || !isTopDialog(contentRef.current)) return;
          const step = swipeStep(point.clientX - from.x, point.clientY - from.y);
          if (step !== null) book.onTurn(step);
        },
      }
    : {};
  return (
    // A photo printed or sent from inside the report is the report's row in
    // 操作记录, which opens this report again (JB183 做法 6).
    <RecordSendTargetProvider value={{ recordKind: "DAILY_REPORT", recordId: report.id }}>
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        ref={contentRef}
        className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl"
        // The window itself takes the focus: on its first button, a greyed
        // 【上个月】, the reason opened over the 日报天气 line (JB428).
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          contentRef.current?.focus();
        }}
        {...swipe}
      >
        <DialogHeader>
          {/* JB352 (客户 12-07 「同时请优化日报告标题字体，避免日期及天气资料重复
              显示」): a plain title, 「日报告 · 项目」, in a clear larger type; under
              it the days and the 日报天气, one line each, nowhere else. (The
              填写人 is the line below, as before.) */}
          <DialogTitle className="text-2xl font-bold" data-slot="report-title">
            {t352("titleWithProject", { project: report.project_name })}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-0.5" data-slot="report-facts">
              <ReportFacts report={report} />
            </div>
          </DialogDescription>
        </DialogHeader>
        {book && <BookBar book={book} />}
        {book?.notice}
        <ReportSigners report={report} />
        <div
          key={report.id}
          className={cn(
            "grid gap-4",
            book && book.direction !== 0 && "animate-in fade-in-0 duration-200 motion-reduce:animate-none",
            book?.direction === 1 && "slide-in-from-right-10",
            book?.direction === -1 && "slide-in-from-left-10",
          )}
        >
        {/* 图15: the report is a file to send - 预览 · 打印 · 导出 · 发送. */}
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <FileActionButtons
            label={t("reports.file")}
            source={{
              // Named by its number, 「日报告」 and its days - not its 日报天气
              // line, which is the weather alone since JB352.
              load: () => dailyReportPdfFile(report.id, locale, reference(report)),
              title: reference(report),
              // A preview is inline and unsigned; 打印 · 导出 · 发送 from it
              // fetch again with the PIN's grant, so the report is signed
              // for the export and its log row names it (JB27 review #4).
              exportedOnServer: true,
              recordKind: "DAILY_REPORT",
              recordId: report.id,
              project: report.project,
            }}
          />
        </div>
        {/* JB336: the 「内容」 as it was formatted; a report from before, as typed. */}
        {report.body_html ? (
          <ReportHtml html={report.body_html} className="space-y-1 text-sm leading-relaxed" />
        ) : (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">
            {report.body || t("reports.noBody")}
          </p>
        )}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("reports.content")} · {t("reports.counts", { records: report.record_count, photos: report.photo_count })}
          </h3>
          <p className="text-xs text-muted-foreground">
            {report.collected_at
              ? t("reports.collectedAt", { when: df.dateTime(report.collected_at) })
              : t("reports.legacy")}
          </p>
          <EntryList entries={report.entries} />
        </section>
        {/* JB336 「电子签名」, at the foot as on the PDF. */}
        <ReportSignatureView report={report} />
        {/* 发送记录 (JB65): every send of this record, to whom and whether it went. */}
        <RecordSendLog recordKind="DAILY_REPORT" recordId={report.id} />
        </div>
        {can("progress.manage") && (
          <DialogFooter>
            <Button
              variant="outline"
              disabled={Boolean(book?.turning)}
              disabledReason={t("reports.book.waiting")}
              onClick={() => setEditing(true)}
            >
              <Pencil />
              {t("reports.edit")}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
    </RecordSendTargetProvider>
  );
}

/**
 * The days' notes as lines for the report's text (「带入这几天的备注」):
 * 「10/11 08:28 · 钢结构：F4 的钢结构…」, records without a note left out.
 */
export function notesText(
  entries: DailyReportEntry[],
  when: (value: string) => string,
): string {
  return entries
    .filter((entry) => entry.description.trim())
    .map((entry) =>
      `${[entry.captured_at ? when(entry.captured_at) : "", entry.phase_name].filter(Boolean).join(" · ")}：${entry.description.trim()}`,
    )
    .join("\n");
}

/**
 * Write a daily report, or correct one.
 *
 * Opened on today (or the days the photo wall was filtered to). What those
 * days hold is shown below the text: every record with its note and
 * photographs - all of them go into the report (JB423, 客户 12-15 事项 1:
 * 「系统自动关联该日期范围内的全部施工记录、备注及照片」; no tick boxes). A
 * report being corrected shows what it froze until its days change or
 * 「重新整理」 is pressed; then it shows what the days hold now (「用户调整
 * 日期范围后，系统自动更新关联的记录、备注及照片」), and saving keeps that.
 */
export function DailyReportDialog({
  project: initialProject,
  report,
  days: initialDays,
  onClose,
  onSaved,
  onRemoved,
}: {
  project: string;
  report?: DailyReport;
  /** The days to open on: the photo wall's filter. Today when not given. */
  days?: { from: string; to: string };
  onClose: () => void;
  onSaved: (report: DailyReport) => void;
  onRemoved?: () => void;
}) {
  const t = useTranslations("progressPage");
  const t352 = useTranslations("jb352");
  const t428 = useTranslations("jb428");
  const t423 = useTranslations("jb423");
  const locale = useLocale();
  const df = useDateFormat();
  const qc = useQueryClient();
  // JB399 (客户 12-12 事项 2 「工程进度、日报告及其他业务报告，在开始填写、编辑及
  // 预览时，无需输入签核密码，完成后最终确认时才输入一次」): the editor opens at
  // once; 【保存】 (and 删除) ask for the PIN when the server answers
  // `sign_off_pin_required`. JB440 (客户 2027-01-01 事项 1 「每次修改必须通过六位数
  // 签名及密码验证」): at every change, whatever was signed a minute before.
  const today = localDay(null);
  const startDay = initialDays?.from || initialDays?.to || today;
  const [project, setProject] = useState(report?.project ?? initialProject);
  const [from, setFrom] = useState(report?.report_date ?? startDay);
  const [to, setTo] = useState(report?.end_date ?? report?.report_date ?? (initialDays?.to || startDay));
  // 日报天气 (JB186, 客户 11-13: 「日报名称改为日报天气」). Since JB352 (客户
  // 12-07 「避免日期及天气资料重复显示」) the box holds the weather alone, the
  // days being the two boxes above it; the PDF prints it at its top right.
  // JB428 (客户 12-17 事项 1: 「必须由系统自动生成。此栏必须锁定为只读，不允许用户
  // 手动修改、删除或覆盖。用户需要补充天气情况，可以在下方报告正文中填写。」): shown,
  // never typed and never sent - the server makes it again at every save. For
  // a saved report (`report`) it is the line that saving would leave: the one
  // the system made on the writing day stays (`kept`), words somebody typed
  // before are replaced (`replaces`, said under it). The rain counts from the
  // project's first rain record to today whatever the days chosen (JB423).
  // query-failure: said under the box (jb428.none); the save writes the line whether or not it could be shown
  const weather = useQuery({
    queryKey: ["daily-reports", "weather", project, report?.id ?? "", locale],
    queryFn: () => getDailyReportWeather({ project, report: report?.id, lang: locale }),
    enabled: Boolean(project),
  });
  const weatherLine = weather.data?.text ?? "";
  const [body, setBody] = useState(report?.body ?? "");
  // JB336 (客户 12-03 事项 14): the formatted 「内容」; an old plain report
  // opens as its lines.
  const [bodyHtml, setBodyHtml] = useState(report?.body_html || plainToHtml(report?.body ?? ""));
  // An old plain report saved without touching its text stays plain, as typed.
  const [formatted, setFormatted] = useState(Boolean(report?.body_html));
  // JB336 「电子签名」 (optional): a new drawing replaces the one kept.
  const [signature, setSignature] = useState<File | undefined>(undefined);
  const [resigning, setResigning] = useState(!report?.signature_url);
  const t336 = useTranslations("jb336");
  // A report being corrected shows what it froze until the reader asks for
  // the days again; a new one always shows what the days hold.
  const [recollect, setRecollect] = useState(!report);
  const [nothingToBring, setNothingToBring] = useState(false);
  const daysChanged = report ? from !== report.report_date || (to || from) !== (report.end_date ?? report.report_date) : false;
  const live = recollect || daysChanged;
  // JB416: no 31-day cap - 「允许自由选择开始及结束日期，包括累计一年或更长时间」.
  const lastDay = to && to >= from ? to : from;
  const collection = useQuery({
    queryKey: ["daily-reports", "collect", project, from, lastDay],
    queryFn: () => collectDailyReportEntries({ project, date_from: from, date_to: lastDay }),
    enabled: live && Boolean(project && from),
  });
  // A saved report's form reads everything it collected (the book does not
  // carry it) - all of which it holds once saved (JB423).
  const formRead = useQuery({
    queryKey: ["daily-reports", "form", report?.id],
    queryFn: () => getDailyReportForForm(report!.id),
    enabled: Boolean(report),
  });
  const entries = live ? (collection.data?.entries ?? []) : (formRead.data?.candidates ?? []);
  const listed = live ? collection : formRead;
  const counts = {
    records: entries.length,
    photos: entries.reduce((sum, entry) => sum + entry.photos.length, 0),
  };
  const bringNotes = () => {
    // The notes of the records going into the report: all of them (JB423).
    const notes = notesText(entries, (value) => df.dateTime(value));
    setNothingToBring(!notes);
    if (!notes || body.includes(notes)) return;
    setBody(body.trim() ? `${body.trimEnd()}\n\n${notes}` : notes);
    setBodyHtml(`${bodyHtml}${plainToHtml(notes)}`);
    setFormatted(true);
  };
  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        // The language of the 日报天气 line the server writes (JB428).
        lang: locale,
        body,
        ...(formatted ? { body_html: bodyHtml } : {}),
        report_date: from,
        end_date: lastDay === from ? null : lastDay,
        recollect: live,
        ...(signature ? { signature: await fileAsDataUrl(signature) } : {}),
      };
      return report ? updateDailyReport(report.id, payload) : createDailyReport({ ...payload, project });
    },
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: ["daily-reports"] });
      onSaved(saved);
    },
  });
  // Removing one written by mistake: a switch, then the button (spec rule 8).
  const [removeArmed, setRemoveArmed] = useState(false);
  const [removeReason, setRemoveReason] = useState("");
  const [refusal, setRefusal] = useState("");
  const removal = useMutation({
    mutationFn: () => deleteDailyReport(report!.id, removeReason.trim()),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["daily-reports"] });
      (onRemoved ?? onClose)();
    },
    onError: (error) =>
      setRefusal(
        error instanceof ApiError && error.code === SIGN_OFF_CANCELLED
          ? ""
          : error instanceof ApiError
            ? error.message
            : t("removeFailed"),
      ),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* JB336: wider, for the toolbar and a long report or meeting notes. */}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          {/* JB352 「优化日报告标题字体」: a clear, larger title. */}
          <DialogTitle className="text-xl font-bold">
            {report ? t("reports.editTitle") : t("reports.write")}
          </DialogTitle>
          <DialogDescription>{t352("help")}</DialogDescription>
        </DialogHeader>
        <SignerNote report={report} />
        {report ? (
          // JB440 (客户 2027-01-01 事项 1): every change is signed, then archived again.
          <p className="text-sm text-muted-foreground" data-slot="report-rearchive-hint">{t("reports.rearchiveHint")}</p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <FieldWrapper label={t("project")} required>
            {report ? (
              <p className="py-2 text-sm font-medium">{report.project_name}</p>
            ) : (
              <ProjectPicker
                value={project}
                onValueChange={setProject}
                placeholder={t("chooseProject")}
              />
            )}
          </FieldWrapper>
          <FieldWrapper label={t("dateFrom")} required>
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </FieldWrapper>
          <FieldWrapper label={t("dateTo")}>
            <Input
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
            />
          </FieldWrapper>
        </div>
        {/* JB428: made by the system, locked - not a box to type in. */}
        <FieldWrapper label={t("reports.name")}>
          <div className="space-y-1" data-slot="report-weather">
            <output
              aria-live="polite"
              className="flex min-h-10 items-start gap-2 rounded-lg border border-dashed bg-muted/50 px-3 py-2 text-sm"
            >
              <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 break-words">
                {weatherLine || (!project ? "—" : weather.isPending ? t428("loading") : t428("none"))}
              </span>
            </output>
            <p className="text-xs text-muted-foreground">{t428(weather.data?.kept ? "kept" : "hint")}</p>
            {weather.data?.replaces ? (
              <p className="text-xs font-medium text-foreground" data-slot="report-weather-replaces">
                {t428("replaces", { line: weather.data.replaces })}
              </p>
            ) : null}
          </div>
        </FieldWrapper>
        <FieldWrapper label={t("reports.body")}>
          {/* JB336: a toolbar above the box, and a box of at least 16 lines. */}
          <ReportEditor
            label={t("reports.body")}
            value={bodyHtml}
            onChange={(html, text) => {
              if (html === bodyHtml) return;
              setBodyHtml(html);
              setBody(text);
              setFormatted(true);
            }}
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={entries.length === 0}
              disabledReason={t("reports.noRecords")}
              onClick={bringNotes}
            >
              <NotebookPen />
              {t("reports.bringNotes")}
            </Button>
            {nothingToBring && (
              <span className="text-xs text-muted-foreground">{t("reports.noNotes")}</span>
            )}
          </div>
        </FieldWrapper>
        <section className="space-y-2" data-slot="report-choices">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("reports.content")} · {t("reports.counts", counts)}
            </h3>
            {/* JB423: no 全选 / 全不选 - everything of the days goes in. */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto"
              disabled={!project}
              disabledReason={t("chooseProject")}
              title={t("reports.recollectHint")}
              onClick={() => {
                if (live) void collection.refetch();
                else setRecollect(true);
              }}
            >
              {collection.isFetching ? <Loader2 className="animate-spin" /> : <RefreshCw />}
              {t("reports.recollect")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground" data-slot="report-auto-hint">{t423("autoHint")}</p>
          <p className="text-xs text-muted-foreground">
            {live ? t("reports.liveHint") : report?.collected_at
              ? t("reports.collectedAt", { when: df.dateTime(report.collected_at) })
              : t("reports.legacy")}
          </p>
          <QueryFailedNote query={collection} what={t("reports.content")} />
          <QueryFailedNote query={formRead} what={t("reports.content")} />
          {!project ? (
            <p className="text-sm text-muted-foreground">{t("chooseProject")}</p>
          ) : listed.isLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : (
            <EntryList entries={entries} />
          )}
        </section>
        {/* JB336 「在页面底部设置电子签名区域」 - optional; kept unless signed again. */}
        <section className="space-y-2 rounded-xl border p-3" data-slot="report-signature">
          {resigning ? (
            <FieldSignaturePad
              label={t336("signature")}
              clearLabel={t336("signatureClear")}
              hint={t336("signatureHint")}
              value={signature}
              onChange={setSignature}
            />
          ) : (
            <>
              <p className="text-sm font-medium">{t336("signature")}</p>
              {report?.signature_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={report.signature_url}
                  alt={t336("signature")}
                  className="h-24 max-w-72 rounded border border-panel-border bg-paper object-contain p-1"
                />
              ) : null}
              <p className="text-xs text-muted-foreground">
                {t336("keepSignature", {
                  name: report?.signed_name || "—",
                  when: report?.signed_at ? df.dateTime(report.signed_at) : "—",
                })}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={() => setResigning(true)}>
                {t336("resign")}
              </Button>
            </>
          )}
        </section>
        {report && (
          <div className="space-y-3 rounded-xl border border-tone-rose/25 bg-tone-rose/6 p-3">
            <label className="flex items-start gap-3">
              <Switch
                checked={removeArmed}
                onCheckedChange={(next) => {
                  setRemoveArmed(next);
                  setRefusal("");
                }}
                aria-label={t("reports.remove.switch")}
              />
              <span>
                <span className="block text-sm font-medium">{t("reports.remove.switch")}</span>
                <span className="block text-xs text-muted-foreground">{t("reports.remove.hint")}</span>
              </span>
            </label>
            {removeArmed && (
              <>
                <FieldWrapper label={t("reports.remove.reason")} required>
                  <Textarea
                    rows={2}
                    maxLength={500}
                    value={removeReason}
                    onChange={(event) => {
                      setRemoveReason(event.target.value);
                      setRefusal("");
                    }}
                  />
                </FieldWrapper>
                <Button
                  variant="destructive"
                  className="w-full"
                  requires={[[removeReason.trim(), t("reports.remove.reason")]]}
                  disabled={removal.isPending || save.isPending}
                  onClick={() => removal.mutate()}
                >
                  {removal.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />}
                  {t("reports.remove.confirm")}
                </Button>
              </>
            )}
            {refusal && (
              <p role="alert" className="text-sm text-destructive">
                {refusal}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button
            requires={[
              [project, t("project")],
              [from, t("dateFrom")],
            ]}
            disabled={save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 「填写人：完整姓名（账号）· dd/mm/yyyy hh:mm · 已用签核密码确认」 */
function signerLine(
  signature: DailyReportSignature,
  when: (value: string) => string,
  signedWord: string,
): string {
  return [
    signature.signer_account
      ? `${signature.signer_name} (${signature.signer_account})`
      : signature.signer_name,
    when(signature.signed_at),
    signature.pin_verified ? signedWord : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * 填写人 and 修改记录 on an opened report (I29, ID69). Read-only: the server
 * writes them from the signed-in account; nothing here can change a name.
 */
function ReportSigners({ report }: { report: DailyReport }) {
  const t = useTranslations("progressPage");
  const t336 = useTranslations("jb336");
  const df = useDateFormat();
  const signatures = report.signatures ?? [];
  const written = signatures.find((row) => row.action === "CREATE");
  const history = signatures.filter((row) => row.action !== "CREATE");
  const when = (value: string) => df.dateTime(value);
  return (
    <section className="space-y-1.5 rounded-lg border bg-muted/30 p-3 text-sm" data-testid="report-signers">
      <p>
        <span className="font-medium">{t("reports.signer.author")}：</span>
        {written
          ? signerLine(written, when, t("reports.signer.pinSigned"))
          : report.author_name
            ? `${report.author_name} · ${when(report.created_at)}`
            : "—"}
      </p>
      {report.archived_at ? (
        <p className="text-success" data-slot="report-archived">
          {t("reports.archivedBy", { when: when(report.archived_at), name: report.archived_by_name || "—" })}
        </p>
      ) : null}
      {history.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">
            {t("reports.signer.history", { count: history.length })}
          </summary>
          <ul className="mt-1.5 space-y-1 text-xs text-muted-foreground">
            {history.map((row) => (
              <li key={row.id}>
                <span className="font-medium text-foreground">
                  {row.action === "SIGN" ? t336("signerAction") : t(`reports.signer.action.${row.action}`)}
                </span>
                {" · "}
                {signerLine(row, when, t("reports.signer.pinSigned"))}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/**
 * JB336 「电子签名」 on an opened report, at its foot as on the PDF: the drawing
 * (white, JB172) with who signed and when, or 「未签名」.
 */
export function ReportSignatureView({ report }: { report: DailyReport }) {
  const t336 = useTranslations("jb336");
  const df = useDateFormat();
  return (
    <section className="space-y-1.5 rounded-lg border p-3 text-sm" data-slot="report-signature-view">
      <p className="font-medium">{t336("signature")}</p>
      {report.signature_url ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={report.signature_url}
            alt={t336("signature")}
            className="h-24 max-w-72 rounded border border-panel-border bg-paper object-contain p-1"
          />
          <p className="text-xs text-muted-foreground">
            {[report.signed_name, report.signed_at ? df.dateTime(report.signed_at) : ""].filter(Boolean).join(" · ")}
          </p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">{t336("noSignature")}</p>
      )}
    </section>
  );
}

/** A drawn signature as the JSON body carries it (`data:image/png;base64,…`). */
export function fileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("read"));
    reader.readAsDataURL(file);
  });
}

/** In the editor: who is writing - the signed-in account, not a field. */
function SignerNote({ report }: { report?: DailyReport }) {
  const t = useTranslations("progressPage");
  const { user } = useAuth();
  if (!user) return null;
  return (
    <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm">
      <span className="font-medium">
        {report ? t("reports.signer.editor") : t("reports.signer.author")}：
      </span>
      {user.full_name} ({user.email}) · {t("reports.signer.fixed")}
    </p>
  );
}
