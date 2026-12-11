/**
 * 记录付款, as JB404 left it (客户 12-12 事项 7): 「取消付款金额超过未付金额的
 * 拦截机制。无论客户实际支付多少，系统只负责如实记录付款金额、付款凭证及实际差额，
 * 不干预双方的付款行为。」 W1-09's refusal (12-07) is gone; what W1-09 fixed
 * stays fixed - 未付 is never negative: the part paid above the total reads
 * 多付 RM X (weighing.tests.test_jb365_test_weighing.PaymentNeverAboveOutstandingTests).
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { balanceText, paymentStatus, settlementBalance } from "@/lib/settlement-balance";
import en from "@/messages/en.json";
import ms from "@/messages/ms.json";
import zhTW from "@/messages/zh-TW.json";
import zh from "@/messages/zh.json";

const read = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8").replace(/\r\n/g, "\n");

function zhT(key: string, values: Record<string, string | number> = {}): string {
  const template = key
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], zh) as string;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
}

describe("记录付款 records any amount and shows the 差额", () => {
  it("差额: 已付清 / 未付 RM X / 多付 RM X - never a negative number", () => {
    expect(settlementBalance("644.99", "644.99")).toEqual({ kind: "PAID_IN_FULL", amount: "0.00" });
    expect(settlementBalance("644.99", "600")).toEqual({ kind: "UNPAID", amount: "44.99" });
    expect(settlementBalance("644.99", "675.00")).toEqual({ kind: "OVERPAID", amount: "30.01" });
    expect(settlementBalance(null, "1")).toBeNull();
    expect(balanceText(zhT, "644.99", "675.00", "MYR")).toBe("多付 MYR 30.01");
    expect(balanceText(zhT, "644.99", "600", "MYR")).toBe("未付 MYR 44.99");
    expect(balanceText(zhT, "644.99", "644.99", "MYR")).toBe("已付清");
  });

  it("已付款 when paid ≥ total, an overpayment included", () => {
    expect(paymentStatus("644.99", "675.00")).toBe("PAID");
    expect(paymentStatus("644.99", "644.99")).toBe("PAID");
    expect(paymentStatus("644.99", "10")).toBe("PARTIAL");
    expect(paymentStatus("644.99", "0")).toBe("UNPAID");
  });

  it("the 金额 box still starts at what is owed but takes any amount", () => {
    const source = read("src/components/settlements/view-settlement.tsx");
    expect(source).toContain("outstanding={data.outstanding}");
    expect(source).toContain('const [amount, setAmount] = useState(outstanding ?? "");');
    expect(source).toContain('t("jb404.payment.anyAmount")');
    expect(source).not.toContain("settlement_payment_over_outstanding");
  });

  it("every window that shows a settlement shows the 差额", () => {
    for (const file of [
      "src/components/settlements/view-settlement.tsx",
      "src/components/settlements/payment-proofs.tsx",
      "src/components/dispatches/view-dispatch.tsx",
      "src/components/driver/driver-task.tsx",
    ]) {
      expect(read(file), file).toMatch(/balanceText\(t, /);
    }
    expect(read("src/components/settlements/settlements.tsx")).toContain('t("jb404.balance.overpaid"');
    expect(read("src/components/settlements/payment-proofs.tsx")).toContain(
      "paymentStatus(row.original.total_amount, row.original.amount_paid)",
    );
  });

  it("the transaction report shows 多付 next to 未付 and exports it", () => {
    const report = read("src/components/reports/transaction-report.tsx");
    expect(report).toContain('{ key: "overpaid_amount", label: t("jb404.report.overpaidAmount") }');
    expect(report.match(/overpaidNote\(t, formatter, row\)/g)?.length).toBe(2);
    expect(report).toContain("if (!(Number(row.overpaid_amount ?? 0) > 0)) return \"\";");
  });

  it("the words are in all four languages", () => {
    for (const messages of [zh, zhTW, en, ms]) {
      const balance = (messages as unknown as { jb404: { balance: Record<string, string> } }).jb404.balance;
      expect(balance.overpaid).toContain("{amount}");
      expect(balance.unpaid).toContain("{amount}");
      expect(balance.paidInFull).toBeTruthy();
      const report = (messages as unknown as { jb404: { report: Record<string, string> } }).jb404.report;
      expect(report.overpaid).toBeTruthy();
      expect(report.overpaidAmount).toBeTruthy();
    }
  });
});
