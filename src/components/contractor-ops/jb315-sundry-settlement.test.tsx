/**
 * JB315 (客户 11-30 事项 5, 图 4、图 5): Multi Engine › Sundry Claim 核对与结算 and
 * 重复报销拦截.
 *
 * 「1. 目前尚未看到「核对与结算」功能，请参照 Progress Claim 完善核对、结算、付款凭证及
 * 状态同步，区分待核对、已核对及已结算。2. 请完善重复报销拦截机制……3. 如发现重复报销，
 * 必须自动拦截，并在外部列表显示红色「异常」标记，同时通知相关负责人。不能只是显示历史
 * 付款记录，却仍然允许重复报销流程继续执行。」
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

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({ can: () => true, user: { id: "u-1", is_field_staff: false } }),
}));
vi.mock("@/hooks/use-sees-amounts", () => ({ useSeesAmounts: () => true }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => "/evidence-packages",
  useSearchParams: () => new URLSearchParams(""),
}));

const ROOT = path.resolve(__dirname, "../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const { ClaimSettleTable, ClaimSettleTabs, SundryAnomalyBanner, SundryAnomalyTag, SundryPaidBlock } = await import(
  "@/components/contractor-ops/claim-settlements"
);
const { ClaimRowsTable, claimAmountChanged } = await import("@/components/contractor-ops/return-checks");
const { isPackageKind, reconBase } = await import("@/services/return-check.service");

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

type Row = import("@/interfaces/contractor-ops").EvidencePackageRow;

/** 图 4: PKG-PRJ-0003-006, CLM-PRJ-0003-2611-01 paid in 杂费报销 itself. */
const SITE2 = {
  id: "pkg-6",
  package_no: "PKG-PRJ-0003-006",
  name: "site2",
  package_type: "SUNDRY_CLAIM",
  state: "CONFIRMED",
  project: "p-3",
  project_name: "PUTRA_MAS",
  created_at: "2026-11-12T16:55:00Z",
  completed_at: null,
  approved_amount: "657.00",
  item_count: 1,
  returned_count: 0,
  claim_settlement: {
    state: "PAID_IN_SUNDRY",
    check_id: null,
    check_no: "",
    settlement_id: null,
    settlement_no: "",
    checked_amount: null,
    checked_reason: "",
    payee_name: "",
    due_amount: null,
    paid_in_sundry: [
      {
        id: "clm-1",
        claim_no: "CLM-PRJ-0003-2611-01",
        amount: "657.00",
        paid_at: "2026-11-13T02:00:00Z",
        paid_by_name: "mike",
        proof_count: 1,
      },
    ],
  },
  sundry_anomaly: null,
} as unknown as Row;

/** 图 5: PKG-025 holding a CLM PKG-004 keeps. */
const DOUBLE = {
  ...SITE2,
  id: "pkg-25",
  package_no: "PKG-PRJ-0003-025",
  name: "site ppl ah ong claim",
  completed_at: "2026-11-28T04:39:00Z",
  approved_amount: "150.00",
  claim_settlement: {
    state: "PENDING",
    check_id: null,
    check_no: "",
    settlement_id: null,
    settlement_no: "",
    checked_amount: null,
    checked_reason: "",
    payee_name: "ah ong",
    due_amount: "120.00",
    paid_in_sundry: [],
  },
  sundry_anomaly: { kind: "DUPLICATE", records: "CLM-PRJ-0003-2611-02", packages: "PKG-PRJ-0003-004" },
} as unknown as Row;

