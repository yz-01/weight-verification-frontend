/**
 * JB340 (客户 12-03 事项 18, 图 20): Sundry Claim 核对与结算 + 付款对象（Payee）.
 *
 * 「为什么每次审批完成后，结算状态都显示「不需要结算」，导致无法进入现有的核对与结算流程？
 * Sundry Claim 本身就是申请报销付款的业务，必须支持核对及结算。请修复现有的结算逻辑，并在
 * 结算资料中增加「付款对象（Payee）」字段，明确款项支付给谁。」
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
import { TooltipProvider } from "@/components/ui/tooltip";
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

const { ClaimSettleCell, ClaimSettleTable, ClaimSettleTabs, SundryPayeeBlock } = await import(
  "@/components/contractor-ops/claim-settlements"
);

function render(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="zh" messages={zh} timeZone="Asia/Kuala_Lumpur">
        <TooltipProvider>{node}</TooltipProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

type Row = import("@/interfaces/contractor-ops").EvidencePackageRow;

// 图 20: PKG-PRJ-0002-002 「123clain test」, approved and archived, no package 批准金额.
const CLIENT_PACKAGE = {
  id: "pkg-2",
  package_no: "PKG-PRJ-0002-002",
  name: "123clain test",
  package_type: "SUNDRY_CLAIM",
  state: "CONFIRMED",
  project: "p-2",
  project_name: "Project 2B",
  created_at: "2026-12-03T05:17:00Z",
  completed_at: "2026-12-03T05:40:00Z",
  approved_amount: null,
  claim_payee: "",
  item_count: 1,
  returned_count: 0,
  claim_settlement: {
    state: "PENDING",
    check_id: null,
    check_no: "",
    settlement_id: null,
    settlement_no: "",
    checked_amount: null,
    checked_reason: "",
    payee_name: "steven ong 1",
    payee: "",
    payee_default: "steven ong 1",
    settle_amount: "88.50",
    amount_source: "CLAIMS",
    due_amount: "88.50",
    paid_in_sundry: [],
    not_needed_reason: "",
    can_fill_payee: true,
    payee_editable: true,
    amount_missing: false,
  },
} as unknown as Row;

const noop = () => undefined;

describe("JB340 Sundry Claim settlement and payee", () => {
  it("the client's package is 待核对, names who is paid and offers 填写付款对象", () => {
    const html = render(<ClaimSettleCell row={CLIENT_PACKAGE} onOpenCheck={noop} onOpenSettlement={noop} />);
    expect(text(html)).toContain("待核对");
    expect(text(html)).not.toContain("不需要结算");
    expect(text(html)).toContain("付款对象：steven ong 1");
    expect(html).toContain('data-slot="claim-fill-payee"');
    expect(text(html)).toContain("填写付款对象");
  });

  it("the 待核对 table shows the payee column and the amount from the claims", () => {
    const html = render(
      <ClaimSettleTable
        tab="pending"
        kind="SUNDRY"
        rows={[CLIENT_PACKAGE]}
        onOpen={noop}
        onOpenCheck={noop}
        onOpenSettlement={noop}
      />,
    );
    expect(text(html)).toContain("付款对象（Payee）");
    expect(text(html)).toContain("88.50");
    expect(html).toContain('data-slot="sundry-from-claims"');
    const tabs = text(render(<ClaimSettleTabs tab="pending" onChange={noop} kind="SUNDRY" />));
    expect(tabs).toContain("审批时没有填批准金额的，按杂费报销的金额核对");
  });

  it("no amount at all is 待填写批准金额 with its button; no claim left says why", () => {
    const missing = {
      ...CLIENT_PACKAGE,
      claim_settlement: {
        ...CLIENT_PACKAGE.claim_settlement,
        state: "AMOUNT_MISSING",
        settle_amount: null,
        amount_source: "",
        amount_missing: true,
      },
    } as Row;
    const html = render(<ClaimSettleCell row={missing} onOpenCheck={noop} onOpenSettlement={noop} />);
    expect(text(html)).toContain("待填写批准金额");
    expect(text(html)).toContain("填写批准金额");
    const none = {
      ...CLIENT_PACKAGE,
      claim_settlement: {
        ...CLIENT_PACKAGE.claim_settlement,
        state: "NOT_NEEDED",
        not_needed_reason: "NO_CLAIM",
        can_fill_payee: false,
      },
    } as Row;
    const notNeeded = text(render(<ClaimSettleCell row={none} onOpenCheck={noop} onOpenSettlement={noop} />));
    expect(notNeeded).toContain("不需要结算");
    expect(notNeeded).toContain("都已拒绝或撤回");
  });

  it("the package window shows the payee; a draft types it", () => {
    const read1 = text(render(<SundryPayeeBlock pkg={CLIENT_PACKAGE} canEdit={false} onChanged={noop} />));
    expect(read1).toContain("付款对象（Payee）");
    expect(read1).toContain("steven ong 1");
    expect(read1).toContain("没有填写，就付给报销人：steven ong 1");
    const draft = render(
      <SundryPayeeBlock
        pkg={{ ...CLIENT_PACKAGE, claim_settlement: { ...CLIENT_PACKAGE.claim_settlement!, can_fill_payee: false } } as Row}
        canEdit
        onChanged={noop}
      />,
    );
    expect(draft).toContain('data-slot="sundry-payee-input"');
    const engine = read("src/components/contractor-ops/multi-engine.tsx");
    expect(engine).toContain("<SundryPayeeBlock");
    expect(engine).toContain('data-slot="new-sundry-payee"');
    expect(engine).toContain("claim_payee: sundryPayee.trim()");
  });

  it("the call and the words", () => {
    const service = read("src/services/return-check.service.ts");
    expect(service).toContain('"/api/sundry-settlements/set_payee/"');
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys((zh as Record<string, unknown>).jb340).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys((other as Record<string, unknown>).jb340).sort()).toEqual(zhKeys);
      const api = (other as unknown as { errors: { api: Record<string, string> } }).errors.api;
      expect(api.sundry_payee_not_fillable).toContain("{reference}");
      expect(api.sundry_payee_required).toContain("{reference}");
    }
    expect(JSON.stringify((zh as Record<string, unknown>).jb340)).not.toContain("您");
    expect(JSON.stringify((zhTW as Record<string, unknown>).jb340)).not.toContain("您");
  });
});
