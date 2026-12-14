/**
 * JB401 (客户 12-12 事项 4): 【内部操作人员工资结算】 on 操作人员工时结算.
 *
 * 「只需在现有页面增加一个【内部操作人员工资结算】按钮。点击该按钮后，必须输入六位数签核
 * 密码，系统才解除设备租赁结算的关联拦截，允许结算本公司所有操作人员的工资，无论相关设备
 * 是否已经完成租赁费用结算。内部工资本身仍须保留防止重复结算的机制。其他现有流程保持不变」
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
  useSearchParams: () => new URLSearchParams("tab=checking&kind=WAGES"),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ user: { id: "u-1", full_name: "Site Office" }, can: () => true }),
}));
vi.mock("@/hooks/use-sees-amounts", () => ({ useSeesAmounts: () => true }));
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
const { TooltipProvider } = await import("@/components/ui/tooltip");

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const PAGE = "src/components/equipment-hours/operator-hours-statements.tsx";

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

const WAGES_STATEMENT = {
  id: "st-9",
  statement_no: "OPW-PRJ-0003-001",
  kind: "WAGES" as const,
  project: "p-1",
  project_name: "PUTRA_MAS",
  company_key: "self",
  company_name: "",
  operator_key: "",
  operator_name: "",
  period_kind: "MONTH" as const,
  date_from: "2026-11-01",
  date_to: "2026-11-30",
  status: "CHECKING" as const,
  row_count: 6,
  normal_hours_total: "40.00",
  overtime_hours_total: "6.00",
  hours_total: "46.00",
  normal_amount: "700.00",
  overtime_amount: "230.00",
  amount_total: "930.00",
  unpriced_count: 0,
  currency: "MYR",
  generated_by_name: "mike",
  generated_at: "2026-12-12T02:00:00Z",
  check: null,
  settlement: null,
  check_no: "",
  settlement_no: "",
  cancelled_at: null,
  cancelled_by_name: "",
  cancel_reason: "",
  lines: [],
  links: null,
  check_voucher_no: "",
  settlement_voucher_no: "",
  rented_count: 0,
};

describe("JB401 the button on the existing page, the PIN first", () => {
  it("【内部操作人员工资结算】 sits next to 【生成工时结算单】", () => {
    const html = render(<statements.OperatorHoursStatementsPage />);
    expect(html).toContain('data-slot="operator-generate-button"');
    expect(html).toContain('data-slot="operator-wages-button"');
    expect(text(html)).toContain("内部操作人员工资结算");
    expect(text(html)).toContain("生成工时结算单");
  });

  it("pressing it asks the six-digit PIN before anything opens, and the PIN goes again with 生成", () => {
    const page = read(PAGE);
    expect(statements.OPERATOR_WAGES_OPEN_PIN).toBe("operator_wages.open");
    const open = page.slice(page.indexOf("const openWages = async"), page.indexOf("const title = t(\"menu\")"));
    expect(open).toContain("await signOffBeforeEditing(OPERATOR_WAGES_OPEN_PIN)");
    // Closed without the PIN: nothing opens.
    expect(open.indexOf("if (pin === null) return;")).toBeLessThan(open.indexOf('setGenerating({ kind: "WAGES" })'));
    expect(page).toContain("pin={generating.kind === \"WAGES\" ? wagesPin : undefined}");
    expect(page).toContain("wages ? createOperatorStatement(choices, pin) : createOperatorStatement(choices)");
    const service = read("src/services/operator-hours.service.ts");
    expect(service).toContain("pin ? { signOffPin: pin } : undefined");
  });

  it("the PIN dialog names both operations in all four languages, never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const action = messages.signOff.action as Record<string, string>;
      expect(action.operator_wages_open).toBeTruthy();
      expect(action.operator_wages_statement).toBeTruthy();
    }
    expect(zh.signOff.action.operator_wages_open).toBe("打开内部操作人员工资结算");
    expect(JSON.stringify(zh.jb401)).not.toContain("您");
  });
});

describe("JB401 the generate window in wages mode", () => {
  it("the company to choose (JB417: 「全部公司」 first), 按日 / 按月 / 指定日期范围 and 【先看一下】", () => {
    const html = render(
      <statements.GenerateStatementDialog
        initial={{ project: "p-1", kind: "WAGES" }}
        pin="123456"
        onClose={() => undefined}
        onSaved={() => undefined}
      />,
    );
    const words = text(html);
    expect(words).toContain("内部操作人员工资结算");
    expect(words).toContain("不管设备租赁是否已经结算");
    expect(html).toContain('data-slot="operator-wages-company"');
    // JB417 (客户 12-14 事项 2: 「请将手指位置的公司栏开放为「全部公司」」): no longer
    // fixed to 「本公司的操作人员」 - 「全部公司」 is chosen when it opens.
    expect(words).toContain("全部公司");
    for (const kind of ["DAY", "MONTH", "RANGE"]) expect(html).toContain(`data-slot="operator-period-${kind}"`);
    expect(html).toContain('data-slot="operator-preview-button"');
    // The existing window is unchanged.
    const plain = render(
      <statements.GenerateStatementDialog initial={{ project: "p-1" }} onClose={() => undefined} onSaved={() => undefined} />,
    );
    expect(plain).not.toContain('data-slot="operator-wages-company"');
    expect(text(plain)).toContain("生成工时结算单");
  });

  it("the preview says what was left out: already in a 工时结算单, not our own", () => {
    const page = read(PAGE);
    expect(page).toContain('tWages("skippedInHours", {');
    expect(page).toContain('tWages("skippedNotOwn", { count: skipped.not_own })');
    expect(zh.jb401.skippedInHours).toBe("{count} 笔已经在工时结算单里结算（{numbers}），这次不再开。");
    // Lucas 12-12 B: a 工时结算单 of 本公司 leaves out hours paid as internal wages, naming the OPW.
    expect(page).toContain('tWages("skippedInWages", {');
    expect(zh.jb401.skippedInWages).toBe("{count} 笔已经在内部工资结算单里结算（{numbers}），这次不再开。");
  });

  it("nothing left: the server's refusal has words in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const api = messages.errors.api as Record<string, string>;
      for (const value of ["{in_statement}", "{in_hours_statement}", "{not_own}", "{incomplete}", "{no_operator}"]) {
        expect(api.operator_wages_empty).toContain(value);
      }
      expect(Object.keys(messages.jb401).sort()).toEqual(Object.keys(zh.jb401).sort());
      const audit = messages.audit.operation as Record<string, string>;
      expect(audit.operator_wages_statement_created).toBeTruthy();
      expect(audit.operator_wages_statement_cancelled).toBeTruthy();
    }
  });
});

describe("JB401 the lists: 工时结算单｜内部工资结算单", () => {
  it("the statement tabs choose a kind; 工时结算单 when none is set", () => {
    expect(statements.statementKindOf(null)).toBe("HOURS");
    expect(statements.statementKindOf("WAGES")).toBe("WAGES");
    const html = render(<statements.OperatorHoursStatementsPage />);
    expect(html).toContain('data-slot="operator-statement-kind"');
    expect(html).toContain('data-slot="operator-kind-HOURS"');
    expect(html).toContain('data-slot="operator-kind-WAGES"');
    expect(text(html)).toContain("内部工资结算单");
    const page = read(PAGE);
    expect(page).toContain('...(kind === "WAGES" ? { kind } : {}),');
  });

  it("a wages row is tagged, its window titled 内部操作人员工资结算单", () => {
    const html = render(<statements.OperatorStatementWindow id="st-9" onClose={() => undefined} />, (qc) =>
      qc.setQueryData(["operator-hours", "statement", "st-9"], WAGES_STATEMENT),
    );
    expect(text(html)).toContain("内部操作人员工资结算单 OPW-PRJ-0003-001");
    const page = read(PAGE);
    expect(page).toContain('<StatusBadge label={tWages("tag")} tone="info" />');
    const hours = render(<statements.OperatorStatementWindow id="st-1" onClose={() => undefined} />, (qc) =>
      qc.setQueryData(["operator-hours", "statement", "st-1"], { ...WAGES_STATEMENT, id: "st-1", kind: "HOURS", statement_no: "OHS-PRJ-0003-001" }),
    );
    expect(text(hours)).toContain("工时结算单 OHS-PRJ-0003-001");
    expect(text(hours)).not.toContain("内部操作人员工资结算单");
  });

  it("in 核对 本公司's internal wages are their own company", () => {
    const checks = read("src/components/contractor-ops/return-checks.tsx");
    expect(checks).toContain('row.id === WAGES_COMPANY_KEY ? t401("checkCompany") : t356("company.self")');
    expect(zh.jb401.checkCompany).toBe("本公司（内部工资）");
  });
});
