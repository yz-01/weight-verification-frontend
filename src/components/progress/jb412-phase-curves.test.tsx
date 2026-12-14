/**
 * 各工种进度曲线 (客户 12-14 事项 1 = JB412).
 *
 * - 项目进度摘要 keeps the 总曲线 and draws one curve per 施工分类 under it, one
 *   under the other, each in its own colour (dashed 计划, solid 实际), with
 *   「未归类」 last; no task with a 施工分类 → a note says where to choose them.
 * - 施工计划's task rows say which 施工分类 each task is under (own / parent /
 *   site records / 未归类); a confirmed version offers 【施工分类】 to an editor
 *   only; the task window and the Excel import carry 施工分类.
 * - The words in the four languages.
 *
 * Rendered to static markup (the runner has no DOM).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import type {
  ScheduleProgressCurve,
  SchedulePhaseCurve,
  ScheduleProjectProgressPlan,
  ScheduleRevision,
  ScheduleTask,
} from "@/interfaces/schedule-planning";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {} }),
  usePathname: () => "/progress",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u1", features: ["schedule"], portal: "MSE_TRACE", is_field_staff: false },
    can: () => true,
  }),
}));

const { PhaseProgressCurves, PHASE_COLOURS, phaseColour } = await import(
  "@/components/progress/phase-progress-curves"
);
const { ScheduleProgressFigures } = await import("@/components/progress/schedule-progress-dashboard");
const { ScheduleTaskTable } = await import("@/components/schedule-planning/schedule-task-table");

const SRC = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf-8");
const w = zh.jb412;

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const curve: ScheduleProgressCurve = {
  start: "2026-12-01",
  end: "2026-12-10",
  today: "2026-12-05",
  planned: [
    { date: "2026-12-01", value: "10.00" },
    { date: "2026-12-10", value: "100.00" },
  ],
  actual: [
    { at: null, date: "2026-12-01", value: "0.00", task_wbs_code: "", task_name: "", actor_name: "", progress_before: null, progress_after: null },
    { at: "2026-12-04T02:00:00Z", date: "2026-12-04", value: "40.00", task_wbs_code: "1.1", task_name: "Formwork", actor_name: "Ong", progress_before: "0.00", progress_after: "40.00" },
  ],
};

function phase(index: number, overrides: Partial<SchedulePhaseCurve> = {}): SchedulePhaseCurve {
  return {
    phase_id: `ph${index}`, code: `PRG-${index}`, name: ["结构工程", "装修工程", "机电工程"][index] ?? "X",
    unclassified: false, colour_index: index, task_count: 2, planned_progress: "50.00",
    actual_progress: "40.00", curve, ...overrides,
  };
}

function plan(overrides: Partial<ScheduleProjectProgressPlan> = {}): ScheduleProjectProgressPlan {
  return {
    plan_id: "plan1",
    plan_name: "Master",
    revision: { id: "r1", status: "CONFIRMED", revision_number: 1, label: "Baseline" } as ScheduleRevision,
    summary: { planned_progress: "50.00", actual_progress: "40.00", completed_count: 0, counted_tasks: 4, delayed_count: 0 },
    tasks: [],
    curve,
    phase_curves: [phase(0), phase(1), phase(2), phase(3, { phase_id: null, name: "", unclassified: true })],
    ...overrides,
  };
}

describe("JB412 各工种进度曲线 on 项目进度摘要", () => {
  // JB422 (客户 12-14b 事项 7 一 2: 「所有 Package（施工分类）的计划及实际进度曲线必须
  // 合并在同一张图内，不要分别显示」): the per-施工分类 charts became ONE chart with
  // a key - one key row per 施工分类, in order, 未归类 last.
  it("keeps the 总曲线 and puts every 施工分类 on one chart beside it, in order, 未归类 last", () => {
    const html = render(<ScheduleProgressFigures plan={plan()} />);
    const whole = html.indexOf('data-slot="schedule-progress-curve"');
    const block = html.indexOf('data-slot="phase-progress-curves"');
    expect(whole).toBeGreaterThan(-1);
    expect(block).toBeGreaterThan(whole);
    const names = ["结构工程", "装修工程", "机电工程", w.unclassified].map((name) => html.indexOf(name, block));
    expect(names.every((at) => at > -1)).toBe(true);
    expect([...names].sort((a, b) => a - b)).toEqual(names);
    expect(html).not.toContain('data-slot="phase-progress-curve"');
    expect((html.match(/data-slot="phase-combined-chart"/g) ?? []).length).toBe(1);
    expect((html.match(/data-slot="phase-key-row"/g) ?? []).length).toBe(4);
    expect(html).toContain(zh.jb422.combinedTitle);
    expect(html).toContain("2 项任务");
  });

  it("gives each 施工分类 its own colour, dashed planned and solid actual in it", () => {
    const html = render(<PhaseProgressCurves phases={[phase(0), phase(1)]} />);
    expect(html).toContain(`border-color:${PHASE_COLOURS[0]}`);
    expect(html).toContain(`background-color:${PHASE_COLOURS[1]}`);
    expect(new Set(PHASE_COLOURS).size).toBe(PHASE_COLOURS.length);
    // JB422 客户: 「每个 Package 使用不同颜色」 - 12 colours before any repeats.
    expect(PHASE_COLOURS.length).toBe(12);
    expect(phaseColour(PHASE_COLOURS.length)).toBe(PHASE_COLOURS[0]);
    // The theme's chart colours, light and dark (the PDF prints the light ones).
    expect(PHASE_COLOURS[0]).toBe("var(--viz-1)");
  });

  it("says where to choose a 施工分类 while no task has one, and says nothing to an older server", () => {
    expect(render(<PhaseProgressCurves phases={[]} />)).toContain(w.noPhases);
    expect(render(<PhaseProgressCurves phases={undefined} />)).toBe("");
  });

  it("keeps the 总曲线 itself, drawn with the chart kit", () => {
    const source = read("components/progress/schedule-progress-curve.tsx");
    expect(source).toContain('slot = "schedule-progress-curve"');
    expect(source).toContain('PLANNED_COLOUR = "var(--muted-foreground)"');
  });
});

describe("JB412 施工分类 on 施工计划's tasks", () => {
  const confirmed = { id: "r1", status: "CONFIRMED", project: "p1" } as ScheduleRevision;
  function task(id: string, overrides: Partial<ScheduleTask> = {}): ScheduleTask {
    return {
      id, project: "p1", revision: "r1", revision_label: "Baseline", parent: null, parent_wbs_code: null,
      wbs_code: id, name: `Task ${id}`, description: "", planned_start: "2026-12-01", planned_end: "2026-12-10",
      duration_days: 10, weight: "1.00", sort_order: 0, planned_progress: "50.00", actual_progress: "0.00",
      actual_start: null, actual_end: null, delay_days: 0, is_delayed: false, schedule_status: "NOT_STARTED",
      progress_note: "", progress_confirmed_by: null, progress_confirmed_by_name: null, progress_confirmed_at: null,
      progress_links: [], created_at: "", updated_at: "", ...overrides,
    };
  }
  const rows = [
    task("1", { phase: "ph0", phase_name: "结构工程", grouped_phase: { id: "ph0", name: "结构工程", source: "OWN" } }),
    task("1.1", { grouped_phase: { id: "ph0", name: "结构工程", source: "PARENT" } }),
    task("3.1", { grouped_phase: { id: "ph2", name: "机电工程", source: "RECORDS" } }),
    task("4.1", { grouped_phase: null }),
  ];

  it("says under each task which 施工分类 it is under and why", () => {
    const html = render(
      <ScheduleTaskTable rows={rows} revision={confirmed} canManage canConfirm emptyText="" onEdit={() => {}}
        onProgress={() => {}} onPhase={() => {}} onRemove={() => {}} />,
    );
    expect(html).toContain("施工分类：结构工程<");
    expect(html).toContain("施工分类：结构工程（跟上一层）");
    expect(html).toContain("施工分类：机电工程（按关联的现场记录）");
    expect(html).toContain(w.lineNone);
    expect((html.match(/data-slot="task-phase-button"/g) ?? []).length).toBe(4);
  });

  it("offers 【施工分类】 on a confirmed version to an editor only", () => {
    const reader = render(
      <ScheduleTaskTable rows={rows} revision={confirmed} canManage={false} canConfirm emptyText=""
        onEdit={() => {}} onProgress={() => {}} onPhase={() => {}} onRemove={() => {}} />,
    );
    expect(reader).not.toContain('data-slot="task-phase-button"');
    const noHandler = render(
      <ScheduleTaskTable rows={rows} revision={confirmed} canManage canConfirm emptyText=""
        onEdit={() => {}} onProgress={() => {}} onRemove={() => {}} />,
    );
    expect(noHandler).not.toContain('data-slot="task-phase-button"');
  });

  it("puts 施工分类 in the task window and the Excel import's columns", () => {
    const source = read("components/schedule-planning/schedule-planning-workspace.tsx");
    expect(source).toContain('<PhaseSelect project={revision.project} value={form.phase}');
    expect(source).toContain('{column("phase")}');
    expect(source).toContain("<TaskPhaseDialog task={phaseTask}");
  });
});

describe("JB412 words", () => {
  it("has every word in the four languages", () => {
    const keys = Object.keys(zh.jb412).sort();
    for (const messages of [en, ms, zhTW]) {
      expect(Object.keys((messages as typeof zh).jb412).sort()).toEqual(keys);
    }
  });
});
