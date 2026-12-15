"use client";

/**
 * 各 Package 综合进度对比图 on 项目进度摘要 (JB422, 客户 12-14b 事项 7 一; was
 * JB412's one chart per 施工分类).
 *
 * 「2. 所有 Package（施工分类）的计划及实际进度曲线必须合并在同一张图内，不要分别显示。
 * 3. 每个 Package 使用不同颜色，虚线代表计划进度，实线代表实际进度，并标明名称，统一
 * 日期及百分比坐标。4. 采用平滑曲线风格，保留真实数据及历史进度记录。」
 *
 * ONE chart: every 施工分类's 计划 (dashed) and 实际 (solid) in its own colour,
 * one date axis and one % axis, smooth lines through the real points only
 * (`monotoneX` - never above or below a real point). Under it the key names
 * each colour with its 计划 / 实际 now and how far behind it is; hovering the
 * chart lists every package's 计划 / 实际 on that day. The curves come from
 * the server (`get_project_progress` → `phase_curves`), worked out by the
 * 总曲线's rule over that 施工分类's tasks; a 「确认实际进度」 adds a point and
 * keeps the earlier ones. While no task has a 施工分类 the block says where to
 * choose them instead.
 */

import { Layers } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useReducedMotion } from "@/components/charts/chart-kit";
import {
  CHART_MARGIN,
  CURVE,
  GRID_PROPS,
  LINE_CURSOR,
  SERIES,
  X_AXIS_PROPS,
  Y_AXIS_PROPS,
} from "@/components/charts/chart-theme";
import { dayValue } from "@/components/progress/schedule-progress-curve";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { SchedulePhaseCurve } from "@/interfaces/schedule-planning";
import { cn } from "@/lib/utils";

/**
 * One colour per 施工分类, in order: the chart kit's six series colours (JB415,
 * checked for colour-blind readers in light and dark). The PDF report prints
 * the light ones in the same order (`report_pdf.PHASE_COLOURS`).
 *
 * JB422 (客户: 「每个 Package 使用不同颜色」): after the kit's six come six more
 * package-only colours (`--viz-pkg-7..12` in globals.css, light and dark), so
 * up to 12 packages never share a colour. 未归类 is always the neutral grey
 * `--viz-pkg-none`, outside the sequence, so it never collides with a package.
 */
export const PHASE_COLOURS: readonly string[] = [
  ...SERIES,
  "var(--viz-pkg-7)",
  "var(--viz-pkg-8)",
  "var(--viz-pkg-9)",
  "var(--viz-pkg-10)",
  "var(--viz-pkg-11)",
  "var(--viz-pkg-12)",
];

export const UNCLASSIFIED_COLOUR = "var(--viz-pkg-none)";

export function phaseColour(index: number, unclassified = false): string {
  if (unclassified) return UNCLASSIFIED_COLOUR;
  const safe = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
  return PHASE_COLOURS[safe % PHASE_COLOURS.length];
}

function dayText(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

export function percent(value: string | number | null | undefined) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? `${Math.round(number * 100) / 100}%` : "—";
}

/** 计划 minus 实际 now, in points: above 0 the package is behind. */
export function phaseGap(phase: Pick<SchedulePhaseCurve, "planned_progress" | "actual_progress">): number {
  const gap = Number(phase.planned_progress) - Number(phase.actual_progress);
  return Number.isFinite(gap) ? Math.round(gap * 100) / 100 : 0;
}

export interface CombinedRow {
  t: number;
  [key: string]: number | undefined;
}

/**
 * The combined chart's rows: one per day any package has a point on, with
 * `p<i>` / `a<i>` only where package `i` has a real point that day (its
 * actual line keeps the day's last confirmation). Lines join across the
 * other days (`connectNulls`), so nothing between real points is invented.
 */
