/**
 * JB417 (客户 12-14 事项 2, 图3): the 内部操作人员工资结算 window's 公司 field.
 *
 * 「开发团队，请将手指位置的公司栏开放为「全部公司」，右边的操作人员下拉菜单必须关联当前项目
 * 所有已绑定公司的操作人员，供用户自行选择。其他结算流程保持不变」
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
  useSearchParams: () => new URLSearchParams(""),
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
const shared = await import("@/components/equipment-hours/operator-hours-shared");
const service = await import("@/services/operator-hours.service");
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

const LINE = {
  key: "k-1",
  work_date: "2026-11-10",
  equipment: "eq-1",
  equipment_no: "EX-01",
  equipment_code: "EQ-001",
  equipment_name: "Excavator",
  plate: "",
  operator_name: "raju",
  cidb_no: "",
  company_key: "sup-1",
  company_name: "Lift Masters",
  start_at: "2026-11-10T00:00:00Z",
  end_at: "2026-11-10T08:00:00Z",
  hours: "8.00",
  normal_hours: "8.00",
  overtime_hours: "0.00",
  normal_rate: null,
  overtime_rate: null,
  rate_scope: "" as const,
  rate_missing: true,
  normal_amount: null,
  overtime_amount: null,
  amount: null,
};
const TOTALS = {
  normal_hours_total: "8.00",
  overtime_hours_total: "0.00",
  amount_total: "0.00",
  normal_amount: "0.00",
  overtime_amount: "0.00",
};

describe("JB417 the company field of the internal wages window", () => {
  it("opens on 「全部公司」 and lists 本公司 and every bound company with what waits", () => {
    const page = read(PAGE);
    expect(service.ALL_COMPANIES).toBe("all_companies");
    expect(page).toContain("useState(wages ? (initial.company ?? ALL_COMPANIES) : (initial.company ?? \"\"))");
    expect(page).toContain("setCompany(wages ? ALL_COMPANIES : \"\");");
    // The operators follow the company chosen (the options are asked again with it).
    expect(page).toMatch(/queryKey: \["operator-hours", "options", project, company, period\.from, period\.to, wages\]/);
    const html = render(
      <statements.GenerateStatementDialog
        initial={{ project: "p-1", kind: "WAGES" }}
        pin="123456"
        onClose={() => undefined}
        onSaved={() => undefined}
      />,
    );
    expect(html).toContain('data-slot="operator-wages-company"');
    expect(text(html)).toContain("全部公司");
    expect(text(html)).toContain(zh.jb417.help);
  });

  it("names 「全部公司」 in all four languages, and 本公司 as before", () => {
    const t = (key: string) => (key === "company.all" ? zh.jb356.company.all : zh.jb356.company.self);
    expect(shared.companyLabel(t, "all_companies", "")).toBe("全部公司");
    expect(shared.companyLabel(t, "self", "")).toBe("本公司");
    expect(shared.companyLabel(t, "sup-1", "Lift Masters")).toBe("Lift Masters");
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.jb356.company.all).toBeTruthy();
      expect(messages.jb417.help).toBeTruthy();
      expect(messages.jb417.skippedUnknown).toContain("{count}");
    }
    expect(JSON.stringify(zh.jb417)).not.toContain("您");
  });

  it("a 「全部公司」 statement names each operator's company; the others stay as they were", () => {
    const all = render(<statements.StatementLines lines={[LINE]} totals={TOTALS} project="p-1" showCompany />);
    expect(all).toContain('data-slot="operator-line-company"');
    expect(text(all)).toContain("Lift Masters");
    const plain = render(<statements.StatementLines lines={[LINE]} totals={TOTALS} project="p-1" />);
    expect(plain).not.toContain('data-slot="operator-line-company"');
    const page = read(PAGE);
    expect(page.match(/showCompany=\{(shown|data)\.company_key === ALL_COMPANIES\}/g)?.length).toBe(2);
  });

  it("a name with no company on record is said as such when the company is not 本公司", () => {
    const page = read(PAGE);
    expect(page).toContain('t417("skippedUnknown", { count: skipped.not_own })');
    expect(page).toContain('<SkippedNote skipped={shown.skipped} company={wages ? shown.company_key : undefined} />');
  });
});
