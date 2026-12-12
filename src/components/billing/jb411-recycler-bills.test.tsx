/**
 * JB411 (客户 12-12b 事项10 账单与佣金): the recycler's bills page and the bill
 * both sides open.
 *
 * - 等待付款: an issued bill not paid stays under 【待付款】, says when a slip
 *   waits for MSE, and offers 【上传付款凭证】 until one does;
 * - 付款及自动归档: a PAID recycler bill reads 已归档 with its date;
 * - 订单关联 / 历史账单: one row per order (订单编号, 地磅单编号, 结算日期, 重量,
 *   交易金额, 佣金), 订单数量 / 总重量 / 交易总额 / 佣金比例 / 佣金, the slips;
 *   search by 账单编号 / 月份 / 日期; the full bill PDF;
 * - 平台订阅费用与业务佣金分别统计: two kinds, never one list;
 * - 平台总后台关联: MSE Admin's 账单管理 opens the same bill view and PDF.
 *
 * Rendered to static markup (the runner has no DOM) or read from source.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";
import type { Invoice, InvoiceDetail } from "@/interfaces/billing";

const reader = vi.hoisted(() => ({ portal: "MSE_SCRAP", codes: new Set<string>(["billing.view", "billing.pay"]) }));
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), list: vi.fn() }));
vi.mock("@/services/api-client", async (original) => ({
  ...(await original<typeof import("@/services/api-client")>()),
  api,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/billing",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/providers/auth-provider", () => ({
  useAuth: () => ({
    user: { id: "u1", portal: reader.portal, company_preferences: { date_format: "YYYY-MM-DD", time_format: "24H" } },
    can: (code: string) => reader.codes.has(code),
  }),
}));

const { renderDetail } = await import("@/components/shared/record-detail-test-kit");
const { RecyclerBills, billQuery, canUploadSlip } = await import("@/components/billing/recycler-bills");
const { InvoiceDetailView } = await import("@/components/billing/invoice-detail");

const words = zh.jb411;
const SRC = join(process.cwd(), "src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

const BILL: Invoice = {
  id: "b1",
  invoice_no: "CM-20261212-0001",
  kind: "COMMISSION",
  state: "ISSUED",
  company: "c1",
  company_name: "Yard 411",
  company_code: "RC-411",
  company_type: "RECYCLER",
  period_start: "2026-11-01",
  period_end: "2026-11-30",
  currency: "MYR",
  total_amount: "25.00",
  amount_paid: "0.00",
  amount_outstanding: "25.00",
  issued_on: "2026-12-01",
  due_on: "2026-12-31",
  created_at: "2026-12-01T01:00:00Z",
  order_count: 2,
  basis_weight_kg: "3500.000",
  basis_amount: "1000.00",
  basis_rate: "2.500",
  commission_basis: "SETTLED_AMOUNT",
  has_pending_payment: false,
  archived_on: null,
};

const DETAIL: InvoiceDetail = {
  ...BILL,
  state: "PAID",
  amount_paid: "25.00",
  amount_outstanding: "0.00",
  archived_on: "2026-12-05",
  plan: null,
  plan_name: null,
  commission_rule: "r1",
  commission_rule_name: "Platform default",
  subtotal: "25.00",
  tax_amount: "0.00",
  notes: "",
  lines: [{ id: "l1", description: "Platform commission", quantity: "1", unit: "", unit_price: "25.00", line_total: "25.00", tax_amount: "0.00", sort_order: 0 }],
  settlement_links: [
    { id: "s1", settlement: "st1", settlement_no: "STL-1", dispatch_no: "DSP-411-F1", issued_at: "2026-11-05T02:00:00Z", ticket_no: "WS-0001", settled_weight_kg: "1000.000", settled_amount: "400.00", commission: "10.00" },
    { id: "s2", settlement: "st2", settlement_no: "STL-2", dispatch_no: "DSP-411-F2", issued_at: "2026-11-20T02:00:00Z", ticket_no: null, settled_weight_kg: "2500.000", settled_amount: "600.00", commission: "15.00" },
  ],
  payments: [
    { id: "p1", invoice: "b1", invoice_no: "CM-20261212-0001", company_name: "Yard 411", amount: "25.00", paid_on: "2026-12-03", method: "BANK_TRANSFER", reference: "FT411", proof: "https://files.test/billing/payment/slip411.png", proof_name: "slip411.png", notes: "", state: "CONFIRMED", review_note: "", confirmed_at: "2026-12-05T03:00:00Z", confirmed_by: "u9", confirmed_by_name: "Finance", created_at: "2026-12-03T03:00:00Z" },
  ],
};

function renderList(rows: Invoice[]) {
  reader.portal = "MSE_SCRAP";
  reader.codes = new Set(["billing.view", "billing.pay"]);
  const query = billQuery("COMMISSION", "pending", { invoice_no: "", month: "", date_from: "", date_to: "" });
  return renderDetail(<RecyclerBills />, (client) =>
    client.setQueryData(["billing", "invoices", "recycler", query], { count: rows.length, page: 1, page_size: 100, total_pages: 1, results: rows }),
  );
}

describe("JB411 the recycler's 账单与佣金", () => {
  it("asks the server for 待付款 / 已归档 / 全部 and passes the search on", () => {
    expect(billQuery("COMMISSION", "pending", {})).toMatchObject({ kind: "COMMISSION", unpaid: true });
    expect(billQuery("COMMISSION", "archived", {})).toMatchObject({ state: "PAID" });
    expect(billQuery("SAAS", "all", {})).not.toHaveProperty("state");
    expect(billQuery("SAAS", "all", {})).not.toHaveProperty("unpaid");
    expect(billQuery("COMMISSION", "all", { invoice_no: "CM-1", month: "2026-11", date_from: "2026-11-01", date_to: "" })).toMatchObject({ invoice_no: "CM-1", month: "2026-11", date_from: "2026-11-01" });
    expect(billQuery("COMMISSION", "all", { date_to: "" })).not.toHaveProperty("date_to");
    // Newest first.
    expect(billQuery("COMMISSION", "all", {})).toMatchObject({ sort_by: "period_start", sort_order: "desc" });
  });

  it("offers 【上传付款凭证】 on an owed bill until a slip waits for MSE", () => {
    expect(canUploadSlip({ state: "ISSUED", has_pending_payment: false })).toBe(true);
    expect(canUploadSlip({ state: "OVERDUE", has_pending_payment: false })).toBe(true);
    expect(canUploadSlip({ state: "ISSUED", has_pending_payment: true })).toBe(false);
    expect(canUploadSlip({ state: "PAID", has_pending_payment: false })).toBe(false);
  });

  it("lists a pending commission bill with its order count, state and upload button", () => {
    const html = renderList([BILL]);
    for (const text of [words.kindTabs.COMMISSION, words.kindTabs.SAAS, words.tabs.pending, words.tabs.archived, words.tabs.all,
      words.field.orderCount, words.field.totalWeight, words.field.totalValue, words.field.amountDue, words.field.dueOn,
      words.search.invoiceNo, words.search.month, words.search.from, words.search.to, words.apart]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("CM-20261212-0001");
    expect(html).toContain('data-testid="jb411-bill-row"');
    expect(html).toContain(words.state.pending);
    expect(html).toContain(words.upload.button);
    expect(html).toContain('type="month"');
  });

  it("says a slip waits for MSE instead of offering a second upload", () => {
    const html = renderList([{ ...BILL, has_pending_payment: true }]);
    expect(html).toContain(words.slipWaiting);
    expect(html).not.toContain(words.upload.button);
  });

  it("opens the bill with every order, the totals, 已归档 and the slip", () => {
    const html = renderDetail(<InvoiceDetailView invoice={DETAIL} />);
    expect(html).toContain(words.state.archived);
    expect(html).toContain("2026-12-05");
    for (const text of ["DSP-411-F1", "DSP-411-F2", "WS-0001", words.field.dispatchNo, words.field.ticketNo, words.field.settledOn, words.field.weight, words.field.amount, words.field.commission, words.field.rate]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("10.00");
    expect(html).toContain("15.00");
    expect(html).toContain(zh.jb411.ratePercent.replace("{rate}", "2.5"));
    expect(html).toContain(zh.jb411.total.replace("{count}", "2"));
    expect(html).toContain("slip411.png");
    expect(html).toContain(words.ordersNote);
    // A commission bill shows its orders, not the English charge line.
    expect(html).not.toContain("Platform commission");
  });
});

describe("JB411 MSE Admin reads the same bill", () => {
  it("opens the shared bill view and the full bill PDF", () => {
    const list = read("components/billing/invoice-list.tsx");
    expect(list).toContain('from "@/components/billing/invoice-detail"');
    expect(list).toContain("<InvoiceDetailView invoice={detail.data} />");
    expect(list).toContain("invoicePdfFile(detail.data.id");
    expect(list).toContain("<InvoiceStateCell invoice={row.original} />");
    expect(list).toContain('"invoice_no", "month"');
    expect(read("services/billing.service.ts")).toContain("/api/invoices/${id}/get_invoice_pdf/");
  });

  it("no longer offers a calendar cycle for commission rules", () => {
    const rules = read("components/billing/commission-rule-manager.tsx");
    expect(rules).not.toContain('options={["MONTHLY", "QUARTERLY", "YEARLY"]}');
    expect(rules).toContain('jb411("cycle")');
  });
});

describe("JB411 words", () => {
  it("are said in all four languages with the same keys", () => {
    const shape = (value: unknown): unknown =>
      value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)])) : typeof value;
    for (const messages of [zhTW, en, ms]) expect(shape(messages.jb411)).toEqual(shape(zh.jb411));
    for (const messages of [zh, zhTW, en, ms]) {
      expect(messages.errors.api.invoice_period_not_finished).toContain("{date}");
      expect(messages.audit.operation.invoice_pdf_previewed).toBeTruthy();
      expect(messages.audit.operation.invoice_pdf_exported).toBeTruthy();
    }
    expect(JSON.stringify(zh.jb411)).not.toContain("您");
  });
});


describe("walk 12-12b: the recycler's own words after uploading a slip", () => {
  it("says the slip waits for MSE, not MSE's 「收款已记录」", () => {
    expect(read("components/billing/recycler-bills.tsx")).toContain('{ toast: "jb411.upload.toast" }');
    expect(read("services/billing.service.ts")).toContain(
      'toastSuccess(options.toast ?? "billing.toast.paymentCreated");',
    );
    expect(zh.jb411.upload.toast).toBe("付款凭证已上传，等待 MSE 确认。");
    for (const messages of [zhTW, en, ms]) expect(messages.jb411.upload.toast).toBeTruthy();
  });
});
