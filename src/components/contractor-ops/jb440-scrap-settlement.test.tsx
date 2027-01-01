/**
 * JB440 (客户 2027-01-01 事项 2): 废料处理结算 beside 垃圾清运结算.
 *
 * > 建议完善为两个独立的结算入口：* 垃圾清运结算。 * 废料处理结算。两者沿用现有的未核对、
 * > 准备结算、结算完毕流程，但金额独立计算、结算编号独立、历史记录独立归档。
 *
 * 金额 = 重量 × 每公斤单价 (Lucas 2027-01-01).
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

vi.mock("@/components/ui/dialog", async () =>
  (await import("@/components/shared/record-detail-test-kit")).inlineDialogModule(),
);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/waste-clearance",
  useSearchParams: () => new URLSearchParams("kind=scrap-settlement"),
}));
const reader = vi.hoisted(() => ({ phone: false, perms: new Set<string>(["disposal.view", "disposal.manage", "supplier.view", "finance.check_costs", "finance.confirm_settlement"]) }));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Site Office", email: "office@x.test", is_field_staff: reader.phone },
    can: (code: string) => reader.perms.has(code),
  }),
}));
vi.mock("@/components/providers/current-project-provider", () => ({
  useCurrentProject: () => ({
    active: false,
    projectId: "",
    projects: [],
    canChooseAll: true,
    loading: false,
    setProjectId: () => undefined,
  }),
}));
type Call = (...args: unknown[]) => Promise<unknown>;
const api = vi.hoisted(() => ({
  get: vi.fn<Call>(async () => ({})),
  post: vi.fn<Call>(async () => ({ number: "SS-PRJ-0001-001" })),
  fetchAsFile: vi.fn<Call>(async () => new File([""], "x.pdf")),
  toastSuccess: vi.fn(),
}));
vi.mock("@/services/api-client", async (original) => ({
  ...(await original<typeof import("@/services/api-client")>()),
  api: { get: api.get, post: api.post, list: api.get },
  fetchAsFile: api.fetchAsFile,
  toastSuccess: api.toastSuccess,
}));

const lib = await import("@/lib/disposal-fees");
const service = await import("@/services/disposal-settlement.service");
const { FeeTable } = await import("@/components/contractor-ops/disposal-fees");
const { ConfirmCheckDialog, PendingRowsTable, SettlementRowsTable } = await import(
  "@/components/contractor-ops/disposal-settlements"
);
const { DisposalFeePanel } = await import("@/components/contractor-ops/disposal-fee-panel");
const { SettlementKindProvider } = await import("@/components/contractor-ops/settlement-kind");
const { TooltipProvider } = await import("@/components/ui/tooltip");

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

beforeEach(() => {
  reader.phone = false;
  reader.perms = new Set(["disposal.view", "disposal.manage", "supplier.view", "finance.check_costs", "finance.confirm_settlement"]);
  api.get.mockClear();
  api.post.mockClear();
  api.fetchAsFile.mockClear();
});

const PROJECT = { id: "p-1", name: "PUTRA MAS" };
const SUPPLIER = { id: "s-1", name: "Ah Seng Metal" };
const scrap = (node: React.ReactNode) => <SettlementKindProvider value="SCRAP">{node}</SettlementKindProvider>;
const noop = () => undefined;

const ROW = {
  disposal_id: "d-3",
  reference_no: "DISP-PRJ-0001-003",
  project: PROJECT,
  supplier: SUPPLIER,
  cleared_on: "2026-12-30",
  trip_count: 1,
  weight_kg: "790.00",
  fee_per_trip: "1.20",
  fee_amount: "948.00",
  can_tick: true,
  cannot_tick_reason: null,
};
const SETTLEMENT = {
  id: "st-9",
  number: "SS-PRJ-0001-001",
  clearance_kind: "SCRAP" as const,
  project: PROJECT,
  supplier: SUPPLIER,
  date_from: "2026-12-30",
  date_to: "2026-12-30",
  trip_total: 1,
  weight_total_kg: "790.00",
  amount_total: "948.00",
  line_count: 1,
  status: "READY" as const,
  checked_by_name: "Mike",
  checked_at: "2027-01-01T02:00:00Z",
  settled_by_name: null,
  settled_at: null,
};

describe("the money: weight x price per kg", () => {
  it("works in cents and rounds half a cent up, as the server", () => {
    expect(lib.weightAmount("1.20", "790.00")).toBe("948.00");
    expect(lib.weightAmount("0.33", "0.50")).toBe("0.17");
    expect(lib.weightAmount("1.15", "1234.57")).toBe("1419.76");
    expect(lib.weightAmount("1.20", null)).toBeNull();
    expect(lib.weightAmount("1.20", "0")).toBeNull();
  });
});

describe("the calls name 废料处理; 垃圾清运's stay as they were", () => {
  it("prices, lists, and the check", async () => {
    await service.getDisposalFees("p-1", "SCRAP");
    expect(api.get).toHaveBeenLastCalledWith("/api/disposal-fees/", { project: "p-1", clearance_kind: "SCRAP" });
    await service.getDisposalFees("p-1", "GARBAGE");
    expect(api.get).toHaveBeenLastCalledWith("/api/disposal-fees/", { project: "p-1" });
    await service.getDisposalPending({ project: "p-1", clearance_kind: "SCRAP" });
    expect(api.get).toHaveBeenLastCalledWith("/api/disposal-settlements/pending/", { project: "p-1", clearance_kind: "SCRAP" });
    await service.createDisposalSettlement(["d-3"], undefined, "SCRAP");
    expect(api.post).toHaveBeenLastCalledWith("/api/disposal-settlements/", { disposal_ids: ["d-3"], clearance_kind: "SCRAP" });
    await service.setDisposalFee({
      project: "p-1", supplier: "s-1", fee_per_trip: "1.20", effective_from: "2026-12-01", clearance_kind: "SCRAP",
    });
    expect(api.post).toHaveBeenLastCalledWith("/api/disposal-fees/", {
      project: "p-1", supplier: "s-1", fee_per_trip: "1.20", effective_from: "2026-12-01", clearance_kind: "SCRAP",
    });
  });

  it("links open its own tab", () => {
    expect(lib.disposalSettlementHref({ id: "st-9", status: "READY" }, "SCRAP")).toBe(
      "/waste-clearance?kind=scrap-settlement&stage=ready&settlement=st-9",
    );
  });
});

describe("the screens, in 废料处理's words", () => {
  it("未核对 shows the weight, the price per kg and the income", () => {
    const words = text(render(scrap(
      <PendingRowsTable
        rows={[ROW, { ...ROW, disposal_id: "d-4", weight_kg: null, fee_amount: null, can_tick: false, cannot_tick_reason: "scrap_weight_missing" }]}
        allChosen={false}
        onToggle={noop}
        onToggleAll={noop}
      />,
    )));
    for (const word of ["废料处理记录编号", "每公斤单价", "收入金额", "790.00 kg", "RM 948.00", zh.jb287.cannotTick.scrap_weight_missing]) {
      expect(words).toContain(word);
    }
    expect(words).not.toContain("每车");
    expect(words).not.toContain("清运");
  });

  it("the check adds the income up by weight", () => {
    const words = text(render(scrap(<ConfirmCheckDialog rows={[ROW]} onClose={noop} onSaved={noop} />)));
    expect(words).toContain("790.00 kg");
    expect(words).toContain("RM 948.00");
    expect(words).not.toContain("清运");
  });

  it("准备结算 shows the SS number and the total weight", () => {
    const words = text(render(scrap(<SettlementRowsTable rows={[SETTLEMENT]} status="READY" onOpen={noop} />)));
    for (const word of ["SS-PRJ-0001-001", "总重量", "790.00 kg", "RM 948.00", "上传收款凭证"]) expect(words).toContain(word);
    expect(words).not.toContain("付款");
  });

  it("the prices are per kg", () => {
    const words = text(render(scrap(
      <FeeTable
        rows={[{
          supplier: SUPPLIER,
          current: { id: "f-1", fee_per_trip: "1.20", effective_from: "2026-12-01", set_by_name: "Mike", set_at: "2026-12-01T01:00:00Z", note: "" },
          upcoming: null,
          history_count: 1,
        }]}
        onSet={noop}
        onHistory={noop}
      />,
    )));
    expect(words).toContain("RM 1.20 / kg");
    expect(words).not.toContain("每车");
  });

  it("the record's panel: weight x price, and what is missing", () => {
    const row = {
      clearance_kind: "SCRAP", status: "COMPLETED", trip_count: 1, actual_weight_kg: "790.00", cleared_on: "2026-12-30",
      fee_per_trip: "1.20", fee_amount: "948.00", fee_state: "unchecked", settlement: null,
      collector_supplier: "s-1",
    } as unknown as React.ComponentProps<typeof DisposalFeePanel>["row"];
    const words = text(render(<DisposalFeePanel row={row} />));
    for (const word of ["废料收入与结算", "790.00 kg", "RM 948.00"]) expect(words).toContain(word);
    expect(words).not.toContain("清运");
    expect(text(render(<DisposalFeePanel row={{ ...row, fee_state: "no_weight", actual_weight_kg: null, fee_amount: null }} />)))
      .toContain(zh.jb287.cannotTick.scrap_weight_missing);
  });
});

describe("every language has the same scrap words, each over a word that exists", () => {
  const leaves = (node: unknown, at = ""): string[] =>
    typeof node === "string" ? [at] : Object.entries(node as object).flatMap(([k, v]) => leaves(v, at ? `${at}.${k}` : k));
  it("en, zh, zh-TW, ms", () => {
    const own = ["weightTotal", "noWeightLine"];
    const at = (root: unknown, key: string) => key.split(".").reduce<unknown>((n, k) => (n as Record<string, unknown>)?.[k], root);
    for (const catalogue of [en, ms, zhTW, zh]) {
      for (const key of leaves(zh.scrapSettlement)) {
        expect(at(catalogue.scrapSettlement, key), key).toBeTruthy();
        if (!own.includes(key)) expect(at(catalogue, key), key).toBeTruthy();
      }
    }
  });
});
