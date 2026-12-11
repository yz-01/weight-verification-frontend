/**
 * JB402 (客户 12-12 事项5): 垃圾清运 【取消准备结算】.
 *
 * > 请在垃圾清运「准备结算」页面的【查看】【预览】【打印】旁边增加【取消准备结算】按钮，
 * > 无需输入六位数签核密码。取消后，该结算单内的所有清运记录自动退回「未核对」页面，
 * > 恢复可勾选状态，以便重新核对及结算。相关金额统计同步更新，累计清运费用保持不变，
 * > 并保留取消操作记录。其他现有结算流程保持不变。
 *
 * Rendered to static markup (no DOM); the wiring read from the source.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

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
  useSearchParams: () => new URLSearchParams("kind=settlement&stage=ready"),
}));
const reader = vi.hoisted(() => ({
  phone: false,
  perms: new Set<string>(["disposal.view", "disposal.manage", "finance.check_costs", "finance.confirm_settlement"]),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u-1", full_name: "Site Office", email: "office@x.test", is_field_staff: reader.phone },
    can: (code: string) => reader.perms.has(code),
  }),
}));
vi.mock("@/components/providers/current-project-provider", () => ({
  useCurrentProject: () => ({
    active: true,
    projectId: "p-3",
    projects: [{ id: "p-3", name: "PUTRA_MAS" }],
    canChooseAll: true,
    loading: false,
    setProjectId: () => undefined,
  }),
}));
type Call = (...args: unknown[]) => Promise<unknown>;
const api = vi.hoisted(() => ({
  get: vi.fn<Call>(async () => ({})),
  post: vi.fn<Call>(async () => ({ number: "CS-PRJ-0003-005", lines: [{}, {}, {}] })),
  fetchAsFile: vi.fn<Call>(async () => new File([""], "x.pdf")),
  fetchObjectUrl: vi.fn<Call>(async () => "blob:x"),
  toastSuccess: vi.fn(),
}));
vi.mock("@/services/api-client", async (original) => ({
  ...(await original<typeof import("@/services/api-client")>()),
  api: { get: api.get, post: api.post, list: api.get },
  fetchAsFile: api.fetchAsFile,
  fetchObjectUrl: api.fetchObjectUrl,
  toastSuccess: api.toastSuccess,
}));

const service = await import("@/services/disposal-settlement.service");
const { SettlementRowsTable, CancelReadyDialog, CancelReadyButton } = await import(
  "@/components/contractor-ops/disposal-settlements"
);
const { DisposalFeePanel } = await import("@/components/contractor-ops/disposal-fee-panel");
const { TooltipProvider } = await import("@/components/ui/tooltip");

const ROOT = process.cwd();
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8").replace(/\r\n/g, "\n");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function render(node: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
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
  reader.perms = new Set(["disposal.view", "disposal.manage", "finance.check_costs", "finance.confirm_settlement"]);
  api.post.mockClear();
  api.toastSuccess.mockClear();
});

const READY = {
  id: "st-5",
  number: "CS-PRJ-0003-005",
  project: { id: "p-3", name: "PUTRA_MAS" },
  supplier: { id: "s-1", name: "HH machinery sb" },
  date_from: "2026-11-19",
  date_to: "2026-11-19",
  trip_total: 3,
  amount_total: "1080.00",
  line_count: 3,
  status: "READY" as const,
  checked_by_name: "mike",
  checked_at: "2026-12-11T02:00:00Z",
  settled_by_name: null,
  settled_at: null,
  payment_no: "",
  voucher_count: 0,
  has_payment: false,
  has_payment_proof: false,
  may_upload_proof: true,
  may_confirm_settled: false,
  may_cancel: true,
};

describe("【取消准备结算】 on a 准备结算 row (图5)", () => {
  it("sits after 【查看】【预览】【打印】 on a ready row, not on a settled one", () => {
    const html = render(<SettlementRowsTable rows={[READY]} status="READY" onOpen={() => undefined} />);
    const words = text(html);
    expect(words).toContain("取消准备结算");
    const view = words.indexOf("查看");
    const print = words.indexOf("打印");
    const cancel = words.indexOf("取消准备结算");
    expect(view).toBeGreaterThan(-1);
    expect(print).toBeGreaterThan(view);
    expect(cancel).toBeGreaterThan(print);
    expect(html).toContain('data-slot="settlement-cancel-ready"');
    const settled = render(
      <SettlementRowsTable
        rows={[{ ...READY, status: "SETTLED" as const, settled_by_name: "mike", settled_at: "2026-12-11T03:00:00Z", may_cancel: false }]}
        status="SETTLED"
        onOpen={() => undefined}
      />,
    );
    expect(text(settled)).not.toContain("取消准备结算");
  });

  it("is locked, saying why, for someone who may not 确认核对; gone on the phone", () => {
    reader.perms.delete("finance.check_costs");
    const locked = render(<CancelReadyButton row={{ ...READY, may_cancel: false }} />);
    expect(locked).toContain("disabled");
    expect(locked).not.toContain('data-slot="settlement-cancel-ready"');
    expect(text(locked)).toContain("取消准备结算");
    reader.phone = true;
    expect(render(<CancelReadyButton row={READY} />)).toBe("");
  });

  it("opens a small window: N 笔 go back to 未核对, an optional reason, 【确认取消】 - no PIN", () => {
    const html = render(<CancelReadyDialog row={READY} onClose={() => undefined} />);
    const words = text(html);
    expect(words).toContain("取消准备结算 CS-PRJ-0003-005");
    expect(words).toContain("取消后，这张结算单的 3 笔清运记录会退回「未核对」，可以重新勾选核对。");
    expect(words).toContain("取消原因（可不填）");
    expect(words).toContain("确认取消");
    expect(words).not.toContain("密码");
    const source = read("src/components/contractor-ops/disposal-settlements.tsx");
    const dialog = source.slice(source.indexOf("export function CancelReadyDialog("), source.indexOf("/** 【查看】"));
    expect(dialog).not.toContain("signOffBeforeEditing");
    expect(dialog).not.toContain("signOffPin");
    // The six figures, the three tabs and the jobs refresh at once.
    expect(dialog).toContain("for (const key of DISPOSAL_SETTLEMENT_STALE_KEYS) void queryClient.invalidateQueries");
  });

  it("calls cancel/ with the reason only when one is typed, and no PIN", async () => {
    await service.cancelDisposalSettlement("st-5", "  车次要再核对 ");
    expect(api.post).toHaveBeenLastCalledWith("/api/disposal-settlements/st-5/cancel/", { reason: "车次要再核对" });
    await service.cancelDisposalSettlement("st-5", "   ");
    expect(api.post).toHaveBeenLastCalledWith("/api/disposal-settlements/st-5/cancel/", {});
    expect(api.toastSuccess).toHaveBeenLastCalledWith("jb402.done", { number: "CS-PRJ-0003-005", count: 3 });
  });
});

describe("保留取消操作记录", () => {
  it("the cancelled settlement's window says who, when and why", () => {
    const source = read("src/components/contractor-ops/disposal-settlements.tsx");
    expect(source).toContain('data.status === "CANCELLED"');
    expect(source).toContain('t402("cancelledNote"');
  });

  it("a returned job says where it came back from", () => {
    const html = render(
      <DisposalFeePanel
        row={{
          cleared_on: "2026-11-19",
          fee_per_trip: "360.00",
          fee_amount: "360.00",
          fee_state: "unchecked",
          settlement: null,
          amounts_hidden: false,
          trip_count: 1,
          actual_weight_kg: null,
          returned_from: {
            id: "st-5",
            number: "CS-PRJ-0003-005",
            cancelled_at: "2026-12-12T02:00:00Z",
            cancelled_by_name: "mike",
            cancel_reason: "车次要再核对",
          },
        }}
      />,
    );
    const words = text(html);
    expect(words).toContain("已从结算单 CS-PRJ-0003-005 退回（取消准备结算）");
    expect(words).toContain("原因：车次要再核对");
  });
});

describe("words", () => {
  it("every new string in all four languages, 你 never 您", () => {
    for (const messages of [zh, zhTW, en, ms] as Array<Record<string, Record<string, unknown>>>) {
      for (const group of ["jb402", "jb403"]) {
        expect(Object.keys(messages[group]).sort()).toEqual(Object.keys((zh as Record<string, Record<string, unknown>>)[group]).sort());
      }
      const errors = (messages.errors as { api: Record<string, string> }).api;
      expect(errors.disposal_settlement_cancel_settled).toContain("{settlement_no}");
      expect(errors.disposal_settlement_cancelled).toContain("{settlement_no}");
      expect((messages.audit as { operation: Record<string, string> }).operation.disposal_settlement_cancelled).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb402) + JSON.stringify(zh.jb403)).not.toContain("您");
  });
});
