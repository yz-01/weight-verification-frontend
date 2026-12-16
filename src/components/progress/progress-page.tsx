"use client";

/**
 * 工程进度 as one page with five tabs (2026-10 B17):
 * 施工分类 | 现场照片 | 日报告 | 施工计划 | 项目进度摘要 - and since JB192
 * (客户 11-13 晚上) a sixth, 雨天记录 (`?tab=rain`): the Rainy Weather
 * records, their statistics, the month's PDF and the tick-and-pack list.
 *
 * The boss opens one page and finds the site's photographs, the daily
 * reports written from them, the schedule, and a summary the project
 * manager arranges himself. The tab is in the address (`?tab=`), and the
 * project chosen (`?project=`) travels from one tab to the next.
 *
 * 施工计划 is `SchedulePlanningWorkspace` itself. `/schedule` still opens it
 * on its own; the left menu no longer lists it (Q9) - this tab is the way in.
 *
 * 现场照片 opens on the photographs; 「进度记录」 beside it is the record list
 * the page used to be (detail, remarks, upload, conversation, 确认归档,
 * export), unchanged.
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, PenLine, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { SiteProgressOffice } from "@/components/contractor-ops/office-module-lists";
import { DailyReportBook, DailyReportDialog, DailyReportsTab } from "@/components/progress/daily-reports";
import { PhaseTab } from "@/components/progress/phase-tab";
import {
  DayRange,
  Pager,
  PhotoGrid,
  PhotoTile,
  usePhotoViewer,
} from "@/components/progress/progress-photos";
import { ProgressSummaryTab } from "@/components/progress/progress-summary";
import { RainRecordsTab } from "@/components/progress/rain-records";
import { useAuth } from "@/components/providers/auth-provider";
import { FilterSelect, ProjectListFilter } from "@/components/shared/module-records-table";
import { NewPhaseDialog } from "@/components/progress/new-phase-dialog";
import { FilterBar, ListHeader, QueryFailedNote } from "@/components/shared/page-primitives";
import { SchedulePlanningWorkspace } from "@/components/schedule-planning/schedule-planning-workspace";
import { InPlaceRecord } from "@/components/shared/in-place-record";
import { useUrlSelection } from "@/hooks/use-url-selection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExportButton } from "@/components/shared/export-button";
import { useDebounce } from "@/hooks/use-debounce";
import { useListQuery } from "@/hooks/use-list-query";
import { consultantLacks, type ConsultantItem } from "@/lib/consultant-modules";
import { cn } from "@/lib/utils";
import { exportProgressPhotos, getConstructionPhases } from "@/services/contractor-ops.service";
import { getProgressPhotos } from "@/services/progress-reports.service";

export const PROGRESS_TABS = ["phases", "photos", "reports", "schedule", "summary", "rain"] as const;
export type ProgressTab = (typeof PROGRESS_TABS)[number];

/** The tab a reader opens on: the photographs, as `/progress` always did. */
export const DEFAULT_PROGRESS_TAB: ProgressTab = "photos";

/**
 * The item of 工程进度 each tab belongs to, for a consultant (JB225, 客户 11-19
 * 事项 5): 施工分类, 工程时间轴 and 项目进度摘要 go with 施工进度 (Decision 3).
 */
const CONSULTANT_TAB_ITEMS: Readonly<Record<ProgressTab, ConsultantItem>> = {
  phases: "progress.records",
  photos: "progress.records",
  reports: "progress.daily_reports",
  schedule: "progress.schedule",
  summary: "progress.records",
  rain: "progress.rain",
};

/**
 * The tabs this reader has: 施工计划 only with the schedule feature; a
 * consultant only the tabs of the items head office ticked for him (JB225).
 */
export function progressTabsFor(features: readonly string[] | undefined): ProgressTab[] {
  return PROGRESS_TABS.filter(
    (tab) =>
      (tab !== "schedule" || (features ?? []).includes("schedule")) &&
      !consultantLacks(features, CONSULTANT_TAB_ITEMS[tab]),
  );
}