describe("JB315 Sundry Claim tabs and lists", () => {
  it("待核对 | 已核对 | 已结算 | 全部 Sundry Claim", () => {
    const html = text(render(<ClaimSettleTabs kind="SUNDRY" tab="all" onChange={() => undefined} />));
    for (const word of ["待核对", "已核对", "已结算", "全部 Sundry Claim"]) expect(html).toContain(word);
  });

  it("a package paid in 杂费报销 reads 已结算（在杂费报销付款）", () => {
    const html = text(
      render(
        <ClaimSettleTable
          kind="SUNDRY"
          tab="settled"
          rows={[SITE2]}
          onOpen={() => undefined}
          onOpenCheck={() => undefined}
          onOpenSettlement={() => undefined}
        />,
      ),
    );
    expect(html).toContain("PKG-PRJ-0003-006");
    expect(html).toContain("已结算（在杂费报销付款）");
    // JB340 (客户 12-03 事项 18): the column is the client's 「付款对象（Payee）」 now.
    expect(html).toContain("付款对象（Payee）");
    expect(html).not.toContain("期数");
  });

  it("a duplicate shows the red 异常 with its reason, and what is still to pay", () => {
    const html = render(
      <ClaimSettleTable
        kind="SUNDRY"
        tab="pending"
        rows={[DOUBLE]}
        onOpen={() => undefined}
        onOpenCheck={() => undefined}
        onOpenSettlement={() => undefined}
      />,
    );
    expect(html).toContain('data-slot="sundry-anomaly-tag"');
    expect(html).toContain("text-destructive");
    expect(text(html)).toContain("异常");
    expect(html).toContain("CLM-PRJ-0003-2611-02 已经在 PKG-PRJ-0003-004 里");
    expect(text(html)).toContain("ah ong");
    expect(text(html)).toContain("还要付 120.00");
  });

  it("the window says it at the top, and lists what 杂费报销 already paid", () => {
    const banner = text(render(<SundryAnomalyBanner anomaly={DOUBLE.sundry_anomaly} />));
    expect(banner).toContain("重复报销，已拦截");
    expect(banner).toContain("已经通知相关负责人");
    expect(render(<SundryAnomalyTag anomaly={null} />)).toBe("");
    const paid = text(render(<SundryPaidBlock rows={SITE2.claim_settlement?.paid_in_sundry} projectId="p-3" />));
    expect(paid).toContain("已经在杂费报销付款");
    expect(paid).toContain("CLM-PRJ-0003-2611-01 · RM 657.00 · mike");
    expect(paid).toContain("1 张付款凭证");
    expect(paid).toContain("不会再在 Multi Engine 结算一次");
  });

  it("the 核对 pick list starts at what is still to pay and shows the CLM numbers", () => {
    const row = {
      id: "pkg-25", package_no: "PKG-PRJ-0003-025", name: "site ppl ah ong claim", project: "p-3",
      project_name: "PUTRA_MAS", claim_period: null, category_name: "", subcontractor: "u-1,u-2",
      subcontractor_name: "ah ong", created_at: "2026-11-28T04:39:00Z", completed_at: "2026-11-28T05:00:00Z",
      claim_amount: null, approved_amount: "150.00", approved_amount_reason: "", settle_state: "PENDING" as const,
      claim_numbers: "CLM-PRJ-0003-2611-03、CLM-PRJ-0003-2611-04", due_amount: "120.00",
    };
    const html = render(<ClaimRowsTable kind="SUNDRY" rows={[row]} edits={{}} onEdit={() => undefined} />);
    expect(html).toContain('value="120.00"');
    expect(text(html)).toContain("CLM-PRJ-0003-2611-03、CLM-PRJ-0003-2611-04");
    expect(text(html)).toContain("还要付 120.00");
    expect(claimAmountChanged(row, { amount: "120", reason: "" })).toBe(false);
    expect(claimAmountChanged(row, { amount: "150", reason: "" })).toBe(true);
  });
});

describe("JB315 calls and the pages", () => {
  it("the sundry settlements have their own calls", () => {
    expect(reconBase("SUNDRY")).toBe("/api/sundry-settlements/");
    expect(isPackageKind("SUNDRY")).toBe(true);
    expect(isPackageKind("RENTAL")).toBe(false);
    const service = read("src/services/return-check.service.ts");
    expect(service).toContain('"/api/sundry-settlements/create_check/"');
    expect(service).toContain('"/api/sundry-settlements/create_settlement/"');
    expect(service).toContain('"/api/sundry-settlements/get_pending_claims/"');
  });

  it("Multi Engine's Sundry Claim tab has the tabs, the button and the 异常 tag", () => {
    const multi = read("src/components/contractor-ops/multi-engine.tsx");
    expect(multi).toContain('const isSundryTab = type === "SUNDRY_CLAIM";');
    expect(multi).toContain("kind={settleKind}");
    expect(multi).toContain("<SundryAnomalyTag anomaly={row.sundry_anomaly} />");
    expect(multi).toContain("<SundryAnomalyBanner anomaly={data.sundry_anomaly} />");
    expect(multi).toContain("<SundryPaidBlock");
  });

  it("a 杂费报销 checked in Multi Engine is not paid on its own window", () => {
    const office = read("src/components/sundry-claims/sundry-claims-office.tsx");
    expect(office).toContain('can("sundry_claim.pay") && !claim.reconciliation');
    expect(office).toContain('data-slot="sundry-claim-in-package"');
  });
});

describe("JB315 words", () => {
  it("every jb315 word and error is in the four languages and says 你", () => {
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys((zh as Record<string, unknown>).jb315).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys((other as Record<string, unknown>).jb315).sort()).toEqual(zhKeys);
    }
    for (const lang of [zh, zhTW, en, ms]) {
      const api = (lang as unknown as { errors: { api: Record<string, string> } }).errors.api;
      expect(api.package_sundry_duplicate).toContain("{records}");
      expect(api.package_sundry_duplicate).toContain("{packages}");
      expect(api.package_sundry_paid).toContain("{records}");
      expect(api.sundry_not_settleable).toContain("{reference}");
      expect(api.sundry_check_other_payee).toContain("{reference}");
      expect(api.sundry_claim_settled_in_package).toContain("{package_no}");
    }
    expect(JSON.stringify((zh as Record<string, unknown>).jb315)).not.toContain("您");
    expect(JSON.stringify((zhTW as Record<string, unknown>).jb315)).not.toContain("您");
  });
});
