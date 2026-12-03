/**
 * JB346a (客户 12-03 事项 24): business-link acceptance, materials and money.
 *
 * 「目前先完成所有模块的业务关联验收，确保数据准确、双向追溯及业务闭环。」
 *
 * The links P8a found one-way on screen, now both ways:
 * - 检测报告 (文档档案) → its 取样 and 材料进场;
 * - 核对 / 结算 → the package it covers and each 杂费报销 (CLM);
 * - 杂费报销 and MR / 其他申请 → the packages they are in (before any 核对);
 * - the phone / PDF detail fields 关联申请, 材料取样, 已关联的进场、退场和领用,
 *   核对编号 · 结算编号, in all four languages.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ can: () => true, user: { id: "u-1", is_field_staff: false } }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => "/evidence-packages",
  useSearchParams: () => new URLSearchParams(""),
}));

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

const { InspectionList } = await import("@/components/document-workflow/inspection");
const { ClaimRowsTable, SundryClaimLinks } = await import("@/components/contractor-ops/return-checks");
const { siteCostReportHref } = await import("@/services/site-cost-overview.service");
const { RentalFeeTable } = await import("@/components/reports/rental-fee-table");

function render(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("检测报告 → 取样 and 材料进场", () => {
  const row = {
    id: "ins-1",
    document: "doc-1",
    document_no: "DOC-021",
    target: "MATERIAL",
    equipment: null,
    material: null,
    material_name: "混凝土",
    spec: null,
    spec_name: "G25",
    receipt: "rc-9",
    receipt_no: "MI-PRJ-0003-050",
    sample: "smp-3",
    sample_no: "SMP-PRJ-0003-003",
    inspection_no: "INS-PRJ-0003-001",
    inspected_on: "2026-12-08",
    inspector: "SIRIM",
    result: "PASS",
    report_date: "2026-12-08",
    valid_until: null,
    expiry: null,
    created_by_name: "mike",
    created_at: "2026-12-08T10:00:00+08:00",
  } as unknown as import("@/interfaces/document-workflow").InspectionInfo;

  it("names and opens the sample and the delivery", () => {
    const html = render(<InspectionList rows={[row]} />);
    expect(html).toContain('href="/material-samples?sample=smp-3"');
    expect(html).toContain('href="/receipts/rc-9"');
    expect(html).toContain("取样编号 SMP-PRJ-0003-003");
    expect(html).toContain("进场编号 MI-PRJ-0003-050");
  });

  it("an equipment inspection has no such line", () => {
    const html = render(<InspectionList rows={[{ ...row, target: "EQUIPMENT", sample: null, receipt: null }]} />);
    expect(html).not.toContain("inspection-sources");
  });
});

describe("核对 / 结算 → package and each CLM", () => {
  const claimRow: import("@/services/return-check.service").ClaimCheckRow = {
    id: "pkg-7",
    package_no: "PKG-PRJ-0003-007",
    name: "site sundries",
    project: "p-1",
    project_name: "PUTRA_MAS",
    claim_period: null,
    category_name: "",
    subcontractor: "u-1",
    subcontractor_name: "ah ong",
    created_at: "2026-12-01T10:00:00+08:00",
    completed_at: "2026-12-02T10:00:00+08:00",
    claim_amount: "150.00",
    approved_amount: "150.00",
    approved_amount_reason: "",
    settle_state: "PENDING",
    claim_numbers: "CLM-L-01、CLM-L-02",
    claims: [
      { id: "c-1", claim_no: "CLM-L-01" },
      { id: "c-2", claim_no: "CLM-L-02" },
    ],
  };

  it("the package number opens the package", () => {
    const html = render(<ClaimRowsTable kind="SUNDRY" rows={[claimRow]} />);
    expect(html).toContain('href="/evidence-packages?package=pkg-7"');
    expect(html).toContain('href="/sundry-claims?record=c-1"');
    expect(html).toContain('href="/sundry-claims?record=c-2"');
  });

  it("an older answer without ids still prints the numbers", () => {
    const html = render(<SundryClaimLinks row={{ claim_numbers: "CLM-L-01、CLM-L-02" }} />);
    expect(html).toBe("CLM-L-01、CLM-L-02");
  });

  it("a Progress Claim row opens its package too", () => {
    const html = render(<ClaimRowsTable rows={[{ ...claimRow, claims: undefined, claim_period: "2026-09-01" }]} />);
    expect(html).toContain('href="/evidence-packages?package=pkg-7"');
    expect(html).toContain("2026-09");
  });
});

describe("杂费报销 and MR show their packages", () => {
  it("both detail windows mount the pack badge", () => {
    expect(read("src/components/sundry-claims/sundry-claims-office.tsx")).toContain(
      '<RecordPackBadge kind="SUNDRY_CLAIM" recordId={claim.id} />',
    );
    expect(read("src/components/material-requests/material-requests-office.tsx")).toContain(
      '<RecordPackBadge kind="MATERIAL_REQUEST" recordId={row.id} />',
    );
  });
});

describe("项目现场费用总览 【查看明细】 adds up to its card", () => {
  const filters = { project: "p1", date_from: "2026-10-01", date_to: "2026-10-31" };

  it("Progress Claim opens the report on the 已结算 claims by 审核归档 day", () => {
    const href = siteCostReportHref("progress_claim", filters);
    expect(href).toMatch(/^\/reports\/contractor\/claims\?/);
    expect(new URLSearchParams(href.split("?")[1]).get("settled")).toBe("1");
    // Q2: 杂费报销 the same (its 已收款 claims); 材料成本 as it was.
    const sundry = siteCostReportHref("sundry_claims", filters);
    expect(new URLSearchParams(sundry.split("?")[1]).get("settled")).toBe("1");
    expect(sundry).not.toContain("status=");
    expect(siteCostReportHref("material_cost", filters)).not.toContain("settled");
  });

  it("the report reads it for the claims and sundry reports only, sends it and can drop it", () => {
    const page = read("src/components/contractor-ops/contractor-report-workspace.tsx");
    expect(page).toContain(
      'const settledOnly = (reportType === "claims" || sundrySettled) && list.filters.settled === "1";',
    );
    expect(page).toContain('...(settledOnly ? { settled: "1" } : {}),');
    expect(page).toContain('onClick={() => list.setFilter("settled", undefined)}');
    expect(page).toContain('tJb346(sundrySettled ? "sundrySettledOnly" : "settledOnly")');
  });

  it("the overview's 材料成本 and 杂费报销 cards say what they leave out", () => {
    const card = read("src/components/reports/site-cost-overview.tsx");
    expect(card).toContain('key === "progress_claim" || key === "equipment_rental" || key === "sundry_claims"');
    expect(card).toContain('tJb346("materialNotCounted", { amount: rm(row.not_counted_amount) })');
    expect(zh.jb346.materialNotCounted).toBe("还有 {amount} 待验收，不算在内");
  });

  it("累计进场 and 材料目标 show 待验收 apart", () => {
    expect(read("src/components/contractor-ops/category-management.tsx")).toContain(
      'tPending("pending", { quantity: quantity.pending ?? "", unit: unitName(quantity.unit) })',
    );
    expect(read("src/components/receipts/material-overview.tsx")).toContain('data-slot="target-pending"');
    expect(read("src/components/reports/material-report.tsx")).toContain('t("jb346.materialPending"');
  });

  it("the rental report says the 已结算 part the card counts", () => {
    const rental = {
      rows: [],
      totals: {
        days_worked: 0, normal_hours: "0.00", overtime_hours: "0.00", base_rent: "9000.00",
        overtime_fee: "0.00", diesel_fee: "0.00", adjustment_amount: "0.00", rental_total: "9000.00",
        settled_amount: "4500.00",
      },
    };
    const html = render(<RentalFeeTable rental={rental} />);
    expect(html).toContain('data-slot="rental-settled-total"');
    expect(html).toContain("其中已结算 RM 4,500.00");
    const narrowed = render(<RentalFeeTable rental={{ ...rental, totals: { ...rental.totals, settled_amount: undefined } }} />);
    expect(narrowed).not.toContain("rental-settled-total");
  });

  it.each([
    ["zh", zh],
    ["zh-TW", zhTW],
    ["en", en],
    ["ms", ms],
  ])("%s has the words", (_locale, messages) => {
    const group = (messages as unknown as { jb346: Record<string, string> }).jb346;
    for (const key of [
      "settledOnly", "showAll", "rentalSettled", "materialNotCounted", "materialPending",
      "materialPendingCount", "sundrySettledOnly", "sundryShowAll",
    ]) expect(group[key], key).toBeTruthy();
  });
});

describe("the detail fields the server now sends have words", () => {
  const keys = ["material_requests", "material_samples", "linked_records", "reconciliation_no"];
  it.each([
    ["zh", zh],
    ["zh-TW", zhTW],
    ["en", en],
    ["ms", ms],
  ])("%s", (_locale, messages) => {
    const field = (messages as { mySubmissions: { field: Record<string, string> } }).mySubmissions.field;
    for (const key of keys) expect(field[key], key).toBeTruthy();
  });
});
