/**
 * 客户 12-15 事项 2 (图1) + 事项 3 = JB424: the 仪表盘's 「各工种施工进度及项目现场费用」.
 *
 * 事项 3 (later, wins where they differ):
 * 「2. 左上方将现有横向进度条调整为竖向柱状图，保留项目总进度及各 Package 的计划、实际和落后百分比。
 *  3. 左下方直接关联「项目进度摘要」中的【各 Package 综合进度对比曲线图】，采用原有颜色、虚线计划进度及
 *     实线实际进度，数据自动同步更新。
 *  4. 右侧【项目现场费用总览】完整保留，不作任何调整。
 *  5. 左右卡片上下边框对齐，间距统一，整体保持简洁、美观。」
 *
 * Rendered to static markup (the runner has no DOM).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { SchedulePhaseCurve, ScheduleProjectProgressPlan } from "@/interfaces/schedule-planning";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import type { SiteCostOverview } from "@/services/site-cost-overview.service";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
const can = vi.fn<(code: string) => boolean>(() => true);
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u1", portal: "MSE_TRACE", account_type: "TENANT", is_field_staff: false, modules_off: [] },
    can: (code: string) => can(code),
    isLoading: false,
  }),
}));
vi.mock("@/components/site-operations/project-picker", () => ({
  ProjectPicker: ({ value }: { value: string }) => <div data-test-picker={value} />,
}));

const { renderDetail } = await import("@/components/shared/record-detail-test-kit");
const { UNCLASSIFIED_COLOUR } = await import("@/components/progress/phase-progress-curves");
const { PhaseCompareColumns, ProgressCostBoard, phaseBarRows } = await import("@/components/dashboard/progress-cost-board");

const src = (file: string) => readFileSync(path.join(__dirname, "..", "..", file), "utf8");
const w = zh.jb422;
const w424 = zh.jb424;

function phase(index: number, overrides: Partial<SchedulePhaseCurve> = {}): SchedulePhaseCurve {
  return {
    phase_id: `ph${index}`, code: `P${index}`, name: ["Package A2", "Package AB", "PackageA1"][index] ?? "X",
    unclassified: false, colour_index: index, task_count: 2, planned_progress: "50.00", actual_progress: "40.00",
    curve: {
      start: "2026-11-01", end: "2026-12-31", today: "2026-12-15",
      planned: [{ date: "2026-11-01", value: "0.00" }, { date: "2026-12-31", value: "100.00" }],
      actual: [
        { at: null, date: "2026-11-01", value: "0.00", task_wbs_code: "", task_name: "", actor_name: "", progress_before: null, progress_after: null },
        { at: "2026-12-10T02:00:00Z", date: "2026-12-10", value: "40.00", task_wbs_code: "", task_name: "", actor_name: "", progress_before: null, progress_after: null },
      ],
    },
    ...overrides,
  };
}

function plan(phases: SchedulePhaseCurve[]): ScheduleProjectProgressPlan {
  return {
    revision: "r1", plan_name: "Putra Mas 3rd Floor Structural Work", tasks: [],
    summary: { planned_progress: "88.00", actual_progress: "84.17" },
    phase_curves: phases,
  } as unknown as ScheduleProjectProgressPlan;
}

const costs: SiteCostOverview = {
  project: "p1", date_from: "2026-11-06", date_to: "2026-12-15", total_amount: "1000.00",
  sources: [
    { key: "material_cost", amount: "400.00", available: true, share: "40.0", not_counted_amount: "0.00" },
    { key: "equipment_rental", amount: "200.00", available: true, share: "20.0", not_counted_amount: "0.00" },
    { key: "progress_claim", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00" },
    { key: "sundry_claims", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00" },
    { key: "disposal", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00", no_fee_count: 0 },
    { key: "labour", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00" },
  ],
  months: [],
};

const three = [phase(0, { actual_progress: "85.00", planned_progress: "90.00" }), phase(1, { actual_progress: "60.00", planned_progress: "60.00" }), phase(2, { actual_progress: "75.00", planned_progress: "70.00" })];

function board(project: string, phases: SchedulePhaseCurve[] | null, extra: Record<string, unknown> = {}) {
  return renderDetail(<ProgressCostBoard project={project} {...extra} />, (client) => {
    if (phases) client.setQueryData(["jb422-dashboard-progress", project], { project, plans: [plan(phases)] });
    client.setQueryData(["jb422-dashboard-costs", project, "", ""], costs);
  });
}

describe("事项 3 第 2 点: 竖向柱状图 - 项目总进度 first, then each Package, 计划 / 实际 / 落后", () => {
  it("stands each row up as a column on a 0-100% scale, with 计划, 实际 and 落后 / 超前 / 按计划", () => {
    const rows = phaseBarRows(plan(three), { whole: w.wholeProject, unclassified: zh.jb412.unclassified });
    const html = renderDetail(<PhaseCompareColumns rows={rows} />);
    expect((html.match(/data-slot="phase-compare-column"/g) ?? []).length).toBe(4);
    expect(html.indexOf(w.wholeProject)).toBeLessThan(html.indexOf("Package A2"));
    expect(html.indexOf("Package A2")).toBeLessThan(html.indexOf("Package AB"));
    // 实际 solid column and 计划 faint column, each to its height.
    expect(html).toContain('style="height:84.17%;background:var(--foreground)"');
    expect(html).toMatch(/style="height:88%;border-color:var\(--foreground\)/);
    expect(html).toContain('style="height:85%;background:var(--viz-1)"');
    expect((html.match(/data-slot="phase-column-planned"/g) ?? []).length).toBe(4);
    // The figures, with %: 实际 above the column, 计划 and the gap under it.
    expect(html).toContain("84.17%");
    expect(html).toContain(`${w.barPlanned} 88%`);
    expect(html).toContain("落后 3.83%");
    expect(html).toContain("落后 5%");
    expect(html).toContain(w.onPlan);
    expect(html).toContain("超前 5%");
    expect((html.match(/data-behind="true"/g) ?? []).length).toBe(2);
    for (const tick of ["0%", "20%", "40%", "60%", "80%", "100%"]) expect(html).toContain(`>${tick}</span>`);
  });

  it("keeps 未归类 grey and clamps a column at 100%", () => {
    const rows = phaseBarRows(
      plan([phase(0, { actual_progress: "120.00" }), phase(1, { phase_id: null, unclassified: true, name: "" })]),
      { whole: w.wholeProject, unclassified: zh.jb412.unclassified },
    );
    const html = renderDetail(<PhaseCompareColumns rows={rows} />);
    expect(html).toContain(`background:${UNCLASSIFIED_COLOUR}`);
    expect(html).toContain('style="height:100%;background:var(--viz-1)"');
    expect(html).toContain("120%");
    expect(html).toContain(zh.jb412.unclassified);
  });

  it("always shows a key under the columns: faint + dashed = 计划, solid = 实际, the space between = 落后 / 超前 (Lucas 12-15)", () => {
    const rows = phaseBarRows(plan(three), { whole: w.wholeProject, unclassified: zh.jb412.unclassified });
    const html = renderDetail(<PhaseCompareColumns rows={rows} />);
    expect(html).toContain('data-slot="phase-columns-legend"');
    expect(html.indexOf('data-slot="phase-compare-columns"')).toBeLessThan(html.indexOf('data-slot="phase-columns-legend"'));
    expect(html).toContain(zh.jb424.columnsPlanned);
    expect(html).toContain(zh.jb424.columnsActual);
    expect(html).toContain(zh.jb424.columnsGap);
  });
});

describe("事项 3 第 3 点: 左下方 the 项目进度摘要 chart itself", () => {
  it("draws the columns on top and the 各 Package 综合进度对比 chart under them, with its key and the summary link", () => {
    const html = board("p1", three);
    expect(html).toContain('data-slot="phase-compare-columns"');
    expect(html).not.toContain('data-slot="phase-compare-row"');
    const columns = html.indexOf('data-slot="board-progress"');
    const curves = html.indexOf('data-slot="board-progress-curves"');
    expect(columns).toBeGreaterThan(-1);
    expect(curves).toBeGreaterThan(columns);
    expect(html).toContain('data-slot="phase-combined-chart"');
    expect(html).toContain(w.combinedTitle);
    expect(html).toContain(w424.curveHelp);
    expect(html).toContain(w424.legendPlanned);
    expect(html).toContain(w424.legendActual);
    expect((html.match(/data-slot="phase-curve-legend-item"/g) ?? []).length).toBe(3);
    expect(html).toContain(w.openSummary);
    expect(html).toContain('href="/progress?tab=summary"');
  });

  it("is the very same chart (component, colours, dashed 计划 / solid 实际) on the same answer as the board", () => {
    const board = src("components/dashboard/progress-cost-board.tsx");
    expect(board).toContain('import { CombinedChart, percent, phaseColour, phaseGap } from "@/components/progress/phase-progress-curves";');
    expect(board).toContain('<CombinedChart phases={shownPhases} className="absolute inset-0" />');
    expect(board).toContain("refetchInterval: 60_000");
    const curves = src("components/progress/phase-progress-curves.tsx");
    expect(curves).toContain('strokeDasharray="6 4"');
    expect(curves).toContain('<div className={className ?? "h-64 w-full sm:h-72"} data-slot="phase-combined-chart">');
  });

  it("全部项目: both left cards ask for one project; a plan without 施工分类 draws no empty chart", () => {
    const all = board("all", null, { onProjectChange: () => {} });
    expect(all).toContain(w.progressChooseProject);
    expect(all).toContain(w424.curveChooseProject);
    expect(all).not.toContain('data-slot="phase-combined-chart"');
    const bare = board("p1", []);
    expect(bare).toContain('data-slot="board-progress-no-phases"');
    expect(bare).not.toContain('data-slot="board-progress-curves"');
    expect(bare).toContain('data-slot="phase-compare-columns"');
  });
});

describe("事项 3 第 4 / 5 点: costs untouched, edges aligned", () => {
  it("keeps 项目现场费用总览 on the right exactly as before", () => {
    const html = board("p1", three);
    expect(html.indexOf('data-slot="board-costs"')).toBeGreaterThan(html.indexOf('data-slot="board-left"'));
    expect(html).toContain('data-slot="board-cost-filter"');
    expect(html).toContain('data-slot="cost-ring"');
    expect((html.match(/data-slot="cost-row"/g) ?? []).length).toBe(6);
    expect(html).toContain("2026-11-06 至 2026-12-15");
    expect(html).toContain(w.openCosts);
  });

  it("puts left and right in one stretched row on a wide screen, the last left card taking the slack; stacked when narrow", () => {
    const html = board("p1", three);
    expect(html).toContain('class="grid gap-4 lg:grid-cols-2" data-slot="board-grid"');
    expect(html).toContain('class="flex min-w-0 flex-col gap-4" data-slot="board-left"');
    expect(html).toMatch(/class="flex min-w-0 flex-1 flex-col rounded-xl border bg-card p-3 sm:p-4" data-slot="board-progress-curves"/);
    // No curve card: the columns card takes the slack instead.
    expect(board("p1", [])).toMatch(/class="min-w-0 rounded-xl border bg-card p-3 sm:p-4 flex-1" data-slot="board-progress"/);
  });

  it("rights as before: no 施工计划 right, no left side; no 报表中心 right, no costs", () => {
    can.mockImplementation((code) => code !== "schedule.view");
    let html = board("p1", three);
    expect(html).not.toContain('data-slot="board-left"');
    expect(html).toContain('data-slot="board-costs"');
    can.mockImplementation((code) => code !== "report.view");
    html = board("p1", three);
    expect(html).toContain('data-slot="board-progress-curves"');
    expect(html).not.toContain('data-slot="board-costs"');
    can.mockImplementation(() => true);
  });

  it("leaves the 总部大屏 on its horizontal bars (the client did not ask)", () => {
    expect(src("components/dashboard/wall-screen.tsx")).toContain('<PhaseCompareBars rows={rows} size="wall" />');
  });
});

describe("JB424 words", () => {
  it("has every word in the four languages", () => {
    const keys = Object.keys(zh.jb424).sort();
    for (const messages of [en, ms, zhTW]) {
      expect(Object.keys((messages as typeof zh).jb424).sort()).toEqual(keys);
    }
  });
});
