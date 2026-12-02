/**
 * Audit B on JB315 / JB317 (客户 11-30 事项 5、7): the screen side of the fixes.
 * B3 head office types the Sundry Claim 批准金额 (starts at 杂费合计); B8 the
 * 【填写收款对象】 window corrects the payee and fills a missing 批准金额; B11 an
 * archived duplicate says it is kept as the record; B16 a payee beside a 分包商.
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

const { ClaimSettleCell, ClaimSettleTable, FillPayeeButton, SundryAnomalyBanner } = await import(
  "@/components/contractor-ops/claim-settlements"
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

const OLD_CLAIM = {
  id: "pkg-2",
  package_no: "PKG-PRJ-0003-002",
  name: "old claim",
  package_type: "PROGRESS_CLAIM",
  state: "CONFIRMED",
  project: "p-3",
  project_name: "PUTRA_MAS",
  created_at: "2026-08-03T01:00:00Z",
  completed_at: "2026-11-02T01:00:00Z",
  approved_amount: null,
  item_count: 1,
  returned_count: 0,
  claim_info: { period: "2026-08-01", subcontractor: "s-1", subcontractor_name: "Piling Sub", payee: "Site Petty Cash" },
  claim_settlement: {
    state: "NOT_NEEDED",
    check_id: null,
    check_no: "",
    settlement_id: null,
    settlement_no: "",
    checked_amount: null,
    checked_reason: "",
    not_needed_reason: "NO_AMOUNT",
    can_fill_payee: true,
    payee_editable: false,
    amount_missing: true,
  },
} as unknown as Row;

describe("audit B, screen", () => {
  it("B8: a claim with a 分包商 and no 批准金额 offers the amount, not the payee", () => {
    const html = render(<FillPayeeButton row={OLD_CLAIM} />);
    expect(text(html)).toContain("填写批准金额");
    expect(text(html)).not.toContain("修改收款对象");
  });

  it("B8: a payee already there is corrected", () => {
    const row = {
      ...OLD_CLAIM,
      claim_info: { ...OLD_CLAIM.claim_info, subcontractor: null, subcontractor_name: null },
      claim_settlement: { ...OLD_CLAIM.claim_settlement, payee: "Ah Ong", payee_editable: true, amount_missing: false },
    } as Row;
    expect(text(render(<FillPayeeButton row={row} />))).toContain("修改收款对象");
    expect(zh.jb317.notNeeded.NO_AMOUNT).toContain("没有批准金额");
    expect(read("src/services/return-check.service.ts")).toContain("approved_amount:");
  });

  it("B11: an archived duplicate says it is kept as the record", () => {
    const html = text(
      render(
        <SundryAnomalyBanner
          anomaly={{ kind: "DUPLICATE", records: "CLM-1", packages: "PKG-004", archived: true }}
        />,
      ),
    );
    expect(html).toContain("已经归档，作为记录保留");
    expect(html).not.toContain("移出");
  });

  it("B16: the payee shows beside the 分包商", () => {
    const row = {
      ...OLD_CLAIM,
      approved_amount: "1000.00",
      claim_settlement: { ...OLD_CLAIM.claim_settlement, state: "PENDING", not_needed_reason: "" },
    } as Row;
    const html = text(
      render(
        <ClaimSettleTable
          tab="pending"
          rows={[row]}
          onOpen={() => undefined}
          onOpenCheck={() => undefined}
          onOpenSettlement={() => undefined}
        />,
      ),
    );
    expect(html).toContain("Piling Sub");
    expect(html).toContain("收款对象（Payee）：Site Petty Cash");
  });

  it("B3: head office types the Sundry Claim 批准金额, starting at 杂费合计", () => {
    const loop = read("src/components/contractor-ops/package-review-loop.tsx");
    expect(loop).toContain('const sundryPackage = pkg?.package_type === "SUNDRY_CLAIM";');
    expect(loop).toContain("pkg?.claim?.sundry_total");
    expect(loop).toContain("required={Boolean(claim) || sundryPackage}");
  });

  it("the new errors are in the four languages", () => {
    for (const lang of [zh, zhTW, en, ms]) {
      const api = (lang as unknown as { errors: { api: Record<string, string> } }).errors.api;
      expect(api.sundry_check_amount_over_due).toContain("{due}");
      expect(api.package_sundry_approved_amount_required).toBeTruthy();
      expect(api.package_claim_payee_is_subcontractor).toContain("{name}");
    }
    expect(zh.errors.api.package_claim_payee_is_subcontractor).toContain("请在「分包商」选它");
  });
});

describe("found while writing the update document (status_DOC 「发现」)", () => {
  it("① an anomaly package reads 异常, never 待核对", () => {
    const row = {
      ...OLD_CLAIM,
      package_type: "SUNDRY_CLAIM",
      claim_settlement: { ...OLD_CLAIM.claim_settlement, state: "ANOMALY", can_fill_payee: false },
    } as Row;
    const html = text(render(<ClaimSettleCell row={row} onOpenCheck={() => undefined} onOpenSettlement={() => undefined} />));
    expect(html).toContain("异常（不核对）");
    expect(html).not.toContain("待核对");
  });

  it("③ ⑤ ⑦ the Progress Claim words name the 收款对象 too", () => {
    expect(zh.multiEngine.type.help).toContain("收款对象");
    expect(zh.jb307b.subRequired).toContain("收款对象");
    expect(zh.jb307b.subOptional).toContain("收款对象");
    expect(zh.jb298.checkChooseSub).toBe("选择收款方（分包商或收款对象）");
    expect(zh.jb298.checkHelp).toContain("收款方（分包商或收款对象）");
  });

  it("⑥ the 填写收款对象 window's field is required and says so", () => {
    expect(zh.jb317.fillPayeeHint.startsWith("必填")).toBe(true);
    expect(read("src/components/contractor-ops/claim-settlements.tsx")).toContain('required hint={t("fillPayeeHint")}');
    for (const lang of [zh, zhTW, en, ms]) {
      expect((lang as unknown as { jb317: { fillPayeeHint: string } }).jb317.fillPayeeHint).toBeTruthy();
      expect((lang as unknown as { jb315: { state: { ANOMALY: string } } }).jb315.state.ANOMALY).toBeTruthy();
    }
  });
});
