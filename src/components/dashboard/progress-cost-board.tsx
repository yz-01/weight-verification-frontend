"use client";

/**
 * 仪表盘 · 各 Package 综合施工进度对比 + 项目现场费用总览 (JB422, 客户 12-14b 事项 7 二).
 *
 * 「请将以下两项内容直接关联到仪表盘及总部大屏：1. 所有 Package 综合施工进度对比图 ——
 * 只需要一张综合图表，将所有工种的计划进度及实际进度集中显示，方便直接对比。2. 完整的
 * 项目现场费用总览（项目总费用、材料成本、设备租赁费用、Progress Claim（支出部分）、
 * 杂费报销、垃圾清运费用、人工费用、费用构成及占比图表）……所有数据必须自动关联及更新，
 * 支持按项目切换、费用日期筛选，并保持现有数据查看权限。主要目的是让老板打开仪表盘或
 * 总部大屏，就能一眼看清各工种的施工进度、落后程度及项目现场费用。」
 *
 * Nothing is worked out here:
 * - the packages are 项目进度摘要's own (`get_project_progress` →
 *   `phase_curves`, the same function), drawn as paired bars - 计划 behind,
 *   实际 on top in the package's colour - with 落后 / 超前 beside each;
 * - the costs are 报表中心「项目现场费用总览」's own (`site-cost-overview/
 *   get_overview`, the same function and rules: only settled amounts count,
 *   the rest is said under its line), with the share ring.
 *
 * Who sees what stays as it is: the packages need 施工计划's view right
 * (`schedule.view`) and the module; the costs need 报表中心's (`report.view`)
 * and are never a consultant's; 金额查看 off blanks every amount ("—").
 * Both refresh every minute and when the page comes back.
 *
 * JB424 (客户 12-15 事项 2 + 事项 3, 图1; 事项 3 came later and wins where they
 * differ): on the left the packages stand as columns (`PhaseCompareColumns`)
 * and under them sits 项目进度摘要's own 各 Package 综合进度对比 chart; the
 * right side (项目现场费用总览) is as it was. Left and right share one height.
 * Nothing new is worked out: same answers, same rights.
 */

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Coins, Layers, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { ringSegments } from "@/components/charts/chart-theme";
import { CombinedChart, percent, phaseColour, phaseGap } from "@/components/progress/phase-progress-curves";
import { useAuth } from "@/components/providers/auth-provider";
import { SOURCE_COLOR, rm, share } from "@/components/reports/site-cost-overview";
import { QueryFailedNote } from "@/components/shared/page-primitives";
import { ProjectPicker } from "@/components/site-operations/project-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { SchedulePhaseCurve, ScheduleProjectProgressPlan } from "@/interfaces/schedule-planning";
import { cn } from "@/lib/utils";
import { getProjectScheduleProgress } from "@/services/schedule-planning.service";
import {
  SITE_COST_SOURCES,
  getSiteCostBoard,
  type SiteCostAmount,
  type SiteCostOverview,
  type SiteCostSource,
} from "@/services/site-cost-overview.service";

/** One bar pair: a package (or the whole project) and its 计划 / 实际 now. */
export interface PhaseBarRow {
  key: string;
  name: string;
  /** The package's colour slot; `null` for the 项目总进度 row (neutral). */
  colourIndex: number | null;
  /** 未归类: drawn in the neutral grey, never a package colour (JB422). */
  unclassified?: boolean;
  planned: string;
  actual: string;
}

/** The rows of one schedule: 项目总进度 first, then each 施工分类 in its order. */
export function phaseBarRows(
  plan: Pick<ScheduleProjectProgressPlan, "summary" | "phase_curves">,
  words: { whole: string; unclassified: string },
): PhaseBarRow[] {
  return [
    {
      key: "whole",
      name: words.whole,
      colourIndex: null,
      planned: plan.summary?.planned_progress ?? "0",
      actual: plan.summary?.actual_progress ?? "0",
    },
    ...(plan.phase_curves ?? []).map((phase) => ({
      key: phase.phase_id ?? "unclassified",
      name: phase.unclassified ? words.unclassified : phase.name,
      colourIndex: phase.colour_index,
      unclassified: phase.unclassified,
      planned: phase.planned_progress,
      actual: phase.actual_progress,
    })),
  ];
}

