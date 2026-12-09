/**
 * JB393 (客户 12-09c): 操作人员工时结算 only for the main contractor's own
 * machines.
 *
 * 「租赁设备的操作员可以正常打卡、统计及查询工时，不能重复进入操作人员工时结算。操作人员
 * 工时结算仅针对总包自有设备的操作人员。……同一家公司已经完成对应月份的结算，系统必须
 * 拦截重复生成结算单、核对及结算……设备租赁月结单与操作人员工时结算必须独立管理，工时
 * 记录可以保留，费用不能重复计算。」
 *
 * The server refuses (operator_hours_rented / operator_statement_rented); the
 * page says why: a note on 待结算工时, the preview's left-out line, a tag on a
 * statement made before the fix, and the reason with 【作废】 in its window.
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

// Picture 2: OHS-PRJ-0003-001, HH machinery sb, 8 rows, 待核对 - made before the fix.
const PICTURE_2 = {
  id: "st-1",
  statement_no: "OHS-PRJ-0003-001",
  project: "p-1",
  project_name: "PUTRA_MAS",
  company_key: "s-hh",
  company_name: "HH machinery sb",
  operator_key: "asa",
  operator_name: "asa",
  period_kind: "RANGE" as const,
  date_from: "2026-10-01",
  date_to: "2026-12-08",
  status: "CHECKING" as const,
  row_count: 8,
  normal_hours_total: "3.74",
  overtime_hours_total: "0.00",
  hours_total: "3.74",
  normal_amount: "0.00",
  overtime_amount: "0.00",
  amount_total: "0.00",
  unpriced_count: 8,
  currency: "MYR",
  generated_by_name: "mike",
  generated_at: "2026-12-09T02:00:00Z",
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
  rented_count: 8,
};

function statementWindow(data: object) {
  return render(<statements.OperatorStatementWindow id="st-1" onClose={() => undefined} />, (qc) =>
    qc.setQueryData(["operator-hours", "statement", "st-1"], data),
  );
}

describe("JB393 a statement made before the fix with rented machines' hours", () => {
  it("says why it cannot be checked and keeps 【作废】 while 待核对", () => {
    const html = statementWindow(PICTURE_2);
    expect(html).toContain('data-slot="operator-statement-rented"');
    expect(text(html)).toContain(
      "这张单里有 8 笔是租赁设备的工时，费用在设备租赁月结单里结算，不能核对或结算。请按【作废】，再重新生成。",
    );
    expect(html).toContain('data-slot="operator-cancel-button"');
  });

  it("checked already: says it cannot be settled", () => {
    const html = statementWindow({
      ...PICTURE_2,
      status: "CHECKED",
      check: { id: "c-1", check_no: "OH-RC001" },
      check_no: "OH-RC001",
    });
    expect(text(html)).toContain("这张单里有 8 笔是租赁设备的工时，费用在设备租赁月结单里结算，不能结算。");
    expect(html).not.toContain('data-slot="operator-cancel-button"');
  });

  it("an own-machine statement and a cancelled one say nothing of it", () => {
    expect(statementWindow({ ...PICTURE_2, rented_count: 0 })).not.toContain('data-slot="operator-statement-rented"');
    expect(
      statementWindow({ ...PICTURE_2, status: "CANCELLED", cancelled_at: "2026-12-09T03:00:00Z", rented_count: 0 }),
    ).not.toContain('data-slot="operator-statement-rented"');
  });

  it("the list tags it 「含租赁设备工时」", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    expect(page).toMatch(/row\.rented_count \? \(\s*<span className="mt-1 block" data-slot="operator-statement-rented-tag">/);
    expect(page).toContain('<StatusBadge label={tRented("rentedTag")} tone="danger" />');
    expect(zh.jb393.rentedTag).toBe("含租赁设备工时");
  });
});

describe("JB393 own machines only, said on the page", () => {
  it("待结算工时 says only own machines are settled here", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    expect(page).toMatch(/data-slot="operator-own-machines-only">\s*\{tRented\("ownOnly"\)\}/);
    expect(zh.jb393.ownOnly).toContain("这里只结算总包自有设备的操作人员工时");
    expect(zh.jb393.ownOnly).toContain("设备租赁月结单");
  });

  it("the preview counts the rented machines' rows it left out", () => {
    const page = read("src/components/equipment-hours/operator-hours-statements.tsx");
    expect(page).toContain('skipped.rented ? tRented("skippedRented", { count: skipped.rented }) : ""');
    expect(zh.jb393.skippedRented).toBe("{count} 笔是租赁设备的工时，在设备租赁月结单里结算，这里不算。");
  });

  it("the server's refusals have words in all four languages, never 您", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const api = messages.errors.api as Record<string, string>;
      expect(api.operator_hours_rented).toContain("{count}");
      expect(api.operator_statement_rented).toContain("{statement_no}");
      expect(api.operator_statement_rented).toContain("{count}");
      expect(Object.keys(messages.jb393).sort()).toEqual(Object.keys(zh.jb393).sort());
    }
    expect(zh.errors.api.operator_hours_rented).toContain("操作人员工时结算只结算总包自有设备的操作人员");
    expect(`${JSON.stringify(zh.jb393)}${zh.errors.api.operator_statement_rented}`).not.toContain("您");
  });
});
