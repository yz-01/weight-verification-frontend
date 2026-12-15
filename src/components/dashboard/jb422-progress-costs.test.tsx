/**
 * 客户 12-14b 事项 7 = JB422.
 *
 * 一 项目进度摘要: every 施工分类 on ONE chart (dashed 计划 / solid 实际, one
 *   colour each, one date axis, one % axis, smooth), with a key naming each
 *   colour and how far behind it is.
 * 二 仪表盘 and 总部大屏: 「所有 Package 综合施工进度对比图」 and 「完整的项目现场费用
 *   总览」 (项目总费用 + the six sources + the share ring), from the summary's and
 *   报表中心's own answers; project switching and cost dates; costs only for a
 *   reader with 报表中心's view right, never on a wall link.
 *
 * Rendered to static markup (the runner has no DOM). The server's side:
 * `schedule_planning/tests_jb422.py`, `contractor_ops/tests/test_jb422_dashboard_costs.py`.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { SchedulePhaseCurve, ScheduleProgressCurve } from "@/interfaces/schedule-planning";
import type { WallProject, WallScreenData } from "@/interfaces/wall-screen";
import { wallSlides } from "@/lib/wall-rotation";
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
const { PhaseProgressCurves, combinedRows, valueOn, phaseGap, phaseColour, PHASE_COLOURS, UNCLASSIFIED_COLOUR } = await import(
  "@/components/progress/phase-progress-curves"
);
const { PhaseCompareBars, CostComposition, ProgressCostBoard, phaseBarRows } = await import(
  "@/components/dashboard/progress-cost-board"
);
const { InsightSlide } = await import("@/components/dashboard/wall-screen");
const { readWallCostRange } = await import("@/components/dashboard/wall-cost-range");

const src = (file: string) => readFileSync(path.join(__dirname, "..", "..", file), "utf8");
const w = zh.jb422;

const curve = (planned: Array<[string, string]>, actual: Array<[string, string]>): ScheduleProgressCurve => ({
  start: planned[0][0],
  end: planned.at(-1)![0],
  today: "2026-12-14",
  planned: planned.map(([date, value]) => ({ date, value })),
  actual: actual.map(([date, value], index) => ({
    at: index ? `${date}T02:00:00Z` : null, date, value, task_wbs_code: "", task_name: "", actor_name: "",
    progress_before: null, progress_after: null,
  })),
});

function phase(index: number, overrides: Partial<SchedulePhaseCurve> = {}): SchedulePhaseCurve {
  return {
    phase_id: `ph${index}`, code: `P${index}`, name: ["结构工程", "装修工程", "机电工程"][index] ?? "X",
    unclassified: false, colour_index: index, task_count: 2, planned_progress: "50.00", actual_progress: "40.00",
    curve: curve([["2026-12-01", "0.00"], ["2026-12-20", "100.00"]], [["2026-12-01", "0.00"], ["2026-12-10", "40.00"]]),
    ...overrides,
  };
}

const costs: SiteCostOverview = {
  project: "p1",
  date_from: "2026-09-01",
  date_to: "2026-12-14",
  total_amount: "1000.00",
  sources: [
    { key: "material_cost", amount: "400.00", available: true, share: "40.0", not_counted_amount: "50.00" },
    { key: "equipment_rental", amount: "200.00", available: true, share: "20.0", not_counted_amount: "0.00" },
    { key: "progress_claim", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00" },
    { key: "sundry_claims", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00" },
    { key: "disposal", amount: "100.00", available: true, share: "10.0", not_counted_amount: "0.00", no_fee_count: 0 },
    { key: "labour", amount: "100.00", available: true, share: "10.0", not_counted_amount: "30.00" },
  ],
  months: [],
};

describe("一 项目进度摘要: one combined chart", () => {
  it("draws every 施工分类 on ONE chart with one key row each and says how far behind it is", () => {
    const html = renderDetail(
      <PhaseProgressCurves phases={[phase(0), phase(1, { actual_progress: "60.00" }), phase(2, { actual_progress: "50.00" })]} />,
    );
    expect((html.match(/data-slot="phase-combined-chart"/g) ?? []).length).toBe(1);
    expect((html.match(/data-slot="phase-key-row"/g) ?? []).length).toBe(3);
    expect(html).toContain("落后 10%");
    expect(html).toContain("超前 10%");
    expect(html).toContain(w.onPlan);
    expect(html).toContain(w.combinedTitle);
  });

  it("keeps only the real points: the actual line has the day's last confirmation, nothing invented between", () => {
    const rows = combinedRows([
      phase(0),
      phase(1, { curve: curve([["2026-12-05", "0.00"], ["2026-12-25", "100.00"]], [["2026-12-05", "0.00"], ["2026-12-10", "20.00"], ["2026-12-10", "35.00"]]) }),
    ]);
    expect(rows.map((row) => new Date(row.t).toISOString().slice(0, 10))).toEqual([
      "2026-12-01", "2026-12-05", "2026-12-10", "2026-12-20", "2026-12-25",
    ]);
    const tenth = rows[2];
    expect(tenth.a0).toBe(40);
    expect(tenth.a1).toBe(35);
    expect(tenth.p0).toBeUndefined();
    const points = phase(0).curve.actual;
    expect(valueOn(points, Date.parse("2026-12-12T00:00:00Z"))).toBe(40);
    expect(valueOn(points, Date.parse("2026-11-30T00:00:00Z"))).toBeNull();
    expect(phaseGap({ planned_progress: "52.5", actual_progress: "40" })).toBe(12.5);
  });

  it("draws the 总曲线 and the combined chart smooth (monotone), beside each other on a wide screen", () => {
    expect(src("components/progress/schedule-progress-curve.tsx")).not.toMatch(/type="(linear|stepAfter)"/);
    expect(src("components/progress/phase-progress-curves.tsx")).toContain("type={CURVE}");
    expect(src("components/progress/schedule-progress-dashboard.tsx")).toContain('className="grid gap-4 xl:grid-cols-2"');
  });
});

describe("每个 Package 使用不同颜色 (客户 12-14b 事项 7)", () => {
  const twelve = Array.from({ length: 12 }, (_, index) => phase(index, { phase_id: `p${index}`, name: `Package ${index + 1}` }));

  it("gives 12 packages 12 different colours, the kit's six first in order", () => {
    const colours = twelve.map((row) => phaseColour(row.colour_index, row.unclassified));
    expect(new Set(colours).size).toBe(12);
    expect(colours.slice(0, 6)).toEqual(["var(--viz-1)", "var(--viz-2)", "var(--viz-3)", "var(--viz-4)", "var(--viz-5)", "var(--viz-6)"]);
    expect(colours).not.toContain(UNCLASSIFIED_COLOUR);
    const html = renderDetail(<PhaseProgressCurves phases={twelve} />);
    for (const colour of PHASE_COLOURS) expect(html).toContain(`background-color:${colour}`);
  });

  it("keeps 未归类 last in the neutral grey, never a package colour, on the chart and the dashboard bars", () => {
    const withNone = [...twelve, phase(12, { phase_id: null, name: "", unclassified: true })];
    expect(phaseColour(12, true)).toBe(UNCLASSIFIED_COLOUR);
    expect(phaseColour(0, true)).toBe(UNCLASSIFIED_COLOUR);
    expect(renderDetail(<PhaseProgressCurves phases={withNone} />)).toContain(`background-color:${UNCLASSIFIED_COLOUR}`);
    const rows = phaseBarRows(
      { summary: { planned_progress: "50.00", actual_progress: "45.00" }, phase_curves: withNone },
      { whole: w.wholeProject, unclassified: zh.jb412.unclassified },
    );
    expect(rows.at(-1)?.unclassified).toBe(true);
    expect(renderDetail(<PhaseCompareBars rows={rows} />)).toContain(`background:${UNCLASSIFIED_COLOUR}`);
  });

  it("defines the six extra colours and the grey in every light and dark theme block", () => {
    const css = src("app/globals.css");
    for (const name of ["--viz-pkg-7", "--viz-pkg-8", "--viz-pkg-9", "--viz-pkg-10", "--viz-pkg-11", "--viz-pkg-12", "--viz-pkg-none"]) {
      expect(css.split(`${name}:`).length - 1).toBe(4);
    }
  });
});

describe("二 仪表盘", () => {
  // JB424 (客户 12-15 事项 3: 「左上方将现有横向进度条调整为竖向柱状图」): the 仪表盘 now
  // draws these rows as columns (jb424-dashboard-columns.test.tsx); the bars stay on the 总部大屏.
  it("draws 项目总进度 then each package as paired bars (总部大屏), 落后 marked", () => {
    const rows = phaseBarRows(
      { summary: { planned_progress: "50.00", actual_progress: "45.00" }, phase_curves: [phase(0), phase(1, { unclassified: true, phase_id: null, name: "" })] },
      { whole: w.wholeProject, unclassified: zh.jb412.unclassified },
    );
    expect(rows.map((row) => row.name)).toEqual([w.wholeProject, "结构工程", zh.jb412.unclassified]);
    const html = renderDetail(<PhaseCompareBars rows={rows} />);
    expect((html.match(/data-slot="phase-compare-row"/g) ?? []).length).toBe(3);
    expect((html.match(/data-behind="true"/g) ?? []).length).toBe(3);
    expect(html).toContain("落后 5%");
  });

  it("shows 项目总费用, the six sources in the client's order with their share, the ring and what is not counted", () => {
    const html = renderDetail(<CostComposition data={costs} />);
    expect(html).toContain("RM 1,000.00");
    const names = ["材料成本", "设备租赁费用", "Progress Claim（支出部分）", "杂费报销", "垃圾清运", "人工费用"];
    const at = names.map((name) => html.indexOf(name));
    expect(at.every((value) => value > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect((html.match(/data-slot="cost-row"/g) ?? []).length).toBe(6);
    expect(html).toContain('data-slot="cost-ring"');
    expect(html).toContain("还有 RM 50.00 待验收，不算在内");
    expect(html).toContain("还有 RM 30.00 未核对，不算在内");
    expect(html).toContain("40.0%");
  });

  it("金额查看 off: every amount is a dash", () => {
    const hidden = { ...costs, total_amount: null, sources: costs.sources.map((row) => ({ ...row, amount: null, not_counted_amount: null })) };
    const html = renderDetail(<CostComposition data={hidden} />);
    expect(html).not.toContain("RM ");
    expect(html).toContain("—");
  });

  it("follows the reader's rights: no 报表中心 right, no costs; no 施工计划 right, no packages", () => {
    can.mockImplementation((code) => code !== "report.view");
    let html = renderDetail(<ProgressCostBoard project="p1" />);
    expect(html).toContain('data-slot="board-progress"');
    expect(html).not.toContain('data-slot="board-costs"');
    can.mockImplementation((code) => code !== "schedule.view");
    html = renderDetail(<ProgressCostBoard project="p1" />);
    expect(html).not.toContain('data-slot="board-progress"');
    expect(html).toContain('data-slot="board-costs"');
    can.mockImplementation((code) => code !== "schedule.view" && code !== "report.view");
    expect(renderDetail(<ProgressCostBoard project="p1" />)).toBe("");
    can.mockImplementation(() => true);
  });

  it("all projects: the costs of every project, the packages ask for one project; dates filter the costs", () => {
    const html = renderDetail(<ProgressCostBoard project="all" onProjectChange={() => {}} />, (client) => {
      client.setQueryData(["jb422-dashboard-costs", "all", "", ""], costs);
    });
    expect(html).toContain('data-test-picker="all"');
    expect(html).toContain(w.progressChooseProject);
    expect(html).toContain("2026-09-01 至 2026-12-14");
    expect(html).toContain('data-slot="board-cost-filter"');
    expect(html).toContain(w.costWhole);
  });

  it("sits on the 公司总部 dashboard (with the project switch) and the 项目仪表板", () => {
    const hq = src("components/dashboard/headquarters-dashboard.tsx");
    expect(hq).toContain("<ProgressCostBoard project={shownBoardProject} onProjectChange={setBoardProject} />");
    expect(src("components/dashboard/project-dashboard.tsx")).toContain("<ProgressCostBoard project={project} />");
    const service = src("services/site-cost-overview.service.ts");
    expect(service).toContain('since: "start"');
    expect(service).toContain('months: "0"');
  });
});

describe("二 总部大屏", () => {
  const tower = {
    id: "p-tower", name: "Alpha Tower", place: "", latitude: null, longitude: null, people_on_site: 1,
    equipment_on_site: 0, equipment_working: 0, photos: null, esg: null,
    progress: {
      planned: "52.00", actual: "40.00", start: "2026-09-01", end: "2027-03-31",
      curve: { planned: [], actual: [] },
      phases: [
        { name: "结构工程", unclassified: false, colour_index: 0, planned: "60.00", actual: "45.00" },
        { name: "", unclassified: true, colour_index: 1, planned: "30.00", actual: "30.00" },
      ],
    },
  } as WallProject;
  const depot = { ...tower, id: "p-depot", name: "Alpha Depot", progress: null } as WallProject;
  const data = {
    generated_at: "", date: "2026-12-14", company: { name: "Alpha", logo_url: null },
    modules: { progress: true, photos: false, people: true, equipment: false, esg: false },
    overview: {
      projects: 2, located: 0, people_on_site: 1, equipment_on_site: null, equipment_working: null,
      progress: [{ id: "p-tower", name: "Alpha Tower", planned: "52.00", actual: "40.00" }], esg: null, photos: null,
    },
    projects: [depot, tower],
  } as WallScreenData;

  it("adds a 各工种进度及现场费用 slide after the slide it belongs to", () => {
    expect(wallSlides(data).map((slide) => slide.id)).toEqual(["overview", "p-depot", "p-tower", "insight:p-tower"]);
    expect(wallSlides(data, { costs: true }).map((slide) => slide.id)).toEqual([
      "overview", "insight:all", "p-depot", "insight:p-depot", "p-tower", "insight:p-tower",
    ]);
  });

  it("shows the packages in big type and the costs only when it was given them", () => {
    const linkWall = renderDetail(<InsightSlide data={data} project={tower} costs={undefined} />);
    expect(linkWall).toContain('data-wall-panel="phases"');
    expect(linkWall).not.toContain('data-wall-panel="costs"');
    expect(linkWall).toContain("落后 15%");
    const signedIn = renderDetail(<InsightSlide data={data} project={tower} costs={costs} />);
    expect(signedIn).toContain('data-wall-panel="costs"');
    expect(signedIn).toContain("RM 1,000.00");
    const company = renderDetail(<InsightSlide data={data} project={undefined} costs={costs} />);
    expect(company).toContain(w.wallProjectsTitle);
    // 金额查看 off: the wall leaves the money out instead of a box of dashes.
    const hidden = renderDetail(<InsightSlide data={data} project={tower} costs={{ ...costs, total_amount: null }} />);
    expect(hidden).not.toContain('data-wall-panel="costs"');
  });

  it("only the signed-in wall of a 报表中心 reader reads costs, with its own 费用日期", () => {
    const signedIn = src("components/dashboard/headquarters-wall.tsx");
    expect(signedIn).toContain('const seesCosts = allowed && can("report.view");');
    expect(signedIn).toContain("<WallCostRangeButton range={costRange} onChange={setCostRange} />");
    const link = signedIn.slice(signedIn.indexOf("export function WallLinkScreen"));
    expect(link.slice(0, link.indexOf("export function WallButton"))).not.toContain("costs");
    expect(readWallCostRange('{"from":"2026-10-01","to":"2026-12-01"}')).toEqual({ from: "2026-10-01", to: "2026-12-01" });
    expect(readWallCostRange('{"from":"2026-12-01","to":"2026-10-01"}')).toEqual({ from: "", to: "" });
    expect(readWallCostRange("nonsense")).toEqual({ from: "", to: "" });
  });
});

describe("JB422 words", () => {
  it("has every word in the four languages", () => {
    const keys = Object.keys(zh.jb422).sort();
    for (const messages of [en, ms, zhTW]) {
      expect(Object.keys((messages as typeof zh).jb422).sort()).toEqual(keys);
    }
  });
});