/** The parameters that survive a change of tab: which site, nothing else. */
export function progressTabHref(tab: ProgressTab, params: URLSearchParams): string {
  const next = new URLSearchParams();
  next.set("tab", tab);
  const project = params.get("project");
  if (project) next.set("project", project);
  return `/progress?${next.toString()}`;
}

function useProgressTab() {
  const { user } = useAuth();
  const params = useSearchParams();
  const tabs = progressTabsFor(user?.features);
  const asked = params.get("tab") as ProgressTab | null;
  // A consultant lands on the first tab he has (JB225: only 雨天记录 opens on
  // 雨天记录).
  const fallback = tabs.includes(DEFAULT_PROGRESS_TAB) ? DEFAULT_PROGRESS_TAB : (tabs[0] ?? DEFAULT_PROGRESS_TAB);
  const active: ProgressTab = asked && tabs.includes(asked) ? asked : fallback;
  // A tab typed in or linked to that head office has not opened to him.
  const refused = Boolean(
    asked && (PROGRESS_TABS as readonly string[]).includes(asked) && !tabs.includes(asked) &&
      consultantLacks(user?.features, CONSULTANT_TAB_ITEMS[asked]),
  );
  return { tabs, active, params, refused };
}

/** The five tabs, under the page title. Scrolls sideways on a phone. */
export function ProgressTabStrip() {
  const t = useTranslations("progressPage.tabs");
  const router = useRouter();
  const { tabs, active, params } = useProgressTab();
  return (
    <Tabs
      value={active}
      onValueChange={(next) =>
        router.replace(progressTabHref(next as ProgressTab, params), { scroll: false })
      }
      className="max-w-full"
    >
      <div className="-mx-1 overflow-x-auto px-1">
        <TabsList aria-label={t("label")}>
          {tabs.map((tab) => (
            <TabsTrigger key={tab} value={tab} className="px-3">
              {t(tab)}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
    </Tabs>
  );
}

export function ProgressPage() {
  // JB346 (客户 12-03 事项 24 「双向追溯」): `?record=<id>` - a notice about one
  // 进度记录 or 雨天记录 opens that record over the page, as other modules do.
  const [recordId, setRecordId] = useUrlSelection("record");
  const opened = recordId ? (
    <InPlaceRecord kind="PROGRESS" id={recordId} onClose={() => setRecordId(null)} />
  ) : null;
  return (
    <>
      <ProgressPageBody />
      {opened}
    </>
  );
}

function ProgressPageBody() {
  const tNav = useTranslations("nav.submodule");
  const t = useTranslations("progressPage");
  const tRoot = useTranslations();
  const { active, params, refused } = useProgressTab();
  const title = tNav("progressRecords");
  // JB225: 「总部没有为您在这个项目开通这一项。如需查看，请联系总部。」
  const refusedNote = refused ? (
    <p role="alert" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm" data-slot="item-refused">
      {tRoot("errors.api.consultant_sub_module_not_granted")}
    </p>
  ) : null;

  // The record list keeps its own header (title, count, add, export); the
  // tabs and the photo / record switch sit under it.
  if (active === "photos" && params.get("view") === "records") {
    return (
      <SiteProgressOffice
        above={
          <>
            {refusedNote}
            <ProgressTabStrip />
            <PhotoViewSwitch />
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      <ListHeader title={title} subtitle={t(`subtitle.${active}`)} />
      {refusedNote}
      <ProgressTabStrip />
      {active === "phases" && <PhaseTab />}
      {active === "photos" && <SitePhotosTab />}
      {active === "reports" && <DailyReportsTab />}
      {active === "schedule" && <ScheduleTab />}
      {active === "summary" && <ProgressSummaryTab />}
      {active === "rain" && <RainRecordsTab />}
    </div>
  );
}

/**
 * 施工计划: the schedule workspace on the project the other four tabs use
 * (`?project=`), so switching tabs keeps the site (B4 audit #7).
 */
function ScheduleTab() {
  const list = useListQuery(["project"]);
  return (
    <SchedulePlanningWorkspace
      project={list.filters.project ?? ""}
      onProjectChange={(project) => list.setFilters({ project })}
    />
  );
}

/** 照片 | 进度记录: the same photographs, as a wall or as their records. */
function PhotoViewSwitch() {
  const t = useTranslations("progressPage.photos");
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const view = params.get("view") === "records" ? "records" : "wall";
  const go = (next: "wall" | "records") => {
    const query = new URLSearchParams();
    query.set("tab", "photos");
    if (next === "records") query.set("view", "records");
    // The 搜索 too (JB68): both views read the same `search`.
    for (const key of ["project", "phase", "date_from", "date_to", "search"]) {
      const value = params.get(key);
      if (value) query.set(key, value);
    }
    router.replace(`${pathname}?${query.toString()}`, { scroll: false });
  };
  return (
    <div className="inline-flex h-10 rounded-lg border bg-card p-1 text-sm pointer-coarse:h-11" role="group" aria-label={t("viewLabel")}>
      {(["wall", "records"] as const).map((key) => (
        <button
          key={key}
          type="button"
          aria-pressed={view === key}
          onClick={() => go(key)}
          className={cn(
            "flex-1 rounded-md px-3 font-medium sm:flex-none",
            view === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {t(key === "wall" ? "viewWall" : "viewRecords")}
        </button>
      ))}
    </div>
  );
}

const WALL_PAGE = 48;

/**
 * 搜索 on the photo wall (JB68, Lucas 10-29: 「10,000张照片怎么处理」): type a
 * record number (PG-015), a remark, a 施工分类 or who recorded it; it works
 * with the 施工分类 and date filters. Applied a moment after typing stops, as
 * the 进度记录 list's search box is.
 */
export function PhotoSearch({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("progressPage.photos");
  const [draft, setDraft] = useState(value);
  const typed = useDebounce(draft.trim(), 300);
  useEffect(() => {
    if (typed !== value) onChange(typed);
    // Only the typed words push a change; reacting to `value` here would
    // fight the address when the back button restores it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);
  return (
    <div className="relative w-full min-w-0 sm:w-64">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        aria-label={t("search")}
        placeholder={t("search")}
        className="bg-card pl-9"
        data-testid="progress-photo-search"
      />
    </div>
  );
}

/**
 * 现场照片: every progress photograph, newest first, found by day and
 * 施工分类 - the construction's own; a rain record's are in 雨天记录 (JB429).
 * 「填写日报告」 writes the report of the days shown - every record
 * and photograph of them (H15, HD12), each with a tick box in the form, all
 * ticked to begin with (JB352).
 */
export function SitePhotosTab() {
  const t = useTranslations("progressPage");
  const t352 = useTranslations("jb352");
  const tOps = useTranslations("contractorOps");
  const { can } = useAuth();
  const list = useListQuery(["project", "phase", "date_from", "date_to"]);
  const project = list.filters.project ?? "";
  // 搜索 (JB68): the record's number, remark, 施工分类 and recorder.
  const search = list.search || undefined;
  const photos = useQuery({
    queryKey: ["progress-photos", "wall", list.filters, search, list.page],
    queryFn: () =>
      // JB429 (客户 12-17 事项 2 「雨天记录及相关照片保留在独立的「雨天记录」栏目」).
      getProgressPhotos({ ...list.filters, search, rain: "0", page: list.page, page_size: WALL_PAGE }),
  });
  const phases = useQuery({
    queryKey: ["construction-phases", project],
    queryFn: () => getConstructionPhases({ project: project || undefined, page_size: 200 }),
  });
  const rows = photos.data?.results ?? [];
  const total = photos.data?.count ?? 0;
  const [writing, setWriting] = useState(false);
  // The report just written from these photographs, opened in the book of
  // its project's month like any other (JB175).
  const [written, setWritten] = useState<string | null>(null);
  const qc = useQueryClient();
  // 「＋新增施工分类」 from the filter (H14, HD3).
  const [addingPhase, setAddingPhase] = useState(false);
  const viewer = usePhotoViewer(rows, t("tabs.photos"));
  const canWrite = can("progress.manage");

  return (
    <div className="space-y-4">
      <FilterBar>
        <PhotoViewSwitch />
        <PhotoSearch value={list.search} onChange={list.setSearch} />
        <ProjectListFilter list={list} />
        <FilterSelect
          list={list}
          param="phase"
          allLabel={t("photos.allPhases")}
          options={(phases.data?.results ?? []).filter((phase) => !phase.is_rain).map((phase) => ({
            value: phase.id,
            label: project ? phase.name : `${phase.name} · ${phase.project_name ?? ""}`,
          }))}
          onAdd={
            canWrite
              ? { label: t("photos.addPhase"), onSelect: () => setAddingPhase(true) }
              : undefined
          }
        />
        <DayRange
          from={list.filters.date_from ?? ""}
          to={list.filters.date_to ?? ""}
          onChange={(next) => list.setFilters(next)}
        />
        {/* The photographs listed, each with its record, as a file (H16). */}
        <ExportButton
          disabled={total === 0}
          disabledReason={t("photos.empty")}
          title={t("tabs.photos")}
          onExport={(format) =>
            exportProgressPhotos({
              format,
              title: t("tabs.photos"),
              query: { ...list.filters, search, rain: "0" },
              columns: [
                { key: "captured_at", label: tOps("progress.capturedAt") },
                { key: "project_name", label: tOps("field.project") },
                { key: "phase_name", label: tOps("field.phase") },
                { key: "percent_complete", label: tOps("field.percentComplete") },
                { key: "description", label: tOps("field.description") },
                { key: "latitude", label: tOps("field.latitude") },
                { key: "longitude", label: tOps("field.longitude") },
              ],
            })
          }
        />
      </FilterBar>
      <QueryFailedNote query={photos} what={t("tabs.photos")} />
      <QueryFailedNote query={phases} what={t("tabs.phases")} />

      {canWrite && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed bg-muted/20 p-3 text-sm">
          {/* JB423: the report takes in everything of its days - no ticking (客户 12-15 事项 1). */}
          <span className="text-muted-foreground">{t352("photosHint")}</span>
          <Button className="ml-auto" onClick={() => setWriting(true)}>
            <PenLine />
            {t("reports.write")}
          </Button>
        </div>
      )}

      {photos.isLoading ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-panel-border p-6 text-center text-sm text-muted-foreground">
          {photos.isError ? "—" : t("photos.empty")}
        </p>
      ) : (
        <PhotoGrid>
          {rows.map((photo, index) => (
            <PhotoTile key={photo.id} photo={photo} onOpen={() => viewer.open(index)} />
          ))}
        </PhotoGrid>
      )}
      {total > WALL_PAGE && (
        <Pager page={list.page} pages={Math.ceil(total / WALL_PAGE)} onPage={list.setPage} />
      )}
      {viewer.viewer}

      {addingPhase && (
        <NewPhaseDialog
          project={project}
          onClose={() => setAddingPhase(false)}
          onCreated={(phase) => {
            setAddingPhase(false);
            list.setFilters({ project: phase.project, phase: phase.id });
          }}
        />
      )}

      {writing && (
        <DailyReportDialog
          project={project}
          days={{ from: list.filters.date_from ?? "", to: list.filters.date_to ?? "" }}
          onClose={() => setWriting(false)}
          onSaved={(report) => {
            setWriting(false);
            // Shown at once from what the save answered (B4 audit #20).
            qc.setQueryData(["daily-reports", "one", report.id], report);
            setWritten(report.id);
          }}
        />
      )}
      {written && (
        <DailyReportBook key={written} report={written} onClose={() => setWritten(null)} />
      )}
    </div>
  );
}
