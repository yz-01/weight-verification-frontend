/**
 * JB356 (客户 12-07 事项 9): 设备操作员工时 - linked filters, rates and amounts,
 * the operators' own 工时结算单 (按日 / 按月 / 指定日期范围), 核对与结算 apart
 * from the rental statements, and the 已结算 archive by company.
 *
 * 「完善操作人员姓名筛选，与供应商、设备编号及日期筛选双向联动。选择操作人员，自动带出
 * 他操作过的所有设备；选择设备，自动带出所有操作过该设备的人员。完善操作人员正常工时及
 * 超时工时单价设定，自动汇总工时及计算金额。保留现有设备租赁结算，完善独立的操作人员工时
 * 结算，两者均支持按日、按月及指定日期范围结算。设备租赁与操作人员工时分别核对、结算及
 * 归档，互不影响。已结算记录自动退出对应的待结算页面，归入「已结算」档案，未结算记录继续
 * 保留。历史档案按公司归类，点击公司详情后，再选择日期、设备编号或操作人员姓名查询，不默认
 * 展开全部历史记录。」
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zh from "@/messages/zh.json";
import zhTW from "@/messages/zh-TW.json";

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/operator-hours-statements",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-1", full_name: "Site Office" }, can: () => true }),
}));
vi.mock("@/components/providers/current-project-provider", () => ({
  useCurrentProject: () => ({
    active: true,
    projectId: "p-1",
    projects: [],
    canChooseAll: true,
    loading: false,
    setProjectId: () => undefined,
  }),
}));

const statements = await import("@/components/equipment-hours/operator-hours-statements");
const shared = await import("@/components/equipment-hours/operator-hours-shared");
const { DaySettledNote } = shared;
const { leftUnmatched } = await import("@/components/equipment-hours/equipment-operator-hours");
const { rentalPeriodDates } = await import("@/components/equipment-hours/rental-statements");
const { reconBase, isCompanyKeyKind } = await import("@/services/return-check.service");
const { TooltipProvider } = await import("@/components/ui/tooltip");

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function render(node: React.ReactNode, seed?: (qc: QueryClient) => void) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  seed?.(qc);
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const LINE = {
  key: "log-1",
  work_date: "2026-11-02",
  equipment: "e-1",
  equipment_no: "EQ0001",
  equipment_code: "EQ0001",
  equipment_name: "Excavator",
  plate: "WXX 1",
  operator_name: "ahmad",
  cidb_no: "",
  start_at: "2026-11-02T00:00:00Z",
  end_at: "2026-11-02T11:00:00Z",
  hours: "11.00",
  normal_hours: "8.00",
  overtime_hours: "3.00",
  normal_rate: "25.00",
  overtime_rate: "40.00",
  rate_scope: "OPERATOR" as const,
  rate_missing: false,
  normal_amount: "200.00",
  overtime_amount: "120.00",
  amount: "1320.00",
};
const UNPRICED = {
  ...LINE,
  key: "log-2",
  operator_name: "raju",
  normal_rate: null,
  overtime_rate: null,
  rate_scope: "" as const,
  rate_missing: true,
  normal_amount: null,
  overtime_amount: null,
  amount: null,
};

const STATEMENT = {
  id: "st-1",
  statement_no: "OHS-PRJ-0003-001",
  project: "p-1",
  project_name: "PUTRA MAS",
  company_key: "s-1",
  company_name: "HH machinery sb",
  operator_key: "",
  operator_name: "",
  period_kind: "MONTH" as const,
  date_from: "2026-11-01",
  date_to: "2026-11-30",
  status: "SETTLED" as const,
  row_count: 2,
  normal_hours_total: "16.00",
  overtime_hours_total: "6.00",
  hours_total: "22.00",
  normal_amount: "200.00",
  overtime_amount: "120.00",
  amount_total: "1320.00",
  unpriced_count: 1,
  currency: "MYR",
  generated_by_name: "mike",
  generated_at: "2026-12-01T02:00:00Z",
  check: { id: "c-1", check_no: "OH-RC001" },
  settlement: { id: "x-1", settlement_no: "OH-ST001" },
  check_no: "OH-RC001",
  settlement_no: "OH-ST001",
  cancelled_at: null,
  cancelled_by_name: "",
  cancel_reason: "",
  lines: [LINE, UNPRICED],
  links: null,
  check_voucher_no: "INV-88",
  settlement_voucher_no: "PAID-01",
};

describe("JB356 menu and page", () => {
  it("is its own page under 设备管理, beside the rental statements, for the rental pages' people", () => {
    const nav = read("src/lib/navigation.ts");
    expect(nav).toMatch(/"jb356\.menu",\s+"\/operator-hours-statements",\s+"equipment",\s+"equipment\.manage",/);
    expect(zh.jb356.menu).toBe("操作人员工时结算");
    expect(read("src/app/(dashboard)/operator-hours-statements/page.tsx")).toContain("<OperatorHoursStatementsPage />");
    const keys = JSON.parse(read("src/lib/menu-name-keys.json")).MSE_TRACE as string[];
    expect(keys.indexOf("jb356.menu")).toBe(keys.indexOf("nav.submodule.equipmentRentalStatements") + 1);
  });

  it("待结算工时｜待核对｜已核对｜已结算｜全部结算单, and its own 核对与结算 (kind OPERATOR)", () => {
    expect(statements.OPERATOR_TABS).toEqual(["pending", "checking", "checked", "settled", "all"]);
    expect(statements.operatorTabOf(null)).toBe("pending");
    expect(statements.operatorTabOf("settled")).toBe("settled");
    expect(zh.jb356.tab).toMatchObject({ pending: "待结算工时", checking: "待核对", checked: "已核对", settled: "已结算" });
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    expect(page).toMatch(/<ReconcileSettleButton\s+kind="OPERATOR"/);
    expect(reconBase("OPERATOR")).toBe("/api/operator-hours-statements/");
    expect(reconBase("RENTAL")).toBe("/api/equipment-rental-statements/");
    expect(isCompanyKeyKind("OPERATOR")).toBe(true);
    const service = read("src/services/return-check.service.ts");
    expect(service).toContain('"/api/operator-hours-statements/create_check/"');
    expect(service).toContain('"/api/operator-hours-statements/create_settlement/"');
  });

  it("「已结算记录自动退出对应的待结算页面」: 待结算工时 reads only the rows in no statement", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    const pending = page.slice(page.indexOf("function PendingHours("), page.indexOf("function StatementList("));
    expect(pending).toContain('pending: "1"');
    expect(zh.jb356.tabHelp.pending).toContain("自动离开");
  });

  it("「历史档案按公司归类…不默认展开全部历史记录」: companies first; a company's history only after 【查询】", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    const archive = page.slice(page.indexOf("function SettledArchive("), page.indexOf("export function GenerateStatementDialog("));
    expect(archive).toContain("getOperatorArchiveCompanies");
    expect(archive).toContain("enabled: asked !== null");
    expect(archive).toContain('status: "SETTLED"');
    for (const field of ['t("filter.from")', 't("filter.to")', 't("archive.equipment")', 't("archive.operator")']) {
      expect(archive).toContain(`label={${field}}`);
    }
    expect(zh.jb356.archive.ask).toContain("再按【查询】");
  });
});

describe("JB356 the statement", () => {
  it("shows its company, period, sessions with their money, 合计, numbers and the four file buttons", () => {
    const html = render(<statements.OperatorStatementWindow id="st-1" onClose={() => undefined} />, (qc) =>
      qc.setQueryData(["operator-hours", "statement", "st-1"], STATEMENT),
    );
    const flat = text(html);
    for (const words of [
      "工时结算单 OHS-PRJ-0003-001",
      "HH machinery sb",
      "全部操作人员",
      "按月 · 2026-11",
      "EQ0001 Excavator",
      "1,320.00",
      "未设单价",
      "OH-RC001 · INV-88",
      "OH-ST001 · PAID-01",
      "已结算",
      "1 笔未设单价，不算钱",
      "这里只记录核对及结算结果，不涉及实际付款及财务操作。",
    ]) {
      expect(flat).toContain(words);
    }
    for (const action of ["preview", "print", "save", "share"]) expect(html).toContain(`data-slot="file-action-${action}"`);
    // A line opens its machine's day on 设备操作员工时.
    expect(html).toContain(
      'href="/equipment-operator-hours?project=p-1&amp;equipment=e-1&amp;date_from=2026-11-02&amp;date_to=2026-11-02"',
    );
    expect(html).not.toContain('data-slot="operator-cancel-button"');
  });

  it("【作废】 only while 待核对", () => {
    const html = render(<statements.OperatorStatementWindow id="st-1" onClose={() => undefined} />, (qc) =>
      qc.setQueryData(["operator-hours", "statement", "st-1"], {
        ...STATEMENT,
        status: "CHECKING",
        check: null,
        settlement: null,
        check_no: "",
        settlement_no: "",
      }),
    );
    expect(html).toContain('data-slot="operator-cancel-button"');
    expect(text(html)).toContain("待核对");
  });

  it("按日 / 按月 / 指定日期范围 in the generate window, with 【先看一下】 before the PIN", () => {
    const html = render(
      <statements.GenerateStatementDialog initial={{ project: "p-1" }} onClose={() => undefined} onSaved={() => undefined} />,
    );
    for (const kind of ["DAY", "MONTH", "RANGE"]) expect(html).toContain(`data-slot="operator-period-${kind}"`);
    expect(text(html)).toContain("按日");
    expect(text(html)).toContain("指定日期范围");
    expect(html).toContain('data-slot="operator-preview-button"');
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    expect(page).toContain("previewOperatorStatement(choices)");
    expect(page).toContain("createOperatorStatement(choices)");
  });

  it("a 核对's pick list ticks statements of one company", () => {
    const selection = { chosen: new Set(["st-1"]), onToggle: () => undefined, onToggleAll: () => undefined };
    const html = render(<statements.OperatorStatementRowsTable rows={[STATEMENT]} selection={selection} />);
    expect(html).toContain('data-slot="operator-check-row"');
    expect(text(html)).toContain("OHS-PRJ-0003-001");
    expect(text(html)).toContain("按月 · 2026-11");
  });

  it("a printed or sent statement's log row opens it on its page", async () => {
    const { PAGE_ONLY } = await import("@/lib/log-record-open");
    expect(PAGE_ONLY.OPERATOR_HOURS_STATEMENT("st-1")).toBe("/operator-hours-statements?tab=all&statement=st-1");
  });
});

describe("JB356 rates and amounts", () => {
  it("「自动汇总工时及计算金额」: totals per operator and overall, the rows with no rate counted 0", () => {
    const html = render(
      <shared.OperatorHoursTotalsPanel
        totals={{
          session_count: 3,
          incomplete_count: 0,
          unpriced_count: 1,
          normal_hours: "16.00",
          overtime_hours: "3.00",
          hours: "19.00",
          normal_amount: "300.00",
          overtime_amount: "120.00",
          amount: "1420.00",
        }}
        operators={[
          {
            operator_key: "ahmad",
            operator_name: "ahmad",
            session_count: 2,
            incomplete_count: 0,
            unpriced_count: 0,
            normal_hours: "10.00",
            overtime_hours: "3.00",
            hours: "13.00",
            normal_amount: "250.00",
            overtime_amount: "120.00",
            amount: "370.00",
          },
        ]}
        amountsHidden={false}
      />,
    );
    const flat = text(html);
    expect(flat).toContain("3 笔 · 正常工时 16.00 小时 · 超时工时 3.00 小时");
    expect(flat).toContain("金额 RM 1,420.00");
    expect(flat).toContain("1 笔未设单价，不算钱");
    expect(html).toContain('data-slot="operator-hours-total-row"');
    expect(flat).toContain("370.00");
  });

  it("a row with no rate says 「未设单价」, never a guessed amount", () => {
    const missing = text(render(<shared.RowAmount amount={null} normalRate={null} overtimeRate={null} rateMissing hoursKnown />));
    expect(missing).toBe("未设单价");
    const priced = text(render(<shared.RowAmount amount="320" normalRate="25" overtimeRate="40" rateMissing={false} hoursKnown />));
    expect(priced).toContain("320.00");
    expect(priced).toContain("正常 25.00 · 超时 40.00");
    expect(shared.ohMoney(null)).toBe("—");
    expect(shared.operatorKeyOf("  Ahmad   Bin  ")).toBe("ahmad bin");
  });

  it("the rates window sets a normal and an overtime rate for an operator or a company, from a date", () => {
    const source = read("src/components/equipment-hours/operator-hours-shared.tsx");
    expect(source).toContain('t("rates.forOperator")');
    expect(source).toContain('t("rates.forCompany")');
    expect(source).toContain("effective_from: from");
    expect(source).toContain("getOperatorRateHistory");
    expect(zh.jb356.rates.help).toContain("未设单价");
  });
});

describe("JB356 the hours page and the rental statements", () => {
  it("操作人员 sits beside 设备, both narrowed by the server, a choice the new one leaves nothing cleared", () => {
    const hours = read("src/components/equipment-hours/equipment-operator-hours.tsx");
    expect(hours).toContain('data-slot="hours-operator-filter"');
    expect(hours).toContain("void pickFilter({ operator: value })");
    expect(hours).toContain("void pickFilter({ equipment: value })");
    expect(hours).toContain("void pickFilter({ supplier: value })");
    expect(hours).toContain("getEquipmentHoursFilterOptions(wanted)");
    expect(leftUnmatched("e-1", [{ id: "e-1", matched: false }])).toBe(true);
    expect(leftUnmatched("e-1", [{ id: "e-1", matched: true }])).toBe(false);
    expect(leftUnmatched("all", [{ id: "e-1", matched: false }])).toBe(false);
    expect(leftUnmatched("ahmad", [{ key: "ahmad", matched: false }])).toBe(true);
  });

  it("a row in a statement is not corrected from the page: no 填写, no time button, the reason said", () => {
    const hours = read("src/components/equipment-hours/equipment-operator-hours.tsx");
    expect(hours).toContain("canFill={canAdjust && !row.locked_statement_no && !row.operator_statement}");
    expect(hours).toContain('data-slot="hours-in-statement"');
    expect(zh.jb356.hoursInStatementWaiting).toContain("先把那张结算单作废");
  });

  it("设备租赁月结单 generates by day, by month or a date range too", () => {
    expect(rentalPeriodDates("DAY", "2026-11-05", "")).toEqual({ from: "2026-11-05", to: "2026-11-05" });
    expect(rentalPeriodDates("MONTH", "", "2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(rentalPeriodDates("MONTH", "", "2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(rentalPeriodDates("MONTH", "", "")).toEqual({ from: "", to: "" });
    const rental = read("src/components/equipment-hours/rental-statements.tsx");
    expect(rental).toContain("data-slot={`rental-period-${each}`}");
    expect(rental).toContain('(["DAY", "MONTH", "RANGE"] as const).map((each)');
    expect(rental).toContain('useState<RentalPeriodKind>("RANGE")');
  });
});

describe("JB356 addendum 12-07 (B): the operator's employer, days up to yesterday", () => {
  it("待结算工时 asks by the operator's employer and names it per row", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    const pending = page.slice(page.indexOf("function PendingHours("), page.indexOf("function StatementList("));
    expect(pending).toContain('company: company === ALL ? "" : company,');
    expect(pending).not.toContain("supplier: company");
    expect(pending).toContain("companyLabel(t, row.company_key");
  });

  it("「其中 X 天已按日结算（号码）」 shows in both preview windows; 按月 is sent as such", () => {
    expect(text(render(<DaySettledNote settled={{ days: 2, numbers: "OHS-HR-001-001" }} />))).toBe(
      "其中 2 天已按日结算（OHS-HR-001-001），这次不再算。",
    );
    expect(render(<DaySettledNote settled={{ days: 0, numbers: "" }} />)).toBe("");
    expect(read("src/components/equipment-hours/operator-hours-statements.tsx")).toContain(
      "<DaySettledNote settled={shown.day_settled} />",
    );
    const rental = read("src/components/equipment-hours/rental-statements.tsx");
    expect(rental).toContain("<DaySettledNote settled={shown.day_settled} />");
    expect(rental).toContain("date_to: dateTo, period_kind: kind };");
  });

  it("E2 leftover: the 设备租赁月结单 window says it too, under its facts", () => {
    const rental = read("src/components/equipment-hours/rental-statements.tsx");
    const window = rental.slice(rental.indexOf('data-slot="statement-facts"'));
    expect(window).toContain("<DaySettledNote settled={data.day_settled} />");
    expect(window.indexOf("<DaySettledNote settled={data.day_settled} />")).toBeLessThan(window.indexOf("ReconciliationVouchers"));
    const service = read("src/services/rental-statement.service.ts");
    const detail = service.slice(service.indexOf("export interface RentalStatement extends"), service.indexOf("export interface RentalStatementPreview"));
    expect(detail).toContain("day_settled?: { days: number; numbers: string };");
  });
});

describe("JB356 words", () => {
  const keys = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value as Record<string, unknown>).flatMap(([key, inner]) => keys(inner, `${prefix}${key}.`))
      : [prefix.slice(0, -1)];

  it("every word in all four languages, under the same keys", () => {
    const base = keys(zh.jb356).sort();
    for (const catalogue of [zhTW, en, ms]) expect(keys(catalogue.jb356).sort()).toEqual(base);
    for (const code of [
      "hours_already_settled",
      "statement_empty",
      "rate_missing",
      "operator_rate_duplicate_date",
      "operator_statement_locked",
      "operator_check_other_company",
      "period_not_over",
      "statement_overlap",
      "rental_statement_day_locked",
    ]) {
      for (const catalogue of [zh, zhTW, en, ms]) {
        expect((catalogue.errors.api as Record<string, string>)[code], code).toBeTruthy();
      }
    }
  });

  it("says 你, never 您", () => {
    expect(JSON.stringify(zh.jb356)).not.toContain("您");
    expect(JSON.stringify(zhTW.jb356)).not.toContain("您");
  });
});