export function combinedRows(phases: SchedulePhaseCurve[]): CombinedRow[] {
  const rows = new Map<number, CombinedRow>();
  const at = (day: string) => {
    const t = dayValue(day);
    let row = rows.get(t);
    if (!row) {
      row = { t };
      rows.set(t, row);
    }
    return row;
  };
  phases.forEach((phase, index) => {
    for (const point of phase.curve?.planned ?? []) at(point.date)[`p${index}`] = Number(point.value);
    for (const point of phase.curve?.actual ?? []) at(point.date)[`a${index}`] = Number(point.value);
  });
  return [...rows.values()].sort((a, b) => a.t - b.t);
}

/** A package's line value on day `t`: its last real point on or before it. */
export function valueOn(points: Array<{ date: string; value: string }> | undefined, t: number): number | null {
  let found: number | null = null;
  for (const point of points ?? []) {
    if (dayValue(point.date) <= t) found = Number(point.value);
    else break;
  }
  return found;
}

function phaseName(phase: SchedulePhaseCurve, unclassified: string) {
  return phase.unclassified ? unclassified : phase.name;
}

export function PhaseProgressCurves({ phases }: { phases: SchedulePhaseCurve[] | undefined }) {
  const t = useTranslations("jb412");
  const w = useTranslations("jb422");
  // An older backend sends no `phase_curves`: nothing is shown.
  if (phases === undefined) return null;
  return (
    <section
      className="rounded-lg border bg-card p-3"
      aria-label={w("combinedTitle")}
      data-slot="phase-progress-curves"
    >
      <div className="mb-2 flex items-start gap-2">
        <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div>
          <h3 className="text-sm font-medium">{w("combinedTitle")}</h3>
          <p className="text-xs text-muted-foreground">{w("combinedHelp")}</p>
        </div>
      </div>
      {phases.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground" data-slot="phase-curves-empty">
          {t("noPhases")}
        </p>
      ) : (
        <>
          <CombinedChart phases={phases} />
          <PhaseKey phases={phases} />
        </>
      )}
    </section>
  );
}

/**
 * The combined chart alone. JB424 (客户 12-15 事项 3: 「左下方直接关联「项目进度摘要」中的
 * 【各 Package 综合进度对比曲线图】，采用原有颜色、虚线计划进度及实线实际进度」): the
 * 仪表盘 draws this same chart; `className` only sets its box (default: as here).
 */
