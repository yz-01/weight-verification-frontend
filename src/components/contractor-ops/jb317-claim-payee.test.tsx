/**
 * JB317 (客户 11-30 事项 7): Progress Claim 收款对象（Payee）.
 *
 * 「目前没有填写分包商的 Claim，系统显示「不需要结算」。请保留原有「分包商」选项，同时支持
 * 填写「收款对象（Payee）」。凡需要结算的 Claim，只要填写了分包商或收款对象其中一项，并完成
 * 审批及归档，就应自动进入待核对及结算流程。不能因为没有填写分包商，就自动判定为不需要结算。」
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

const { ClaimSettleCell, ClaimSettleTable } = await import("@/components/contractor-ops/claim-settlements");
const { EMPTY_CLAIM_INFO, claimHasParty, claimInfoPayload, claimInfoValue, claimIsApplication } = await import(
  "@/components/contractor-ops/package-claim-parts"
);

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

const OWNER_CLAIM = {
  id: "pkg-9",
  package_no: "PKG-PRJ-0003-009",
  name: "owner claim",
  package_type: "PROGRESS_CLAIM",
  state: "CONFIRMED",
  project: "p-3",
  project_name: "PUTRA_MAS",
  created_at: "2026-11-03T01:00:00Z",
  completed_at: "2026-11-20T01:00:00Z",
  approved_amount: "12000.00",
  item_count: 1,
  returned_count: 0,
  claim_info: { period: "2026-11-01", subcontractor: null, subcontractor_name: null, payee: "", category_name: "Owner" },
  claim_settlement: {
    state: "NOT_NEEDED",
    check_id: null,
    check_no: "",
    settlement_id: null,
    settlement_no: "",
    checked_amount: null,
    checked_reason: "",
    not_needed_reason: "NO_PARTY",
    can_fill_payee: true,
  },
} as unknown as Row;

describe("JB317 payee", () => {
  it("不需要结算 says why, and offers 填写收款对象", () => {
    const html = render(<ClaimSettleCell row={OWNER_CLAIM} onOpenCheck={() => undefined} onOpenSettlement={() => undefined} />);
    expect(text(html)).toContain("不需要结算");
    expect(text(html)).toContain("没有分包商或收款对象，所以不需要结算；如果要付款，请填写收款对象。");
    expect(html).toContain('data-slot="claim-fill-payee"');
    const archivedNoAmount = {
      ...OWNER_CLAIM,
      claim_settlement: { ...OWNER_CLAIM.claim_settlement, not_needed_reason: "NO_AMOUNT", can_fill_payee: false },
    } as Row;
    const noAmount = render(
      <ClaimSettleCell row={archivedNoAmount} onOpenCheck={() => undefined} onOpenSettlement={() => undefined} />,
    );
    expect(text(noAmount)).toContain("没有批准金额（归档时没有填）");
    expect(noAmount).not.toContain("claim-fill-payee");
  });

  it("a claim paid to a payee lists the payee where the subcontractor would be", () => {
    const paid = {
      ...OWNER_CLAIM,
      claim_info: { ...OWNER_CLAIM.claim_info, payee: "Ah Ong Transport" },
      claim_settlement: { ...OWNER_CLAIM.claim_settlement, state: "PENDING", not_needed_reason: "", can_fill_payee: false },
    } as Row;
    const html = text(
      render(
        <ClaimSettleTable
          tab="pending"
          rows={[paid]}
          onOpen={() => undefined}
          onOpenCheck={() => undefined}
          onOpenSettlement={() => undefined}
        />,
      ),
    );
    expect(html).toContain("分包商 / 收款对象");
    expect(html).toContain("Ah Ong Transport");
  });

  it("the form keeps the subcontractor and sends the payee; either one is enough", () => {
    const value = { ...EMPTY_CLAIM_INFO, payee: "  Ah Ong Transport " };
    expect(claimInfoPayload(value).claim_payee).toBe("Ah Ong Transport");
    expect(claimHasParty(value)).toBe(true);
    expect(claimHasParty(EMPTY_CLAIM_INFO)).toBe(false);
    // JB309's rules apply to a claim with only a payee, as to a subcontractor's.
    expect(claimIsApplication(false, value)).toBe(true);
    expect(claimIsApplication(false, EMPTY_CLAIM_INFO)).toBe(false);
    expect(claimIsApplication(false, { ...value, fields: { ...value.fields, subcontractor: "s-1" } })).toBe(false);
    expect(claimInfoValue({ claim_info: OWNER_CLAIM.claim_info, claim_other_name: "" }).payee).toBe("");
    const parts = read("src/components/contractor-ops/package-claim-parts.tsx");
    expect(parts).toContain("data-claim-payee");
    expect(parts).toContain('label={t317("payee")}');
  });

  it("the call and the words", () => {
    const service = read("src/services/return-check.service.ts");
    expect(service).toContain('"/api/claim-settlements/set_payee/"');
    const keys = (value: unknown, prefix = ""): string[] =>
      value && typeof value === "object"
        ? Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => keys(child, `${prefix}${key}.`))
        : [prefix];
    const zhKeys = keys((zh as Record<string, unknown>).jb317).sort();
    for (const other of [zhTW, en, ms]) {
      expect(keys((other as Record<string, unknown>).jb317).sort()).toEqual(zhKeys);
      const api = (other as unknown as { errors: { api: Record<string, string> } }).errors.api;
      expect(api.claim_payee_not_fillable).toContain("{reference}");
    }
    expect(JSON.stringify((zh as Record<string, unknown>).jb317)).not.toContain("您");
    expect(JSON.stringify((zhTW as Record<string, unknown>).jb317)).not.toContain("您");
  });
});