function clampPercent(value: string) {
  const number = Number(value);
  return Math.max(0, Math.min(Number.isFinite(number) ? number : 0, 100));
}

function width(value: string) {
  return `${clampPercent(value)}%`;
}

/**
 * 所有 Package 综合施工进度对比: one row per package - its name, the 计划 bar
 * (faint, behind) and the 实际 bar (its colour, on top), the two figures and
 * 落后 x% in rose / 超前 x% in green. `size="wall"` is the big-screen type.
 */
export function PhaseCompareBars({ rows, size = "office" }: { rows: PhaseBarRow[]; size?: "office" | "wall" }) {
  const w = useTranslations("jb422");
  const wall = size === "wall";
  return (
    <ul className={cn(wall ? "space-y-[0.9rem]" : "space-y-3")} data-slot="phase-compare-bars">
      {rows.map((row) => {
        const colour = row.colourIndex === null ? "var(--foreground)" : phaseColour(row.colourIndex, row.unclassified);
        const gap = phaseGap({ planned_progress: row.planned, actual_progress: row.actual });
        return (
          <li key={row.key} data-slot="phase-compare-row" data-behind={gap > 0 ? "true" : "false"}>
            <div className={cn("flex items-baseline justify-between gap-2", wall ? "text-[1.5rem]" : "text-sm")}>
              <span className={cn("min-w-0 truncate", row.colourIndex === null ? "font-semibold" : "font-medium")}>
                {row.colourIndex !== null ? (
                  <span aria-hidden className={cn("mr-2 inline-block rounded-sm align-middle", wall ? "size-[1rem]" : "size-2.5")} style={{ background: colour }} />
                ) : null}
                {row.name}
              </span>
              <span className={cn("shrink-0 tabular-nums", wall ? "text-[1.3rem]" : "text-xs")}>
                <span className="text-muted-foreground">{w("barPlanned")} {percent(row.planned)}</span>
                <span className="mx-1.5 text-muted-foreground">·</span>
                <span className="font-semibold">{w("barActual")} {percent(row.actual)}</span>
                <span
                  className={cn(
                    "ml-2 rounded-full px-2 py-0.5 font-semibold",
                    gap > 0 ? "bg-tone-rose/15 text-tone-rose-fg" : gap < 0 ? "bg-tone-green/15 text-tone-green-fg" : "text-muted-foreground",
                  )}
                  data-slot="phase-gap"
                >
                  {gap > 0 ? w("behind", { value: percent(gap) }) : gap < 0 ? w("ahead", { value: percent(-gap) }) : w("onPlan")}
                </span>
              </span>
            </div>
            <div className={cn("relative mt-1 overflow-hidden rounded-full bg-muted", wall ? "h-[1.1rem]" : "h-3")} aria-hidden>
              {/* 计划: a faint band to where the plan should be today. */}
              <div className="absolute inset-y-0 left-0 rounded-full opacity-30" style={{ width: width(row.planned), background: colour }} />
              {/* 实际: solid, on top. */}
              <div className="absolute inset-y-[18%] left-0 rounded-full" style={{ width: width(row.actual), background: colour }} />
              {/* Where 计划 stands: a mark, so the gap reads at a glance. */}
              <div className="absolute inset-y-0 w-0.5 bg-foreground/60" style={{ left: `calc(${width(row.planned)} - 1px)` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const COLUMN_TICKS = [0, 20, 40, 60, 80, 100] as const;

/**
 * JB424 (客户 12-15 事项 3: 「左上方将现有横向进度条调整为竖向柱状图，保留项目总进度及各
 * Package 的计划、实际和落后百分比」; 事项 2 图1): the same rows as
 * `PhaseCompareBars`, standing up. One column per row on a 0-100% scale:
 * 计划 is the faint wide column behind with a dashed top where the plan
 * should be today, 实际 the solid column in front with its % above; under
 * each, the name, 计划 x% and 落后 / 超前 / 按计划 as on the bars. Many
 * packages scroll sideways instead of squeezing. The office board only: the
 * 总部大屏 keeps `PhaseCompareBars`.
 */
export function PhaseCompareColumns({ rows }: { rows: PhaseBarRow[] }) {
  const w = useTranslations("jb422");
  return (
    <div>
      <div className="flex gap-1.5" data-slot="phase-compare-columns">
        <div aria-hidden className="relative mt-6 h-48 w-9 shrink-0 text-2xs tabular-nums text-muted-foreground">
          {COLUMN_TICKS.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${tick}%` }}>
              {tick}%
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto pb-1">
          <ul
            className="grid pt-6"
            style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(0, 1fr))`, minWidth: `${rows.length * 4.75}rem` }}
          >
            {rows.map((row) => {
              const colour = row.colourIndex === null ? "var(--foreground)" : phaseColour(row.colourIndex, row.unclassified);
              const gap = phaseGap({ planned_progress: row.planned, actual_progress: row.actual });
              const top = Math.max(clampPercent(row.planned), clampPercent(row.actual));
              return (
                <li key={row.key} className="min-w-0" data-slot="phase-compare-column" data-behind={gap > 0 ? "true" : "false"}>
                  <div className="relative h-48" aria-hidden>
                    {COLUMN_TICKS.map((tick) => (
                      <span
                        key={tick}
                        className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-border" : "border-[var(--viz-grid)]")}
                        style={{ bottom: `${tick}%` }}
                      />
                    ))}
                    {/* 计划: faint and wide, behind; its dashed top is where the plan should be today. */}
                    <div
                      className="absolute bottom-0 left-[14%] right-[14%] rounded-t-md border-t-2 border-dashed"
                      style={{ height: width(row.planned), borderColor: colour, background: `color-mix(in oklab, ${colour} 22%, transparent)` }}
                      data-slot="phase-column-planned"
                    />
                    {/* 实际: solid, in front. */}
                    <div
                      className="absolute bottom-0 left-[28%] right-[28%] rounded-t-md"
                      style={{ height: width(row.actual), background: colour }}
                      data-slot="phase-column-actual"
                    />
                    <span
                      className="absolute inset-x-0 mb-1 text-center text-sm font-semibold tabular-nums"
                      style={{ bottom: `${top}%` }}
                    >
                      {percent(row.actual)}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 px-1 text-center">
                    <p
                      className={cn("line-clamp-2 break-words text-xs", row.colourIndex === null ? "font-semibold" : "font-medium")}
                      title={row.name}
                    >
                      {row.colourIndex !== null ? (
                        <span aria-hidden className="mr-1 inline-block size-2 rounded-sm align-middle" style={{ background: colour }} />
                      ) : null}
                      {row.name}
                    </p>
                    <p className="text-2xs tabular-nums text-muted-foreground">
                      {w("barPlanned")} {percent(row.planned)}
                      <span className="sr-only"> · {w("barActual")} {percent(row.actual)}</span>
                    </p>
                    <span
                      className={cn(
                        "inline-block rounded-full px-2 py-0.5 text-2xs font-semibold tabular-nums",
                        gap > 0 ? "bg-tone-rose/15 text-tone-rose-fg" : gap < 0 ? "bg-tone-green/15 text-tone-green-fg" : "text-muted-foreground",
                      )}
                      data-slot="phase-gap"
                    >
                      {gap > 0 ? w("behind", { value: percent(gap) }) : gap < 0 ? w("ahead", { value: percent(-gap) }) : w("onPlan")}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <ColumnsLegend />
    </div>
  );
}

/**
 * Lucas 12-15 (asked what the column's two layers mean): a key that is always
 * shown under the columns - the faint wide column with the dashed top is 计划,
 * the solid one 实际, the space between them 落后 / 超前.
 */
function ColumnsLegend() {
  const w = useTranslations("jb424");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" data-slot="phase-columns-legend">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-3.5 w-4 rounded-t-sm border-t-2 border-dashed border-muted-foreground bg-muted-foreground/25" />
        {w("columnsPlanned")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-3.5 w-2.5 rounded-t-sm bg-muted-foreground" />
        {w("columnsActual")}
      </span>
      <span>{w("columnsGap")}</span>
    </div>
  );
}

/**
 * JB424 (客户 12-15 事项 3 第 3 点): the key under the dashboard's copy of the
 * 项目进度摘要 chart - dashed = 计划进度, solid = 实际进度, and each package's
 * colour by name (the chart's own colours).
 */
export function PhaseCurveLegend({ phases, unclassified }: { phases: SchedulePhaseCurve[]; unclassified: string }) {
  const w = useTranslations("jb424");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" data-slot="phase-curve-legend">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-0 w-5 border-t-2 border-dashed border-muted-foreground" />
        {w("legendPlanned")}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="inline-block h-0.5 w-5 rounded bg-muted-foreground" />
        {w("legendActual")}
      </span>
      {phases.map((phase) => (
        <span key={phase.phase_id ?? "unclassified"} className="inline-flex items-center gap-1.5" data-slot="phase-curve-legend-item">
          <span aria-hidden className="inline-block size-2.5 rounded-sm" style={{ background: phaseColour(phase.colour_index, phase.unclassified) }} />
          <span className="text-foreground">{phase.unclassified ? unclassified : phase.name}</span>
        </span>
      ))}
    </div>
  );
}

/** The share ring: one slice per source with an amount, gaps of the card colour. */
export function CostRing({
  sources,
  total,
  size = "office",
}: {
  sources: SiteCostAmount[];
  total: string | null;
  size?: "office" | "wall";
}) {
  const t = useTranslations("jb259");
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const values = sources.map((row) => Math.max(0, Number(row.amount ?? 0)));
  const segments = ringSegments(values, circumference);
  const wall = size === "wall";
  return (
    <div className={cn("relative shrink-0", wall ? "size-[15rem]" : "size-36")} data-slot="cost-ring">
      <svg viewBox="0 0 100 100" className="size-full -rotate-90" role="img" aria-label={t("share")}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--muted)" strokeWidth="10" />
        {segments.map((segment, index) =>
          segment.length > 0 ? (
            <circle
              key={sources[index].key}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={SOURCE_COLOR[sources[index].key]}
              strokeWidth="10"
              strokeDasharray={`${segment.length} ${circumference}`}
              strokeDashoffset={segment.offset}
            />
          ) : null,
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className={cn("text-muted-foreground", wall ? "text-[1.2rem]" : "text-2xs")}>{t("totalShort")}</span>
        <span className={cn("font-semibold tabular-nums leading-tight", wall ? "text-[1.7rem]" : "text-xs")}>{rm(total)}</span>
      </div>
    </div>
  );
}

/** What a source's line says under it, in the 报表中心 overview's own words. */
export function useCostNote() {
  const tOff = useTranslations("jb250fix");
  const t259 = useTranslations("jb259");
  const t287 = useTranslations("jb287");
  const t295 = useTranslations("jb295");
  const t298 = useTranslations("jb298");
  const t299 = useTranslations("jb299");
  const t346 = useTranslations("jb346");
  return (row: SiteCostAmount | undefined): string[] => {
    if (!row) return [];
    if (row.switched_off) return [tOff("cardOff")];
    if (!row.available) return [t259("notAvailableShort")];
    const notes: string[] = [];
    const left = row.not_counted_amount && Number(row.not_counted_amount) > 0 ? rm(row.not_counted_amount) : null;
    if (left) {
      if (row.key === "disposal") notes.push(t299("cost.notCounted", { amount: left }));
      else if (row.key === "material_cost") notes.push(t346("materialNotCounted", { amount: left }));
      else if (row.key === "labour") notes.push(t295("cost.notCounted", { amount: left }));
      else notes.push(t298("cost.notCounted", { amount: left }));
    }
    if (row.key === "disposal" && row.no_fee_count) notes.push(t287("cost.noFee", { count: row.no_fee_count }));
    return notes;
  };
}

/** The source's name: 人工费用's words live with JB295. */
export function useCostName() {
  const t259 = useTranslations("jb259");
  const t295 = useTranslations("jb295");
  return (key: SiteCostSource) => (key === "labour" ? t295("cost.source") : t259(`source.${key}`));
}

/** 项目现场费用总览: 项目总费用, the six sources with their share, and the ring. */
export function CostComposition({ data, size = "office" }: { data: SiteCostOverview; size?: "office" | "wall" }) {
  const t = useTranslations("jb259");
  const name = useCostName();
  const note = useCostNote();
  const byKey = new Map(data.sources.map((row) => [row.key, row]));
  const ordered = SITE_COST_SOURCES.map((key) => byKey.get(key)).filter((row): row is SiteCostAmount => Boolean(row));
  const wall = size === "wall";
  return (
    <div className={cn("flex flex-col gap-4", wall ? "gap-[1.25rem]" : "sm:flex-row sm:items-center")} data-slot="cost-composition">
      <div className={cn("flex items-center gap-4", wall && "gap-[1.5rem]")}>
        <CostRing sources={ordered} total={data.total_amount} size={size} />
        {wall ? (
          <div>
            <p className="text-[1.4rem] text-muted-foreground">{t("total")}</p>
            <p className="text-[3rem] font-bold tabular-nums leading-tight" data-slot="cost-total">{rm(data.total_amount)}</p>
          </div>
        ) : null}
      </div>
      <ul className={cn("min-w-0 flex-1", wall ? "grid grid-cols-2 gap-x-[1.5rem] gap-y-[0.6rem]" : "space-y-1.5")}>
        {!wall ? (
          <li className="flex items-baseline justify-between gap-2 border-b pb-1.5 text-sm font-semibold" data-slot="cost-total">
            <span>{t("total")}</span>
            <span className="tabular-nums">{rm(data.total_amount)}</span>
          </li>
        ) : null}
        {ordered.map((row) => (
          <li key={row.key} data-slot="cost-row" data-source={row.key}>
            <div className={cn("flex items-baseline justify-between gap-2", wall ? "text-[1.35rem]" : "text-sm")}>
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden className={cn("shrink-0 rounded-sm", wall ? "size-[0.9rem]" : "size-2.5")} style={{ background: SOURCE_COLOR[row.key] }} />
                <span className="truncate">{name(row.key)}</span>
              </span>
              <span className="shrink-0 tabular-nums">
                <span className="font-semibold">{rm(row.amount)}</span>
                <span className={cn("ml-2 text-muted-foreground", wall ? "text-[1.1rem]" : "text-xs")}>{share(row.share)}</span>
              </span>
            </div>
            {!wall
              ? note(row).map((line) => (
                  <p key={line} className="pl-4 text-xs text-muted-foreground" data-slot="cost-note">{line}</p>
                ))
              : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

function today() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * The office block. `project`: the project it reads (`"all"` for every
 * project the reader sees - costs only; the packages need one project).
 * `onProjectChange`: shows the project picker (the 公司总部 dashboard); the
 * 项目仪表板 follows its own project and passes none.
 */
export function ProgressCostBoard({
  project,
  onProjectChange,
}: {
  project: string;
  onProjectChange?: (project: string) => void;
}) {
  const w = useTranslations("jb422");
  const w424 = useTranslations("jb424");
  const t259 = useTranslations("jb259");
  const t412 = useTranslations("jb412");
  const { user, can } = useAuth();
  const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const modulesOff = new Set(user?.modules_off ?? []);
  const consultant = user?.account_type === "CONSULTANT";
  const showProgress = can("schedule.view") && !modulesOff.has("schedule");
  const showCosts = can("report.view") && !consultant;
  const one = Boolean(project) && project !== "all";

  const progress = useQuery({
    queryKey: ["jb422-dashboard-progress", project],
    queryFn: () => getProjectScheduleProgress(project),
    enabled: showProgress && one,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const rangeOk = !range.from || !range.to || range.from <= range.to;
  const costs = useQuery({
    queryKey: ["jb422-dashboard-costs", project, range.from, range.to],
    queryFn: () => getSiteCostBoard({ project, date_from: range.from || undefined, date_to: range.to || undefined }),
    enabled: showCosts && Boolean(project) && rangeOk,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  if (!showProgress && !showCosts) return null;
  const plans = (progress.data?.plans ?? []).filter((plan) => plan.revision);
  const shown = plans.find((plan) => (plan.phase_curves ?? []).length > 0) ?? plans[0];
  const words = { whole: w("wholeProject"), unclassified: t412("unclassified") };
  const overviewHref = (() => {
    const params = new URLSearchParams();
    if (one) params.set("project", project);
    if (costs.data) {
      params.set("date_from", costs.data.date_from);
      params.set("date_to", costs.data.date_to);
    }
    return `/reports/site-cost-overview?${params.toString()}`;
  })();

  // JB424 (客户 12-15 事项 3 第 3 点): under the columns, 项目进度摘要's own
  // 【各 Package 综合进度对比曲线图】 - the same component on the same answer
  // (`phase_curves` of the plan shown above), so it refreshes with the board.
  // 「全部项目」 has no one schedule: it says to choose a project, as the
  // columns do. A plan with no 施工分类 yet: the columns' note says so and no
  // empty chart is drawn.
  const shownPhases = shown?.phase_curves ?? [];
  const curveCard =
    !one || (shown && shownPhases.length > 0) ? (
      <div className="flex min-w-0 flex-1 flex-col rounded-xl border bg-card p-3 sm:p-4" data-slot="board-progress-curves">
        <div className="mb-2 flex items-start gap-2">
          <TrendingUp className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0">
            <h3 className="text-sm font-medium">{w("combinedTitle")}</h3>
            <p className="text-xs text-muted-foreground">{w424("curveHelp")}</p>
          </div>
        </div>
        {!one ? (
          <p className="text-sm text-muted-foreground" data-slot="board-curves-choose">{w424("curveChooseProject")}</p>
        ) : (
          <>
            <div className="relative min-h-60 flex-1">
              <CombinedChart phases={shownPhases} className="absolute inset-0" />
            </div>
            <PhaseCurveLegend phases={shownPhases} unclassified={t412("unclassified")} />
          </>
        )}
      </div>
    ) : null;

  return (
    <section className="surface-panel space-y-4 rounded-2xl p-4 sm:p-5" aria-label={w("boardTitle")} data-slot="progress-cost-board">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{w("boardTitle")}</h2>
          <p className="text-xs text-muted-foreground">{w("boardHelp")}</p>
        </div>
        {onProjectChange ? (
          <div className="w-full sm:w-64">
            <ProjectPicker
              value={project || "all"}
              onValueChange={onProjectChange}
              placeholder={w("chooseProject")}
              allowAll={showCosts}
              allLabel={t259("filter.allProjects")}
              className="w-full"
            />
          </div>
        ) : null}
      </div>
      {/*
        JB424 (客户 12-15 事项 3 第 5 点: 「左右卡片上下边框对齐，间距统一」): the grid
        stretches both sides to one height on a wide screen; on the left the last
        card takes up the slack, so the top and bottom edges line up. Narrow
        screens stack them.
      */}
      <div className={cn("grid gap-4", showProgress && showCosts && "lg:grid-cols-2")} data-slot="board-grid">
        {showProgress ? (
          <div className="flex min-w-0 flex-col gap-4" data-slot="board-left">
            <div className={cn("min-w-0 rounded-xl border bg-card p-3 sm:p-4", !curveCard && "flex-1")} data-slot="board-progress">
              <div className="mb-3 flex items-start gap-2">
                <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0">
                  <h3 className="text-sm font-medium">{w("progressTitle")}</h3>
                  <p className="text-xs text-muted-foreground">
                    {shown && plans.length > 1 ? w("progressPlan", { plan: shown.plan_name }) : w("progressHelp")}
                  </p>
                </div>
              </div>
              {!one ? (
                <p className="text-sm text-muted-foreground" data-slot="board-progress-choose">{w("progressChooseProject")}</p>
              ) : progress.isLoading ? (
                <Skeleton className="h-56 w-full" />
              ) : progress.isError ? (
                <QueryFailedNote query={progress} what={w("progressTitle")} />
              ) : !shown ? (
                <p className="text-sm text-muted-foreground" data-slot="board-progress-none">{w("progressNoPlan")}</p>
              ) : (
                <>
                  <PhaseCompareColumns rows={phaseBarRows(shown, words)} />
                  {(shown.phase_curves ?? []).length === 0 ? (
                    <p className="mt-3 text-xs text-muted-foreground" data-slot="board-progress-no-phases">{t412("noPhases")}</p>
                  ) : null}
                  <Link href="/progress?tab=summary" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                    {w("openSummary")}
                    <ChevronRight className="size-3.5" aria-hidden />
                  </Link>
                </>
              )}
            </div>
            {curveCard}
          </div>
        ) : null}
        {showCosts ? (
          <div className="min-w-0 rounded-xl border bg-card p-3 sm:p-4" data-slot="board-costs">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <Coins className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0">
                  <h3 className="text-sm font-medium">{t259("title")}</h3>
                  <p className="text-xs text-muted-foreground" data-slot="board-cost-dates">
                    {costs.data
                      ? w("costDates", { from: costs.data.date_from, to: costs.data.date_to })
                      : w("costDatesDefault")}
                  </p>
                </div>
              </div>
            </div>
            <div className="mb-3 flex flex-wrap items-end gap-2" data-slot="board-cost-filter">
              <label className="grid gap-1 text-xs text-muted-foreground">
                {t259("filter.dateFrom")}
                <Input
                  type="date"
                  className="h-9 w-40"
                  value={range.from}
                  max={range.to || today()}
                  onChange={(event) => setRange((old) => ({ ...old, from: event.target.value }))}
                />
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                {t259("filter.dateTo")}
                <Input
                  type="date"
                  className="h-9 w-40"
                  value={range.to}
                  min={range.from || undefined}
                  onChange={(event) => setRange((old) => ({ ...old, to: event.target.value }))}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!range.from && !range.to}
                disabledReason={w("costWholeHint")}
                onClick={() => setRange({ from: "", to: "" })}
              >
                {w("costWhole")}
              </Button>
            </div>
            {!rangeOk ? (
              <p className="text-sm text-destructive" role="alert">{w("costRangeWrong")}</p>
            ) : costs.isLoading ? (
              <Skeleton className="h-36 w-full" />
            ) : costs.isError ? (
              <QueryFailedNote query={costs} what={t259("title")} />
            ) : costs.data ? (
              <>
                <CostComposition data={costs.data} />
                <Link href={overviewHref} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                  {w("openCosts")}
                  <ChevronRight className="size-3.5" aria-hidden />
                </Link>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