export function CombinedChart({ phases, className }: { phases: SchedulePhaseCurve[]; className?: string }) {
  const t = useTranslations("jb289");
  const tPhase = useTranslations("jb412");
  const still = useReducedMotion();
  const rows = combinedRows(phases);
  if (rows.length === 0) return null;
  const start = rows[0].t;
  const end = rows.at(-1)?.t ?? start;
  const todayDay = phases.find((phase) => phase.curve?.today)?.curve.today;
  const today = todayDay ? dayValue(todayDay) : null;
  return (
    <div className={className ?? "h-64 w-full sm:h-72"} data-slot="phase-combined-chart">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={CHART_MARGIN}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis
            {...X_AXIS_PROPS}
            type="number"
            dataKey="t"
            scale="time"
            domain={[start, end]}
            tickFormatter={(value: number) => dayText(value)}
            minTickGap={24}
          />
          <YAxis
            {...Y_AXIS_PROPS}
            domain={[0, 100]}
            ticks={[0, 20, 40, 60, 80, 100]}
            tickFormatter={(value: number) => `${value}%`}
            width={44}
          />
          {today !== null && today >= start && today <= end ? (
            <ReferenceLine x={today} stroke="var(--muted-foreground)" strokeDasharray="2 3" label={{ value: t("today"), position: "insideTopLeft", fill: "var(--muted-foreground)", fontSize: 11 }} />
          ) : null}
          <Tooltip
            cursor={LINE_CURSOR}
            content={<CombinedTooltip phases={phases} unclassified={tPhase("unclassified")} />}
          />
          {phases.flatMap((phase, index) => {
            const colour = phaseColour(phase.colour_index, phase.unclassified);
            const name = phaseName(phase, tPhase("unclassified"));
            return [
              <Line
                key={`p${index}`}
                type={CURVE}
                dataKey={`p${index}`}
                name={`${name} · ${t("curvePlanned")}`}
                stroke={colour}
                strokeWidth={1.5}
                strokeDasharray="6 4"
                strokeLinecap="round"
                dot={false}
                activeDot={false}
                connectNulls
                isAnimationActive={false}
              />,
              <Line
                key={`a${index}`}
                type={CURVE}
                dataKey={`a${index}`}
                name={`${name} · ${t("curveActual")}`}
                stroke={colour}
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={{ r: 2.5, fill: colour, stroke: "var(--card)", strokeWidth: 1 }}
                activeDot={false}
                connectNulls
                isAnimationActive={!still}
                animationDuration={700}
              />,
            ];
          })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function CombinedTooltip({
  active,
  label,
  phases,
  unclassified,
}: {
  active?: boolean;
  label?: number;
  phases: SchedulePhaseCurve[];
  unclassified: string;
}) {
  const w = useTranslations("jb422");
  if (!active || label == null) return null;
  return (
    <div className="min-w-48 rounded-xl border border-border bg-[var(--viz-tooltip)] px-3 py-2 text-xs shadow-lg backdrop-blur-md tabular-nums">
      <p className="mb-1 font-medium text-muted-foreground">{dayText(label)}</p>
      <ul className="space-y-1">
        {phases.map((phase) => {
          const planned = valueOn(phase.curve?.planned, label);
          const actual = valueOn(phase.curve?.actual, label);
          return (
            <li key={phase.phase_id ?? "unclassified"} className="flex items-center gap-2">
              <span aria-hidden className="h-0.5 w-3 shrink-0 rounded-full" style={{ background: phaseColour(phase.colour_index, phase.unclassified) }} />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{phaseName(phase, unclassified)}</span>
              <span className="ml-3 font-semibold text-foreground">
                {w("tooltipValues", { planned: percent(planned), actual: percent(actual) })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The key: each package's colour, name, 计划 / 实际 now and 落后 / 超前. */
export function PhaseKey({ phases, className }: { phases: SchedulePhaseCurve[]; className?: string }) {
  const w = useTranslations("jb422");
  const tPhase = useTranslations("jb412");
  return (
    <div className={cn("mt-2", className)}>
      <Table className="text-xs" data-slot="phase-key">
        <TableHeader>
          <TableRow>
            <TableHead className="h-8 px-2">{w("keyName")}</TableHead>
            <TableHead className="h-8 px-2 text-right">{w("keyPlanned")}</TableHead>
            <TableHead className="h-8 px-2 text-right">{w("keyActual")}</TableHead>
            <TableHead className="h-8 px-2 text-right">{w("keyGap")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="tabular-nums">
          {phases.map((phase) => {
            const colour = phaseColour(phase.colour_index, phase.unclassified);
            const gap = phaseGap(phase);
            return (
              <TableRow key={phase.phase_id ?? "unclassified"} data-slot="phase-key-row">
                <TableCell className="px-2 py-1">
                  <span className="inline-flex flex-wrap items-center gap-x-2">
                    <span aria-hidden className="inline-flex items-center gap-0.5">
                      <span className="inline-block h-0 w-3 border-t-2 border-dashed" style={{ borderColor: colour }} />
                      <span className="inline-block h-0.5 w-3 rounded" style={{ backgroundColor: colour }} />
                    </span>
                    <span className="font-medium">{phaseName(phase, tPhase("unclassified"))}</span>
                    <span className="text-muted-foreground">{w("tasks", { count: phase.task_count })}</span>
                  </span>
                </TableCell>
                <TableCell className="px-2 py-1 text-right">{percent(phase.planned_progress)}</TableCell>
                <TableCell className="px-2 py-1 text-right">{percent(phase.actual_progress)}</TableCell>
                <TableCell
                  className={cn(
                    "px-2 py-1 text-right font-medium",
                    gap > 0 ? "text-tone-rose-fg" : gap < 0 ? "text-tone-green-fg" : "text-muted-foreground",
                  )}
                  data-slot="phase-gap"
                >
                  {gap > 0
                    ? w("behind", { value: percent(gap) })
                    : gap < 0
                      ? w("ahead", { value: percent(-gap) })
                      : w("onPlan")}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
