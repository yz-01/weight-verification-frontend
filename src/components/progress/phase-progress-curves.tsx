"use client";

/**
 * 各工种进度曲线 on 项目进度摘要 (JB412, 客户 12-14 事项 1).
 *
 * 「根据施工分类自动生成各组进度曲线图，例如结构工程、装修工程、机电工程。每个工种
 * 独立显示两条曲线，虚线代表计划进度，实线代表实际进度，不同工种使用不同颜色。所有
 * 分类曲线图在同一个页面上下排列，自动生成，无需人工筛选。」
 *
 * Under the 总曲线, one card per 施工分类, one under the other, each drawn by
 * the same chart in its own colour (dashed 计划, solid 实际). The curves come
 * from the server (`get_project_progress` → `phase_curves`), worked out by
 * the 总曲线's rule over that 施工分类's tasks; a 「确认实际进度」 adds a point
 * to its 施工分类's curve and keeps the earlier ones. While no task has a
 * 施工分类 the block says where to choose them instead.
 */

import { Layers } from "lucide-react";
import { useTranslations } from "next-intl";

import { SERIES } from "@/components/charts/chart-theme";
import { ScheduleProgressCurveChart } from "@/components/progress/schedule-progress-curve";
import type { SchedulePhaseCurve } from "@/interfaces/schedule-planning";

/**
 * One colour per 施工分类, in order: the chart kit's six series colours (JB415,
 * checked for colour-blind readers in light and dark). The PDF report prints
 * the light ones in the same order (`report_pdf.PHASE_COLOURS`).
 */
export const PHASE_COLOURS: readonly string[] = SERIES;

export function phaseColour(index: number): string {
  const safe = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
  return PHASE_COLOURS[safe % PHASE_COLOURS.length];
}

function percent(value: string) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number}%` : "—";
}

export function PhaseProgressCurves({ phases }: { phases: SchedulePhaseCurve[] | undefined }) {
  const t = useTranslations("jb412");
  // An older backend sends no `phase_curves`: nothing is shown.
  if (phases === undefined) return null;
  return (
    <section className="space-y-3" aria-label={t("sectionTitle")} data-slot="phase-progress-curves">
      <div className="flex items-start gap-2">
        <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div>
          <h3 className="text-sm font-medium">{t("sectionTitle")}</h3>
          <p className="text-xs text-muted-foreground">{t("sectionHelp")}</p>
        </div>
      </div>
      {phases.length === 0 ? (
        <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground" data-slot="phase-curves-empty">
          {t("noPhases")}
        </p>
      ) : (
        phases.map((phase) => {
          const name = phase.unclassified ? t("unclassified") : phase.name;
          return (
            <div key={phase.phase_id ?? "unclassified"} data-slot="phase-curve" data-phase={phase.phase_id ?? ""}>
              <ScheduleProgressCurveChart
                curve={phase.curve}
                title={name}
                help={t("figures", {
                  count: phase.task_count,
                  planned: percent(phase.planned_progress),
                  actual: percent(phase.actual_progress),
                })}
                colour={phaseColour(phase.colour_index)}
                slot="phase-progress-curve"
                heightClass="h-52"
              />
            </div>
          );
        })
      )}
    </section>
  );
}
